-- 0241 — a voided bill's take-back writes what it took, so a balance stays the sum of its ledger (2026-12-17, task T6)
--
-- What was wrong: bill_void_loyalty (0072, the trigger after a bill turns void) takes back the points the bill earned with
-- `points = greatest(0, points − points_earned)` — the balance stops at 0 — but wrote the FULL −points_earned to
-- loyalty_ledger. A guest who had already spent some of them lost what they held while the ledger recorded more, so
-- customers.points and sum(loyalty_ledger.points) drifted apart (the self-test's points_off_ledger).
--
-- What it is now: the live body (pg_get_functiondef, 2026-12-17 — identical to 0072's file) plus four marked lines: the
-- balance is read (for update) before the take-back and after it, and the ledger row is what the balance moved
-- (after − before: −points_earned when the guest held them, −what they held when they had spent some), written only when
-- it moved. The take-back itself — stop at 0 — is unchanged, and so is the redeemed-points step before it.
--
-- loyalty_adjust is NOT re-made: its live body is 0077's, which refuses a take below zero ("only N points available")
-- instead of stopping at 0, so its ledger row is always exactly what the balance moved. 0072's file (which clamped) is not
-- what runs. The other ledger writers write the same amount to both: settle_bill (earn), generate_bill (redeem),
-- dine_award_order_points (0184, online earn), issue_credit_note (0237, writes what it takes).
--
-- When it fires: void_bill (0087) takes only an unpaid bill, and points_earned is set by settle_bill when the bill is paid,
-- so through the app the earned step finds 0 today (live, 2026-12-17: no void bill with points_earned > 0, no "Bill voided"
-- take-back row). It is fixed so that any later path that voids an earning bill keeps the ledger true.
-- Historical ledger rows are not rewritten. Today's drift on live is 8 customers, all in one demo property, seeded with
-- balances and no ledger rows — not from this trigger (data-and-rls.md, 0241).
--
-- RLS: no new table, column or policy. A trigger function: owner, security definer, search_path = public as live; the
-- grants as live (execute: postgres and service_role; public, anon and authenticated revoked — 0227).

CREATE OR REPLACE FUNCTION public.bill_void_loyalty()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare was numeric; left_ numeric;   -- 0241: the guest's balance before and after the take-back
begin
  if new.status = 'void' and old.status <> 'void' and new.customer_id is not null then
    if new.points_redeemed > 0 then
      update customers set points = points + new.points_redeemed where id = new.customer_id;
      insert into loyalty_ledger(restaurant_id, customer_id, bill_id, points, kind, note, created_by) values (new.restaurant_id, new.customer_id, new.id, new.points_redeemed, 'reversal', 'Bill voided', auth.uid());
    end if;
    if new.points_earned > 0 then
      select points into was from customers where id = new.customer_id for update;   -- 0241
      update customers set points = greatest(0, points - new.points_earned) where id = new.customer_id;
      select points into left_ from customers where id = new.customer_id;   -- 0241
      -- 0241: the ledger records what the balance moved (it wrote all of points_earned, even when the balance stopped at 0)
      if left_ is distinct from was then insert into loyalty_ledger(restaurant_id, customer_id, bill_id, points, kind, note, created_by) values (new.restaurant_id, new.customer_id, new.id, left_ - was, 'reversal', 'Bill voided', auth.uid()); end if;   -- 0241
    end if;
  end if;
  return new;
end $function$;

-- the grants as they are live (create or replace keeps them; said again so this file stands alone)
revoke all on function public.bill_void_loyalty() from public, anon, authenticated;
grant execute on function public.bill_void_loyalty() to service_role;
