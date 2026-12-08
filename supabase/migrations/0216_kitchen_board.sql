-- 0216 · The Kitchen board in one request (2026-12-08)
--
-- Same reason as 0214 (Orders) and 0215 (Control room): the live API has 10 database connections for everyone, and the
-- kitchen screen is the one left open all service on every pass, re-read on every change. One open sent five requests —
-- the tickets with their order, lines and channel; what the board still needs; the count of stale tickets; the recall
-- strip; the cooks' names (that last one only after the others came back). Measured on live: 18 statements per open.
--
-- kitchen_board(p_since, p_recent) answers the same five in one request, in the shapes the screen already reads (the
-- embedded online_orders(... order_channels(...)), orders(... dining_tables(name)) and order_items(... menu_items(station,
-- categories(station))) included). Each ticket carries `cook` — the name of whoever started it — which the page used to
-- look up from a separate read of the property's people.
--
-- SECURITY INVOKER on purpose: every read runs as the caller, through exactly the row-level policies the separate
-- requests went through. kots_needs_live() and stale_kot_count() keep their own checks. No table, no write, no new
-- policy. search_path pinned. anon cannot call it.

create or replace function public.kitchen_board(p_since timestamptz, p_recent timestamptz) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    -- the last day's live tickets, oldest first, at most 200 (anything older is counted in `stale`)
    'kots', coalesce((select jsonb_agg(x.j order by x.created_at) from (
        select k.created_at, jsonb_build_object(
          'id', k.id, 'kot_no', k.kot_no, 'status', k.status, 'created_at', k.created_at, 'held', k.held, 'started_by', k.started_by,
          'cook', (select p.full_name from profiles p where p.id = k.started_by and p.restaurant_id = auth_restaurant_id()),
          'online_orders', (select jsonb_build_object('display_id', q.display_id, 'external_id', q.external_id, 'table_id', q.table_id, 'room_id', q.room_id,
              'order_channels', (select jsonb_build_object('kind', c.kind, 'label', c.label) from order_channels c where c.id = q.channel_id))
            from online_orders q where q.id = k.online_order_id),
          'orders', (select jsonb_build_object('order_no', o.order_no, 'type', o.type, 'customer_name', o.customer_name, 'token_no', o.token_no,
              'promised_at', o.promised_at, 'notes', o.notes,
              'dining_tables', (select jsonb_build_object('name', t.name) from dining_tables t where t.id = o.table_id))
            from orders o where o.id = k.order_id),
          'order_items', coalesce((select jsonb_agg(jsonb_build_object(
              'id', i.id, 'name_snapshot', i.name_snapshot, 'qty', i.qty, 'status', i.status, 'notes', i.notes, 'addons', i.addons,
              'components', i.components, 'course', i.course,
              'menu_items', (select jsonb_build_object('station', m.station,
                  'categories', (select jsonb_build_object('station', g.station) from categories g where g.id = m.category_id))
                from menu_items m where m.id = i.menu_item_id)))
            from order_items i where i.kot_id = k.id), '[]'::jsonb)) j
        from kots k
        where k.status in ('pending', 'preparing', 'ready') and k.created_at >= p_since
        order by k.created_at limit 200) x), '[]'::jsonb),
    'needs', kots_needs_live(),
    'stale', stale_kot_count(24),
    -- the recall strip: what left the board since p_recent, newest first
    'bumped', coalesce((select jsonb_agg(x.j order by x.served_at desc) from (
        select k.served_at, jsonb_build_object('id', k.id, 'kot_no', k.kot_no, 'served_at', k.served_at,
          'orders', (select jsonb_build_object('order_no', o.order_no, 'type', o.type, 'customer_name', o.customer_name,
              'dining_tables', (select jsonb_build_object('name', t.name) from dining_tables t where t.id = o.table_id))
            from orders o where o.id = k.order_id)) j
        from kots k
        where k.status = 'served' and k.served_at >= p_recent
        order by k.served_at desc limit 6) x), '[]'::jsonb)
  )
$$;

revoke all on function public.kitchen_board(timestamptz, timestamptz) from public, anon;
grant execute on function public.kitchen_board(timestamptz, timestamptz) to authenticated;
