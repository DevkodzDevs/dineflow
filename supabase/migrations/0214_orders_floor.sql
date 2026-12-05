-- 0214 · The Orders floor in one request (2026-12-05)
--
-- The owner: "a menu click stays loading … I want everything to react quickly". Measured (shell-and-nav.md, 2026-12-05):
-- the live API has 10 database connections for every user and screen, and the Orders screen asked for seven lists as
-- seven requests at once (tables, open orders with their bills and lines, calls, tables to clean, staff, QR orders, the
-- merged tables) — seven of the ten connections for one screen. When a few screens overlap, every request queues
-- (PGRST003, 504) and a tap "stays loading".
--
-- orders_floor() answers the same seven lists in one request, in the same shapes the screen already reads (the embedded
-- bills(status) and order_items(...) included), so one connection does the work the seven did.
--
-- SECURITY INVOKER on purpose: each read runs as the caller, through exactly the row-level policies the seven separate
-- requests went through — the function sees nothing the caller could not already read. No table, no write, no new
-- policy. search_path pinned. anon cannot call it.

create or replace function public.orders_floor() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'tables', coalesce((select jsonb_agg(to_jsonb(t) order by t.sort_order) from dining_tables t), '[]'::jsonb),
    -- a printed, unpaid bill turns the table violet ("Bill"); each dish's own time decides LATE
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_no', o.order_no, 'type', o.type, 'table_id', o.table_id, 'customer_name', o.customer_name,
        'status', o.status, 'created_at', o.created_at, 'token_no', o.token_no,
        'bills', coalesce((select jsonb_agg(jsonb_build_object('status', b.status)) from bills b where b.order_id = o.id), '[]'::jsonb),
        'order_items', coalesce((select jsonb_agg(jsonb_build_object(
            'id', i.id, 'name_snapshot', i.name_snapshot, 'qty', i.qty, 'price_snapshot', i.price_snapshot, 'status', i.status,
            'created_at', i.created_at, 'gst_rate', i.gst_rate, 'notes', i.notes)) from order_items i where i.order_id = o.id), '[]'::jsonb)
      ) order by o.created_at) from orders o where o.status = 'open'), '[]'::jsonb),
    -- tables calling from their QR in the last half hour (0103)
    'calls', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'table_id', c.table_id, 'kind', c.kind, 'created_at', c.created_at) order by c.created_at)
      from service_calls c where c.status = 'open' and c.created_at >= now() - interval '30 minutes'), '[]'::jsonb),
    -- tables paid and left, not yet cleaned (0111)
    'cleans', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'table_id', k.table_id, 'status', k.status, 'created_at', k.created_at,
        'assigned_to', k.assigned_to, 'taken_by', k.taken_by, 'taken_at', k.taken_at))
      from table_cleanings k where k.status in ('pending', 'in_progress')), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'role', p.role, 'department', p.department, 'position', p.position))
      from profiles p where p.is_active), '[]'::jsonb),
    -- orders placed from a table's QR, waiting to be accepted into the kitchen (2026-10-27)
    'qr', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'table_id', q.table_id, 'display_id', q.display_id, 'gross', q.gross, 'items', q.items, 'created_at', q.created_at) order by q.created_at)
      from online_orders q where q.status = 'new' and q.order_id is null and q.table_id is not null and q.created_at >= now() - interval '12 hours'), '[]'::jsonb),
    -- the tables merged into an open order (lib/merged.ts mergedRows: three days back, at most 400)
    'merged_from', coalesce((select jsonb_agg(to_jsonb(m)) from (
        select x.id, x.table_id, x.merged_into from orders x
        where x.status = 'cancelled' and x.merged_into is not null and x.created_at >= now() - interval '3 days' limit 400) m), '[]'::jsonb)
  )
$$;

revoke all on function public.orders_floor() from public, anon;
grant execute on function public.orders_floor() to authenticated;
