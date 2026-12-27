-- 0259 · Live (the owner, 2026-12-28): one page for the owner and managers — every table, room and the kitchen in one picture; what to get
-- ready, and when; how much today will come to and what will run out. The add-on `live`, off by default. No other screen reads any of it.
--
--   live_board()      the page's one read (with orders_floor() beside it). What a normal day looks like is worked out once a day per
--                     property and kept (day_shape), so opening the page again costs no history.
--   Get ready         a party of party_min or more: the kitchen kitchen_min before, the table table_min before; a guest arriving today
--                     whose room is not clean and has no cleaning job. `autopilot.mode`: off · suggest (a person taps Send) · auto.
--   autopilot_tick()  auto only: raises the due jobs (once each: jobs.ref) and drops an untouched one whose booking was cancelled. It is
--                     asked in place of clean_auto_assign() — which it calls first, unchanged — so no device asks the server more often.
-- Money, a cancelled bill and a refund are never touched by any of this.

create table if not exists public.autopilot (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  mode text not null default 'suggest' check (mode in ('off', 'suggest', 'auto')),
  party_min int not null default 6 check (party_min between 1 and 500),
  kitchen_min int not null default 75 check (kitchen_min between 5 and 720),
  table_min int not null default 30 check (table_min between 5 and 240),
  room_min int not null default 90 check (room_min between 15 and 720),
  ran_at timestamptz
);
create table if not exists public.day_shape (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  for_day date not null,
  shape jsonb not null
);
-- only the functions below read or write these two
alter table public.autopilot enable row level security;
alter table public.day_shape enable row level security;
revoke all on public.autopilot, public.day_shape from anon, authenticated;

alter table public.jobs add column if not exists ref text;
create unique index if not exists jobs_ref_once on public.jobs (restaurant_id, ref) where ref is not null;
alter table public.jobs drop constraint if exists jobs_source_check;
alter table public.jobs add constraint jobs_source_check check (source in ('manual', 'repeat', 'auto'));

-- a job the app raises is nobody's: _job_who (0113) wrote down whoever's device happened to ask, and that person's bell stayed quiet.
-- The body is the live one; only the created_by line knows 'auto'.
create or replace function public._job_who()
returns trigger language plpgsql security definer set search_path = public as $$
declare me uuid := _clean_me();
begin
  if tg_op = 'INSERT' then
    if new.source <> 'auto' then new.created_by := coalesce(new.created_by, me); end if;
    if new.due_at is null then new.due_at := now() + _job_target(new.priority); end if;
    if new.assigned_to is not null or new.labourer_id is not null then new.assigned_at := coalesce(new.assigned_at, now()); new.assigned_by := coalesce(new.assigned_by, me); end if;
    return new;
  end if;
  if new.assigned_to is distinct from old.assigned_to or new.labourer_id is distinct from old.labourer_id then
    if new.assigned_to is null and new.labourer_id is null then new.assigned_by := null; new.assigned_at := null;
    else new.assigned_by := coalesce(me, new.assigned_by); new.assigned_at := now(); end if;
  end if;
  if new.status = 'in_progress' and old.status <> 'in_progress' then
    new.taken_by := coalesce(new.taken_by, me); new.taken_at := coalesce(new.taken_at, now());
  elsif new.status = 'pending' and old.status = 'in_progress' then
    new.taken_by := null; new.taken_at := null;
  end if;
  if new.status in ('done', 'skipped') and old.status not in ('done', 'skipped') then
    new.done_by := coalesce(new.done_by, me); new.done_at := coalesce(new.done_at, now());
  end if;
  return new;
end $$;

-- what there is to get ready today, whether or not it was sent yet
create or replace function public._ready_steps(p_rid uuid)
returns table (ref text, kind text, title text, department text, category text, at timestamptz, due timestamptz, room_id uuid, table_id uuid, party int, guest text)
language sql stable security definer set search_path = public as $$
  with a as (select coalesce(x.party_min, 6) party_min, coalesce(x.kitchen_min, 75) kitchen_min, coalesce(x.table_min, 30) table_min, coalesce(x.room_min, 90) room_min,
                    (now() at time zone 'Asia/Kolkata')::date today, coalesce(r.check_in_time, time '14:00') cin
             from restaurants r left join autopilot x on x.restaurant_id = r.id where r.id = p_rid),
  b as (select v.id, v.party_size, v.guest_name, v.table_id, t.name tname, (v.on_date + v.at_time) at time zone 'Asia/Kolkata' ts,
               to_char(v.on_date + v.at_time, 'FMHH12:MI am') hm
        from a join reservations v on v.restaurant_id = p_rid and v.on_date = a.today and v.status in ('requested', 'confirmed') and v.party_size >= a.party_min
        left join dining_tables t on t.id = v.table_id
        where (v.on_date + v.at_time) at time zone 'Asia/Kolkata' > now() - interval '15 minutes')
  select 'k:' || b.id, 'kitchen', 'Prep for ' || b.party_size || ' · ' || b.hm, 'kitchen', 'kitchen', b.ts - make_interval(mins => a.kitchen_min), b.ts, null::uuid, b.table_id, b.party_size, b.guest_name from a, b
  union all
  select 't:' || b.id, 'table', coalesce(b.tname || ' ready', 'Set tables') || ' for ' || b.party_size || ' · ' || b.hm, 'service', 'service', b.ts - make_interval(mins => a.table_min), b.ts, null, b.table_id, b.party_size, b.guest_name from a, b
  union all
  select 'r:' || k.id, 'room', 'Room ' || m.number || ' ready · ' || to_char(a.today + a.cin, 'FMHH12:MI am'), 'housekeeping', 'cleaning',
         ((a.today + a.cin) at time zone 'Asia/Kolkata') - make_interval(mins => a.room_min), (a.today + a.cin) at time zone 'Asia/Kolkata', m.id, null, k.adults + k.children, g.full_name
  from a join bookings k on k.restaurant_id = p_rid and k.status = 'reserved' and k.check_in = a.today and not coalesce(k.is_block, false)
  join rooms m on m.id = k.room_id and (m.status = 'cleaning' or (m.status in ('available', 'reserved') and m.condition in ('dirty', 'pickup')))
  left join guests g on g.id = k.guest_id
  where not exists (select 1 from housekeeping_tasks h where h.room_id = m.id and h.status in ('pending', 'in_progress') and h.kind <> 'maintenance')
$$;
revoke all on function public._ready_steps(uuid) from public, anon, authenticated;

create or replace function public._ready_raise(p_rid uuid, p_ref text, p_by uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare s record; id_ uuid;
begin
  select * into s from _ready_steps(p_rid) x where x.ref = p_ref;
  if not found then return null; end if;
  insert into jobs (restaurant_id, title, category, department, place, room_id, table_id, priority, guest_impact, due_at, source, ref, created_by)
  values (p_rid, left(s.title, 120), s.category, s.department,
          coalesce((select 'Room ' || number from rooms where id = s.room_id), (select name from dining_tables where id = s.table_id), ''),
          s.room_id, s.table_id, 2, true, greatest(s.due, now() + interval '5 minutes'), 'auto', s.ref, p_by)
  on conflict (restaurant_id, ref) where ref is not null do nothing returning id into id_;
  return id_;
end $$;
revoke all on function public._ready_raise(uuid, text, uuid) from public, anon, authenticated;

create or replace function public._live_boss() returns uuid language sql stable security definer set search_path = public as $$
  select auth_restaurant_id() where auth_role()::text in ('owner', 'manager') and _card_on(auth_restaurant_id(), 'live')
$$;
revoke all on function public._live_boss() from public, anon, authenticated;

create or replace function public.ready_send(p_ref text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := _live_boss(); j uuid;
begin
  if rid is null then raise exception 'Only the owner or a manager does this' using errcode = '42501'; end if;
  j := _ready_raise(rid, p_ref, _clean_me());
  if j is null and not exists (select 1 from jobs where restaurant_id = rid and ref = p_ref) then raise exception 'That booking has changed'; end if;
  return jsonb_build_object('ok', true, 'id', j);
end $$;

-- Undo, for what the app gave out: a job nobody has started is dropped — one a person sent goes back to the list, so it can be sent again —
-- and a table or room given to a free cleaner (0158) comes to whoever took it back, so the next minute does not hand it out once more.
create or replace function public.live_undo(p_kind text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := _live_boss(); me uuid := _clean_me(); ok boolean := false;
begin
  if rid is null then raise exception 'Only the owner or a manager does this' using errcode = '42501'; end if;
  if p_kind = 'job' then
    update jobs set status = 'skipped', note = 'Taken back', ref = case when created_by is null then ref end
     where id = p_id and restaurant_id = rid and source = 'auto' and status = 'pending' returning true into ok;
  elsif p_kind = 'table' then
    update table_cleanings set assigned_to = me, assigned_by = me, assigned_at = now()
     where id = p_id and restaurant_id = rid and status = 'pending' and assigned_to is not null and assigned_by is null returning true into ok;
  elsif p_kind = 'room' then
    update housekeeping_tasks set assigned_to = me
     where id = p_id and restaurant_id = rid and status = 'pending' and assigned_to is not null and assigned_by is null returning true into ok;
  end if;
  if not coalesce(ok, false) then raise exception 'Somebody has started it'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.autopilot_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := _live_boss(); a autopilot;
begin
  if rid is null then raise exception 'Only the owner or a manager does this' using errcode = '42501'; end if;
  insert into autopilot (restaurant_id) values (rid) on conflict do nothing;
  update autopilot x set mode = coalesce(p->>'mode', x.mode), party_min = coalesce((p->>'party_min')::int, x.party_min), kitchen_min = coalesce((p->>'kitchen_min')::int, x.kitchen_min),
    table_min = coalesce((p->>'table_min')::int, x.table_min), room_min = coalesce((p->>'room_min')::int, x.room_min) where x.restaurant_id = rid returning * into a;
  return to_jsonb(a) - 'restaurant_id' - 'ran_at';
end $$;

create or replace function public.autopilot_tick()
returns integer language plpgsql security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); n int := 0; s record; j uuid;
begin
  if rid is null or _clean_me() is null then return 0; end if;
  begin n := coalesce(clean_auto_assign(), 0); exception when others then n := 0; end;        -- 0158, as it always was
  begin
    if not _card_on(rid, 'live') then return n; end if;
    -- one device a minute does the work, the rest find it done
    update autopilot set ran_at = now() where restaurant_id = rid and mode = 'auto' and (ran_at is null or ran_at < now() - interval '50 seconds');
    if not found then return n; end if;
    for s in select x.ref from _ready_steps(rid) x where x.at <= now() and x.due > now() - interval '15 minutes'
              and not exists (select 1 from jobs q where q.restaurant_id = rid and q.ref = x.ref) loop
      j := _ready_raise(rid, s.ref, null);
      if j is not null then n := n + 1; end if;
    end loop;
    -- the booking was cancelled before anybody started on it
    update jobs q set status = 'skipped', note = 'Booking cancelled' where q.restaurant_id = rid and q.source = 'auto' and q.status = 'pending' and q.taken_by is null
      and q.created_at > now() - interval '1 day' and q.ref ~ '^[kt]:'
      and exists (select 1 from reservations v where v.restaurant_id = rid and v.id = substr(q.ref, 3)::uuid and v.status in ('cancelled', 'no_show'));
  exception when others then null;
  end;
  return n;
end $$;

-- an ordinary day here: the money by the hour, and what each counted dish sells by the hour
create or replace function public._day_shape(p_rid uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Kolkata')::date; out jsonb; t0 timestamptz := ((today - 56)::timestamp at time zone 'Asia/Kolkata'); d0 timestamptz := ((today - 28)::timestamp at time zone 'Asia/Kolkata'); t1 timestamptz := (today::timestamp at time zone 'Asia/Kolkata');
begin
  select shape into out from day_shape where restaurant_id = p_rid and for_day = today;
  if found then return out; end if;
  with h as (select (paid_at at time zone 'Asia/Kolkata')::date d, extract(hour from paid_at at time zone 'Asia/Kolkata')::int h, sum(total) v
             from bills where restaurant_id = p_rid and status = 'paid' and paid_at >= t0 and paid_at < t1 group by 1, 2),
  same as (select distinct d from h where extract(isodow from d) = extract(isodow from today)),
  pick as (select d from same where (select count(*) from same) >= 3
           union select d from h where (select count(*) from same) < 3 and d >= today - 28),
  tot as (select d, sum(v) v from h where d in (select d from pick) group by d),
  sold as (select i.menu_item_id id, extract(hour from i.created_at at time zone 'Asia/Kolkata')::int h, sum(i.qty) q
           from order_items i where i.restaurant_id = p_rid and i.created_at >= d0 and i.created_at < t1 and i.status <> 'cancelled'
             and exists (select 1 from recipe_items r join ingredients g on g.id = r.ingredient_id where r.menu_item_id = i.menu_item_id and g.track = 'exact' and g.is_active and r.qty > 0)
           group by 1, 2),
  days as (select greatest(1, count(distinct d)) n from h where d >= today - 28)
  select jsonb_build_object(
    'days', (select count(*) from tot), 'same', (select count(*) >= 3 from same),
    'spread', (select case when avg(v) > 0 then round(coalesce(stddev_samp(v), 0) / avg(v), 3) else 0 end from tot),
    'money', (select jsonb_agg(round(coalesce((select sum(v) from h where h.h = g and d in (select d from pick)), 0) / greatest(1, (select count(*) from tot)), 2) order by g) from generate_series(0, 23) g),
    'dishes', coalesce((select jsonb_object_agg(id, hrs) from (select id, jsonb_object_agg(h, round(q / (select n from days), 3)) hrs from sold group by id) z), '{}'::jsonb))
  into out;
  insert into day_shape values (p_rid, today, out) on conflict (restaurant_id) do update set for_day = excluded.for_day, shape = excluded.shape;
  return out;
end $$;
revoke all on function public._day_shape(uuid) from public, anon, authenticated;

create or replace function public.live_board()
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := _live_boss(); today date := (now() at time zone 'Asia/Kolkata')::date; t0 timestamptz := (today::timestamp at time zone 'Asia/Kolkata'); sh jsonb; st jsonb; a autopilot; out jsonb;
begin
  if rid is null then raise exception 'Only the owner or a manager opens Live' using errcode = '42501'; end if;
  sh := _day_shape(rid);
  select * into a from autopilot where restaurant_id = rid;
  if sh->'dishes' <> '{}'::jsonb then st := menu_stock(); end if;
  select jsonb_build_object(
    'now', now(),
    'sofar', coalesce((select sum(total) from bills where restaurant_id = rid and status = 'paid' and paid_at >= t0), 0),
    'usual', sh - 'dishes',
    'dishes', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'left', (st->(m.id::text)->>'portions')::int, 'h', sh->'dishes'->(m.id::text)))
       from menu_items m where m.restaurant_id = rid and m.is_active and m.is_available and sh->'dishes' ? m.id::text and st ? m.id::text), '[]'::jsonb),
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'number', r.number, 'floor', r.floor, 'status', r.status, 'condition', r.condition,
         'coming', exists (select 1 from bookings k where k.room_id = r.id and k.status = 'reserved' and not coalesce(k.is_block, false) and k.check_in <= today and k.check_out > today)) order by r.sort_order, r.number)
       from rooms r where r.restaurant_id = rid), '[]'::jsonb),
    'steps', coalesce((select jsonb_agg(jsonb_build_object('ref', s.ref, 'kind', s.kind, 'title', s.title, 'at', s.at, 'due', s.due, 'party', s.party, 'guest', s.guest, 'table_id', s.table_id, 'room_id', s.room_id) order by s.at)
       from _ready_steps(rid) s where not exists (select 1 from jobs q where q.restaurant_id = rid and q.ref = s.ref)), '[]'::jsonb),
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'ref', q.ref, 'title', q.title, 'status', q.status, 'due', q.due_at, 'by_app', q.created_by is null,
         'who', (select full_name from profiles p where p.id = coalesce(q.taken_by, q.assigned_to))) order by q.due_at)
       from jobs q where q.restaurant_id = rid and q.source = 'auto' and q.created_at >= t0 and q.status <> 'skipped'), '[]'::jsonb),
    -- a table or room the app gave to a free cleaner, not started yet
    'given', coalesce((select jsonb_agg(jsonb_build_object('kind', g.kind, 'id', g.id, 'place', g.place, 'who', (select full_name from profiles p where p.id = g.assigned_to), 'at', g.assigned_at) order by g.assigned_at desc) from (
         select 'table' kind, c.id, c.place, c.assigned_to, c.assigned_at from table_cleanings c
          where c.restaurant_id = rid and c.status = 'pending' and c.assigned_to is not null and c.assigned_by is null and c.created_at > now() - interval '12 hours'
         union all
         select 'room', h.id, coalesce((select 'Room ' || number from rooms where id = h.room_id), h.place), h.assigned_to, h.assigned_at from housekeeping_tasks h
          where h.restaurant_id = rid and h.status = 'pending' and h.kind <> 'maintenance' and h.assigned_to is not null and h.assigned_by is null and h.created_at > now() - interval '24 hours') g), '[]'::jsonb),
    'pilot', jsonb_build_object('mode', coalesce(a.mode, 'suggest'), 'party_min', coalesce(a.party_min, 6), 'kitchen_min', coalesce(a.kitchen_min, 75), 'table_min', coalesce(a.table_min, 30), 'room_min', coalesce(a.room_min, 90)),
    'clean_min', (select coalesce(clean_auto_minutes, 5) from restaurants where id = rid),
    'late_min', (select coalesce(kds_target_minutes, 15) from restaurants where id = rid)
  ) into out;
  return out;
end $$;
revoke all on function public.ready_send(text), public.live_undo(text, uuid), public.autopilot_set(jsonb), public.autopilot_tick(), public.live_board() from public, anon;
grant execute on function public.ready_send(text), public.live_undo(text, uuid), public.autopilot_set(jsonb), public.autopilot_tick(), public.live_board() to authenticated;
