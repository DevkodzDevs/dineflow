-- 0227 — What Supabase's advisors flagged, fixed (2026-12-12). No new table, no change to who may read or write what.
--
-- The owner: "check every issue, fix every issue, leave no error". The security and performance advisors on the live project
-- listed four things this file can fix without changing behaviour:
--
-- 1. Five functions had no pinned search_path (function_search_path_mutable). None is security definer and none reads a
--    table outside public, so search_path = public is exactly what they already ran with.
-- 2. 8 row-level policies called auth.uid() bare, which Postgres re-evaluates for every row (auth_rls_initplan).
--    Wrapped as (select auth.uid()) it is evaluated once per statement. Same rows pass; ALTER POLICY keeps name, roles and command.
-- 3. 52 foreign keys had no index on their own column(s) (unindexed_foreign_keys). Deleting a property or a profile then
--    scans each such child table in full
--    (most are small today, so a demo property deletes in ~100 ms either way; it matters as they grow).
-- 4. 20 security-definer TRIGGER functions were executable by anon and authenticated. A trigger function cannot be
--    called directly, and Postgres checks EXECUTE only when a trigger is created, not when it fires, so revoking changes nothing
--    for the triggers — it only takes them off the advisors' list. The other anon-executable definer functions are the guest
--    pages' own calls (online order, feedback, booking, queue, website, signage…) and stay as they are.
--
-- Not here: btree_gist in public (moving it would rebuild the exclusion constraints that use it), leaked-password protection
-- (a Supabase Auth setting), the two permissive SELECT policies on profiles / restaurants (merging them is a behaviour review of
-- its own), and the 30 "unused" indexes (young tables; unused today is not unused at checkout).

-- 1. pinned search_path
alter function public._data_node_id() set search_path = public;
alter function public._job_department(text) set search_path = public;
alter function public._job_target(integer) set search_path = public;
alter function public._mirror_buckets() set search_path = public;
alter function public.apply_ledger() set search_path = public;

-- 2. auth.uid() once per statement, not once per row
alter policy self on public.admin_context
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy chat_announcement_reads_read on public.chat_announcement_reads
  using (((restaurant_id = auth_restaurant_id()) AND ((user_id = (select auth.uid())) OR (role_rank(auth_role()) >= 60))));
alter policy chat_messages_read on public.chat_messages
  using (((restaurant_id = auth_restaurant_id()) AND ((from_id = (select auth.uid())) OR (to_id = (select auth.uid())))));
alter policy self_read on public.platform_admins
  using ((user_id = (select auth.uid())));
alter policy self_read on public.profiles
  using ((id = (select auth.uid())));
alter policy staff_voice_read on public.staff_voice
  using (((restaurant_id = auth_restaurant_id()) AND (((auth_role())::text = 'owner'::text) OR (EXISTS ( SELECT 1
   FROM staff_voice_authors a
  WHERE ((a.voice_id = staff_voice.id) AND (a.author = (select auth.uid()))))))));
alter policy staff_voice_authors_own on public.staff_voice_authors
  using ((author = (select auth.uid())));
alter policy user_prefs_read_own on public.user_prefs
  using ((user_id = (select auth.uid())));

-- 3. an index under every foreign key
create index if not exists addons_group_id_fk_idx on public.addons (group_id);
create index if not exists app_releases_uploaded_by_fk_idx on public.app_releases (uploaded_by);
create index if not exists app_updates_published_by_fk_idx on public.app_updates (published_by);
create index if not exists attendance_challenges_restaurant_id_fk_idx on public.attendance_challenges (restaurant_id);
create index if not exists attendance_passkeys_labourer_id_fk_idx on public.attendance_passkeys (labourer_id);
create index if not exists attendance_passkeys_profile_id_fk_idx on public.attendance_passkeys (profile_id);
create index if not exists attendance_passkeys_restaurant_id_fk_idx on public.attendance_passkeys (restaurant_id);
create index if not exists attendance_punches_labourer_id_fk_idx on public.attendance_punches (labourer_id);
create index if not exists attendance_punches_profile_id_fk_idx on public.attendance_punches (profile_id);
create index if not exists bar_count_lines_restaurant_id_fk_idx on public.bar_count_lines (restaurant_id);
create index if not exists bar_counts_counted_by_fk_idx on public.bar_counts (counted_by);
create index if not exists channel_settlements_channel_id_fk_idx on public.channel_settlements (channel_id);
create index if not exists client_errors_restaurant_id_fk_idx on public.client_errors (restaurant_id);
create index if not exists combo_items_menu_item_id_fk_idx on public.combo_items (menu_item_id);
create index if not exists credit_notes_invoice_id_fk_idx on public.credit_notes (invoice_id);
create index if not exists data_settings_active_server_fk_idx on public.data_settings (active_server);
create index if not exists deliveries_assigned_by_fk_idx on public.deliveries (assigned_by);
create index if not exists deliveries_rider_id_fk_idx on public.deliveries (rider_id);
create index if not exists expenses_cash_movement_id_fk_idx on public.expenses (cash_movement_id);
create index if not exists guest_feedback_table_id_fk_idx on public.guest_feedback (table_id);
create index if not exists jobs_assigned_by_fk_idx on public.jobs (assigned_by);
create index if not exists jobs_assigned_to_fk_idx on public.jobs (assigned_to);
create index if not exists jobs_created_by_fk_idx on public.jobs (created_by);
create index if not exists jobs_done_by_fk_idx on public.jobs (done_by);
create index if not exists jobs_labourer_id_fk_idx on public.jobs (labourer_id);
create index if not exists jobs_room_id_fk_idx on public.jobs (room_id);
create index if not exists jobs_table_id_fk_idx on public.jobs (table_id);
create index if not exists jobs_taken_by_fk_idx on public.jobs (taken_by);
create index if not exists loyalty_ledger_customer_id_fk_idx on public.loyalty_ledger (customer_id);
create index if not exists menu_item_addon_groups_group_id_fk_idx on public.menu_item_addon_groups (group_id);
create index if not exists menu_variants_menu_item_id_fk_idx on public.menu_variants (menu_item_id);
create index if not exists online_orders_customer_id_fk_idx on public.online_orders (customer_id);
create index if not exists online_orders_room_id_fk_idx on public.online_orders (room_id);
create index if not exists outlet_session_restaurant_id_fk_idx on public.outlet_session (restaurant_id);
create index if not exists payroll_lines_profile_id_fk_idx on public.payroll_lines (profile_id);
create index if not exists payroll_lines_restaurant_id_fk_idx on public.payroll_lines (restaurant_id);
create index if not exists property_email_otps_restaurant_id_fk_idx on public.property_email_otps (restaurant_id);
create index if not exists purchase_items_purchase_id_fk_idx on public.purchase_items (purchase_id);
create index if not exists purchase_order_items_po_id_fk_idx on public.purchase_order_items (po_id);
create index if not exists rate_inventory_room_type_id_fk_idx on public.rate_inventory (room_type_id);
create index if not exists recipe_items_ingredient_id_fk_idx on public.recipe_items (ingredient_id);
create index if not exists selftest_runs_ran_by_fk_idx on public.selftest_runs (ran_by);
create index if not exists staff_advances_profile_id_fk_idx on public.staff_advances (profile_id);
create index if not exists staff_leave_decided_by_fk_idx on public.staff_leave (decided_by);
create index if not exists staff_pay_profile_id_fk_idx on public.staff_pay (profile_id);
create index if not exists staff_voice_author_id_fk_idx on public.staff_voice (author_id);
create index if not exists staff_voice_replies_restaurant_id_fk_idx on public.staff_voice_replies (restaurant_id);
create index if not exists table_cleanings_assigned_by_fk_idx on public.table_cleanings (assigned_by);
create index if not exists table_cleanings_assigned_to_fk_idx on public.table_cleanings (assigned_to);
create index if not exists table_cleanings_done_by_fk_idx on public.table_cleanings (done_by);
create index if not exists table_cleanings_taken_by_fk_idx on public.table_cleanings (taken_by);
create index if not exists website_subscriptions_plan_fk_idx on public.website_subscriptions (plan);

-- 4. trigger functions: nobody calls these directly
revoke execute on function public.audit_bills() from public, anon, authenticated;
revoke execute on function public.audit_cash() from public, anon, authenticated;
revoke execute on function public.audit_closes() from public, anon, authenticated;
revoke execute on function public.audit_menu() from public, anon, authenticated;
revoke execute on function public.audit_order_items() from public, anon, authenticated;
revoke execute on function public.audit_orders() from public, anon, authenticated;
revoke execute on function public.audit_payments() from public, anon, authenticated;
revoke execute on function public.audit_po() from public, anon, authenticated;
revoke execute on function public.audit_profiles() from public, anon, authenticated;
revoke execute on function public.audit_restaurant() from public, anon, authenticated;
revoke execute on function public.audit_stock() from public, anon, authenticated;
revoke execute on function public.bill_void_loyalty() from public, anon, authenticated;
revoke execute on function public.consume_recipe() from public, anon, authenticated;
revoke execute on function public.facility_to_folio() from public, anon, authenticated;
revoke execute on function public.hk_done() from public, anon, authenticated;
revoke execute on function public.purchase_to_ledger() from public, anon, authenticated;
revoke execute on function public.queue_kot_print() from public, anon, authenticated;
revoke execute on function public.refresh_rating() from public, anon, authenticated;
revoke execute on function public.stamp_served_at() from public, anon, authenticated;
revoke execute on function public.sync_kot_status() from public, anon, authenticated;
