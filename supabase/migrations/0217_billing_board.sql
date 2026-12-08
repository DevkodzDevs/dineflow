-- 0217 · The Billing counter in one request (2026-12-08)
--
-- Same reason as 0214–0216: the live API has 10 database connections for everyone. Opening /billing sent four requests
-- (the open orders with their table and lines, today's bills with their order and payments, the last day close, the
-- property's people to name who billed) — and only after the session had come back, so two round trips in a row.
-- Measured on live: 15 statements per open.
--
-- billing_board(p_from) answers the same four in one request, in the shapes the screen already reads (the embedded
-- dining_tables(name), order_items(...), orders(... dining_tables(name)) and payments(...) included). p_from is 00:00 IST
-- of the business day, as the page computes it.
--
-- SECURITY INVOKER on purpose: every read runs as the caller, through exactly the row-level policies the separate
-- requests went through. No table, no write, no new policy. search_path pinned. anon cannot call it.

create or replace function public.billing_board(p_from timestamptz) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'open', coalesce((select jsonb_agg(x.j order by x.created_at) from (
        select o.created_at, jsonb_build_object(
          'id', o.id, 'order_no', o.order_no, 'type', o.type, 'token_no', o.token_no, 'customer_name', o.customer_name, 'created_at', o.created_at,
          'dining_tables', (select jsonb_build_object('name', t.name) from dining_tables t where t.id = o.table_id),
          'order_items', coalesce((select jsonb_agg(jsonb_build_object('qty', i.qty, 'price_snapshot', i.price_snapshot, 'status', i.status))
                                   from order_items i where i.order_id = o.id), '[]'::jsonb)) j
        from orders o where o.status = 'open') x), '[]'::jsonb),
    -- today's bills, newest first; who billed (created_by) and who took each payment (received_by, 0139)
    'bills', coalesce((select jsonb_agg(x.j order by x.created_at desc) from (
        select b.created_at, jsonb_build_object(
          'id', b.id, 'bill_no', b.bill_no, 'total', b.total, 'status', b.status, 'created_at', b.created_at, 'paid_at', b.paid_at, 'created_by', b.created_by,
          'orders', (select jsonb_build_object('order_no', o.order_no, 'type', o.type, 'token_no', o.token_no, 'customer_name', o.customer_name,
              'dining_tables', (select jsonb_build_object('name', t.name) from dining_tables t where t.id = o.table_id))
            from orders o where o.id = b.order_id),
          'payments', coalesce((select jsonb_agg(jsonb_build_object('method', p.method, 'amount', p.amount, 'received_by', p.received_by))
                                from payments p where p.bill_id = b.id), '[]'::jsonb)) j
        from bills b where b.created_at >= p_from) x), '[]'::jsonb),
    'closes', coalesce((select jsonb_agg(to_jsonb(c)) from (
        select d.business_date, d.total_sales, d.orders_count from day_closes d order by d.business_date desc limit 1) c), '[]'::jsonb),
    -- the property's people, to name who billed
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name))
      from profiles p where p.restaurant_id = auth_restaurant_id()), '[]'::jsonb)
  )
$$;

revoke all on function public.billing_board(timestamptz) from public, anon;
grant execute on function public.billing_board(timestamptz) to authenticated;
