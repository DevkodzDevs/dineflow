-- 0211 · Module walls, batch 2: the floor, the kitchen, the front of house and the day's books (2026-11-30, launch list B1).
--
-- 0209 walled fourteen tables by section; this does the rest that a signed-in staff login could still write straight through
-- the API with nothing but `tenant_all`. Each table is walled to the sections the app itself writes it from — every direct
-- write in apps/web and apps/mobile, 2026-11-30 — and a table the app writes only through definer functions refuses direct
-- writes outright (`no_direct_*`, as 0150 did for payments and invoices):
--
--   dining_tables       insert, delete: Settings (the floor plan) · update: Settings, Orders (reserve / free a table)
--   facility_bookings   insert, update: Facilities · delete: none
--   guests              update: Front desk (a returning guest's details), Guests (VIP, notes) · insert, delete: none
--   housekeeping_tasks  insert, update: Housekeeping, Rooms, Scan (the app's and the phone app's room buttons) · delete: none
--   kots                update: Kitchen (the phone app's kitchen tab) · insert, delete: none
--   online_orders       update: Online orders (accept / reject) · insert, delete: none
--   order_items         update: Orders, Kitchen (a line's status) · insert, delete: already refused by fence_order_items (0150)
--   orders              update: none (the app changes an order only through RPCs) · insert, delete: fence_orders (0150)
--   reservations        insert: Reservations (a booking taken by phone) · update, delete: none (reservation_set)
--   reviews             update: Reservations (the reply) · insert, delete: none
--   scan_log            insert: Scan · update, delete: none
--   invoices            update: Invoices (the guest's details — guard_invoice_update keeps it to those columns)
--   customers, forecast_runs, loyalty_ledger, network_settings, ota_sync_log, print_jobs, proof_links, surplus_listings,
--   walkins             none at all
--   business_periods, day_closes, night_audits, shift_closes
--                       insert, update: none (delete was refused already)
--
-- Not changed: `bills` (insert/delete refused, update refused by guard_bill_update), `menu_items` (guard_menu_item_write is
-- its module wall), `restaurants` (guard_restaurant_update: by role and column), `admin_context` (self), `payment_gateways`
-- (owner_only), `selftest_runs` (admin_only).
--
-- Restrictive policies, so they narrow what tenant_all allows and never widen it. RPCs (security definer, owned by postgres)
-- and the service role are not affected; no function that runs as the caller writes any of these tables (checked
-- 2026-11-30). A walled insert raises "new row violates row-level security"; a walled update or delete matches no row.
-- Undo: drop the module_wall_* and no_direct_* policies this file creates.

do $$
declare w record; cond text; op text; verb text; pol text;
begin
  -- tbl, sections for insert, for update, for delete. null = this kind of write is not walled here; '{}' = refused outright.
  for w in select * from (values
      ('dining_tables',      array['settings'],               array['settings', 'orders'],               array['settings']),
      ('facility_bookings',  array['facilities'],             array['facilities'],                       '{}'::text[]),
      ('guests',             '{}'::text[],                    array['frontdesk', 'guests'],              '{}'::text[]),
      ('housekeeping_tasks', array['housekeeping', 'rooms', 'scan'], array['housekeeping', 'rooms', 'scan'], '{}'::text[]),
      ('kots',               '{}'::text[],                    array['kitchen'],                          '{}'::text[]),
      ('online_orders',      '{}'::text[],                    array['online-orders'],                    '{}'::text[]),
      ('order_items',        null::text[],                    array['orders', 'kitchen'],                null::text[]),
      ('orders',             null::text[],                    '{}'::text[],                              null::text[]),
      ('reservations',       array['reservations'],           '{}'::text[],                              '{}'::text[]),
      ('reviews',            '{}'::text[],                    array['reservations'],                     '{}'::text[]),
      ('scan_log',           array['scan'],                   '{}'::text[],                              '{}'::text[]),
      ('invoices',           null::text[],                    array['invoices'],                         null::text[]),
      ('customers',          '{}'::text[],                    '{}'::text[],                              '{}'::text[]),
      ('forecast_runs',      '{}'::text[],                    '{}'::text[],                              '{}'::text[]),
      ('loyalty_ledger',     '{}'::text[],                    '{}'::text[],                              '{}'::text[]),
      ('network_settings',   '{}'::text[],                    '{}'::text[],                              '{}'::text[]),
      ('ota_sync_log',       '{}'::text[],                    '{}'::text[],                              '{}'::text[]),
      ('print_jobs',         '{}'::text[],                    '{}'::text[],                              '{}'::text[]),
      ('proof_links',        '{}'::text[],                    '{}'::text[],                              '{}'::text[]),
      ('surplus_listings',   '{}'::text[],                    '{}'::text[],                              '{}'::text[]),
      ('walkins',            '{}'::text[],                    '{}'::text[],                              '{}'::text[]),
      ('business_periods',   '{}'::text[],                    '{}'::text[],                              null::text[]),
      ('day_closes',         '{}'::text[],                    '{}'::text[],                              null::text[]),
      ('night_audits',       '{}'::text[],                    '{}'::text[],                              null::text[]),
      ('shift_closes',       '{}'::text[],                    '{}'::text[],                              null::text[])
    ) as v(tbl, ins, upd, del)
  loop
    if to_regclass('public.' || w.tbl) is null then continue; end if;
    foreach op in array array['insert', 'update', 'delete'] loop
      if op = 'insert' and w.ins is null or op = 'update' and w.upd is null or op = 'delete' and w.del is null then continue; end if;
      cond := (select coalesce(string_agg(format('(select has_module(%L))', m), ' or '), 'false')
                 from unnest(case op when 'insert' then w.ins when 'update' then w.upd else w.del end) m);
      pol := case when cond = 'false' then 'no_direct_' else 'module_wall_' end || op;
      execute format('drop policy if exists %I on public.%I', 'no_direct_' || op, w.tbl);
      execute format('drop policy if exists %I on public.%I', 'module_wall_' || op, w.tbl);
      verb := case op
        when 'insert' then format('for insert to %s with check (%s)', case when cond = 'false' then 'anon, authenticated' else 'authenticated' end, cond)
        when 'update' then format('for update to %s using (%s) with check (%s)', case when cond = 'false' then 'anon, authenticated' else 'authenticated' end, cond, cond)
        else format('for delete to %s using (%s)', case when cond = 'false' then 'anon, authenticated' else 'authenticated' end, cond) end;
      execute format('create policy %I on public.%I as restrictive %s', pol, w.tbl, verb);
    end loop;
  end loop;
end $$;
