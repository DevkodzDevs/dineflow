-- 0201 · The review's open items (the owner, 2026-11-29: "still open" — finish them).
--
--  1. An expired or suspended membership now stops changes, not only screens. _request_gate runs before every request the API
--     answers (PostgREST's db_pre_request): a signed-in person of a property whose membership has ended may still read, renew,
--     sign in and out — every other write (a table write or any RPC) is refused with one sentence. The master is never
--     stopped. The screens already sent such a person to /membership; a request made straight to the API went through.
--     Defensive: if anything in the check itself fails, the request goes on (a broken gate must never stop every property).
--  2. A facility booking cancelled after it was charged to a room puts the money back on the folio (a reversing line),
--     instead of leaving the charge there.
--  3. coupon_check and public_book use the India date (they used the server's UTC date: an offer ended, or a stay for today
--     was refused, 5½ hours early or late).
--  4. A labourer's Fingerprint / Face ID: one device; a second needs the owner, a manager or a supervisor to reset the first
--     (attendance_passkey_reset). Anyone with the punch link could add their own phone and punch for them.

-- 1 · the membership gate
create or replace function public._request_gate()
returns void language plpgsql stable security definer set search_path = public as $$
declare m text; p text; rid uuid; st text;
begin
  begin
    m := upper(coalesce(current_setting('request.method', true), 'GET'));
    if m in ('GET', 'HEAD', 'OPTIONS') then return; end if;
    -- the caller's own role from the token (current_user is this function's owner here): anon flows, the service role, the Box go on
    if coalesce(auth.role(), '') <> 'authenticated' then return; end if;
    if coalesce(is_platform_admin(), false) then return; end if;                    -- the master, also when acting as a property
    p := coalesce(current_setting('request.path', true), '');
    -- what a locked property may still do: read its session, renew, sign in / out and the password chores, report an error
    if p ~ '^/rpc/(session_bundle|plan_for_me|membership_checkout_begin|membership_checkout_order|redeem_membership|report_client_error|is_master|login_gate|login_failed|account_finish|clear_password_change_flag|clear_password_change_flag_forced|defer_password_change|enforce_temp_password_lockout|request_password_otp|request_password_otp_for|request_password_reset|verify_password_otp|reset_password_with_code)$' then return; end if;
    rid := auth_restaurant_id();
    if rid is null then return; end if;
    st := membership_state_for(rid);
  exception when others then
    return;                                                                          -- never stop everyone because the check broke
  end;
  if st in ('expired', 'suspended') then
    raise exception 'This property''s membership has %. Renew it in Membership to make changes.', case when st = 'suspended' then 'been paused' else 'ended' end
      using errcode = '42501';
  end if;
end $$;
revoke all on function public._request_gate() from public;
grant execute on function public._request_gate() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request = 'public._request_gate';
notify pgrst, 'reload config';

-- 2 · a cancelled facility booking takes its charge back off the folio
create or replace function public.facility_cancel_reverse()
returns trigger language plpgsql security definer set search_path = public as $$
declare charged numeric;
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' and new.booking_id is not null then
    select coalesce(sum(amount), 0) into charged from booking_charges where ref_type = 'facility_booking' and ref_id = new.id;
    if charged <> 0 then
      insert into booking_charges(restaurant_id, booking_id, kind, description, amount, ref_type, ref_id, created_by)
        select new.restaurant_id, new.booking_id, 'facility', 'Cancelled · ' || coalesce(f.name, 'facility'), -charged, 'facility_booking', new.id, auth.uid()
        from facilities f where f.id = new.facility_id;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_facility_cancel_reverse on public.facility_bookings;
create trigger trg_facility_cancel_reverse after update of status on public.facility_bookings for each row execute function public.facility_cancel_reverse();

-- 3 · the India date
CREATE OR REPLACE FUNCTION public.coupon_check(p_code text, p_subtotal numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); o offers%rowtype; nowk time := (now() at time zone 'Asia/Kolkata')::time; dow int := extract(isodow from (now() at time zone 'Asia/Kolkata'))::int;
begin
  select * into o from offers where restaurant_id = rid and code is not null and upper(code) = upper(trim(p_code));
  if not found then raise exception 'no offer with that code'; end if;
  if not o.is_active then raise exception 'that offer is switched off'; end if;
  if o.scope not in ('dining', 'both') then raise exception 'that code is for online orders only'; end if;
  if o.starts_on is not null and o.starts_on > (now() at time zone 'Asia/Kolkata')::date then raise exception 'that offer has not started yet'; end if;
  if o.ends_on is not null and o.ends_on < (now() at time zone 'Asia/Kolkata')::date then raise exception 'that offer has ended'; end if;
  if o.days is not null and not (dow = any(o.days)) then raise exception 'that offer is not on today'; end if;
  if o.from_time is not null and o.to_time is not null and not (nowk between o.from_time and o.to_time) then raise exception 'that offer runs %–% only', to_char(o.from_time, 'HH24:MI'), to_char(o.to_time, 'HH24:MI'); end if;
  if coalesce(p_subtotal, 0) < o.min_order then raise exception 'that offer needs a bill of at least ₹%', o.min_order; end if;
  if o.kind not in ('flat_pct', 'flat_amount') then raise exception 'that offer cannot be applied at the till'; end if;
  return jsonb_build_object('id', o.id, 'title', o.title, 'code', o.code, 'kind', o.kind, 'value', o.value,
    'pct', case when o.kind = 'flat_pct' then o.value else 0 end,
    'amount', case when o.kind = 'flat_amount' then least(o.value, coalesce(p_subtotal, 0)) else 0 end);
end $function$;

CREATE OR REPLACE FUNCTION public.public_book(p_slug text, p_room_type_id uuid, p_check_in date, p_check_out date, p_guest jsonb, p_adults integer DEFAULT 2, p_children integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid; rm uuid; gid uuid; bid uuid; rt numeric; n int; bno int; ph text;
begin
  select id into rid from restaurants where booking_slug = p_slug and booking_engine and membership_state_for(id) in ('trial','active');   -- 0100
  if rid is null then raise exception 'bookings are closed'; end if;
  if p_check_out <= p_check_in or p_check_in < (now() at time zone 'Asia/Kolkata')::date then raise exception 'choose valid dates'; end if;
  n := p_check_out - p_check_in;
  -- 0098: online, a stay is up to 30 nights and starts within two years; longer, the property takes it
  if n > 30 or p_check_in > (now() at time zone 'Asia/Kolkata')::date + 730 then raise exception 'for a stay this long or this far ahead, please call the property'; end if;
  -- 0098: a name and a phone number the property can call; three bookings a day per number, twenty
  -- an hour per property
  if coalesce(trim(p_guest->>'full_name'), '') = '' then raise exception 'name and phone are needed'; end if;
  ph := right(regexp_replace(coalesce(p_guest->>'phone', ''), '\D', '', 'g'), 10);
  if length(ph) < 8 then raise exception 'please give a phone number the property can call'; end if;
  if not _hit('book:' || rid || ':' || ph, 3, interval '1 day') then raise exception 'this number has booked a few times today already — please call the property'; end if;
  if not _hit('book:' || rid, 20, interval '1 hour') then raise exception 'the booking page is very busy — please try again in a few minutes'; end if;
  -- 0098: what the page shows as stop-sell, or with no rooms left to sell online, cannot be booked here either
  if exists (select 1 from rate_inventory ri where ri.restaurant_id = rid and ri.room_type_id = p_room_type_id
               and ri.stay_date >= p_check_in and ri.stay_date < p_check_out
               and (ri.stop_sell or (ri.open_rooms is not null and ri.open_rooms <= (
                     select count(*) from bookings b join rooms r2 on r2.id = b.room_id
                      where r2.room_type_id = p_room_type_id and b.status in ('reserved','checked_in')
                        and b.check_in <= ri.stay_date and b.check_out > ri.stay_date))))
    then raise exception 'those dates just filled up'; end if;
  select r.id into rm from rooms r where r.restaurant_id = rid and r.room_type_id = p_room_type_id and r.status <> 'maintenance'
    and not exists (select 1 from bookings b where b.room_id = r.id and b.status in ('reserved','checked_in') and b.check_in < p_check_out and b.check_out > p_check_in)
    order by r.sort_order limit 1;
  if rm is null then raise exception 'those dates just filled up'; end if;
  select coalesce(max(coalesce(ri.rate, rt2.base_rate)), 0) into rt from room_types rt2
    left join rate_inventory ri on ri.room_type_id = rt2.id and ri.restaurant_id = rid and ri.stay_date between p_check_in and p_check_out - 1
    where rt2.id = p_room_type_id and rt2.restaurant_id = rid;
  insert into guests(restaurant_id, full_name, phone, email)
    values (rid, left(trim(p_guest->>'full_name'), 80), left(p_guest->>'phone', 20), left(p_guest->>'email', 120)) returning id into gid;
  -- 0098: the property's own counter. next_number('booking') looked for a property in the caller's
  -- session — a guest has none — and raised, so no booking from this page ever went through.
  bno := next_number('booking', rid);
  insert into bookings(restaurant_id, booking_no, guest_id, room_id, check_in, check_out, adults, children, rate, status, source, notes)
    values (rid, bno, gid, rm, p_check_in, p_check_out,
            least(greatest(coalesce(p_adults, 2), 1), 20), least(greatest(coalesce(p_children, 0), 0), 20),
            rt, 'reserved', 'direct', left(p_guest->>'note', 500))
    returning id into bid;
  return jsonb_build_object('booking_id', bid, 'nights', n, 'rate', rt, 'total', rt * n);
end $function$;

-- 4 · a labourer's second device needs a manager
create or replace function public.attendance_passkey_reset(p_labourer uuid default null, p_profile uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); n integer;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if auth_role()::text not in ('owner', 'manager', 'supervisor', 'supervisor_2') then raise exception 'only the owner, a manager or a supervisor can reset Fingerprint / Face ID' using errcode = '42501'; end if;
  if (p_labourer is null) = (p_profile is null) then raise exception 'say whose device to reset'; end if;
  delete from attendance_passkeys where restaurant_id = rid and (labourer_id = p_labourer or profile_id = p_profile);
  get diagnostics n = row_count;
  perform audit_log(rid, 'staff.access', 'attendance', coalesce(p_labourer, p_profile), 'Fingerprint / Face ID reset', null, null, jsonb_build_object('devices', n), null);
  return n;
end $$;
revoke all on function public.attendance_passkey_reset(uuid, uuid) from public, anon;
grant execute on function public.attendance_passkey_reset(uuid, uuid) to authenticated;
