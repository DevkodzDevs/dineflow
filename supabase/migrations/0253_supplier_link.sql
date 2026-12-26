-- 0253 · Smart Pantry, step 5 (2026-12-27): the supplier types it. The order sent on WhatsApp carries a link; the supplier opens it
-- without a login, says what they can send and at what price, and the delivery is received with those numbers.
--
-- The link is a random id on the order. It shows that one order and nothing else of the property; it answers for 14 days and only
-- while the order is waiting. The answer changes the offer columns, never the stock: that is still "All came", by a person here.
-- The write is the service role's, counted per visitor like every public write (0231).
alter table public.purchase_orders add column if not exists link uuid not null default gen_random_uuid();
alter table public.purchase_orders add column if not exists replied_at timestamptz;
alter table public.purchase_orders add column if not exists reply_note text;
create unique index if not exists purchase_orders_link_key on public.purchase_orders (link);

create or replace function public.supply_view(p_link uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('property', r.name, 'po_no', po.po_no, 'supplier', s.name, 'needed', po.expected_on, 'note', po.notes, 'open', po.status = 'sent' and po.created_at > now() - interval '14 days',
    'status', po.status, 'replied_at', po.replied_at, 'reply_note', po.reply_note,
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', i.name, 'unit', i.unit, 'qty', l.qty, 'cost', l.unit_cost, 'offer_qty', l.offer_qty, 'offer_cost', l.offer_cost) order by i.name), '[]')
                from purchase_order_items l join ingredients i on i.id = l.ingredient_id where l.po_id = po.id))
  from purchase_orders po join restaurants r on r.id = po.restaurant_id left join suppliers s on s.id = po.supplier_id
  where po.link = p_link and po.status <> 'draft' and po.created_at > now() - interval '60 days'
$f$;
revoke all on function public.supply_view(uuid) from public, anon, authenticated;
grant execute on function public.supply_view(uuid) to service_role;

create or replace function public.supply_reply(p_link uuid, p_lines jsonb, p_note text default null) returns void
language plpgsql security definer set search_path to 'public' as $f$
declare po purchase_orders; l jsonb; q numeric; c numeric; n int := 0;
begin
  select * into po from purchase_orders where link = p_link for update;
  if not found or po.status <> 'sent' or po.created_at < now() - interval '14 days' then raise exception 'This order is closed. Please call the restaurant.'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 300 then raise exception 'Nothing to send.'; end if;
  for l in select x from jsonb_array_elements(p_lines) x loop
    q := round((l->>'qty')::numeric, 3); c := round((l->>'cost')::numeric, 2);
    if q is null or not (q >= 0 and q < 1e7) or (c is not null and not (c >= 0 and c < 1e7)) then raise exception 'Check the numbers and try again.'; end if;
    update purchase_order_items set offer_qty = q, offer_cost = c where id = (l->>'id')::uuid and po_id = po.id;
    if found then n := n + 1; end if;
  end loop;
  if n = 0 then raise exception 'Nothing to send.'; end if;
  update purchase_orders set replied_at = now(), reply_note = nullif(left(btrim(p_note), 300), '') where id = po.id;
end $f$;
revoke all on function public.supply_reply(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.supply_reply(uuid, jsonb, text) to service_role;

-- an order changed here after the supplier answered waits for a new answer
create or replace FUNCTION public.po_save(p_id uuid, p_supplier_id uuid, p_expected_on date, p_notes text, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := auth_restaurant_id(); pid uuid := p_id; l jsonb; tot numeric := 0; st text;
begin
  if not has_module('inventory') then raise exception 'you do not have the pantry section'; end if;
  if p_supplier_id is not null and not exists (select 1 from suppliers where id = p_supplier_id and restaurant_id = rid) then raise exception 'supplier not found'; end if;
  if pid is null then
    insert into purchase_orders(restaurant_id, po_no, supplier_id, expected_on, notes, created_by)
      values (rid, next_number('po'), p_supplier_id, p_expected_on, nullif(trim(p_notes), ''), auth.uid()) returning id into pid;
  else
    select status into st from purchase_orders where id = pid and restaurant_id = rid;
    if st is null then raise exception 'order not found'; end if;
    if st not in ('draft', 'sent') then raise exception 'an order that is % can no longer be edited', st; end if;
    update purchase_orders set supplier_id = p_supplier_id, expected_on = p_expected_on, notes = nullif(trim(p_notes), ''), replied_at = null, reply_note = null where id = pid;
    delete from purchase_order_items where po_id = pid;
  end if;
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    if nullif(l->>'ingredient_id', '') is null or coalesce((l->>'qty')::numeric, 0) <= 0 then continue; end if;
    if not exists (select 1 from ingredients where id = (l->>'ingredient_id')::uuid and restaurant_id = rid) then raise exception 'ingredient not found'; end if;
    insert into purchase_order_items(restaurant_id, po_id, ingredient_id, qty, unit_cost)
      values (rid, pid, (l->>'ingredient_id')::uuid, (l->>'qty')::numeric, coalesce((l->>'unit_cost')::numeric, 0));
    tot := tot + (l->>'qty')::numeric * coalesce((l->>'unit_cost')::numeric, 0);
  end loop;
  update purchase_orders set total = round(tot, 2) where id = pid;
  return pid;
end $function$;

create or replace FUNCTION public.visitor_gate(p_visitor text, p_kind text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  h text := nullif(left(regexp_replace(lower(coalesce(p_visitor, '')), '[^a-f0-9]', '', 'g'), 64), '');
  lim integer; win interval; msg text;
begin
  select l.n, l.w, l.m into lim, win, msg from (values
    ('order',    200, interval '1 hour', 'Too many orders from this connection just now. Please wait a little, or ask the staff.'),
    ('reserve',   30, interval '1 hour', 'Too many table bookings from this connection just now. Please call the restaurant.'),
    ('call',     200, interval '1 hour', 'Too many calls from this connection just now. Please wave to the staff.'),
    ('coupon',    60, interval '1 hour', 'Too many codes tried from this connection. Please try again later.'),
    ('track',     60, interval '1 hour', 'Too many look-ups from this connection. Please try again later, or call the restaurant.'),
    ('review',    60, interval '1 hour', 'Too many reviews from this connection just now. Please try again later.'),
    ('claim',     60, interval '1 hour', 'Too many payment notes from this connection just now. Please tell the counter.'),
    ('book',      10, interval '1 hour', 'Too many room bookings from this connection just now. Please call the property.'),
    ('queue',     60, interval '1 hour', 'Too many queue joins from this connection just now. Please ask at the door.'),
    ('unqueue',  120, interval '1 hour', 'Please ask at the door.'),
    ('checkin',  100, interval '1 hour', 'Too many check-ins from this connection just now. Please finish at the front desk.'),
    ('supply',   120, interval '1 hour', 'Too many answers from this connection just now. Please call the restaurant.'),
    ('demo',       5, interval '1 hour', 'Too many demo properties from this connection. Please try again in an hour.')
  ) as l(k, n, w, m) where l.k = p_kind;
  if lim is null then raise exception 'visitor_gate: unknown kind' using errcode = '22023'; end if;
  if h is null then return; end if;                         -- no address known (a local server): the other limits hold
  if not _hit('ip:' || p_kind || ':' || h, lim, win) then raise exception '%', msg; end if;
end $function$;

notify pgrst, 'reload schema';
