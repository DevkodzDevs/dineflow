-- 0208 · Front-desk cash in the cash-up (2026-11-30, launch list B4).
--
-- A check-out's payment was written only as a negative folio line ("Payment · CASH", kind 'discount'); the cash-up
-- (shift_expected) counted the restaurant's payments table alone, so a guest's cash at the desk never reached what the
-- drawer should hold — every such shift closed "over" by exactly that cash.
--   * booking_charges.pay_method (cash | upi | card | other, null for anything that is not a payment) — additive, covered
--     by booking_charges' RLS (0005, 0200);
--   * the old check-out payment lines get theirs from their own words ("Payment · CASH …");
--   * check_out sets it;
--   * shift_expected adds desk_cash / desk_upi / desk_card / desk_other / desk_total, and cash_drawer now includes the
--     desk's cash. cash / upi / card / total keep their meaning (the restaurant's bills);
--   * shift_close's summary names the front desk.
-- An advance taken at booking records no way of payment, so it is not counted (launch list B4b). Bodies: the live
-- functions with these edits only (gen208.mjs).

alter table public.booking_charges add column if not exists pay_method text;
do $c$ begin
  if not exists (select 1 from pg_constraint where conname = 'booking_charges_pay_method_check') then
    alter table public.booking_charges add constraint booking_charges_pay_method_check check (pay_method in ('cash', 'upi', 'card', 'other'));
  end if;
end $c$;
create index if not exists booking_charges_paid_idx on public.booking_charges (restaurant_id, created_at) where pay_method is not null;

-- the check-out payments already written: their way of payment is in their words
update public.booking_charges
   set pay_method = case lower((regexp_match(description, '^Payment · ([A-Za-z]+)'))[1]) when 'cash' then 'cash' when 'upi' then 'upi' when 'card' then 'card' else 'other' end
 where pay_method is null and kind = 'discount' and description like 'Payment · %';

CREATE OR REPLACE FUNCTION public.check_out(p_booking_id uuid, p_payments jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b bookings%rowtype; f record; p jsonb; paid numeric := 0; iid uuid; ono integer;
begin
  select * into b from bookings where id = p_booking_id and restaurant_id = auth_restaurant_id() and status = 'checked_in' for update;
  if not found then raise exception 'guest is not checked in'; end if;
  -- 0170: room service still on its way would never reach the invoice — post it (or bill it) first
  select order_no into ono from orders where booking_id = b.id and status = 'open' order by created_at limit 1;
  if found then raise exception 'room service order #% is still open — post it to the room or bill it before check-out', ono; end if;
  select * into f from folio_totals(b.id);
  for p in select * from jsonb_array_elements(coalesce(p_payments,'[]'::jsonb)) loop
    -- 0208: the way it was paid, kept as a field (the cash-up counts it), not only in the words of the line
    insert into booking_charges(restaurant_id, booking_id, kind, description, amount, created_by, pay_method)
      values (b.restaurant_id, b.id, 'discount', 'Payment · '||upper(p->>'method')||coalesce(' '||(p->>'ref'),''), -(p->>'amount')::numeric, auth.uid(),
              case when lower(p->>'method') in ('cash', 'upi', 'card', 'other') then lower(p->>'method') else 'other' end);
    paid := paid + (p->>'amount')::numeric;
  end loop;
  if paid + 0.01 < f.balance then
    if coalesce(f.late_fee, 0) > 0 then
      raise exception 'balance % remains — it includes the late check-out (%), reopen the folio to see it', f.balance - paid, f.late_label;
    end if;
    raise exception 'balance % remains', f.balance - paid;
  end if;
  -- 0171: what the late check-out came to, kept, so the closed stay never changes
  update bookings set status = 'checked_out', checked_out_at = now(),
         late_fee = coalesce(f.late_fee, 0), late_label = f.late_label where id = b.id;
  update rooms set status = 'cleaning' where id = b.room_id;
  insert into housekeeping_tasks(restaurant_id, room_id, kind, notes) values (b.restaurant_id, b.room_id, 'clean', 'Checkout clean');
  iid := generate_stay_invoice(b.id);
  return iid;
end $function$;

CREATE OR REPLACE FUNCTION public.shift_expected()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); since timestamptz; out jsonb;
begin
  declare day_start timestamptz := (date_trunc('day', now() at time zone 'Asia/Kolkata') + interval '6 hours') at time zone 'Asia/Kolkata';
  begin
    if day_start > now() then day_start := day_start - interval '1 day'; end if;
    select max(closed_at) into since from shift_closes where restaurant_id = rid;
    if since is null or since < day_start then since := day_start; end if;
  end;
  with p as (
    select p.method, p.amount from payments p where p.restaurant_id = rid and p.created_at > since
  ), d as (
    -- 0208: money taken at the front desk at check-out (a payment line on the folio, pay_method set)
    select bc.pay_method method, -bc.amount amount from booking_charges bc where bc.restaurant_id = rid and bc.pay_method is not null and bc.created_at > since
  ), c as (
    select coalesce(sum(amount) filter (where kind = 'in'), 0) cin, coalesce(sum(amount) filter (where kind = 'out'), 0) cout
    from cash_movements where restaurant_id = rid and created_at > since
  )
  select jsonb_build_object(
    'since', since,
    'cash', coalesce((select sum(amount) from p where method = 'cash'), 0),
    'upi', coalesce((select sum(amount) from p where method = 'upi'), 0),
    'card', coalesce((select sum(amount) from p where method = 'card'), 0),
    'other', coalesce((select sum(amount) from p where method = 'other'), 0),
    'total', coalesce((select sum(amount) from p), 0),
    'cash_in', (select cin from c),
    'cash_out', (select cout from c),
    'desk_cash', coalesce((select sum(amount) from d where method = 'cash'), 0),
    'desk_upi', coalesce((select sum(amount) from d where method = 'upi'), 0),
    'desk_card', coalesce((select sum(amount) from d where method = 'card'), 0),
    'desk_other', coalesce((select sum(amount) from d where method = 'other'), 0),
    'desk_total', coalesce((select sum(amount) from d), 0),
    'cash_drawer', coalesce((select sum(amount) from p where method = 'cash'), 0) + coalesce((select sum(amount) from d where method = 'cash'), 0) + (select cin from c) - (select cout from c),
    'bills', (select count(*) from bills b where b.restaurant_id = rid and b.status = 'paid' and b.paid_at > since),
    'unpaid', (select count(*) from bills b where b.restaurant_id = rid and b.status = 'unpaid'),
    'open_orders', (select count(*) from orders o where o.restaurant_id = rid and o.status = 'open'),
    'room_charges', coalesce((select sum(bc.amount) from booking_charges bc where bc.restaurant_id = rid and bc.created_at > since), 0),
    'top', coalesce((select jsonb_agg(jsonb_build_object('name', n, 'qty', q)) from (select i.name_snapshot n, sum(i.qty) q from order_items i where i.restaurant_id = rid and i.created_at > since and i.status <> 'cancelled' group by 1 order by 2 desc limit 3) t), '[]'))
  into out;
  return out;
end $function$;

CREATE OR REPLACE FUNCTION public.shift_close(p_counted_cash numeric, p_float numeric DEFAULT 0, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); e jsonb; v numeric; r restaurants; s text; sc shift_closes; d date; drawer numeric;
begin
  if auth_role() not in ('owner', 'manager', 'supervisor', 'cashier') then raise exception 'your role cannot close a shift' using errcode = '42501'; end if;
  select * into r from restaurants where id = rid;
  e := shift_expected();
  drawer := coalesce((e->>'cash_drawer')::numeric, (e->>'cash')::numeric);
  v := p_counted_cash - p_float - drawer;
  d := (now() at time zone 'Asia/Kolkata')::date;
  s := format('%s · %s%s%s. Sales ₹%s from %s bills. Cash ₹%s, UPI ₹%s, card ₹%s.%s Counted ₹%s against ₹%s expected — %s.%s%s',
    r.name, to_char(now() at time zone 'Asia/Kolkata', 'DD Mon HH24:MI'),
    case when (e->>'open_orders')::int > 0 then format(' · %s orders still open', e->>'open_orders') else '' end,
    case when (e->>'unpaid')::int > 0 then format(' · %s bills unpaid', e->>'unpaid') else '' end,
    to_char((e->>'total')::numeric, 'FM99,99,999'), e->>'bills',
    to_char((e->>'cash')::numeric, 'FM99,99,999'), to_char((e->>'upi')::numeric, 'FM99,99,999'), to_char((e->>'card')::numeric, 'FM99,99,999'),
    case when (e->>'cash_in')::numeric > 0 or (e->>'cash_out')::numeric > 0 then format(' Cash in ₹%s, out ₹%s.', to_char((e->>'cash_in')::numeric, 'FM99,99,999'), to_char((e->>'cash_out')::numeric, 'FM99,99,999')) else '' end,
    to_char(p_counted_cash - p_float, 'FM99,99,999'), to_char(drawer, 'FM99,99,999'),
    case when abs(v) < 1 then 'exact' when v > 0 then format('₹%s over', to_char(v, 'FM99,99,999')) else format('₹%s short', to_char(-v, 'FM99,99,999')) end,
    case when coalesce((e->>'desk_total')::numeric, 0) > 0 then format(' Front desk ₹%s (cash ₹%s).', to_char((e->>'desk_total')::numeric, 'FM99,99,999'), to_char(coalesce((e->>'desk_cash')::numeric, 0), 'FM99,99,999')) else '' end ||
    case when (e->>'room_charges')::numeric > 0 then format(' Room charges posted ₹%s.', to_char((e->>'room_charges')::numeric, 'FM99,99,999')) else '' end,
    case when p_note is not null and p_note <> '' then ' ' || p_note else '' end);
  insert into shift_closes(restaurant_id, business_date, opened_at, expected, counted_cash, float_cash, variance, note, summary, closed_by)
    values (rid, d, (e->>'since')::timestamptz, e, p_counted_cash, p_float, v, p_note, s, auth.uid()) returning * into sc;
  return jsonb_build_object('id', sc.id, 'variance', v, 'summary', s, 'expected', e);
end $function$;
