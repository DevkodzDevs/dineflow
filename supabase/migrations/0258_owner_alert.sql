-- 0258 · Owner alert (the owner, 2026-12-28: "money must not go anywhere while I am not in the shop"). The add-on `owner-alert`.
--
-- The Security Guard (0203, 0205) speaks when something is unusual: the third void in an hour, half the bill given away. An owner who is
-- away wants the ONE cancelled bill too. With the add-on on, each of these raises one line in the same list (security_alerts), so it
-- rings the same bell and opens the same page:
--   a bill cancelled · an order or a dish cancelled · a discount · a refund · the drawer short at a shift close · cash taken out
-- each from an amount the owner sets (alert_limits; null = do not tell me). What the owner did themselves is never told back to them, and
-- what 0203 already says (half the bill, ₹10,000 out) is not said twice. The guard itself (_guard_audit) is not touched.
-- security_alerts.told_at: this line has gone to a phone or an email (lib/ownerAlert.ts) — claimed once, so nobody is told twice.

create table if not exists public.alert_limits (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  bill_void numeric default 0 check (bill_void >= 0),
  order_cancel numeric default 300 check (order_cancel >= 0),
  discount_pct numeric default 20 check (discount_pct between 1 and 100),
  refund numeric default 0 check (refund >= 0),
  cash_short numeric default 100 check (cash_short >= 1),
  cash_out numeric default 2000 check (cash_out >= 0),
  updated_at timestamptz not null default now()
);
alter table public.alert_limits enable row level security;
drop policy if exists alert_limits_read on public.alert_limits;
create policy alert_limits_read on public.alert_limits for select to authenticated
  using (restaurant_id = (select auth_restaurant_id()) and (select auth_role())::text in ('owner', 'manager'));
revoke all on public.alert_limits from anon, authenticated;
grant select on public.alert_limits to authenticated;

alter table public.security_alerts add column if not exists told_at timestamptz;

create or replace function public._owner_alert()
returns trigger language plpgsql security definer set search_path = public as $$
declare l alert_limits; who profiles; amt numeric := abs(coalesce(new.amount, 0)); pct numeric; tail text; t text; k text; sev text := 'medium';
begin
  if new.action not in ('bill.void', 'order.cancel', 'line.cancel', 'discount.give', 'bill.refund', 'shift.close', 'cash.out') then return null; end if;
  begin
    if not _card_on(new.restaurant_id, 'owner-alert') then return null; end if;
    select * into who from profiles where id = new.actor;
    if who.role::text = 'owner' then return null; end if;                        -- the owner knows what the owner did
    select * into l from alert_limits where restaurant_id = new.restaurant_id;
    if not found then l.bill_void := 0; l.order_cancel := 300; l.discount_pct := 20; l.refund := 0; l.cash_short := 100; l.cash_out := 2000; end if;
    tail := ' · ₹' || to_char(round(amt), 'FM99,99,99,990');
    if new.action = 'bill.void' and amt >= l.bill_void then k := 'own_void'; t := coalesce(new.label, 'A bill') || ' cancelled' || tail; sev := 'high';
    elsif new.action = 'order.cancel' and amt >= l.order_cancel then
      if coalesce(new.after->>'merged_into', '') <> '' then return null; end if;     -- two tables joined, nothing lost
      k := 'own_cancel'; t := coalesce(new.label, 'An order') || ' cancelled' || tail;
    elsif new.action = 'line.cancel' and amt >= l.order_cancel then k := 'own_cancel'; t := coalesce(new.label, 'A dish') || ' cancelled' || tail;
    elsif new.action = 'discount.give' then
      pct := case when coalesce((new.after->>'subtotal')::numeric, 0) > 0 then 100 * amt / (new.after->>'subtotal')::numeric else coalesce((new.after->>'pct')::numeric, 0) end;
      if pct >= l.discount_pct and pct < 50 and coalesce((new.after->>'pct')::numeric, 0) < 50 then k := 'own_discount'; t := round(pct) || '% discount · ' || split_part(coalesce(new.label, 'a bill'), ' · ', 1) || tail; end if;
    elsif new.action = 'bill.refund' and amt >= l.refund then k := 'own_refund'; t := coalesce(new.label, 'A bill') || ' refunded' || tail; sev := 'high';
    elsif new.action = 'shift.close' and -coalesce(new.amount, 0) >= l.cash_short then k := 'own_short'; t := 'Drawer short' || tail; sev := 'high';
    elsif new.action = 'cash.out' and amt >= l.cash_out and amt < 10000 then k := 'own_cash_out'; t := 'Cash taken out' || tail;
    end if;
    if k is not null then perform _raise_alert(new.restaurant_id, k, sev, t, jsonb_strip_nulls(jsonb_build_object('by', who.full_name, 'reason', nullif(new.reason, ''))), new.id::text); end if;
  exception when others then
    null;                                                                            -- never stops the action it watches
  end;
  return null;
end $$;
revoke all on function public._owner_alert() from public, anon, authenticated;
drop trigger if exists zz_owner_alert on public.audit_events;
create trigger zz_owner_alert after insert on public.audit_events for each row
  when (new.action in ('bill.void', 'order.cancel', 'line.cancel', 'discount.give', 'bill.refund', 'shift.close', 'cash.out'))
  execute function public._owner_alert();

-- what to tell me about: the owner's own setting. A key left out keeps its value; null switches that line off.
create or replace function public.alert_limits_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); l alert_limits; k text; v numeric;
begin
  if rid is null or coalesce(auth_role()::text, '') <> 'owner' then raise exception 'Only the owner sets this' using errcode = '42501'; end if;
  insert into alert_limits (restaurant_id) values (rid) on conflict do nothing;
  for k in select jsonb_object_keys(coalesce(p, '{}'::jsonb)) loop
    if k not in ('bill_void', 'order_cancel', 'discount_pct', 'refund', 'cash_short', 'cash_out') then raise exception 'unknown setting %', left(k, 30); end if;
    v := (p->>k)::numeric;
    if v is not null and (v < 0 or v > 10000000) then raise exception 'That amount is not right'; end if;
    execute format('update alert_limits set %I = $1, updated_at = now() where restaurant_id = $2', k) using v, rid;
  end loop;
  select * into l from alert_limits where restaurant_id = rid;
  return to_jsonb(l) - 'restaurant_id' - 'updated_at';
end $$;
revoke all on function public.alert_limits_set(jsonb) from public, anon;
grant execute on function public.alert_limits_set(jsonb) to authenticated;

-- the lines nobody was told yet, of properties with the add-on on: claimed in the same statement that reads them, so two servers never send
-- one twice. `mails` is how many times that property was told today (lib/ownerAlert.ts stops emailing past its own limit; the bell does not).
-- The server's alone (the service-role key).
create index if not exists security_alerts_untold on public.security_alerts (at) where told_at is null;
create or replace function public.owner_alerts_claim(p_rid uuid default null)
returns table (id bigint, restaurant_id uuid, kind text, severity text, title text, detail jsonb, at timestamptz, property text, mails int)
language sql security definer set search_path = public as $$
  with c as (update security_alerts a set told_at = now()
             where a.told_at is null and a.at > now() - interval '1 hour' and a.restaurant_id is not null and (p_rid is null or a.restaurant_id = p_rid) and _card_on(a.restaurant_id, 'owner-alert')
             returning a.*)
  select c.id, c.restaurant_id, c.kind, c.severity, c.title, c.detail, c.at, r.name,
         (select count(distinct t.told_at)::int from security_alerts t where t.restaurant_id = c.restaurant_id and t.told_at >= ((now() at time zone 'Asia/Kolkata')::date::timestamp at time zone 'Asia/Kolkata'))
  from c join restaurants r on r.id = c.restaurant_id order by c.id
$$;
revoke all on function public.owner_alerts_claim(uuid) from public, anon, authenticated;
grant execute on function public.owner_alerts_claim(uuid) to service_role;
