-- 0225 — liquor charged to a room (the Bar's T7a, 2026-12-12)
--
-- What was wrong: 0221 refused it. post_order_to_room raised "this order has liquor — make its bill at the counter", and
-- _post_room_order (a room-service order whose dishes have all gone up) left such an order open, because a room's folio
-- carried GST only: a VAT line posted as `tax` would have been counted only where the property collects GST, and the stay
-- invoice would have shown it as CGST + SGST. A guest in a room with a drink at the bar had to pay at the counter.
--
-- What it is now: an order with liquor goes to the room like any other, split in two.
--   the food   exactly as before — one `restaurant` charge for the food lines and one `tax` charge with their GST (bill_tax on
--              the food lines' rates, only where the property collects GST). An order with no liquor posts exactly as before.
--   the liquor per VAT rate: a `restaurant` charge "Liquor · order #N (VAT 10%)" for the liquor's value and a `tax` charge
--              "VAT 10% on liquor · order #N" (bill_vat, as the counter bill shares it), both marked with the new
--              booking_charges.vat_rate. VAT is charged whatever the GST scheme, as on a counter bill (0221).
--   booking_charges.vat_rate   null = not liquor. Set only by these two functions: fence_booking_charges (the 0150 live body
--              + this check) refuses it on a direct API insert.
--   folio_totals   the 0171 live body; the restaurant tax it adds is GST rows (vat_rate null) where the property collects GST,
--              plus VAT rows (vat_rate set) always. Same return type.
--   generate_stay_invoice   the 0171 live body; a liquor charge is its own line {liquor: true, gst_rate 0, gst 0, vat_rate, vat,
--              sac null} — never taxed with GST, and a food line's GST is looked up among GST rows only. The invoice keeps the
--              liquor apart in the new invoices.vat_base / vat / vat_lines [{rate, base, vat}]; total = round(subtotal −
--              discount + GST + VAT), so the invoice and the folio agree as they did.
--   gst_summary   the 0221 live body; a stay invoice's liquor (vat_base) and VAT are kept out of the stay, B2B and totals rows,
--              and added to the VAT section beside the counter bills' (per rate).
--   _post_order_to_folio(order, booking, food label, GST label, liquor label)   the posting itself, shared by the two.
--
-- RLS: no new table. The new columns keep their tables' policies (booking_charges: tenant_all + 0200's role walls; invoices:
-- tenant_all). The helper is security definer, revoked from everyone but the two definers that call it.

alter table public.booking_charges add column if not exists vat_rate numeric(5,2);
alter table public.booking_charges drop constraint if exists booking_charges_vat_rate_check;
alter table public.booking_charges add constraint booking_charges_vat_rate_check check (vat_rate is null or (vat_rate >= 0 and vat_rate <= 100));
comment on column public.booking_charges.vat_rate is
  'Liquor posted to a room (0225): set on the liquor''s restaurant charge and on its VAT (tax) charge; null on everything else.';

alter table public.invoices add column if not exists vat_base numeric(12,2) not null default 0;
alter table public.invoices add column if not exists vat numeric(12,2) not null default 0;
alter table public.invoices add column if not exists vat_lines jsonb not null default '[]'::jsonb;
comment on column public.invoices.vat_base is 'A stay invoice''s liquor (charged to the room), outside GST (0225).';
comment on column public.invoices.vat is 'The state VAT on that liquor (0225); total = round(subtotal - discount + cgst + sgst + vat).';
comment on column public.invoices.vat_lines is 'The VAT per rate: [{rate, base, vat}] (0225).';

-- ───────── fence_booking_charges: the live body (0150) — the API cannot mark a charge as liquor ─────────
create or replace function public.fence_booking_charges() returns trigger language plpgsql set search_path = public as $$
begin
  if not _api_write() then return coalesce(new, old); end if;
  if tg_op <> 'INSERT' then raise exception 'a room charge is corrected with a new line, not changed' using errcode = '42501'; end if;
  -- 0225: liquor and its VAT reach a folio only through post_order_to_room / _post_room_order
  if new.vat_rate is not null then raise exception 'liquor reaches a room only from the till' using errcode = '42501'; end if;
  return new;
end $$;

-- ───────── _post_order_to_folio: the posting, shared by post_order_to_room and _post_room_order (new) ─────────
CREATE OR REPLACE FUNCTION public._post_order_to_folio(p_order_id uuid, p_booking_id uuid, p_food text, p_gst text, p_liquor text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- The caller has checked the order and the stay. p_food is the food charge's description ('Restaurant order #12'), p_gst the
-- GST charge's ('GST on order #12'), p_liquor the words after "Liquor · " and "on liquor · " ('order #12').
declare o orders%rowtype; r restaurants%rowtype; amt numeric; grp jsonb; tx jsonb; gst numeric; has_liquor boolean;
  lq numeric; vgrp jsonb; vx jsonb; l jsonb; rate_txt text;
begin
  select * into o from orders where id = p_order_id;
  select * into r from restaurants where id = o.restaurant_id;
  has_liquor := exists (select 1 from order_items where order_id = o.id and status <> 'cancelled' and vat_rate is not null);
  -- the food: as before — an order with no liquor posts exactly what 0221 posted (a ₹0 order included)
  select coalesce(sum(price_snapshot * qty), 0) into amt from order_items where order_id = o.id and status <> 'cancelled' and vat_rate is null;
  if not has_liquor or amt <> 0 then
    select coalesce(jsonb_agg(jsonb_build_object('rate', rate, 'amount', a)), '[]'::jsonb) into grp
      from (select coalesce(gst_rate, r.gst_rate) rate, sum(price_snapshot * qty) a from order_items
             where order_id = o.id and status <> 'cancelled' and vat_rate is null group by 1) g;
    insert into booking_charges(restaurant_id, booking_id, kind, description, amount, ref_type, ref_id, created_by)
      values (o.restaurant_id, p_booking_id, 'restaurant', p_food, amt, 'order', o.id, auth.uid());
    if gst_collectable(r.gst_scheme, r.gstin) and amt > 0 then
      tx := bill_tax(grp, amt, true);
      gst := (tx->>'cgst')::numeric + (tx->>'sgst')::numeric;
      if gst > 0 then
        insert into booking_charges(restaurant_id, booking_id, kind, description, amount, ref_type, ref_id, created_by)
          values (o.restaurant_id, p_booking_id, 'tax', p_gst, gst, 'order', o.id, auth.uid());
      end if;
    end if;
  end if;
  if not has_liquor then return; end if;
  -- the liquor: per VAT rate, its value and the VAT on it — whatever the GST scheme, as on a counter bill (0221)
  select coalesce(sum(price_snapshot * qty), 0) into lq from order_items where order_id = o.id and status <> 'cancelled' and vat_rate is not null;
  select coalesce(jsonb_agg(jsonb_build_object('rate', rate, 'amount', a)), '[]'::jsonb) into vgrp
    from (select vat_rate rate, sum(price_snapshot * qty) a from order_items
           where order_id = o.id and status <> 'cancelled' and vat_rate is not null group by 1) g;
  vx := bill_vat(vgrp, lq);
  for l in select * from jsonb_array_elements(vx->'lines') loop
    rate_txt := rtrim(rtrim(((l->>'rate')::numeric)::text, '0'), '.');
    insert into booking_charges(restaurant_id, booking_id, kind, description, amount, ref_type, ref_id, created_by, vat_rate)
      values (o.restaurant_id, p_booking_id, 'restaurant', format('Liquor · %s (VAT %s%%)', p_liquor, rate_txt), (l->>'base')::numeric, 'order', o.id, auth.uid(), (l->>'rate')::numeric);
    if (l->>'vat')::numeric > 0 then
      insert into booking_charges(restaurant_id, booking_id, kind, description, amount, ref_type, ref_id, created_by, vat_rate)
        values (o.restaurant_id, p_booking_id, 'tax', format('VAT %s%% on liquor · %s', rate_txt, p_liquor), (l->>'vat')::numeric, 'order', o.id, auth.uid(), (l->>'rate')::numeric);
    end if;
  end loop;
end $function$;
revoke all on function public._post_order_to_folio(uuid, uuid, text, text, text) from public, anon, authenticated;

-- ───────── post_order_to_room: the live body (0221) — liquor goes to the room with its VAT ─────────
CREATE OR REPLACE FUNCTION public.post_order_to_room(p_order_id uuid, p_booking_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); ono int;
begin
  if not exists (select 1 from bookings where id = p_booking_id and restaurant_id = rid and status = 'checked_in') then raise exception 'guest not checked in'; end if;
  -- 0098: the order must be this property's and still open (a billed order posted again is charged twice)
  if not exists (select 1 from orders where id = p_order_id and restaurant_id = rid and status = 'open') then raise exception 'order not found or already settled'; end if;
  -- 0200: an order whose bill is out is paid through the bill, not charged to the room as well; and only the roles that bill
  if exists (select 1 from bills where order_id = p_order_id and status <> 'void') then raise exception 'this order already has a bill — take payment or void it'; end if;
  if auth_role()::text in ('chef', 'store', 'housekeeping', 'employee') then raise exception 'your role cannot charge an order to a room' using errcode = '42501'; end if;
  select order_no into ono from orders where id = p_order_id;
  update orders set booking_id = p_booking_id, status = 'billed' where id = p_order_id and restaurant_id = rid;
  update order_items set status = 'served' where order_id = p_order_id and status <> 'cancelled';
  update kots set status = 'served' where order_id = p_order_id;
  -- 0225: the food with its GST as before (0155: per dish rate; 0100: only where GST is collected); the liquor with its VAT
  perform _post_order_to_folio(p_order_id, p_booking_id, 'Restaurant order #'||ono, 'GST on order #'||ono, 'order #'||ono);
  update dining_tables t set status = 'free' where t.id = (select table_id from orders where id = p_order_id)
    and not exists (select 1 from orders where table_id = t.id and status = 'open');
end $function$;

-- ───────── _post_room_order: the live body (0221) — a room-service order with liquor is posted too ─────────
CREATE OR REPLACE FUNCTION public._post_room_order(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders%rowtype;
begin
  select * into o from orders where id = p_order_id for update;
  if not found or o.status <> 'open' or o.booking_id is null then return; end if;
  if not exists (select 1 from bookings where id = o.booking_id and restaurant_id = o.restaurant_id and status = 'checked_in') then return; end if;
  update orders set status = 'billed' where id = o.id;
  -- 0225: liquor goes to the room with its VAT (it used to be left open for a counter bill)
  perform _post_order_to_folio(o.id, o.booking_id, 'Room service #' || o.order_no, 'GST on room service #' || o.order_no, 'room service #' || o.order_no);
end $function$;

-- ───────── folio_totals: the live body (0171) — VAT on liquor counts always ─────────
CREATE OR REPLACE FUNCTION public.folio_totals(p_booking_id uuid)
 RETURNS TABLE(nights integer, room_total numeric, extras numeric, discounts numeric, taxable numeric, gst numeric, total numeric, paid numeric, balance numeric, late_fee numeric, late_label text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b bookings%rowtype; r restaurants%rowtype; n int; rt numeric; ex numeric; ds numeric; pd numeric; tx numeric;
        rate numeric; room_gst numeric; extra_gst numeric; collects boolean; lt jsonb; lf numeric;
begin
  select * into b from bookings where id = p_booking_id and restaurant_id = auth_restaurant_id();
  select * into r from restaurants where id = b.restaurant_id;
  collects := gst_collectable(r.gst_scheme, r.gstin);
  n := greatest(1, b.check_out - b.check_in);
  rt := n * b.rate;
  select coalesce(sum(amount),0) into ex from booking_charges where booking_id = b.id and kind in ('restaurant','facility','extra');
  -- 0100: money received — the advance and the payments taken at check-out — is not a discount
  select coalesce(-sum(amount),0) into ds from booking_charges where booking_id = b.id and kind = 'discount'
     and description <> 'Advance received' and description not like 'Payment ·%';
  select coalesce(-sum(amount),0) into pd from booking_charges where booking_id = b.id and kind = 'discount'
     and (description = 'Advance received' or description like 'Payment ·%');
  -- restaurant GST, charged on each order when it was posted — only where this property collects GST (0100);
  -- 0225: the VAT on liquor charged to the room — always, as on a counter bill
  select case when collects then coalesce(sum(amount) filter (where vat_rate is null),0) else 0 end
         + coalesce(sum(amount) filter (where vat_rate is not null),0)
    into tx from booking_charges where booking_id = b.id and kind = 'tax';

  rate := room_gst_for(b.rate, r.room_gst_rate, r.room_gst_rate_high, r.room_gst_threshold);
  ds := least(ds, rt);   -- 0100: a discount comes off the room, and no further
  -- 0171: late check-out, live while the guest is in, frozen after
  lt := late_checkout(b.id);
  lf := coalesce((lt->>'fee')::numeric, 0);
  nights := n; room_total := rt; extras := ex; discounts := ds;
  taxable := rt - ds + lf;
  -- the room and the late check-out are two lines on the invoice, each rounded on its own
  room_gst := case when collects then round((rt - ds) * rate/100, 2) + round(lf * rate/100, 2) else 0 end;
  -- extras and facilities carry their own rate, rounded line by line as the invoice does (0100)
  select case when collects then coalesce(sum(round(amount * r.facility_gst_rate/100, 2)), 0) else 0 end
    into extra_gst from booking_charges where booking_id = b.id and kind in ('facility','extra');
  gst := room_gst + extra_gst;
  total := round(taxable + gst + ex + tx);   -- 0100: whole rupees, as the stay invoice rounds
  paid := pd;
  balance := total - pd;
  late_fee := lf; late_label := case when lf > 0 or coalesce((lt->>'waived')::boolean, false) then lt->>'label' end;
  return next;
end $function$;

-- ───────── generate_stay_invoice: the live body (0171) — a liquor line carries VAT, never GST ─────────
CREATE OR REPLACE FUNCTION public.generate_stay_invoice(p_booking_id uuid, p_guest_gstin text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); b bookings%rowtype; r restaurants%rowtype; g guests%rowtype; rm rooms%rowtype; rt room_types%rowtype;
        n int; lines jsonb := '[]'; c record; sub numeric := 0; disc numeric := 0; gst_total numeric := 0; cg numeric; sg numeric;
        raw numeric; tot numeric; paid numeric := 0; pays jsonb := '[]'; iid uuid;
        line_gst numeric; line_rate numeric; collects boolean; room_amt numeric; room_taxable numeric; room_rate numeric; lt jsonb; lf numeric;
        line_vat numeric; vat_total numeric := 0; vat_base numeric := 0; vl jsonb;   -- 0225
begin
  select * into b from bookings where id = p_booking_id and restaurant_id = rid; if not found then raise exception 'booking not found'; end if;
  if exists (select 1 from invoices where booking_id = b.id and kind = 'stay') then select id into iid from invoices where booking_id = b.id and kind = 'stay'; return iid; end if;
  select * into r from restaurants where id = rid; select * into g from guests where id = b.guest_id;
  select * into rm from rooms where id = b.room_id; select * into rt from room_types where id = rm.room_type_id;
  collects := gst_collectable(r.gst_scheme, r.gstin);
  n := greatest(1, b.check_out - b.check_in);

  -- 0100: the discount comes off the room before its tax — as folio_totals has always done. This used to tax
  -- the full room and subtract the discount after, so a stay paid in full showed money still due.
  room_amt := n * b.rate;
  select coalesce(-sum(amount),0) into disc from booking_charges where booking_id = b.id and kind = 'discount'
     and description <> 'Advance received' and description not like 'Payment ·%';
  disc := least(disc, room_amt);
  room_taxable := room_amt - disc;
  room_rate := case when collects then room_gst_for(b.rate, r.room_gst_rate, r.room_gst_rate_high, r.room_gst_threshold) else 0 end;
  line_gst := round(room_taxable * room_rate/100, 2);
  lines := lines || jsonb_build_object('description', 'Room '||rm.number||' · '||coalesce(rt.name,'')||' · '||n||' night'||case when n>1 then 's' else '' end,
                                       'qty', n, 'rate', b.rate, 'amount', room_amt, 'taxable', room_taxable, 'gst_rate', room_rate, 'gst', line_gst, 'sac', '996311');
  sub := sub + room_amt; gst_total := gst_total + line_gst;

  -- 0171: the late check-out, at the room's slab (frozen on the booking at check-out; live if the invoice is made earlier)
  lt := late_checkout(b.id);
  lf := coalesce((lt->>'fee')::numeric, 0);
  if lf > 0 then
    line_gst := round(lf * room_rate/100, 2);
    lines := lines || jsonb_build_object('description', coalesce(lt->>'label', 'Late check-out'),
                                         'qty', round(lf / nullif(b.rate, 0), 2), 'rate', b.rate, 'amount', lf, 'taxable', lf, 'gst_rate', room_rate, 'gst', line_gst, 'sac', '996311');
    sub := sub + lf; gst_total := gst_total + line_gst;
  end if;

  for c in select * from booking_charges where booking_id = b.id order by created_at loop
    if c.kind = 'restaurant' and c.vat_rate is not null then
      -- 0225: liquor charged to the room — outside GST; its VAT is the tax charge posted beside it (same order, same rate)
      line_vat := coalesce((select sum(t.amount) from booking_charges t where t.booking_id = b.id and t.kind = 'tax' and t.vat_rate = c.vat_rate
                                                  and c.ref_id is not null and t.ref_id = c.ref_id),
                           round(c.amount * c.vat_rate/100, 2));
      lines := lines || jsonb_build_object('description', c.description, 'qty', 1, 'rate', c.amount, 'amount', c.amount, 'taxable', c.amount,
                                           'gst_rate', 0, 'gst', 0, 'sac', null, 'liquor', true, 'vat_rate', c.vat_rate, 'vat', line_vat);
      sub := sub + c.amount; vat_base := vat_base + c.amount; vat_total := vat_total + line_vat;
    elsif c.kind = 'restaurant' then
      line_rate := case when collects then r.gst_rate else 0 end;
      -- the tax charged on that order when it was posted (0100), so the invoice and the folio agree to the paisa;
      -- 0225: its GST rows only — the liquor's VAT rows carry vat_rate
      line_gst := case when not collects then 0
                       else coalesce((select sum(t.amount) from booking_charges t where t.booking_id = b.id and t.kind = 'tax' and t.vat_rate is null
                                                                                 and c.ref_id is not null and t.ref_id = c.ref_id),
                                     round(c.amount * line_rate/100, 2)) end;
      lines := lines || jsonb_build_object('description', c.description, 'qty', 1, 'rate', c.amount, 'amount', c.amount, 'taxable', c.amount, 'gst_rate', line_rate, 'gst', line_gst, 'sac', '996331');
      sub := sub + c.amount; gst_total := gst_total + line_gst;
    elsif c.kind in ('facility','extra') then
      line_rate := case when collects then r.facility_gst_rate else 0 end;
      line_gst := round(c.amount * line_rate/100, 2);
      lines := lines || jsonb_build_object('description', c.description, 'qty', 1, 'rate', c.amount, 'amount', c.amount, 'taxable', c.amount, 'gst_rate', line_rate, 'gst', line_gst, 'sac', '999721');
      sub := sub + c.amount; gst_total := gst_total + line_gst;
    elsif c.kind = 'discount' and (c.description = 'Advance received' or c.description like 'Payment ·%') then
      paid := paid - c.amount;
      pays := pays || jsonb_build_object('description', c.description, 'amount', -c.amount, 'at', c.created_at);
    end if;
  end loop;
  -- 0225: the VAT per rate, from the liquor lines
  select coalesce(jsonb_agg(jsonb_build_object('rate', rate_, 'base', base_, 'vat', vat_) order by rate_), '[]'::jsonb) into vl
    from (select (x->>'vat_rate')::numeric rate_, sum((x->>'amount')::numeric) base_, sum((x->>'vat')::numeric) vat_
            from jsonb_array_elements(lines) x where coalesce((x->>'liquor')::boolean, false) group by 1) q;
  cg := round(gst_total / 2, 2); sg := gst_total - cg;   -- 0100: the halves add up to the tax exactly
  raw := sub - disc + gst_total + vat_total; tot := round(raw);
  insert into invoices(restaurant_id, invoice_no, kind, booking_id, guest_name, guest_phone, guest_gstin, lines, subtotal, discount, cgst, sgst, round_off, total, paid, payments, status, created_by,
                       vat_base, vat, vat_lines)
    values (rid, next_number('invoice'), 'stay', b.id, g.full_name, g.phone, p_guest_gstin, lines, sub, disc, cg, sg, tot - raw, tot, paid, pays,
            case when paid + 0.01 >= tot then 'paid' else 'unpaid' end, auth.uid(),
            vat_base, vat_total, vl)
    returning id into iid;
  return iid;
end $function$;

-- ───────── gst_summary: the live body (0221) — a stay invoice's liquor and VAT are kept out of GST ─────────
CREATE OR REPLACE FUNCTION public.gst_summary(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); r restaurants%rowtype; dining jsonb; stay jsonb; b2b jsonb; dt jsonb; st jsonb; eco jsonb; cn jsonb;
  vt jsonb; vr jsonb;   -- 0221
begin
  if rid is null then raise exception 'not signed in'; end if;
  select * into r from restaurants where id = rid;

  -- 0146: a bill raised since carries its tax per rate (tax_lines); an older one is read as before (its one rate)
  with pb as (
    select * from bills where restaurant_id = rid and status = 'paid' and not gst_by_operator
      and (paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to
  ), parts as (
    select b.id, (l->>'rate')::numeric rate, (l->>'base')::numeric taxable, (l->>'cgst')::numeric cgst, (l->>'sgst')::numeric sgst
      from pb b, jsonb_array_elements(b.tax_lines) l where b.tax_lines is not null
    union all
    select b.id, round(case when (b.subtotal - b.discount_amount + b.service_charge) > 0 then (b.cgst + b.sgst) / (b.subtotal - b.discount_amount + b.service_charge) * 100 else 0 end, 1),
           b.subtotal - b.discount_amount + b.service_charge, b.cgst, b.sgst
      from pb b where b.tax_lines is null
  )
  select coalesce(jsonb_agg(x order by (x->>'rate')::numeric), '[]'::jsonb) into dining from (
    select jsonb_build_object('sac', '996331', 'kind', 'dining', 'rate', rate, 'count', count(distinct id),
             'taxable', round(sum(taxable), 2), 'cgst', round(sum(cgst), 2), 'sgst', round(sum(sgst), 2), 'total', round(sum(taxable + cgst + sgst), 2)) as x
    from parts group by rate) q;

  -- 0225: a stay invoice's liquor (vat_base) and its VAT are outside GST — out of the stay rows, as a bill's are
  select coalesce(jsonb_agg(x order by (x->>'rate')::numeric), '[]'::jsonb) into stay from (
    select jsonb_build_object('sac', '996311', 'kind', 'stay', 'rate', rate, 'count', count(*),
             'taxable', round(sum(taxable), 2), 'cgst', round(sum(cgst), 2), 'sgst', round(sum(sgst), 2), 'total', round(sum(total), 2)) as x
    from (select (subtotal - discount - vat_base) as taxable, cgst, sgst, total - vat_base - vat as total,
                 round(case when (subtotal - discount - vat_base) > 0 then (cgst + sgst) / (subtotal - discount - vat_base) * 100 else 0 end, 1) as rate
          from invoices where restaurant_id = rid and kind = 'stay' and (issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to) s
    group by rate) q;

  select coalesce(jsonb_agg(x order by x->>'gstin'), '[]'::jsonb) into b2b from (
    select jsonb_build_object('gstin', gstin, 'name', max(name), 'count', count(*),
             'taxable', round(sum(taxable), 2), 'cgst', round(sum(cgst), 2), 'sgst', round(sum(sgst), 2), 'total', round(sum(total), 2)) as x
    from (select upper(trim(i.guest_gstin)) as gstin, i.guest_name as name,
                 i.subtotal - i.discount - i.vat_base as taxable, i.cgst, i.sgst, i.total - i.vat_base - i.vat as total
          from invoices i
          where i.restaurant_id = rid and nullif(trim(i.guest_gstin), '') is not null
            and (i.issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to) s
    group by gstin) q;

  -- 0221: a bill's liquor part (its VAT base) and the VAT on it are outside GST — kept out of these totals, shown below
  select jsonb_build_object('count', count(*), 'taxable', round(coalesce(sum(subtotal - discount_amount + service_charge + coalesce(promise_fee, 0) - coalesce(promise_waived, 0) + coalesce(charges, 0) - vat_base), 0), 2),
           'cgst', round(coalesce(sum(cgst), 0), 2), 'sgst', round(coalesce(sum(sgst), 0), 2), 'total', round(coalesce(sum(total - vat_base - vat), 0), 2))
    into dt from bills where restaurant_id = rid and status = 'paid' and not gst_by_operator and (paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to;
  select jsonb_build_object('count', count(*), 'taxable', round(coalesce(sum(subtotal - discount - vat_base), 0), 2),
           'cgst', round(coalesce(sum(cgst), 0), 2), 'sgst', round(coalesce(sum(sgst), 0), 2), 'total', round(coalesce(sum(total - vat_base - vat), 0), 2))
    into st from invoices where restaurant_id = rid and kind = 'stay' and (issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to;
  -- 0146: food sold through Swiggy / Zomato / ONDC — the operator paid its GST (section 9(5)); shown, not taxed here
  select jsonb_build_object('count', count(*), 'total', round(coalesce(sum(total), 0), 2))
    into eco from bills where restaurant_id = rid and status = 'paid' and gst_by_operator and (paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to;
  -- 0146: credit notes issued in the period reduce the tax due
  select jsonb_build_object('count', count(*), 'taxable', round(coalesce(sum(taxable), 0), 2), 'cgst', round(coalesce(sum(cgst), 0), 2),
           'sgst', round(coalesce(sum(sgst), 0), 2), 'total', round(coalesce(sum(amount), 0), 2))
    into cn from credit_notes where restaurant_id = rid and (created_at at time zone 'Asia/Kolkata')::date between p_from and p_to;
  -- 0221: liquor — outside GST; the state VAT on it, per rate, for the VAT return. 0225: with the liquor charged to rooms
  -- (stay invoices issued in the period) beside the counter bills
  select coalesce(jsonb_agg(x order by (x->>'rate')::numeric), '[]'::jsonb) into vr from (
    select jsonb_build_object('rate', rate, 'count', count(distinct doc),
             'base', round(sum(base), 2), 'vat', round(sum(vat), 2)) as x
      from (select b.id doc, (l->>'rate')::numeric rate, (l->>'base')::numeric base, (l->>'vat')::numeric vat
              from bills b, jsonb_array_elements(b.vat_lines) l
             where b.restaurant_id = rid and b.status = 'paid' and (b.paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to
            union all
            select i.id, (l->>'rate')::numeric, (l->>'base')::numeric, (l->>'vat')::numeric
              from invoices i, jsonb_array_elements(i.vat_lines) l
             where i.restaurant_id = rid and i.kind = 'stay' and (i.issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to) u
     group by rate) q;
  select jsonb_build_object('count', count(*), 'base', round(coalesce(sum(base), 0), 2), 'vat', round(coalesce(sum(vat), 0), 2), 'rates', vr, 'tin', r.bar_vat_tin)
    into vt from (select vat_base base, vat from bills where restaurant_id = rid and status = 'paid' and vat_base <> 0 and (paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to
                  union all
                  select vat_base, vat from invoices where restaurant_id = rid and kind = 'stay' and vat_base <> 0 and (issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to) d;

  return jsonb_build_object('from', p_from, 'to', p_to, 'scheme', r.gst_scheme, 'gstin', r.gstin,
                            'dining', dining, 'stay', stay, 'b2b', b2b, 'dining_totals', dt, 'stay_totals', st, 'eco', eco, 'credit_notes', cn, 'vat', vt);
end $function$;

notify pgrst, 'reload schema';
