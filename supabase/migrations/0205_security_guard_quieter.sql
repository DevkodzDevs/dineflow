-- 0205 · Security Guard, quieter (2026-11-29). 0203 raised "The GSTIN was changed" for a GSTIN typed in for the first time —
-- every new property and every Try Demo (its seed sets one) opened with an alert nobody needed. Now:
--   * a GSTIN where there was none: no alert (set-up); a GSTIN replaced: medium, as before;
--   * a UPI ID where there was none: medium, "A payment UPI ID was set"; a UPI ID replaced: high, as before.
-- Only _guard_audit changes (body from the live 0203 function). No table, no policy: security_alerts keeps 0203's RLS.

CREATE OR REPLACE FUNCTION public._guard_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int; hr text := to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24'); who text;
begin
  begin
    select full_name into who from profiles where id = new.actor;
    if new.action = 'settings.change' then
      if new.after ? 'upi_vpa' or new.after ? 'upi_payee' then
        -- a UPI ID where there was none is set-up, not a redirect of the money: still told, at medium
        perform _raise_alert(new.restaurant_id, 'upi_changed',
          case when coalesce(new.before->>'upi_vpa', '') = '' and coalesce(new.before->>'upi_payee', '') = '' then 'medium' else 'high' end,
          case when coalesce(new.before->>'upi_vpa', '') = '' and coalesce(new.before->>'upi_payee', '') = '' then 'A payment UPI ID was set' else 'The payment UPI ID was changed' end,
          jsonb_build_object('before', new.before, 'after', new.after, 'by', who), new.id::text);
      elsif new.after ? 'gstin' and coalesce(new.before->>'gstin', '') <> '' then   -- the first GSTIN is set-up, not a change
        perform _raise_alert(new.restaurant_id, 'gstin_changed', 'medium', 'The GSTIN was changed',
          jsonb_build_object('before', new.before, 'after', new.after, 'by', who), new.id::text);
      end if;
    elsif new.action = 'staff.access' then
      perform _raise_alert(new.restaurant_id, 'access_changed', 'medium', 'Staff access was changed' || coalesce(' — ' || new.label, ''),
        jsonb_build_object('before', new.before, 'after', new.after, 'by', who), new.id::text);
    elsif new.action = 'bill.void' then
      select count(*) into n from audit_events where restaurant_id = new.restaurant_id and action = 'bill.void' and at > now() - interval '1 hour';
      if n >= 3 then perform _raise_alert(new.restaurant_id, 'voids', 'high', n || ' bills voided in the last hour', jsonb_build_object('last', new.label, 'by', who, 'reason', new.reason), hr); end if;
    elsif new.action = 'discount.give' then
      if coalesce((new.after->>'pct')::numeric, 0) >= 50
         or (coalesce((new.after->>'subtotal')::numeric, 0) > 0 and coalesce(new.amount, 0) >= 0.5 * (new.after->>'subtotal')::numeric) then
        perform _raise_alert(new.restaurant_id, 'big_discount', 'medium', 'A discount of half the bill or more — ' || coalesce(new.label, ''),
          jsonb_build_object('discount', new.after, 'by', who), new.id::text);
      end if;
      select count(*) into n from audit_events where restaurant_id = new.restaurant_id and action = 'discount.give' and at > now() - interval '1 hour';
      if n >= 5 then perform _raise_alert(new.restaurant_id, 'discounts', 'high', n || ' discounts in the last hour', jsonb_build_object('last', new.label, 'by', who), hr); end if;
    elsif new.action = 'bill.refund' then
      select count(*) into n from audit_events where restaurant_id = new.restaurant_id and action = 'bill.refund' and at > now() - interval '1 hour';
      if n >= 3 then perform _raise_alert(new.restaurant_id, 'refunds', 'high', n || ' refunds in the last hour', jsonb_build_object('last', new.label, 'by', who), hr); end if;
    elsif new.action = 'price.manual' then
      if coalesce(new.amount, 0) >= 5000 then
        perform _raise_alert(new.restaurant_id, 'typed_price', 'medium', 'A typed price of ₹' || round(new.amount) || ' — ' || coalesce(new.label, ''), jsonb_build_object('line', new.after, 'by', who), new.id::text);
      end if;
      select count(*) into n from audit_events where restaurant_id = new.restaurant_id and action = 'price.manual' and at > now() - interval '1 hour';
      if n >= 10 then perform _raise_alert(new.restaurant_id, 'typed_prices', 'medium', n || ' typed prices in the last hour', jsonb_build_object('by', who), hr); end if;
    elsif new.action = 'cash.out' and coalesce(new.amount, 0) >= 10000 then
      perform _raise_alert(new.restaurant_id, 'cash_out', 'medium', '₹' || round(new.amount) || ' taken out of the drawer', jsonb_build_object('reason', new.reason, 'by', who), new.id::text);
    end if;
  exception when others then
    null;                                            -- the guard never stops the action it watches
  end;
  return null;
end $function$;
