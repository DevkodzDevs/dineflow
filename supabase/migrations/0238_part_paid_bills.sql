-- 0238 — A bill can be part-paid, with the balance due shown (task T2, 2026-12-17).
--
-- Until now settle_bill refused any call whose payments did not cover the whole total, so a bill was either unpaid or paid.
-- The owner's rule now (docs/decisions.md, Billing and money):
--   * At Take payment the cashier may take LESS than is due — an explicit "Take part payment", never by accident. The money
--     is recorded at once (method, who took it, the time), the bill stays unpaid showing "Paid ₹X · Balance ₹Y", the table
--     stays occupied, and more part payments may follow. The payment that covers the balance settles the bill exactly as
--     before: paid, order billed, table freed, loyalty earned, receipt.
--   * settle_bill counts what is already on the bill: the new payments need cover only the balance. Over-payment is as before.
--   * The cash-up counts each part payment in the shift and on the day it was taken, by method; the day's sales are as before
--     (a bill's total, the day it is paid). "Unpaid" figures are the balance still due, not the totals.
--   * A bill with money on it is never voided: "Part paid ₹X — take the balance, then use Refund / credit note".
--   * The guest's pay link and the counter's dynamic UPI code ask for the balance, and the gateway settles the balance.
--
-- What changes, each a `create or replace` of the live definition with its exact signature (pg_get_functiondef,
-- 2026-12-17) — grants, owner and search_path stay as they are:
--   1. take_part_payment(bill, payments) — new. Definer, pinned search_path, the caller's property only.
--   2. settle_bill          — starts from the payments already on the bill.
--   3. void_bill            — refuses a bill with any payment on it.
--   4. close_day            — the cash / UPI / card / other split is the money taken that day; new `day_closes.unpaid`.
--   5. shift_expected       — adds `unpaid_due` (balance on unpaid bills) and `part_paid` (how many have money on them).
--   6. pay_link_settle      — the gateway's payment is the balance, not the total again.
--   7. pay_link_gateway     — adds `due` (the balance), which the pay routes charge and check.
--   8. billing_board        — an open order carries its unpaid bill and what is paid on it (Ready to bill: "Part paid").
-- issue_credit_note is not touched (a credit note stays on a fully paid bill; 0237 is another branch's).
-- No new table, so no new policy: `day_closes.unpaid` sits under day_closes' own RLS (tenant_all, no direct writes), and
-- the payments a part payment writes are ordinary payments rows (no direct writes since 0150; read by the property).

-- ═══ day_closes.unpaid ═════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.day_closes add column if not exists unpaid numeric not null default 0;
comment on column public.day_closes.unpaid is
  '0238: the balance still due, when the day was closed, on bills raised up to that day and not yet paid (totals less part payments)';

-- ═══ 1 · take_part_payment ═════════════════════════════════════════════════════════════════════════════════════════════

create or replace function public.take_part_payment(p_bill_id uuid, p_payments jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); b bills%rowtype; p jsonb; amt numeric; paid numeric; took numeric := 0;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  -- the roles settle_bill refuses (0200) and a waiter: a part payment leaves money owed on the bill, which is the till's call
  if auth_role()::text in ('chef', 'store', 'housekeeping', 'employee', 'waiter') then
    raise exception 'your role cannot take a part payment — ask a cashier' using errcode = '42501';
  end if;
  if jsonb_typeof(p_payments) is distinct from 'array' or jsonb_array_length(p_payments) = 0 then raise exception 'say what was paid'; end if;
  -- for update: a part payment and Mark paid at two tills (or two part payments) are taken one after the other
  select * into b from bills where id = p_bill_id and restaurant_id = rid for update;
  if not found then raise exception 'bill not found'; end if;
  if b.status = 'paid' then raise exception 'this bill is already paid'; end if;
  if b.status = 'void' then raise exception 'this bill was voided — raise a new bill'; end if;
  for p in select * from jsonb_array_elements(p_payments) loop
    amt := round(coalesce((p->>'amount')::numeric, 0), 2);
    if amt <= 0 then raise exception 'a payment must be more than ₹0'; end if;
    -- received_by and created_at are the payment's own defaults: who is signed in, and now
    insert into payments(restaurant_id, bill_id, method, amount, ref, client_id)
      values (rid, b.id, (p->>'method')::payment_method, amt, nullif(trim(coalesce(p->>'ref', '')), ''), nullif(p->>'client_id', '')::uuid)
      on conflict do nothing;
    -- a line sent again with its client id is already on the bill: it is not taken twice
    if found then took := took + amt; end if;
  end loop;
  select coalesce(sum(amount), 0) into paid from payments where bill_id = b.id;
  -- a part payment leaves a balance; money that covers it is Mark paid (settle_bill frees the table, earns the points)
  if paid + 0.01 >= b.total then
    raise exception 'that covers the balance (₹%) — use Mark paid', to_char(b.total - (paid - took), 'FM99,99,99,990.00');
  end if;
  return jsonb_build_object('bill_id', b.id, 'total', b.total, 'paid', paid, 'balance', b.total - paid, 'took', took);
end $$;
revoke all on function public.take_part_payment(uuid, jsonb) from public, anon;
grant execute on function public.take_part_payment(uuid, jsonb) to authenticated, service_role;

-- ═══ 2 · settle_bill — the balance, not the total ══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.settle_bill(p_bill_id uuid, p_payments jsonb, p_client_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); b bills%rowtype; r restaurants%rowtype; p jsonb; paid numeric := 0; earned numeric := 0;
begin
  -- 0200: the roles that never bill cannot take a payment
  if auth_role()::text in ('chef', 'store', 'housekeeping', 'employee') then raise exception 'your role cannot take a payment' using errcode = '42501'; end if;
  -- for update: two tills taking the same payment must not count the visit twice
  select * into b from bills where id = p_bill_id and restaurant_id = rid for update;
  if not found then raise exception 'bill not found'; end if;
  if b.status = 'paid' then return; end if;                -- replay-safe
  if b.status = 'void' then raise exception 'this bill was voided — raise a new bill'; end if;   -- 0100: a queued payment cannot revive it
  -- 0238: part payments already on the bill count — these payments need cover only the balance (none on it: as before)
  select coalesce(sum(amount), 0) into paid from payments where bill_id = b.id;
  for p in select * from jsonb_array_elements(p_payments) loop
    if coalesce((p->>'amount')::numeric, 0) <= 0 then raise exception 'a payment must be more than ₹0'; end if;   -- 0200
    insert into payments(restaurant_id, bill_id, method, amount, ref, client_id)
      values (rid, b.id, (p->>'method')::payment_method, (p->>'amount')::numeric, p->>'ref', nullif(p->>'client_id','')::uuid)
      on conflict do nothing;
    -- 0238: a line already on the bill (sent again with its client id) is in the sum above, not counted twice
    if found then paid := paid + (p->>'amount')::numeric; end if;
  end loop;
  if paid + 0.01 < b.total then raise exception 'short by %', b.total - paid; end if;
  if b.customer_id is not null then
    select * into r from restaurants where id = rid;
    if r.loyalty_enabled then earned := round(greatest(0, b.subtotal - b.discount_amount) * r.loyalty_earn_pct / 100, 2); end if;
    update customers set visits = visits + 1, total_spend = total_spend + b.total, last_visit_at = now(), points = points + earned where id = b.customer_id;
    if earned > 0 then
      insert into loyalty_ledger(restaurant_id, customer_id, bill_id, points, kind, note, created_by) values (rid, b.customer_id, b.id, earned, 'earn', 'Earned on bill', auth.uid());
    end if;
  end if;
  update bills set status = 'paid', paid_at = now(), points_earned = earned where id = b.id;
  update orders set status = 'billed' where id = b.order_id;
  update dining_tables t set status = 'free' where t.id = (select table_id from orders where id = b.order_id)
    and not exists (select 1 from orders where table_id = t.id and status = 'open');
end $function$;

-- ═══ 3 · void_bill — never with money on it ════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.void_bill(p_bill_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); b bills; took numeric;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if auth_role() not in ('owner', 'manager', 'supervisor', 'cashier') then raise exception 'your role cannot void a bill — ask a manager' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why the bill is being voided'; end if;
  select * into b from bills where id = p_bill_id and restaurant_id = rid for update;
  if not found then raise exception 'bill not found'; end if;
  if b.status <> 'unpaid' then raise exception 'only an unpaid bill can be voided'; end if;
  -- 0238: money taken on a bill stays on it — a part-paid bill is settled, then refunded with a credit note
  select coalesce(sum(amount), 0) into took from payments where bill_id = b.id;
  if took > 0 then raise exception 'Part paid ₹% — take the balance, then use Refund / credit note', to_char(took, 'FM99,99,99,990.00'); end if;
  update bills set status = 'void', void_reason = trim(p_reason), voided_by = auth.uid(), voided_at = now() where id = b.id;
  -- the order goes back to the floor, to be edited and billed again
  update orders set status = 'open' where id = b.order_id and status = 'billed';
end $function$;

-- ═══ 4 · close_day — money by the day it was taken; the balance still due ══════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.close_day(p_date date, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); did uuid;
begin
  if not has_module('billing') then raise exception 'you do not have the billing section'; end if;
  with b as (
    select id, total from bills where restaurant_id = rid and status = 'paid' and (paid_at at time zone 'Asia/Kolkata')::date = p_date
  ), p as (
    -- 0238: the money taken that day (IST), by method — a part payment on the day it was taken, the balance on the day the
    -- bill was paid. A bill paid in one go is unchanged: its payments are written in the same moment as its paid_at.
    select method, sum(amount) amount from payments
     where restaurant_id = rid and created_at >= (p_date::timestamp at time zone 'Asia/Kolkata')
       and created_at < ((p_date + 1)::timestamp at time zone 'Asia/Kolkata')
     group by method
  ), u as (
    -- 0238: what is still due on the bills raised up to that day and not paid — the balance, not the totals
    select coalesce(sum(greatest(ub.total - coalesce((select sum(x.amount) from payments x where x.bill_id = ub.id), 0), 0)), 0) due
      from bills ub where ub.restaurant_id = rid and ub.status = 'unpaid' and (ub.created_at at time zone 'Asia/Kolkata')::date <= p_date
  )
  insert into day_closes(restaurant_id, business_date, orders_count, total_sales, cash, upi, card, other, notes, closed_by, refunds, unpaid)
  values (rid, p_date, (select count(*) from b), (select coalesce(sum(total), 0) from b),
    coalesce((select amount from p where method = 'cash'), 0), coalesce((select amount from p where method = 'upi'), 0),
    coalesce((select amount from p where method = 'card'), 0), coalesce((select amount from p where method = 'other'), 0),
    p_notes, auth.uid(),
    -- 0146: the money given back that day, on credit notes
    (select coalesce(sum(amount), 0) from credit_notes where restaurant_id = rid and (created_at at time zone 'Asia/Kolkata')::date = p_date),
    (select due from u))
  on conflict (restaurant_id, business_date) do update set
    orders_count = excluded.orders_count, total_sales = excluded.total_sales, cash = excluded.cash,
    upi = excluded.upi, card = excluded.card, other = excluded.other, notes = excluded.notes, closed_at = now(), refunds = excluded.refunds,
    unpaid = excluded.unpaid
  returning id into did;
  return did;
end $function$;

-- ═══ 5 · shift_expected — the balance due on unpaid bills ══════════════════════════════════════════════════════════════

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
    -- 0238: what those bills still owe (totals less part payments), and how many already have money on them
    'unpaid_due', coalesce((select sum(greatest(b.total - coalesce((select sum(x.amount) from payments x where x.bill_id = b.id), 0), 0))
                              from bills b where b.restaurant_id = rid and b.status = 'unpaid'), 0),
    'part_paid', (select count(*) from bills b where b.restaurant_id = rid and b.status = 'unpaid' and exists (select 1 from payments x where x.bill_id = b.id)),
    'open_orders', (select count(*) from orders o where o.restaurant_id = rid and o.status = 'open'),
    'room_charges', coalesce((select sum(bc.amount) from booking_charges bc where bc.restaurant_id = rid and bc.created_at > since), 0),
    'top', coalesce((select jsonb_agg(jsonb_build_object('name', n, 'qty', q)) from (select i.name_snapshot n, sum(i.qty) q from order_items i where i.restaurant_id = rid and i.created_at > since and i.status <> 'cancelled' group by 1 order by 2 desc limit 3) t), '[]'))
  into out;
  return out;
end $function$;

-- ═══ 6 · pay_link_settle — the guest pays the balance ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.pay_link_settle(p_token text, p_method payment_method, p_ref text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b bills%rowtype; tid uuid; due numeric;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'not allowed'; end if;
  select * into b from bills where pay_token = p_token and status <> 'void';
  if not found then raise exception 'bill not found'; end if;
  if b.status = 'paid' then return jsonb_build_object('ok', true, 'already', true); end if;   -- replay-safe: verify and webhook may both arrive
  -- 0238: what part payments at the counter left — the gateway was asked for this (pay_link_gateway's `due`), not the total
  select coalesce(sum(amount), 0) into due from payments where bill_id = b.id;
  due := b.total - due;
  if due > 0 then
    insert into payments(restaurant_id, bill_id, method, amount, ref) values (b.restaurant_id, b.id, p_method, due, p_ref);
  end if;
  update bills set status = 'paid', paid_at = now(), pay_claim_ref = null where id = b.id;
  update orders set status = 'billed' where id = b.order_id;
  update order_items set status = 'served' where order_id = b.order_id and status <> 'cancelled';
  update kots set status = 'served' where order_id = b.order_id;
  select table_id into tid from orders where id = b.order_id;
  if tid is not null and not exists (select 1 from orders where table_id = tid and status = 'open') then
    update dining_tables set status = 'free' where id = tid;
  end if;
  return jsonb_build_object('ok', true);
end $function$;

-- ═══ 7 · pay_link_gateway — what is due ════════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.pay_link_gateway(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare out jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'not allowed'; end if;
  select jsonb_build_object('key_id', g.key_id, 'key_secret', g.key_secret, 'webhook_secret', g.webhook_secret, 'provider', g.provider,
                            'total', b.total, 'bill_no', b.bill_no, 'status', b.status, 'bill_id', b.id, 'name', r.name,
                            'qr_id', b.pay_qr_id, 'qr_url', b.pay_qr_url, 'qr_amount', b.pay_qr_amount,
                            -- 0238: the balance — the bill less what was taken on it at the counter; the routes charge this
                            'due', b.total - coalesce((select sum(p.amount) from payments p where p.bill_id = b.id), 0))
    into out
  from bills b join restaurants r on r.id = b.restaurant_id join payment_gateways g on g.restaurant_id = r.id
  where b.pay_token = p_token and b.status <> 'void' and nullif(g.key_secret, '') is not null;
  return out;   -- null when there is no such bill, or the property has no gateway
end $function$;

-- ═══ 8 · billing_board — an open order's unpaid bill, and what is paid on it ═══════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.billing_board(p_from timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'open', coalesce((select jsonb_agg(x.j order by x.created_at) from (
        select o.created_at, jsonb_build_object(
          'id', o.id, 'order_no', o.order_no, 'type', o.type, 'token_no', o.token_no, 'customer_name', o.customer_name, 'created_at', o.created_at,
          'dining_tables', (select jsonb_build_object('name', t.name) from dining_tables t where t.id = o.table_id),
          'order_items', coalesce((select jsonb_agg(jsonb_build_object('qty', i.qty, 'price_snapshot', i.price_snapshot, 'status', i.status))
                                   from order_items i where i.order_id = o.id), '[]'::jsonb),
          -- 0238: the order's bill while it is out and unpaid, with what is paid on it so far (Ready to bill: "Part paid")
          'bill', (select jsonb_build_object('id', bl.id, 'bill_no', bl.bill_no, 'total', bl.total,
                            'paid', coalesce((select sum(pp.amount) from payments pp where pp.bill_id = bl.id), 0))
                     from bills bl where bl.order_id = o.id and bl.status = 'unpaid' limit 1)) j
        from orders o where o.status = 'open') x), '[]'::jsonb),
    -- today's bills, newest first; who billed (created_by) and who took each payment (received_by, 0139)
    'bills', coalesce((select jsonb_agg(x.j order by x.created_at desc) from (
        select b.created_at, jsonb_build_object(
          'id', b.id, 'bill_no', b.bill_no, 'total', b.total, 'status', b.status, 'created_at', b.created_at, 'paid_at', b.paid_at, 'created_by', b.created_by,
          'orders', (select jsonb_build_object('order_no', o.order_no, 'type', o.type, 'token_no', o.token_no, 'customer_name', o.customer_name,
              'dining_tables', (select jsonb_build_object('name', t.name) from dining_tables t where t.id = o.table_id))
            from orders o where o.id = b.order_id),
          'payments', coalesce((select jsonb_agg(jsonb_build_object('method', p.method, 'amount', p.amount, 'received_by', p.received_by))
                                from payments p where p.bill_id = b.id), '[]'::jsonb)) j
        from bills b where b.created_at >= p_from) x), '[]'::jsonb),
    'closes', coalesce((select jsonb_agg(to_jsonb(c)) from (
        select d.business_date, d.total_sales, d.orders_count from day_closes d order by d.business_date desc limit 1) c), '[]'::jsonb),
    -- the property's people, to name who billed
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name))
      from profiles p where p.restaurant_id = auth_restaurant_id()), '[]'::jsonb)
  )
$function$;
