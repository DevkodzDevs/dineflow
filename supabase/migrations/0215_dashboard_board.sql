-- 0215 · The Control room in one request (2026-12-08)
--
-- The owner: "scaling options venum, perfect ah work aaganum" — 20–25 busy restaurants at once, no lag. The live API has
-- 10 database connections for every property, screen and device (shell-and-nav.md, 2026-12-05). Opening /dashboard sent
-- eleven requests at once — the figures, open orders with their table and lines, tickets, low stock, tables, rooms,
-- bookings, rooms to turn, today's online orders, the last bills, the staff — eleven of the ten connections for one
-- screen, and again on every live refresh. Measured on live: 36 statements per open (pg_stat_statements).
--
-- dashboard_board() answers the same eleven in one request, in the same shapes the page already reads (the embedded
-- dining_tables(name), order_items(...), rooms(number), guests(full_name) and payments(method) included).
--
-- SECURITY INVOKER on purpose: each read runs as the caller, through exactly the row-level policies the separate requests
-- went through — the function sees nothing the caller could not already read. dashboard_figures() (0090/0120) keeps its
-- own checks; when it refuses (no Control room), figs is null, as the page already allowed. No table, no write, no new
-- policy. search_path pinned. anon cannot call it.

create or replace function public.dashboard_board() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  t0 timestamptz := (((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata');   -- 00:00 IST today
  figs jsonb;
begin
  begin
    figs := dashboard_figures();
  exception when others then
    figs := null;   -- no Control room for this login: the page draws without the money figures, as before
  end;

  return jsonb_build_object(
    'figs', figs,
    'open', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_no', o.order_no, 'created_at', o.created_at, 'type', o.type, 'customer_name', o.customer_name,
        'dining_tables', (select jsonb_build_object('name', t.name) from dining_tables t where t.id = o.table_id),
        'order_items', coalesce((select jsonb_agg(jsonb_build_object('qty', i.qty, 'price_snapshot', i.price_snapshot, 'status', i.status))
                                 from order_items i where i.order_id = o.id), '[]'::jsonb)))
      from orders o where o.status = 'open'), '[]'::jsonb),
    'kots', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'status', k.status, 'created_at', k.created_at))
      from kots k where k.status in ('pending', 'preparing', 'ready')), '[]'::jsonb),
    'low', coalesce((select jsonb_agg(to_jsonb(l)) from (
        select v.id, v.name, v.unit, v.current_stock, v.reorder_level from v_low_stock v limit 8) l), '[]'::jsonb),
    'tables', coalesce((select jsonb_agg(jsonb_build_object('status', t.status)) from dining_tables t), '[]'::jsonb),
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('status', r.status)) from rooms r), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'status', b.status, 'check_in', b.check_in, 'check_out', b.check_out, 'rate', b.rate,
        'rooms', (select jsonb_build_object('number', r.number) from rooms r where r.id = b.room_id),
        'guests', (select jsonb_build_object('full_name', g.full_name) from guests g where g.id = b.guest_id)))
      from bookings b where b.status in ('reserved', 'checked_in')), '[]'::jsonb),
    'hk', (select count(*) from housekeeping_tasks h where h.status <> 'done'),
    'online', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'status', q.status, 'gross', q.gross))
      from online_orders q where q.placed_at >= t0), '[]'::jsonb),
    -- the last few settlements, newest first
    'recent', coalesce((select jsonb_agg(x.j order by x.paid_at desc) from (
        select b.paid_at, jsonb_build_object('id', b.id, 'bill_no', b.bill_no, 'total', b.total, 'paid_at', b.paid_at,
          'payments', coalesce((select jsonb_agg(jsonb_build_object('method', p.method)) from payments p where p.bill_id = b.id), '[]'::jsonb)) j
        from bills b where b.status = 'paid' order by b.paid_at desc limit 6) x), '[]'::jsonb),
    -- who else is on the books, for the faces on the board
    'staff', coalesce((select jsonb_agg(to_jsonb(p)) from (
        select f.id, f.full_name, f.role from profiles f where f.role <> 'owner' limit 9) p), '[]'::jsonb)
  );
end $$;

revoke all on function public.dashboard_board() from public, anon;
grant execute on function public.dashboard_board() to authenticated;
