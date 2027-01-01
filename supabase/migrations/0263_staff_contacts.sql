-- 0263 · who may read a colleague's phone and email (1 of 2: the way in; 0264 closes the table's own columns)
-- profiles has one read rule, "your property", because names are on many screens — so a cleaner's own login could read every
-- colleague's phone, emails and emergency contact from the API. These columns now come only from here:
--   · your own row, all of it
--   · everyone's phone and emails: the owner, managers, and whoever has the Staff screen (the owner, 2027-01-01)
--   · a delivery rider's phone: whoever has Online orders or Connections, to hand a delivery over
-- An emergency contact is its own person's only: no screen shows anybody else's.
create or replace function public.staff_contacts()
returns table (id uuid, email text, phone text, contact_email text, contact_verified_at timestamptz, emergency_name text, emergency_phone text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  rid uuid := auth_restaurant_id();
  team boolean := _opens('{staff}') or exists (select 1 from acting_profile() a where a.id = me and a.role in ('owner', 'manager'));
  riders boolean := team or _opens('{online-orders,connections}');
begin
  return query
  select p.id,
    case when p.id = me or team then p.email end,
    p.phone,
    case when p.id = me or team then p.contact_email end,
    case when p.id = me or team then p.contact_verified_at end,
    case when p.id = me then p.emergency_name end,
    case when p.id = me then p.emergency_phone end
  from profiles p
  where p.id = me
     or (p.restaurant_id = rid and (team or (riders and p.is_active and (p.position = 'delivery_rider' or p.department = 'delivery'))));
end $$;
revoke all on function public.staff_contacts() from public, anon;
grant execute on function public.staff_contacts() to authenticated;

-- My profile and the password screen read it away from work too, as they read profiles (0260's list + staff_contacts).
-- With a plan that has ended the app calls it with GET, which 0201's gate lets through as a read.
CREATE OR REPLACE FUNCTION public._work_open(p text, m text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select p ~ '^/rpc/(session_bundle|plan_for_me|is_master|session_home|staff_contacts|login_gate|login_failed|report_client_error|my_outlets|outlet_switch|work_here|work_state|work_device_here|my_payslips|my_profile_save|leave_request|leave_cancel|voice_unread|chat_[a-z_]+|staff_request_contact_otp|staff_verify_contact|account_finish|clear_password_change_flag|clear_password_change_flag_forced|defer_password_change|enforce_temp_password_lockout|request_password_[a-z_]+|verify_password_otp|reset_password_with_code)$'
      or p ~ '^/(user_prefs|chat_messages|push_subscriptions)$'
      or (m in ('GET', 'HEAD') and p ~ '^/(profiles|staff_attendance|staff_leave|staff_pay|staff_advances|platform_admins)$');
$function$;
