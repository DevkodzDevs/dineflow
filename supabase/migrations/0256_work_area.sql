-- 0256 · The work area: staff work inside it, and only the owner lets a manager work outside (the owner, 2026-12-27)
--
-- "Orders, bookings, the till, the bill counter and the office work only within about 500 m of the property. The owner always
-- works. Only the owner can let a manager or a general manager beyond it." And: "punching is not compulsory — the owner turns
-- it on or off."
--
--   * restaurants.work_lock: off (as before, every property today) · watch (nothing is stopped, the owner sees who opened the
--     app outside) · on. work_radius_m 500 to start. work_punch: must staff be punched in to work? Off to start,
--     and its own switch: it works with the lock on or off.
--     The place is the one attendance already keeps (attend_lat / attend_lng).
--   * the app tells the database where a session is (work_here); only the distance is kept, never the coordinates.
--   * _request_gate refuses reads and writes of a session that is outside, whatever page or old tab it comes from. A person's
--     own things stay open anywhere: My day, attendance, leave, payslips, chat, profile, password.
--   * a computer has no GPS: the owner marks it once as the property's (work_devices).
-- With no property's lock on, a request pays one look at an empty partial index.

alter table public.restaurants
  add column if not exists work_lock text not null default 'off',
  add column if not exists work_radius_m integer not null default 500,
  add column if not exists work_punch boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'restaurants_work_area_check') then
    alter table public.restaurants add constraint restaurants_work_area_check check (
      work_lock in ('off', 'watch', 'on') and work_radius_m between 100 and 2000
      and (work_lock = 'off' or (attend_lat is not null and attend_lng is not null)));
  end if;
end $$;
create index if not exists restaurants_work_lock_on on public.restaurants (id) where work_lock = 'on' or work_punch;

-- where each sign-in was last seen: inside or not, and how far. One row a session.
create table if not exists public.work_presence (
  session_id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  inside boolean not null,
  strike_at timestamptz,                         -- a first reading outside; the second, 45 s or more later, locks
  distance_m integer, accuracy_m integer,
  device_id uuid,                                -- the property's own computer, when it is one
  at timestamptz not null default now()
);
create index if not exists work_presence_user on public.work_presence (user_id);
-- the owner's permission for one manager to work, or only look, from outside
create table if not exists public.work_away (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  access text not null check (access in ('view', 'all')),
  until timestamptz,
  set_by uuid, set_at timestamptz not null default now()
);
-- the property's own computers: a secret in the browser, its hash here
create table if not exists public.work_devices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  label text not null, token_hash text not null unique,
  added_by uuid, added_at timestamptz not null default now(), last_at timestamptz
);
create index if not exists work_devices_rid on public.work_devices (restaurant_id);
-- who opened the app outside, a line a day: what the owner reads before turning the lock on
create table if not exists public.work_outside (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  first_at timestamptz not null default now(), last_at timestamptz not null default now(),
  distance_m integer not null,
  primary key (restaurant_id, profile_id, day)
);
-- read and written only by the functions below
alter table public.work_presence enable row level security;
alter table public.work_away enable row level security;
alter table public.work_devices enable row level security;
alter table public.work_outside enable row level security;
revoke all on public.work_presence, public.work_away, public.work_devices, public.work_outside from anon, authenticated;

-- metres between two points on the earth (lib/workLock.ts metres is the same sum)
create or replace function public._metres(a_lat double precision, a_lng double precision, b_lat double precision, b_lng double precision) returns integer
language sql immutable set search_path = public as $$
  select round(2 * 6371000 * asin(least(1, sqrt(sin(radians(b_lat - a_lat) / 2) ^ 2 + cos(radians(a_lat)) * cos(radians(b_lat)) * sin(radians(b_lng - a_lng) / 2) ^ 2))))::int;
$$;

/* What this session may do now: all · view · check (not looked yet, or longer than an hour ago) · outside · punch.
   The owner and Master control are always 'all'. Punching in is asked of staff below a manager, only when the owner turned
   it on and some way to punch is on: a manager opens the day, and takes the attendance of the others. */
create or replace function public._work_level() returns text
language plpgsql stable security definer set search_path = public as $$
declare v_role text; rid uuid; r record; aw text; w work_presence%rowtype; punch text := 'all';
begin
  if auth.uid() is null then return 'all'; end if;
  v_role := auth_role()::text;
  if v_role is null or v_role = 'owner' or coalesce(is_platform_admin(), false) then return 'all'; end if;
  rid := auth_restaurant_id();
  if rid is null then return 'all'; end if;
  select work_lock, work_punch, attendance_methods, attend_lat, attend_lng into r from restaurants where id = rid;
  if r.work_punch and v_role <> 'manager' and cardinality(coalesce(r.attendance_methods, '{}')) > 0 and not _on_duty(auth.uid()) then punch := 'punch'; end if;
  if r.work_lock is distinct from 'on' or r.attend_lat is null or r.attend_lng is null then return punch; end if;
  if v_role = 'manager' then
    select a.access into aw from work_away a where a.profile_id = auth.uid() and a.restaurant_id = rid and (a.until is null or a.until > now());
    if aw = 'all' then return 'all'; end if;
  end if;
  select * into w from work_presence where session_id = auth_session_id() and user_id = auth.uid() and restaurant_id = rid;
  if found and w.inside and w.at > now() - interval '60 minutes' then return punch; end if;
  if aw = 'view' then return 'view'; end if;
  return case when w.session_id is not null and not w.inside then 'outside' else 'check' end;
end $$;

/* What is a person's own, or the way in — open wherever they are. Everything else is the property's work. */
create or replace function public._work_open(p text, m text) returns boolean
language sql immutable set search_path = public as $$
  select p ~ '^/rpc/(session_bundle|plan_for_me|is_master|login_gate|login_failed|report_client_error|my_outlets|outlet_switch|work_here|work_state|work_device_here|my_payslips|my_profile_save|leave_request|leave_cancel|voice_unread|chat_[a-z_]+|staff_request_contact_otp|staff_verify_contact|account_finish|clear_password_change_flag|clear_password_change_flag_forced|defer_password_change|enforce_temp_password_lockout|request_password_[a-z_]+|verify_password_otp|reset_password_with_code)$'
      or p ~ '^/(user_prefs|chat_messages|push_subscriptions)$'
      or (m in ('GET', 'HEAD') and p ~ '^/(profiles|staff_attendance|staff_leave|staff_pay|staff_advances|platform_admins)$');
$$;

create or replace function public._work_says(p_level text) returns text
language sql immutable set search_path = public as $$
  select 'Work is locked: ' || case p_level
    when 'view' then 'you can look from outside, but not change anything.'
    when 'punch' then 'punch in first.'
    when 'outside' then 'you are outside the property''s work area.'
    else 'waiting for this device''s location.' end;
$$;

-- the app's question after a reading, and the answer it draws the screen from
create or replace function public.work_state() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('lock', r.work_lock, 'level', _work_level(), 'radius', r.work_radius_m,
    'distance', (select w.distance_m from work_presence w where w.session_id = auth_session_id() and w.user_id = auth.uid() and w.restaurant_id = r.id),
    'again', coalesce((select w.inside and w.strike_at is not null from work_presence w where w.session_id = auth_session_id() and w.user_id = auth.uid() and w.restaurant_id = r.id), false))
  from restaurants r where r.id = auth_restaurant_id();
$$;

/* Where this device is. Indoors a phone is sometimes wrong for a moment, so a session that was inside locks on the second
   reading outside, not the first — unless the last look was half an hour ago or more: then the person came back to the app
   somewhere else, and it locks at once. A reading too rough to tell changes nothing. */
create or replace function public.work_here(p_lat double precision, p_lng double precision, p_accuracy double precision) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); sid uuid := auth_session_id(); r record; w work_presence%rowtype; d int; acc int; v_role text := auth_role()::text;
begin
  if auth.uid() is null or rid is null or sid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select work_lock, work_radius_m, attend_lat, attend_lng into r from restaurants where id = rid;
  if r.work_lock = 'off' or r.attend_lat is null or r.attend_lng is null or v_role = 'owner' or not exists (select 1 from profiles where id = auth.uid()) then return work_state(); end if;
  if p_lat is null or p_lng is null or not (p_lat between -90 and 90) or not (p_lng between -180 and 180) then return work_state(); end if;
  d := _metres(r.attend_lat, r.attend_lng, p_lat, p_lng);
  acc := least(100000, greatest(0, coalesce(p_accuracy, 0)))::int;
  select * into w from work_presence where session_id = sid for update;
  if found and w.device_id is not null and w.restaurant_id = rid and w.at > now() - interval '30 minutes' then return work_state(); end if;   -- the property's own computer
  if acc <= 500 and d - least(acc, 150) <= r.work_radius_m then
    insert into work_presence as x (session_id, user_id, restaurant_id, inside, distance_m, accuracy_m) values (sid, auth.uid(), rid, true, d, acc)
      on conflict (session_id) do update set user_id = excluded.user_id, restaurant_id = excluded.restaurant_id, inside = true, strike_at = null, distance_m = excluded.distance_m, accuracy_m = excluded.accuracy_m, device_id = null, at = now();
  elsif d - acc > r.work_radius_m then
    if w.session_id is not null and w.restaurant_id = rid and w.inside and w.at > now() - interval '30 minutes' and (w.strike_at is null or w.strike_at > now() - interval '45 seconds') then
      update work_presence set strike_at = coalesce(strike_at, now()) where session_id = sid;      -- not `at`: the clock of the last reading inside runs on
    else
      insert into work_presence as x (session_id, user_id, restaurant_id, inside, distance_m, accuracy_m) values (sid, auth.uid(), rid, false, d, acc)
        on conflict (session_id) do update set user_id = excluded.user_id, restaurant_id = excluded.restaurant_id, inside = false, strike_at = null, distance_m = excluded.distance_m, accuracy_m = excluded.accuracy_m, device_id = null, at = now();
      insert into work_outside as o (restaurant_id, profile_id, day, distance_m) values (rid, auth.uid(), (now() at time zone 'Asia/Kolkata')::date, d)
        on conflict (restaurant_id, profile_id, day) do update set last_at = now(), distance_m = greatest(o.distance_m, excluded.distance_m);
    end if;
  end if;
  if w.session_id is null then delete from work_presence where user_id = auth.uid() and at < now() - interval '7 days'; end if;
  return work_state();
end $$;

create or replace function public._work_owner() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if auth_role() is distinct from 'owner' then raise exception 'only the owner can change the work area' using errcode = '42501'; end if;
  return auth_restaurant_id();
end $$;

-- the lock, the radius and whether a punch is asked: the owner's
create or replace function public.set_work_area(p_lock text, p_radius integer, p_punch boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
declare rid uuid := _work_owner(); r record;
begin
  select attend_lat, attend_lng, attendance_methods into r from restaurants where id = rid;
  if p_lock not in ('off', 'watch', 'on') then raise exception 'choose Off, List only or On'; end if;
  if p_lock <> 'off' and (r.attend_lat is null or r.attend_lng is null) then raise exception 'set the property''s location first'; end if;
  if p_punch and cardinality(coalesce(r.attendance_methods, '{}')) = 0 then raise exception 'turn on a way to mark attendance first'; end if;
  update restaurants set work_lock = p_lock, work_radius_m = greatest(100, least(2000, coalesce(p_radius, 500))), work_punch = coalesce(p_punch, false) where id = rid;
end $$;

create or replace function public.set_property_place(p_lat double precision, p_lng double precision) returns void
language plpgsql volatile security definer set search_path = public as $$
declare rid uuid := _work_owner();
begin
  if p_lat is null or p_lng is null or not (p_lat between -90 and 90) or not (p_lng between -180 and 180) or (p_lat = 0 and p_lng = 0) then raise exception 'that is not a place'; end if;
  -- a master standing in a property is at their own desk, not at the property
  if not exists (select 1 from profiles where id = auth.uid()) then raise exception 'the property''s owner sets its location'; end if;
  update restaurants set attend_lat = round(p_lat::numeric, 6), attend_lng = round(p_lng::numeric, 6) where id = rid;
end $$;

-- every change of the place or the lock, by whichever door: in the audit trail, and an alert when it could open the lock
create or replace function public._work_area_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare b jsonb := jsonb_build_object('lat', old.attend_lat, 'lng', old.attend_lng, 'lock', old.work_lock, 'radius', old.work_radius_m, 'punch', old.work_punch);
        a jsonb := jsonb_build_object('lat', new.attend_lat, 'lng', new.attend_lng, 'lock', new.work_lock, 'radius', new.work_radius_m, 'punch', new.work_punch);
begin
  perform audit_log(new.id, 'work.area', 'restaurant', new.id, 'Work area', null, b, a);
  if old.work_lock <> 'off' then
    perform _raise_alert(new.id, 'work_area', 'medium', 'The work area was changed', jsonb_build_object('before', b, 'after', a), 'work_area:' || new.id || ':' || to_char(now(), 'YYYYMMDDHH24MISS'));
  end if;
  return null;
end $$;
drop trigger if exists work_area_changed on public.restaurants;
create trigger work_area_changed after update on public.restaurants for each row
  when ((old.attend_lat, old.attend_lng, old.work_lock, old.work_radius_m, old.work_punch) is distinct from (new.attend_lat, new.attend_lng, new.work_lock, new.work_radius_m, new.work_punch))
  execute function public._work_area_changed();

-- one manager outside: null takes it back
create or replace function public.work_away_set(p_profile uuid, p_access text, p_until timestamptz default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare rid uuid := _work_owner(); t record; was jsonb;
begin
  select full_name, role into t from profiles where id = p_profile and restaurant_id = rid;
  if not found then raise exception 'staff member not found' using errcode = 'P0002'; end if;
  select to_jsonb(a) into was from work_away a where a.profile_id = p_profile;
  if p_access is null then delete from work_away where profile_id = p_profile;
  else
    if t.role <> 'manager' then raise exception 'only a manager or a general manager can be given this'; end if;
    if p_access not in ('view', 'all') then raise exception 'choose View only or All work'; end if;
    if p_until is not null and p_until <= now() then raise exception 'choose a day that has not passed'; end if;
    insert into work_away (profile_id, restaurant_id, access, until, set_by) values (p_profile, rid, p_access, p_until, auth.uid())
      on conflict (profile_id) do update set restaurant_id = excluded.restaurant_id, access = excluded.access, until = excluded.until, set_by = excluded.set_by, set_at = now();
  end if;
  perform audit_log(rid, 'work.away', 'profile', p_profile, t.full_name, null, was, jsonb_build_object('access', p_access, 'until', p_until));
end $$;

-- a computer of the property: the secret goes back once, to be kept in that browser
create or replace function public.work_device_add(p_label text) returns text
language plpgsql volatile security definer set search_path = public, extensions as $$
declare rid uuid := _work_owner(); t text := encode(extensions.gen_random_bytes(24), 'hex'); did uuid;
begin
  if (select count(*) from work_devices where restaurant_id = rid) >= 40 then raise exception 'forty computers is the most — remove an old one first'; end if;
  insert into work_devices (restaurant_id, label, token_hash, added_by, last_at)
    values (rid, coalesce(nullif(left(trim(p_label), 40), ''), 'Computer'), encode(extensions.digest(t, 'sha256'), 'hex'), auth.uid(), now()) returning id into did;
  perform audit_log(rid, 'work.device_add', 'work_device', did, p_label, null, null, null);
  return t;
end $$;
create or replace function public.work_device_remove(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare rid uuid := _work_owner(); l text;
begin
  delete from work_devices where id = p_id and restaurant_id = rid returning label into l;
  if l is null then raise exception 'that computer is not on the list' using errcode = 'P0002'; end if;
  delete from work_presence where device_id = p_id;
  perform audit_log(rid, 'work.device_remove', 'work_device', p_id, l, null, null, null);
end $$;
-- a sign-in on such a computer is inside; anything else answers null, and the app asks for the location
create or replace function public.work_device_here(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare rid uuid := auth_restaurant_id(); sid uuid := auth_session_id(); did uuid;
begin
  if auth.uid() is null or rid is null or sid is null or not exists (select 1 from profiles where id = auth.uid()) then return null; end if;
  update work_devices set last_at = now() where restaurant_id = rid and token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') returning id into did;
  if did is null then return null; end if;
  insert into work_presence as x (session_id, user_id, restaurant_id, inside, distance_m, accuracy_m, device_id) values (sid, auth.uid(), rid, true, 0, 0, did)
    on conflict (session_id) do update set user_id = excluded.user_id, restaurant_id = excluded.restaurant_id, inside = true, strike_at = null, distance_m = 0, accuracy_m = 0, device_id = excluded.device_id, at = now();
  return work_state();
end $$;

-- the owner's page: the computers, who has permission, and who opened the app outside in the last two weeks
create or replace function public.work_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := _work_owner();
begin
  return jsonb_build_object(
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'label', d.label, 'last_at', d.last_at) order by d.added_at) from work_devices d where d.restaurant_id = rid), '[]'),
    'away', coalesce((select jsonb_agg(jsonb_build_object('id', a.profile_id, 'name', p.full_name, 'access', a.access, 'until', a.until) order by p.full_name)
      from work_away a join profiles p on p.id = a.profile_id where a.restaurant_id = rid and p.role = 'manager' and (a.until is null or a.until > now())), '[]'),
    'outside', coalesce((select jsonb_agg(x order by x.last_at desc) from (select p.full_name as name, o.day, o.first_at, o.last_at, o.distance_m
      from work_outside o join profiles p on p.id = o.profile_id where o.restaurant_id = rid and o.day > (now() at time zone 'Asia/Kolkata')::date - 14 order by o.last_at desc limit 60) x), '[]'));
end $$;

revoke all on function public._work_level(), public._work_says(text), public._work_open(text, text), public._work_owner(), public._work_area_changed(), public._metres(double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function public.work_state(), public.work_here(double precision, double precision, double precision), public.set_work_area(text, integer, boolean), public.set_property_place(double precision, double precision),
  public.work_away_set(uuid, text, timestamptz), public.work_device_add(text), public.work_device_remove(uuid), public.work_device_here(text), public.work_list() from public, anon;
grant execute on function public.work_state(), public.work_here(double precision, double precision, double precision), public.set_work_area(text, integer, boolean), public.set_property_place(double precision, double precision),
  public.work_away_set(uuid, text, timestamptz), public.work_device_add(text), public.work_device_remove(uuid), public.work_device_here(text), public.work_list() to authenticated;

-- the gate (0204) with one more question, before the membership's
CREATE OR REPLACE FUNCTION public._request_gate()
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m text; p text; rid uuid; st text; second boolean := false; lv text;
begin
  begin
    -- the caller's own role from the token (current_user is this function's owner here): anon flows, the service role, the Box go on
    if coalesce(auth.role(), '') <> 'authenticated' then return; end if;
    m := upper(coalesce(current_setting('request.method', true), 'GET'));
    p := coalesce(current_setting('request.path', true), '');
    -- 1 · two-step sign-in: turned on, and this session has not passed the code → nothing, read or write
    if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
       and p !~ '^/rpc/(is_master|login_gate|login_failed|report_client_error)$'
       and exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified') then
      second := true;
    end if;
    -- 1b · the work area (0256): asked only while some property has its lock on — one look at a partial index otherwise
    if not second and exists (select 1 from restaurants where work_lock = 'on' or work_punch) then
      lv := _work_level();
      if lv = 'view' and current_setting('transaction_read_only', true) = 'on' then lv := 'all'; end if;
      if lv <> 'all' and _work_open(p, m) then lv := 'all'; end if;
    end if;
    -- 2 · the membership (0201): an ended or paused membership writes nothing; reads, renewal and the master pass
    if not second and coalesce(lv, 'all') = 'all' then
      if m in ('GET', 'HEAD', 'OPTIONS') then return; end if;
      if coalesce(is_platform_admin(), false) then return; end if;
      if p ~ '^/rpc/(session_bundle|plan_for_me|membership_checkout_begin|membership_checkout_order|redeem_membership|report_client_error|is_master|login_gate|login_failed|account_finish|clear_password_change_flag|clear_password_change_flag_forced|defer_password_change|enforce_temp_password_lockout|request_password_otp|request_password_otp_for|request_password_reset|verify_password_otp|reset_password_with_code)$' then return; end if;
      rid := auth_restaurant_id();
      if rid is null then return; end if;
      st := membership_state_for(rid);
    end if;
  exception when others then
    return;                                                                          -- never stop everyone because the check broke
  end;
  if second then
    raise exception 'Enter the code from your authenticator app to continue' using errcode = '42501';
  end if;
  if coalesce(lv, 'all') <> 'all' then
    raise exception '%', _work_says(lv) using errcode = 'PT403';                     -- not 42501: the app reads that as "signed out"
  end if;
  if st in ('expired', 'suspended') then
    raise exception 'This property''s membership has %. Renew it in Membership to make changes.', case when st = 'suspended' then 'been paused' else 'ended' end
      using errcode = '42501';
  end if;
end $function$;

-- the shell's one call says it too, so a page knows before it is drawn
CREATE OR REPLACE FUNCTION public.session_bundle()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with me as (select auth.uid() as uid),
  prof as (
    select p.id, p.full_name, p.role, p.restaurant_id, p.allowed_modules,
           p.must_change_password, p.is_active, p.temp_access_until, p.department, p.position
    from profiles p, me where p.id = me.uid
  ),
  adm as (select 1 from platform_admins a, me where a.user_id = me.uid),
  acting as (select admin_acting_as() as rid),
  cur as (select case when (select is_active from prof) then _outlet_current() end as rid),
  target as (
    select coalesce((select rid from cur), (select restaurant_id from prof), (select rid from acting)) as id
  ),
  rest as (select r.* from restaurants r, target t where r.id = t.id),
  late as (
    select count(*)::int as c
    from kots k, target t
    where k.restaurant_id = t.id and k.status in ('pending', 'preparing')
      and k.created_at < now() - interval '15 minutes'
  )
  select case when (select uid from me) is null then null else jsonb_build_object(
    'user_id',    (select uid from me),
    'user_name',  (select u.raw_user_meta_data->>'full_name' from auth.users u, me where u.id = me.uid),
    'is_admin',   exists (select 1 from adm),
    'acting_as',  (select rid from acting),
    'profile',    (select to_jsonb(p) || jsonb_build_object('restaurant_id', (select id from target), 'home_restaurant_id', p.restaurant_id) from prof p),
    'restaurant', (select to_jsonb(r) - 'box_token' - 'screen_key' from rest r),
    'membership', coalesce(membership_state_for((select id from target)), 'none'),
    'late_kots',  coalesce((select c from late), 0),
    'theme',      (select up.theme from user_prefs up, me where up.user_id = me.uid),
    'outlets',    case when exists (select 1 from outlet_access oa, me where oa.user_id = me.uid) then my_outlets() else '[]'::jsonb end,
    -- 0175: the plan's add-ons (null: the defaults); the property's own list rides in 'restaurant' as enabled_features
    -- 0256: where this session stands against the work area — asked only while the lock or the punch is on
    'work',       (select _work_level() from rest r where r.work_lock = 'on' or r.work_punch),
    'plan_features', (select to_jsonb(p.features) from plans p, rest r where p.is_active and r.property_type::text = any(p.property_types) order by p.key limit 1)
  ) end;
$function$;

notify pgrst, 'reload schema';
