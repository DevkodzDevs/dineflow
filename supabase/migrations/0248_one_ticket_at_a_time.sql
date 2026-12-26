-- 0248 · Two orders in the same instant cannot both take the last portion, and a cancel in a rush is not refused (2026-12-25).
--
-- What was wrong (load test on local staging, 30–40 orders in one moment):
--  1. place_order and order_add_items checked the pantry first and queued on the order number after, so orders arriving
--     together all read the same pantry: one Butter naan left, six waiters, six orders accepted, stock below zero.
--  2. Every order updates its ingredients in its own order. New orders queue on the counters; a cancel did not, so two
--     cancels, or a cancel beside a new order, could hold one ingredient each and wait for the other: "deadlock detected"
--     after a second, and the cancel refused.
-- What it is now: _ticket_turn() takes the property's order and kitchen-ticket counters (the queue every new order
--  already stood in, in the same sequence) BEFORE the pantry is read, and every stock movement takes it too. A second Send of
--  the same ticket that arrives while the first is being saved now gets that order back, not "table already has an order".
-- _stock_short() counted the whole menu (menu_stock) for every ticket, and that count would now sit inside the queue: it first
--  asks only about the dishes on the ticket, and counts the menu only to word a refusal. Same answer, less work.
-- One property never waits for another. No table, column or row changes; the rest of each function is as it was.
create or replace function public._ticket_turn(p_rid uuid) returns void
language plpgsql security definer set search_path to 'public' as $f$
begin
  -- held already in this transaction: every dish and ingredient asks, only the first takes it
  if current_setting('dineflow.turn', true) = p_rid::text then return; end if;
  if p_rid is null or (auth_restaurant_id() is not null and p_rid <> auth_restaurant_id()) then return; end if;
  perform 1 from counters where restaurant_id = p_rid and kind = 'order' for update;
  if not found then
    insert into counters(restaurant_id, kind, value) values (p_rid, 'order', 0) on conflict do nothing;
    perform 1 from counters where restaurant_id = p_rid and kind = 'order' for update;
  end if;
  perform 1 from counters where restaurant_id = p_rid and kind = 'kot' for update;
  if not found then
    insert into counters(restaurant_id, kind, value) values (p_rid, 'kot', 0) on conflict do nothing;
    perform 1 from counters where restaurant_id = p_rid and kind = 'kot' for update;
  end if;
  perform set_config('dineflow.turn', p_rid::text, true);   -- until this transaction ends
end $f$;
revoke all on function public._ticket_turn(uuid) from public, anon;
grant execute on function public._ticket_turn(uuid) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.place_order(p_table_id uuid, p_type order_type, p_items jsonb, p_customer jsonb DEFAULT '{}'::jsonb, p_note text DEFAULT NULL::text, p_client_id uuid DEFAULT NULL::uuid, p_placed_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_promise boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rid uuid := auth_restaurant_id(); r restaurants%rowtype; oid uuid; kid uuid; it jsonb; pl jsonb; c record;
  placed timestamptz; pm integer := null; pp numeric := null; due timestamptz := null; short text;
begin
  if rid is null then raise exception 'not signed in'; end if;
  if p_client_id is not null then
    select id into oid from orders where restaurant_id = rid and client_id = p_client_id;
    if found then return oid; end if;                      -- replayed from the offline queue
  end if;
  -- 0248: one order at a time from here, so the pantry check below reads a pantry nobody else is drawing from
  perform _ticket_turn(rid);
  if p_client_id is not null then
    select id into oid from orders where restaurant_id = rid and client_id = p_client_id;
    if found then return oid; end if;                      -- the same Send, still on its way when this one arrived
  end if;
  -- 0098: the table must be this property's (it is set occupied below)
  if p_table_id is not null and not exists (select 1 from dining_tables where id = p_table_id and restaurant_id = rid) then
    raise exception 'table not found';
  end if;
  -- 0166: a table being cleaned, or with an order open on it, takes no new order (the till offers Add to #n). Locked first,
  -- so two tills sending to one free table cannot both pass. An order taken offline (p_placed_at set) already happened.
  if p_table_id is not null and p_placed_at is null then
    perform 1 from dining_tables where id = p_table_id for update;
    short := _table_busy(p_table_id);
    if short is not null then raise exception '%', short using errcode = 'P0001'; end if;
  end if;
  -- 0137: the pantry must cover what is ordered (the owner's switch, on by default). An order taken offline and synced
  -- now (p_placed_at set) has already happened, so it is never refused.
  if p_placed_at is null and coalesce((select stock_block from restaurants where id = rid), true) then
    short := _stock_short(p_items);
    if short is not null then raise exception 'Not enough in the pantry: %', short using errcode = 'P0001'; end if;
  end if;
  placed := coalesce(p_placed_at, now());
  if coalesce(p_promise, false) then
    select * into r from restaurants where id = rid;
    if r.promise_enabled then
      pm := r.promise_minutes; pp := r.promise_pct;
      due := placed + make_interval(mins => pm);
    end if;
  end if;
  insert into orders(restaurant_id, order_no, table_id, type, status, customer_name, customer_phone, notes,
                     created_by, client_id, created_at, synced_at, promise_minutes, promise_pct, promised_at)
    values (rid, next_number('order'), p_table_id, p_type, 'open', p_customer->>'name', p_customer->>'phone', p_note,
            auth.uid(), p_client_id, placed, now(), pm, pp, due)
    returning id into oid;
  for c in select distinct greatest(1, coalesce(nullif(x->>'course', '')::int, 1)) as course from jsonb_array_elements(p_items) x order by 1 loop
    insert into kots(restaurant_id, order_id, kot_no, status, held) values (rid, oid, next_number('kot'), 'pending', c.course > 1) returning id into kid;
    for it in select x from jsonb_array_elements(p_items) x where greatest(1, coalesce(nullif(x->>'course', '')::int, 1)) = c.course loop
      pl := price_line(rid, it);
      insert into order_items(restaurant_id, order_id, kot_id, menu_item_id, name_snapshot, price_snapshot, qty, notes, status,
                              variant_id, variant_name, addons, components, course)
        values (rid, oid, kid, (pl->>'menu_item_id')::uuid, pl->>'name', (pl->>'price')::numeric,
                greatest(1, round((it->>'qty')::numeric)::int),
                nullif(coalesce(it->>'notes', it->>'note'), ''),
                'pending',
                nullif(pl->>'variant_id', '')::uuid, pl->>'variant_name', coalesce(pl->'addons', '[]'::jsonb), coalesce(pl->'components', '[]'::jsonb), c.course);
    end loop;
  end loop;
  if p_table_id is not null then update dining_tables set status = 'occupied' where id = p_table_id; end if;
  return oid;
end $function$;

CREATE OR REPLACE FUNCTION public.order_add_items(p_order_id uuid, p_items jsonb, p_note text DEFAULT NULL::text, p_client_id uuid DEFAULT NULL::uuid, p_placed_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rid uuid := auth_restaurant_id(); o orders%rowtype; kid uuid; it jsonb; pl jsonb; c record; short text; rnote text;
begin
  if rid is null then raise exception 'not signed in'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Nothing to add' using errcode = 'P0001';
  end if;
  select * into o from orders where id = p_order_id and restaurant_id = rid for update;
  if not found then raise exception 'order not found'; end if;
  -- replayed from the offline queue: this round is already in
  if p_client_id is not null and exists (select 1 from kots where restaurant_id = rid and client_id = p_client_id) then return o.id; end if;
  if o.status <> 'open' then raise exception 'Order #% is closed — start a new order', o.order_no using errcode = 'P0001'; end if;
  if exists (select 1 from bills b where b.order_id = o.id and b.status in ('unpaid', 'paid')) then
    if o.table_id is not null then
      raise exception 'The bill for #% is printed — void it to add more', o.order_no using errcode = 'P0001';
    end if;
    raise exception 'The bill for #% is printed — start a separate order', o.order_no using errcode = 'P0001';
  end if;
  perform _ticket_turn(rid);   -- 0248: wait for the order being saved, then check the pantry
  -- 0137: the pantry must cover what is ordered (never refused for a round that already happened offline)
  if p_placed_at is null and coalesce((select stock_block from restaurants where id = rid), true) then
    short := _stock_short(p_items);
    if short is not null then raise exception 'Not enough in the pantry: %', short using errcode = 'P0001'; end if;
  end if;
  rnote := nullif(left(trim(coalesce(p_note, '')), 200), '');
  for c in select distinct greatest(1, coalesce(nullif(x->>'course', '')::int, 1)) as course from jsonb_array_elements(p_items) x order by 1 loop
    insert into kots(restaurant_id, order_id, kot_no, status, held, client_id)
      values (rid, o.id, next_number('kot'), 'pending', c.course > 1, p_client_id) returning id into kid;
    for it in select x from jsonb_array_elements(p_items) x where greatest(1, coalesce(nullif(x->>'course', '')::int, 1)) = c.course loop
      pl := price_line(rid, it);
      insert into order_items(restaurant_id, order_id, kot_id, menu_item_id, name_snapshot, price_snapshot, qty, notes, status,
                              variant_id, variant_name, addons, components, course)
        values (rid, o.id, kid, (pl->>'menu_item_id')::uuid, pl->>'name', (pl->>'price')::numeric,
                greatest(1, round((it->>'qty')::numeric)::int),
                nullif(concat_ws(' · ', nullif(trim(coalesce(it->>'notes', it->>'note', '')), ''), rnote), ''),
                'pending',
                nullif(pl->>'variant_id', '')::uuid, pl->>'variant_name', coalesce(pl->'addons', '[]'::jsonb), coalesce(pl->'components', '[]'::jsonb), c.course);
    end loop;
  end loop;
  if o.table_id is not null then update dining_tables set status = 'occupied' where id = o.table_id; end if;
  return o.id;
end $function$;

CREATE OR REPLACE FUNCTION public.cancel_order(p_order_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); o orders;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if auth_role() not in ('owner', 'manager', 'supervisor', 'supervisor_2', 'cashier') then raise exception 'your role cannot cancel a whole order — ask a manager' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why the order is being cancelled'; end if;
  select * into o from orders where id = p_order_id and restaurant_id = rid for update;
  if not found then raise exception 'order not found'; end if;
  if o.status <> 'open' then raise exception 'only an open order can be cancelled'; end if;
  if exists (select 1 from bills where order_id = o.id and status <> 'void') then raise exception 'a bill has been raised — void it first'; end if;
  perform _ticket_turn(rid);   -- 0248: the dishes go back to the pantry in the same queue the orders draw from it
  -- one audit line for the order, not one per dish
  perform set_config('dineflow.audit_skip_lines', 'on', true);
  update order_items set status = 'cancelled', cancel_reason = trim(p_reason), cancelled_by = auth.uid(), cancelled_at = now()
    where order_id = o.id and status <> 'cancelled';
  update orders set status = 'cancelled', cancel_reason = trim(p_reason), cancelled_by = auth.uid(), cancelled_at = now() where id = o.id;
  perform set_config('dineflow.audit_skip_lines', 'off', true);
  if o.table_id is not null and not exists (select 1 from orders where table_id = o.table_id and status = 'open' and id <> o.id) then
    update dining_tables set status = 'free' where id = o.table_id;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.apply_ledger()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if current_setting('dineflow.turn', true) is distinct from new.restaurant_id::text then perform _ticket_turn(new.restaurant_id); end if;   -- 0248: every pantry change of a property in one queue, so no two lock its ingredients crosswise
  update ingredients set current_stock = current_stock + new.qty
   where id = new.ingredient_id and restaurant_id = new.restaurant_id;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public._stock_short(p_items jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ms jsonb; msg text;
begin
  -- 0248: is anything short at all? Only this ticket's dishes are looked at; nearly every order ends here
  with lines as (
    -- 0220: each line with the size it will be sold in — the one named, else the dish's default (price_line's rule)
    select (x->>'menu_item_id')::uuid as mid,
           greatest(1, round(coalesce(nullif(x->>'qty', '')::numeric, 1))::int) as qty,
           coalesce(v.id, d.id) as vid, coalesce(v.name, d.name) as vname, coalesce(v.recipe_mult, d.recipe_mult, 1) as mult
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x
    left join menu_variants v
      on v.id = nullif(x->>'variant_id', '')::uuid and v.menu_item_id = nullif(x->>'menu_item_id', '')::uuid
    left join lateral (
      select dv.id, dv.name, dv.recipe_mult from menu_variants dv
       where nullif(x->>'variant_id', '') is null and dv.menu_item_id = nullif(x->>'menu_item_id', '')::uuid and dv.is_active
       order by dv.is_default desc, dv.sort_order, dv.name limit 1) d on true
    where nullif(x->>'menu_item_id', '') is not null
  ),
  want as (
    -- portions of the recipe asked for; a dish asked for in one size of a multiple other than 1 is counted in that size
    select mid, sum(qty * mult) as need,
           case when count(distinct vid) = 1 and min(mult) <> 1 then min(mult) else 1 end as per,
           case when count(distinct vid) = 1 and min(mult) <> 1 then min(vname) end as vname
    from lines
    group by mid
  ),
  cover as (
    -- what the pantry covers, in portions of the recipe, unrounded: menu_stock()'s rule (the dish's own recipe, else a
    -- combo's parts that have one) without its floor()
    select w.mid, least(coalesce(
      (select min(greatest(0, i.current_stock / r.qty))
         from recipe_items r join ingredients i on i.id = r.ingredient_id
        where r.menu_item_id = w.mid and i.is_active and r.qty > 0),
      (select min(least(p.cover, 9999) / greatest(c.qty, 1))
         from combo_items c
         cross join lateral (
           select min(greatest(0, i.current_stock / r.qty)) as cover
             from recipe_items r join ingredients i on i.id = r.ingredient_id join menu_items pm on pm.id = r.menu_item_id
            where r.menu_item_id = c.menu_item_id and pm.is_active and i.is_active and r.qty > 0) p
        where c.combo_id = w.mid and p.cover is not null)
    ), 9999) as cover
    from want w
  )
  select 'short' into msg from want w join cover c on c.mid = w.mid where w.need > c.cover limit 1;
  if msg is null then return null; end if;
  msg := null; ms := menu_stock();   -- something is: the menu's count words the refusal, as before
  with lines as (
    -- 0220: each line with the size it will be sold in — the one named, else the dish's default (price_line's rule)
    select (x->>'menu_item_id')::uuid as mid,
           greatest(1, round(coalesce(nullif(x->>'qty', '')::numeric, 1))::int) as qty,
           coalesce(v.id, d.id) as vid, coalesce(v.name, d.name) as vname, coalesce(v.recipe_mult, d.recipe_mult, 1) as mult
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x
    left join menu_variants v
      on v.id = nullif(x->>'variant_id', '')::uuid and v.menu_item_id = nullif(x->>'menu_item_id', '')::uuid
    left join lateral (
      select dv.id, dv.name, dv.recipe_mult from menu_variants dv
       where nullif(x->>'variant_id', '') is null and dv.menu_item_id = nullif(x->>'menu_item_id', '')::uuid and dv.is_active
       order by dv.is_default desc, dv.sort_order, dv.name limit 1) d on true
    where nullif(x->>'menu_item_id', '') is not null
  ),
  want as (
    -- portions of the recipe asked for; a dish asked for in one size of a multiple other than 1 is counted in that size
    select mid, sum(qty * mult) as need,
           case when count(distinct vid) = 1 and min(mult) <> 1 then min(mult) else 1 end as per,
           case when count(distinct vid) = 1 and min(mult) <> 1 then min(vname) end as vname
    from lines
    group by mid
  ),
  cover as (
    -- what the pantry covers, in portions of the recipe, unrounded: menu_stock()'s rule (the dish's own recipe, else a
    -- combo's parts that have one) without its floor()
    select w.mid, least(coalesce(
      (select min(greatest(0, i.current_stock / r.qty))
         from recipe_items r join ingredients i on i.id = r.ingredient_id
        where r.menu_item_id = w.mid and i.is_active and r.qty > 0),
      (select min(least(p.cover, 9999) / greatest(c.qty, 1))
         from combo_items c
         cross join lateral (
           select min(greatest(0, i.current_stock / r.qty)) as cover
             from recipe_items r join ingredients i on i.id = r.ingredient_id join menu_items pm on pm.id = r.menu_item_id
            where r.menu_item_id = c.menu_item_id and pm.is_active and i.is_active and r.qty > 0) p
        where c.combo_id = w.mid and p.cover is not null)
    ), 9999) as cover
    from want w
  )
  select string_agg(format('%s (%s left%s)', m.name || coalesce(' · ' || w.vname, ''), floor(c.cover / w.per)::int,
           case when jsonb_array_length(coalesce(ms->(w.mid::text)->'short', '[]'::jsonb)) > 0
                then ' — ' || (ms->(w.mid::text)->'short'->0->>'name') || ' is out' else '' end), ', ' order by m.name)
    into msg
  from want w join menu_items m on m.id = w.mid join cover c on c.mid = w.mid
  where ms ? (w.mid::text) and w.need > c.cover;
  return msg;
end $function$;
