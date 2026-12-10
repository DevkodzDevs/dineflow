-- 0220 · Bar measures: a size draws its share of the recipe, and a bottle knows its price (2026-12-11, the Bar module, T1).
--
-- A bar sells one bottle in measures — a 30 ml peg, a 60 ml peg, the full bottle. In DineFlow the bottle is a pantry line
-- (`ingredients`: unit ml, pack_qty = the bottle's ml, brand — 0001/0003) and the drink is a dish whose sizes
-- (`menu_variants`, 0070) are the measures. Until now a size changed only the price: the recipe was drawn once per line
-- whatever size was sold, so a 60 ml peg took 30 ml off the shelf, and so did the full bottle.
--
--   menu_variants.recipe_mult — how many times the dish's recipe one of this size draws. Default 1, so every size sold
--                               today draws exactly what it drew before. A 30 ml recipe: 30 ml peg ×1, 60 ml ×2, bottle ×25.
--   ingredients.liquor_kind   — null = not liquor; else whisky, rum, vodka, gin, brandy, tequila, wine, beer, liqueur, other.
--   ingredients.pack_cost     — the price of one full pack (a bottle). A peg's cost is pack_cost × ml / pack_qty, with no
--                               per-ml rounding: cost_per_unit is numeric(12,2), and ₹2,000 / 750 ml = 2.67 × 750 = ₹2,002.50.
--
-- consume_recipe() — the dish's own recipe and a combo's parts are multiplied by the line's size's recipe_mult: the size
--   by the line's variant_id; a line from an accepted online order carries only the size's name (accept_online_order_for),
--   so that is matched next, within the same dish; else 1. Add-ons are not multiplied — an add-on draws its own amount
--   whatever the size. The cancel credit is unchanged: it gives back the ledger's own net for the line, so it always
--   returns exactly what the line drew.
-- _stock_short() — the stock block counts a line as qty × its size's recipe_mult portions of the recipe (a line that names no
--   size of a dish sold in sizes is the default size, as price_line prices it), and compares that with what the pantry
--   covers unrounded — menu_stock()'s rule without its floor(), so the last 375 ml on the shelf still sells a ×12.5 half
--   bottle of a 30 ml recipe. With no multiples (every dish today) it answers exactly what it answered before, message
--   included. A dish asked for in one size of a multiple other than 1 is counted, and named, in that size:
--   "Black Dog · 60 ml (12 left)".
-- _copy_menu() — sending a menu to an outlet copies a size's recipe_mult with it, under the same p_prices rule as its price.
--
-- Each function is re-created from its live body (pg_get_functiondef, 2026-12-11) with only these edits; CREATE OR REPLACE
-- keeps owner, grants, SECURITY DEFINER and the pinned search_path. No new table, so no new policy: menu_variants keeps
-- tenant_all + the Menu module wall (0098) — whoever may write a size's price may write its recipe_mult — and ingredients
-- keeps tenant_all + the Pantry/Scan wall (0209). Not changed here: kots_needs (the Kitchen's "this ticket needs") and
-- menu_stock (the till's "N left") still count one recipe a line.

alter table public.menu_variants add column if not exists recipe_mult numeric(10,4) not null default 1;
alter table public.menu_variants drop constraint if exists menu_variants_recipe_mult_check;
alter table public.menu_variants add constraint menu_variants_recipe_mult_check check (recipe_mult > 0);

alter table public.ingredients add column if not exists liquor_kind text;
alter table public.ingredients add column if not exists pack_cost numeric(12,2);
alter table public.ingredients drop constraint if exists ingredients_liquor_kind_check;
alter table public.ingredients add constraint ingredients_liquor_kind_check
  check (liquor_kind is null or liquor_kind in ('whisky', 'rum', 'vodka', 'gin', 'brandy', 'tequila', 'wine', 'beer', 'liqueur', 'other'));
alter table public.ingredients drop constraint if exists ingredients_pack_cost_check;
alter table public.ingredients add constraint ingredients_pack_cost_check check (pack_cost is null or pack_cost >= 0);

comment on column public.menu_variants.recipe_mult is 'How many times the dish''s recipe one of this size draws (0220): a 60 ml peg of a 30 ml recipe is 2.';
comment on column public.ingredients.liquor_kind is 'Null = not liquor; whisky, rum, vodka, gin, brandy, tequila, wine, beer, liqueur or other (0220).';
comment on column public.ingredients.pack_cost is 'The price of one full pack (a bottle), in rupees (0220): a measure costs pack_cost × its qty / pack_qty.';

-- ───────── consume_recipe: the live body (0092) with the size's multiple ─────────
CREATE OR REPLACE FUNCTION public.consume_recipe()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare mode text; net numeric; mult numeric;
begin
  if current_setting('dineflow.skip_consume', true) = 'on' then return new; end if;
  if new.menu_item_id is null then return new; end if;

  -- cancelled before the kitchen started it: whatever it drew goes back on the shelf
  if tg_op = 'UPDATE' and new.status = 'cancelled' and old.status = 'pending' then
    insert into stock_ledger(restaurant_id, ingredient_id, qty, reason, ref_type, ref_id, note, created_by)
    select l.restaurant_id, l.ingredient_id, -sum(l.qty), 'sale', 'order_item', new.id, 'cancelled before cooking', auth.uid()
    from stock_ledger l
    where l.ref_type = 'order_item' and l.ref_id = new.id and l.reason = 'sale'
    group by l.restaurant_id, l.ingredient_id
    having sum(l.qty) < 0;
    return new;
  end if;
  if new.status = 'cancelled' then return new; end if;

  select r.stock_draw into mode from restaurants r where r.id = new.restaurant_id;
  if coalesce(mode, 'ticket') = 'cook' then
    -- the 0055 rule: not before the kitchen starts, and not again once it has
    if new.status = 'pending' then return new; end if;
    if tg_op = 'UPDATE' and old.status in ('preparing', 'ready', 'served') then return new; end if;
  end if;
  -- 'ticket': any insert, and any status change of a line that has not drawn yet

  -- once only, whatever path led here: the net of what this line has drawn and been credited
  select coalesce(sum(l.qty), 0) into net from stock_ledger l
  where l.ref_type = 'order_item' and l.ref_id = new.id and l.reason = 'sale';
  if net < 0 then return new; end if;

  -- 0220: the size's share of the recipe (a 60 ml peg of a 30 ml recipe draws it twice) — by the line's size, else by the
  -- size's name within the dish (an accepted online order's line carries only the name), else once
  mult := coalesce(
    (select v.recipe_mult from menu_variants v where v.id = new.variant_id),
    (select v.recipe_mult from menu_variants v
      where new.variant_id is null and new.variant_name is not null and v.menu_item_id = new.menu_item_id and v.name = new.variant_name
      order by v.is_active desc, v.sort_order limit 1),
    1);

  insert into stock_ledger(restaurant_id, ingredient_id, qty, reason, ref_type, ref_id, created_by)
  select new.restaurant_id, r.ingredient_id, -1 * r.qty * new.qty * mult, 'sale', 'order_item', new.id, auth.uid()
  from recipe_items r where r.menu_item_id = new.menu_item_id;
  insert into stock_ledger(restaurant_id, ingredient_id, qty, reason, ref_type, ref_id, created_by)
  select new.restaurant_id, r.ingredient_id, -1 * r.qty * c.qty * new.qty * mult, 'sale', 'order_item', new.id, auth.uid()
  from combo_items c join recipe_items r on r.menu_item_id = c.menu_item_id where c.combo_id = new.menu_item_id;
  -- an add-on draws its own amount, whatever the size
  insert into stock_ledger(restaurant_id, ingredient_id, qty, reason, ref_type, ref_id, created_by)
  select new.restaurant_id, a.ingredient_id, -1 * a.ingredient_qty * new.qty, 'sale', 'order_item', new.id, auth.uid()
  from jsonb_array_elements(coalesce(new.addons, '[]'::jsonb)) e
  join addons a on a.id = nullif(e->>'id', '')::uuid
  where a.ingredient_id is not null and coalesce(a.ingredient_qty, 0) > 0;
  return new;
end $function$;

-- ───────── _stock_short: the live body (0137) with the size's multiple and the unrounded cover ─────────
CREATE OR REPLACE FUNCTION public._stock_short(p_items jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ms jsonb := menu_stock(); msg text;
begin
  with lines as (
    -- 0220: each line with the size it will be sold in — the one named, else the dish's default (price_line's rule)
    select (x->>'menu_item_id')::uuid as mid,
           greatest(1, round(coalesce(nullif(x->>'qty', '')::numeric, 1))::int) as qty,
           coalesce(v.id, d.id) as vid, coalesce(v.name, d.name) as vname, coalesce(v.recipe_mult, d.recipe_mult, 1) as mult
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x
    left join menu_variants v
      on v.id = nullif(x->>'variant_id', '')::uuid and v.menu_item_id = nullif(x->>'menu_item_id', '')::uuid
    left join lateral (
      select dv.id, dv.name, dv.recipe_mult from menu_variants dv
       where nullif(x->>'variant_id', '') is null and dv.menu_item_id = nullif(x->>'menu_item_id', '')::uuid and dv.is_active
       order by dv.is_default desc, dv.sort_order, dv.name limit 1) d on true
    where nullif(x->>'menu_item_id', '') is not null
  ),
  want as (
    -- portions of the recipe asked for; a dish asked for in one size of a multiple other than 1 is counted in that size
    select mid, sum(qty * mult) as need,
           case when count(distinct vid) = 1 and min(mult) <> 1 then min(mult) else 1 end as per,
           case when count(distinct vid) = 1 and min(mult) <> 1 then min(vname) end as vname
    from lines
    group by mid
  ),
  cover as (
    -- what the pantry covers, in portions of the recipe, unrounded: menu_stock()'s rule (the dish's own recipe, else a
    -- combo's parts that have one) without its floor()
    select w.mid, least(coalesce(
      (select min(greatest(0, i.current_stock / r.qty))
         from recipe_items r join ingredients i on i.id = r.ingredient_id
        where r.menu_item_id = w.mid and i.is_active and r.qty > 0),
      (select min(least(p.cover, 9999) / greatest(c.qty, 1))
         from combo_items c
         cross join lateral (
           select min(greatest(0, i.current_stock / r.qty)) as cover
             from recipe_items r join ingredients i on i.id = r.ingredient_id join menu_items pm on pm.id = r.menu_item_id
            where r.menu_item_id = c.menu_item_id and pm.is_active and i.is_active and r.qty > 0) p
        where c.combo_id = w.mid and p.cover is not null)
    ), 9999) as cover
    from want w
  )
  select string_agg(format('%s (%s left%s)', m.name || coalesce(' · ' || w.vname, ''), floor(c.cover / w.per)::int,
           case when jsonb_array_length(coalesce(ms->(w.mid::text)->'short', '[]'::jsonb)) > 0
                then ' — ' || (ms->(w.mid::text)->'short'->0->>'name') || ' is out' else '' end), ', ' order by m.name)
    into msg
  from want w join menu_items m on m.id = w.mid join cover c on c.mid = w.mid
  where ms ? (w.mid::text) and w.need > c.cover;
  return msg;
end $function$;

-- ───────── _copy_menu: the live body (0109) — a size's recipe_mult goes with it ─────────
CREATE OR REPLACE FUNCTION public._copy_menu(p_from uuid, p_to uuid, p_prices boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c record; m record; v record; g record; a record; tc uuid; tm uuid; tg uuid; nc int := 0; na int := 0; nu int := 0; nv int := 0; ng int := 0; nad int := 0;
begin
  for c in select * from categories where restaurant_id = p_from order by sort_order loop
    select id into tc from categories where restaurant_id = p_to and lower(name) = lower(c.name) limit 1;
    if tc is null then
      insert into categories (restaurant_id, name, sort_order, is_active, station) values (p_to, c.name, c.sort_order, c.is_active, c.station) returning id into tc;
      nc := nc + 1;
    end if;
    for m in select * from menu_items where restaurant_id = p_from and category_id = c.id and coalesce(is_active, true) loop
      select id into tm from menu_items where restaurant_id = p_to and lower(name) = lower(m.name) limit 1;
      if tm is null then
        insert into menu_items (restaurant_id, category_id, name, description, price, is_veg, is_available, prep_minutes, image_url, is_active, station, is_combo, image_credit, image_source)
        values (p_to, tc, m.name, m.description, m.price, m.is_veg, m.is_available, m.prep_minutes, m.image_url, true, m.station, m.is_combo, m.image_credit, m.image_source)
        returning id into tm;
        na := na + 1;
      else
        update menu_items set category_id = tc, description = m.description, is_veg = m.is_veg, image_url = coalesce(m.image_url, image_url),
               image_credit = coalesce(m.image_credit, image_credit), image_source = coalesce(m.image_source, image_source),
               prep_minutes = m.prep_minutes, station = m.station, is_combo = m.is_combo, is_active = true,
               price = case when p_prices then m.price else price end
         where id = tm;
        nu := nu + 1;
      end if;
      -- 0220: a size's recipe_mult goes with it, under the same p_prices rule as its price
      for v in select * from menu_variants where menu_item_id = m.id and coalesce(is_active, true) loop
        if exists (select 1 from menu_variants where menu_item_id = tm and lower(name) = lower(v.name)) then
          if p_prices then update menu_variants set price = v.price, is_default = v.is_default, sort_order = v.sort_order, recipe_mult = v.recipe_mult, is_active = true where menu_item_id = tm and lower(name) = lower(v.name); end if;
        else
          insert into menu_variants (restaurant_id, menu_item_id, name, price, is_default, sort_order, recipe_mult, is_active) values (p_to, tm, v.name, v.price, v.is_default, v.sort_order, v.recipe_mult, true);
          nv := nv + 1;
        end if;
      end loop;
    end loop;
  end loop;
  -- add-on groups and their add-ons, by name; the target's stock links (ingredients) are its own and are not copied
  for g in select * from addon_groups where restaurant_id = p_from and coalesce(is_active, true) loop
    select id into tg from addon_groups where restaurant_id = p_to and lower(name) = lower(g.name) limit 1;
    if tg is null then
      insert into addon_groups (restaurant_id, name, min_select, max_select, sort_order, is_active) values (p_to, g.name, g.min_select, g.max_select, g.sort_order, true) returning id into tg;
      ng := ng + 1;
    else
      update addon_groups set min_select = g.min_select, max_select = g.max_select, sort_order = g.sort_order, is_active = true where id = tg;
    end if;
    for a in select * from addons where group_id = g.id and coalesce(is_active, true) loop
      if exists (select 1 from addons where group_id = tg and lower(name) = lower(a.name)) then
        update addons set is_veg = a.is_veg, sort_order = a.sort_order, is_active = true, price = case when p_prices then a.price else price end where group_id = tg and lower(name) = lower(a.name);
      else
        insert into addons (restaurant_id, group_id, name, price, is_veg, is_available, sort_order, is_active) values (p_to, tg, a.name, a.price, a.is_veg, a.is_available, a.sort_order, true);
        nad := nad + 1;
      end if;
    end loop;
    -- which dishes use the group, matched by the dish's name
    insert into menu_item_addon_groups (restaurant_id, menu_item_id, group_id)
    select p_to, tmi.id, tg from menu_item_addon_groups l join menu_items smi on smi.id = l.menu_item_id
      join menu_items tmi on tmi.restaurant_id = p_to and lower(tmi.name) = lower(smi.name)
     where l.group_id = g.id
       and not exists (select 1 from menu_item_addon_groups x where x.menu_item_id = tmi.id and x.group_id = tg);
  end loop;
  -- combo parts, by the combo's and the part's names
  insert into combo_items (restaurant_id, combo_id, menu_item_id, qty)
  select p_to, tc2.id, tp.id, ci.qty
    from combo_items ci join menu_items sc on sc.id = ci.combo_id join menu_items sp on sp.id = ci.menu_item_id
    join menu_items tc2 on tc2.restaurant_id = p_to and lower(tc2.name) = lower(sc.name)
    join menu_items tp on tp.restaurant_id = p_to and lower(tp.name) = lower(sp.name)
   where ci.restaurant_id = p_from
     and not exists (select 1 from combo_items x where x.combo_id = tc2.id and x.menu_item_id = tp.id);
  return jsonb_build_object('categories', nc, 'added', na, 'updated', nu, 'sizes', nv, 'addon_groups', ng, 'addons', nad);
end $function$;
