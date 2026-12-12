-- 0226 — the credit note's VAT share (the Bar's T7b, 2026-12-12)
--
-- What was wrong: 0221 refused a refund on a bill with liquor ("this bill has liquor with VAT — a refund on it cannot be issued
-- here yet"), because a credit note carried GST only: its taxable value was the refund less CGST and SGST, so the liquor and
-- its VAT would have been booked back as food under GST. The bill page hid the Refund button for such a bill.
--
-- What it is now: issue_credit_note (the 0221 live body without the refusal) shares a refund on a bill with liquor by the same
-- ratio it already uses for the GST (refund / bill total):
--   credit_notes.vat_base    the liquor's value taken back (outside GST)     round(bill.vat_base × ratio, 2)
--   credit_notes.vat         its VAT taken back                              round(bill.vat × ratio, 2)
--   credit_notes.vat_lines   per VAT rate [{rate, base, vat}], the bill's vat_lines × ratio
--   the note that refunds what is left takes the remainder (as the GST already does), so the notes add up to the bill's
--   liquor and VAT to the paisa, per rate too. taxable = refund − CGST − SGST − vat_base − VAT: the GST part only.
--   A bill with no liquor gets exactly what it got before (vat_base 0, vat 0, vat_lines []).
--   gst_summary   the 0225 live body; credit_notes gains vat_base and vat; the VAT section nets the period's credit notes out
--              (per rate and in total; a note is not counted as a document) and says what they took back in vat.credit.
--
-- The GST tax invoice for a bill with liquor stays refused (generate_dining_invoice): the printed bill is its record.
--
-- RLS: no new table. credit_notes keeps its policy (credit_notes_read, select only — 0146); it is written only by
-- issue_credit_note (security definer, search_path pinned, role-checked as before).

alter table public.credit_notes add column if not exists vat_base numeric(12,2) not null default 0;
alter table public.credit_notes add column if not exists vat numeric(12,2) not null default 0;
alter table public.credit_notes add column if not exists vat_lines jsonb not null default '[]'::jsonb;
comment on column public.credit_notes.vat_base is 'The liquor value taken back by this note, outside GST (0226).';
comment on column public.credit_notes.vat is 'The state VAT on liquor taken back by this note (0226).';
comment on column public.credit_notes.vat_lines is 'Per VAT rate: [{rate, base, vat}] taken back (0226).';

-- ───────── issue_credit_note: the 0221 live body — a bill with liquor shares its VAT ─────────
CREATE OR REPLACE FUNCTION public.issue_credit_note(p_bill_id uuid, p_amount numeric, p_reason text, p_method text DEFAULT 'cash'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); b bills%rowtype; amt numeric := round(coalesce(p_amount, 0), 2);
  prior numeric; prior_cg numeric; prior_sg numeric; ratio numeric; cg numeric; sg numeric; whole boolean;
  prior_vb numeric; prior_v numeric; vb numeric := 0; v numeric := 0; vl jsonb := '[]'::jsonb;
  inv uuid; cid uuid; n int; tl jsonb; m payment_method;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if auth_role() not in ('owner', 'manager', 'supervisor', 'cashier') then raise exception 'your role cannot give a refund — ask a manager' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why the money is going back'; end if;
  begin m := p_method::payment_method; exception when others then raise exception 'choose how the money goes back'; end;
  select * into b from bills where id = p_bill_id and restaurant_id = rid for update;
  if not found then raise exception 'bill not found'; end if;
  if b.status <> 'paid' then raise exception 'only a paid bill can be refunded — an unpaid one is voided instead'; end if;
  if amt <= 0 then raise exception 'enter the amount to give back'; end if;
  select coalesce(sum(amount), 0), coalesce(sum(cgst), 0), coalesce(sum(sgst), 0), coalesce(sum(vat_base), 0), coalesce(sum(vat), 0)
    into prior, prior_cg, prior_sg, prior_vb, prior_v from credit_notes where bill_id = b.id;
  if prior + amt > b.total + 0.004 then raise exception 'only ₹% is left to refund on this bill', to_char(greatest(0, b.total - prior), 'FM999999990.00'); end if;
  whole := prior + amt >= b.total - 0.004;
  ratio := case when b.total > 0 then amt / b.total else 0 end;
  if whole then cg := b.cgst - prior_cg; sg := b.sgst - prior_sg;
  else cg := round(b.cgst * ratio, 2); sg := round(b.sgst * ratio, 2); end if;
  -- 0226: the liquor's share — its value outside GST and its VAT — by the same ratio; the note that closes the bill takes
  -- what is left, so the notes add up to the bill's liquor and VAT to the paisa (per rate too)
  if coalesce(b.vat_base, 0) <> 0 or coalesce(b.vat, 0) <> 0 then
    if whole then vb := coalesce(b.vat_base, 0) - prior_vb; v := coalesce(b.vat, 0) - prior_v;
    else vb := round(coalesce(b.vat_base, 0) * ratio, 2); v := round(coalesce(b.vat, 0) * ratio, 2); end if;
    select coalesce(jsonb_agg(jsonb_build_object('rate', x.rate, 'base', x.base, 'vat', x.vat) order by x.rate), '[]'::jsonb) into vl
      from (select (l->>'rate')::numeric rate,
                   case when whole then (l->>'base')::numeric - coalesce(p.base, 0) else round((l->>'base')::numeric * ratio, 2) end base,
                   case when whole then (l->>'vat')::numeric - coalesce(p.vat, 0) else round((l->>'vat')::numeric * ratio, 2) end vat
              from jsonb_array_elements(coalesce(b.vat_lines, '[]'::jsonb)) l
              left join (select (pl->>'rate')::numeric rate, sum((pl->>'base')::numeric) base, sum((pl->>'vat')::numeric) vat
                           from credit_notes c, jsonb_array_elements(c.vat_lines) pl where c.bill_id = b.id group by 1) p
                on p.rate = (l->>'rate')::numeric) x
     where x.base <> 0 or x.vat <> 0;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('rate', (l->>'rate')::numeric, 'base', round((l->>'base')::numeric * ratio, 2),
           'cgst', round((l->>'cgst')::numeric * ratio, 2), 'sgst', round((l->>'sgst')::numeric * ratio, 2))), null)
    into tl from jsonb_array_elements(coalesce(b.tax_lines, '[]'::jsonb)) l;
  select id into inv from invoices where bill_id = b.id limit 1;
  n := next_number('credit_note');
  -- 0226: taxable is the GST part only; the liquor and its VAT are their own columns
  insert into credit_notes(restaurant_id, cn_no, bill_id, invoice_id, amount, taxable, cgst, sgst, tax_lines, vat_base, vat, vat_lines, refund_method, reason, created_by)
    values (rid, n, b.id, inv, amt, amt - cg - sg - vb - v, cg, sg, tl, vb, v, vl, m, trim(p_reason), auth.uid())
    returning id into cid;
  if m = 'cash' then
    insert into cash_movements(restaurant_id, kind, amount, reason, note, created_by)
      values (rid, 'out', amt, 'refund', format('Credit note CN-%s · bill %s', lpad(n::text, 4, '0'), b.bill_no), auth.uid());
  end if;
  perform audit_log(rid, 'bill.refund', 'bill', b.id, format('Bill %s · CN-%s', b.bill_no, lpad(n::text, 4, '0')), trim(p_reason),
    jsonb_build_object('total', b.total, 'refunded_before', prior), jsonb_build_object('refund', amt, 'method', m, 'vat', v), amt);
  return jsonb_build_object('id', cid, 'cn_no', n, 'amount', amt, 'cgst', cg, 'sgst', sg, 'vat_base', vb, 'vat', v);
end $function$;

-- ───────── gst_summary: the 0225 live body — credit notes net the VAT section ─────────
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
           'sgst', round(coalesce(sum(sgst), 0), 2), 'total', round(coalesce(sum(amount), 0), 2),
           'vat_base', round(coalesce(sum(vat_base), 0), 2), 'vat', round(coalesce(sum(vat), 0), 2))   -- 0226
    into cn from credit_notes where restaurant_id = rid and (created_at at time zone 'Asia/Kolkata')::date between p_from and p_to;
  -- 0221: liquor — outside GST; the state VAT on it, per rate, for the VAT return. 0225: with the liquor charged to rooms
  -- (stay invoices issued in the period) beside the counter bills
  select coalesce(jsonb_agg(x order by (x->>'rate')::numeric), '[]'::jsonb) into vr from (
    select jsonb_build_object('rate', rate, 'count', count(distinct doc),   -- doc is null for a credit note: not counted

             'base', round(sum(base), 2), 'vat', round(sum(vat), 2)) as x
      from (select b.id doc, (l->>'rate')::numeric rate, (l->>'base')::numeric base, (l->>'vat')::numeric vat
              from bills b, jsonb_array_elements(b.vat_lines) l
             where b.restaurant_id = rid and b.status = 'paid' and (b.paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to
            union all
            select i.id, (l->>'rate')::numeric, (l->>'base')::numeric, (l->>'vat')::numeric
              from invoices i, jsonb_array_elements(i.vat_lines) l
             where i.restaurant_id = rid and i.kind = 'stay' and (i.issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to
            union all
            -- 0226: credit notes issued in the period take their liquor and VAT back (a note is not a sale: not counted)
            select null, (l->>'rate')::numeric, -(l->>'base')::numeric, -(l->>'vat')::numeric
              from credit_notes c, jsonb_array_elements(c.vat_lines) l
             where c.restaurant_id = rid and (c.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to) u
     group by rate) q;
  select jsonb_build_object('count', count(*) filter (where not is_cn), 'base', round(coalesce(sum(base), 0), 2), 'vat', round(coalesce(sum(vat), 0), 2), 'rates', vr, 'tin', r.bar_vat_tin,
           'credit', jsonb_build_object('count', count(*) filter (where is_cn), 'base', round(coalesce(-sum(base) filter (where is_cn), 0), 2), 'vat', round(coalesce(-sum(vat) filter (where is_cn), 0), 2)))
    into vt from (select vat_base base, vat, false is_cn from bills where restaurant_id = rid and status = 'paid' and vat_base <> 0 and (paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to
                  union all
                  select vat_base, vat, false from invoices where restaurant_id = rid and kind = 'stay' and vat_base <> 0 and (issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to
                  union all
                  select -vat_base, -vat, true from credit_notes where restaurant_id = rid and (vat_base <> 0 or vat <> 0) and (created_at at time zone 'Asia/Kolkata')::date between p_from and p_to) d;

  return jsonb_build_object('from', p_from, 'to', p_to, 'scheme', r.gst_scheme, 'gstin', r.gstin,
                            'dining', dining, 'stay', stay, 'b2b', b2b, 'dining_totals', dt, 'stay_totals', st, 'eco', eco, 'credit_notes', cn, 'vat', vt);
end $function$;

notify pgrst, 'reload schema';
