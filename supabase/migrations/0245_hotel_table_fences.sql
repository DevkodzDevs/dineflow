-- 0245 — role fences on five tables a low role could rewrite straight through the API (A-to-Z test F7, 2026-12-19).
--
-- Found on staging (same 350 policies as live), each as its own login, every change rolled back:
--   room attendant (housekeeping)  room_types: base_rate set to 1 on all 4, all 4 deleted   (module wall: Rooms)
--   front office associate         rate_inventory: all 392 rows deleted                    (roles list had frontdesk)
--   F&B cashier                    labour_payments: all 7 deleted                          (roles list had cashier)
--   store keeper                   purchases: all 7 deleted, and their 175 lines            (module wall: Inventory)
--   floor supervisor               rate_inventory and room_types deletable
--
-- What the screens write directly (grep of apps/, 2026-12-19): purchases + purchase_items INSERT (inventory/actions.ts),
-- labour_payments INSERT (labour/actions.ts), room_types INSERT/UPDATE (rooms/actions.ts saveRoomType). Nothing in the app
-- updates or deletes these directly, and nothing writes rate_inventory directly (the rate screens go through definer RPCs).
-- No caller-run (non-definer) function writes any of the five. None has FORCE ROW LEVEL SECURITY, so the definer RPCs
-- (owned by postgres) and the service role are untouched; a cascade from deleting a property is a referential action and
-- is not subject to RLS either.
--
-- Additive: restrictive policies only, nothing dropped. A refused insert raises 42501; a refused update or delete changes
-- 0 rows silently (rooms/actions.ts checks the count for room types).

-- rate_inventory: no direct writes at all
create policy no_direct_insert on public.rate_inventory as restrictive for insert to authenticated, anon with check (false);
create policy no_direct_update on public.rate_inventory as restrictive for update to authenticated, anon using (false);
create policy no_direct_delete on public.rate_inventory as restrictive for delete to authenticated, anon using (false);

-- purchases and their lines: added by the Pantry screen, never edited or deleted directly
create policy no_direct_update on public.purchases as restrictive for update to authenticated, anon using (false);
create policy no_direct_delete on public.purchases as restrictive for delete to authenticated, anon using (false);
create policy no_direct_update on public.purchase_items as restrictive for update to authenticated, anon using (false);
create policy no_direct_delete on public.purchase_items as restrictive for delete to authenticated, anon using (false);

-- labour payments: added by the Labour screen, never edited or deleted directly
create policy no_direct_update on public.labour_payments as restrictive for update to authenticated, anon using (false);
create policy no_direct_delete on public.labour_payments as restrictive for delete to authenticated, anon using (false);

-- room types carry the room rate: added and changed by the owner, a manager or a supervisor; never deleted directly
create policy room_types_roles_insert on public.room_types as restrictive for insert to authenticated, anon
  with check ((select auth_role())::text = any (array['owner', 'manager', 'supervisor']));
create policy room_types_roles_update on public.room_types as restrictive for update to authenticated, anon
  using ((select auth_role())::text = any (array['owner', 'manager', 'supervisor']))
  with check ((select auth_role())::text = any (array['owner', 'manager', 'supervisor']));
create policy no_direct_delete on public.room_types as restrictive for delete to authenticated, anon using (false);

notify pgrst, 'reload schema';
