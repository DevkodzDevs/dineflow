-- 0200 · Fixes from the full review of 2026-11-29 (the owner: "check the whole application — frontend, backend, database,
-- server — and fix what is wrong"). Three independent reviews (database, server, the 0197–0199 changes) and a screen walk.
-- Every function below is its LIVE body with the marked edits only (built by gen200.mjs from pg_get_functiondef).
--
--  Money and stays (any staff login could do these straight through the API):
--   1. booking_charges / bookings / rate_inventory / labour_payments: direct writes only for the roles whose screens make them
--      (restrictive policies on top of tenant_all). A waiter could post "Advance received" to a folio, check a guest out by
--      setting status, or put rooms at ₹1 on the booking page. RPCs (definer) are untouched.
--   2. stock_ledger is append-only from the API (an UPDATE/DELETE desynced current_stock; apply_ledger fires on INSERT only).
--   3. generate_bill / settle_bill / post_order_to_room: roles that never bill (chef, store, housekeeping, employee) cannot; a
--      discount typed at the bill is a cashier's, supervisor's, manager's or owner's (a coupon or points stay the guest's).
--      settle_bill refuses a payment line of zero or less.
--   4. cancel_line and post_order_to_room refuse an order whose bill is out (a dish cancelled after the bill printed left
--      the bill stale; an order with an unpaid bill posted to a room was charged twice).
--   5. dine_award_order_points: only for an order of the caller's own property, and not for a new / rejected / cancelled one.
--  Backups:
--   6. data_node_call: a real node's token is never throttled — only wrong tokens count (one shared bucket let anyone lock
--      every node out with 60 junk tokens).
--   7. data_export_rows for a node: refuses data_settings, temp_passwords, password_otps, contact_otps, data_servers and
--      masks secret-named columns (a node token could read the off-site key and the Supabase token).
--  The 0198 / 0199 work (the review of those changes):
--   8. _offline_at never answers a time in the future (a device clock a minute fast made the next online room tap do nothing).
--   9. a cleaning job finished offline: done_at is when it was done; hk_done marks the room clean only if nothing newer
--      changed it (a late Done flipped a room someone had since marked dirty back to clean, and to sellable).
--  10. _clean_job says "That one was skipped" for a skipped job (it said "already done", which the outbox reads as landed —
--      a Done sent offline vanished).
--  11. a line with no dish is marked typed only when a typed line made it (dineflow.typed, set by _manual_line): aggregator
--      lines and split copies were marked and audited as typed prices. The wrongly marked aggregator lines are unmarked.

-- 8 · never a future time
create or replace function public._offline_at(p_at timestamptz, p_client_id uuid)
returns timestamptz language sql stable set search_path = public as $$
  select case when p_at is null or p_client_id is null or p_at < now() - interval '3 days' then now() else least(p_at, now()) end
$$;
revoke all on function public._offline_at(timestamptz, uuid) from public, anon, authenticated;

-- 10 · a skipped job says so
CREATE OR REPLACE FUNCTION public._clean_job(p_kind text, p_id uuid, OUT status text, OUT assigned_to uuid, OUT taken_by uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); dept text; created uuid; k text := p_kind; hk text;
begin
  if rid is null or _clean_me() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_kind = 'table' then
    select c.status, c.assigned_to, c.taken_by into status, assigned_to, taken_by from table_cleanings c where c.id = p_id and c.restaurant_id = rid for update;
  elsif p_kind = 'room' then
    select h.status::text, h.assigned_to, h.taken_by, h.kind into status, assigned_to, taken_by, hk from housekeeping_tasks h where h.id = p_id and h.restaurant_id = rid for update;
    if hk = 'maintenance' then k := 'job'; dept := 'engineering'; end if;
  elsif p_kind = 'job' then
    select j.status, j.assigned_to, j.taken_by, j.department, j.created_by into status, assigned_to, taken_by, dept, created from jobs j where j.id = p_id and j.restaurant_id = rid for update;
  else
    raise exception 'unknown job';
  end if;
  if not found then raise exception 'that job is not on this property'; end if;
  if not _work_dept_ok(k, dept, assigned_to, created, taken_by, null) then raise exception 'That job is for another department' using errcode = '42501'; end if;
  if status = 'skipped' then raise exception 'That one was skipped'; end if;   -- 0200: not "already done" — the outbox would drop it as landed
  if status = 'done' then raise exception 'That one is already done'; end if;
end $function$;

-- 9 · a room finished offline keeps its time
CREATE OR REPLACE FUNCTION public.clean_done(p_kind text, p_id uuid, p_note text DEFAULT NULL::text, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_client_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j record; me uuid := _clean_me(); boss boolean := _clean_may_assign(); n text := nullif(left(trim(coalesce(p_note, '')), 300), '');
  at timestamptz := _offline_at(p_at, p_client_id);
begin
  select * into j from _clean_job(p_kind, p_id);
  if not boss then
    if j.status = 'in_progress' and j.taken_by <> me and j.assigned_to is distinct from me then raise exception '% is on it', _clean_name(j.taken_by); end if;
    if j.status = 'pending' and j.assigned_to is not null and j.assigned_to <> me then raise exception 'This one is given to %', _clean_name(j.assigned_to); end if;
  end if;
  if p_kind = 'table' then
    update table_cleanings set status = 'done', done_by = me, done_at = at, taken_by = coalesce(taken_by, me), note = coalesce(n, note) where id = p_id;
  elsif p_kind = 'job' then
    update jobs set status = 'done', done_by = me, done_at = at, taken_by = coalesce(taken_by, me), note = coalesce(n, note) where id = p_id;
  else
    update housekeeping_tasks set status = 'done', done_by = me, done_at = at, taken_by = coalesce(taken_by, me),
           notes = case when n is null then notes else concat_ws(' — ', nullif(notes, ''), n) end where id = p_id;   -- hk_done marks the room clean
  end if;
  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.hk_done()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare req boolean;
begin
  if new.status = 'done' and old.status <> 'done' then
    -- 0200: the time it was done (clean_done passes it); a room changed since keeps its newer condition
    new.done_at := case when new.done_at is distinct from old.done_at then least(new.done_at, now()) else now() end;
    if new.kind = 'maintenance' then
      update rooms set status = 'available' where id = new.room_id and status in ('cleaning', 'maintenance');
    else
      select hk_inspect_required into req from restaurants where id = new.restaurant_id;
      update rooms set condition = 'clean', condition_at = new.done_at, inspected_by = null,
        status = case when status = 'cleaning' and not coalesce(req, false) then 'available' else status end
      where id = new.room_id and (condition_at is null or condition_at <= new.done_at);
    end if;
  end if;
  return new;
end $function$;

-- 11 · a typed line says so (dineflow.typed), so a dish-less line made any other way is not taken for one
create or replace function public._manual_line(p_rid uuid, p_item jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  nm text := btrim(regexp_replace(coalesce(p_item->>'name', ''), '\s+', ' ', 'g'));
  pr numeric; who user_role := auth_role();
begin
  if not coalesce((select manual_billing from restaurants where id = p_rid), false) then
    raise exception 'Manual billing is off — the owner turns it on in Settings → Billing' using errcode = 'P0001';
  end if;
  if who is null or who not in ('owner', 'manager', 'cashier') then
    raise exception 'Only the owner, a manager or a cashier can type a price' using errcode = '42501';
  end if;
  if nm = '' then raise exception 'Give the item a name' using errcode = 'P0001'; end if;
  if length(nm) > 80 then raise exception 'An item name is at most 80 letters' using errcode = 'P0001'; end if;
  begin pr := round((p_item->>'price')::numeric, 2); exception when others then pr := null; end;
  if pr is null or pr <= 0 then raise exception 'Give % a price above ₹0', nm using errcode = 'P0001'; end if;
  if pr > 100000 then raise exception 'A typed price is at most ₹1,00,000 a unit' using errcode = 'P0001'; end if;
  perform set_config('dineflow.typed', 'on', true);   -- 0200: read by _order_item_manual on the insert that follows
  return jsonb_build_object('menu_item_id', null, 'name', nm, 'price', pr, 'variant_id', null, 'variant_name', null,
    'addons', '[]'::jsonb, 'components', '[]'::jsonb, 'is_available', true, 'is_active', true, 'manual', true);
end $$;
revoke all on function public._manual_line(uuid, jsonb) from public, anon, authenticated;
alter function public.price_line(uuid, jsonb) volatile;

create or replace function public._order_item_manual()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.menu_item_id is null and coalesce(current_setting('dineflow.typed', true), '') = 'on' then
    new.manual := true; new.manual_by := coalesce(new.manual_by, auth.uid());
  elsif new.menu_item_id is not null then
    new.manual := false; new.manual_by := null;
  end if;
  return new;
end $$;
-- the aggregator lines 0198 took for typed ones: unmarked, and their "Typed price" audit rows removed
delete from audit_events a using order_items i join orders o on o.id = i.order_id
 where a.action = 'price.manual' and a.target_id = i.id and i.manual and o.channel_id is not null;
update order_items i set manual = false, manual_by = null from orders o
 where o.id = i.order_id and i.manual and o.channel_id is not null;

-- 4 · not after the bill is out
CREATE OR REPLACE FUNCTION public.cancel_line(p_item_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); i order_items; o orders;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why the dish is being cancelled'; end if;
  select * into i from order_items where id = p_item_id and restaurant_id = rid for update;
  if not found then raise exception 'line not found'; end if;
  if i.status = 'cancelled' then return; end if;
  select * into o from orders where id = i.order_id;
  if o.status <> 'open' then raise exception 'the order is already billed — void the bill first'; end if;
  -- 0200: a bill raised and not yet paid leaves the order open — the dish was cancelled under a printed bill
  if exists (select 1 from bills where order_id = o.id and status <> 'void') then raise exception 'the bill is already out — void it first to change the order'; end if;
  if i.status = 'served' then raise exception 'a served dish cannot be cancelled'; end if;
  if i.status <> 'pending' and auth_role() not in ('owner', 'manager', 'supervisor', 'supervisor_2') then
    raise exception 'the kitchen has started this dish — a manager must cancel it' using errcode = '42501';
  end if;
  update order_items set status = 'cancelled', cancel_reason = trim(p_reason), cancelled_by = auth.uid(), cancelled_at = now() where id = i.id;
end $function$;

-- 3/4 · posting to a room: a billing role, and not an order with a bill
CREATE OR REPLACE FUNCTION public.post_order_to_room(p_order_id uuid, p_booking_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); amt numeric; ono int; r restaurants%rowtype; grp jsonb; tx jsonb; gst numeric;
begin
  if not exists (select 1 from bookings where id = p_booking_id and restaurant_id = rid and status = 'checked_in') then raise exception 'guest not checked in'; end if;
  -- 0098: the order must be this property's and still open (a billed order posted again is charged twice)
  if not exists (select 1 from orders where id = p_order_id and restaurant_id = rid and status = 'open') then raise exception 'order not found or already settled'; end if;
  -- 0200: an order whose bill is out is paid through the bill, not charged to the room as well; and only the roles that bill
  if exists (select 1 from bills where order_id = p_order_id and status <> 'void') then raise exception 'this order already has a bill — take payment or void it'; end if;
  if auth_role()::text in ('chef', 'store', 'housekeeping', 'employee') then raise exception 'your role cannot charge an order to a room' using errcode = '42501'; end if;
  select * into r from restaurants where id = rid;
  select coalesce(sum(price_snapshot*qty),0), max(o.order_no) into amt, ono from order_items i join orders o on o.id = i.order_id where i.order_id = p_order_id and i.status <> 'cancelled';
  -- 0155: the dishes' value per rate, as generate_bill groups them
  select coalesce(jsonb_agg(jsonb_build_object('rate', rate, 'amount', a)), '[]'::jsonb) into grp
    from (select coalesce(gst_rate, r.gst_rate) rate, sum(price_snapshot * qty) a from order_items
           where order_id = p_order_id and status <> 'cancelled' group by 1) g;
  update orders set booking_id = p_booking_id, status = 'billed' where id = p_order_id and restaurant_id = rid;
  update order_items set status = 'served' where order_id = p_order_id and status <> 'cancelled';
  update kots set status = 'served' where order_id = p_order_id;
  insert into booking_charges(restaurant_id, booking_id, kind, description, amount, ref_type, ref_id, created_by)
    values (rid, p_booking_id, 'restaurant', 'Restaurant order #'||ono, amt, 'order', p_order_id, auth.uid());
  -- restaurant GST on the posted amount — none where the property does not collect it (0100)
  if gst_collectable(r.gst_scheme, r.gstin) and amt > 0 then
    tx := bill_tax(grp, amt, true);
    gst := (tx->>'cgst')::numeric + (tx->>'sgst')::numeric;
    if gst > 0 then
      insert into booking_charges(restaurant_id, booking_id, kind, description, amount, ref_type, ref_id, created_by)
        values (rid, p_booking_id, 'tax', 'GST on order #'||ono, gst, 'order', p_order_id, auth.uid());
    end if;
  end if;
  update dining_tables t set status = 'free' where t.id = (select table_id from orders where id = p_order_id)
    and not exists (select 1 from orders where table_id = t.id and status = 'open');
end $function$;

-- 3 · who raises a bill, and who gives a discount
CREATE OR REPLACE FUNCTION public.generate_bill(p_order_id uuid, p_discount_pct numeric DEFAULT 0, p_discount_amount numeric DEFAULT 0, p_promise_kept boolean DEFAULT NULL::boolean, p_customer_phone text DEFAULT NULL::text, p_customer_name text DEFAULT NULL::text, p_redeem_points numeric DEFAULT 0, p_coupon text DEFAULT NULL::text, p_service_charge boolean DEFAULT NULL::boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rid uuid := auth_restaurant_id(); r restaurants%rowtype; o orders%rowtype; c customers%rowtype;
  sub numeric; disc numeric; taxable numeric; sc numeric; base numeric; chg numeric;
  cg numeric; sg numeric; raw numeric; tot numeric; bid uuid; grp jsonb; tx jsonb; sc_on boolean; eco boolean; ch_kind text;
  fee numeric := 0; waived numeric := 0; kept boolean := null;
  cid uuid := null; cp jsonb := null; pct numeric := coalesce(p_discount_pct, 0); amt numeric := coalesce(p_discount_amount, 0);
  redeem numeric := 0; redeem_amt numeric := 0; other numeric;
begin
  -- 0100: a discount is between nothing and the whole bill — a negative one was a hidden surcharge, and taxed
  if pct < 0 or pct > 100 or amt < 0 or coalesce(p_redeem_points, 0) < 0 then raise exception 'a discount cannot be negative or more than 100%%'; end if;
  -- 0200: the roles that never bill cannot raise one; a discount typed here is a cashier's or above (a coupon or points are the guest's)
  if auth_role()::text in ('chef', 'store', 'housekeeping', 'employee') then raise exception 'your role cannot raise a bill' using errcode = '42501'; end if;
  if (pct > 0 or amt > 0) and auth_role()::text not in ('owner', 'manager', 'supervisor', 'supervisor_2', 'cashier') then
    raise exception 'only a cashier or a manager can give a discount' using errcode = '42501';
  end if;
  select * into r from restaurants where id = rid;
  -- the order is taken for update first: a second cashier reaching the same table waits here, and
  -- then finds the bill this one is about to raise
  select * into o from orders where id = p_order_id and restaurant_id = rid and status = 'open' for update;
  if not found then raise exception 'order not open'; end if;
  if exists (select 1 from bills where order_id = p_order_id and status <> 'void') then raise exception 'bill already exists'; end if;

  select coalesce(sum(price_snapshot * qty), 0) into sub from order_items where order_id = p_order_id and status <> 'cancelled';
  -- 0146: the dishes' value per rate (a dish without its own rate is at the property's)
  select coalesce(jsonb_agg(jsonb_build_object('rate', rate, 'amount', a)), '[]'::jsonb) into grp
    from (select coalesce(gst_rate, r.gst_rate) rate, sum(price_snapshot * qty) a from order_items
           where order_id = p_order_id and status <> 'cancelled' group by 1) g;
  if jsonb_array_length(grp) = 0 then grp := jsonb_build_array(jsonb_build_object('rate', r.gst_rate, 'amount', 0)); end if;

  if norm_phone(p_customer_phone) is not null then cid := customer_upsert(p_customer_phone, coalesce(p_customer_name, o.customer_name));
  elsif norm_phone(o.customer_phone) is not null then cid := customer_upsert(o.customer_phone, o.customer_name);
  else cid := o.customer_id; end if;
  if cid is not null then
    update orders set customer_id = cid, customer_phone = coalesce(customer_phone, p_customer_phone), customer_name = coalesce(customer_name, p_customer_name) where id = o.id;
  end if;

  if nullif(trim(coalesce(p_coupon, '')), '') is not null then
    cp := coupon_check(p_coupon, sub);
    pct := pct + (cp->>'pct')::numeric; amt := amt + (cp->>'amount')::numeric;
  end if;
  -- 0146: what the guest was already promised off when they ordered online (their offer)
  amt := amt + coalesce(o.discount_amount, 0);
  other := least(sub, round(sub * pct/100, 2) + amt);

  if coalesce(p_redeem_points, 0) > 0 then
    if not r.loyalty_enabled then raise exception 'loyalty points are not switched on'; end if;
    if cid is null then raise exception 'a phone number is needed to redeem points'; end if;
    -- and the guest's balance for update, so the same points cannot be spent at two tills
    select * into c from customers where id = cid for update;
    if p_redeem_points > c.points then raise exception 'only % points available', c.points; end if;
    if p_redeem_points < r.loyalty_min_redeem then raise exception 'at least % points must be redeemed at a time', r.loyalty_min_redeem; end if;
    redeem_amt := least(sub - other, round(p_redeem_points * r.loyalty_point_value, 2));
    redeem := round(redeem_amt / r.loyalty_point_value, 2);
  end if;

  disc := least(sub, other + redeem_amt);
  taxable := sub - disc;

  if o.promised_at is not null then
    kept := coalesce(p_promise_kept, case when o.served_at is not null then o.served_at <= o.promised_at else true end);
    if kept then fee := round(taxable * coalesce(o.promise_pct, 0) / 100, 2);
    else waived := taxable; taxable := 0; end if;
  end if;

  -- 0146: who the order came through. An aggregator or ONDC pays the GST itself (section 9(5)).
  select ch.kind::text into ch_kind from order_channels ch where ch.id = o.channel_id;
  eco := coalesce(ch_kind in ('swiggy', 'zomato', 'ondc'), false);
  -- the service charge: the cashier's choice; untouched, on at the till and off for an order placed online
  sc_on := coalesce(r.service_charge_pct, 0) > 0 and coalesce(p_service_charge, o.channel_id is null);
  sc := case when sc_on then round(taxable * r.service_charge_pct/100, 2) else 0 end;
  chg := coalesce(o.extra_charges, 0);
  base := taxable + sc + fee + chg;
  tx := bill_tax(grp, base, gst_collectable(r.gst_scheme, r.gstin) and not eco);
  cg := (tx->>'cgst')::numeric; sg := (tx->>'sgst')::numeric;
  raw := base + cg + sg;
  tot := round(raw);
  insert into bills(restaurant_id, order_id, bill_no, subtotal, discount_pct, discount_amount,
                    service_charge, cgst, sgst, round_off, total,
                    promise_fee, promise_waived, promise_kept, created_by,
                    customer_id, points_redeemed, offer_id, coupon_code,
                    charges, service_charge_on, tax_lines, gst_by_operator)
    values (rid, p_order_id, next_number('bill'), sub, pct, disc,
            sc, cg, sg, tot - raw, tot,
            fee, waived, kept, auth.uid(),
            cid, redeem, nullif(cp->>'id', '')::uuid, cp->>'code',
            chg, sc_on, tx->'lines', eco)
    returning id into bid;
  if redeem > 0 then
    update customers set points = points - redeem where id = cid;
    insert into loyalty_ledger(restaurant_id, customer_id, bill_id, points, kind, note, created_by) values (rid, cid, bid, -redeem, 'redeem', 'Redeemed on bill', auth.uid());
  end if;
  return bid;
exception
  -- the index caught what the lock is there to prevent; say the same thing either way
  when unique_violation then
    if sqlerrm like '%bills_one_live_per_order%' then raise exception 'bill already exists'; else raise; end if;
end $function$;

-- 3 · who takes a payment, and no payment of nothing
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
  for p in select * from jsonb_array_elements(p_payments) loop
    if coalesce((p->>'amount')::numeric, 0) <= 0 then raise exception 'a payment must be more than ₹0'; end if;   -- 0200
    insert into payments(restaurant_id, bill_id, method, amount, ref, client_id)
      values (rid, b.id, (p->>'method')::payment_method, (p->>'amount')::numeric, p->>'ref', nullif(p->>'client_id','')::uuid)
      on conflict do nothing;
    paid := paid + (p->>'amount')::numeric;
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

-- 5 · points only for one's own accepted order
CREATE OR REPLACE FUNCTION public.dine_award_order_points(p_online_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o online_orders%rowtype; r restaurants%rowtype; ch order_channels%rowtype;
        ph text; cid uuid; sub numeric; dish numeric; earned numeric; mode text;
begin
  select * into o from online_orders where id = p_online_order_id for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'no such order'); end if;
  -- 0200: a signed-in caller only for their own property's order, and never for one not accepted
  if auth.uid() is not null and o.restaurant_id is distinct from auth_restaurant_id() then return jsonb_build_object('ok', false, 'why', 'no such order'); end if;
  if o.status::text in ('new', 'rejected', 'cancelled') then return jsonb_build_object('ok', false, 'why', 'not accepted'); end if;
  select * into r from restaurants where id = o.restaurant_id;
  if not r.loyalty_enabled then return jsonb_build_object('ok', false, 'why', 'loyalty off'); end if;
  select * into ch from order_channels where id = o.channel_id;
  if ch.kind is distinct from 'website' then return jsonb_build_object('ok', false, 'why', 'not the own storefront'); end if;
  mode := coalesce(o.raw->>'mode', '');
  if mode not in ('delivery', 'takeaway') then return jsonb_build_object('ok', false, 'why', 'dine-in/room earns at the counter'); end if;
  ph := norm_phone(o.customer_phone);
  if ph is null then return jsonb_build_object('ok', false, 'why', 'no phone'); end if;
  -- idempotent: already earned for this order?
  if exists (select 1 from loyalty_ledger where online_order_id = o.id and kind = 'earn') then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  -- the food value, less any discount the guest was quoted (the fee and tax do not earn), exactly as generate_bill
  sub := coalesce((o.raw->>'subtotal')::numeric, o.gross);
  dish := greatest(0, sub - coalesce((o.raw->>'discount')::numeric, 0));
  earned := round(dish * r.loyalty_earn_pct / 100, 2);
  if earned <= 0 then return jsonb_build_object('ok', false, 'why', 'nothing to earn'); end if;
  -- the customer, found or made by phone (inline, so this does not depend on the caller's own tenant context)
  insert into customers(restaurant_id, phone, name, visits, total_spend, points, last_visit_at)
  values (o.restaurant_id, ph, nullif(o.customer_name, ''), 1, o.gross, earned, now())
  on conflict (restaurant_id, phone) do update
    set name = coalesce(nullif(customers.name, ''), excluded.name),
        visits = customers.visits + 1, total_spend = customers.total_spend + o.gross,
        points = customers.points + earned, last_visit_at = now()
  returning id into cid;
  insert into loyalty_ledger(restaurant_id, customer_id, online_order_id, points, kind, note, created_by)
  values (o.restaurant_id, cid, o.id, earned, 'earn', 'Earned on online order ' || coalesce(o.display_id, ''), auth.uid());
  update online_orders set customer_id = cid where id = o.id and customer_id is null;
  return jsonb_build_object('ok', true, 'points', earned, 'customer', cid);
end $function$;

-- 6 · a real node is never throttled by someone else's wrong tokens
CREATE OR REPLACE FUNCTION public.data_node_call(p_token text, p_fn text, p_args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare s data_servers; cmd data_node_commands; v_cmds jsonb; v_id uuid; v_names text[]; v_out jsonb; v_bucket text;
begin
  p_args := coalesce(p_args, '{}'::jsonb);
  if p_token is null or length(p_token) < 20 then return jsonb_build_object('error', 'not allowed'); end if;
  -- 0200: the token is looked at first — a real node goes on whatever strangers have tried; only wrong tokens are counted
  select * into s from data_servers where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and kind <> 'cloud';
  if not found then
    if (select count(*) from rate_hits where bucket = 'data_node_bad' and at > now() - interval '10 minutes') >= 60 then
      return jsonb_build_object('error', 'too many tries — wait ten minutes');
    end if;
    insert into rate_hits (bucket, at) values ('data_node_bad', now());
    return jsonb_build_object('error', 'not allowed');
  end if;
  perform set_config('dineflow.node', s.id::text, true);
  update data_servers set last_seen_at = now() where id = s.id;

  if p_fn = 'poll' then
    update data_servers set last_report = coalesce(p_args->'report', last_report), version = coalesce(p_args->>'version', version) where id = s.id;
    if jsonb_typeof(p_args->'deleted') = 'array' and jsonb_array_length(p_args->'deleted') > 0 then
      select array_agg(x) into v_names from jsonb_array_elements_text(p_args->'deleted') x;
      delete from data_node_files where server_id = s.id and name = any (v_names);
      delete from data_backups where server_id = s.id and file_path = any (v_names);
    end if;
    if jsonb_typeof(p_args->'files') = 'array' then
      delete from data_node_files f where f.server_id = s.id and not exists (select 1 from jsonb_array_elements(p_args->'files') x where x->>'name' = f.name);
      insert into data_node_files (server_id, name, size_bytes, sha256, stored_at, verified_at, verify_ok, verify_note, backup_id, seen_at)
      select s.id, x->>'name', (x->>'size_bytes')::bigint, x->>'sha256', (x->>'stored_at')::timestamptz, (x->>'verified_at')::timestamptz,
             (x->>'verify_ok')::boolean, left(x->>'verify_note', 300), nullif(x->>'backup_id', '')::uuid, now()
        from jsonb_array_elements(p_args->'files') x where (x->>'name') is not null
      on conflict (server_id, name) do update set size_bytes = excluded.size_bytes, sha256 = excluded.sha256, stored_at = coalesce(excluded.stored_at, data_node_files.stored_at),
        verified_at = excluded.verified_at, verify_ok = excluded.verify_ok, verify_note = excluded.verify_note,
        backup_id = coalesce(excluded.backup_id, data_node_files.backup_id), seen_at = now();
    end if;
    update data_node_commands set status = 'failed', done_at = now(), error = 'the server did not finish it' where server_id = s.id and status = 'taken' and taken_at < now() - interval '1 hour';
    with c as (select id from data_node_commands where server_id = s.id and status = 'queued' order by created_at limit 5 for update skip locked),
         t as (update data_node_commands d set status = 'taken', taken_at = now() from c where d.id = c.id returning d.id, d.op, d.args, d.created_at)
    select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'op', t.op, 'args', t.args, 'created_at', t.created_at) order by t.created_at), '[]'::jsonb) into v_cmds from t;
    v_out := jsonb_build_object('server', jsonb_build_object('id', s.id, 'name', s.name, 'kind', s.kind, 'keep_count', s.keep_count, 'nightly', s.nightly, 'paused', s.paused,
        'brand', s.brand, 'mirror_files', s.mirror_files, 'mirror_buckets', to_jsonb(s.mirror_buckets)),
      'settings', (select jsonb_build_object('include_files', include_files, 'files_cap_mb', files_cap_mb) from data_settings where id),
      'commands', v_cmds, 'now', now());

  elsif p_fn = 'done' then
    v_id := (p_args->>'id')::uuid;
    update data_node_commands set status = case when coalesce((p_args->>'ok')::boolean, true) then 'done' else 'failed' end, done_at = now(),
      result = p_args->'result', error = left(p_args->>'error', 500)
     where id = v_id and server_id = s.id and status = 'taken' returning * into cmd;
    if not found then raise exception 'no such job'; end if;
    if cmd.op in ('delete', 'prune') and cmd.status = 'done' and jsonb_typeof(cmd.result->'deleted') = 'array' then
      select array_agg(x) into v_names from jsonb_array_elements_text(cmd.result->'deleted') x;
      delete from data_node_files where server_id = s.id and name = any (v_names);
      delete from data_backups where server_id = s.id and file_path = any (v_names);
    end if;
    -- 0189: a finished mirror is the NAS's word on its copy of the files — kept on the server row, shown on the NAS page
    if cmd.op = 'mirror' and cmd.status = 'done' then
      update data_servers set mirror_report = cmd.result, mirror_at = now() where id = s.id;
    end if;
    v_out := jsonb_build_object('ok', true);

  elsif p_fn = 'auth' then
    -- the cloud's own route asks "whose token is this?" before it hands a private file to a node
    v_out := jsonb_build_object('id', s.id, 'name', s.name, 'kind', s.kind, 'mirror_files', s.mirror_files, 'mirror_buckets', to_jsonb(s.mirror_buckets));

  elsif p_fn = 'mirror_list' then
    -- one bucket's objects, a page of up to 1000 by name after `after`; only a bucket this server was set to copy
    v_bucket := p_args->>'bucket';
    if v_bucket is null or not (v_bucket = any (s.mirror_buckets)) or not (v_bucket = any (_mirror_buckets())) then raise exception 'that bucket is not for this server' using errcode = '42501'; end if;
    v_out := jsonb_build_object('bucket', v_bucket,
      'public', coalesce((select b.public from storage.buckets b where b.id = v_bucket), false),
      'exists', exists (select 1 from storage.buckets b where b.id = v_bucket),
      'files', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'size', (o.metadata->>'size')::bigint, 'updated_at', o.updated_at, 'etag', o.metadata->>'eTag') order by o.name)
        from (select * from storage.objects o where o.bucket_id = v_bucket and o.name > coalesce(p_args->>'after', '') and o.name not like '%/.emptyFolderPlaceholder' order by o.name limit 1000) o), '[]'::jsonb));

  elsif p_fn = 'tables' then v_out := data_tables();
  elsif p_fn = 'rows' then v_out := data_export_rows(p_args->>'table', coalesce((p_args->>'offset')::int, 0), coalesce((p_args->>'limit')::int, 2000), nullif(p_args->>'restaurant', '')::uuid);
  elsif p_fn = 'users' then v_out := data_auth_users();
  elsif p_fn = 'log' then v_out := to_jsonb(data_backup_log(p_args->>'op', nullif(p_args->>'id', '')::uuid, coalesce(p_args->'p', '{}'::jsonb)));

  elsif p_fn = 'restore' then
    select * into cmd from data_node_commands where id = (p_args->>'command')::uuid and server_id = s.id and op in ('restore', 'restore_preview') and status = 'taken';
    if not found then raise exception 'no restore was asked for' using errcode = '42501'; end if;
    if not (cmd.args->'tables') ? (p_args->>'table') then raise exception 'that table was not asked for' using errcode = '42501'; end if;
    v_out := data_restore_rows(p_args->>'table', p_args->'rows', cmd.op = 'restore' and coalesce((p_args->>'apply')::boolean, false));
  else
    raise exception 'unknown call %', p_fn;
  end if;
  perform set_config('dineflow.node', '', true);
  return v_out;
end $function$;

-- 7 · what a node may read
CREATE OR REPLACE FUNCTION public.data_export_rows(p_table text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 2000, p_restaurant uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare v_rel oid; v_pk text; v_where text := ''; v_res jsonb;
begin
  if not _data_caller() then raise exception 'master only' using errcode = '42501'; end if;
  -- 0200: a node (a NAS, a laptop) never reads the backup settings, sign-in codes or other nodes' keys
  if _data_node_id() is not null and p_table in ('data_settings', 'temp_passwords', 'password_otps', 'contact_otps', 'data_servers') then raise exception 'not for a node: %', p_table using errcode = '42501'; end if;
  select cl.oid into v_rel from pg_class cl where cl.relnamespace = 'public'::regnamespace and cl.relkind = 'r' and cl.relname = p_table;
  if v_rel is null then raise exception 'no such table: %', p_table; end if;
  select string_agg(format('x.%I', a.attname), ', ' order by array_position(i.indkey::int2[], a.attnum)) into v_pk
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey) where i.indrelid = v_rel and i.indisprimary;
  if p_restaurant is not null then
    if p_table = 'restaurants' then v_where := 'where x.id = $1';
    elsif exists (select 1 from pg_attribute a where a.attrelid = v_rel and a.attname = 'restaurant_id' and not a.attisdropped) then v_where := 'where x.restaurant_id = $1';
    else return '[]'::jsonb;
    end if;
  end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from (select x.* from public.%I x %s order by %s limit %s offset %s) t',
                 p_table, v_where, coalesce(v_pk, 'x.ctid'), least(greatest(coalesce(p_limit, 2000), 1), 5000), greatest(coalesce(p_offset, 0), 0))
    into v_res using p_restaurant;
  -- 0200: …and gets secret-named columns as null (gateway secrets, tokens, password and code hashes)
  if _data_node_id() is not null then
    select coalesce(jsonb_agg((select jsonb_object_agg(k, case when k ~* '(secret|token|password|otp|api_key|_hash$)' then 'null'::jsonb else v end) from jsonb_each(e) j(k, v))), '[]'::jsonb)
      into v_res from jsonb_array_elements(v_res) e;
  end if;
  return v_res;
end $function$;

-- 1 · direct writes only by the roles whose screens make them (restrictive: on top of the tenant rule)
drop policy if exists bookings_roles_write on public.bookings;
drop policy if exists bookings_roles_update on public.bookings;
drop policy if exists bookings_roles_delete on public.bookings;
create policy bookings_roles_write on public.bookings as restrictive for insert to authenticated
  with check (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'frontdesk'));
create policy bookings_roles_update on public.bookings as restrictive for update to authenticated
  using (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'frontdesk'));
create policy bookings_roles_delete on public.bookings as restrictive for delete to authenticated
  using (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'frontdesk'));

drop policy if exists booking_charges_roles_write on public.booking_charges;
drop policy if exists booking_charges_roles_update on public.booking_charges;
drop policy if exists booking_charges_roles_delete on public.booking_charges;
create policy booking_charges_roles_write on public.booking_charges as restrictive for insert to authenticated
  with check (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'frontdesk', 'cashier'));
create policy booking_charges_roles_update on public.booking_charges as restrictive for update to authenticated
  using (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'frontdesk', 'cashier'));
create policy booking_charges_roles_delete on public.booking_charges as restrictive for delete to authenticated
  using (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'frontdesk', 'cashier'));

drop policy if exists rate_inventory_roles_write on public.rate_inventory;
drop policy if exists rate_inventory_roles_update on public.rate_inventory;
drop policy if exists rate_inventory_roles_delete on public.rate_inventory;
create policy rate_inventory_roles_write on public.rate_inventory as restrictive for insert to authenticated
  with check (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'frontdesk'));
create policy rate_inventory_roles_update on public.rate_inventory as restrictive for update to authenticated
  using (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'frontdesk'));
create policy rate_inventory_roles_delete on public.rate_inventory as restrictive for delete to authenticated
  using (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'frontdesk'));

drop policy if exists labour_payments_roles_write on public.labour_payments;
drop policy if exists labour_payments_roles_update on public.labour_payments;
drop policy if exists labour_payments_roles_delete on public.labour_payments;
create policy labour_payments_roles_write on public.labour_payments as restrictive for insert to authenticated
  with check (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'cashier'));
create policy labour_payments_roles_update on public.labour_payments as restrictive for update to authenticated
  using (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'cashier'));
create policy labour_payments_roles_delete on public.labour_payments as restrictive for delete to authenticated
  using (auth_role()::text in ('owner', 'manager', 'supervisor', 'supervisor_2', 'cashier'));

-- 2 · the stock ledger is appended to, never rewritten, from the API
drop policy if exists stock_ledger_no_update on public.stock_ledger;
drop policy if exists stock_ledger_no_delete on public.stock_ledger;
create policy stock_ledger_no_update on public.stock_ledger as restrictive for update to authenticated using (false);
create policy stock_ledger_no_delete on public.stock_ledger as restrictive for delete to authenticated using (false);
