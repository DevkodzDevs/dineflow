-- 0224 — the Bar's happy hour (the Bar's T6, 2026-12-12)
--
-- What was wrong: a bar could not sell drinks cheaper at set hours. The storefront's `happy_hour` offer kind (0015) changes no
-- price anywhere — every money path takes only flat_pct / flat_amount, an offer has no item scope, and liquor never reaches the
-- online paths (0221). A cashier typing a bill discount at 7 pm took it off the food too, and the VAT and the register then
-- disagreed with what was poured.
--
-- What it is now: the happy price is the REAL price of the line. A liquor line (order_items.vat_rate is set — 0221 pins it)
-- inserted while the property's happy hour is on is stored at the lower price, and the menu price it replaced is kept in the
-- new order_items.list_price. Everything that reads price_snapshot — the bill and its VAT base, the register's measures,
-- sales breakdown, menu engineering — sees what the guest was charged, with no bill-level discount involved.
--
--   restaurants.bar_happy_hour   null = off, else {"on": bool, "days": [isodow 1..7], "from": "HH:MM", "to": "HH:MM", "pct": n}
--                                — one window a week, India time; "to" before "from" runs past midnight (22:00 → 01:00 is
--                                Friday 22:00 to Saturday 01:00 when Friday is ticked). pct 1–90, two decimals. Liquor only.
--   order_items.list_price       the menu price a happy hour lowered (null on every other line)
--   _happy_hour_pct(rid, at)     the % off at that moment, 0 when off
--   zz_happy_hour                BEFORE INSERT on order_items, named to fire after order_item_manual, order_item_tax and
--                                trg_set_rid (same-event triggers fire by name), so it sees the manual mark, the pinned VAT rate and the
--                                property; zz_same_property still checks after it. A
--                                typed (manual) line keeps its typed price. The moment is the order's own time when the order
--                                was made in this same transaction (place_order: an order taken offline is priced at the time
--                                it was taken), else now() (Add items; an offline Add items synced later is priced at sync).
--   bar_happy_hour_save(jsonb)   the owner or a manager, the Bar add-on on; checks every field in plain words.
--   fence_order_items            the 0198 live body + list_price: the API cannot change it on a line either.
--
-- RLS: no new table. The new columns keep their tables' policies; restaurants gets the column SELECT grant (0098 built it
-- from the columns then present), as 0222 did for bar_measures.

alter table public.restaurants add column if not exists bar_happy_hour jsonb;
alter table public.restaurants drop constraint if exists restaurants_bar_happy_hour_check;
alter table public.restaurants add constraint restaurants_bar_happy_hour_check
  check (bar_happy_hour is null or jsonb_typeof(bar_happy_hour) = 'object');
grant select (bar_happy_hour) on public.restaurants to anon, authenticated;
comment on column public.restaurants.bar_happy_hour is
  'The bar''s happy hour: {on, days[isodow], from HH:MM, to HH:MM, pct}; liquor lines inserted in the window are stored at the lower price (0224).';

alter table public.order_items add column if not exists list_price numeric(12,2);
comment on column public.order_items.list_price is
  'The menu price a happy hour lowered (0224); price_snapshot is what the guest was charged. Null on every other line.';

-- ───────── _happy_hour_pct: the % off at a moment, 0 when there is none ─────────
create or replace function public._happy_hour_pct(p_rid uuid, p_at timestamptz)
returns numeric
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  h jsonb; loc timestamp; t time; dow int; prev int; f time; e time; pct numeric; days int[];
begin
  select r.bar_happy_hour into h from restaurants r where r.id = p_rid;
  if h is null or coalesce((h->>'on')::boolean, false) is not true then return 0; end if;
  begin
    f := (h->>'from')::time; e := (h->>'to')::time; pct := round((h->>'pct')::numeric, 2);
    select coalesce(array_agg(x::int), '{}') into days from jsonb_array_elements_text(coalesce(h->'days', '[]'::jsonb)) x;
  exception when others then return 0;   -- a setting that does not read is no happy hour, never a failed order
  end;
  if f is null or e is null or f = e or pct is null or pct <= 0 or pct > 90 then return 0; end if;
  loc := coalesce(p_at, now()) at time zone 'Asia/Kolkata';
  t := loc::time; dow := extract(isodow from loc)::int; prev := case when dow = 1 then 7 else dow - 1 end;
  if f < e then
    if dow = any(days) and t >= f and t < e then return pct; end if;
  else
    -- past midnight: the evening belongs to the ticked day, the small hours to the day before
    if (dow = any(days) and t >= f) or (prev = any(days) and t < e) then return pct; end if;
  end if;
  return 0;
end $function$;
revoke all on function public._happy_hour_pct(uuid, timestamptz) from public, anon;
grant execute on function public._happy_hour_pct(uuid, timestamptz) to authenticated, service_role;

-- ───────── the trigger: a liquor line in the window is stored at the happy price ─────────
create or replace function public._order_item_happy_hour()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare at timestamptz := now(); oc timestamptz; os timestamptz; pct numeric;
begin
  if new.vat_rate is null or coalesce(new.manual, false) or coalesce(new.price_snapshot, 0) <= 0 then return new; end if;
  -- the order's own time when it was made in this transaction (place_order stamps synced_at = now(), created_at = the time
  -- it was taken, offline included)
  select o.created_at, o.synced_at into oc, os from orders o where o.id = new.order_id;
  if os is not null and os = now() and oc is not null then at := oc; end if;
  pct := _happy_hour_pct(new.restaurant_id, at);
  if pct > 0 then
    new.list_price := new.price_snapshot;
    new.price_snapshot := round(new.price_snapshot * (100 - pct) / 100, 2);
  else
    new.list_price := null;
  end if;
  return new;
end $function$;
revoke all on function public._order_item_happy_hour() from public, anon, authenticated;
drop trigger if exists zz_happy_hour on public.order_items;
create trigger zz_happy_hour before insert on public.order_items
  for each row execute function public._order_item_happy_hour();

-- ───────── the 0150/0198 fence, live body + list_price ─────────
create or replace function public.fence_order_items()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if not _api_write() then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then raise exception 'dishes are added at the till' using errcode = '42501'; end if;
  if tg_op = 'DELETE' then raise exception 'a dish is cancelled at the till, with a reason' using errcode = '42501'; end if;
  if (new.price_snapshot, new.qty, new.name_snapshot, new.menu_item_id, new.variant_id, new.variant_name, new.addons, new.components, new.order_id, new.restaurant_id, new.manual, new.manual_by, new.list_price)
     is distinct from (old.price_snapshot, old.qty, old.name_snapshot, old.menu_item_id, old.variant_id, old.variant_name, old.addons, old.components, old.order_id, old.restaurant_id, old.manual, old.manual_by, old.list_price)
  then raise exception 'a dish''s price and quantity change at the till' using errcode = '42501'; end if;
  return new;
end $function$;

-- ───────── bar_happy_hour_save: the owner or a manager sets the window ─────────
create or replace function public.bar_happy_hour_save(p_setting jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  rid uuid := auth_restaurant_id(); me text := auth_role()::text;
  v_on boolean; v_days int[]; v_from time; v_to time; v_pct numeric; v_out jsonb; x text;
begin
  if rid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if coalesce(me, '') not in ('owner', 'manager') then
    raise exception 'Only the owner or a manager sets the happy hour.' using errcode = '42501';
  end if;
  if not has_feature('bar') then
    raise exception 'The Bar add-on is off for this property. Master control switches it on.' using errcode = '42501';
  end if;
  if p_setting is null or jsonb_typeof(p_setting) <> 'object' then raise exception 'Send the happy hour''s settings.'; end if;
  v_on := coalesce((p_setting->>'on')::boolean, false);
  perform pg_advisory_xact_lock(hashtextextended('bar:' || rid::text, 0));
  if not v_on then
    update restaurants set bar_happy_hour = case when bar_happy_hour is null then null else bar_happy_hour || '{"on": false}'::jsonb end
     where id = rid;
    select bar_happy_hour into v_out from restaurants where id = rid;
    return coalesce(v_out, '{"on": false}'::jsonb);
  end if;
  if jsonb_typeof(p_setting->'days') is distinct from 'array' or jsonb_array_length(p_setting->'days') = 0 then
    raise exception 'Tick at least one day.';
  end if;
  for x in select jsonb_array_elements_text(p_setting->'days') loop
    if x !~ '^[1-7]$' then raise exception 'A day is Monday (1) to Sunday (7).'; end if;
  end loop;
  select array_agg(distinct d::int order by d::int) into v_days from jsonb_array_elements_text(p_setting->'days') d;
  if coalesce(p_setting->>'from', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_setting->>'to', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'A time is HH:MM, 00:00 to 23:59.';
  end if;
  v_from := (p_setting->>'from')::time; v_to := (p_setting->>'to')::time;
  if v_from = v_to then raise exception 'The happy hour starts and ends at different times.'; end if;
  begin v_pct := round((p_setting->>'pct')::numeric, 2); exception when others then v_pct := null; end;
  if v_pct is null or v_pct < 1 or v_pct > 90 then raise exception 'The happy hour takes 1 to 90 %% off.'; end if;
  v_out := jsonb_build_object('on', true, 'days', to_jsonb(v_days), 'from', to_char(v_from, 'HH24:MI'), 'to', to_char(v_to, 'HH24:MI'), 'pct', v_pct);
  update restaurants set bar_happy_hour = v_out where id = rid;
  return v_out;
end $function$;
revoke all on function public.bar_happy_hour_save(jsonb) from public, anon;
grant execute on function public.bar_happy_hour_save(jsonb) to authenticated;

notify pgrst, 'reload schema';
