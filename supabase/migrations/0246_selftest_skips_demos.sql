-- 0246 — Master control → Testing counts only real properties' day-to-day problems (2026-12-23).
--
-- What was wrong: Database and Live operations counted the "Try Demo" sandboxes too. A demo is seeded with yesterday's
-- open tickets, unanswered online orders, an overdue checkout and a reservation that never came — on purpose, so a
-- visitor sees a working day — and it is swept when it expires. Three demos running on 2026-12-23 added 9 open orders,
-- 6 online orders, 2 overstays and 2 no-shows to the owner's report as if they were problems in the owner's own properties.
-- What it is now: selftest_db's negative stock and open-over-24h, and every selftest_ops count that is a property's own
-- work (online orders, deliveries, overstays, no-shows, cash-ups, open orders, unpaid bills) leave out a property with
-- demo_expires_at set. properties_without_owner already did; the demo counts (demos_live, demos_expired) still count them.
-- Both bodies are the live definitions (pg_get_functiondef, 2026-12-23) with only those conditions added; the grants
-- are unchanged (create or replace keeps them). No table, policy or row changes.

CREATE OR REPLACE FUNCTION public.selftest_db()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare out jsonb; t0 timestamptz := clock_timestamp();
begin
  if not is_platform_admin() then raise exception 'master only' using errcode = '42501'; end if;
  select jsonb_build_object(
    'now', now(),
    'migrations', jsonb_build_object('count', (select count(*) from _dineflow_migrations), 'latest', (select name from _dineflow_migrations order by name desc limit 1)),
    'tables', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'),
    'rls_off', coalesce((select jsonb_agg(c.relname order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity and c.relname not in ('_dineflow_migrations')), '[]'::jsonb),
    'bare_policies', (select count(*) from pg_policies where schemaname = 'public'
                       and (coalesce(qual, '') ~* '(?<!SELECT )(auth_restaurant_id|auth_role|is_platform_admin)\(\)'
                            or coalesce(with_check, '') ~* '(?<!SELECT )(auth_restaurant_id|auth_role|is_platform_admin)\(\)')),
    'missing_functions', coalesce((select jsonb_agg(f) from unnest(array['session_bundle', 'dashboard_figures', 'invoice_summary', 'forecast_day', 'menu_stock',
                             'consume_recipe', 'apply_standard_recipe', 'report_summary', 'po_suggest', 'admin_act_as', 'admin_stop_acting', 'cancel_line',
                             'void_bill', 'cash_move', 'place_order', 'is_master', 'auth_restaurant_id', 'is_platform_admin', 'dine_storefront']) f
                             where not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = f)), '[]'::jsonb),
    'missing_triggers', coalesce((select jsonb_agg(t) from unnest(array['trg_consume_recipe', 'audit_bills', 'audit_orders', 'audit_order_items', 'audit_payments', 'audit_stock']) t
                             where not exists (select 1 from pg_trigger where tgname = t)), '[]'::jsonb),
    'missing_indexes', coalesce((select jsonb_agg(i) from unnest(array['ledger_ref_idx', 'bills_rid_paid_idx', 'invoices_rid_issued_idx', 'order_items_rid_created_idx']) i
                             where not exists (select 1 from pg_class where relname = i)), '[]'::jsonb),
    'integrity', jsonb_build_object(
      'negative_stock', (select count(*) from ingredients where is_active and current_stock < 0 and restaurant_id not in (select id from restaurants where demo_expires_at is not null)),
      'orders_open_over_24h', (select count(*) from orders where status = 'open' and created_at < now() - interval '24 hours' and restaurant_id not in (select id from restaurants where demo_expires_at is not null)),
      'paid_bills_payments_off', (select count(*) from bills b where b.status = 'paid'
                                   and abs(coalesce((select sum(p.amount) from payments p where p.bill_id = b.id), 0) - b.total) > 0.01),
      'properties_without_owner', (select count(*) from restaurants r where r.demo_expires_at is null
                                     and not exists (select 1 from profiles p where p.restaurant_id = r.id and p.role = 'owner'))),
    'counts', jsonb_build_object('restaurants', (select count(*) from restaurants), 'profiles', (select count(*) from profiles), 'orders', (select count(*) from orders),
                                 'bills', (select count(*) from bills), 'menu_items', (select count(*) from menu_items), 'ingredients', (select count(*) from ingredients), 'invoices', (select count(*) from invoices)),
    'size', pg_size_pretty(pg_database_size(current_database())),
    'active_queries', (select count(*) from pg_stat_activity where datname = current_database() and backend_type = 'client backend' and state = 'active' and pid <> pg_backend_pid()),
    'longest_query_s', (select coalesce(max(extract(epoch from (now() - query_start))), 0)::int from pg_stat_activity
                        where datname = current_database() and backend_type = 'client backend' and state = 'active' and pid <> pg_backend_pid()),
    'ms', (extract(epoch from (clock_timestamp() - t0)) * 1000)::int
  ) into out;
  return out;
end $function$;

CREATE OR REPLACE FUNCTION public.selftest_ops()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare out jsonb; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not is_platform_admin() then raise exception 'master only' using errcode = '42501'; end if;
  perform set_config('statement_timeout', '8000', true);
  select jsonb_build_object(
    'online_new_30m', (select count(*) from online_orders where status = 'new' and created_at < now() - interval '30 minutes' and restaurant_id not in (select id from restaurants where demo_expires_at is not null)),
    'online_cooking_6h', (select count(*) from online_orders where status in ('accepted', 'preparing', 'ready') and created_at < now() - interval '6 hours' and restaurant_id not in (select id from restaurants where demo_expires_at is not null)),
    'deliveries_out_6h', (select count(*) from deliveries where status in ('assigned', 'picked_up') and created_at < now() - interval '6 hours' and restaurant_id not in (select id from restaurants where demo_expires_at is not null)),
    'overstays', (select count(*) from bookings where status = 'checked_in' and check_out < today and restaurant_id not in (select id from restaurants where demo_expires_at is not null)),
    'unmarked_no_shows', (select count(*) from bookings where status = 'reserved' and check_in < today - 1 and not coalesce(is_block, false) and restaurant_id not in (select id from restaurants where demo_expires_at is not null)),
    'ota_failed_24h', (select count(*) from ota_sync_log where not ok and created_at > now() - interval '24 hours'),
    'ota_runs_24h', (select count(*) from ota_sync_log where created_at > now() - interval '24 hours'),
    'cash_variance_30d', (select count(*) from shift_closes where abs(variance) > 500 and closed_at > now() - interval '30 days' and restaurant_id not in (select id from restaurants where demo_expires_at is not null)),
    'orders_open_24h', (select count(*) from orders where status = 'open' and created_at < now() - interval '24 hours' and restaurant_id not in (select id from restaurants where demo_expires_at is not null)),
    'unpaid_bills_24h', (select count(*) from bills where status = 'unpaid' and created_at < now() - interval '24 hours' and restaurant_id not in (select id from restaurants where demo_expires_at is not null)),
    'demos_expired', (select count(*) from restaurants where demo_expires_at < now()),
    'demos_live', (select count(*) from restaurants where demo_expires_at >= now()),
    'properties', (select count(*) from restaurants where demo_expires_at is null),
    'active_today', (select count(distinct restaurant_id) from orders where created_at > now() - interval '24 hours')
  ) into out;
  return out;
end $function$;
