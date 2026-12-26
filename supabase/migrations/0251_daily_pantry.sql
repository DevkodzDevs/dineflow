-- 0251 · Smart Pantry, step 2 and 3 (2026-12-27): the day's pantry in about ten taps.
--
--  pantry_today()     what to do now: deliveries due today, how many items to order, whether tonight's check is due. One small read.
--  pantry_plan()      tomorrow's order, already written: forecast_day's buy list, less what is on order, by the supplier each item
--                     last came from, rounded to a full pack or an amount a person would say.
--  pantry_order()     that list as purchase orders, all or none.
--  pantry_goods()     for Goods arrived: the last delivery of each recent supplier ("same as last time") and what one purchase of
--                     each item usually is (to ask about 250 kg when it is always 25).
--  pantry_questions() the few items worth looking at tonight: the ones money goes through that nobody has counted lately.
-- Nothing here writes stock.
create or replace function public._pantry_round(p numeric, p_unit text, p_pack numeric default null) returns numeric
language sql immutable set search_path to 'public' as $f$
  select case when p is null or p <= 0 then 0
    when p_pack > 0 then ceil(p / p_pack) * p_pack
    when p_unit = 'pcs' then ceil(p) when p_unit in ('g', 'ml') then ceil(p / 50) * 50
    when p < 1 then ceil(p * 10) / 10 when p < 10 then ceil(p * 2) / 2 else ceil(p) end
$f$;
revoke all on function public._pantry_round(numeric, text, numeric) from public, anon;
grant execute on function public._pantry_round(numeric, text, numeric) to authenticated, service_role;

create or replace function public.pantry_today() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $f$
declare rid uuid := auth_restaurant_id(); ist timestamp := now() at time zone 'Asia/Kolkata'; night date; arriving jsonb; n int; checked boolean; stocked int;
begin
  if rid is null or not has_module('inventory') then return null; end if;
  night := (ist - interval '4 hours')::date;                       -- 1 am still belongs to last night
  select coalesce(jsonb_agg(jsonb_build_object('id', po.id, 'po_no', po.po_no, 'supplier', s.name, 'expected_on', po.expected_on, 'lines',
      (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'ingredient_id', l.ingredient_id, 'name', i.name, 'unit', i.unit, 'qty', l.qty, 'unit_cost', l.unit_cost,
         'offer_qty', l.offer_qty, 'offer_cost', l.offer_cost) order by i.name), '[]') from purchase_order_items l join ingredients i on i.id = l.ingredient_id where l.po_id = po.id))
      order by po.expected_on nulls last, po.po_no), '[]')
    into arriving
    from purchase_orders po left join suppliers s on s.id = po.supplier_id
   where po.restaurant_id = rid and po.status = 'sent'
     and coalesce(po.expected_on, (coalesce(po.sent_at, po.created_at) at time zone 'Asia/Kolkata')::date + 1) between ist::date - 7 and ist::date;
  with coming as (
    select l.ingredient_id, sum(l.qty) as q from purchase_order_items l join purchase_orders p on p.id = l.po_id
     where p.restaurant_id = rid and p.status in ('draft', 'sent') and p.created_at > now() - interval '10 days' group by 1)
  select count(*) filter (where i.reorder_level > 0 and i.current_stock + coalesce(c.q, 0) <= i.reorder_level), count(*) into n, stocked
    from ingredients i left join coming c on c.ingredient_id = i.id where i.restaurant_id = rid and i.is_active and i.liquor_kind is null;
  -- counted tonight: not by "Add many", nor by a tap on Full / Half / Empty
  select exists (select 1 from stock_ledger l join ingredients i on i.id = l.ingredient_id and i.track = 'exact'
                  where l.restaurant_id = rid and l.reason = 'adjustment' and l.ref_type = 'count' and l.created_at >= ((night + time '18:00') at time zone 'Asia/Kolkata')
                    and not exists (select 1 from pantry_batches b where b.restaurant_id = rid and b.kind = 'have' and b.created_at = l.created_at)) into checked;
  return jsonb_build_object('hour', extract(hour from ist)::int, 'arriving', arriving, 'to_order', n, 'items', stocked, 'night', night, 'checked', checked);
end $f$;

create or replace function public.pantry_plan(p_date date default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare rid uuid := auth_restaurant_id(); d date := coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date + 1); f jsonb; groups jsonb;
begin
  if rid is null or not has_module('inventory') then raise exception 'you do not have the pantry section' using errcode = '42501'; end if;
  f := forecast_day(d);
  with coming as (
    select l.ingredient_id, sum(l.qty) as q from purchase_order_items l join purchase_orders p on p.id = l.po_id
     where p.restaurant_id = rid and p.status in ('draft', 'sent') and p.created_at > now() - interval '10 days' group by 1),
  want as (
    select i.*, (x->>'need')::numeric as need, x->>'why' as why, (x->>'buy')::numeric - coalesce(c.q, 0) as buy
      from jsonb_array_elements(f->'purchase') x join ingredients i on i.id = (x->>'id')::uuid left join coming c on c.ingredient_id = i.id
     where i.liquor_kind is null and (x->>'buy')::numeric > coalesce(c.q, 0)),
  lined as (
    select w.id, w.name, w.unit, w.current_stock, w.need, w.why, _pantry_round(w.buy, w.unit::text, w.pack_qty) as qty, coalesce(lp.unit_cost, w.cost_per_unit) as cost,
           s.id as sid, s.name as sname, s.phone, s.lead_days
      from want w
      left join lateral (select pi.unit_cost, p.supplier_id from purchase_items pi join purchases p on p.id = pi.purchase_id
                          where pi.ingredient_id = w.id and p.undone_at is null order by p.purchased_at desc, p.created_at desc limit 1) lp on true
      left join suppliers s on s.id = lp.supplier_id and s.is_active)
  select coalesce(jsonb_agg(g order by (g->>'supplier') is null, g->>'supplier'), '[]') into groups from (
    select jsonb_build_object('supplier_id', sid, 'supplier', sname, 'phone', phone,
      'lines', jsonb_agg(jsonb_build_object('ingredient_id', id, 'name', name, 'unit', unit, 'qty', qty, 'unit_cost', cost, 'have', round(current_stock, 2), 'need', need, 'why', why) order by (why = 'tomorrow') desc, name)) as g
    from lined where qty > 0 group by sid, sname, phone) z;
  return jsonb_build_object('date', d, 'covers', f->'predicted_covers', 'samples', f->'samples', 'groups', groups);
end $f$;

create or replace function public.pantry_order(p_groups jsonb, p_expected date default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare rid uuid := auth_restaurant_id(); g jsonb; pid uuid; ids uuid[] := '{}';
begin
  if rid is null or not has_module('inventory') then raise exception 'you do not have the pantry section' using errcode = '42501'; end if;
  if jsonb_typeof(p_groups) is distinct from 'array' or jsonb_array_length(p_groups) not between 1 and 40 then raise exception 'Nothing to order.'; end if;
  for g in select x from jsonb_array_elements(p_groups) x loop
    pid := po_save(null, nullif(g->>'supplier_id', '')::uuid, coalesce(p_expected, (now() at time zone 'Asia/Kolkata')::date + 1), null, g->'lines');
    ids := ids || pid;
  end loop;
  return to_jsonb(ids);
end $f$;

create or replace function public.pantry_goods() returns jsonb
language sql stable security definer set search_path to 'public' as $f$
  with mine as (select id, supplier_id, supplier, purchased_at, created_at from purchases
                 where restaurant_id = auth_restaurant_id() and has_module('inventory') and undone_at is null and purchased_at > current_date - 120),
  last as (select distinct on (coalesce(supplier_id::text, lower(btrim(supplier)))) * from mine where coalesce(supplier_id::text, nullif(btrim(supplier), '')) is not null
            order by coalesce(supplier_id::text, lower(btrim(supplier))), purchased_at desc, created_at desc),
  recent as (select * from last order by purchased_at desc, created_at desc limit 8),
  bought as (select pi.ingredient_id, pi.qty, pi.unit_cost, row_number() over (partition by pi.ingredient_id order by m.purchased_at desc, m.created_at desc) as k
               from mine m join purchase_items pi on pi.purchase_id = m.id where pi.qty > 0)
  select jsonb_build_object(
    'again', coalesce((select jsonb_agg(jsonb_build_object('supplier_id', r.supplier_id, 'supplier', coalesce(s.name, r.supplier), 'on', r.purchased_at,
        'lines', (select coalesce(jsonb_agg(jsonb_build_object('ingredient_id', pi.ingredient_id, 'qty', pi.qty, 'unit_cost', pi.unit_cost) order by i.name), '[]')
                    from purchase_items pi join ingredients i on i.id = pi.ingredient_id where pi.purchase_id = r.id and i.is_active and pi.qty > 0)) order by r.purchased_at desc, r.created_at desc)
      from recent r left join suppliers s on s.id = r.supplier_id), '[]'),
    'usual', coalesce((select jsonb_object_agg(ingredient_id, jsonb_build_object('qty', q, 'cost', c, 'n', n))
      from (select ingredient_id, percentile_cont(0.5) within group (order by qty) as q, max(unit_cost) filter (where k = 1) as c, count(*) as n from bought where k <= 8 group by 1) u), '{}'))
$f$;

create or replace function public.pantry_questions(p_n integer default 5) returns jsonb
language sql stable security definer set search_path to 'public' as $f$
  with used as (select ingredient_id, -sum(qty) as q, -sum(qty) filter (where created_at > now() - interval '18 hours') as today
                  from stock_ledger where restaurant_id = auth_restaurant_id() and reason = 'sale' and created_at > now() - interval '14 days' group by 1),
  counted as (select ingredient_id, max(created_at) as at from stock_ledger
               where restaurant_id = auth_restaurant_id() and reason = 'adjustment' and ref_type = 'count' and created_at > now() - interval '60 days' group by 1),
  pick as (
    select i.id, i.name, i.unit, i.category, greatest(i.current_stock, 0) as stock, i.current_stock < 0 as below, coalesce(u.today, 0) as today, c.at,
           (coalesce(u.q, 0) / 14 * greatest(i.cost_per_unit, 1) + 1) * least(extract(epoch from now() - coalesce(c.at, now() - interval '30 days')) / 86400, 30)
             * case when i.current_stock <= i.reorder_level then 1.5 else 1 end as score
      from ingredients i left join used u on u.ingredient_id = i.id left join counted c on c.ingredient_id = i.id
     where i.restaurant_id = auth_restaurant_id() and has_module('inventory') and i.is_active and i.track = 'exact' and i.liquor_kind is null
       and (coalesce(u.q, 0) > 0 or i.current_stock > 0 or i.current_stock < 0) and coalesce(c.at, '-infinity') < now() - interval '36 hours'
     order by score desc limit least(greatest(p_n, 1), 12))
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'unit', unit, 'category', category, 'stock', round(stock, 2), 'below', below, 'today', round(today, 2), 'counted', at) order by score desc), '[]') from pick
$f$;

revoke all on function public.pantry_today() from public, anon;
revoke all on function public.pantry_plan(date) from public, anon;
revoke all on function public.pantry_order(jsonb, date) from public, anon;
revoke all on function public.pantry_goods() from public, anon;
revoke all on function public.pantry_questions(integer) from public, anon;
grant execute on function public.pantry_today() to authenticated, service_role;
grant execute on function public.pantry_plan(date) to authenticated, service_role;
grant execute on function public.pantry_order(jsonb, date) to authenticated, service_role;
grant execute on function public.pantry_goods() to authenticated, service_role;
grant execute on function public.pantry_questions(integer) to authenticated, service_role;
notify pgrst, 'reload schema';
