-- 0237 — a refund takes back the loyalty points its share of the bill earned (2026-12-17)
--
-- What was wrong: a credit note (issue_credit_note — 0146, live body 0226) gave the money back but left the guest every
-- loyalty point the bill had earned (bills.points_earned, credited by settle_bill). A bill refunded in full still paid out
-- its points. billing-and-invoices.md said so: "Loyalty points earned on a refunded bill are not taken back (yet)".
--
-- What it is now: issue_credit_note is the 0226 live body (pg_get_functiondef on 2026-12-17: identical to 0226's file) plus one
-- step after the note is numbered, when the bill has a customer and earned points:
--   due     round(points_earned × refund ÷ bill total, 2) — the ratio the GST, the liquor and the VAT already use. The note
--           that refunds what is left of the bill takes what is left of the earned points (points_earned − what earlier
--           notes on this bill took back); no note takes more than is left, so the notes on a bill together never take
--           more points than the bill earned.
--   taken   least(due, the guest's balance now), never below 0: a guest who has already spent the points gives back what
--           they hold, and the balance never goes negative. A note that found the guest short leaves the rest for the note
--           that closes the bill.
--   writes  customers.points − taken and one loyalty_ledger row (kind 'reversal', note 'Refund CN-0007', bill_id,
--           created_by auth.uid()) — only when something is taken, so the balance stays the sum of the ledger. The audit
--           row's after carries points (only then); the result carries points (0 when none).
-- Points the guest redeemed on the bill (points_redeemed) are not given back: the guest had that value as a discount
-- (decisions.md, 2026-12-17). A voided bill is untouched: void_bill takes only an unpaid bill and its trigger
-- (bill_void_loyalty, 0072) is as it was; a credit note takes only a paid bill, so the two never meet on one bill.
-- Credit notes issued before this are not revisited.
-- Also (2026-12-17, with 0238 part-paid bills): the refusal for a bill that is not paid now reads "only a paid bill can be
-- refunded — void an unpaid bill, or take the balance of a part-paid one first" (0238 lets a bill carry part payments, and a
-- part-paid bill cannot be voided). Nothing in the app matches on the old wording.
-- Also (2026-12-17, task T6): the credit-note number in the cash movement's note and the audit row's label was
-- lpad(n, 4, '0'), which CUTS a number of five digits to four (CN-12345 read "CN-1234"). Both now pad to four only when
-- shorter (lpad to greatest(4, length)), as the ledger note above does and as the app prints it (padStart): CN-0007,
-- CN-9999, CN-10000, CN-12345. Notes already written are not revisited (no live property has reached CN-10000).
--
-- RLS: no new table, column or policy. customers and loyalty_ledger take no direct write from the API (0150 fence, 0211);
-- this security-definer function (search_path pinned, its role check unchanged) is the writer. Same signature; grants as
-- before (authenticated and service_role execute; public and anon revoked).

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
  pts_back numeric; pts_due numeric; pts_have numeric; pts numeric := 0;   -- 0237: the loyalty points this note takes back
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if auth_role() not in ('owner', 'manager', 'supervisor', 'cashier') then raise exception 'your role cannot give a refund — ask a manager' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why the money is going back'; end if;
  begin m := p_method::payment_method; exception when others then raise exception 'choose how the money goes back'; end;
  select * into b from bills where id = p_bill_id and restaurant_id = rid for update;
  if not found then raise exception 'bill not found'; end if;
  if b.status <> 'paid' then raise exception 'only a paid bill can be refunded — void an unpaid bill, or take the balance of a part-paid one first'; end if;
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
      values (rid, 'out', amt, 'refund', format('Credit note CN-%s · bill %s', lpad(n::text, greatest(4, length(n::text)), '0'), b.bill_no), auth.uid());   -- 0237: CN-10000 and up keep every digit
  end if;
  -- 0237: the loyalty points the bill earned go back by the same ratio; the note that closes the bill takes what is left of
  -- them, and no note takes more than is left. Never below zero: a guest who has spent them gives back what they hold, and
  -- the ledger records what was taken. Points redeemed on the bill are not given back (the guest had them as a discount).
  if b.customer_id is not null and coalesce(b.points_earned, 0) > 0 then
    select coalesce(-sum(points), 0) into pts_back from loyalty_ledger
     where bill_id = b.id and customer_id = b.customer_id and kind = 'reversal' and note like 'Refund CN-%';
    pts_due := greatest(0, case when whole then b.points_earned - pts_back
                                else least(round(b.points_earned * ratio, 2), b.points_earned - pts_back) end);
    select points into pts_have from customers where id = b.customer_id and restaurant_id = rid for update;
    pts := least(pts_due, greatest(coalesce(pts_have, 0), 0));
    if pts > 0 then
      update customers set points = points - pts where id = b.customer_id and restaurant_id = rid;
      insert into loyalty_ledger(restaurant_id, customer_id, bill_id, points, kind, note, created_by)
        values (rid, b.customer_id, b.id, -pts, 'reversal', format('Refund CN-%s', lpad(n::text, greatest(4, length(n::text)), '0')), auth.uid());
    end if;
  end if;
  perform audit_log(rid, 'bill.refund', 'bill', b.id, format('Bill %s · CN-%s', b.bill_no, lpad(n::text, greatest(4, length(n::text)), '0')), trim(p_reason),   -- 0237: every digit
    jsonb_build_object('total', b.total, 'refunded_before', prior), jsonb_build_object('refund', amt, 'method', m, 'vat', v)
      || case when pts > 0 then jsonb_build_object('points', pts) else '{}'::jsonb end, amt);   -- 0237: points taken back
  return jsonb_build_object('id', cid, 'cn_no', n, 'amount', amt, 'cgst', cg, 'sgst', sg, 'vat_base', vb, 'vat', v, 'points', pts);   -- 0237: points
end $function$;

-- the grants as they are live (create or replace keeps them; said again so this file stands alone)
revoke all on function public.issue_credit_note(uuid, numeric, text, text) from public, anon;
grant execute on function public.issue_credit_note(uuid, numeric, text, text) to authenticated;
