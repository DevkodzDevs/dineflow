-- 0228 — The front desk's writes can wait on the device and land once, at the time they happened (2026-12-12, launch list B6b).
--
-- The owner (2026-11-27): "everything done offline kept on the device and, once online, updated correctly with no mistakes".
-- 0199 did that for the Manual bill, cash, expenses and Room status; the front desk only said "no internet" (B6a). The owner
-- (2026-12-12) chose to build B6b on the live database now instead of waiting for staging (decisions.md).
--
-- Four writes gain a client id made on the device and the moment they were done (believed only with the id, in the past,
-- within 3 days — _offline_at, 0199). Sent again (an answer lost on the way, a replay from the outbox) each lands once:
--
--   create_booking   bookings.client_id (unique per property); a second call with the same id returns the same booking.
--                    The booking, its guest and its advance line are dated when they were typed.
--   check_in         the stay starts when the guest went in (checked_in_at); a replay of a check-in that already happened
--                    is done, not an error.
--   check_out        payments and checked_out_at are dated when the guest paid (so cash lands in that shift's drawer —
--                    shift_expected counts by created_at), and the late check-out is reckoned at that moment, not when the
--                    line came back (late_checkout reads the transaction's dineflow.as_of). A replay returns the stay invoice.
--   booking_charge_add  the folio's Extra / Discount line, which the screen wrote straight into booking_charges; now an RPC
--                    (role list as the table's policy) that dedupes on booking_charges.client_id (the index exists since 0199)
--                    and dates the line when it was typed.
--
-- Every check a live call makes is made again when a queued one lands: the room must still be free / ready, the guest still
-- reserved / in, the balance still paid. A refusal is held on the device for a person (lib/offline), never retried blindly.
-- Signatures change (two parameters with defaults), so the old ones are dropped first — a call by the old names still works.

-- 1. a booking made on a device carries its id
alter table public.bookings add column if not exists client_id uuid;
create unique index if not exists bookings_client_idx on public.bookings (restaurant_id, client_id) where client_id is not null;

-- 2. the late check-out reckoned at a given moment (dineflow.as_of, set inside check_out) or now
create or replace function public.late_checkout(p_booking_id uuid)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare b bookings%rowtype; r restaurants%rowtype; due timestamptz; at timestamptz; mins integer; steps numeric; fee numeric; label text;
begin
  select * into b from bookings where id = p_booking_id and restaurant_id = auth_restaurant_id();
  if not found then return null; end if;
  select * into r from restaurants where id = b.restaurant_id;
  due := (b.check_out + coalesce(r.check_out_time, '11:00'::time)) at time zone 'Asia/Kolkata';

  -- a closed stay: what was frozen at check-out (nothing, for stays closed before 0171)
  if b.status <> 'checked_in' then
    return jsonb_build_object('due_at', due, 'minutes', 0, 'nights', 0, 'fee', coalesce(b.late_fee, 0), 'label', b.late_label,
                              'waived', b.late_waived, 'on', r.late_checkout_on, 'frozen', true,
                              'half_after', r.late_half_after_min, 'full_after', r.late_full_after_min);
  end if;

  -- 0228: a check-out queued offline is reckoned at the moment the guest paid (check_out sets dineflow.as_of), never later
  at := coalesce(nullif(current_setting('dineflow.as_of', true), '')::timestamptz, now());
  mins := greatest(0, floor(extract(epoch from (at - due)) / 60)::integer);
  steps := case when r.late_checkout_on and due >= r.late_checkout_since then _late_steps(mins, r.late_half_after_min, r.late_full_after_min) else 0 end;
  fee := case when b.late_waived then 0 else round(steps * coalesce(b.rate, 0), 2) end;
  label := case when steps = 0 then null
                else 'Late check-out · ' || case when mins >= 60 then (mins / 60) || 'h ' || lpad((mins % 60)::text, 2, '0') || 'm' else mins || ' min' end
                     || ' · ' || case when steps = 0.5 then 'half day'
                                      when steps = trunc(steps) then trunc(steps)::int || ' day' || case when steps > 1 then 's' else '' end
                                      else trunc(steps)::int || ' day' || case when steps >= 2 then 's' else '' end || ' + half' end
                     || case when b.late_waived then ' · waived' else '' end end;
  return jsonb_build_object('due_at', due, 'minutes', mins, 'nights', steps, 'fee', fee, 'label', label,
                            'waived', b.late_waived, 'on', r.late_checkout_on, 'frozen', false,
                            'half_after', r.late_half_after_min, 'full_after', r.late_full_after_min);
end $function$;

-- 3. create_booking: + p_client_id, p_at
drop function if exists public.create_booking(jsonb, uuid, date, date, integer, integer, numeric, numeric, text, text, text);
create function public.create_booking(p_guest jsonb, p_room_id uuid, p_check_in date, p_check_out date, p_adults integer, p_children integer,
  p_rate numeric, p_advance numeric, p_source text, p_notes text, p_advance_method text default null,
  p_client_id uuid default null, p_at timestamptz default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare rid uuid := auth_restaurant_id(); gid uuid; bid uuid; why text; v_today date := (now() at time zone 'Asia/Kolkata')::date;
        v_at timestamptz := _offline_at(p_at, p_client_id);
begin
  if rid is null then raise exception 'not signed in'; end if;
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
revoke all on function public.create_booking(jsonb, uuid, date, date, integer, integer, numeric, numeric, text, text, text, uuid, timestamptz) from public, anon;
grant execute on function public.create_booking(jsonb, uuid, date, date, integer, integer, numeric, numeric, text, text, text, uuid, timestamptz) to authenticated, service_role;

-- 4. check_in: + p_client_id, p_at
drop function if exists public.check_in(uuid);
create function public.check_in(p_booking_id uuid, p_client_id uuid default null, p_at timestamptz default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare b bookings%rowtype; r rooms%rowtype; why text; v_at timestamptz := _offline_at(p_at, p_client_id);
begin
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
revoke all on function public.check_in(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.check_in(uuid, uuid, timestamptz) to authenticated, service_role;

-- 5. check_out: + p_client_id, p_at
drop function if exists public.check_out(uuid, jsonb);
create function public.check_out(p_booking_id uuid, p_payments jsonb, p_client_id uuid default null, p_at timestamptz default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare b bookings%rowtype; f record; p jsonb; paid numeric := 0; iid uuid; ono integer; v_at timestamptz := _offline_at(p_at, p_client_id);
begin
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
revoke all on function public.check_out(uuid, jsonb, uuid, timestamptz) from public, anon;
grant execute on function public.check_out(uuid, jsonb, uuid, timestamptz) to authenticated, service_role;

-- 6. the folio's Extra / Discount line, through one function that lands once
create or replace function public.booking_charge_add(p_booking_id uuid, p_kind text, p_description text, p_amount numeric,
  p_client_id uuid default null, p_at timestamptz default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare rid uuid := auth_restaurant_id(); cid uuid; v_amount numeric; v_desc text := btrim(coalesce(p_description, ''));
begin
  if rid is null then raise exception 'not signed in'; end if;
  -- the roles booking_charges_roles_write lets write a folio line
  if auth_role()::text not in ('owner', 'manager', 'supervisor', 'supervisor_2', 'frontdesk', 'cashier') then
    raise exception 'only the front desk, a cashier or a manager can add to a folio' using errcode = '42501';
  end if;
  if p_client_id is not null then
    select id into cid from booking_charges where restaurant_id = rid and client_id = p_client_id;
    if found then return cid; end if;
  end if;
  if p_kind not in ('extra', 'discount') then raise exception 'a folio line is an extra or a discount'; end if;
  if v_desc = '' then raise exception 'say what the line is for'; end if;
  if length(v_desc) > 200 then raise exception 'the description is longer than 200 characters'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000000 then raise exception 'give an amount above zero'; end if;
  if not exists (select 1 from bookings where id = p_booking_id and restaurant_id = rid and status in ('reserved', 'checked_in')) then
    raise exception 'this stay is closed — a line cannot be added';
  end if;
  v_amount := case when p_kind = 'discount' then -abs(p_amount) else abs(p_amount) end;
  insert into booking_charges(restaurant_id, booking_id, kind, description, amount, created_by, client_id, created_at)
    values (rid, p_booking_id, p_kind::charge_kind, v_desc, v_amount, auth.uid(), p_client_id, _offline_at(p_at, p_client_id)) returning id into cid;
  return cid;
end $function$;
revoke all on function public.booking_charge_add(uuid, text, text, numeric, uuid, timestamptz) from public, anon;
grant execute on function public.booking_charge_add(uuid, text, text, numeric, uuid, timestamptz) to authenticated, service_role;
