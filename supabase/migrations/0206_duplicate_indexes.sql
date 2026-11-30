-- 0206 · Duplicate indexes (2026-11-30, launch list B5).
--
-- Twelve pairs of indexes on public tables cover the same columns. Every copy is written on every insert and update and
-- takes disk on a small instance, for nothing. Found from the catalog (same table, columns, operator classes, expressions,
-- predicate and access method), checked for direction and collation, with 96 days of usage counters (stats reset
-- 2026-08-25). No index here backs a constraint, and nothing depends on any of them (pg_depend).
--
-- Dropped — the six exact twins (same direction): the copy that does NOT back a unique constraint, else the unused one.
-- Dropped — three that differ only in direction (DESC on the last column) and were NEVER used in 96 days.
-- KEPT — the three direction pairs where both are used (kots, orders, labour_attendance): a mixed ORDER BY may need the
--        other direction, and the gain is not worth the guess.
--
-- No data changes. To undo, recreate from the definitions in each line's comment.

-- exact twins
drop index if exists public.bookings_room_dates_idx;        -- = bookings_room_active_idx (room_id, check_in, check_out) WHERE status IN (reserved, checked_in); 0 scans
drop index if exists public.bookings_rid_status_idx;        -- = bookings_rid_status_dates_idx (restaurant_id, status, check_in, check_out); 10,630 scans vs 127,403
drop index if exists public.business_period_idx;            -- = the unique business_periods_restaurant_id_period_key (restaurant_id, period)
drop index if exists public.print_jobs_queue_idx;           -- = print_jobs_rid_idx (restaurant_id, status, created_at); 0 scans
drop index if exists public.profiles_restaurant_idx;        -- = profiles_rid_idx (restaurant_id); 0 scans
drop index if exists public.recipe_items_menu_idx;          -- = the unique recipe_items_menu_item_id_ingredient_id_key (menu_item_id, ingredient_id)

-- direction-only twins never used
drop index if exists public.forecast_date_idx;              -- (restaurant_id, for_date DESC); 0 scans; the unique (restaurant_id, for_date) stays
drop index if exists public.invoices_restaurant_idx;        -- (restaurant_id, issued_at); 0 scans; invoices_rid_issued_idx (… issued_at DESC) stays
drop index if exists public.ledger_ing_idx;                 -- (ingredient_id, created_at); 0 scans; stock_ledger_ing_idx (… created_at DESC) stays
