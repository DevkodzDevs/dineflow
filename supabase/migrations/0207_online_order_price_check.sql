-- 0207 · An online order's price is checked against the menu (2026-11-30, launch list B2).
--
-- ingest_online_order (the aggregator webhook, token-gated) took every line's price from the payload. The platform's
-- price is usually the real one — restaurants price higher on Swiggy and Zomato than in-house — so it is NOT replaced.
-- What changes:
--   * an order with a line quantity of 0, below 0 or over 500, a negative price or a negative total is refused whole
--     (P0001, a plain reason) before anything is written;
--   * each matched line keeps the menu's price beside the platform's ('menu_price' in items);
--   * a line under half the menu's price flags the order: online_orders.price_check = { lines: [...] } — the Online
--     orders card shows it to whoever accepts — and the owner and manager get a Security alert ('online_price', medium).
-- online_orders keeps its RLS (0005, 0150); the new column is covered by it. The body is the live 0188 function with
-- these edits only.

alter table public.online_orders add column if not exists price_check jsonb;

CREATE OR REPLACE FUNCTION public.ingest_online_order(p_token text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ch order_channels%rowtype; ext text; items jsonb := '[]'; unmatched jsonb := '[]';
        it jsonb; mi menu_items%rowtype; gross numeric; comm numeric; oid uuid; nm text; qty numeric; price numeric; ref text;
        low jsonb := '[]'; flag jsonb;
begin
  select * into ch from order_channels where webhook_token = p_token;
  if not found then raise exception 'unknown channel'; end if;
  ext := coalesce(p_payload->>'id', p_payload->>'external_id', p_payload->'order'->>'id', p_payload->>'order_id', gen_random_uuid()::text);

  -- a repeat of an order the restaurant has already acted on: say which one it is, change nothing (0188)
  select id into oid from online_orders where restaurant_id = ch.restaurant_id and external_id = ext and status <> 'new';
  if found then return jsonb_build_object('ok', true, 'id', oid, 'unmatched', '[]'::jsonb, 'replay', true); end if;

  for it in select * from jsonb_array_elements(coalesce(p_payload->'items', p_payload->'dishes', p_payload->'order'->'items', '[]'::jsonb)) loop
    nm := coalesce(it->>'name', it->>'title');
    qty := coalesce((it->>'qty')::numeric, (it->>'quantity')::numeric, 1);
    price := coalesce((it->>'price')::numeric, (it->>'unit_cost')::numeric, 0);
    ref := coalesce(it->>'ref', it->>'merchant_ref_id', it->>'dish_id', '');
    -- 0207: no real order carries these; refuse the whole order before anything is written
    if qty is null or qty <= 0 or qty > 500 then raise exception 'An order line has a quantity of % — not accepted', qty; end if;
    if price < 0 then raise exception 'An order line has a negative price — not accepted'; end if;
    select * into mi from menu_items where restaurant_id = ch.restaurant_id and is_active
      and (lower(name) = lower(trim(nm)) or (ref <> '' and external_refs->>ch.kind::text = ref)) limit 1;
    if found then
      items := items || jsonb_build_object('menu_item_id', mi.id, 'name', mi.name, 'qty', qty, 'price', case when price > 0 then price else mi.price end, 'note', it->>'note', 'menu_price', mi.price);
      -- 0207: the platform's price is the real one (aggregators price above the menu), but a line under half the menu's is
      -- what a forged order looks like — kept, flagged for the person accepting it, and told to the owner
      if price > 0 and coalesce(mi.price, 0) > 0 and price < mi.price * 0.5 then
        low := low || jsonb_build_object('name', mi.name, 'qty', qty, 'price', price, 'menu_price', mi.price);
      end if;
    else
      items := items || jsonb_build_object('menu_item_id', null, 'name', nm, 'qty', qty, 'price', price, 'note', it->>'note');
      unmatched := unmatched || to_jsonb(nm);
    end if;
  end loop;

  gross := coalesce((p_payload->>'total')::numeric, (p_payload->>'gross')::numeric, (p_payload->>'net_amount')::numeric,
                    (p_payload->'order'->'details'->>'order_total')::numeric,
                    (select sum((x->>'qty')::numeric * (x->>'price')::numeric) from jsonb_array_elements(items) x), 0);
  if gross < 0 then raise exception 'The order total is negative — not accepted'; end if;
  comm := round(gross * ch.commission_pct / 100, 2);
  flag := case when jsonb_array_length(low) > 0 then jsonb_build_object('lines', low) else null end;

  insert into online_orders(restaurant_id, channel_id, external_id, display_id, customer_name, customer_phone, address, items, unmatched, gross, commission, payout, is_prepaid, raw, placed_at, price_check)
    values (ch.restaurant_id, ch.id, ext, coalesce(p_payload->>'display_id', ext),
            coalesce(p_payload->>'customer_name', p_payload->'customer'->>'name', p_payload->'order'->'customer'->>'name'),
            coalesce(p_payload->>'customer_phone', p_payload->'customer'->>'phone'),
            coalesce(p_payload->>'address', p_payload->'customer'->>'address'),
            items, unmatched, gross, comm, gross - comm, coalesce((p_payload->>'is_prepaid')::boolean, true), p_payload, now(), flag)
    on conflict (restaurant_id, external_id) do update set items = excluded.items, gross = excluded.gross, commission = excluded.commission, payout = excluded.payout, raw = excluded.raw, price_check = excluded.price_check
      where online_orders.status = 'new'
    returning id into oid;
  if oid is null then select id into oid from online_orders where restaurant_id = ch.restaurant_id and external_id = ext; end if;
  if flag is not null then
    perform _raise_alert(ch.restaurant_id, 'online_price', 'medium', 'An online order priced under half the menu — ' || coalesce(ch.label, ch.kind::text) || ' #' || coalesce(p_payload->>'display_id', ext),
      jsonb_build_object('channel', coalesce(ch.label, ch.kind::text), 'order', coalesce(p_payload->>'display_id', ext), 'lines', low, 'gross', gross), oid::text);
  end if;
  update order_channels set last_sync_at = now() where id = ch.id;
  return jsonb_build_object('ok', true, 'id', oid, 'unmatched', unmatched);
end $function$;
