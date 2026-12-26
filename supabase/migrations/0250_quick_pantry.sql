-- 0250 · Smart Pantry, step 1 (the owner, 2026-12-27): the whole pantry is added in one go, and a wrong entry is undone in one tap.
--
-- Was: an item was typed on one form and its stock on a second, one at a time — two hundred forms for a hundred items.
-- Now: pantry_add() takes a list — new items with their opening stock ("what I have"), or goods that arrived as one purchase
-- — in one transaction, matched by name so nothing is added twice, and safe to send again (offline, a lost answer).
-- pantry_receive() is po_receive() that can be sent twice and undone. pantry_undo() puts either back with opposite rows: the
-- stock history keeps both, nothing is erased. Every change of stock is still a stock_ledger row.
--
-- ingredients.track: 'exact' (kilos) or 'level' — salt, turmeric: Full / Half / Empty against full_qty. A 'level' item's number
-- is a guess, so it never refuses a dish and is left out of the leak finder. reorder_auto: the low level is the app's to learn.
alter table public.ingredients add column if not exists track text not null default 'exact';
alter table public.ingredients add column if not exists full_qty numeric;
alter table public.ingredients add column if not exists reorder_auto boolean not null default false;
alter table public.ingredients add column if not exists shelf_days integer;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ingredients_track_check') then
    alter table public.ingredients add constraint ingredients_track_check check (track in ('exact', 'level'));
    alter table public.ingredients add constraint ingredients_full_qty_check check (full_qty is null or full_qty > 0);
    alter table public.ingredients add constraint ingredients_shelf_days_check check (shelf_days is null or shelf_days between 1 and 3650);
  end if;
end $$;
-- an item nobody ever gave a low level has none to protect
update public.ingredients set reorder_auto = true where reorder_level = 0 and not reorder_auto and liquor_kind is null;
alter table public.purchases add column if not exists undone_at timestamptz;
-- what the supplier said they can send (0253's link); a delivery takes these before what was asked
alter table public.purchase_order_items add column if not exists offer_qty numeric check (offer_qty is null or offer_qty >= 0);
alter table public.purchase_order_items add column if not exists offer_cost numeric check (offer_cost is null or offer_cost >= 0);

create table if not exists public.pantry_batches (
  id uuid primary key, restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  kind text not null check (kind in ('have', 'came', 'order')),
  purchase_id uuid references public.purchases(id) on delete set null,
  po_id uuid references public.purchase_orders(id) on delete set null,
  made uuid[] not null default '{}',            -- items this list created
  moved jsonb not null default '[]',            -- [{id, d}] stock moved outside a purchase
  costs jsonb not null default '[]',            -- [{id, c}] the prices before it
  created_by uuid, created_at timestamptz not null default now(), undone_at timestamptz);
create index if not exists pantry_batches_rid_idx on public.pantry_batches (restaurant_id, created_at desc);
create index if not exists pantry_batches_purchase_fk_idx on public.pantry_batches (purchase_id);
create index if not exists pantry_batches_po_fk_idx on public.pantry_batches (po_id);
alter table public.pantry_batches enable row level security;
drop policy if exists pantry_batches_read on public.pantry_batches;
create policy pantry_batches_read on public.pantry_batches for select to authenticated using (restaurant_id = (select auth_restaurant_id()));
revoke all on public.pantry_batches from anon, authenticated;
grant select on public.pantry_batches to authenticated;

create or replace function public.pantry_add(p_id uuid, p_mode text, p_lines jsonb, p_supplier text default null, p_supplier_id uuid default null,
  p_invoice text default null, p_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare
  rid uuid := auth_restaurant_id(); at timestamptz; l jsonb; ing ingredients; nm text; q numeric; c numeric; was numeric; now_ numeric;
  made uuid[] := '{}'; moved jsonb := '[]'; costs jsonb := '[]'; counts int := 0; pur uuid; tot numeric := 0; old pantry_batches; sup text;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if not has_module('inventory') then raise exception 'you do not have the pantry section' using errcode = '42501'; end if;
  if p_id is null then raise exception 'this list has no id'; end if;
  if p_mode not in ('have', 'came') then raise exception 'have or came'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one item.'; end if;
  if jsonb_array_length(p_lines) > 300 then raise exception 'That is more than 300 items. Add them in two lists.'; end if;
  -- one list at a time per property: two phones adding "Onion" together make one Onion
  perform pg_advisory_xact_lock(hashtextextended('pantry:' || rid::text, 0));
  select * into old from pantry_batches where id = p_id;
  if found then
    if old.restaurant_id <> rid then raise exception 'not your list' using errcode = '42501'; end if;
    return jsonb_build_object('id', old.id, 'made', cardinality(old.made), 'lines', jsonb_array_length(p_lines), 'again', true);
  end if;
  at := _offline_at(p_at, p_id);
  if p_mode = 'came' then
    if p_supplier_id is not null then
      select name into sup from suppliers where id = p_supplier_id and restaurant_id = rid;
      if not found then raise exception 'supplier not found'; end if;
    end if;
    insert into purchases(restaurant_id, supplier, supplier_id, invoice_no, total, purchased_at, created_by)
      values (rid, coalesce(sup, nullif(left(btrim(p_supplier), 80), '')), p_supplier_id, nullif(left(btrim(p_invoice), 40), ''), 0, (at at time zone 'Asia/Kolkata')::date, auth.uid())
      returning id into pur;
  end if;
  for l in select x from jsonb_array_elements(p_lines) x loop
    q := round(nullif(l->>'qty', '')::numeric, 3); c := coalesce(nullif(l->>'cost', '')::numeric, 0); nm := btrim(regexp_replace(coalesce(l->>'name', ''), '\s+', ' ', 'g'));
    if q is not null and not (q >= 0 and q < 1e8) then raise exception 'The amount of % is not right.', coalesce(nullif(nm, ''), 'an item'); end if;
    if not (c >= 0 and c < 1e8) then raise exception 'The price of % is not right.', coalesce(nullif(nm, ''), 'an item'); end if;
    ing := null;
    if nullif(l->>'ingredient_id', '') is not null then
      select * into ing from ingredients where id = (l->>'ingredient_id')::uuid and restaurant_id = rid;
      if not found then raise exception 'ingredient not found'; end if;
    else
      if nm = '' then raise exception 'Every new item needs a name.'; end if;
      if length(nm) > 80 then raise exception 'A name is at most 80 letters.'; end if;
      select * into ing from ingredients where restaurant_id = rid and lower(btrim(name)) = lower(nm) order by is_active desc limit 1;
      -- the same name in another unit: a kilo is a thousand grams; anything else cannot be turned
      if ing.id is not null and ing.unit::text <> coalesce(l->>'unit', ing.unit::text) then
        if (ing.unit::text, l->>'unit') in (('g', 'kg'), ('ml', 'l')) then q := q * 1000; c := c / 1000;
        elsif (ing.unit::text, l->>'unit') in (('kg', 'g'), ('l', 'ml')) then q := q / 1000; c := c * 1000;
        else raise exception '% is kept in % here.', ing.name, ing.unit; end if;
      end if;
    end if;
    if ing.liquor_kind is not null and p_mode = 'have' then raise exception 'Bottles are counted in Bar → Count.' using errcode = '42501'; end if;
    if ing.id is null then
      insert into ingredients(restaurant_id, name, unit, category, reorder_level, cost_per_unit, pack_qty, track, full_qty, reorder_auto, shelf_days)
        values (rid, nm, (l->>'unit')::stock_unit, coalesce(nullif(l->>'category', ''), 'other'), greatest(0, coalesce(nullif(l->>'low', '')::numeric, 0)), round(c, 2),
                nullif(nullif(l->>'pack_qty', '')::numeric, 0), coalesce(nullif(l->>'track', ''), 'exact'), nullif(nullif(l->>'full', '')::numeric, 0), true, nullif(l->>'shelf', '')::integer)
        returning * into ing;
      made := made || ing.id;
    else
      if not ing.is_active then update ingredients set is_active = true where id = ing.id; end if;
      if ing.pack_qty is null and nullif(l->>'pack_qty', '')::numeric > 0 then update ingredients set pack_qty = (l->>'pack_qty')::numeric where id = ing.id; end if;
      if c > 0 then
        costs := costs || jsonb_build_object('id', ing.id, 'c', ing.cost_per_unit);
        if p_mode = 'have' and coalesce(ing.cost_per_unit, 0) = 0 then update ingredients set cost_per_unit = round(c, 2) where id = ing.id; end if;
      end if;
    end if;
    if p_mode = 'came' then
      if coalesce(q, 0) > 0 then
        insert into purchase_items(restaurant_id, purchase_id, ingredient_id, qty, unit_cost) values (rid, pur, ing.id, q, round(c, 2));
        tot := tot + round(q * c, 2); counts := counts + 1;
      end if;
    elsif q is not null then
      if ing.id = any(made) then
        if q > 0 then
          insert into stock_ledger(restaurant_id, ingredient_id, qty, reason, ref_type, ref_id, created_by, created_at) values (rid, ing.id, q, 'opening', 'pantry_add', p_id, auth.uid(), at);
          moved := moved || jsonb_build_object('id', ing.id, 'd', q);
        end if;
      elsif (l->>'plus')::boolean then                                   -- "add 25 kg" to what is there, not "there is 25 kg"
        if q > 0 then
          insert into stock_ledger(restaurant_id, ingredient_id, qty, reason, ref_type, ref_id, created_by, created_at) values (rid, ing.id, q, 'adjustment', 'pantry_add', p_id, auth.uid(), at);
          moved := moved || jsonb_build_object('id', ing.id, 'd', q);
        end if;
      else
        select current_stock into was from ingredients where id = ing.id;
        perform stock_count(jsonb_build_array(jsonb_build_object('ingredient_id', ing.id, 'counted', q)), p_at);
        select current_stock into now_ from ingredients where id = ing.id;
        moved := moved || jsonb_build_object('id', ing.id, 'd', now_ - was);
      end if;
      counts := counts + 1;
    end if;
  end loop;
  if p_mode = 'came' then
    if counts = 0 then raise exception 'Say how much came.'; end if;
    update purchases set total = tot where id = pur;
  end if;
  insert into pantry_batches(id, restaurant_id, kind, purchase_id, made, moved, costs, created_by) values (p_id, rid, p_mode, pur, made, moved, costs, auth.uid());
  return jsonb_build_object('id', p_id, 'made', cardinality(made), 'lines', jsonb_array_length(p_lines), 'total', tot);
end $f$;

-- Everything on an order came (or what did): po_receive, once however often it is sent, and it can be undone.
create or replace function public.pantry_receive(p_id uuid, p_po uuid, p_lines jsonb default null, p_invoice text default null, p_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare rid uuid := auth_restaurant_id(); old pantry_batches; costs jsonb; pur uuid; ln jsonb := p_lines;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if p_id is null then raise exception 'this delivery has no id'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pantry:' || rid::text, 0));
  select * into old from pantry_batches where id = p_id;
  if found then
    if old.restaurant_id <> rid then raise exception 'not your delivery' using errcode = '42501'; end if;
    return jsonb_build_object('id', old.id, 'again', true);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'c', i.cost_per_unit)), '[]') into costs
    from purchase_order_items l join ingredients i on i.id = l.ingredient_id where l.po_id = p_po and l.restaurant_id = rid;
  if ln is null then
    select jsonb_agg(jsonb_build_object('id', l.id, 'received_qty', coalesce(l.offer_qty, l.qty), 'unit_cost', coalesce(l.offer_cost, l.unit_cost))) into ln from purchase_order_items l where l.po_id = p_po and l.restaurant_id = rid;
  end if;
  pur := po_receive(p_po, coalesce(ln, '[]'), p_invoice, (_offline_at(p_at, p_id) at time zone 'Asia/Kolkata')::date);
  insert into pantry_batches(id, restaurant_id, kind, purchase_id, po_id, costs, created_by) values (p_id, rid, 'order', pur, p_po, costs, auth.uid());
  return jsonb_build_object('id', p_id, 'purchase', pur);
end $f$;

create or replace function public.pantry_undo(p_id uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare rid uuid := auth_restaurant_id(); b pantry_batches; rev uuid; m jsonb; gone int := 0;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if not has_module('inventory') then raise exception 'you do not have the pantry section' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pantry:' || rid::text, 0));
  select * into b from pantry_batches where id = p_id and restaurant_id = rid for update;
  if not found then raise exception 'There is nothing to undo.'; end if;
  if b.undone_at is not null then return jsonb_build_object('ok', true, 'again', true); end if;
  if b.created_by is distinct from auth.uid() and auth_role() not in ('owner', 'manager') then raise exception 'Only the person who added it, the owner or a manager can undo it.' using errcode = '42501'; end if;
  if b.created_at < now() - interval '24 hours' then raise exception 'That was more than a day ago. Correct the amount instead.'; end if;
  if b.purchase_id is not null then
    insert into purchases(restaurant_id, supplier, supplier_id, invoice_no, total, purchased_at, created_by, undone_at)
      select rid, supplier, supplier_id, 'Undo' || coalesce(' ' || invoice_no, ''), -total, purchased_at, auth.uid(), now() from purchases where id = b.purchase_id returning id into rev;
    insert into purchase_items(restaurant_id, purchase_id, ingredient_id, qty, unit_cost)
      select rid, rev, ingredient_id, -qty, unit_cost from purchase_items where purchase_id = b.purchase_id;
    update purchases set undone_at = now() where id = b.purchase_id;
  end if;
  for m in select x from jsonb_array_elements(b.moved) x loop
    if (m->>'d')::numeric <> 0 then
      insert into stock_ledger(restaurant_id, ingredient_id, qty, reason, ref_type, ref_id, note, created_by)
        values (rid, (m->>'id')::uuid, -(m->>'d')::numeric, 'adjustment', 'undo', b.id, 'undone', auth.uid());
    end if;
  end loop;
  update ingredients i set cost_per_unit = (x->>'c')::numeric from jsonb_array_elements(b.costs) x where i.id = (x->>'id')::uuid and i.restaurant_id = rid;
  if b.po_id is not null then
    update purchase_order_items set received_qty = null where po_id = b.po_id;
    update purchase_orders set status = 'sent', received_at = null, purchase_id = null where id = b.po_id and restaurant_id = rid and status = 'received';
  end if;
  -- an item this list made, that nothing has used since, leaves with it
  update ingredients i set is_active = false where i.id = any(b.made) and i.restaurant_id = rid
    and not exists (select 1 from recipe_items r where r.ingredient_id = i.id)
    and not exists (select 1 from stock_ledger l where l.ingredient_id = i.id and l.ref_id is distinct from b.id and l.ref_id is distinct from b.purchase_id and l.ref_id is distinct from rev);
  get diagnostics gone = row_count;
  update pantry_batches set undone_at = now() where id = b.id;
  return jsonb_build_object('ok', true, 'gone', gone);
end $f$;

revoke all on function public.pantry_add(uuid, text, jsonb, text, uuid, text, timestamptz) from public, anon;
grant execute on function public.pantry_add(uuid, text, jsonb, text, uuid, text, timestamptz) to authenticated, service_role;
revoke all on function public.pantry_receive(uuid, uuid, jsonb, text, timestamptz) from public, anon;
grant execute on function public.pantry_receive(uuid, uuid, jsonb, text, timestamptz) to authenticated, service_role;
revoke all on function public.pantry_undo(uuid) from public, anon;
grant execute on function public.pantry_undo(uuid) to authenticated, service_role;

-- A Full / Half / Empty item never refuses a dish: its number is a guess. The two functions as they were, with that one condition.
create or replace FUNCTION public.menu_stock()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with per_ingredient as (
    select r.menu_item_id,
           i.name, i.unit, r.qty as per_portion, i.current_stock,
           greatest(0, floor(i.current_stock / r.qty)) as portions
    from recipe_items r
    join ingredients i on i.id = r.ingredient_id
    join menu_items m on m.id = r.menu_item_id
    where m.restaurant_id = auth_restaurant_id()
      and m.is_active
      and i.is_active and i.track = 'exact'
      and r.qty > 0
  ),
  per_dish as (
    select menu_item_id,
           least(min(portions), 9999)::int as portions,
           coalesce(
             jsonb_agg(jsonb_build_object('name', name, 'unit', unit, 'per', per_portion, 'stock', current_stock)
                       order by current_stock / per_portion)
               filter (where portions < 1),
             '[]'::jsonb) as short
    from per_ingredient
    group by menu_item_id
  ),
  combos as (
    -- parts with no recipe say nothing, so they do not count
    select c.combo_id as menu_item_id, least(min(floor(pd.portions / greatest(c.qty, 1))), 9999)::int as portions
    from combo_items c
    join per_dish pd on pd.menu_item_id = c.menu_item_id
    join menu_items m on m.id = c.combo_id
    where m.restaurant_id = auth_restaurant_id() and m.is_active
    group by c.combo_id
  )
  select coalesce(jsonb_object_agg(x.menu_item_id::text, jsonb_build_object('portions', x.portions, 'short', x.short)), '{}'::jsonb)
  from (
    select menu_item_id, portions, short from per_dish
    union all
    select menu_item_id, portions, '[]'::jsonb from combos where menu_item_id not in (select menu_item_id from per_dish)
  ) x;
$function$;

create or replace FUNCTION public._stock_short(p_items jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ms jsonb; msg text;
begin
  -- 0248: is anything short at all? Only this ticket's dishes are looked at; nearly every order ends here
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
        where r.menu_item_id = w.mid and i.is_active and i.track = 'exact' and r.qty > 0),
      (select min(least(p.cover, 9999) / greatest(c.qty, 1))
         from combo_items c
         cross join lateral (
           select min(greatest(0, i.current_stock / r.qty)) as cover
             from recipe_items r join ingredients i on i.id = r.ingredient_id join menu_items pm on pm.id = r.menu_item_id
            where r.menu_item_id = c.menu_item_id and pm.is_active and i.is_active and i.track = 'exact' and r.qty > 0) p
        where c.combo_id = w.mid and p.cover is not null)
    ), 9999) as cover
    from want w
  )
  select 'short' into msg from want w join cover c on c.mid = w.mid where w.need > c.cover limit 1;
  if msg is null then return null; end if;
  msg := null; ms := menu_stock();   -- something is: the menu's count words the refusal, as before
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
        where r.menu_item_id = w.mid and i.is_active and i.track = 'exact' and r.qty > 0),
      (select min(least(p.cover, 9999) / greatest(c.qty, 1))
         from combo_items c
         cross join lateral (
           select min(greatest(0, i.current_stock / r.qty)) as cover
             from recipe_items r join ingredients i on i.id = r.ingredient_id join menu_items pm on pm.id = r.menu_item_id
            where r.menu_item_id = c.menu_item_id and pm.is_active and i.is_active and i.track = 'exact' and r.qty > 0) p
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

-- …and it is not a leak. An undone purchase is no price and no supplier to go back to.
create or replace FUNCTION public.leak_report(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); out jsonb;
begin
  with last_count as (
    select l.ingredient_id, max(l.created_at) as at
    from stock_ledger l where l.restaurant_id = rid and l.reason = 'adjustment' and l.ref_type = 'count' group by l.ingredient_id
  ),
  win as (
    select i.id as ingredient_id, coalesce(lc.at, now() - (p_days || ' days')::interval) as since
    from ingredients i left join last_count lc on lc.ingredient_id = i.id where i.restaurant_id = rid and i.is_active and i.track = 'exact'
  ),
  moves as (
    select w.ingredient_id,
      sum(l.qty) filter (where l.reason = 'purchase') as bought,
      -sum(l.qty) filter (where l.reason = 'sale') as used_by_recipes,
      -sum(l.qty) filter (where l.reason = 'wastage') as wasted,
      sum(l.qty) filter (where l.reason = 'adjustment' and coalesce(l.ref_type, '') <> 'count') as adjusted,
      sum(l.qty) filter (where l.reason = 'adjustment' and l.ref_type = 'count') as count_gap,
      count(*) filter (where l.reason = 'adjustment' and l.ref_type = 'count') as counts
    from win w join stock_ledger l on l.ingredient_id = w.ingredient_id and l.created_at > w.since - interval '1 second'
    where l.restaurant_id = rid group by w.ingredient_id
  ),
  rows_ as (
    select i.name, i.unit, i.cost_per_unit, i.current_stock, w.since,
      coalesce(m.bought, 0) as bought, coalesce(m.used_by_recipes, 0) as used, coalesce(m.wasted, 0) as wasted, coalesce(m.adjusted, 0) as adjusted,
      -- the unexplained gap: a count told us stock was lower (negative count_gap) than the recipes predicted
      coalesce(m.count_gap, 0) as gap_qty,
      round(coalesce(m.count_gap, 0) * i.cost_per_unit, 0) as gap_value,
      coalesce(m.counts, 0) as counts
    from ingredients i join win w on w.ingredient_id = i.id left join moves m on m.ingredient_id = i.id
    where i.restaurant_id = rid and i.is_active and i.track = 'exact'
  )
  select jsonb_build_object(
    'since_days', p_days,
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'unit', unit, 'bought', round(bought, 2), 'used', round(used, 2), 'wasted', round(wasted, 2), 'gap_qty', round(gap_qty, 2), 'gap_value', gap_value, 'gap_pct', case when used > 0 then round(-gap_qty / used * 100, 1) else null end, 'counted', counts > 0, 'since', since) order by gap_value asc, name) from rows_), '[]'),
    'lost_value', coalesce((select -sum(gap_value) from rows_ where gap_value < 0), 0),
    'found_value', coalesce((select sum(gap_value) from rows_ where gap_value > 0), 0),
    'worst', (select name from rows_ order by gap_value asc limit 1),
    'uncounted', (select count(*) from rows_ where counts = 0),
    'logged_wastage_value', coalesce((select round(sum(wasted * cost_per_unit), 0) from rows_), 0))
  into out;
  return out;
end $function$;

create or replace FUNCTION public.po_suggest()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'ingredient_id', i.id, 'name', i.name, 'unit', i.unit, 'stock', i.current_stock, 'reorder_level', i.reorder_level,
    -- bring it up to twice the reorder level, and never ask for a sliver
    'qty', greatest(round(i.reorder_level * 2 - i.current_stock, 3), case when i.unit = 'pcs' then 1 else 0.5 end),
    'unit_cost', coalesce(lp.unit_cost, i.cost_per_unit),
    'supplier_id', lp.supplier_id, 'supplier', coalesce(s.name, lp.supplier)
  ) order by i.name), '[]'::jsonb)
  from ingredients i
  left join lateral (
    select pi.unit_cost, p.supplier_id, p.supplier from purchase_items pi join purchases p on p.id = pi.purchase_id
    where pi.ingredient_id = i.id and p.undone_at is null order by p.purchased_at desc, p.created_at desc limit 1
  ) lp on true
  left join suppliers s on s.id = lp.supplier_id
  where i.restaurant_id = auth_restaurant_id() and i.is_active and i.current_stock <= i.reorder_level
$function$;

create or replace FUNCTION public.ingredient_prices(p_ingredient_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with h as (
    select p.purchased_at, coalesce(s.name, p.supplier) as supplier, p.supplier_id, pi.qty, pi.unit_cost, p.invoice_no
    from purchase_items pi join purchases p on p.id = pi.purchase_id left join suppliers s on s.id = p.supplier_id
    where pi.ingredient_id = p_ingredient_id and pi.restaurant_id = auth_restaurant_id() and pi.unit_cost > 0 and p.undone_at is null
    order by p.purchased_at desc, p.created_at desc limit 12
  )
  select jsonb_build_object(
    'history', coalesce((select jsonb_agg(jsonb_build_object('on', purchased_at, 'supplier', supplier, 'qty', qty, 'unit_cost', unit_cost, 'invoice', invoice_no)) from h), '[]'::jsonb),
    'by_supplier', coalesce((select jsonb_agg(jsonb_build_object('supplier', supplier, 'unit_cost', unit_cost, 'on', purchased_at))
                             from (select distinct on (coalesce(supplier, '')) supplier, unit_cost, purchased_at from h order by coalesce(supplier, ''), purchased_at desc) x), '[]'::jsonb),
    'low', (select min(unit_cost) from h), 'high', (select max(unit_cost) from h), 'last', (select unit_cost from h limit 1)
  )
$function$;

notify pgrst, 'reload schema';
