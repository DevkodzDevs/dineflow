-- 0242 — check-in, check-out and a new stay ask who is calling (2026-12-17, the comparison-video gaps, after T7)
--
-- What was wrong: check_in, check_out and create_booking (0228's bodies) checked only that the booking or room is this
-- property's (auth_restaurant_id()). Any signed-in login of a resort — a chef, a housekeeper, a waiter — could check a guest in
-- or out, take a check-out payment or make a stay straight through the API, though no screen of theirs offers it. T7 (0240)
-- closed the same hole on booking_move_room, the punches and the table bookings; these three were left for this file.
--
-- What it is now: the live bodies (pg_get_functiondef, 2026-12-17 — identical to 0228's file) plus one marked check at the
-- top of each: has_module('frontdesk') — the menu's own rule (effective_modules: the property's sections ∩ the role's
-- ceiling ∩ this person's ticks), the rule 0240 gave booking_move_room. So the people allowed are exactly the people who see
-- Front desk today: the only screens that call these three are Front desk's board, its folio and its online check-in panel
-- (app/(app)/frontdesk), its offline queue (lib/offline/desk.ts → sync.ts) and Master control's flow test, which signs in as a
-- front-desk login. The guest's own booking page uses public_book (0098), not create_booking, and is untouched.
--
-- "is not true": a login with no sections gets null from has_module and is refused, never let through. A refusal is 42501,
-- "Front desk is not open to you here"; a queued check-in, check-out or booking that meets it when the line is back is held
-- for a person (sync.ts holds on "not open to you", as for T7's). Another property's booking or room is still "not found".
-- A restaurant whose sections leave out Front desk is refused by the check; one with no section list (enabled_modules null —
-- three of the five on live, 2026-12-17) passes it, as its menu rule does, and stops at "room not found": it has no rooms.
--
-- The check comes first, before the replay answers (0228's "already done" for a queued call): a login whose Front desk was
-- taken away is told so, rather than told that the stay it queued went through.
--
-- Signatures are unchanged (create or replace keeps the grants); the grants are said again below so the file stands alone.

create or replace function public.check_in(p_booking_id uuid, p_client_id uuid default null::uuid, p_at timestamp with time zone default null::timestamp with time zone)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare b bookings%rowtype; r rooms%rowtype; why text; v_at timestamptz := _offline_at(p_at, p_client_id);
begin
  -- 0242 who may: whoever can open Front desk, the only screen with Check in
  if has_module('frontdesk') is not true then raise exception 'Front desk is not open to you here' using errcode = '42501'; end if;
  select * into b from bookings where id = p_booking_id and restaurant_id = auth_restaurant_id() and status = 'reserved' for update;
  if not found then
    -- 0228: a queued check-in that already happened (this device's earlier send, or another device) is done
    if p_client_id is not null and exists (select 1 from bookings where id = p_booking_id and restaurant_id = auth_restaurant_id()
                                            and status in ('checked_in', 'checked_out')) then return; end if;
    raise exception 'booking not found or not in reserved state';
  end if;
  -- 0166: the guest goes in only when Room status says the room is ready (was: only the inspection, and only where required)
  select * into r from rooms where id = b.room_id for update;
  why := _room_not_ready(b.room_id, b.id);
  if why is not null then raise exception '%', why using errcode = 'P0001'; end if;
  update bookings set status = 'checked_in', checked_in_at = v_at where id = b.id;
  update rooms set status = 'occupied' where id = b.room_id;
  update guests set visits = visits + 1 where id = b.guest_id;
end $function$;

create or replace function public.check_out(p_booking_id uuid, p_payments jsonb, p_client_id uuid default null::uuid, p_at timestamp with time zone default null::timestamp with time zone)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare b bookings%rowtype; f record; p jsonb; paid numeric := 0; iid uuid; ono integer; v_at timestamptz := _offline_at(p_at, p_client_id);
begin
  -- 0242 who may: whoever can open Front desk, the only screen with Check out (and the payment taken with it)
  if has_module('frontdesk') is not true then raise exception 'Front desk is not open to you here' using errcode = '42501'; end if;
  select * into b from bookings where id = p_booking_id and restaurant_id = auth_restaurant_id() and status = 'checked_in' for update;
  if not found then
    -- 0228: a queued check-out that already landed answers with the stay invoice it made
    if p_client_id is not null then
      select i.id into iid from invoices i join bookings x on x.id = i.booking_id
       where x.id = p_booking_id and x.restaurant_id = auth_restaurant_id() and x.status = 'checked_out' and i.kind = 'stay'
       order by i.issued_at desc limit 1;
      if found then return iid; end if;
    end if;
    raise exception 'guest is not checked in';
  end if;
  -- 0170: room service still on its way would never reach the invoice — post it (or bill it) first
  select order_no into ono from orders where booking_id = b.id and status = 'open' order by created_at limit 1;
  if found then raise exception 'room service order #% is still open — post it to the room or bill it before check-out', ono; end if;
  -- 0228: the late check-out as it stood when the guest paid
  perform set_config('dineflow.as_of', v_at::text, true);
  select * into f from folio_totals(b.id);
  for p in select * from jsonb_array_elements(coalesce(p_payments,'[]'::jsonb)) loop
    -- 0208: the way it was paid, kept as a field (the cash-up counts it), not only in the words of the line. 0228: dated when paid.
    insert into booking_charges(restaurant_id, booking_id, kind, description, amount, created_by, pay_method, created_at)
      values (b.restaurant_id, b.id, 'discount', 'Payment · '||upper(p->>'method')||coalesce(' '||(p->>'ref'),''), -(p->>'amount')::numeric, auth.uid(),
              case when lower(p->>'method') in ('cash', 'upi', 'card', 'other') then lower(p->>'method') else 'other' end, v_at);
    paid := paid + (p->>'amount')::numeric;
  end loop;
  if paid + 0.01 < f.balance then
    if coalesce(f.late_fee, 0) > 0 then
      raise exception 'balance % remains — it includes the late check-out (%), reopen the folio to see it', f.balance - paid, f.late_label;
    end if;
    raise exception 'balance % remains', f.balance - paid;
  end if;
  -- 0171: what the late check-out came to, kept, so the closed stay never changes
  update bookings set status = 'checked_out', checked_out_at = v_at,
         late_fee = coalesce(f.late_fee, 0), late_label = f.late_label where id = b.id;
  perform set_config('dineflow.as_of', '', true);
  update rooms set status = 'cleaning' where id = b.room_id;
  insert into housekeeping_tasks(restaurant_id, room_id, kind, notes) values (b.restaurant_id, b.room_id, 'clean', 'Checkout clean');
  iid := generate_stay_invoice(b.id);
  return iid;
end $function$;

create or replace function public.create_booking(p_guest jsonb, p_room_id uuid, p_check_in date, p_check_out date, p_adults integer, p_children integer, p_rate numeric, p_advance numeric, p_source text, p_notes text, p_advance_method text default null::text, p_client_id uuid default null::uuid, p_at timestamp with time zone default null::timestamp with time zone)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare rid uuid := auth_restaurant_id(); gid uuid; bid uuid; why text; v_today date := (now() at time zone 'Asia/Kolkata')::date;
        v_at timestamptz := _offline_at(p_at, p_client_id);
begin
  if rid is null then raise exception 'not signed in'; end if;
  -- 0242 who may: whoever can open Front desk, the only screen with New booking (the guest's own page uses public_book)
  if has_module('frontdesk') is not true then raise exception 'Front desk is not open to you here' using errcode = '42501'; end if;
  -- 0228: the same booking sent again (a lost answer, the outbox) is the booking already made
  if p_client_id is not null then
    select id into bid from bookings where restaurant_id = rid and client_id = p_client_id;
    if found then return bid; end if;
  end if;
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
  insert into bookings(restaurant_id, booking_no, guest_id, room_id, check_in, check_out, adults, children, rate, advance, source, notes, created_by, created_at, client_id)
    values (rid, next_number('booking'), gid, p_room_id, p_check_in, p_check_out, p_adults, p_children, p_rate, coalesce(p_advance,0), p_source, p_notes, auth.uid(), v_at, p_client_id) returning id into bid;
  -- 0210: how the advance was paid, kept on its line — a cash advance is in the drawer (shift_expected, 0208); a call that
  -- does not say (an older app) leaves it unknown, and an unknown way is not counted. 0228: dated when it was taken.
  if p_advance > 0 then insert into booking_charges(restaurant_id, booking_id, kind, description, amount, created_by, pay_method, created_at)
    values (rid, bid, 'discount', 'Advance received', -p_advance, auth.uid(),
            case when lower(p_advance_method) in ('cash', 'upi', 'card', 'other') then lower(p_advance_method) end, v_at); end if;
  if p_check_in = v_today then update rooms set status = 'reserved' where id = p_room_id and status = 'available'; end if;
  return bid;
end $function$;

revoke all on function public.check_in(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.check_in(uuid, uuid, timestamptz) to authenticated, service_role;
revoke all on function public.check_out(uuid, jsonb, uuid, timestamptz) from public, anon;
grant execute on function public.check_out(uuid, jsonb, uuid, timestamptz) to authenticated, service_role;
revoke all on function public.create_booking(jsonb, uuid, date, date, integer, integer, numeric, numeric, text, text, text, uuid, timestamptz) from public, anon;
grant execute on function public.create_booking(jsonb, uuid, date, date, integer, integer, numeric, numeric, text, text, text, uuid, timestamptz) to authenticated, service_role;
