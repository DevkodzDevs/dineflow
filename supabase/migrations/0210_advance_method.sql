-- 0210 · A booking's advance says how it was paid (2026-11-30, launch list B4b).
--
-- 0208 put the front desk's check-out cash in the cash-up; an advance taken at booking recorded no way of payment, so a
-- cash advance was never in "what the drawer should hold". create_booking gains p_advance_method (cash | upi | card |
-- other, default null) and writes it as the advance line's pay_method; shift_expected (0208) counts it from then on.
-- The old 10-argument function is replaced (dropped, recreated with the 11th argument defaulted) so PostgREST has one
-- create_booking; a caller that does not send the method (the app as deployed before this) still works and its advance
-- stays uncounted. Grants as before: authenticated and service_role, not anon. The advances already written have no way
-- recorded and stay out. Body: the live function with these edits only (gen210.mjs).

drop function if exists public.create_booking(jsonb, uuid, date, date, integer, integer, numeric, numeric, text, text);

CREATE OR REPLACE FUNCTION public.create_booking(p_guest jsonb, p_room_id uuid, p_check_in date, p_check_out date, p_adults integer, p_children integer, p_rate numeric, p_advance numeric, p_source text, p_notes text, p_advance_method text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); gid uuid; bid uuid; why text; v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if rid is null then raise exception 'not signed in'; end if;
  -- 0098: the room, and a guest chosen from the list, must be this property's
  if not exists (select 1 from rooms where id = p_room_id and restaurant_id = rid) then raise exception 'room not found'; end if;
  -- 0166: never an out-of-order room; for a stay from today, only a room Room status calls ready now
  perform 1 from rooms where id = p_room_id for update;
  if exists (select 1 from rooms where id = p_room_id and status = 'maintenance') then
    raise exception '%', _room_not_ready(p_room_id, null) using errcode = 'P0001';
  end if;
  if p_check_in <= v_today then
    why := _room_not_ready(p_room_id, null);
    if why is not null then raise exception '%', why using errcode = 'P0001'; end if;
  end if;
  if exists (select 1 from bookings where room_id = p_room_id and status in ('reserved','checked_in') and check_in < p_check_out and check_out > p_check_in)
    then raise exception 'room is not free for those dates'; end if;
  if p_guest ? 'id' and (p_guest->>'id') <> '' then gid := (p_guest->>'id')::uuid;
    if not exists (select 1 from guests where id = gid and restaurant_id = rid) then raise exception 'guest not found'; end if;   -- 0098
  else insert into guests(restaurant_id, full_name, phone, email, id_type, id_last4, address)
       values (rid, p_guest->>'full_name', p_guest->>'phone', p_guest->>'email', p_guest->>'id_type', p_guest->>'id_last4', p_guest->>'address') returning id into gid; end if;
  insert into bookings(restaurant_id, booking_no, guest_id, room_id, check_in, check_out, adults, children, rate, advance, source, notes, created_by)
    values (rid, next_number('booking'), gid, p_room_id, p_check_in, p_check_out, p_adults, p_children, p_rate, coalesce(p_advance,0), p_source, p_notes, auth.uid()) returning id into bid;
  -- 0210: how the advance was paid, kept on its line — a cash advance is in the drawer (shift_expected, 0208); a call that
  -- does not say (an older app) leaves it unknown, and an unknown way is not counted
  if p_advance > 0 then insert into booking_charges(restaurant_id, booking_id, kind, description, amount, created_by, pay_method)
    values (rid, bid, 'discount', 'Advance received', -p_advance, auth.uid(),
            case when lower(p_advance_method) in ('cash', 'upi', 'card', 'other') then lower(p_advance_method) end); end if;
  if p_check_in = v_today then update rooms set status = 'reserved' where id = p_room_id and status = 'available'; end if;
  return bid;
end $function$;

revoke all on function public.create_booking(jsonb, uuid, date, date, integer, integer, numeric, numeric, text, text, text) from public, anon;
grant execute on function public.create_booking(jsonb, uuid, date, date, integer, integer, numeric, numeric, text, text, text) to authenticated, service_role;
