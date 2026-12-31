-- 0260 · a copied sign-in stops at sign-out (launch.md B24, security.md #8)
-- After "Sign out" a copied cookie still opened every screen until its access token ran out (3,600 s): the app trusted the
-- token's signature alone. session_bundle() — the one call every screen makes first — now also asks that the token's session is
-- still in auth.sessions (primary key). A session that is gone gets null, which the app already treats as "sign in again".
-- session_home() is what the gate asks for somebody on /login with a valid token: a session that is gone is told apart, its
-- cookie is dropped and the sign-in form shows — without it /login and the screen would send the browser back and forth.
-- Apply AFTER the code is live: the code works without this file, not the other way round.

create or replace function public._session_alive() returns boolean
language sql stable security definer set search_path = public as $$
  -- a token with no session id (a service or a test) is judged by its signature, as before
  select auth_session_id() is null or exists (select 1 from auth.sessions s where s.id = auth_session_id())
$$;
revoke all on function public._session_alive() from public, anon, authenticated;

create or replace function public.session_home() returns text
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null or not _session_alive() then 'gone' when is_master() then 'admin' else 'dashboard' end
$$;
revoke all on function public.session_home() from public, anon;
grant execute on function public.session_home() to authenticated;

CREATE OR REPLACE FUNCTION public.session_bundle()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with me as (select auth.uid() as uid where _session_alive()),   -- 0260: signed out means signed out, on every copy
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


-- the work-area gate (0256) lets the new question through, as it does is_master
CREATE OR REPLACE FUNCTION public._work_open(p text, m text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select p ~ '^/rpc/(session_bundle|plan_for_me|is_master|session_home|login_gate|login_failed|report_client_error|my_outlets|outlet_switch|work_here|work_state|work_device_here|my_payslips|my_profile_save|leave_request|leave_cancel|voice_unread|chat_[a-z_]+|staff_request_contact_otp|staff_verify_contact|account_finish|clear_password_change_flag|clear_password_change_flag_forced|defer_password_change|enforce_temp_password_lockout|request_password_[a-z_]+|verify_password_otp|reset_password_with_code)$'
      or p ~ '^/(user_prefs|chat_messages|push_subscriptions)$'
      or (m in ('GET', 'HEAD') and p ~ '^/(profiles|staff_attendance|staff_leave|staff_pay|staff_advances|platform_admins)$');
$function$;
