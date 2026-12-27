-- 0257 · What to do now: the waiter card and the kitchen card (2026-12-27)
--
-- The owner, after the plan (docs/decisions.md): "one card for each job that says what to do now". Two add-ons, both off by default and
-- not in default_features(): waiter-card and kitchen-card (packages/shared/src/features.ts). With an add-on off its screen reads what
-- it read before: `next` is null and none of the reads under it run.
--
--   orders_floor()     + 'next': food at the pass (since when, whose order), parties seated with nothing ordered
--   kitchen_board()    + 'next': minutes per dish still to cook, when each ticket was started, is today's learning due
--   dish_times         how long a dish takes in this kitchen, learned from its own tickets; dish_times_day: the day it last learned
--   learn_dish_times() once a day, asked by the kitchen screen after it is drawn — never inside an order, a bump or the board
--   guest_usual()      what a guest, by phone number, orders again and again
--
-- Everything the two board functions had is unchanged (0249, 0216): still one request, still SECURITY INVOKER themselves.

create table if not exists public.dish_times (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  minutes numeric(5,1) not null, alone boolean not null, tickets integer not null, updated_at timestamptz not null default now(),
  primary key (menu_item_id));
create index if not exists dish_times_rid_idx on public.dish_times(restaurant_id);
create table if not exists public.dish_times_day (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade, learned_on date not null);
alter table public.dish_times enable row level security;
alter table public.dish_times_day enable row level security;
drop policy if exists dish_times_read on public.dish_times;
create policy dish_times_read on public.dish_times for select to authenticated using (restaurant_id = (select auth_restaurant_id()));
drop policy if exists dish_times_day_read on public.dish_times_day;
create policy dish_times_day_read on public.dish_times_day for select to authenticated using (restaurant_id = (select auth_restaurant_id()));
revoke all on public.dish_times, public.dish_times_day from anon, authenticated;
grant select on public.dish_times, public.dish_times_day to authenticated;

-- Each card's own reads sit in a function of their own that looks at the switch first and stops there: written inside the two boards they
-- were planned on every open even with the switch off (+3 ms of 14 and of 24, measured). SECURITY DEFINER, so the property is asked for once
-- and not once per table read; every read below is held to `rid`, and they give nothing a signed-in person of the property cannot
-- already read from orders, kots and the queue.
create or replace function public._card_on(p_rid uuid, p_key text) returns boolean
language sql stable security definer set search_path = public as $f$
  -- effective_features() for one property; default_features() never holds these two, so it is not asked
  select coalesce((select p_key = any(coalesce(r.enabled_features, (select p.features from plans p where p.is_active and r.property_type::text = any(p.property_types) order by p.key limit 1)))
    from restaurants r where r.id = p_rid), false)
$f$;
revoke all on function public._card_on(uuid, text) from public, anon, authenticated;
create or replace function public.floor_next() returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare rid uuid := auth_restaurant_id();
begin
  if rid is null or not _card_on(rid, 'waiter-card') then return null; end if;
  return jsonb_build_object(
    'ready', coalesce((select jsonb_agg(jsonb_build_object('kot', k.id, 'order', o.id, 'table_id', o.table_id, 'by', o.created_by, 'at', k.ready_at,
        'what', (select string_agg(i.qty || ' ' || i.name_snapshot, ', ' order by i.created_at) from order_items i where i.kot_id = k.id and i.status <> 'cancelled')) order by k.ready_at)
      from kots k join orders o on o.id = k.order_id
      where k.restaurant_id = rid and k.status = 'ready' and k.ready_at >= now() - interval '12 hours' and o.status = 'open' and o.type = 'dine_in' and o.table_id is not null), '[]'::jsonb),
    'seated', coalesce((select jsonb_object_agg(x.id, x.at) from (
        select t.id, greatest(
          (select max(w.seated_at) from walkins w where w.restaurant_id = t.restaurant_id and w.status = 'seated' and (w.table_id = t.id or t.id = any(w.table_ids)) and w.seated_at >= now() - interval '3 hours'),
          (select max(r.seated_at) from reservations r where r.restaurant_id = t.restaurant_id and r.table_id = t.id and r.status = 'seated' and r.seated_at >= now() - interval '3 hours')) as at
        from dining_tables t where t.restaurant_id = rid and t.status = 'occupied' and not exists (select 1 from orders o where o.table_id = t.id and o.status = 'open')) x where x.at is not null), '{}'::jsonb)
  );
end $f$;

create or replace function public.board_next(p_since timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare rid uuid := auth_restaurant_id();
begin
  if rid is null or not _card_on(rid, 'kitchen-card') then return null; end if;
  return jsonb_build_object(
    'mins', coalesce((select jsonb_object_agg(i.id, coalesce(case when d.alone then d.minutes end, m.prep_minutes, d.minutes))
      from kots k join order_items i on i.kot_id = k.id join menu_items m on m.id = i.menu_item_id left join dish_times d on d.menu_item_id = m.id
      where k.restaurant_id = rid and k.status in ('pending', 'preparing') and k.created_at >= p_since and not k.held and i.status in ('pending', 'preparing')), '{}'::jsonb),
    'started', coalesce((select jsonb_object_agg(k.id, k.started_at) from kots k
      where k.restaurant_id = rid and k.status = 'preparing' and k.created_at >= p_since and k.started_at is not null), '{}'::jsonb),
    'learn', not exists (select 1 from dish_times_day y where y.restaurant_id = rid and y.learned_on = (now() at time zone 'Asia/Kolkata')::date)
  );
end $f$;

revoke all on function public.floor_next(), public.board_next(timestamptz) from public, anon;
grant execute on function public.floor_next(), public.board_next(timestamptz) to authenticated;

CREATE OR REPLACE FUNCTION public.orders_floor()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'tables', coalesce((select jsonb_agg(to_jsonb(t) order by t.sort_order) from dining_tables t), '[]'::jsonb),
    -- a printed, unpaid bill turns the table violet ("Bill"); each dish's own time decides LATE
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_no', o.order_no, 'type', o.type, 'table_id', o.table_id, 'customer_name', o.customer_name,
        'status', o.status, 'created_at', o.created_at, 'token_no', o.token_no,
        'bills', coalesce((select jsonb_agg(jsonb_build_object('status', b.status)) from bills b where b.order_id = o.id), '[]'::jsonb),
        'order_items', coalesce((select jsonb_agg(jsonb_build_object(
            'id', i.id, 'name_snapshot', i.name_snapshot, 'qty', i.qty, 'price_snapshot', i.price_snapshot, 'status', i.status,
            'created_at', i.created_at, 'gst_rate', i.gst_rate, 'vat_rate', i.vat_rate, 'notes', i.notes)) from order_items i where i.order_id = o.id), '[]'::jsonb)
      ) order by o.created_at) from orders o where o.status = 'open'), '[]'::jsonb),
    -- today's bookings still to come (half an hour's grace) that have a table: that table is not Free (0249)
    'booked', coalesce((select jsonb_agg(jsonb_build_object('table_id', r.table_id, 'at_time', r.at_time, 'guest_name', r.guest_name) order by r.at_time)
      from reservations r where r.table_id is not null and r.status in ('requested', 'confirmed') and r.on_date = (now() at time zone 'Asia/Kolkata')::date
        and (r.on_date + r.at_time) >= (now() at time zone 'Asia/Kolkata') - interval '30 minutes'), '[]'::jsonb),
    -- and the tables held for a party in the queue (0164, 0180)
    'queued', coalesce((select jsonb_agg(jsonb_build_object('name', w.name, 'table_id', w.table_id, 'table_ids', w.table_ids))
      from walkins w where w.status in ('waiting', 'called') and w.table_id is not null), '[]'::jsonb),
    -- tables calling from their QR in the last half hour (0103)
    'calls', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'table_id', c.table_id, 'kind', c.kind, 'created_at', c.created_at) order by c.created_at)
      from service_calls c where c.status = 'open' and c.created_at >= now() - interval '30 minutes'), '[]'::jsonb),
    -- tables paid and left, not yet cleaned (0111)
    'cleans', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'table_id', k.table_id, 'status', k.status, 'created_at', k.created_at,
        'assigned_to', k.assigned_to, 'taken_by', k.taken_by, 'taken_at', k.taken_at))
      from table_cleanings k where k.status in ('pending', 'in_progress')), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'role', p.role, 'department', p.department, 'position', p.position))
      from profiles p where p.is_active), '[]'::jsonb),
    -- orders placed from a table's QR, waiting to be accepted into the kitchen (2026-10-27)
    'qr', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'table_id', q.table_id, 'display_id', q.display_id, 'gross', q.gross, 'items', q.items, 'created_at', q.created_at) order by q.created_at)
      from online_orders q where q.status = 'new' and q.order_id is null and q.table_id is not null and q.created_at >= now() - interval '12 hours'), '[]'::jsonb),
    -- the tables merged into an open order (lib/merged.ts mergedRows: three days back, at most 400)
    'merged_from', coalesce((select jsonb_agg(to_jsonb(m)) from (
        select x.id, x.table_id, x.merged_into from orders x
        where x.status = 'cancelled' and x.merged_into is not null and x.created_at >= now() - interval '3 days' limit 400) m), '[]'::jsonb),
    -- 0257, the waiter card (null while the add-on is off): what stands at the pass, since when and
    -- whose order it is; and since when a party has been sitting at a table that has not ordered
    'next', floor_next()
  )
$function$;

create or replace function public.kitchen_board(p_since timestamptz, p_recent timestamptz) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    -- the last day's live tickets, oldest first, at most 200 (anything older is counted in `stale`)
    'kots', coalesce((select jsonb_agg(x.j order by x.created_at) from (
        select k.created_at, jsonb_build_object(
          'id', k.id, 'kot_no', k.kot_no, 'status', k.status, 'created_at', k.created_at, 'held', k.held, 'started_by', k.started_by,
          'cook', (select p.full_name from profiles p where p.id = k.started_by and p.restaurant_id = auth_restaurant_id()),
          'online_orders', (select jsonb_build_object('display_id', q.display_id, 'external_id', q.external_id, 'table_id', q.table_id, 'room_id', q.room_id,
              'order_channels', (select jsonb_build_object('kind', c.kind, 'label', c.label) from order_channels c where c.id = q.channel_id))
            from online_orders q where q.id = k.online_order_id),
          'orders', (select jsonb_build_object('order_no', o.order_no, 'type', o.type, 'customer_name', o.customer_name, 'token_no', o.token_no,
              'promised_at', o.promised_at, 'notes', o.notes,
              'dining_tables', (select jsonb_build_object('name', t.name) from dining_tables t where t.id = o.table_id))
            from orders o where o.id = k.order_id),
          'order_items', coalesce((select jsonb_agg(jsonb_build_object(
              'id', i.id, 'name_snapshot', i.name_snapshot, 'qty', i.qty, 'status', i.status, 'notes', i.notes, 'addons', i.addons,
              'components', i.components, 'course', i.course,
              'menu_items', (select jsonb_build_object('station', m.station,
                  'categories', (select jsonb_build_object('station', g.station) from categories g where g.id = m.category_id))
                from menu_items m where m.id = i.menu_item_id)))
            from order_items i where i.kot_id = k.id), '[]'::jsonb)) j
        from kots k
        where k.status in ('pending', 'preparing', 'ready') and k.created_at >= p_since
        order by k.created_at limit 200) x), '[]'::jsonb),
    'needs', kots_needs_live(),
    'stale', stale_kot_count(24),
    -- the recall strip: what left the board since p_recent, newest first
    'bumped', coalesce((select jsonb_agg(x.j order by x.served_at desc) from (
        select k.served_at, jsonb_build_object('id', k.id, 'kot_no', k.kot_no, 'served_at', k.served_at,
          'orders', (select jsonb_build_object('order_no', o.order_no, 'type', o.type, 'customer_name', o.customer_name,
              'dining_tables', (select jsonb_build_object('name', t.name) from dining_tables t where t.id = o.table_id))
            from orders o where o.id = k.order_id)) j
        from kots k
        where k.status = 'served' and k.served_at >= p_recent
        order by k.served_at desc limit 6) x), '[]'::jsonb),
    -- 0257, the kitchen card (null while the add-on is off): how long each dish still to cook takes — learned from this kitchen's own
    -- tickets, else the menu's prep minutes — when each ticket was started, and whether today's learning is still to be done
    'next', board_next(p_since)
  )
$$;

/** From Start cooking to Food ready, over 60 days and at most 3000 tickets. A ticket of one dish says that dish's own time (alone:
 *  the middle of three or more). A dish only ever cooked with others has the quick quarter of five or more — its ticket waited for the
 *  slowest dish — and the menu's own prep minutes are preferred to that. Under a minute is a tap put right, over 90 one forgotten. */
create or replace function public.learn_dish_times() returns boolean
language plpgsql security definer set search_path to 'public' as $f$
declare rid uuid := auth_restaurant_id(); today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if rid is null or not has_module('kitchen') or not has_feature('kitchen-card') then return false; end if;
  insert into dish_times_day(restaurant_id, learned_on) values (rid, today)
    on conflict (restaurant_id) do update set learned_on = today where dish_times_day.learned_on is distinct from today;
  if not found then return false; end if;                 -- another screen learned today already
  with t as (
    select k.id, extract(epoch from k.ready_at - k.started_at) / 60 as m from kots k
     where k.restaurant_id = rid and k.ready_at >= now() - interval '60 days' and k.started_at is not null
       and k.ready_at - k.started_at between interval '1 minute' and interval '90 minutes'
     order by k.ready_at desc limit 3000),
  l as (select distinct t.id, t.m, i.menu_item_id from t join order_items i on i.kot_id = t.id where i.status <> 'cancelled' and i.menu_item_id is not null),
  c as (select l.*, count(*) over (partition by l.id) = 1 as alone from l),
  s as (
    select menu_item_id, true as alone, percentile_cont(0.5) within group (order by m) as mins, count(*) as n from c where alone group by 1 having count(*) >= 3
    union all
    select menu_item_id, false, percentile_cont(0.25) within group (order by m), count(*) from c group by 1 having count(*) >= 5)
  insert into dish_times(restaurant_id, menu_item_id, minutes, alone, tickets)
    select distinct on (menu_item_id) rid, menu_item_id, round(mins::numeric, 1), alone, n from s order by menu_item_id, alone desc
    on conflict (menu_item_id) do update set minutes = excluded.minutes, alone = excluded.alone, tickets = excluded.tickets, updated_at = now();
  return true;
end $f$;
revoke all on function public.learn_dish_times() from public, anon;
grant execute on function public.learn_dish_times() to authenticated;

/** The dishes this guest has had on two or more of their last 20 orders here, the most often first — for "Usual" at the till. Dishes
 *  only: no name, no money, no dates. */
create or replace function public.guest_usual(p_phone text) returns jsonb
language sql stable security definer set search_path to 'public' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.menu_item_id, 'variant_id', x.variant_id, 'n', x.n) order by x.n desc, x.last desc), '[]'::jsonb) from (
    select i.menu_item_id, (array_agg(i.variant_id order by i.created_at desc))[1] as variant_id, count(distinct i.order_id) as n, max(i.created_at) as last
      from (select o.id from customers c join orders o on o.customer_id = c.id
             where c.restaurant_id = auth_restaurant_id() and c.phone = norm_phone(p_phone) and o.restaurant_id = c.restaurant_id and o.status <> 'cancelled'
             order by o.created_at desc limit 20) o
      join order_items i on i.order_id = o.id
     where i.status <> 'cancelled' and i.menu_item_id is not null
     group by 1 having count(distinct i.order_id) >= 2 order by n desc, last desc limit 6) x
  where has_module('orders') and has_feature('waiter-card')
$f$;
revoke all on function public.guest_usual(text) from public, anon;
grant execute on function public.guest_usual(text) to authenticated;
