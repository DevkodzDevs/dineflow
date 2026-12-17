-- 0240 — Three more writes keep working with no line: a badge punch, a table reservation, a room move (2026-12-17, T4).
--
-- The owner (2026-11-27): "everything done offline kept on the device and, once online, updated correctly with no mistakes".
-- 0199 did that for the Manual bill, cash, expenses and Room status; 0228 (B6b) for the front desk's check-in, check-out, folio
-- lines and new bookings. This is the same pattern, nothing new invented: each write carries a client id made on the device
-- (sent again = landed once) and the moment it was done; every check a live call makes is made again when it lands; a refusal
-- is held on the device for a person (lib/offline), never retried blindly. Signatures gain two parameters with defaults, so the
-- old ones are dropped first and a call by the old names (the phone app, Assist, the self-tests) works as before — for a caller
-- who may make it (Who may, below).
--
--   Attendance   staff_punch_code / labour_punch (a staff or labour badge read at Scan or typed on Labour) → _attend. The punch
--                is the badge scan, the method that needs no server check beyond "may this login punch here (Who may), is this
--                a live badge, is badge attendance on" — all made again when it lands. attendance_punches.client_id (unique per
--                property): a punch sent again is the punch already made. Its time is the moment the badge was read (_punch_at:
--                believed only with the client id; a few minutes of clock drift is taken as now; more than 5 minutes ahead, or
--                more than 24 hours old, is REFUSED — a punch is pay, and a wrong time is not quietly turned into "now"); the day
--                it counts for is that moment's day in India. A punch from before the one recorded (it waited on a device) starts
--                the day earlier — never an "out" before the "in". Fingerprint / Face ID and Selfie + location are NOT here: the
--                server checks a fresh one-use challenge or the distance and keeps the photo, so they still need the line (0199's
--                reason stands for them).
--   Reservations reservation_add — a booking taken at the desk, which the screen wrote straight into reservations; now an RPC
--                (who may: the table's own insert rule, has_module('reservations')) that numbers it as before, checks the
--                table chosen is still free then (no other live booking on it within 90 minutes that day), dedupes on
--                reservations.client_id and dates it when it was typed. reservation_set (seat, done, did not come, cancel)
--                + client id and time: seated_at is when they sat down; a change that waited on a device is done if the booking
--                is already where it was sent, and refused — "… meanwhile" — if it moved on (a cancelled booking is not seated,
--                a seated party is not cancelled).
--   Room move    booking_move_room + client id and time, and booking_moves — every move written down (from, to, who, when),
--                the client id unique per property, so a move sent again is not made twice even if the booking was moved
--                again since. Availability is checked again when it lands (the room not out of order or occupied, no other stay
--                on those nights); the database's own bookings_no_double_booking exclusion is the backstop, and its refusal is
--                said in the same plain words. Never a double booking.
--
-- Who may (T7, 2026-12-17). Until now none of the four asked who was calling: any signed-in login of the property — a chef, a
-- housekeeper — could move a stay, seat or cancel a table booking, or punch a badge straight through the API. Each now asks
-- the question the screen that offers it asks: has_module(), the menu's own rule (effective_modules — the property's sections
-- ∩ the role's ceiling ∩ this person's ticks; 0058: "gates that follow the sections, not a fixed list of job titles"), as
-- reservation_add does and the 0209 / 0211 walls do. So the people allowed are exactly the people who see that action today.
-- A list of job titles could not say that: it would let in someone whose ticks hide the screen and shut out someone ticked
-- into it (a cashier given Front desk sees Move to N).
--   booking_move_room  Front desk — Move to N is on its arrival card and nowhere else. Can hold it: owner, manager, the two
--                      supervisor ranks, employee, cashier, front desk (by default: owner, manager, front desk). Never a
--                      waiter, chef, store keeper or housekeeping.
--   reservation_set    Reservations — Seat now / Done / Did not come / Cancel are on that screen, and Assist offers its no-show
--                      only to someone who holds it (diagnose.ts: needs reservations). reservation_add's rule. By default the
--                      owner, manager, both supervisor ranks, cashier, waiter and front desk hold it (an employee if ticked);
--                      never a chef, store keeper or housekeeping.
--   labour_punch       Scan or Labour — a labour badge is read at Scan (df:lab:) or typed in Labour's badge field.
--   staff_punch_code   Scan — the one screen that reads a staff badge (df:staff:); Labour's field takes labour badges only.
-- A badge punch is a shared kiosk and stays one: whoever is signed in at Scan or Labour punches whichever badge of the property
-- is shown. The scanner is not the person punched and needs no rank over them (the punch keeps both: the badge's person, and the
-- scanner as created_by) — a chef at Scan punches the manager's badge, as on screen today. Every role's ceiling holds Scan, so
-- no job title is refused outright; a login is refused when its own sections hold neither screen — on the default sets the
-- owner, manager, both supervisor ranks, chef and store keeper punch, and a waiter, cashier, front desk, housekeeping or employee
-- login does not (until ticked into Scan, or Labour for a labour badge) — screens it cannot open. The phone app (apps/mobile,
-- not released) lists Scan for everyone; its other Scan writes are walled to Scan since 0209 / 0211, and its badge punch now is
-- too. Each check is "has_module(…) is not true": a login with no sections at all gets no answer (null) and is refused, never
-- let through. A refusal is 42501, "… is not open to you here"; one that meets a queued punch, seat or move when it lands is
-- held for a person (lib/offline/sync.ts: "not open to you"). Another property's badge, booking or stay is still "not found";
-- anon still cannot execute any of them.
--
-- Not here, on purpose: posting a restaurant bill to a room (another branch is changing bill payment), the tax invoice,
-- cancelling a booking, and changing a stay's dates (no such action exists yet).

-- ─────────────────────────── 1 · attendance: a badge punch lands once, at the moment it was read ───────────────────────────
alter table public.attendance_punches add column if not exists client_id uuid;
create unique index if not exists attendance_punches_client_idx on public.attendance_punches (restaurant_id, client_id) where client_id is not null;

-- the moment a punch happened: the server's clock, or — with a client id — the device's, within a day and not ahead of the clock
create or replace function public._punch_at(p_at timestamptz, p_client_id uuid)
 returns timestamptz
 language plpgsql
 stable
 set search_path to 'public'
as $function$
begin
  if p_at is null or p_client_id is null then return now(); end if;   -- a punch made online: as before
  if p_at > now() + interval '5 minutes' then
    raise exception 'this punch is dated ahead of now — check the clock on the device that made it';
  end if;
  if p_at < now() - interval '24 hours' then
    raise exception 'this punch is more than a day old — a manager marks that day by hand';
  end if;
  return least(p_at, now());   -- a clock a few minutes fast: now
end $function$;
revoke all on function public._punch_at(timestamptz, uuid) from public, anon, authenticated;

drop function if exists public._attend(uuid, uuid, uuid, text, double precision, double precision, integer, integer, text, uuid, text);
create function public._attend(p_restaurant uuid, p_labourer uuid, p_profile uuid, p_method text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_distance integer DEFAULT NULL::integer, p_accuracy integer DEFAULT NULL::integer, p_photo text DEFAULT NULL::text, p_by uuid DEFAULT NULL::uuid, p_device text DEFAULT NULL::text,
  p_client_id uuid DEFAULT NULL::uuid, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  today date;
  dir text; who text; a record; wage numeric;
  v_at timestamptz; was attendance_punches%rowtype;
begin
  -- 0240: the same punch sent again (an answer lost on the way, the outbox) is the punch already made — whatever changed since
  if p_client_id is not null then
    select * into was from attendance_punches where restaurant_id = p_restaurant and client_id = p_client_id;
    if found then
      if was.labourer_id is not null then select full_name into who from labourers where id = was.labourer_id;
      else select full_name into who from profiles where id = was.profile_id; end if;
      return jsonb_build_object('name', who, 'event', was.direction, 'at', was.at, 'method', was.method, 'again', true);
    end if;
  end if;
  if not exists (select 1 from restaurants where id = p_restaurant and p_method = any(attendance_methods)) then
    raise exception '% attendance is turned off for this property', p_method using errcode = '42501';
  end if;
  -- 0240: when — the server's clock, or the moment the badge was read on the device (_punch_at); the day is that moment's, in India
  v_at := _punch_at(p_at, p_client_id);
  today := (v_at at time zone 'Asia/Kolkata')::date;
  if p_labourer is not null then
    select full_name, daily_wage into who, wage from labourers where id = p_labourer and restaurant_id = p_restaurant and status = 'active';
    if not found then raise exception 'worker not found' using errcode = 'P0002'; end if;
    select * into a from labour_attendance where labourer_id = p_labourer and work_date = today;
    if not found then
      insert into labour_attendance(restaurant_id, labourer_id, work_date, in_at, wage, created_by, method_in)
        values (p_restaurant, p_labourer, today, v_at, wage, p_by, p_method);
      dir := 'in';
    elsif a.out_at is null and v_at < a.in_at then
      -- 0240: a punch from before the one recorded (it waited on a device) starts the day earlier — never an out before the in
      update labour_attendance set in_at = v_at, method_in = p_method where id = a.id;
      dir := 'in';
    elsif a.out_at is null then
      update labour_attendance set out_at = v_at, hours = round(extract(epoch from v_at - coalesce(in_at, v_at)) / 3600, 2), method_out = p_method where id = a.id;
      dir := 'out';
    else
      return jsonb_build_object('name', who, 'event', 'done', 'hours', a.hours);
    end if;
  else
    select full_name into who from profiles where id = p_profile and restaurant_id = p_restaurant;
    if not found then raise exception 'staff member not found' using errcode = 'P0002'; end if;
    select * into a from staff_attendance where profile_id = p_profile and work_date = today;
    if not found then
      insert into staff_attendance(restaurant_id, profile_id, work_date, in_at, created_by, method_in)
        values (p_restaurant, p_profile, today, v_at, p_by, p_method);
      dir := 'in';
    elsif a.out_at is null and v_at < a.in_at then
      update staff_attendance set in_at = v_at, method_in = p_method where id = a.id;
      dir := 'in';
    elsif a.out_at is null then
      update staff_attendance set out_at = v_at, hours = round(extract(epoch from v_at - coalesce(in_at, v_at)) / 3600, 2), method_out = p_method where id = a.id;
      dir := 'out';
    else
      return jsonb_build_object('name', who, 'event', 'done', 'hours', a.hours);
    end if;
  end if;
  insert into attendance_punches(restaurant_id, labourer_id, profile_id, direction, method, lat, lng, distance_m, accuracy_m, photo_path, device, created_by, at, client_id)
    values (p_restaurant, p_labourer, p_profile, dir, p_method, p_lat, p_lng, p_distance, p_accuracy, p_photo, p_device, p_by, v_at, p_client_id);
  return jsonb_build_object('name', who, 'event', dir, 'at', v_at, 'method', p_method);
end $function$;
-- still the service role's alone (lib/attendance.ts) and the two badge functions' below: a browser cannot punch by calling it
revoke all on function public._attend(uuid, uuid, uuid, text, double precision, double precision, integer, integer, text, uuid, text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public._attend(uuid, uuid, uuid, text, double precision, double precision, integer, integer, text, uuid, text, uuid, timestamptz) to service_role;

drop function if exists public.staff_punch_code(text);
create function public.staff_punch_code(p_code text, p_client_id uuid DEFAULT NULL::uuid, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p uuid; r uuid := auth_restaurant_id();
begin
  if r is null then raise exception 'sign in first' using errcode = '42501'; end if;
  -- T7 who may: whoever can open Scan, the one screen that reads a staff badge — any badge of the property, as on screen
  if has_module('scan') is not true then
    raise exception 'Scan is not open to you here — a staff badge is punched there' using errcode = '42501';
  end if;
  select id into p from profiles where restaurant_id = r and upper(staff_code) = upper(p_code) and is_active;
  if not found then raise exception 'staff card not found'; end if;
  return _attend(r, null, p, 'qr', null, null, null, null, null, auth.uid(), 'scan', p_client_id, p_at);
end $function$;
revoke all on function public.staff_punch_code(text, uuid, timestamptz) from public, anon;
grant execute on function public.staff_punch_code(text, uuid, timestamptz) to authenticated, service_role;

drop function if exists public.labour_punch(text);
create function public.labour_punch(p_code text, p_client_id uuid DEFAULT NULL::uuid, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare l uuid; r uuid := auth_restaurant_id();
begin
  -- T7 who may: whoever can open Scan (it reads a labour badge) or Labour (its badge field) — any badge of the property, as on screen
  if (has_module('scan') or has_module('labour')) is not true then
    raise exception 'Scan and Labour are not open to you here — a labour badge is punched at one of them' using errcode = '42501';
  end if;
  select id into l from labourers where restaurant_id = r and code = upper(p_code) and status = 'active';
  if not found then raise exception 'labour badge not found'; end if;
  return _attend(r, l, null, 'qr', null, null, null, null, null, auth.uid(), 'scan', p_client_id, p_at);
end $function$;
revoke all on function public.labour_punch(text, uuid, timestamptz) from public, anon;
grant execute on function public.labour_punch(text, uuid, timestamptz) to authenticated, service_role;

-- ─────────────────────────── 2 · table reservations: taken, seated, done, cancelled — each lands once ───────────────────────────
alter table public.reservations add column if not exists client_id uuid;
create unique index if not exists reservations_client_idx on public.reservations (restaurant_id, client_id) where client_id is not null;

-- a booking taken at the desk (Reservations → New booking), which the screen inserted itself until now
create or replace function public.reservation_add(p_name text, p_phone text, p_date date, p_time time, p_party integer,
  p_note text default null, p_table uuid default null, p_stay uuid default null, p_client_id uuid default null, p_at timestamptz default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare rid uuid := auth_restaurant_id(); v reservations%rowtype; no integer; c record;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  -- who may: the table's own insert rule (module_wall_insert) — anyone of the property who has Reservations
  if has_module('reservations') is not true then raise exception 'Reservations is not open to you here' using errcode = '42501'; end if;
  -- one at a time per property: the number below, and the table check seeing a booking another screen is adding this moment
  perform pg_advisory_xact_lock(hashtextextended('reservation_add:' || rid::text, 0));
  -- the same booking sent again (a lost answer, the outbox) is the booking already made
  if p_client_id is not null then
    select * into v from reservations where restaurant_id = rid and client_id = p_client_id;
    if found then return jsonb_build_object('id', v.id, 'reservation_no', v.reservation_no); end if;
  end if;
  if btrim(coalesce(p_name, '')) = '' then raise exception 'say who the booking is for'; end if;
  if btrim(coalesce(p_phone, '')) = '' then raise exception 'give the guest''s phone number'; end if;
  if p_date is null or p_time is null then raise exception 'give the date and the time'; end if;
  if p_party is null or p_party < 1 or p_party > 500 then raise exception 'say how many are coming'; end if;
  if p_table is not null then
    if not exists (select 1 from dining_tables where id = p_table and restaurant_id = rid) then raise exception 'table not found'; end if;
    -- a table chosen must still be free then (2026-11-04, the screen's own check until now): no other live booking on it within
    -- 90 minutes that day — the sheet offers only free tables; this catches one booked from another screen, or while this waited
    select t.name, x.at_time into c from reservations x join dining_tables t on t.id = x.table_id
     where x.table_id = p_table and x.on_date = p_date and x.status in ('requested', 'confirmed', 'seated')
       and abs(extract(epoch from x.at_time - p_time)) < 90 * 60
     order by x.at_time limit 1;
    if found then raise exception '% is booked at % — pick another table or Auto', c.name, to_char(c.at_time, 'HH24:MI'); end if;
  end if;
  -- a guest staying here names their stay (0157); another property's is refused
  if p_stay is not null and not exists (select 1 from bookings where id = p_stay and restaurant_id = rid) then raise exception 'stay not found'; end if;
  -- numbered as before: the property's highest + 1 (as book_table and the screen did); confirmed at once, a phone booking
  select coalesce(max(reservation_no), 0) + 1 into no from reservations where restaurant_id = rid;
  insert into reservations(restaurant_id, reservation_no, guest_name, guest_phone, on_date, at_time, party_size, note, status, source,
                           table_id, booking_id, client_id, created_at)
    values (rid, no, btrim(p_name), btrim(p_phone), p_date, p_time, p_party, nullif(btrim(coalesce(p_note, '')), ''), 'confirmed', 'phone',
            p_table, p_stay, p_client_id, _offline_at(p_at, p_client_id))
    returning * into v;
  return jsonb_build_object('id', v.id, 'reservation_no', v.reservation_no);
end $function$;
revoke all on function public.reservation_add(text, text, date, time, integer, text, uuid, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.reservation_add(text, text, date, time, integer, text, uuid, uuid, uuid, timestamptz) to authenticated, service_role;

drop function if exists public.reservation_set(uuid, reservation_status, uuid);
create function public.reservation_set(p_id uuid, p_status reservation_status, p_table uuid DEFAULT NULL::uuid,
  p_client_id uuid DEFAULT NULL::uuid, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v reservations%rowtype; v_at timestamptz := _offline_at(p_at, p_client_id);
begin
  -- T7 who may: reservation_add's rule — Seat now, Done, Did not come and Cancel are on Reservations (and Assist's no-show is
  -- offered only to someone who has it)
  if has_module('reservations') is not true then raise exception 'Reservations is not open to you here' using errcode = '42501'; end if;
  select * into v from reservations where id = p_id and restaurant_id = auth_restaurant_id();
  if not found then raise exception 'reservation not found'; end if;
  -- 0240: a change with a client id (it may have waited on a device) lands once. A booking already where it was sent is done —
  -- this device's earlier send, or another device's; one that moved on since is not turned back, and says so (held for a person)
  if p_client_id is not null then
    if v.status = p_status or (p_status = 'seated' and v.status = 'completed')
       or (p_status in ('cancelled', 'no_show') and v.status in ('cancelled', 'no_show')) then return; end if;
    if p_status in ('seated', 'completed') and v.status in ('cancelled', 'no_show') then
      raise exception '%', v.guest_name || case when v.status = 'cancelled' then '''s booking was cancelled' else ' was marked as not coming' end
        || ' meanwhile — not ' || case when p_status = 'seated' then 'seated' else 'marked done' end;
    end if;
    if p_status in ('cancelled', 'no_show') and v.status in ('seated', 'completed') then
      raise exception '%', v.guest_name || ' was seated meanwhile — the booking is not ' || case when p_status = 'cancelled' then 'cancelled' else 'marked as not coming' end;
    end if;
  end if;
  -- 0098: a table given here must be the reservation's own property's
  if p_table is not null and not exists (select 1 from dining_tables where id = p_table and restaurant_id = v.restaurant_id) then
    raise exception 'table not found';
  end if;
  -- 0166: a party is seated only at a free table
  if p_status = 'seated' and coalesce(p_table, v.table_id) is not null then
    if _table_busy(coalesce(p_table, v.table_id)) is not null then
      raise exception '%', replace(_table_busy(coalesce(p_table, v.table_id)), 'takes an order', 'can be seated') using errcode = 'P0001';
    end if;
  end if;
  update reservations set status = p_status, table_id = coalesce(p_table, table_id),
    seated_at = case when p_status = 'seated' then v_at else seated_at end,
    held_at = case when p_status in ('requested', 'confirmed') then held_at end where id = p_id;
  if p_status = 'seated' and coalesce(p_table, v.table_id) is not null then
    update dining_tables set status = 'occupied' where id = coalesce(p_table, v.table_id);
  end if;
  -- 0154: cancelled, a no-show, done, or seated somewhere else — the table held for them is free again
  if v.held_at is not null and v.table_id is not null and p_status not in ('requested', 'confirmed')
     and not (p_status = 'seated' and coalesce(p_table, v.table_id) = v.table_id) then
    update dining_tables set status = 'free' where id = v.table_id and status = 'reserved'
      and not exists (select 1 from reservations y where y.table_id = v.table_id and y.id <> p_id and y.held_at is not null and y.status in ('requested', 'confirmed'));
  end if;
end $function$;
revoke all on function public.reservation_set(uuid, reservation_status, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.reservation_set(uuid, reservation_status, uuid, uuid, timestamptz) to authenticated, service_role;

-- ─────────────────────────── 3 · a room move: written down, made once, never a double booking ───────────────────────────
create table if not exists public.booking_moves (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  from_room uuid,                -- room ids as they were (a room deleted later leaves the record)
  to_room uuid not null,
  client_id uuid,
  created_by uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists booking_moves_client_idx on public.booking_moves (restaurant_id, client_id) where client_id is not null;
create index if not exists booking_moves_restaurant on public.booking_moves (restaurant_id, created_at desc);
create index if not exists booking_moves_booking on public.booking_moves (booking_id);
alter table public.booking_moves enable row level security;
revoke all on public.booking_moves from anon, authenticated;
grant select on public.booking_moves to authenticated;
drop policy if exists booking_moves_read on public.booking_moves;
create policy booking_moves_read on public.booking_moves for select to authenticated
  using (restaurant_id = (select auth_restaurant_id()));
-- written only by booking_move_room below (security definer); no insert, update or delete for anyone else

drop function if exists public.booking_move_room(uuid, uuid);
create function public.booking_move_room(p_booking uuid, p_room uuid,
  p_client_id uuid DEFAULT NULL::uuid, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); b bookings%rowtype; r rooms%rowtype; v_today date := (now() at time zone 'Asia/Kolkata')::date;
        mv uuid; num text;
begin
  if rid is null then raise exception 'not signed in'; end if;
  -- T7 who may: whoever can open Front desk — Move to N is on its arrival card and nowhere else
  if has_module('frontdesk') is not true then raise exception 'Front desk is not open to you here' using errcode = '42501'; end if;
  -- 0240: the same move sent again (a lost answer, the outbox) is the move already made — not made twice, even if the booking
  -- has been moved again since
  if p_client_id is not null then
    select m.id, x.number into mv, num from booking_moves m left join rooms x on x.id = m.to_room where m.restaurant_id = rid and m.client_id = p_client_id;
    if mv is not null then return coalesce(num, ''); end if;
  end if;
  select * into b from bookings where id = p_booking and restaurant_id = rid for update;
  if not found then raise exception 'booking not found'; end if;
  if b.status <> 'reserved' then raise exception 'only a booking that has not checked in can change room'; end if;
  select * into r from rooms where id = p_room and restaurant_id = rid;
  if not found then raise exception 'room not found'; end if;
  if r.id = b.room_id then return r.number; end if;
  if r.status in ('maintenance', 'occupied') then raise exception 'room % is not free', r.number; end if;
  if exists (select 1 from bookings x where x.room_id = p_room and x.id <> b.id and x.status in ('reserved', 'checked_in')
             and x.check_in < b.check_out and x.check_out > b.check_in)
    then raise exception 'room % is booked for some of those nights', r.number; end if;
  -- the old room is released if this booking was what held it today
  update rooms set status = 'available' where id = b.room_id and status = 'reserved'
    and not exists (select 1 from bookings x where x.room_id = b.room_id and x.id <> b.id and x.status = 'reserved' and x.check_in = v_today);
  -- 0240: two moves into one room at the same moment — the database's own exclusion (bookings_no_double_booking) refuses the
  -- second; it is said in the same words as the check above
  begin
    update bookings set room_id = p_room where id = b.id;
  exception when exclusion_violation then
    raise exception 'room % is booked for some of those nights', r.number;
  end;
  if b.check_in <= v_today then update rooms set status = 'reserved' where id = p_room and status = 'available'; end if;
  -- 0240: every move written down — from, to, who, and when it was made (on the device, for one that waited there)
  insert into booking_moves(restaurant_id, booking_id, from_room, to_room, client_id, created_by, created_at)
    values (rid, b.id, b.room_id, p_room, p_client_id, auth.uid(), _offline_at(p_at, p_client_id));
  return r.number;
end $function$;
revoke all on function public.booking_move_room(uuid, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.booking_move_room(uuid, uuid, uuid, timestamptz) to authenticated, service_role;
