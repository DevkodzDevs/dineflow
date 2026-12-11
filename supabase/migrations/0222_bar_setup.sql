-- 0222 · Bar setup: the pour sizes, and a brand added in one step (2026-12-11, the Bar module, T3).
--
-- The Bar screen (/bar, behind the `bar` add-on) sets a bar up and adds its brands, each through one function, so a brand is
-- never half made and the Bar's category and kitchen station are made once.
--
--   restaurants.bar_measures  the bar's pour sizes, [{name, ml}]; 30 ml and 60 ml until the owner or a manager saves their
--                             own. The table checks only that it is a list; bar_setup_save (and guard_restaurant_update, for
--                             a direct write) keep it to 1–8 sizes, a name of 1–20 characters unique ignoring case, and
--                             0 < ml ≤ 3,000 (two decimals). Readable by everyone of the property (the column SELECT grant
--                             0098 gives every setting); written by the owner or a manager; logged by audit_restaurant.
--
-- bar_setup_save(p_vat_rate, p_vat_tin, p_measures) → {bar_vat_rate, bar_measures, category_id}
--   The owner or a manager of the signed-in property, with the Bar add-on on. A null argument leaves that setting as it is.
--   The VAT rate and TIN stay the owner's (0221): anyone else who sends a value other than the saved one is refused. Rate
--   0–100 (two decimals); TIN trimmed and upper-cased as Settings keeps it, at most 30 characters (the column's own limit, 0221), blank = none. Every call
--   also makes sure of the Bar's kitchen station and category (_bar_category) and returns the category's id.
-- bar_add_brand(p) → the new dish's id. p = {name, kind, bottle_ml, bottle_cost?, vat_rate?, opening_bottles?,
--   sizes: [{name, ml, price}]}. The owner or a manager, Bar on. All of it, or nothing:
--     the bottle  a pantry line: unit ml, pack_qty = bottle_ml, liquor_kind = kind, pack_cost = bottle_cost, cost_per_unit =
--                 bottle_cost ÷ bottle_ml to the paisa (the Pantry values its stock by it; a measure's own cost comes from
--                 pack_cost, 0220), category 'beverage';
--     the drink   a dish in the Bar category (its station comes from the category): tax_class 'liquor', vat_rate as given
--                 (null = the bar's rate), priced at its smallest size, on sale, 5 minutes to serve, not offered online;
--     its recipe  one line: the smallest size's ml of the bottle;
--     its sizes   one menu_variants row a size, in the order given, the smallest the default, recipe_mult = ml ÷ the
--                 smallest ml (4 decimals): 30, 60 and 750 ml of a 30 ml recipe are ×1, ×2 and ×25;
--     its stock   opening_bottles × bottle_ml ml into stock_ledger as 'opening' — the row the Pantry's "Opening balance"
--                 writes (apply_ledger moves ingredients.current_stock, audit_stock logs it).
--   A name the pantry or the menu of this property already has (ignoring case, archived ones too) is refused.
--
-- _bar_category(rid) — the Bar station and category: a station already called "bar" in any case is reused as spelt, else
--   'Bar' is added to kds_stations; a category already called "Bar" (the active one first) is reused — switched on and routed
--   to that station — else one is made after the last. Never a second of either. Internal: only its two callers run it.
-- _bar_measures_clean(list) — the list as kept, or a plain refusal. _bar_text / _bar_num read a JSON value as trimmed text /
--   as a number (a numeric string too). All three are pure and run by the signed-in: guard_restaurant_update calls the first.
--
-- Both RPCs are SECURITY DEFINER with a pinned search_path and check the caller themselves; one property's calls wait on
-- each other (an advisory lock), so two at once cannot make two Bar categories or two brands of one name. Being definer they
-- pass the tables' RLS (tenant_all, and the Menu and Pantry module walls): the gate is the add-on and the role, and the rows
-- are only ever the caller's own property's (auth_restaurant_id(), never an argument). Every trigger still runs —
-- set_restaurant_id, _same_property, guard_menu_item_write and guard_restaurant_update (each lets an RPC through by its own
-- first line), apply_ledger, audit_stock, audit_restaurant. No new table, so no new policy.
--
-- Re-created with only these edits: guard_restaurant_update from its live body (pg_get_functiondef, 2026-12-11) — the owner
-- or a manager may write bar_measures, kept to the list above; audit_restaurant from 0221's body (0221 is not live yet) —
-- bar_measures watched. CREATE OR REPLACE keeps owner, grants, SECURITY DEFINER and the pinned search_path.
-- Apply after 0220 and 0221.


alter table public.restaurants add column if not exists bar_measures jsonb not null
  default '[{"name": "30 ml", "ml": 30}, {"name": "60 ml", "ml": 60}]'::jsonb;
alter table public.restaurants drop constraint if exists restaurants_bar_measures_check;
alter table public.restaurants add constraint restaurants_bar_measures_check check (jsonb_typeof(bar_measures) = 'array');
grant select (bar_measures) on public.restaurants to anon, authenticated;   -- 0098 built the column grant from the columns then present
comment on column public.restaurants.bar_measures is 'The bar''s pour sizes, [{name, ml}]: 1 to 8, kept by bar_setup_save; 30 ml and 60 ml until saved (0222).';

-- ───────── _bar_text, _bar_num: a JSON value as trimmed text, or as a number (new) ─────────
create or replace function public._bar_text(p jsonb)
 returns text
 language sql
 immutable
 set search_path to 'public'
as $function$
  select case when jsonb_typeof(p) = 'string' then regexp_replace(p #>> '{}', '^[[:space:]]+|[[:space:]]+$', '', 'g') end;
$function$;

create or replace function public._bar_num(p jsonb)
 returns numeric
 language sql
 immutable
 set search_path to 'public'
as $function$
  -- a JSON number, or a string that is one ("750", " 22.5 "); anything else is null
  select case jsonb_typeof(p)
    when 'number' then (p #>> '{}')::numeric
    when 'string' then case when _bar_text(p) ~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)$' then _bar_text(p)::numeric end
  end;
$function$;

-- ───────── _bar_measures_clean: the pour sizes as they are kept, or a plain refusal (new) ─────────
create or replace function public._bar_measures_clean(p_measures jsonb)
 returns jsonb
 language plpgsql
 immutable
 set search_path to 'public'
as $function$
-- 1 to 8 sizes, each {name, ml}: the name trimmed, 1 to 20 characters, unique ignoring case; ml a number above 0 and at most
-- 3,000, to two decimals. Only those two keys are kept, in the order given.
declare m jsonb; nm text; ml numeric; seen text[] := '{}'; kept jsonb := '[]';
begin
  if jsonb_typeof(p_measures) is distinct from 'array' then raise exception 'Add at least one measure.'; end if;
  if jsonb_array_length(p_measures) = 0 then raise exception 'Add at least one measure.'; end if;
  if jsonb_array_length(p_measures) > 8 then raise exception 'A bar has at most 8 measures.'; end if;
  for m in select x from jsonb_array_elements(p_measures) x loop
    nm := _bar_text(m -> 'name');
    if coalesce(nm, '') = '' then raise exception 'Every measure needs a name.'; end if;
    if length(nm) > 20 then raise exception 'A measure''s name is at most 20 characters: "%".', nm; end if;
    if lower(nm) = any(seen) then raise exception 'Two measures are called "%".', nm; end if;
    seen := seen || lower(nm);
    ml := round(_bar_num(m -> 'ml'), 2);
    if ml is null or ml <= 0 then raise exception 'Give "%" its ml — a number above 0.', nm; end if;
    if ml > 3000 then raise exception '"%" is more than 3,000 ml.', nm; end if;
    kept := kept || jsonb_build_array(jsonb_build_object('name', nm, 'ml', trim_scale(ml)));
  end loop;
  return kept;
end $function$;

-- ───────── _bar_category: the Bar's kitchen station and category, made once (new) ─────────
create or replace function public._bar_category(p_rid uuid)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
-- Run only by bar_setup_save and bar_add_brand, after their own checks, holding the property's bar lock.
declare v_st text; v_cid uuid; v_cst text; v_on boolean;
begin
  -- the station: one already called "bar" (any case) as it is spelt, else 'Bar' at the end of the list
  select u.s into v_st from restaurants r cross join lateral unnest(r.kds_stations) with ordinality u(s, i)
   where r.id = p_rid and lower(btrim(u.s)) = 'bar' order by u.i limit 1;
  if v_st is null then
    v_st := 'Bar';
    update restaurants set kds_stations = kds_stations || v_st where id = p_rid;
  end if;
  -- the category: one already called "Bar" (any case; the active one first), switched on and routed to the station,
  -- else a new one after the last
  select c.id, c.station, c.is_active into v_cid, v_cst, v_on from categories c
   where c.restaurant_id = p_rid and lower(btrim(c.name)) = 'bar'
   order by c.is_active desc, c.sort_order, c.id limit 1;
  if v_cid is null then
    insert into categories (restaurant_id, name, sort_order, is_active, station)
    values (p_rid, 'Bar', coalesce((select max(c.sort_order) + 1 from categories c where c.restaurant_id = p_rid), 0), true, v_st)
    returning id into v_cid;
  elsif v_cst is distinct from v_st or not v_on then
    update categories set station = v_st, is_active = true where id = v_cid;
  end if;
  return v_cid;
end $function$;

-- ───────── bar_setup_save: the bar's VAT (the owner's), its measures, and its category and station (new) ─────────
create or replace function public.bar_setup_save(p_vat_rate numeric, p_vat_tin text, p_measures jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  rid uuid := auth_restaurant_id(); me text := auth_role()::text;
  v_rate numeric := round(p_vat_rate, 2); v_tin text; v_ms jsonb; v_cid uuid; v_cur_rate numeric; v_cur_tin text;
begin
  if rid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if coalesce(me, '') not in ('owner', 'manager') then
    raise exception 'Only the owner or a manager sets the bar up.' using errcode = '42501';
  end if;
  if not has_feature('bar') then
    raise exception 'The Bar add-on is off for this property. Master control switches it on.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('bar:' || rid::text, 0));
  select r.bar_vat_rate, r.bar_vat_tin into v_cur_rate, v_cur_tin from restaurants r where r.id = rid for update;
  -- a TIN as Settings keeps it: trimmed, upper case; blank = none
  if p_vat_tin is not null then v_tin := nullif(upper(regexp_replace(p_vat_tin, '^[[:space:]]+|[[:space:]]+$', '', 'g')), ''); end if;
  -- the VAT rate and TIN are the owner's (0221): anyone else may send them only as they are saved
  if me <> 'owner' and ((v_rate is not null and v_rate is distinct from v_cur_rate)
                     or (p_vat_tin is not null and v_tin is distinct from v_cur_tin)) then
    raise exception 'Only the owner changes the bar''s VAT rate and TIN.' using errcode = '42501';
  end if;
  if v_rate is not null and not (v_rate >= 0 and v_rate <= 100) then raise exception 'The bar''s VAT rate is 0 to 100 %%.'; end if;
  if p_vat_tin is not null and v_tin is distinct from v_cur_tin and length(v_tin) > 30 then
    raise exception 'A VAT TIN is at most 30 characters.';
  end if;
  if p_measures is not null then v_ms := _bar_measures_clean(p_measures); end if;
  v_cid := _bar_category(rid);
  update restaurants r set bar_vat_rate = coalesce(v_rate, r.bar_vat_rate),
                           bar_vat_tin = case when p_vat_tin is null then r.bar_vat_tin else v_tin end,
                           bar_measures = coalesce(v_ms, r.bar_measures)
   where r.id = rid
     and (coalesce(v_rate, r.bar_vat_rate) is distinct from r.bar_vat_rate
       or (p_vat_tin is not null and v_tin is distinct from r.bar_vat_tin)
       or coalesce(v_ms, r.bar_measures) is distinct from r.bar_measures);
  select r.bar_vat_rate, r.bar_measures into v_rate, v_ms from restaurants r where r.id = rid;
  return jsonb_build_object('bar_vat_rate', v_rate, 'bar_measures', v_ms, 'category_id', v_cid);
end $function$;

-- ───────── bar_add_brand: a bottle, its drink, its recipe, its sizes and its opening stock, all or nothing (new) ─────────
create or replace function public.bar_add_brand(p jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  rid uuid := auth_restaurant_id(); me text := auth_role()::text;
  v_name text; v_kind text; v_bottle numeric; v_cost numeric; v_vat numeric; v_open numeric;
  z jsonb; zn text; zml numeric; zp numeric; v_sizes jsonb := '[]'; seen text[] := '{}'; k int := 0;
  v_base numeric; v_price numeric; v_def int; v_top numeric := 0;
  v_cat uuid; v_ing uuid; v_dish uuid; v_dup text;
begin
  if rid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if coalesce(me, '') not in ('owner', 'manager') then
    raise exception 'Only the owner or a manager adds a brand to the bar.' using errcode = '42501';
  end if;
  if not has_feature('bar') then
    raise exception 'The Bar add-on is off for this property. Master control switches it on.' using errcode = '42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Send the brand''s details.'; end if;

  v_name := _bar_text(p -> 'name');
  if coalesce(v_name, '') = '' then raise exception 'Enter the brand''s name.'; end if;
  if length(v_name) > 80 then raise exception 'A brand''s name is at most 80 characters.'; end if;
  v_kind := lower(_bar_text(p -> 'kind'));
  if v_kind is null or v_kind not in ('whisky', 'rum', 'vodka', 'gin', 'brandy', 'tequila', 'wine', 'beer', 'liqueur', 'other') then
    raise exception 'Choose what kind of drink it is: whisky, rum, vodka, gin, brandy, tequila, wine, beer, liqueur or other.';
  end if;
  v_bottle := round(_bar_num(p -> 'bottle_ml'), 2);
  if v_bottle is null or v_bottle <= 0 then raise exception 'Enter the bottle''s size in ml.'; end if;
  if v_bottle > 5000 then raise exception 'A bottle is at most 5,000 ml.'; end if;
  -- the three optional numbers: left out, null or blank is "not given"; anything else must be a number in range
  if coalesce(jsonb_typeof(p -> 'bottle_cost'), 'null') <> 'null' and _bar_text(p -> 'bottle_cost') is distinct from '' then
    v_cost := round(_bar_num(p -> 'bottle_cost'), 2);
    if v_cost is null or v_cost < 0 then raise exception 'A bottle''s cost is a number, 0 or more.'; end if;
    if v_cost >= 1e9 or v_cost / v_bottle >= 1e9 then raise exception 'That bottle cost is too large.'; end if;
  end if;
  if coalesce(jsonb_typeof(p -> 'vat_rate'), 'null') <> 'null' and _bar_text(p -> 'vat_rate') is distinct from '' then
    v_vat := round(_bar_num(p -> 'vat_rate'), 2);
    if v_vat is null or not (v_vat >= 0 and v_vat <= 100) then
      raise exception 'A brand''s VAT rate is 0 to 100 %% — leave it blank for the bar''s rate.';
    end if;
  end if;
  if coalesce(jsonb_typeof(p -> 'opening_bottles'), 'null') <> 'null' and _bar_text(p -> 'opening_bottles') is distinct from '' then
    v_open := round(_bar_num(p -> 'opening_bottles'), 3);
    if v_open is null or v_open < 0 then raise exception 'Opening stock is a number of bottles, 0 or more.'; end if;
    if v_open > 100000 then raise exception 'Opening stock is at most 1,00,000 bottles.'; end if;
  end if;

  -- the sizes: 1 to 8, names unique ignoring case, none bigger than the bottle; the smallest (the first of equals) is the
  -- recipe's measure, the dish's price and the default size
  if jsonb_typeof(p -> 'sizes') is distinct from 'array' then raise exception 'Price at least one size.'; end if;
  if jsonb_array_length(p -> 'sizes') = 0 then raise exception 'Price at least one size.'; end if;
  if jsonb_array_length(p -> 'sizes') > 8 then raise exception 'A brand has at most 8 sizes.'; end if;
  for z in select x from jsonb_array_elements(p -> 'sizes') x loop
    k := k + 1;
    zn := _bar_text(z -> 'name');
    if coalesce(zn, '') = '' then raise exception 'Every size needs a name.'; end if;
    if length(zn) > 20 then raise exception 'A size''s name is at most 20 characters: "%".', zn; end if;
    if lower(zn) = any(seen) then raise exception 'Two sizes are called "%".', zn; end if;
    seen := seen || lower(zn);
    zml := round(_bar_num(z -> 'ml'), 2);
    if zml is null or zml <= 0 then raise exception 'Give "%" its ml — a number above 0.', zn; end if;
    if zml > v_bottle then
      raise exception '"%" (% ml) is bigger than the bottle (% ml).', zn, trim_scale(zml), trim_scale(v_bottle);
    end if;
    zp := round(_bar_num(z -> 'price'), 2);
    if zp is null or zp < 0 then raise exception 'Give "%" a price — 0 or more.', zn; end if;
    if zp >= 1e9 then raise exception 'The price of "%" is too large.', zn; end if;
    v_sizes := v_sizes || jsonb_build_array(jsonb_build_object('name', zn, 'ml', zml, 'price', zp));
    if v_base is null or zml < v_base then v_base := zml; v_price := zp; v_def := k; end if;
    if zml > v_top then v_top := zml; end if;
  end loop;
  if v_top / v_base > 10000 then raise exception 'A size can be at most 10,000 times the smallest one.'; end if;

  -- one at a time per property: the name check and the inserts see each other
  perform pg_advisory_xact_lock(hashtextextended('bar:' || rid::text, 0));
  select format(case when m.is_active then 'The menu already has "%s". Give the brand another name.'
                     else 'The menu already has "%s" (archived). Bring it back in Menu, or give the brand another name.' end, m.name)
    into v_dup from menu_items m
   where m.restaurant_id = rid and lower(btrim(m.name)) = lower(v_name) order by m.is_active desc limit 1;
  if v_dup is null then
    select format(case when g.is_active then 'The pantry already has "%s". Give the brand another name.'
                       else 'The pantry already has "%s" (archived). Bring it back in Pantry, or give the brand another name.' end, g.name)
      into v_dup from ingredients g
     where g.restaurant_id = rid and lower(btrim(g.name)) = lower(v_name) order by g.is_active desc limit 1;
  end if;
  if v_dup is not null then raise exception '%', v_dup; end if;

  v_cat := _bar_category(rid);
  insert into ingredients (restaurant_id, name, unit, category, reorder_level, cost_per_unit, pack_qty, liquor_kind, pack_cost)
  values (rid, v_name, 'ml', 'beverage', 0, coalesce(round(v_cost / v_bottle, 2), 0), v_bottle, v_kind, v_cost)
  returning id into v_ing;
  insert into menu_items (restaurant_id, category_id, name, price, tax_class, vat_rate, is_available, prep_minutes, online_available)
  values (rid, v_cat, v_name, v_price, 'liquor', v_vat, true, 5, false)
  returning id into v_dish;
  insert into recipe_items (restaurant_id, menu_item_id, ingredient_id, qty) values (rid, v_dish, v_ing, v_base);
  insert into menu_variants (restaurant_id, menu_item_id, name, price, is_default, sort_order, recipe_mult)
  select rid, v_dish, t.s ->> 'name', (t.s ->> 'price')::numeric, t.o = v_def, (t.o - 1)::int, round((t.s ->> 'ml')::numeric / v_base, 4)
    from jsonb_array_elements(v_sizes) with ordinality t(s, o);
  if coalesce(v_open, 0) > 0 then
    -- the Pantry's "Opening balance" row (moveStock): apply_ledger adds it to current_stock, audit_stock logs it
    insert into stock_ledger (restaurant_id, ingredient_id, qty, reason, note, created_by)
    values (rid, v_ing, round(v_open * v_bottle, 3), 'opening',
            format('Opening stock, from the Bar: %s × %s ml', trim_scale(v_open), trim_scale(v_bottle)), auth.uid());
  end if;
  return v_dish;
end $function$;

revoke all on function public._bar_text(jsonb) from public, anon;
grant execute on function public._bar_text(jsonb) to authenticated, service_role;
revoke all on function public._bar_num(jsonb) from public, anon;
grant execute on function public._bar_num(jsonb) to authenticated, service_role;
revoke all on function public._bar_measures_clean(jsonb) from public, anon;
grant execute on function public._bar_measures_clean(jsonb) to authenticated, service_role;   -- guard_restaurant_update runs it as the caller
revoke all on function public._bar_category(uuid) from public, anon, authenticated;
revoke all on function public.bar_setup_save(numeric, text, jsonb) from public, anon;
grant execute on function public.bar_setup_save(numeric, text, jsonb) to authenticated;
revoke all on function public.bar_add_brand(jsonb) from public, anon;
grant execute on function public.bar_add_brand(jsonb) to authenticated;

-- ───────── guard_restaurant_update: the live body with the bar's measures the owner's or a manager's ─────────
CREATE OR REPLACE FUNCTION public.guard_restaurant_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  changed text[];
  r user_role := auth_role();
  -- set only by RPCs (Master control, the Box, sign-up): never through the API
  locked text[] := array['id','created_at','plan','trial_ends_at','membership','membership_plan',
    'membership_ends_at','enabled_modules','enabled_features','code','demo_expires_at','login_domain','box_token',
    'box_last_seen','runs_on_box','is_shadow','rating','rating_count','network_alias'];
  -- the Neighbours screen: anyone who can open it
  place text[] := array['district','pincode','lat','lng'];
  -- the Tax screen: owner, manager, supervisor
  tax text[] := array['gstin','legal_name','pan','gst_scheme','gst_state_code','gst_monthly',
    'fssai_no','ca_name','ca_firm','ca_membership_no','ca_email','ca_phone'];
  -- 0222 · the Bar's pour sizes: the owner or a manager, and only a list the Bar can use
  bar text[] := array['bar_measures'];
  k text;
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;   -- RPCs, service role
  select array_agg(key) into changed
    from jsonb_each(to_jsonb(new)) n
   where n.value is distinct from (to_jsonb(old) -> n.key);
  if changed is null then return new; end if;
  foreach k in array changed loop
    if k = any(locked) then
      raise exception '% can only be changed by DineFlow', k using errcode = '42501';
    elsif k = any(place) then
      null;
    elsif k = any(tax) then
      if r not in ('owner', 'manager', 'supervisor') then
        raise exception 'your role cannot change tax details' using errcode = '42501';
      end if;
    elsif k = any(bar) then
      if coalesce(r::text, '') not in ('owner', 'manager') then
        raise exception 'only the owner or a manager can change the bar''s measures' using errcode = '42501';
      end if;
      new.bar_measures := _bar_measures_clean(new.bar_measures);
    elsif r is distinct from 'owner' then
      raise exception 'only the owner can change the property''s settings' using errcode = '42501';
    end if;
  end loop;
  return new;
end $function$;

-- ───────── audit_restaurant: 0221's body with the bar's measures watched ─────────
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
    'enabled_modules','enabled_features','membership','membership_plan','membership_ends_at','booking_slug','is_listed','hk_inspect_required','manual_billing','bar_vat_rate','bar_vat_tin','bar_measures'];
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

notify pgrst, 'reload schema';
