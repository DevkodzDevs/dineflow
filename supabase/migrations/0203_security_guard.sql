-- 0203 · Security Guard, and a lighter live feed (the owner, 2026-11-29: "top-notch security — create a protector"; "the
-- application must never lag").
--
-- 1. The Security Guard. The database watches itself and raises an alert the moment something dangerous happens — no
--    scheduler (this project has no pg_cron), so it lives in triggers on what is already recorded:
--      audit_events   the payment UPI ID or payee changed (HIGH — the classic fraud: guests pay someone else), the GSTIN
--                     changed, staff access changed, 3+ bills voided in an hour (HIGH), a discount of half the bill or more,
--                     5+ discounts in an hour (HIGH), 3+ refunds in an hour (HIGH), a typed price of ₹5,000+ or 10+ typed
--                     lines in an hour, ₹10,000+ cash out
--      rate_hits      8+ failed sign-ins for one login, or 20+ from one address, in 15 minutes (HIGH)
--      platform_admins a new master login (HIGH, Master control's)
--      data_servers   a new backup node (Master control's)
--    security_alerts is read by the property's owner and managers (their property's) and by Master control (all); nobody
--    writes it but the triggers; security_alerts_seen() marks them read. The bell rings for a new one (Notifier "security").
--    One alert per rule per hour (dedupe), so a burst is one line, not fifty.
-- 2. The live feed (supabase_realtime) drops six tables no screen listens to: every change to them was decoded and filtered
--    for nobody (attendance_punches, facility_bookings, invoices, labour_attendance, print_jobs, staff_attendance).

-- 1 · the alerts
create table if not exists public.security_alerts (
  id bigserial primary key,
  restaurant_id uuid references public.restaurants(id) on delete cascade,   -- null: Master control's (the whole platform)
  kind text not null,
  severity text not null check (severity in ('high', 'medium')),
  title text not null,
  detail jsonb not null default '{}'::jsonb,
  dedupe text not null,
  at timestamptz not null default now(),
  seen_at timestamptz,
  seen_by uuid
);
create unique index if not exists security_alerts_once on public.security_alerts (coalesce(restaurant_id, '00000000-0000-0000-0000-000000000000'::uuid), kind, dedupe);
create index if not exists security_alerts_rid_at on public.security_alerts (restaurant_id, at desc);
alter table public.security_alerts enable row level security;
drop policy if exists security_alerts_read on public.security_alerts;
create policy security_alerts_read on public.security_alerts for select to authenticated
  using (coalesce(is_platform_admin(), false) or (restaurant_id = auth_restaurant_id() and auth_role()::text in ('owner', 'manager')));
revoke insert, update, delete, truncate on public.security_alerts from anon, authenticated;

create or replace function public._raise_alert(p_rid uuid, p_kind text, p_sev text, p_title text, p_detail jsonb, p_dedupe text)
returns void language sql security definer set search_path = public as $$
  insert into security_alerts (restaurant_id, kind, severity, title, detail, dedupe)
  values (p_rid, p_kind, p_sev, left(p_title, 160), coalesce(p_detail, '{}'::jsonb), p_dedupe)
  on conflict do nothing;
$$;
revoke all on function public._raise_alert(uuid, text, text, text, jsonb, text) from public, anon, authenticated;

-- what the audit trail says, read as it is written
create or replace function public._guard_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int; hr text := to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24'); who text;
begin
  begin
    select full_name into who from profiles where id = new.actor;
    if new.action = 'settings.change' then
      if new.after ? 'upi_vpa' or new.after ? 'upi_payee' then
        perform _raise_alert(new.restaurant_id, 'upi_changed', 'high', 'The payment UPI ID was changed',
          jsonb_build_object('before', new.before, 'after', new.after, 'by', who), new.id::text);
      elsif new.after ? 'gstin' then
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
end $$;
drop trigger if exists zz_security_guard on public.audit_events;
create trigger zz_security_guard after insert on public.audit_events for each row execute function public._guard_audit();

-- failed sign-ins (login_failed writes these; cheap: only login buckets are looked at)
create or replace function public._guard_logins()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int; rid uuid; hr text := to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24'); who text;
begin
  if new.bucket not like 'login:%' and new.bucket not like 'login-ip:%' then return null; end if;
  begin
    select count(*) into n from rate_hits where bucket = new.bucket and at > now() - interval '15 minutes';
    if new.bucket like 'login:%' and n >= 8 then
      who := substr(new.bucket, 7);
      select restaurant_id into rid from profiles where lower(coalesce(email, '')) = who or lower(coalesce(contact_email, '')) = who limit 1;
      perform _raise_alert(rid, 'failed_logins', 'high', n || ' failed sign-ins for ' || who || ' in 15 minutes', jsonb_build_object('login', who), who || '@' || hr);
    elsif new.bucket like 'login-ip:%' and n >= 20 then
      perform _raise_alert(null, 'failed_logins_ip', 'high', n || ' failed sign-ins from one address in 15 minutes', jsonb_build_object('address', substr(new.bucket, 10)), new.bucket || '@' || hr);
    end if;
  exception when others then null;
  end;
  return null;
end $$;
drop trigger if exists zz_security_guard on public.rate_hits;
create trigger zz_security_guard after insert on public.rate_hits for each row execute function public._guard_logins();

-- a new master login; a new backup node
create or replace function public._guard_platform()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_table_name = 'platform_admins' then
      perform _raise_alert(null, 'new_master', 'high', 'A new Master control login was added', jsonb_build_object('user', new.user_id, 'label', to_jsonb(new) ->> 'label'), new.user_id::text);
    else
      perform _raise_alert(null, 'new_node', 'medium', 'A new backup node was added', jsonb_build_object('node', to_jsonb(new) ->> 'label', 'kind', to_jsonb(new) ->> 'kind'), (to_jsonb(new) ->> 'id'));
    end if;
  exception when others then null;
  end;
  return null;
end $$;
drop trigger if exists zz_security_guard on public.platform_admins;
create trigger zz_security_guard after insert on public.platform_admins for each row execute function public._guard_platform();
drop trigger if exists zz_security_guard on public.data_servers;
create trigger zz_security_guard after insert on public.data_servers for each row execute function public._guard_platform();

-- read, by the people who may see them
create or replace function public.security_alerts_seen(p_ids bigint[])
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  update security_alerts a set seen_at = now(), seen_by = auth.uid()
   where a.id = any(p_ids) and a.seen_at is null
     and (coalesce(is_platform_admin(), false) or (a.restaurant_id = auth_restaurant_id() and auth_role()::text in ('owner', 'manager')));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.security_alerts_seen(bigint[]) from public, anon;
grant execute on function public.security_alerts_seen(bigint[]) to authenticated;

-- the bell hears a new alert
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'security_alerts') then
    alter publication supabase_realtime add table public.security_alerts;
  end if;
end $$;

-- 2 · the live feed without the six tables nobody listens to
do $$ declare t text; begin
  foreach t in array array['attendance_punches', 'facility_bookings', 'invoices', 'labour_attendance', 'print_jobs', 'staff_attendance'] loop
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;
