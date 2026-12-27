-- 0255 · A night duty is one duty, and a second duty the same day counts (the owner, 2026-12-27)
--
-- Attendance kept one in and one out per person per India day, found by today's date. So a punch out at 1 am was read as the
-- next day's punch IN: yesterday stayed open with no hours, and the person showed as at work all night. And whoever came back
-- for dinner after a lunch duty was told "done for today": the evening was never counted.
--
--   * the punch closes the duty that is open — today's, or yesterday's when it began less than 14 hours ago. Longer than that is
--     a forgotten punch out (in at 6 pm, next punch 9 am): that one is a new day's in, as before.
--   * a punch after the day's out opens the same row again: earlier_hours keeps the hours so far, resumed_at when this part began.
--     The row stays one per person per day, so the register, payroll and the reports read it as they did.
--   * a second tap within 2 minutes of the out changes nothing.
--   * "on duty now" (cleaning jobs, outlets) sees a night duty after midnight.
alter table public.staff_attendance add column if not exists resumed_at timestamptz, add column if not exists earlier_hours numeric(6,2);
alter table public.labour_attendance add column if not exists resumed_at timestamptz, add column if not exists earlier_hours numeric(6,2);

create or replace function public._attend(p_restaurant uuid, p_labourer uuid, p_profile uuid, p_method text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_distance integer DEFAULT NULL::integer, p_accuracy integer DEFAULT NULL::integer, p_photo text DEFAULT NULL::text, p_by uuid DEFAULT NULL::uuid, p_device text DEFAULT NULL::text,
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
    -- 0255: the punch closes the duty that is open, whichever day it began: a night duty ends after midnight
    select * into a from labour_attendance where labourer_id = p_labourer and out_at is null and in_at is not null and coalesce(resumed_at, in_at) <= v_at
       and (work_date = today or (work_date = today - 1 and coalesce(resumed_at, in_at) > v_at - interval '14 hours'))
     order by work_date desc limit 1;
    if found then
      update labour_attendance set out_at = v_at, method_out = p_method,
        hours = round((coalesce(a.earlier_hours, 0) + extract(epoch from v_at - coalesce(a.resumed_at, a.in_at)) / 3600)::numeric, 2) where id = a.id;
      dir := 'out';
    else
      select * into a from labour_attendance where labourer_id = p_labourer and work_date = today;
      if not found then
        insert into labour_attendance(restaurant_id, labourer_id, work_date, in_at, wage, created_by, method_in)
          values (p_restaurant, p_labourer, today, v_at, wage, p_by, p_method);
        dir := 'in';
      elsif a.out_at is null and (a.in_at is null or v_at < a.in_at) then
        -- 0240: a punch from before the one recorded (it waited on a device) starts the day earlier — never an out before the in
        update labour_attendance set in_at = v_at, method_in = p_method where id = a.id;
        dir := 'in';
      elsif a.out_at is null or v_at < a.out_at + interval '2 minutes' then
        -- a second tap, or an old punch that waited on a device: the day already says it
        return jsonb_build_object('name', who, 'event', 'done', 'hours', a.hours);
      else
        -- 0255: back for a second duty the same day (lunch, then dinner): the same row goes on, the hours so far kept
        update labour_attendance set earlier_hours = coalesce(a.hours, 0), resumed_at = v_at, out_at = null, method_out = null where id = a.id;
        dir := 'in';
      end if;
    end if;
  else
    select full_name into who from profiles where id = p_profile and restaurant_id = p_restaurant;
    if not found then raise exception 'staff member not found' using errcode = 'P0002'; end if;
    -- 0255: the punch closes the duty that is open, whichever day it began: a night duty ends after midnight
    select * into a from staff_attendance where profile_id = p_profile and out_at is null and in_at is not null and coalesce(resumed_at, in_at) <= v_at
       and (work_date = today or (work_date = today - 1 and coalesce(resumed_at, in_at) > v_at - interval '14 hours'))
     order by work_date desc limit 1;
    if found then
      update staff_attendance set out_at = v_at, method_out = p_method,
        hours = round((coalesce(a.earlier_hours, 0) + extract(epoch from v_at - coalesce(a.resumed_at, a.in_at)) / 3600)::numeric, 2) where id = a.id;
      dir := 'out';
    else
      select * into a from staff_attendance where profile_id = p_profile and work_date = today;
      if not found then
        insert into staff_attendance(restaurant_id, profile_id, work_date, in_at, created_by, method_in)
          values (p_restaurant, p_profile, today, v_at, p_by, p_method);
        dir := 'in';
      elsif a.out_at is null and (a.in_at is null or v_at < a.in_at) then
        -- 0240: a punch from before the one recorded (it waited on a device) starts the day earlier — never an out before the in
        update staff_attendance set in_at = v_at, method_in = p_method where id = a.id;
        dir := 'in';
      elsif a.out_at is null or v_at < a.out_at + interval '2 minutes' then
        -- a second tap, or an old punch that waited on a device: the day already says it
        return jsonb_build_object('name', who, 'event', 'done', 'hours', a.hours);
      else
        -- 0255: back for a second duty the same day (lunch, then dinner): the same row goes on, the hours so far kept
        update staff_attendance set earlier_hours = coalesce(a.hours, 0), resumed_at = v_at, out_at = null, method_out = null where id = a.id;
        dir := 'in';
      end if;
    end if;
  end if;
  insert into attendance_punches(restaurant_id, labourer_id, profile_id, direction, method, lat, lng, distance_m, accuracy_m, photo_path, device, created_by, at, client_id)
    values (p_restaurant, p_labourer, p_profile, dir, p_method, p_lat, p_lng, p_distance, p_accuracy, p_photo, p_device, p_by, v_at, p_client_id);
  return jsonb_build_object('name', who, 'event', dir, 'at', v_at, 'method', p_method);
end $function$;

-- one answer to "is this person at work now": an open duty, today's or a night one that began less than 14 hours ago
create or replace function public._on_duty(p_profile uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff_attendance a where a.profile_id = p_profile and a.in_at is not null and a.out_at is null
    and (a.work_date = (now() at time zone 'Asia/Kolkata')::date
         or (a.work_date = (now() at time zone 'Asia/Kolkata')::date - 1 and coalesce(a.resumed_at, a.in_at) > now() - interval '14 hours')));
$$;
revoke all on function public._on_duty(uuid) from public, anon, authenticated;

-- the three places that asked it by today's date alone, changed in place (nothing else in them moves)
do $do$
declare
  d text; n text; r record;
begin
  for r in select * from (values
    ('clean_board', 'exists (select 1 from staff_attendance a where a.profile_id = p.id and a.work_date = today and a.in_at is not null and a.out_at is null)', '_on_duty(p.id)'),
    ('clean_auto_assign', 'exists (select 1 from staff_attendance a where a.profile_id = p.id and a.work_date = today and a.in_at is not null and a.out_at is null)', '_on_duty(p.id)'),
    ('chain_overview', '(select count(*) from staff_attendance sa where sa.restaurant_id = r.id and sa.work_date = today and sa.in_at is not null and sa.out_at is null)',
       '(select count(*) from staff_attendance sa where sa.restaurant_id = r.id and sa.work_date >= today - 1 and sa.in_at is not null and sa.out_at is null and _on_duty(sa.profile_id))')
  ) v(fn, was, now_is) loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.fn;
    if position(r.now_is in d) > 0 then continue; end if;
    n := replace(d, r.was, r.now_is);
    if n = d then raise exception '0255: % does not read as expected', r.fn; end if;
    execute n;
  end loop;
end $do$;

notify pgrst, 'reload schema';
