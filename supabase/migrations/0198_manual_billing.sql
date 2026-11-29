-- 0198 · Manual billing (the owner, 2026-11-27: "a small hotel needs to bill by hand — the owner chooses and enables it").
--
-- Until now every line on a bill came from a menu dish at the menu's price (price_line), and 0150 fenced every other way of
-- writing a price. A small hotel without a full menu, or a dish that is not on it, could not be billed. This adds, behind a
-- switch only the owner can turn on (Settings → Billing, `restaurants.manual_billing`, off by default):
--
--   * a line typed by hand — a name and a price — in the till ("Custom item") and on the Manual bill screen;
--   * only the owner, a manager or a cashier may type one (auth_role(); the same people who raise and settle bills);
--   * every such line is marked (`order_items.manual`, `manual_by`) and leaves a `price.manual` row in the audit trail with
--     who typed it, the name, the price, the quantity and the amount — Insights & control → Audit shows it with the money group;
--   * it is taxed at the property's GST rate (a menu dish keeps its own) — `order_item_tax` already leaves a dish-less line
--     without a rate, and generate_bill / post_order_to_room fall back to the property's;
--   * it moves no stock (consume_recipe and _stock_short skip a line with no dish).
--
-- The guest-facing paths never see it: the table QR / website (dine_order) build their own line from the dish id, and the kiosk
-- action parses with the dish-only schema. The 0150 fence still refuses any write of a line from the API, and now also a change
-- of `manual` / `manual_by`.
--
-- No new table, so no new policy: the two columns sit under order_items' and restaurants' existing RLS.

-- 1 · the owner's switch (guard_restaurant_update: a column not in its lists is the owner's alone)
alter table public.restaurants add column if not exists manual_billing boolean not null default false;

-- 2 · a line typed by hand, and who typed it
alter table public.order_items add column if not exists manual boolean not null default false;
alter table public.order_items add column if not exists manual_by uuid;

-- 3 · one typed line, checked: the switch, the role, a name, a price above nothing and at most ₹1,00,000 a unit
create or replace function public._manual_line(p_rid uuid, p_item jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  nm text := btrim(regexp_replace(coalesce(p_item->>'name', ''), '\s+', ' ', 'g'));
  pr numeric; who user_role := auth_role();
begin
  if not coalesce((select manual_billing from restaurants where id = p_rid), false) then
    raise exception 'Manual billing is off — the owner turns it on in Settings → Billing' using errcode = 'P0001';
  end if;
  if who is null or who not in ('owner', 'manager', 'cashier') then
    raise exception 'Only the owner, a manager or a cashier can type a price' using errcode = '42501';
  end if;
  if nm = '' then raise exception 'Give the item a name' using errcode = 'P0001'; end if;
  if length(nm) > 80 then raise exception 'An item name is at most 80 letters' using errcode = 'P0001'; end if;
  begin pr := round((p_item->>'price')::numeric, 2); exception when others then pr := null; end;
  if pr is null or pr <= 0 then raise exception 'Give % a price above ₹0', nm using errcode = 'P0001'; end if;
  if pr > 100000 then raise exception 'A typed price is at most ₹1,00,000 a unit' using errcode = 'P0001'; end if;
  return jsonb_build_object('menu_item_id', null, 'name', nm, 'price', pr, 'variant_id', null, 'variant_name', null,
    'addons', '[]'::jsonb, 'components', '[]'::jsonb, 'is_available', true, 'is_active', true, 'manual', true);
end $$;
revoke all on function public._manual_line(uuid, jsonb) from public, anon, authenticated;

-- 4 · price_line (the live body) answers a typed line through _manual_line; a dish exactly as before.
--     Its callers: place_order and order_add_items (the till) pass the till's line; dine_order builds its own from the dish id.
create or replace function public.price_line(p_rid uuid, p_item jsonb)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  mi menu_items%rowtype; v menu_variants%rowtype; a record; g record;
  price numeric; vname text := null; vid uuid := null; adds jsonb := '[]'; n int; want uuid[]; comps jsonb;
begin
  -- 0198: a line typed by hand
  if coalesce(p_item->>'manual', '') = 'true' then return _manual_line(p_rid, p_item); end if;

  select * into mi from menu_items where id = (p_item->>'menu_item_id')::uuid and restaurant_id = p_rid;
  if not found then raise exception 'dish not found'; end if;
  price := mi.price;

  if nullif(p_item->>'variant_id', '') is not null then
    select * into v from menu_variants where id = (p_item->>'variant_id')::uuid and menu_item_id = mi.id and restaurant_id = p_rid and is_active;
    if not found then raise exception 'that option of % is not available', mi.name; end if;
    price := v.price; vname := v.name; vid := v.id;
  elsif exists (select 1 from menu_variants where menu_item_id = mi.id and is_active) then
    -- sold in sizes, none named: the default, else the first
    select * into v from menu_variants where menu_item_id = mi.id and is_active order by is_default desc, sort_order, name limit 1;
    price := v.price; vname := v.name; vid := v.id;
  end if;

  want := coalesce(array(select distinct x::uuid from jsonb_array_elements_text(coalesce(p_item->'addon_ids', '[]'::jsonb)) x where x <> ''), '{}'::uuid[]);
  if cardinality(want) > 0 then
    for a in select ad.* from addons ad
             join menu_item_addon_groups l on l.group_id = ad.group_id and l.menu_item_id = mi.id
             where ad.id = any(want) and ad.restaurant_id = p_rid and ad.is_active and ad.is_available
             order by ad.sort_order, ad.name loop
      adds := adds || jsonb_build_object('id', a.id, 'name', a.name, 'price', a.price, 'group_id', a.group_id);
      price := price + a.price;
    end loop;
    -- anything asked for that is not on offer for this dish is refused, never silently dropped: a
    -- dropped add-on is an under-charge nobody notices until the count
    if jsonb_array_length(adds) <> cardinality(want) then raise exception 'an add-on chosen for % is not available', mi.name; end if;
  end if;

  for g in select ag.* from addon_groups ag join menu_item_addon_groups l on l.group_id = ag.id
           where l.menu_item_id = mi.id and ag.is_active loop
    select count(*) into n from jsonb_array_elements(adds) e where (e->>'group_id')::uuid = g.id;
    if n < g.min_select then raise exception '% needs % choice% from "%"', mi.name, g.min_select, case when g.min_select = 1 then '' else 's' end, g.name; end if;
    if g.max_select > 0 and n > g.max_select then raise exception '"%" allows at most % for %', g.name, g.max_select, mi.name; end if;
  end loop;

  comps := case when mi.is_combo then coalesce((
    select jsonb_agg(jsonb_build_object('menu_item_id', c.menu_item_id, 'name', m.name, 'qty', c.qty) order by m.name)
    from combo_items c join menu_items m on m.id = c.menu_item_id where c.combo_id = mi.id), '[]'::jsonb) else '[]'::jsonb end;

  return jsonb_build_object(
    'menu_item_id', mi.id,
    'name', mi.name || case when vname is not null then ' · ' || vname else '' end,
    'price', price, 'variant_id', vid, 'variant_name', vname, 'addons', adds, 'components', comps,
    'is_available', mi.is_available, 'is_active', mi.is_active);
end $function$;

-- 5 · a line with no dish is a typed line: marked, with who typed it. Every insert into order_items is an RPC's (0150 refuses
--     the API), and the only RPC path that writes a line with no dish is a typed one.
create or replace function public._order_item_manual()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.menu_item_id is null then
    new.manual := true; new.manual_by := coalesce(new.manual_by, auth.uid());
  else
    new.manual := false; new.manual_by := null;
  end if;
  return new;
end $$;
drop trigger if exists order_item_manual on public.order_items;
create trigger order_item_manual before insert on public.order_items for each row execute function public._order_item_manual();

-- …and leaves a row in the audit trail (Insights & control → Audit)
create or replace function public._audit_manual_line()
returns trigger language plpgsql security definer set search_path = public as $$
declare ono integer;
begin
  select order_no into ono from orders where id = new.order_id;
  perform audit_log(new.restaurant_id, 'price.manual', 'order_item', new.id, format('%s · order #%s', new.name_snapshot, ono), null, null,
    jsonb_build_object('name', new.name_snapshot, 'price', new.price_snapshot, 'qty', new.qty), new.price_snapshot * new.qty);
  return null;
end $$;
drop trigger if exists zz_audit_manual_line on public.order_items;
create trigger zz_audit_manual_line after insert on public.order_items for each row when (new.manual) execute function public._audit_manual_line();

-- 6 · the 0150 fence (the live body) also refuses a change of the mark from the API
create or replace function public.fence_order_items()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if not _api_write() then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then raise exception 'dishes are added at the till' using errcode = '42501'; end if;
  if tg_op = 'DELETE' then raise exception 'a dish is cancelled at the till, with a reason' using errcode = '42501'; end if;
  if (new.price_snapshot, new.qty, new.name_snapshot, new.menu_item_id, new.variant_id, new.variant_name, new.addons, new.components, new.order_id, new.restaurant_id, new.manual, new.manual_by)
     is distinct from (old.price_snapshot, old.qty, old.name_snapshot, old.menu_item_id, old.variant_id, old.variant_name, old.addons, old.components, old.order_id, old.restaurant_id, old.manual, old.manual_by)
  then raise exception 'a dish''s price and quantity change at the till' using errcode = '42501'; end if;
  return new;
end $function$;

-- 7 · the Manual bill screen: typed lines only, straight to billing — no table, no kitchen ticket (the lines are served as
--     they are written). Every line is checked before anything is written. A retry with the same client id returns the same
--     order. Then the screen opens /billing/<order>, where the bill is raised, paid and printed exactly like any other.
create or replace function public.manual_order(p_lines jsonb, p_type order_type default 'dine_in', p_customer jsonb default '{}'::jsonb,
                                               p_note text default null, p_client_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); oid uuid; it jsonb; pl jsonb; q integer;
begin
  if rid is null then raise exception 'not signed in'; end if;
  if p_client_id is not null then
    select id into oid from orders where restaurant_id = rid and client_id = p_client_id;
    if found then return oid; end if;
  end if;
  if p_type not in ('dine_in', 'takeaway') then raise exception 'A manual bill is for eating here or a parcel' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one item' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_lines) > 100 then raise exception 'At most 100 lines on one bill' using errcode = 'P0001'; end if;
  for it in select x from jsonb_array_elements(p_lines) x loop
    perform _manual_line(rid, it);
    begin q := round((it->>'qty')::numeric)::int; exception when others then q := null; end;
    if q is null or q < 1 or q > 999 then raise exception 'A quantity is between 1 and 999' using errcode = 'P0001'; end if;
  end loop;

  insert into orders(restaurant_id, order_no, table_id, type, status, customer_name, customer_phone, notes, created_by, client_id, created_at, synced_at, served_at)
    values (rid, next_number('order'), null, p_type, 'open', nullif(btrim(left(p_customer->>'name', 80)), ''), nullif(btrim(left(p_customer->>'phone', 20)), ''),
            nullif(btrim(left(coalesce(p_note, ''), 200)), ''), auth.uid(), p_client_id, now(), now(), now())
    returning id into oid;
  for it in select x from jsonb_array_elements(p_lines) x loop
    pl := _manual_line(rid, it);
    insert into order_items(restaurant_id, order_id, kot_id, menu_item_id, name_snapshot, price_snapshot, qty, notes, status, addons, components, course)
      values (rid, oid, null, null, pl->>'name', (pl->>'price')::numeric, round((it->>'qty')::numeric)::int,
              nullif(btrim(left(coalesce(it->>'notes', ''), 120)), ''), 'served', '[]'::jsonb, '[]'::jsonb, 1);
  end loop;
  return oid;
end $$;
revoke all on function public.manual_order(jsonb, order_type, jsonb, text, uuid) from public, anon;
grant execute on function public.manual_order(jsonb, order_type, jsonb, text, uuid) to authenticated;

-- 8 · the switch is a setting the audit trail watches (the live body, plus manual_billing)
create or replace function public.audit_restaurant()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  watched text[] := array['name','gstin','gst_rate','gst_scheme','gst_state_code','service_charge_pct','room_gst_rate','room_gst_rate_high','room_gst_threshold','facility_gst_rate',
    'upi_vpa','upi_payee','loyalty_enabled','loyalty_earn_pct','loyalty_point_value','loyalty_min_redeem','attendance_methods','attend_lat','attend_lng','attend_radius_m',
    'kds_stations','kds_warn_minutes','kds_target_minutes','promise_enabled','promise_minutes','promise_pct','prep_buffer_pct','check_in_time','check_out_time',
    'enabled_modules','enabled_features','membership','membership_plan','membership_ends_at','booking_slug','is_listed','hk_inspect_required','manual_billing'];
  o jsonb := to_jsonb(old); n jsonb := to_jsonb(new); b jsonb := '{}'; a jsonb := '{}'; k text;
begin
  foreach k in array watched loop
    if (o ? k or n ? k) and (o -> k) is distinct from (n -> k) then
      b := b || jsonb_build_object(k, o -> k); a := a || jsonb_build_object(k, n -> k);
    end if;
  end loop;
  if a <> '{}'::jsonb then perform audit_log(new.id, 'settings.change', 'restaurant', new.id, new.name, null, b, a, null); end if;
  return new;
end $function$;
