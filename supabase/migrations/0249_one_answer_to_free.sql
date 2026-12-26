-- 0249 · One answer to "is this table free?" (2026-12-27)
--
-- The owner, with two pictures: T2 read "At table" on Orders and "Free · Ready to seat" on Tables at the same minute. A guest
-- with a booking had been seated there and had not ordered yet: reservation_set marks the table occupied, but Tables, Pulse,
-- the Control room's count, the front desk's count and the waiting list each worked "free" out their own way, most of them
-- from open orders alone. The rule is now one (apps/web/lib/floor.ts for the screens, the same here): an open order, else the
-- table's own mark (occupied), else being cleaned, else reserved — by hand, by a booking still to come today, or for a party in the
-- queue — and only then free. A table whose party was merged into another table's order is on that order.
--
-- Function bodies only: no table, no policy, no write. Grants and security are as they were (create or replace keeps them).
--   orders_floor         + 'booked': today's bookings still to come that have a table; + 'queued': tables held for the queue
--   dashboard_board      + 'free' on each table; a room booked for tonight counts as reserved, not ready
--   _walkin_free_tables  the table's own mark decides who is sitting; a hand-made Reserved is no longer given to the queue
--   table_pulse(_for)    occupied with no order = seated; being cleaned is a stage; held = reserved or booked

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
        where x.status = 'cancelled' and x.merged_into is not null and x.created_at >= now() - interval '3 days' limit 400) m), '[]'::jsonb)
  )
$function$;

CREATE OR REPLACE FUNCTION public.dashboard_board()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
  t0 timestamptz := (((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata');   -- 00:00 IST today
  figs jsonb;
begin
  begin
    figs := dashboard_figures();
  exception when others then
    figs := null;   -- no Control room for this login: the page draws without the money figures, as before
  end;

  return jsonb_build_object(
    'figs', figs,
    'open', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_no', o.order_no, 'created_at', o.created_at, 'type', o.type, 'customer_name', o.customer_name,
        'dining_tables', (select jsonb_build_object('name', t.name) from dining_tables t where t.id = o.table_id),
        'order_items', coalesce((select jsonb_agg(jsonb_build_object('qty', i.qty, 'price_snapshot', i.price_snapshot, 'status', i.status))
                                 from order_items i where i.order_id = o.id), '[]'::jsonb)))
      from orders o where o.status = 'open'), '[]'::jsonb),
    'kots', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'status', k.status, 'created_at', k.created_at))
      from kots k where k.status in ('pending', 'preparing', 'ready')), '[]'::jsonb),
    'low', coalesce((select jsonb_agg(to_jsonb(l)) from (
        select v.id, v.name, v.unit, v.current_stock, v.reorder_level from v_low_stock v limit 8) l), '[]'::jsonb),
    'tables', coalesce((select jsonb_agg(jsonb_build_object('status', t.status,
        -- free to seat: marked free, no open order, not being cleaned, no booking still to come today (0249)
        'free', t.status = 'free' and not exists (select 1 from orders o where o.table_id = t.id and o.status = 'open')
          and not exists (select 1 from table_cleanings c where c.table_id = t.id and c.status in ('pending', 'in_progress'))
          and not exists (select 1 from walkins w where w.restaurant_id = t.restaurant_id and w.status in ('waiting', 'called') and (w.table_id = t.id or t.id = any(w.table_ids)))
          and not exists (select 1 from orders m join orders b on b.id = m.merged_into left join orders c on c.id = b.merged_into
        where m.restaurant_id = t.restaurant_id and m.table_id = t.id and m.status = 'cancelled' and m.created_at >= now() - interval '3 days' and 'open' in (b.status, c.status))
          and not exists (select 1 from reservations r where r.restaurant_id = t.restaurant_id and r.table_id = t.id and r.status in ('requested', 'confirmed')
        and r.on_date = (now() at time zone 'Asia/Kolkata')::date and (r.on_date + r.at_time) >= (now() at time zone 'Asia/Kolkata') - interval '30 minutes'))) from dining_tables t), '[]'::jsonb),
    -- a room booked for tonight is reserved, whether or not hold_due has been by yet (0249; lib/floor.ts roomsNow)
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('status', case when r.status = 'available' and exists (select 1 from bookings b
        where b.room_id = r.id and b.status = 'reserved' and not b.is_block and b.check_in <= (now() at time zone 'Asia/Kolkata')::date
          and b.check_out > (now() at time zone 'Asia/Kolkata')::date) then 'reserved' else r.status::text end)) from rooms r), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'status', b.status, 'check_in', b.check_in, 'check_out', b.check_out, 'rate', b.rate,
        'rooms', (select jsonb_build_object('number', r.number) from rooms r where r.id = b.room_id),
        'guests', (select jsonb_build_object('full_name', g.full_name) from guests g where g.id = b.guest_id)))
      from bookings b where b.status in ('reserved', 'checked_in')), '[]'::jsonb),
    'hk', (select count(*) from housekeeping_tasks h where h.status <> 'done'),
    'online', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'status', q.status, 'gross', q.gross))
      from online_orders q where q.placed_at >= t0), '[]'::jsonb),
    -- the last few settlements, newest first
    'recent', coalesce((select jsonb_agg(x.j order by x.paid_at desc) from (
        select b.paid_at, jsonb_build_object('id', b.id, 'bill_no', b.bill_no, 'total', b.total, 'paid_at', b.paid_at,
          'payments', coalesce((select jsonb_agg(jsonb_build_object('method', p.method)) from payments p where p.bill_id = b.id), '[]'::jsonb)) j
        from bills b where b.status = 'paid' order by b.paid_at desc limit 6) x), '[]'::jsonb),
    -- who else is on the books, for the faces on the board
    'staff', coalesce((select jsonb_agg(to_jsonb(p)) from (
        select f.id, f.full_name, f.role from profiles f where f.role <> 'owner' limit 9) p), '[]'::jsonb)
  );
end $function$;

CREATE OR REPLACE FUNCTION public._walkin_free_tables(p_rid uuid)
 RETURNS TABLE(id uuid, name text, capacity integer, zone text, sort_order integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select t.id, t.name, t.capacity, t.zone, t.sort_order from dining_tables t
  where t.restaurant_id = p_rid
    and t.status = 'free'   -- 0249: a table marked occupied (a party seated, nothing ordered yet) or reserved is nobody else's
    and not exists (select 1 from orders o where o.table_id = t.id and o.status = 'open')
    and not exists (select 1 from orders m join orders b on b.id = m.merged_into left join orders c on c.id = b.merged_into
        where m.restaurant_id = p_rid and m.table_id = t.id and m.status = 'cancelled' and m.created_at >= now() - interval '3 days' and 'open' in (b.status, c.status))
    and not exists (select 1 from walkins w where w.restaurant_id = p_rid and (w.table_id = t.id or t.id = any(w.table_ids)) and w.status in ('waiting', 'called'))
    and not exists (select 1 from table_cleanings c where c.table_id = t.id and c.status in ('pending', 'in_progress'))
    and not exists (select 1 from reservations r where r.restaurant_id = p_rid and r.table_id = t.id
                      and r.status in ('requested', 'confirmed') and r.on_date = (now() at time zone 'Asia/Kolkata')::date
                      and (r.on_date + r.at_time) >= (now() at time zone 'Asia/Kolkata') - interval '30 minutes')
    and not exists (select 1 from reservations r where r.restaurant_id = p_rid and r.table_id = t.id
                      and r.held_at is not null and r.status in ('requested', 'confirmed'))
$function$;

CREATE OR REPLACE FUNCTION public.table_pulse()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); med jsonb; out jsonb;
begin
  med := dwell_medians(rid);
  with occ as (
    select t.id, t.name, t.capacity, t.status, o.id as order_id, coalesce(o.created_at, sw.seated_at, h.cleaning_at) as created_at, t.capacity as covers,
      sw.seated_at, h.cleaning_at, coalesce(h.held, false) as held,
      (select count(*) from order_items i where i.order_id = o.id and i.status <> 'cancelled') as items,
      (select count(*) from order_items i where i.order_id = o.id and i.status in ('served','ready')) as done,
      exists (select 1 from bills b where b.order_id = o.id and b.status = 'unpaid') as billed,
      dwell_pick(med, t.capacity, coalesce(o.created_at, sw.seated_at)) as dwell
    from dining_tables t
    -- the table's own open order; else the order its party was merged into (lib/merged.ts), once it is not waiting to be cleaned (0249)
    left join lateral (select x.* from (
        select o1.* from orders o1 where o1.table_id = t.id and o1.status = 'open'
        union all
        select o2.* from orders m join orders b on b.id = m.merged_into
          join orders o2 on o2.id = case when b.status = 'open' then b.id else b.merged_into end and o2.status = 'open'
         where m.restaurant_id = rid and m.table_id = t.id and m.status = 'cancelled' and m.created_at >= now() - interval '3 days'
           and not exists (select 1 from table_cleanings c where c.table_id = t.id and c.status in ('pending', 'in_progress'))) x
      order by (x.table_id is not distinct from t.id) desc, x.created_at desc limit 1) o on true
    -- 0249: marked occupied with no order yet = a party has sat down — a walk-in, a booking seated by the host, whoever. Since when:
    -- their own seating if it is known (and nothing was ordered there since), else now
    left join lateral (
      select coalesce(max(x.at), now()) as seated_at from (
        select w.seated_at as at from walkins w where w.restaurant_id = rid and (w.table_id = t.id or t.id = any(w.table_ids)) and w.status = 'seated'
        union all
        select r.seated_at from reservations r where r.restaurant_id = rid and r.table_id = t.id and r.status = 'seated') x
      where not exists (select 1 from orders o2 where o2.table_id = t.id and o2.created_at >= x.at)) sw on o.id is null and t.status = 'occupied'
    -- being cleaned, held, or booked for later today: not free either
    left join lateral (
      select (select c.created_at from table_cleanings c where c.table_id = t.id and c.status in ('pending', 'in_progress') limit 1) as cleaning_at,
        t.status = 'reserved' or exists (select 1 from reservations r where r.restaurant_id = rid and r.table_id = t.id and r.status in ('requested', 'confirmed')
        and r.on_date = (now() at time zone 'Asia/Kolkata')::date and (r.on_date + r.at_time) >= (now() at time zone 'Asia/Kolkata') - interval '30 minutes') as held) h on o.id is null and t.status <> 'occupied'
    where t.restaurant_id = rid
  ),
  est as (
    select *, extract(epoch from (now() - created_at)) / 60 as age,
      case
        when order_id is null and cleaning_at is not null then 10
        when order_id is null and seated_at is null then 0
        when order_id is null then greatest(15, round(dwell - extract(epoch from (now() - created_at)) / 60))
        when billed then 8
        when items > 0 and done = items then greatest(6, round(dwell * 0.22))
        when items > 0 and done > 0 then greatest(10, round(dwell - extract(epoch from (now() - created_at)) / 60))
        else greatest(15, round(dwell - extract(epoch from (now() - created_at)) / 60))
      end as mins_left,
      case when order_id is null and seated_at is not null then 'seated' when order_id is null and cleaning_at is not null then 'cleaning' when order_id is null then 'free' when billed then 'billed'
           when items > 0 and done = items then 'served' when done > 0 then 'eating' else 'ordered' end as stage
    from occ
  )
  select jsonb_build_object(
    'tables', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'capacity', capacity, 'stage', stage, 'covers', covers, 'held', held, 'age', coalesce(round(age), 0), 'mins_left', mins_left, 'free_at', to_char((now() + (mins_left || ' minutes')::interval) at time zone 'Asia/Kolkata', 'HH24:MI')) order by mins_left, name) from est), '[]'),
    'free_now', (select count(*) from est where stage = 'free' and not held and not exists (select 1 from walkins w where w.restaurant_id = rid and w.status in ('waiting', 'called') and (w.table_id = est.id or est.id = any(w.table_ids)))),
    'seats_free_now', coalesce((select sum(capacity) from est where stage = 'free' and not held and not exists (select 1 from walkins w where w.restaurant_id = rid and w.status in ('waiting', 'called') and (w.table_id = est.id or est.id = any(w.table_ids)))), 0),
    'next_free_min', (select min(mins_left) from est where stage <> 'free'),
    'avg_dwell', round(dwell_pick(med, 2, now())),
    'history_days', (select count(distinct (b.paid_at at time zone 'Asia/Kolkata')::date) from bills b where b.restaurant_id = rid and b.status = 'paid' and b.paid_at > now() - interval '90 days'))
  into out;
  return out;
end $function$;

CREATE OR REPLACE FUNCTION public.table_pulse_for(p_rid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare med jsonb; out jsonb;
begin
  med := dwell_medians(p_rid);
  with occ as (
    select t.id, t.name, t.capacity, o.id as order_id, coalesce(o.created_at, sw.seated_at) as created_at, t.capacity as covers, sw.seated_at, h.cleaning_at, coalesce(h.held, false) as held,
      (select count(*) from order_items i where i.order_id = o.id and i.status <> 'cancelled') as items,
      (select count(*) from order_items i where i.order_id = o.id and i.status in ('served','ready')) as done,
      exists (select 1 from bills b where b.order_id = o.id and b.status = 'unpaid') as billed,
      dwell_pick(med, t.capacity, coalesce(o.created_at, sw.seated_at)) as dwell
    from dining_tables t
    -- the table's own open order; else the order its party was merged into (lib/merged.ts), once it is not waiting to be cleaned (0249)
    left join lateral (select x.* from (
        select o1.* from orders o1 where o1.table_id = t.id and o1.status = 'open'
        union all
        select o2.* from orders m join orders b on b.id = m.merged_into
          join orders o2 on o2.id = case when b.status = 'open' then b.id else b.merged_into end and o2.status = 'open'
         where m.restaurant_id = p_rid and m.table_id = t.id and m.status = 'cancelled' and m.created_at >= now() - interval '3 days'
           and not exists (select 1 from table_cleanings c where c.table_id = t.id and c.status in ('pending', 'in_progress'))) x
      order by (x.table_id is not distinct from t.id) desc, x.created_at desc limit 1) o on true
    -- 0249: marked occupied with no order yet = a party has sat down — a walk-in, a booking seated by the host, whoever. Since when:
    -- their own seating if it is known (and nothing was ordered there since), else now
    left join lateral (
      select coalesce(max(x.at), now()) as seated_at from (
        select w.seated_at as at from walkins w where w.restaurant_id = p_rid and (w.table_id = t.id or t.id = any(w.table_ids)) and w.status = 'seated'
        union all
        select r.seated_at from reservations r where r.restaurant_id = p_rid and r.table_id = t.id and r.status = 'seated') x
      where not exists (select 1 from orders o2 where o2.table_id = t.id and o2.created_at >= x.at)) sw on o.id is null and t.status = 'occupied'
    -- being cleaned, held, or booked for later today: not free either
    left join lateral (
      select (select c.created_at from table_cleanings c where c.table_id = t.id and c.status in ('pending', 'in_progress') limit 1) as cleaning_at,
        t.status = 'reserved' or exists (select 1 from reservations r where r.restaurant_id = p_rid and r.table_id = t.id and r.status in ('requested', 'confirmed')
        and r.on_date = (now() at time zone 'Asia/Kolkata')::date and (r.on_date + r.at_time) >= (now() at time zone 'Asia/Kolkata') - interval '30 minutes') as held) h on o.id is null and t.status <> 'occupied'
    where t.restaurant_id = p_rid
  ),
  est as (select *, case when order_id is null and cleaning_at is not null then 10
                    -- held or booked: never "seat now" for someone else — a sitting's length, as if it were just taken
                    when order_id is null and seated_at is null and held then greatest(15, round(dwell_pick(med, capacity, now())))
                    when order_id is null and seated_at is null then 0
                    when order_id is null then greatest(15, round(dwell - extract(epoch from (now() - created_at)) / 60))
                    when billed then 8 when items > 0 and done = items then greatest(6, round(dwell * 0.22))
                    when items > 0 and done > 0 then greatest(10, round(dwell - extract(epoch from (now() - created_at)) / 60))
                    else greatest(15, round(dwell - extract(epoch from (now() - created_at)) / 60)) end as mins_left from occ)
  select jsonb_build_object('tables', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'capacity', capacity, 'mins_left', mins_left) order by mins_left) from est), '[]')) into out;
  return out;
end $function$;
