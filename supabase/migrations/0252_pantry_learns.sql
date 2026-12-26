-- 0252 · Smart Pantry, step 4 (2026-12-27): the pantry notices.
--
--  pantry_smart()      runs out soon (and how many of which dish that is) · use first (what came longest ago and does not keep) ·
--                      a price that moved, and what it does to a plate · a supplier who was cheaper · why something is always short.
--                      Once a day it also learns the low levels: an item whose level nobody typed (reorder_auto) gets what the
--                      kitchen uses until the next delivery can come. A level a person typed is never touched.
--  pantry_let_learn()  an owner's or a manager's yes to learning the levels of the items that were typed by hand before this.
--  pantry_fix_recipe() the owner's or a manager's yes to "the biryani uses 160 g, not 140 g".
create table if not exists public.pantry_state (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade, learned_on date, learned jsonb not null default '[]');
alter table public.pantry_state enable row level security;
drop policy if exists pantry_state_read on public.pantry_state;
create policy pantry_state_read on public.pantry_state for select to authenticated using (restaurant_id = (select auth_restaurant_id()));
revoke all on public.pantry_state from anon, authenticated;
grant select on public.pantry_state to authenticated;

/** days a thing keeps when its own number is not set */
create or replace function public._keeps(p_category text, p_days integer) returns integer
language sql immutable set search_path to 'public' as $f$
  select coalesce(p_days, case p_category when 'seafood' then 1 when 'meat' then 2 when 'dairy' then 5 when 'vegetable' then 6 when 'fruit' then 6 end)
$f$;
revoke all on function public._keeps(text, integer) from public, anon;
grant execute on function public._keeps(text, integer) to authenticated, service_role;

create or replace function public._pantry_learn(p_rid uuid) returns void
language plpgsql security definer set search_path to 'public' as $f$
declare today date := (now() at time zone 'Asia/Kolkata')::date; done jsonb;
begin
  insert into pantry_state(restaurant_id, learned_on) values (p_rid, today)
    on conflict (restaurant_id) do update set learned_on = today where pantry_state.learned_on is distinct from today;
  if not found then return; end if;                       -- learned today already (two phones: the first one did it)
  with used as (
    select ingredient_id, -sum(qty) as q, count(distinct (created_at at time zone 'Asia/Kolkata')::date) as days, min(created_at) as first
      from stock_ledger where restaurant_id = p_rid and reason = 'sale' and created_at > now() - interval '28 days' group by 1),
  next as (
    select i.id, i.name, i.unit, i.reorder_level as was,
           _pantry_round(u.q / greatest(1, least(28, extract(epoch from now() - u.first) / 86400)) * (coalesce(s.lead_days, 1) + 1.5), i.unit::text) as level
      from ingredients i join used u on u.ingredient_id = i.id
      left join lateral (select p.supplier_id from purchase_items pi join purchases p on p.id = pi.purchase_id
                          where pi.ingredient_id = i.id and p.undone_at is null order by p.purchased_at desc, p.created_at desc limit 1) lp on true
      left join suppliers s on s.id = lp.supplier_id
     where i.restaurant_id = p_rid and i.is_active and i.reorder_auto and i.track = 'exact' and i.liquor_kind is null and u.days >= 7 and u.q > 0),
  set_ as (
    update ingredients i set reorder_level = n.level from next n
     where i.id = n.id and n.level > 0 and abs(n.level - n.was) > 0.2 * greatest(n.level, n.was) returning i.id, n.name, n.unit, n.was, n.level)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'unit', unit, 'was', was, 'now', level) order by name), '[]') into done from set_;
  update pantry_state set learned = done where restaurant_id = p_rid;
end $f$;
revoke all on function public._pantry_learn(uuid) from public, anon, authenticated;

create or replace function public.pantry_smart() returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare rid uuid := auth_restaurant_id(); out jsonb;
begin
  if rid is null or not has_module('inventory') then return null; end if;
  perform _pantry_learn(rid);
  with items as (select * from ingredients where restaurant_id = rid and is_active and liquor_kind is null),
  used as (select ingredient_id, -sum(qty) / greatest(1, least(28, extract(epoch from now() - min(created_at)) / 86400)) as a_day, count(distinct (created_at at time zone 'Asia/Kolkata')::date) as days
             from stock_ledger where restaurant_id = rid and reason = 'sale' and created_at > now() - interval '28 days' group by 1),
  sold as (select oi.menu_item_id, sum(oi.qty) as n from order_items oi join orders o on o.id = oi.order_id
            where oi.restaurant_id = rid and oi.status <> 'cancelled' and o.created_at > now() - interval '28 days' group by 1),
  eats as (select r.ingredient_id, r.menu_item_id, m.name as dish, r.qty as per, s.n * r.qty as q, sum(s.n * r.qty) over (partition by r.ingredient_id) as all_q,
                  row_number() over (partition by r.ingredient_id order by s.n * r.qty desc) as k
             from recipe_items r join sold s on s.menu_item_id = r.menu_item_id join menu_items m on m.id = r.menu_item_id and m.is_active
            where m.restaurant_id = rid and r.qty > 0),
  top as (select * from eats where k = 1),
  bought as (select pi.ingredient_id, pi.qty, pi.unit_cost, p.purchased_at, p.created_at, p.supplier_id, coalesce(s.name, nullif(btrim(p.supplier), '')) as supplier,
                    row_number() over (partition by pi.ingredient_id order by p.purchased_at desc, p.created_at desc) as k,
                    sum(pi.qty) over (partition by pi.ingredient_id order by p.purchased_at desc, p.created_at desc) as upto
               from purchase_items pi join purchases p on p.id = pi.purchase_id left join suppliers s on s.id = p.supplier_id
              where p.restaurant_id = rid and p.undone_at is null and pi.qty > 0 and p.purchased_at > current_date - 90),
  run_out as (
    select i.id, i.name, i.unit, i.current_stock as stock, i.current_stock / u.a_day as days, t.dish, floor(i.current_stock / t.per) as plates
      from items i join used u on u.ingredient_id = i.id left join top t on t.ingredient_id = i.id
     where i.track = 'exact' and u.a_day > 0 and u.days >= 3 and i.current_stock > 0 and i.current_stock / u.a_day < 1.5 order by i.current_stock / u.a_day limit 5),
  -- what is on the shelf is what came last: the oldest delivery still partly there is the one that must go first. Far past its
  -- days it is not on the shelf at all, the count is wrong: that is tonight's question, never "use it"
  first_out as (
    select i.id, i.name, i.unit, least(i.current_stock - (b.upto - b.qty), b.qty) as qty, current_date - b.purchased_at as age, _keeps(i.category, i.shelf_days) as keeps
      from items i join bought b on b.ingredient_id = i.id
     where i.current_stock > 0 and i.track = 'exact' and b.upto - b.qty < i.current_stock and b.upto >= i.current_stock
       and _keeps(i.category, i.shelf_days) is not null and current_date - b.purchased_at between _keeps(i.category, i.shelf_days) and _keeps(i.category, i.shelf_days) * 2 + 1
     order by (current_date - b.purchased_at)::numeric / _keeps(i.category, i.shelf_days) desc limit 5),
  prices as (
    select i.id, i.name, i.unit, b.unit_cost as was, a.unit_cost as now_, a.supplier, a.purchased_at, t.dish, (a.unit_cost - b.unit_cost) * t.per as plate
      from items i join bought a on a.ingredient_id = i.id and a.k = 1 join bought b on b.ingredient_id = i.id and b.k = 2 left join top t on t.ingredient_id = i.id
     where a.unit_cost > 0 and b.unit_cost > 0 and abs(a.unit_cost - b.unit_cost) / b.unit_cost >= 0.08 and a.purchased_at >= current_date - 7
     order by abs(a.unit_cost - b.unit_cost) * a.qty desc limit 5),
  by_sup as (select distinct on (ingredient_id, coalesce(supplier_id::text, lower(supplier))) * from bought
              where supplier is not null and unit_cost > 0 and purchased_at > current_date - 45 order by ingredient_id, coalesce(supplier_id::text, lower(supplier)), k),
  cheaper as (
    select distinct on (i.id) i.id, i.name, i.unit, o.supplier, o.unit_cost as price, a.supplier as now_from, a.unit_cost as now_price, (a.unit_cost - o.unit_cost) * a.qty as saves
      from items i join by_sup a on a.ingredient_id = i.id and a.k = 1 join by_sup o on o.ingredient_id = i.id and o.supplier <> a.supplier and o.unit_cost < a.unit_cost * 0.97
     order by i.id, o.unit_cost),
  -- each count against what the recipes said was used since the count before it
  counts as (select l.ingredient_id, l.created_at, l.qty as gap, lag(l.created_at) over (partition by l.ingredient_id order by l.created_at) as before,
                    row_number() over (partition by l.ingredient_id order by l.created_at desc) as k
               from stock_ledger l where l.restaurant_id = rid and l.reason = 'adjustment' and l.ref_type = 'count' and l.created_at > now() - interval '60 days'),
  gaps as (select c.ingredient_id, c.gap, u.q from counts c cross join lateral (
             select -sum(s.qty) as q from stock_ledger s where s.ingredient_id = c.ingredient_id and s.reason = 'sale' and s.created_at > c.before and s.created_at <= c.created_at) u
            where c.k <= 4 and c.before is not null and u.q > 0),
  short as (
    select i.id, i.name, i.unit, count(*) as n, -sum(g.gap) / sum(g.q) as pct, -sum(g.gap) as lost, -sum(g.gap) * i.cost_per_unit as value,
           bool_and(g.gap < 0) and count(*) >= 3 and coalesce(stddev_samp(-g.gap / g.q), 0) <= 0.4 * avg(-g.gap / g.q) as steady
      from gaps g join items i on i.id = g.ingredient_id where i.track = 'exact' group by i.id, i.name, i.unit, i.cost_per_unit
    having -sum(g.gap) / sum(g.q) between 0.05 and 0.8)
  select jsonb_build_object(
    'run_out', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'unit', unit, 'stock', round(stock, 2), 'days', round(days::numeric, 1), 'dish', dish, 'plates', plates) order by days) from run_out), '[]'),
    'use_first', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'unit', unit, 'qty', round(qty, 2), 'age', age, 'keeps', keeps)) from first_out), '[]'),
    'prices', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'unit', unit, 'was', was, 'now', now_, 'supplier', supplier, 'on', purchased_at, 'dish', dish, 'plate', round(plate, 2))) from prices), '[]'),
    'cheaper', coalesce((select jsonb_agg(to_jsonb(c) order by saves desc) from (select id, name, unit, supplier, price, now_from, now_price, round(saves, 0) as saves from cheaper where saves >= 1 order by saves desc limit 5) c), '[]'),
    'short', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'unit', s.unit, 'counts', s.n, 'pct', round(s.pct * 100), 'lost', round(s.lost, 2), 'value', round(s.value),
        'why', case when s.steady then 'recipe' else 'loss' end,
        'dish', case when s.steady and t.q >= 0.5 * t.all_q then t.dish end, 'dish_id', case when s.steady and t.q >= 0.5 * t.all_q then t.menu_item_id end,
        'per', case when s.steady and t.q >= 0.5 * t.all_q then t.per end, 'better', case when s.steady and t.q >= 0.5 * t.all_q then round(t.per * (1 + s.pct * t.all_q / t.q), 3) end) order by s.value desc)
      from (select * from short order by value desc limit 5) s left join top t on t.ingredient_id = s.id), '[]'),
    'by_hand', (select count(*) from items i join used u on u.ingredient_id = i.id where not i.reorder_auto and i.track = 'exact' and u.days >= 7),
    'learned', coalesce((select learned from pantry_state where restaurant_id = rid), '[]')) into out;
  return out;
end $f$;
revoke all on function public.pantry_smart() from public, anon;
grant execute on function public.pantry_smart() to authenticated, service_role;

create or replace function public.pantry_let_learn() returns integer
language plpgsql security definer set search_path to 'public' as $f$
declare rid uuid := auth_restaurant_id(); n int;
begin
  if rid is null or coalesce(auth_role()::text, '') not in ('owner', 'manager') then raise exception 'Only the owner or a manager can switch this on.' using errcode = '42501'; end if;
  update ingredients set reorder_auto = true where restaurant_id = rid and is_active and not reorder_auto and track = 'exact' and liquor_kind is null;
  get diagnostics n = row_count;
  update pantry_state set learned_on = null where restaurant_id = rid;   -- learn at the next look, not tomorrow
  return n;
end $f$;
revoke all on function public.pantry_let_learn() from public, anon;
grant execute on function public.pantry_let_learn() to authenticated, service_role;

create or replace function public.pantry_fix_recipe(p_dish uuid, p_ingredient uuid, p_qty numeric) returns void
language plpgsql security definer set search_path to 'public' as $f$
declare rid uuid := auth_restaurant_id(); was numeric; dn text; iname text; u text;
begin
  if rid is null or coalesce(auth_role()::text, '') not in ('owner', 'manager') then raise exception 'Only the owner or a manager can change a recipe.' using errcode = '42501'; end if;
  select r.qty, m.name, i.name, i.unit into was, dn, iname, u from recipe_items r join menu_items m on m.id = r.menu_item_id join ingredients i on i.id = r.ingredient_id
   where r.menu_item_id = p_dish and r.ingredient_id = p_ingredient and r.restaurant_id = rid for update of r;
  if was is null then raise exception 'That recipe has changed. Open the dish in Menu.'; end if;
  if p_qty is null or p_qty < was * 0.4 or p_qty > was * 2.5 then raise exception 'That is too big a change for one step. Open the dish in Menu.'; end if;
  update recipe_items set qty = p_qty where menu_item_id = p_dish and ingredient_id = p_ingredient and restaurant_id = rid;
  perform audit_log(rid, 'recipe.fix', 'menu_item', p_dish, format('%s: %s %s → %s %s', dn, iname, trim_scale(was), trim_scale(p_qty), u), 'the counts were short', jsonb_build_object('qty', was), jsonb_build_object('qty', p_qty), null);
end $f$;
revoke all on function public.pantry_fix_recipe(uuid, uuid, numeric) from public, anon;
grant execute on function public.pantry_fix_recipe(uuid, uuid, numeric) to authenticated, service_role;
notify pgrst, 'reload schema';
