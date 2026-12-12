-- 0221 · Bar VAT: liquor is outside GST, and state VAT is added on top (2026-12-11, the Bar module, T2).
--
-- The owner's decision (docs/decisions.md, 2026-12-11): alcoholic liquor for human consumption is outside GST. A bar adds
-- the state's VAT on top of the menu price, at a rate the owner types for the property (0 until set). Food and drinks at
-- one table are one bill: GST on the food, VAT on the liquor, shown as two sections on the screen and on every print.
--
--   menu_items.tax_class    'gst' (default — every dish today) or 'liquor'. Owner or manager only (guard_menu_item_write).
--   menu_items.vat_rate     a liquor dish's own VAT %; null = the property's bar_vat_rate.
--   restaurants.bar_vat_rate  the property's VAT % on liquor, 0..100, default 0. restaurants.bar_vat_tin  its VAT TIN.
--                           Both owner-only: guard_restaurant_update already leaves any column it does not list to the owner.
--   order_items.vat_rate    null = a GST line; set = a liquor line at that VAT %. Pinned at insert by order_item_tax, as the
--                           GST rate is (0146): the dish's vat_rate, else the property's bar_vat_rate. A liquor line's
--                           gst_rate is pinned to 0, so anything that still groups lines by GST rate cannot tax it.
--   bills.vat_base / vat / vat_lines  the liquor part of the bill, the VAT on it, and per VAT rate [{rate, base, vat}].
--
-- bill_vat(groups, base) — bill_tax's twin for one tax: the base shared across the VAT rates by value, the largest group
--   taking the paise. Immutable, invoker, run by the signed-in and the service role only (as bill_tax).
-- generate_bill — the base it has always built (dishes − discount, + service charge, on-time fee, packing) is shared between
--   food and liquor by their value, the larger part taking the paise: GST (bill_tax) on the food part only, at the dishes'
--   rates as before; VAT (bill_vat) on the liquor part, charged whatever the GST scheme (a composition or unregistered
--   property still adds VAT; an operator under 9(5) does not change it). total = round(base + CGST + SGST + VAT). tax_lines
--   stays GST-only. A bill with no liquor line is built exactly as before: liquor part 0, VAT 0, vat_lines [].
-- Refused in this first version, with a plain message (the liquor is billed at the counter instead):
--   post_order_to_room — an order with liquor cannot be charged to a room. _post_room_order (a room-service order whose
--     dishes have all gone up) leaves such an order open for a counter bill instead of posting it; it is run by a
--     trigger, so it must not raise.
--   issue_credit_note — no credit note on a bill with liquor (the note carries GST only).
--   generate_dining_invoice — no GST tax invoice for a bill with liquor (its lines would carry GST on the drinks); the
--     printed bill is its record.
--   dine_storefront / dine_order — a liquor dish is not on the website, table-QR or room-QR menu, and cannot be ordered
--     through them.
-- Followers: gst_summary keeps the liquor part out of the GST totals and reports VAT apart (per rate); orders_floor carries
--   a line's vat_rate (the offline bill); pay_link carries the VAT (the pay page adds up); report_extra's net sales leave
--   VAT out as they leave GST out; selftest_integrity's "bills not adding up" counts VAT; audit_restaurant logs the two
--   new settings.
--
-- Each function is re-created from its live body (pg_get_functiondef, 2026-12-11) with only these edits; CREATE OR REPLACE
-- keeps owner, grants, SECURITY DEFINER and the pinned search_path. New columns on existing tables keep those tables'
-- policies (tenant_all and the module walls); restaurants gets the column SELECT grant 0098/0181 give every readable column.


alter table public.menu_items add column if not exists tax_class text not null default 'gst';
alter table public.menu_items drop constraint if exists menu_items_tax_class_check;
alter table public.menu_items add constraint menu_items_tax_class_check check (tax_class in ('gst', 'liquor'));
alter table public.menu_items add column if not exists vat_rate numeric(5,2);
alter table public.menu_items drop constraint if exists menu_items_vat_rate_check;
alter table public.menu_items add constraint menu_items_vat_rate_check check (vat_rate is null or (vat_rate >= 0 and vat_rate <= 100));

alter table public.restaurants add column if not exists bar_vat_rate numeric(5,2) not null default 0;
alter table public.restaurants drop constraint if exists restaurants_bar_vat_rate_check;
alter table public.restaurants add constraint restaurants_bar_vat_rate_check check (bar_vat_rate >= 0 and bar_vat_rate <= 100);
alter table public.restaurants add column if not exists bar_vat_tin text;
alter table public.restaurants drop constraint if exists restaurants_bar_vat_tin_check;
alter table public.restaurants add constraint restaurants_bar_vat_tin_check check (bar_vat_tin is null or length(bar_vat_tin) <= 30);
grant select (bar_vat_rate, bar_vat_tin) on public.restaurants to anon, authenticated;   -- 0098 built the column grant from the columns then present

alter table public.order_items add column if not exists vat_rate numeric(5,2);

alter table public.bills add column if not exists vat_base numeric(12,2) not null default 0;
alter table public.bills add column if not exists vat numeric(12,2) not null default 0;
alter table public.bills add column if not exists vat_lines jsonb not null default '[]'::jsonb;

comment on column public.menu_items.tax_class is 'gst (default) or liquor — liquor is outside GST and carries state VAT on top (0221).';
comment on column public.menu_items.vat_rate is 'A liquor dish''s own VAT %; null = the property''s bar_vat_rate (0221).';
comment on column public.restaurants.bar_vat_rate is 'VAT % added on liquor, typed by the owner; 0 until set (0221).';
comment on column public.restaurants.bar_vat_tin is 'The property''s VAT registration (TIN), printed in the VAT section of a bill (0221).';
comment on column public.order_items.vat_rate is 'Null = a GST line; set = a liquor line at this VAT %, pinned when the line was added (0221).';
comment on column public.bills.vat_base is 'The liquor part of the bill (its share of the discounted dishes, service charge and charges) — VAT is on this (0221).';
comment on column public.bills.vat is 'VAT on the liquor part (0221); total = round(base + cgst + sgst + vat).';
comment on column public.bills.vat_lines is 'The VAT per rate: [{rate, base, vat}] (0221). tax_lines stays GST-only.';

-- ───────── bill_vat: bill_tax's twin for one tax (new) ─────────
CREATE OR REPLACE FUNCTION public.bill_vat(p_groups jsonb, p_base numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
-- p_groups: [{rate, amount}] — the liquor lines' value per VAT rate. The base is shared across the rates by that value,
-- the largest group taking the paise of rounding (bill_tax's rule); each group's VAT is its base × rate, to the paisa.
declare rates numeric[]; amts numeric[]; tot numeric := 0; big int := 1; given numeric := 0; i int; n int;
  base_g numeric; v numeric; lines jsonb := '[]'; sum_v numeric := 0;
begin
  select coalesce(array_agg(r order by r), '{}'), coalesce(array_agg(a order by r), '{}') into rates, amts
    from (select (x->>'rate')::numeric r, sum(coalesce((x->>'amount')::numeric, 0)) a from jsonb_array_elements(coalesce(p_groups, '[]'::jsonb)) x group by 1) g;
  n := coalesce(array_length(rates, 1), 0);
  if n = 0 then return jsonb_build_object('lines', '[]'::jsonb, 'vat', 0); end if;
  for i in 1..n loop tot := tot + amts[i]; if amts[i] > amts[big] then big := i; end if; end loop;
  for i in 1..n loop
    if i <> big then given := given + case when tot > 0 then round(p_base * amts[i] / tot, 2) else 0 end; end if;
  end loop;
  for i in 1..n loop
    base_g := case when i = big then round(p_base - given, 2) when tot > 0 then round(p_base * amts[i] / tot, 2) else 0 end;
    v := round(base_g * rates[i] / 100, 2);
    if base_g <> 0 or amts[i] <> 0 then
      lines := lines || jsonb_build_object('rate', rates[i], 'base', base_g, 'vat', v);
    end if;
    sum_v := sum_v + v;
  end loop;
  return jsonb_build_object('lines', lines, 'vat', sum_v);
end $function$;
revoke all on function public.bill_vat(jsonb, numeric) from public, anon;
grant execute on function public.bill_vat(jsonb, numeric) to authenticated, service_role;

-- ───────── order_item_tax: the live body (0146) with the VAT rate pinned beside the GST rate ─────────
CREATE OR REPLACE FUNCTION public.order_item_tax()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'INSERT' then
    new.gst_rate := null; new.hsn := null; new.vat_rate := null;
    if new.menu_item_id is not null then
      -- 0221: a liquor dish is outside GST — its line carries the VAT rate (the dish's own, else the property's bar rate)
      -- and a GST rate of 0, so nothing that still groups lines by GST rate can tax it
      select case when m.tax_class = 'liquor' then 0 else m.gst_rate end, m.hsn,
             case when m.tax_class = 'liquor' then coalesce(m.vat_rate, r.bar_vat_rate, 0) end
        into new.gst_rate, new.hsn, new.vat_rate
        from menu_items m left join restaurants r on r.id = m.restaurant_id where m.id = new.menu_item_id;
    end if;
  else
    new.gst_rate := old.gst_rate; new.hsn := old.hsn; new.vat_rate := old.vat_rate;
  end if;
  return new;
end $function$;
drop trigger if exists order_item_tax on public.order_items;
create trigger order_item_tax before insert or update of gst_rate, hsn, vat_rate on public.order_items for each row execute function public.order_item_tax();

-- ───────── guard_menu_item_write: the live body (0098) with the tax class and VAT rate the owner's or a manager's ─────────
CREATE OR REPLACE FUNCTION public.guard_menu_item_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then return coalesce(new, old); end if;   -- RPCs, service role
  -- 0221: whether a dish is liquor (outside GST, VAT on top) and its own VAT rate are the owner's or a manager's call —
  -- whoever else holds the Menu may still change everything else about the dish
  if tg_op <> 'DELETE' and coalesce(auth_role()::text, '') not in ('owner', 'manager')
     and (case when tg_op = 'INSERT' then new.tax_class is distinct from 'gst' or new.vat_rate is not null
               else new.tax_class is distinct from old.tax_class or new.vat_rate is distinct from old.vat_rate end) then
    raise exception 'only the owner or a manager can change how a dish is taxed' using errcode = '42501';
  end if;
  if has_module('menu') then return coalesce(new, old); end if;
  if tg_op = 'INSERT' and has_module('scan') then return new; end if;
  if tg_op = 'UPDATE' and has_module('online-orders')
     and (to_jsonb(new) - 'external_refs') = (to_jsonb(old) - 'external_refs') then return new; end if;
  raise exception 'your role cannot change the menu' using errcode = '42501';
end $function$;

-- ───────── audit_restaurant: the live body with the two bar VAT settings watched ─────────
CREATE OR REPLACE FUNCTION public.audit_restaurant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  watched text[] := array['name','gstin','gst_rate','gst_scheme','gst_state_code','service_charge_pct','room_gst_rate','room_gst_rate_high','room_gst_threshold','facility_gst_rate',
    'upi_vpa','upi_payee','loyalty_enabled','loyalty_earn_pct','loyalty_point_value','loyalty_min_redeem','attendance_methods','attend_lat','attend_lng','attend_radius_m',
    'kds_stations','kds_warn_minutes','kds_target_minutes','promise_enabled','promise_minutes','promise_pct','prep_buffer_pct','check_in_time','check_out_time',
    'enabled_modules','enabled_features','membership','membership_plan','membership_ends_at','booking_slug','is_listed','hk_inspect_required','manual_billing','bar_vat_rate','bar_vat_tin'];
  o jsonb := to_jsonb(old); n jsonb := to_jsonb(new); b jsonb := '{}'; a jsonb := '{}'; k text;
begin
  foreach k in array watched loop
    if (o ? k or n ? k) and (o -> k) is distinct from (n -> k) then
      b := b || jsonb_build_object(k, o -> k); a := a || jsonb_build_object(k, n -> k);
    end if;
  end loop;
  if a <> '{}'::jsonb then perform audit_log(new.id, 'settings.change', 'restaurant', new.id, new.name, null, b, a, null); end if;
  return new;
end $function$;

-- ───────── generate_bill: the live body (0200) with the base shared between food (GST) and liquor (VAT) ─────────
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
  liq numeric := 0; lbase numeric := 0; vgrp jsonb := '[]'; vx jsonb; vt numeric := 0;   -- 0221: the liquor part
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
  -- 0221: a liquor line (vat_rate set) is outside GST — grouped by its VAT rate instead, and its value kept apart
  select coalesce(jsonb_agg(jsonb_build_object('rate', rate, 'amount', a)), '[]'::jsonb) into grp
    from (select coalesce(gst_rate, r.gst_rate) rate, sum(price_snapshot * qty) a from order_items
           where order_id = p_order_id and status <> 'cancelled' and vat_rate is null group by 1) g;
  if jsonb_array_length(grp) = 0 then grp := jsonb_build_array(jsonb_build_object('rate', r.gst_rate, 'amount', 0)); end if;
  select coalesce(jsonb_agg(jsonb_build_object('rate', rate, 'amount', a)), '[]'::jsonb), coalesce(sum(a), 0) into vgrp, liq
    from (select vat_rate rate, sum(price_snapshot * qty) a from order_items
           where order_id = p_order_id and status <> 'cancelled' and vat_rate is not null group by 1) g;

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
  -- 0221: the base is shared between food and liquor by their value — the discount, service charge, fee and packing follow
  -- the lines — the larger part taking the paise. GST on the food part (none where the property may not collect it); VAT
  -- on the liquor part whatever the GST scheme. No liquor: the liquor part is 0 and the bill is what it always was.
  if liq <= 0 or sub <= 0 then lbase := 0;
  elsif liq >= sub - liq then lbase := round(base - round(base * (sub - liq) / sub, 2), 2);
  else lbase := round(base * liq / sub, 2); end if;
  tx := bill_tax(grp, base - lbase, gst_collectable(r.gst_scheme, r.gstin) and not eco);
  vx := bill_vat(vgrp, lbase);
  cg := (tx->>'cgst')::numeric; sg := (tx->>'sgst')::numeric; vt := (vx->>'vat')::numeric;
  raw := base + cg + sg + vt;
  tot := round(raw);
  insert into bills(restaurant_id, order_id, bill_no, subtotal, discount_pct, discount_amount,
                    service_charge, cgst, sgst, round_off, total,
                    promise_fee, promise_waived, promise_kept, created_by,
                    customer_id, points_redeemed, offer_id, coupon_code,
                    charges, service_charge_on, tax_lines, gst_by_operator, vat_base, vat, vat_lines)
    values (rid, p_order_id, next_number('bill'), sub, pct, disc,
            sc, cg, sg, tot - raw, tot,
            fee, waived, kept, auth.uid(),
            cid, redeem, nullif(cp->>'id', '')::uuid, cp->>'code',
            chg, sc_on, tx->'lines', eco, lbase, vt, coalesce(vx->'lines', '[]'::jsonb))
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

-- ───────── post_order_to_room: the live body (0200) — an order with liquor is billed at the counter ─────────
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
  -- 0221: liquor carries VAT, which a room's folio does not yet — such an order is billed at the counter
  if exists (select 1 from order_items where order_id = p_order_id and status <> 'cancelled' and vat_rate is not null) then
    raise exception 'this order has liquor — make its bill at the counter; liquor cannot be charged to a room yet';
  end if;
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

-- ───────── _post_room_order: the live body (0170) — a room-service order with liquor is left for a counter bill ─────────
CREATE OR REPLACE FUNCTION public._post_room_order(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders%rowtype; r restaurants%rowtype; amt numeric; grp jsonb; tx jsonb; gst numeric;
begin
  select * into o from orders where id = p_order_id for update;
  if not found or o.status <> 'open' or o.booking_id is null then return; end if;
  if not exists (select 1 from bookings where id = o.booking_id and restaurant_id = o.restaurant_id and status = 'checked_in') then return; end if;
  -- 0221: liquor is not charged to a room yet (post_order_to_room); run by a trigger, so it leaves the order open for a bill
  if exists (select 1 from order_items where order_id = o.id and status <> 'cancelled' and vat_rate is not null) then return; end if;
  select * into r from restaurants where id = o.restaurant_id;
  select coalesce(sum(price_snapshot * qty), 0) into amt from order_items where order_id = o.id and status <> 'cancelled';
  select coalesce(jsonb_agg(jsonb_build_object('rate', rate, 'amount', a)), '[]'::jsonb) into grp
    from (select coalesce(gst_rate, r.gst_rate) rate, sum(price_snapshot * qty) a from order_items
           where order_id = o.id and status <> 'cancelled' group by 1) g;
  update orders set status = 'billed' where id = o.id;
  insert into booking_charges(restaurant_id, booking_id, kind, description, amount, ref_type, ref_id, created_by)
    values (o.restaurant_id, o.booking_id, 'restaurant', 'Room service #' || o.order_no, amt, 'order', o.id, auth.uid());
  if gst_collectable(r.gst_scheme, r.gstin) and amt > 0 then
    tx := bill_tax(grp, amt, true);
    gst := (tx->>'cgst')::numeric + (tx->>'sgst')::numeric;
    if gst > 0 then
      insert into booking_charges(restaurant_id, booking_id, kind, description, amount, ref_type, ref_id, created_by)
        values (o.restaurant_id, o.booking_id, 'tax', 'GST on room service #' || o.order_no, gst, 'order', o.id, auth.uid());
    end if;
  end if;
end $function$;

-- ───────── issue_credit_note: the live body (0146) — not on a bill with liquor ─────────
CREATE OR REPLACE FUNCTION public.issue_credit_note(p_bill_id uuid, p_amount numeric, p_reason text, p_method text DEFAULT 'cash'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); b bills%rowtype; amt numeric := round(coalesce(p_amount, 0), 2);
  prior numeric; prior_cg numeric; prior_sg numeric; ratio numeric; cg numeric; sg numeric; whole boolean;
  inv uuid; cid uuid; n int; tl jsonb; m payment_method;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if auth_role() not in ('owner', 'manager', 'supervisor', 'cashier') then raise exception 'your role cannot give a refund — ask a manager' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why the money is going back'; end if;
  begin m := p_method::payment_method; exception when others then raise exception 'choose how the money goes back'; end;
  select * into b from bills where id = p_bill_id and restaurant_id = rid for update;
  if not found then raise exception 'bill not found'; end if;
  if b.status <> 'paid' then raise exception 'only a paid bill can be refunded — an unpaid one is voided instead'; end if;
  -- 0221: a credit note carries GST only; one on a bill with liquor (VAT) would misstate both taxes
  if coalesce(b.vat_base, 0) <> 0 or coalesce(b.vat, 0) <> 0
     or exists (select 1 from order_items where order_id = b.order_id and status <> 'cancelled' and vat_rate is not null) then
    raise exception 'this bill has liquor with VAT — a refund on it cannot be issued here yet';
  end if;
  if amt <= 0 then raise exception 'enter the amount to give back'; end if;
  select coalesce(sum(amount), 0), coalesce(sum(cgst), 0), coalesce(sum(sgst), 0) into prior, prior_cg, prior_sg from credit_notes where bill_id = b.id;
  if prior + amt > b.total + 0.004 then raise exception 'only ₹% is left to refund on this bill', to_char(greatest(0, b.total - prior), 'FM999999990.00'); end if;
  whole := prior + amt >= b.total - 0.004;
  ratio := case when b.total > 0 then amt / b.total else 0 end;
  if whole then cg := b.cgst - prior_cg; sg := b.sgst - prior_sg;
  else cg := round(b.cgst * ratio, 2); sg := round(b.sgst * ratio, 2); end if;
  select coalesce(jsonb_agg(jsonb_build_object('rate', (l->>'rate')::numeric, 'base', round((l->>'base')::numeric * ratio, 2),
           'cgst', round((l->>'cgst')::numeric * ratio, 2), 'sgst', round((l->>'sgst')::numeric * ratio, 2))), null)
    into tl from jsonb_array_elements(coalesce(b.tax_lines, '[]'::jsonb)) l;
  select id into inv from invoices where bill_id = b.id limit 1;
  n := next_number('credit_note');
  insert into credit_notes(restaurant_id, cn_no, bill_id, invoice_id, amount, taxable, cgst, sgst, tax_lines, refund_method, reason, created_by)
    values (rid, n, b.id, inv, amt, amt - cg - sg, cg, sg, tl, m, trim(p_reason), auth.uid())
    returning id into cid;
  if m = 'cash' then
    insert into cash_movements(restaurant_id, kind, amount, reason, note, created_by)
      values (rid, 'out', amt, 'refund', format('Credit note CN-%s · bill %s', lpad(n::text, 4, '0'), b.bill_no), auth.uid());
  end if;
  perform audit_log(rid, 'bill.refund', 'bill', b.id, format('Bill %s · CN-%s', b.bill_no, lpad(n::text, 4, '0')), trim(p_reason),
    jsonb_build_object('total', b.total, 'refunded_before', prior), jsonb_build_object('refund', amt, 'method', m), amt);
  return jsonb_build_object('id', cid, 'cn_no', n, 'amount', amt, 'cgst', cg, 'sgst', sg);
end $function$;

-- ───────── generate_dining_invoice: the live body (0146) — no GST tax invoice for a bill with liquor ─────────
CREATE OR REPLACE FUNCTION public.generate_dining_invoice(p_bill_id uuid, p_guest_name text DEFAULT NULL::text, p_guest_phone text DEFAULT NULL::text, p_guest_gstin text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); bl bills%rowtype; r restaurants%rowtype; lines jsonb := '[]'; pays jsonb; iid uuid;
        rate numeric; it record; items_taxable numeric; share numeric; gst numeric; total_gst numeric; lr numeric;
        given_tax numeric := 0; given_share numeric := 0; big int; groups int; g jsonb; item_part numeric; extra numeric;
begin
  select * into bl from bills where id = p_bill_id and restaurant_id = rid; if not found then raise exception 'bill not found'; end if;
  if exists (select 1 from invoices where bill_id = bl.id) then select id into iid from invoices where bill_id = bl.id; return iid; end if;
  -- 0221: this invoice's lines carry GST; a bill with liquor (VAT) keeps its printed bill as its record for now
  if coalesce(bl.vat_base, 0) <> 0 or coalesce(bl.vat, 0) <> 0
     or exists (select 1 from order_items where order_id = bl.order_id and status <> 'cancelled' and vat_rate is not null) then
    raise exception 'this bill has liquor with VAT — a GST tax invoice cannot be made for it yet; the printed bill is its record';
  end if;
  select * into r from restaurants where id = rid;
  -- 0100: each dish carries its share of the bill's taxable value after the discount; the service charge and
  -- the on-time fee the bill charged (and taxed) are lines of their own; the lines' tax is the bill's tax to
  -- the paisa. A bill that collected no GST (no GSTIN, composition, an operator under 9(5)) shows no rate.
  -- 0146: each dish at its own rate (the bill's tax_lines) with its own HSN, else SAC 996331 (restaurant service).
  total_gst := coalesce(bl.cgst, 0) + coalesce(bl.sgst, 0);
  groups := coalesce(jsonb_array_length(bl.tax_lines), 0);
  rate := case when total_gst <= 0 then 0 when groups = 1 then (bl.tax_lines->0->>'rate')::numeric else r.gst_rate end;
  items_taxable := greatest(0, bl.subtotal - bl.discount_amount - coalesce(bl.promise_waived, 0));
  for it in select name_snapshot, qty, price_snapshot, gst_rate, hsn from order_items where order_id = bl.order_id and status <> 'cancelled' order by created_at, id loop
    lr := case when total_gst <= 0 then 0 when groups > 1 then coalesce(it.gst_rate, r.gst_rate) else rate end;
    share := case when bl.subtotal > 0 then round(it.price_snapshot * it.qty * items_taxable / bl.subtotal, 2) else 0 end;
    gst := round(share * lr/100, 2);
    lines := lines || jsonb_build_object('description', it.name_snapshot, 'qty', it.qty, 'rate', it.price_snapshot, 'amount', it.price_snapshot * it.qty,
                                         'taxable', share, 'gst_rate', lr, 'gst', gst, 'sac', coalesce(it.hsn, '996331'));
    given_tax := given_tax + gst; given_share := given_share + share;
  end loop;
  if groups > 1 and total_gst > 0 then
    -- several rates: the service charge, fee and packing are shared across them as the bill shared them — one line a rate
    for g in select * from jsonb_array_elements(bl.tax_lines) loop
      select coalesce(sum((l->>'taxable')::numeric), 0) into item_part from jsonb_array_elements(lines) l where (l->>'gst_rate')::numeric = (g->>'rate')::numeric;
      extra := round((g->>'base')::numeric - item_part, 2);
      if extra > 0.004 then
        gst := round(extra * (g->>'rate')::numeric / 100, 2);
        lines := lines || jsonb_build_object('description', case when coalesce(bl.charges, 0) = 0 and coalesce(bl.promise_fee, 0) = 0 then 'Service charge' else 'Service charge & charges' end, 'qty', 1, 'rate', extra, 'amount', extra,
                                             'taxable', extra, 'gst_rate', (g->>'rate')::numeric, 'gst', gst, 'sac', '996331');
        given_tax := given_tax + gst;
      end if;
    end loop;
  else
    if coalesce(bl.service_charge, 0) > 0 then
      gst := round(bl.service_charge * rate/100, 2);
      lines := lines || jsonb_build_object('description', 'Service charge', 'qty', 1, 'rate', bl.service_charge, 'amount', bl.service_charge,
                                           'taxable', bl.service_charge, 'gst_rate', rate, 'gst', gst, 'sac', '996331');
      given_tax := given_tax + gst;
    end if;
    if coalesce(bl.promise_fee, 0) > 0 then
      gst := round(bl.promise_fee * rate/100, 2);
      lines := lines || jsonb_build_object('description', 'On-time promise fee', 'qty', 1, 'rate', bl.promise_fee, 'amount', bl.promise_fee,
                                           'taxable', bl.promise_fee, 'gst_rate', rate, 'gst', gst, 'sac', '996331');
      given_tax := given_tax + gst;
    end if;
    if coalesce(bl.charges, 0) > 0 then
      gst := round(bl.charges * rate/100, 2);
      lines := lines || jsonb_build_object('description', 'Packing & delivery', 'qty', 1, 'rate', bl.charges, 'amount', bl.charges,
                                           'taxable', bl.charges, 'gst_rate', rate, 'gst', gst, 'sac', '996331');
      given_tax := given_tax + gst;
    end if;
  end if;
  -- the paise of rounding go on the largest line, so the lines' taxable value and tax are the bill's exactly
  if jsonb_array_length(lines) > 0 and (given_tax <> total_gst or given_share <> items_taxable) then
    select (x.o - 1)::int into big from jsonb_array_elements(lines) with ordinality as x(l, o) order by (x.l->>'taxable')::numeric desc, x.o limit 1;
    lines := jsonb_set(lines, array[big::text, 'gst'], to_jsonb(round((lines->big->>'gst')::numeric + total_gst - given_tax, 2)));
    if (lines->big->>'description') not in ('Service charge', 'On-time promise fee', 'Packing & delivery', 'Service charge & charges') then
      lines := jsonb_set(lines, array[big::text, 'taxable'], to_jsonb(round((lines->big->>'taxable')::numeric + items_taxable - given_share, 2)));
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('description', 'Payment · '||upper(method::text)||coalesce(' '||ref,''), 'amount', amount, 'at', created_at)), '[]') into pays from payments where bill_id = bl.id;
  -- the header adds up: (dishes + service charge + fee + packing) − (discount + a waived meal) + CGST + SGST + round-off = total
  insert into invoices(restaurant_id, invoice_no, kind, bill_id, guest_name, guest_phone, guest_gstin, lines, subtotal, discount, cgst, sgst, round_off, total, paid, payments, status, created_by)
    values (rid, next_number('invoice'), 'dining', bl.id, p_guest_name, p_guest_phone, p_guest_gstin, lines,
            bl.subtotal + coalesce(bl.service_charge, 0) + coalesce(bl.promise_fee, 0) + coalesce(bl.charges, 0),
            bl.discount_amount + coalesce(bl.promise_waived, 0),
            bl.cgst, bl.sgst, bl.round_off, bl.total, case when bl.status='paid' then bl.total else 0 end, pays, case when bl.status='paid' then 'paid' else 'due' end, auth.uid())
    returning id into iid;
  return iid;
end $function$;

-- ───────── dine_storefront: the live body (0170/0181) — no liquor on the website, table or room menu ─────────
CREATE OR REPLACE FUNCTION public.dine_storefront(p_slug text, p_table text DEFAULT NULL::text, p_room text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'slug', r.booking_slug, 'name', r.name, 'type', r.property_type, 'tagline', r.tagline,
    'cuisines', to_jsonb(r.cuisines), 'price_for_two', r.price_for_two, 'rating', r.rating, 'rating_count', r.rating_count,
    'address', r.address, 'phone', r.phone, 'district', r.district, 'photos', to_jsonb(r.photos), 'policies', r.policies,
    'opens_at', r.opens_at, 'closes_at', r.closes_at, 'gst_rate', r.gst_rate, 'gst_collect', gst_collectable(r.gst_scheme, r.gstin), 'room_gst_rate', r.room_gst_rate,
    'dining', r.dining_enabled, 'delivery', r.delivery_enabled, 'takeaway', r.takeaway_enabled,
    'rooms', (select count(*) from rooms rm where rm.restaurant_id = r.id) > 0,
    'min_order', r.min_order, 'delivery_fee', r.delivery_fee, 'packing_charge', r.packing_charge,
    'open_now', (current_time between r.opens_at and r.closes_at),
    'online_paused', coalesce(r.online_paused_until > now(), false),
    'table', (select jsonb_build_object('id', t.id, 'name', t.name, 'zone', t.zone) from dining_tables t where t.restaurant_id = r.id and t.qr_token = p_table and p_table is not null),
    -- 0170: the code in a room — its number, and whether a guest is staying in it (never who)
    'room', (select jsonb_build_object('number', rm.number, 'in_house', exists (select 1 from bookings b where b.room_id = rm.id and b.status = 'checked_in'))
               from rooms rm where rm.restaurant_id = r.id and rm.qr_token = p_room and p_room is not null),
    -- every add-on group this property offers, once, with only the add-ons that can be sold today
    'addon_groups', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'min', g.min_select, 'max', g.max_select,
               'addons', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'price', a.price, 'is_veg', a.is_veg) order by a.sort_order, a.name)
                                   from addons a where a.group_id = g.id and a.is_active and a.is_available), '[]'::jsonb)) order by g.sort_order, g.name)
      from addon_groups g
      where g.restaurant_id = r.id and g.is_active
        and exists (select 1 from menu_item_addon_groups l join menu_items m on m.id = l.menu_item_id
                    where l.group_id = g.id and m.restaurant_id = r.id and m.is_active and m.tax_class <> 'liquor')), '[]'::jsonb),
    'menu', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
        'items', coalesce((select jsonb_agg(jsonb_build_object(
                    'id', m.id, 'name', m.name, 'price', m.price, 'gst_rate', m.gst_rate, 'is_veg', m.is_veg, 'description', m.description, 'available', m.is_available, 'online', m.online_available,
                    'is_combo', m.is_combo, 'image_url', m.image_url, 'image_credit', m.image_credit,
                    'variants', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'price', v.price, 'is_default', v.is_default) order by v.sort_order, v.name)
                                          from menu_variants v where v.menu_item_id = m.id and v.is_active), '[]'::jsonb),
                    -- just the ids; the groups themselves are above
                    'addon_group_ids', coalesce((select jsonb_agg(l.group_id) from menu_item_addon_groups l join addon_groups g on g.id = l.group_id
                                                 where l.menu_item_id = m.id and g.is_active), '[]'::jsonb),
                    'components', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'qty', ci.qty) order by x.name)
                                            from combo_items ci join menu_items x on x.id = ci.menu_item_id where ci.combo_id = m.id), '[]'::jsonb)
                  ) order by m.name)
                           from menu_items m where m.category_id = c.id and m.is_active and m.tax_class <> 'liquor'), '[]')) order by c.sort_order)   -- 0221: liquor is ordered from staff
      from categories c where c.restaurant_id = r.id), '[]'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'kind', o.kind, 'value', o.value, 'scope', o.scope, 'min_order', o.min_order, 'code', o.code, 'from_time', o.from_time, 'to_time', o.to_time, 'days', to_jsonb(o.days)))
      from offers o where o.restaurant_id = r.id and o.is_active and (o.starts_on is null or o.starts_on <= current_date) and (o.ends_on is null or o.ends_on >= current_date)), '[]'),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('guest', v.guest_name, 'rating', v.rating, 'body', v.body, 'reply', v.reply, 'at', v.created_at) order by v.created_at desc)
      from (select * from reviews where restaurant_id = r.id order by created_at desc limit 20) v), '[]'))
  from restaurants r
  where r.booking_slug = p_slug and membership_state_for(r.id) in ('trial','active')
    and (r.is_listed or exists (select 1 from dining_tables t where t.restaurant_id = r.id and t.qr_token = p_table)
         or exists (select 1 from rooms rm where rm.restaurant_id = r.id and rm.qr_token = p_room))
$function$;

-- ───────── dine_order: the live body (0181) — a liquor dish cannot be ordered from a QR or the website ─────────
CREATE OR REPLACE FUNCTION public.dine_order(p_slug text, p_guest jsonb, p_items jsonb, p_mode text DEFAULT 'delivery'::text, p_note text DEFAULT NULL::text, p_offer uuid DEFAULT NULL::uuid, p_table text DEFAULT NULL::text, p_room text DEFAULT NULL::text, p_pass text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r restaurants%rowtype; rid uuid; ch order_channels%rowtype; it jsonb; pl jsonb; sellable boolean; q numeric; t dining_tables%rowtype;
  items jsonb := '[]'; sub numeric := 0; disc numeric := 0; fee numeric := 0; tot numeric; off offers%rowtype; ext text; oid uuid; accepted uuid := null; ono integer := null;
  grp jsonb := '[]'; tx jsonb; mr numeric; ph text; nowl timestamp := (now() at time zone 'Asia/Kolkata'); dow int := extract(dow from (now() at time zone 'Asia/Kolkata'))::int;
  rm rooms%rowtype; bk bookings%rowtype; gu guests%rowtype; gph text; pass text := null;   -- 0170
  ptok text := null; prepay boolean := false;   -- 0181 prepay
begin
  select * into r from restaurants where booking_slug = p_slug and membership_state_for(id) in ('trial','active');   -- 0100
  if not found then raise exception 'this place is not taking orders'; end if;
  rid := r.id;
  perform _dine_prepay_sweep(rid);   -- 0181: drop holds nobody paid for (older than 20 min) so the counter list stays clean
  if p_mode = 'dine_in' then
    select * into t from dining_tables where restaurant_id = rid and qr_token = p_table and p_table is not null;
    if not found then raise exception 'scan the code on your table to order'; end if;
    if not r.dining_enabled then raise exception 'ordering at the table is not switched on here'; end if;
    -- 0166: not while the table is being cleaned, and not once its open order's bill is out (a round joins an open order with
    -- no bill — accept_online_order_for, 0145)
    if exists (select 1 from table_cleanings c where c.table_id = t.id and c.status in ('pending', 'in_progress')) then
      raise exception 'this table is still being cleaned — please order once it is ready';
    end if;
    if exists (select 1 from orders o where o.table_id = t.id and o.status = 'open')
       and not exists (select 1 from orders o where o.table_id = t.id and o.status = 'open'
                         and not exists (select 1 from bills b where b.order_id = o.id and b.status in ('unpaid', 'paid'))) then
      raise exception 'the bill for this table is already out — please ask the staff to add anything more';
    end if;
  elsif p_mode = 'room' then
    -- 0170: the code in a room. The guest staying there proves it is them once — the last four digits of the phone on the
    -- booking — and gets a pass for the rest of the stay; the next guest in the room needs their own. Five wrong tries in
    -- half an hour and the room orders through reception. A wrong try is answered, not raised, so the try is counted.
    select * into rm from rooms where restaurant_id = rid and qr_token = p_room and p_room is not null;
    if not found then raise exception 'scan the code in your room to order'; end if;
    select * into bk from bookings where restaurant_id = rid and room_id = rm.id and status = 'checked_in' order by checked_in_at desc nulls last limit 1;
    if not found then raise exception 'room % has no guest checked in — please call reception', rm.number; end if;
    select * into gu from guests where id = bk.guest_id;
    if bk.room_pass is not null and p_pass is not null and p_pass = bk.room_pass then
      pass := bk.room_pass;
    else
      if (select count(*) from rate_hits where bucket = 'roompass:' || bk.id and at > clock_timestamp() - interval '30 minutes') >= 5 then
        return jsonb_build_object('ok', false, 'verify', true, 'error', 'too many tries — please call reception to order');
      end if;
      gph := regexp_replace(coalesce(gu.phone, ''), '\D', '', 'g');
      if length(gph) < 4 then raise exception 'please call reception to order — there is no phone number on this booking'; end if;
      if coalesce(regexp_replace(coalesce(p_pass, ''), '\D', '', 'g'), '') <> right(gph, 4) then
        perform _hit('roompass:' || bk.id, 1000, interval '30 minutes');
        return jsonb_build_object('ok', false, 'verify', true, 'error', 'those digits do not match the phone number on this room''s booking');
      end if;
      pass := coalesce(bk.room_pass, encode(extensions.gen_random_bytes(12), 'hex'));
      if bk.room_pass is null then update bookings set room_pass = pass where id = bk.id; end if;
    end if;
    p_guest := jsonb_build_object('full_name', coalesce(nullif(gu.full_name, ''), 'Room ' || rm.number), 'phone', gu.phone);
  else
    if not r.is_listed then raise exception 'this place is not taking orders'; end if;
    if p_mode = 'delivery' and not r.delivery_enabled then raise exception 'delivery is not available here'; end if;
    if p_mode = 'takeaway' and not r.takeaway_enabled then raise exception 'takeaway is not available here'; end if;
    -- the kitchen asked for a breather: online orders wait; a guest at a table is never turned away
    if r.online_paused_until > now() then
      if r.online_paused_until = 'infinity' then raise exception 'not taking online orders right now'; end if;
      raise exception 'not taking online orders right now — back at %', to_char(r.online_paused_until at time zone 'Asia/Kolkata', 'HH12:MI am');
    end if;
  end if;
  if coalesce(p_guest->>'full_name','') = '' or coalesce(p_guest->>'phone','') = '' then raise exception 'name and phone are needed'; end if;
  -- 0098: at most 100 lines, a phone number the restaurant can call, ten orders an hour per number
  -- and three hundred an hour per place
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 100 then raise exception 'that basket is too large — please call the restaurant'; end if;
  ph := right(regexp_replace(p_guest->>'phone', '\D', '', 'g'), 10);
  if length(ph) < 8 then raise exception 'please give a phone number the restaurant can call'; end if;
  if not _hit('order:' || rid || ':' || ph, 10, interval '1 hour') then raise exception 'this number has ordered a lot in the last hour — please call the restaurant'; end if;
  if not _hit('order:' || rid, 300, interval '1 hour') then raise exception 'the kitchen is very busy — please try again in a few minutes'; end if;

  for it in select * from jsonb_array_elements(p_items) loop
    -- 0221: liquor is not sold through a QR or the website (dine_storefront does not show it)
    select m.is_active and m.is_available and (p_mode in ('dine_in', 'room') or m.online_available) and m.tax_class <> 'liquor' into sellable from menu_items m where m.id = nullif(it->>'id', '')::uuid and m.restaurant_id = rid;
    if not coalesce(sellable, false) then continue; end if;
    pl := price_line(rid, jsonb_build_object('menu_item_id', it->>'id', 'variant_id', it->>'variant_id', 'addon_ids', coalesce(it->'addon_ids', '[]'::jsonb)));
    q := least(99, greatest(1, (it->>'qty')::numeric));                                     -- 0098: at most 99 of a dish
    items := items || jsonb_build_object('menu_item_id', pl->'menu_item_id', 'name', pl->>'name', 'qty', q, 'price', (pl->>'price')::numeric, 'note', left(it->>'note', 200),
                                         'variant_name', pl->>'variant_name', 'addons', pl->'addons', 'components', pl->'components');
    sub := sub + (pl->>'price')::numeric * q;
    -- 0146: each dish's value at its own GST rate (the property's when the dish has none)
    select m.gst_rate into mr from menu_items m where m.id = nullif(pl->>'menu_item_id', '')::uuid;
    grp := grp || jsonb_build_object('rate', coalesce(mr, r.gst_rate), 'amount', (pl->>'price')::numeric * q);
  end loop;
  if jsonb_array_length(items) = 0 then raise exception 'your basket is empty'; end if;
  if p_mode not in ('dine_in', 'room') and sub < r.min_order then raise exception 'minimum order here is %', r.min_order; end if;

  if p_offer is not null then
    -- 0144: the scope as text (it was enum = text, which failed every order with an offer), money off only for a flat %
    -- or amount, and only on its days and hours
    select * into off from offers where id = p_offer and restaurant_id = rid and is_active
      and scope::text in (case when p_mode in ('dine_in', 'room') then 'dining' else 'delivery' end, 'both') and sub >= min_order
      and kind::text in ('flat_pct', 'flat_amount')
      and (starts_on is null or starts_on <= nowl::date) and (ends_on is null or ends_on >= nowl::date)
      and (coalesce(cardinality(days), 0) = 0 or dow = any(days) or (dow = 0 and 7 = any(days)))
      and (from_time is null or to_time is null or nowl::time between from_time and to_time);
    if found then disc := case when off.kind = 'flat_pct' then round(sub * off.value / 100, 2) when off.kind = 'flat_amount' then least(off.value, sub) else 0 end; end if;
  end if;
  -- at the table there is nothing to pack and nothing to deliver
  fee := case when p_mode = 'delivery' then r.delivery_fee else 0 end + case when p_mode in ('dine_in', 'room') then 0 else r.packing_charge end;
  -- 0146: the quote is the bill's own sum (bill_tax): each rate on its share, the packing / delivery fee taxed with the food,
  -- and no GST at all for a property that may not collect it
  tx := bill_tax(grp, sub - disc + fee, gst_collectable(r.gst_scheme, r.gstin));
  tot := round(sub - disc + fee + (tx->>'cgst')::numeric + (tx->>'sgst')::numeric);

  select * into ch from order_channels where restaurant_id = rid and kind = 'website' limit 1;
  if not found then
    insert into order_channels(restaurant_id, kind, label, outlet_ref, commission_pct, is_live)
      values (rid, 'website', 'My website', 'storefront', 0, true) returning * into ch;
  end if;
  ext := case when p_mode = 'dine_in' then 'TBL-' when p_mode = 'room' then 'RM-' else 'WEB-' end || to_char(now(), 'YYMMDDHH24MISS') || '-' || encode(extensions.gen_random_bytes(2), 'hex');   -- 0098
  insert into online_orders(restaurant_id, channel_id, external_id, display_id, customer_name, customer_phone, address, items, gross, commission, payout, is_prepaid, raw, placed_at, table_id, room_id, booking_id)
    values (rid, ch.id, ext, right(ext, 6), left(p_guest->>'full_name', 80), left(p_guest->>'phone', 20),
            case when p_mode = 'dine_in' then 'Table ' || t.name when p_mode = 'room' then 'Room ' || rm.number else left(p_guest->>'address', 300) end,
            items, tot, 0, tot, false,
            jsonb_build_object('mode', p_mode, 'note', left(p_note, 500), 'subtotal', sub, 'discount', disc, 'fee', fee, 'offer', off.title, 'table', t.name, 'room', rm.number, 'tax', (tx->>'cgst')::numeric + (tx->>'sgst')::numeric), now(), t.id, rm.id, bk.id)
    returning id into oid;
  -- a table order goes straight to the kitchen when the website channel accepts on its own
  if p_mode in ('dine_in', 'room') and ch.auto_accept then
    accepted := accept_online_order_for(oid, rid);
    select order_no into ono from orders where id = accepted;
  end if;
  -- 0181: prepay. A delivery/takeaway order from the owner's own storefront, when the owner switched prepay on AND a
  -- payment gateway is connected, is HELD for payment: it is not in the counter's New list and not in the kitchen until the
  -- guest pays its UPI QR (/dine/pay/<token> → qr_code.credited → dine_prepay_settle marks it paid; then the counter sees it).
  -- A fake or mis-tapped order costs the kitchen nothing. Without the switch or a gateway this branch is skipped and the order
  -- reaches the counter exactly as before.
  prepay := p_mode in ('delivery', 'takeaway') and coalesce(r.online_prepay, false)
            and exists (select 1 from payment_gateways g where g.restaurant_id = rid and nullif(g.key_secret, '') is not null);
  if prepay then
    ptok := encode(extensions.gen_random_bytes(16), 'hex');
    update online_orders set pay_status = 'pending', pay_token = ptok where id = oid;
    return jsonb_build_object('ok', true, 'id', oid, 'ref', right(ext, 6), 'name', r.name, 'phone', r.phone,
      'subtotal', sub, 'discount', disc, 'fee', fee, 'total', tot, 'mode', p_mode, 'prepay', true, 'pay_token', ptok);
  end if;
  return jsonb_build_object('ok', true, 'id', oid, 'ref', right(ext, 6), 'name', r.name, 'phone', r.phone,
    'subtotal', sub, 'discount', disc, 'fee', fee, 'total', tot, 'mode', p_mode, 'table', t.name, 'room', rm.number, 'pass', pass, 'accepted', accepted is not null, 'order_no', ono,
    'eta', coalesce(ch.prep_minutes, 25) + case when p_mode = 'delivery' then 15 else 0 end
           + case when r.rush_until > now() then coalesce(r.rush_extra_min, 0) else 0 end);
end $function$;

-- ───────── gst_summary: the live body (0146) — the liquor part kept out of the GST totals, VAT reported apart ─────────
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

  select coalesce(jsonb_agg(x order by (x->>'rate')::numeric), '[]'::jsonb) into stay from (
    select jsonb_build_object('sac', '996311', 'kind', 'stay', 'rate', rate, 'count', count(*),
             'taxable', round(sum(taxable), 2), 'cgst', round(sum(cgst), 2), 'sgst', round(sum(sgst), 2), 'total', round(sum(total), 2)) as x
    from (select (subtotal - discount) as taxable, cgst, sgst, total,
                 round(case when (subtotal - discount) > 0 then (cgst + sgst) / (subtotal - discount) * 100 else 0 end, 1) as rate
          from invoices where restaurant_id = rid and kind = 'stay' and (issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to) s
    group by rate) q;

  select coalesce(jsonb_agg(x order by x->>'gstin'), '[]'::jsonb) into b2b from (
    select jsonb_build_object('gstin', gstin, 'name', max(name), 'count', count(*),
             'taxable', round(sum(taxable), 2), 'cgst', round(sum(cgst), 2), 'sgst', round(sum(sgst), 2), 'total', round(sum(total), 2)) as x
    from (select upper(trim(i.guest_gstin)) as gstin, i.guest_name as name,
                 i.subtotal - i.discount as taxable, i.cgst, i.sgst, i.total
          from invoices i
          where i.restaurant_id = rid and nullif(trim(i.guest_gstin), '') is not null
            and (i.issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to) s
    group by gstin) q;

  -- 0221: a bill's liquor part (its VAT base) and the VAT on it are outside GST — kept out of these totals, shown below
  select jsonb_build_object('count', count(*), 'taxable', round(coalesce(sum(subtotal - discount_amount + service_charge + coalesce(promise_fee, 0) - coalesce(promise_waived, 0) + coalesce(charges, 0) - vat_base), 0), 2),
           'cgst', round(coalesce(sum(cgst), 0), 2), 'sgst', round(coalesce(sum(sgst), 0), 2), 'total', round(coalesce(sum(total - vat_base - vat), 0), 2))
    into dt from bills where restaurant_id = rid and status = 'paid' and not gst_by_operator and (paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to;
  select jsonb_build_object('count', count(*), 'taxable', round(coalesce(sum(subtotal - discount), 0), 2),
           'cgst', round(coalesce(sum(cgst), 0), 2), 'sgst', round(coalesce(sum(sgst), 0), 2), 'total', round(coalesce(sum(total), 0), 2))
    into st from invoices where restaurant_id = rid and kind = 'stay' and (issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to;
  -- 0146: food sold through Swiggy / Zomato / ONDC — the operator paid its GST (section 9(5)); shown, not taxed here
  select jsonb_build_object('count', count(*), 'total', round(coalesce(sum(total), 0), 2))
    into eco from bills where restaurant_id = rid and status = 'paid' and gst_by_operator and (paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to;
  -- 0146: credit notes issued in the period reduce the tax due
  select jsonb_build_object('count', count(*), 'taxable', round(coalesce(sum(taxable), 0), 2), 'cgst', round(coalesce(sum(cgst), 0), 2),
           'sgst', round(coalesce(sum(sgst), 0), 2), 'total', round(coalesce(sum(amount), 0), 2))
    into cn from credit_notes where restaurant_id = rid and (created_at at time zone 'Asia/Kolkata')::date between p_from and p_to;
  -- 0221: liquor — outside GST; the state VAT on it, per rate, for the VAT return
  select coalesce(jsonb_agg(x order by (x->>'rate')::numeric), '[]'::jsonb) into vr from (
    select jsonb_build_object('rate', (l->>'rate')::numeric, 'count', count(distinct b.id),
             'base', round(sum((l->>'base')::numeric), 2), 'vat', round(sum((l->>'vat')::numeric), 2)) as x
      from bills b, jsonb_array_elements(b.vat_lines) l
     where b.restaurant_id = rid and b.status = 'paid' and (b.paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to
     group by (l->>'rate')::numeric) q;
  select jsonb_build_object('count', count(*), 'base', round(coalesce(sum(vat_base), 0), 2), 'vat', round(coalesce(sum(vat), 0), 2), 'rates', vr, 'tin', r.bar_vat_tin)
    into vt from bills where restaurant_id = rid and status = 'paid' and vat_base <> 0 and (paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to;

  return jsonb_build_object('from', p_from, 'to', p_to, 'scheme', r.gst_scheme, 'gstin', r.gstin,
                            'dining', dining, 'stay', stay, 'b2b', b2b, 'dining_totals', dt, 'stay_totals', st, 'eco', eco, 'credit_notes', cn, 'vat', vt);
end $function$;

-- ───────── orders_floor: the live body (0214) — each line's VAT rate, for the offline bill ─────────
CREATE OR REPLACE FUNCTION public.orders_floor()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'tables', coalesce((select jsonb_agg(to_jsonb(t) order by t.sort_order) from dining_tables t), '[]'::jsonb),
    -- a printed, unpaid bill turns the table violet ("Bill"); each dish's own time decides LATE
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_no', o.order_no, 'type', o.type, 'table_id', o.table_id, 'customer_name', o.customer_name,
        'status', o.status, 'created_at', o.created_at, 'token_no', o.token_no,
        'bills', coalesce((select jsonb_agg(jsonb_build_object('status', b.status)) from bills b where b.order_id = o.id), '[]'::jsonb),
        'order_items', coalesce((select jsonb_agg(jsonb_build_object(
            'id', i.id, 'name_snapshot', i.name_snapshot, 'qty', i.qty, 'price_snapshot', i.price_snapshot, 'status', i.status,
            'created_at', i.created_at, 'gst_rate', i.gst_rate, 'vat_rate', i.vat_rate, 'notes', i.notes)) from order_items i where i.order_id = o.id), '[]'::jsonb)
      ) order by o.created_at) from orders o where o.status = 'open'), '[]'::jsonb),
    -- tables calling from their QR in the last half hour (0103)
    'calls', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'table_id', c.table_id, 'kind', c.kind, 'created_at', c.created_at) order by c.created_at)
      from service_calls c where c.status = 'open' and c.created_at >= now() - interval '30 minutes'), '[]'::jsonb),
    -- tables paid and left, not yet cleaned (0111)
    'cleans', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'table_id', k.table_id, 'status', k.status, 'created_at', k.created_at,
        'assigned_to', k.assigned_to, 'taken_by', k.taken_by, 'taken_at', k.taken_at))
      from table_cleanings k where k.status in ('pending', 'in_progress')), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'role', p.role, 'department', p.department, 'position', p.position))
      from profiles p where p.is_active), '[]'::jsonb),
    -- orders placed from a table's QR, waiting to be accepted into the kitchen (2026-10-27)
    'qr', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'table_id', q.table_id, 'display_id', q.display_id, 'gross', q.gross, 'items', q.items, 'created_at', q.created_at) order by q.created_at)
      from online_orders q where q.status = 'new' and q.order_id is null and q.table_id is not null and q.created_at >= now() - interval '12 hours'), '[]'::jsonb),
    -- the tables merged into an open order (lib/merged.ts mergedRows: three days back, at most 400)
    'merged_from', coalesce((select jsonb_agg(to_jsonb(m)) from (
        select x.id, x.table_id, x.merged_into from orders x
        where x.status = 'cancelled' and x.merged_into is not null and x.created_at >= now() - interval '3 days' limit 400) m), '[]'::jsonb)
  )
$function$;

-- ───────── pay_link: the live body (0148) — the VAT, so the pay page adds up like the bill ─────────
CREATE OR REPLACE FUNCTION public.pay_link(p_token text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'bill_no', b.bill_no, 'status', b.status, 'total', b.total, 'subtotal', b.subtotal,
    'discount', b.discount_amount, 'service', b.service_charge, 'cgst', b.cgst, 'sgst', b.sgst, 'round_off', b.round_off,
    -- 0148: packing & delivery, and whether an operator paid the GST (section 9(5)) — so the page adds up like the bill
    'charges', b.charges, 'eco', b.gst_by_operator,
    -- 0221: VAT on the liquor part
    'vat', b.vat,
    'created_at', b.created_at, 'paid_at', b.paid_at, 'claim_ref', b.pay_claim_ref,
    'where', case when t.name is not null then 'Table ' || t.name else initcap(replace(o.type::text, '_', ' ')) end,
    'lines', (select coalesce(jsonb_agg(jsonb_build_object(
                'name', i.name_snapshot || case when jsonb_array_length(coalesce(i.addons, '[]'::jsonb)) > 0
                                                then ' + ' || (select string_agg(e->>'name', ', ') from jsonb_array_elements(i.addons) e) else '' end,
                'qty', i.qty, 'price', i.price_snapshot) order by i.created_at), '[]'::jsonb)
              from order_items i where i.order_id = o.id and i.status <> 'cancelled'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('method', p.method, 'amount', p.amount, 'ref', p.ref) order by p.created_at), '[]'::jsonb)
                 from payments p where p.bill_id = b.id),
    'restaurant', jsonb_build_object('name', r.name, 'address', r.address, 'phone', r.phone, 'gstin', r.gstin, 'logo_url', r.logo_url, 'brand_colour', r.brand_colour),
    'upi', case when nullif(trim(r.upi_vpa), '') is not null
                then jsonb_build_object('vpa', trim(r.upi_vpa), 'payee', coalesce(nullif(trim(r.upi_payee), ''), r.name)) end,
    'gateway', case when g.key_id is not null and nullif(g.key_secret, '') is not null
                    then jsonb_build_object('kind', g.provider, 'key_id', g.key_id) end
  )
  from bills b
  join orders o on o.id = b.order_id
  join restaurants r on r.id = b.restaurant_id
  left join dining_tables t on t.id = o.table_id
  left join payment_gateways g on g.restaurant_id = r.id
  where b.pay_token = p_token and b.status <> 'void'
$function$;

-- ───────── report_extra: the live body — net sales leave VAT out as they leave GST out ─────────
CREATE OR REPLACE FUNCTION public.report_extra(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); out jsonb;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if auth_role()::text not in ('owner', 'manager', 'supervisor') and not is_platform_admin() then raise exception 'your role cannot see these reports' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then raise exception 'choose up to a year'; end if;
  with b as (
    select b.* from bills b
     where b.restaurant_id = rid and b.status = 'paid' and (b.paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to
  ), sold as (
    select i.name_snapshot as name, coalesce(i.variant_name, '') as variant, sum(i.qty)::int as qty, round(sum(i.qty * i.price_snapshot), 2) as amount
      from b join order_items i on i.order_id = b.order_id and i.status <> 'cancelled'
     group by 1, 2
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'totals', (select jsonb_build_object('bills', count(*), 'gross', coalesce(sum(subtotal), 0), 'discount', coalesce(sum(discount_amount), 0),
                 'service', coalesce(sum(service_charge), 0), 'cgst', coalesce(sum(cgst), 0), 'sgst', coalesce(sum(sgst), 0),
                 'round_off', coalesce(sum(round_off), 0), 'total', coalesce(sum(total), 0), 'vat', coalesce(sum(vat), 0)) from b),   -- 0221: VAT on liquor
    'payments', coalesce((select jsonb_agg(jsonb_build_object('method', m, 'count', n, 'amount', a) order by a desc)
                  from (select p.method::text m, count(*) n, sum(p.amount) a from payments p join b on b.id = p.bill_id group by 1) x), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'variant', nullif(variant, ''), 'qty', qty, 'amount', amount) order by amount desc, name) from sold), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(pr.full_name, 'Online / self-order'), 'bills', x.n, 'amount', x.a) order by x.a desc)
                  from (select o.created_by, count(*) n, sum(b.total) a from b join orders o on o.id = b.order_id group by 1) x
                  left join profiles pr on pr.id = x.created_by), '[]'::jsonb),
    'cancelled', (select jsonb_build_object('lines', count(*), 'amount', coalesce(sum(i.qty * i.price_snapshot), 0))
                    from order_items i where i.restaurant_id = rid and i.status = 'cancelled'
                     and (coalesce(i.cancelled_at, i.created_at) at time zone 'Asia/Kolkata')::date between p_from and p_to),
    'voids', (select jsonb_build_object('bills', count(*), 'amount', coalesce(sum(total), 0)) from bills
                where restaurant_id = rid and status = 'void' and (coalesce(voided_at, created_at) at time zone 'Asia/Kolkata')::date between p_from and p_to),
    'expenses', coalesce((select jsonb_agg(jsonb_build_object('category', category, 'count', n, 'amount', a, 'gst', g) order by a desc)
                  from (select category, count(*) n, sum(amount) a, sum(gst_amount) g from expenses
                         where restaurant_id = rid and voided_at is null and spent_on between p_from and p_to group by 1) x), '[]'::jsonb))
    into out;
  -- sales less expenses: what the bills brought in before tax, against what was spent (GST paid on expenses is
  -- shown apart; it may come back as input credit)
  out := out || jsonb_build_object('net', jsonb_build_object(
    'sales', round(((out->'totals'->>'total')::numeric - (out->'totals'->>'cgst')::numeric - (out->'totals'->>'sgst')::numeric - (out->'totals'->>'vat')::numeric), 2),
    'expenses', coalesce((select sum((e->>'amount')::numeric - (e->>'gst')::numeric) from jsonb_array_elements(out->'expenses') e), 0),
    'expense_gst', coalesce((select sum((e->>'gst')::numeric) from jsonb_array_elements(out->'expenses') e), 0)));
  return out;
end $function$;

-- ───────── selftest_integrity: the live body — a bill's VAT is part of its sum ─────────
CREATE OR REPLACE FUNCTION public.selftest_integrity()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare out jsonb; fk record; n bigint; cross_rows jsonb := '[]'::jsonb; pairs int := 0;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not is_platform_admin() then raise exception 'master only' using errcode = '42501'; end if;
  perform set_config('statement_timeout', '15000', true);
  -- every single-column foreign key from one property table to another: a row must point at its own property's row
  for fk in
    select ch.relname child, pa.relname parent, a.attname col, pk.attname pcol
      from pg_constraint c
      join pg_class ch on ch.oid = c.conrelid join pg_class pa on pa.oid = c.confrelid
      join pg_namespace ns on ns.oid = ch.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute pk on pk.attrelid = c.confrelid and pk.attnum = c.confkey[1]
     where c.contype = 'f' and ns.nspname = 'public' and array_length(c.conkey, 1) = 1 and pa.relname <> 'restaurants' and a.attname <> 'restaurant_id'
       and exists (select 1 from pg_attribute x where x.attrelid = ch.oid and x.attname = 'restaurant_id' and not x.attisdropped)
       and exists (select 1 from pg_attribute x where x.attrelid = pa.oid and x.attname = 'restaurant_id' and not x.attisdropped)
  loop
    pairs := pairs + 1;
    execute format('select count(*) from %I c join %I p on p.%I = c.%I where c.restaurant_id is not null and p.restaurant_id is not null and c.restaurant_id <> p.restaurant_id',
                   fk.child, fk.parent, fk.pcol, fk.col) into n;
    if n > 0 then cross_rows := cross_rows || jsonb_build_object('link', fk.child || '.' || fk.col || ' → ' || fk.parent, 'rows', n); end if;
  end loop;
  select jsonb_build_object(
    'tenant_pairs', pairs,
    'cross_tenant', cross_rows,
    -- the arithmetic generate_bill writes: total = subtotal − discount − waived + service + promise fee + CGST + SGST + VAT (0221) + round-off
    'bills_not_adding_up', (select count(*) from bills where status = 'paid' and abs(total - (subtotal - discount_amount - coalesce(promise_waived, 0)
        + service_charge + coalesce(promise_fee, 0) + cgst + sgst + coalesce(vat, 0) + round_off)) > 0.01),
    'bills_paid', (select count(*) from bills where status = 'paid'),
    'gst_halves_differ', (select count(*) from bills where status = 'paid' and abs(cgst - sgst) > 0.01),
    'round_off_wide', (select count(*) from bills where status = 'paid' and abs(round_off) > 0.5),
    'bill_no_dupes', (select count(*) from (select 1 from bills group by restaurant_id, bill_no having count(*) > 1) x),
    'invoice_no_dupes', (select count(*) from (select 1 from invoices group by restaurant_id, invoice_no having count(*) > 1) x),
    'invoice_gaps', (select coalesce(sum(g), 0) from (select max(invoice_no) - min(invoice_no) + 1 - count(distinct invoice_no) g from invoices group by restaurant_id) x),
    'invoices', (select count(*) from invoices),
    'bad_lines', (select count(*) from order_items where qty <= 0 or price_snapshot < 0),
    'lines_after_bill', (select count(*) from order_items oi join bills b on b.order_id = oi.order_id and b.status = 'paid'
        where oi.status <> 'cancelled' and oi.created_at > b.created_at + interval '1 minute'),
    'cancelled_after_paid', (select count(*) from order_items oi join bills b on b.order_id = oi.order_id and b.status = 'paid' where oi.cancelled_at > b.paid_at),
    'payments_not_positive', (select count(*) from payments where amount <= 0),
    'unpaid_but_covered', (select count(*) from bills b where b.status = 'unpaid' and b.total > 0
        and coalesce((select sum(p.amount) from payments p where p.bill_id = b.id), 0) >= b.total),
    'void_with_payments', (select count(*) from bills b where b.status = 'void' and exists (select 1 from payments p where p.bill_id = b.id)),
    'negative_points', (select count(*) from customers where points < 0),
    'points_off_ledger', (select count(*) from customers c where abs(c.points - coalesce((select sum(l.points) from loyalty_ledger l where l.customer_id = c.id), 0)) > 0.01),
    'rooms_double_booked', (select count(*) from bookings a join bookings b on a.room_id = b.room_id and a.id < b.id and a.restaurant_id = b.restaurant_id
        where a.status in ('reserved', 'checked_in') and b.status in ('reserved', 'checked_in') and a.check_in < b.check_out and b.check_in < a.check_out),
    'impossible_stays', (select count(*) from bookings where check_out <= check_in and not coalesce(is_block, false)),
    'negative_rates', (select count(*) from bookings where rate < 0),
    'negative_charges', (select count(*) from booking_charges where amount < 0 and kind not in ('discount')),
    'today', today
  ) into out;
  return out;
end $function$;

notify pgrst, 'reload schema';
