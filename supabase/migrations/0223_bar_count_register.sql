-- 0223 — the Bar's blind closing count, its register, and a role check on the pantry's stock count (T4, 2026-12-12).
--
-- The owner's fourth decision (2026-12-11, decisions.md): the closing count is BLIND. The bartender counts what is on the
-- shelf; only the owner, managers and the bar manager see the gap in ml and in rupees. So:
--   * bar_count(p_counts, p_note) records a count of the bottles (in ml), sets each bottle's stock to what was counted (an
--     'adjustment' in the ledger, ref_type 'bar_count', the same way the pantry's count does) and keeps what was expected and
--     counted in bar_counts / bar_count_lines. It answers the gap only to someone who may see it.
--   * bar_counts / bar_count_lines are readable by the owner, managers and the bar manager only; nobody writes them but the RPC.
--   * bar_register(p_from, p_to) is the register for a span of business days (Asia/Kolkata): each bottle's opening, received,
--     sold, wasted, count gaps, other adjustments and closing, in ml; what was sold by measure with its amount and VAT; and the
--     counts in the span. For the same three people (it shows the gaps).
--   * stock_count (the pantry's count, 0017/0169) had no role check: any signed-in person could rewrite any stock and read
--     the gap. It now needs the owner, a manager or the Pantry module (the same wall the ledger's insert policy uses), and a
--     liquor bottle is counted there only by someone who may see the bar's gap — anyone else is sent to Bar → Count.
--
-- Additive: two new tables with RLS in this file, three helpers, two new RPCs; stock_count is re-made from its live body
-- (read 2026-12-12) with the checks added and nothing else changed.

-- ───────── who may count, who sees the gap ─────────
-- The Bar page's own rule (components/shell/sections.ts FRESH "bar"): the owner and managers; otherwise a supervisor,
-- cashier, waiter or store keeper of the teams that work the bar.
create or replace function public._bar_can_count() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth_role()::text in ('owner', 'manager')
    or (auth_role()::text in ('supervisor', 'supervisor_2', 'cashier', 'waiter', 'store')
        and coalesce(_my_dept(), '') in ('service', 'stores', 'finance', 'management')), false);
$$;

-- The owner's decision: the owner, managers and the bar manager (positions.ts "bar_manager").
create or replace function public._bar_sees_gap() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth_role()::text in ('owner', 'manager')
    or exists (select 1 from profiles p where p.id = auth.uid() and p.is_active and p.position = 'bar_manager'), false);
$$;

revoke all on function public._bar_can_count() from public, anon;
revoke all on function public._bar_sees_gap() from public, anon;
grant execute on function public._bar_can_count() to authenticated;
grant execute on function public._bar_sees_gap() to authenticated;

-- ───────── the counts ─────────
create table if not exists public.bar_counts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  counted_at timestamptz not null default now(),
  counted_by uuid references auth.users(id) on delete set null,
  note text check (note is null or char_length(note) <= 200),
  lines int not null default 0,
  short_lines int not null default 0,          -- bottles with less on the shelf than expected
  gap_ml numeric(14,3) not null default 0,     -- signed: below 0 is missing
  gap_value numeric(14,2) not null default 0,  -- signed, at cost
  created_at timestamptz not null default now()
);
create index if not exists bar_counts_rid_at on public.bar_counts (restaurant_id, counted_at desc);

create table if not exists public.bar_count_lines (
  count_id uuid not null references public.bar_counts(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  expected_ml numeric(14,3) not null,
  counted_ml numeric(14,3) not null check (counted_ml >= 0),
  gap_ml numeric(14,3) generated always as (counted_ml - expected_ml) stored,
  cost_per_ml numeric(14,6),
  primary key (count_id, ingredient_id)
);
create index if not exists bar_count_lines_ing on public.bar_count_lines (ingredient_id);

alter table public.bar_counts enable row level security;
alter table public.bar_count_lines enable row level security;
drop policy if exists bar_counts_read on public.bar_counts;
create policy bar_counts_read on public.bar_counts for select to authenticated
  using (restaurant_id = (select auth_restaurant_id()) and (select _bar_sees_gap()));
drop policy if exists bar_count_lines_read on public.bar_count_lines;
create policy bar_count_lines_read on public.bar_count_lines for select to authenticated
  using (restaurant_id = (select auth_restaurant_id()) and (select _bar_sees_gap()));
revoke all on public.bar_counts from anon, authenticated;
revoke all on public.bar_count_lines from anon, authenticated;
grant select on public.bar_counts to authenticated;
grant select on public.bar_count_lines to authenticated;

-- ───────── bar_count: the blind closing count ─────────
-- p_counts = [{ingredient_id, counted_ml}], 1 to 300 bottles, each once, each a liquor bottle of this property.
create or replace function public.bar_count(p_counts jsonb, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  rid uuid := auth_restaurant_id(); c jsonb; ing ingredients; v_counted numeric; v_cost numeric; v_id uuid; v_gap numeric;
  n int := 0; v_short int := 0; v_gap_ml numeric := 0; v_gap_value numeric := 0; seen uuid[] := '{}'; v_ing uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if rid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not has_feature('bar') then
    raise exception 'The Bar add-on is off for this property. Master control switches it on.' using errcode = '42501';
  end if;
  if not _bar_can_count() then raise exception 'Only the bar''s team counts the bottles.' using errcode = '42501'; end if;
  if p_counts is null or jsonb_typeof(p_counts) <> 'array' or jsonb_array_length(p_counts) = 0 then
    raise exception 'Count at least one bottle.';
  end if;
  if jsonb_array_length(p_counts) > 300 then raise exception 'A count holds at most 300 bottles.'; end if;
  if v_note is not null and char_length(v_note) > 200 then raise exception 'A note is at most 200 characters.'; end if;

  -- one count at a time per property, so two people counting at once do not both adjust from the same figure
  perform pg_advisory_xact_lock(hashtextextended('bar-count:' || rid::text, 0));
  insert into bar_counts (restaurant_id, counted_by, note) values (rid, auth.uid(), v_note) returning id into v_id;

  for c in select * from jsonb_array_elements(p_counts) loop
    begin
      v_ing := (c->>'ingredient_id')::uuid;
      v_counted := (c->>'counted_ml')::numeric;
    exception when others then
      raise exception 'Each line needs a bottle and the ml counted.';
    end;
    if v_ing is null or v_counted is null then raise exception 'Each line needs a bottle and the ml counted.'; end if;
    if v_counted < 0 or v_counted > 10000000 then raise exception 'A count is 0 ml or more.'; end if;
    if v_ing = any(seen) then raise exception 'A bottle is counted once in a count.'; end if;
    seen := seen || v_ing;
    -- the row is locked so a sale landing now waits for the count, and the figure expected is the one adjusted
    select * into ing from ingredients where id = v_ing and restaurant_id = rid and liquor_kind is not null for update;
    if not found then raise exception 'That bottle is not one of this bar''s.'; end if;
    v_counted := round(v_counted, 3);
    v_cost := case when coalesce(ing.pack_qty, 0) > 0 and ing.pack_cost is not null then ing.pack_cost / ing.pack_qty
                   else ing.cost_per_unit end;
    insert into bar_count_lines (count_id, restaurant_id, ingredient_id, expected_ml, counted_ml, cost_per_ml)
      values (v_id, rid, ing.id, ing.current_stock, v_counted, v_cost);
    v_gap := v_counted - ing.current_stock;
    if v_gap <> 0 then
      insert into stock_ledger (restaurant_id, ingredient_id, qty, reason, ref_type, ref_id, note, created_by, unit_cost)
        values (rid, ing.id, v_gap, 'adjustment', 'bar_count', v_id,
                jsonb_build_object('counted', v_counted, 'expected', ing.current_stock)::text, auth.uid(), v_cost);
    end if;
    n := n + 1;
    if v_gap < 0 then v_short := v_short + 1; end if;
    v_gap_ml := v_gap_ml + v_gap;
    v_gap_value := v_gap_value + v_gap * coalesce(v_cost, 0);
  end loop;

  update bar_counts set lines = n, short_lines = v_short, gap_ml = round(v_gap_ml, 3), gap_value = round(v_gap_value, 2)
   where id = v_id;
  if _bar_sees_gap() then
    return jsonb_build_object('count_id', v_id, 'counted', n, 'short_lines', v_short,
                              'gap_ml', round(v_gap_ml, 3), 'gap_value', round(v_gap_value, 2));
  end if;
  return jsonb_build_object('count_id', v_id, 'counted', n);   -- blind: the counter learns only that it was saved
end $$;
revoke all on function public.bar_count(jsonb, text) from public, anon;
grant execute on function public.bar_count(jsonb, text) to authenticated;

-- ───────── bar_register: the register for a span of business days ─────────
create or replace function public.bar_register(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  rid uuid := auth_restaurant_id();
  t0 timestamptz; t1 timestamptz; v_bottles jsonb; v_measures jsonb; v_counts jsonb;
begin
  if rid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not has_feature('bar') then
    raise exception 'The Bar add-on is off for this property. Master control switches it on.' using errcode = '42501';
  end if;
  if not _bar_sees_gap() then
    raise exception 'The register is for the owner, managers and the bar manager.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Pick a from day and a to day.'; end if;
  if p_to - p_from > 92 then raise exception 'A register covers at most 93 days.'; end if;
  t0 := p_from::timestamp at time zone 'Asia/Kolkata';
  t1 := (p_to + 1)::timestamp at time zone 'Asia/Kolkata';

  select coalesce(jsonb_agg(b order by b->>'name'), '[]'::jsonb) into v_bottles from (
    select jsonb_build_object(
      'ingredient_id', i.id, 'name', i.name, 'kind', i.liquor_kind, 'bottle_ml', i.pack_qty, 'active', i.is_active,
      'cost_per_ml', case when coalesce(i.pack_qty, 0) > 0 and i.pack_cost is not null then round(i.pack_cost / i.pack_qty, 6)
                          else i.cost_per_unit end,
      'opening',  round(coalesce(sum(l.qty) filter (where l.created_at < t0), 0), 3),
      'received', round(coalesce(sum(l.qty) filter (where l.created_at >= t0 and l.created_at < t1 and l.reason in ('purchase', 'opening')), 0), 3),
      'sold',     round(-coalesce(sum(l.qty) filter (where l.created_at >= t0 and l.created_at < t1 and l.reason = 'sale'), 0), 3),
      'wasted',   round(-coalesce(sum(l.qty) filter (where l.created_at >= t0 and l.created_at < t1 and l.reason = 'wastage'), 0), 3),
      'count_gap', round(coalesce(sum(l.qty) filter (where l.created_at >= t0 and l.created_at < t1 and l.reason = 'adjustment'
                                                        and l.ref_type in ('bar_count', 'count')), 0), 3),
      'other_adj', round(coalesce(sum(l.qty) filter (where l.created_at >= t0 and l.created_at < t1 and l.reason = 'adjustment'
                                                        and l.ref_type is distinct from 'bar_count' and l.ref_type is distinct from 'count'), 0), 3),
      'closing',  round(coalesce(sum(l.qty) filter (where l.created_at < t1), 0), 3)
    ) b
    from ingredients i
    left join stock_ledger l on l.ingredient_id = i.id and l.restaurant_id = rid and l.created_at < t1
    where i.restaurant_id = rid and i.liquor_kind is not null
    group by i.id
    having i.is_active or coalesce(sum(l.qty) filter (where l.created_at >= t0), 0) <> 0
        or bool_or(l.created_at >= t0)
  ) x;

  -- what was sold, by measure: the liquor lines of the span that were not cancelled, under the dish's own name (a line's
  -- name_snapshot already carries its size: "Black Dog · 60 ml")
  select coalesce(jsonb_agg(m order by m->>'dish', m->>'size'), '[]'::jsonb) into v_measures from (
    select jsonb_build_object(
      'dish', mi.name, 'size', coalesce(oi.variant_name, ''), 'qty', sum(oi.qty),
      'ml', round(coalesce(sum(d.ml), 0), 3),
      'amount', round(sum(oi.price_snapshot * oi.qty), 2),
      'vat', round(sum(oi.price_snapshot * oi.qty * coalesce(oi.vat_rate, 0) / 100), 2)
    ) m
    from order_items oi
    join menu_items mi on mi.id = oi.menu_item_id and mi.tax_class = 'liquor'
    left join lateral (
      select -sum(l.qty) ml from stock_ledger l join ingredients li on li.id = l.ingredient_id and li.liquor_kind is not null
       where l.ref_type = 'order_item' and l.ref_id = oi.id and l.reason = 'sale'
    ) d on true
    where oi.restaurant_id = rid and oi.created_at >= t0 and oi.created_at < t1 and oi.status <> 'cancelled'
    group by mi.id, mi.name, coalesce(oi.variant_name, '')
  ) y;

  select coalesce(jsonb_agg(k order by k->>'counted_at' desc), '[]'::jsonb) into v_counts from (
    select jsonb_build_object(
      'id', bc.id, 'counted_at', bc.counted_at, 'by', coalesce(p.display_name, p.full_name, ''), 'note', bc.note,
      'lines', bc.lines, 'short_lines', bc.short_lines, 'gap_ml', bc.gap_ml, 'gap_value', bc.gap_value,
      'detail', (select coalesce(jsonb_agg(jsonb_build_object('ingredient_id', cl.ingredient_id, 'name', ci.name,
                   'expected_ml', cl.expected_ml, 'counted_ml', cl.counted_ml, 'gap_ml', cl.gap_ml,
                   'gap_value', round(cl.gap_ml * coalesce(cl.cost_per_ml, 0), 2)) order by cl.gap_ml), '[]'::jsonb)
                 from bar_count_lines cl join ingredients ci on ci.id = cl.ingredient_id where cl.count_id = bc.id)
    ) k
    from bar_counts bc left join profiles p on p.id = bc.counted_by
    where bc.restaurant_id = rid and bc.counted_at >= t0 and bc.counted_at < t1
  ) z;

  return jsonb_build_object('from', p_from, 'to', p_to, 'bottles', v_bottles, 'measures', v_measures, 'counts', v_counts);
end $$;
revoke all on function public.bar_register(date, date) from public, anon;
grant execute on function public.bar_register(date, date) to authenticated;

-- ───────── stock_count: the live body (0169) with a role check and the bar's blind rule ─────────
CREATE OR REPLACE FUNCTION public.stock_count(p_counts jsonb, p_counted_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); c jsonb; ing ingredients; since numeric; expected numeric; delta numeric;
        n int := 0; total_gap numeric := 0; at timestamptz := least(coalesce(p_counted_at, now()), now());
begin
  if rid is null then raise exception 'not signed in'; end if;
  -- 0223: the pantry's count is for the owner, a manager or someone with the Pantry (before, anyone signed in)
  if not (coalesce(auth_role()::text, '') in ('owner', 'manager') or has_module('inventory')) then
    raise exception 'Only someone who keeps the pantry counts stock.' using errcode = '42501';
  end if;
  for c in select * from jsonb_array_elements(p_counts) loop
    select * into ing from ingredients where id = (c->>'ingredient_id')::uuid and restaurant_id = rid;
    if not found then continue; end if;
    -- 0223: a bottle's gap is the owner's, a manager's or the bar manager's to see (the Bar's blind count)
    if ing.liquor_kind is not null and not _bar_sees_gap() then
      raise exception 'Bottles are counted in Bar → Count.' using errcode = '42501';
    end if;
    if p_counted_at is not null then
      -- counted again since (or this very count already applied): the newer figure stands
      if exists (select 1 from stock_ledger l where l.ingredient_id = ing.id and l.restaurant_id = rid and l.ref_type = 'count' and l.created_at > at) then continue; end if;
      select coalesce(sum(l.qty), 0) into since from stock_ledger l
       where l.ingredient_id = ing.id and l.restaurant_id = rid and l.created_at > at and l.ref_type is distinct from 'count';
    else
      since := 0;
    end if;
    expected := ing.current_stock - since;                       -- what the shelf held when it was counted
    delta := (c->>'counted')::numeric - expected;
    insert into stock_ledger(restaurant_id, ingredient_id, qty, reason, ref_type, note, created_by)
      values (rid, ing.id, delta, 'adjustment', 'count',
              jsonb_build_object('counted', (c->>'counted')::numeric, 'expected', expected, 'counted_at', p_counted_at)::text, auth.uid());
    n := n + 1; total_gap := total_gap + abs(delta) * coalesce(ing.cost_per_unit, 0);
  end loop;
  return jsonb_build_object('counted', n, 'gap_value', round(total_gap, 0));
end $function$;

notify pgrst, 'reload schema';
