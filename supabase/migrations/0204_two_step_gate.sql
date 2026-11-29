-- 0204 · Two-step sign-in, enforced by the database (the owner, 2026-11-29: "no attacker or hacker can do anything").
-- A person who has turned on two-step sign-in (My profile → an authenticator app's 6-digit code; Supabase Auth TOTP) and whose
-- session has not passed the code (the token's aal is not aal2) is refused every read and write the API answers — so a password
-- that leaked is not enough, whatever client asks. Only is_master, login_gate, login_failed and report_client_error pass before
-- the code (the sign-in calls them). The middleware sends such a session to /login/verify; the screens never meet the refusal.
-- _request_gate keeps 0201's membership rule unchanged after it; anything that breaks inside the checks lets the request through.

create or replace function public._request_gate()
returns void language plpgsql stable security definer set search_path = public as $$
declare m text; p text; rid uuid; st text; second boolean := false;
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
    -- 2 · the membership (0201): an ended or paused membership writes nothing; reads, renewal and the master pass
    if not second then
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
  if st in ('expired', 'suspended') then
    raise exception 'This property''s membership has %. Renew it in Membership to make changes.', case when st = 'suspended' then 'been paused' else 'ended' end
      using errcode = '42501';
  end if;
end $$;
revoke all on function public._request_gate() from public;
grant execute on function public._request_gate() to anon, authenticated, service_role;
