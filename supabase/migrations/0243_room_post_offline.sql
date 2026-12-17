-- 0243 — a restaurant order posted to a room is kept on the device when the line is down (2026-12-17, the offline list)
--
-- What was wrong: Post to room (the folio's order list, the bill page's "Or charge to a room") needed the line. With it down
-- the folio's button was disabled and the bill page's failed, so the desk wrote the posting on paper and typed it again later
-- — the last front-desk write of the day that did not keep (front-desk.md, offline: "Still needs the line").
--
-- What it is now: post_order_to_room takes the two arguments 0228 gave check-in and check-out — p_client_id (the device's id
-- for this one posting) and p_at (when it was done) — both defaulting to null, so a call without them is the call it was:
--   · sent again (a lost answer, the queue's next pass): an order already on THIS stay, billed, with a client id given, is the
--     posting already made — it answers done and charges nothing twice. Without a client id, as before: "order not found or
--     already settled".
--   · dated when done: its folio lines (food, GST, liquor and its VAT — _post_order_to_folio, unchanged) take p_at through
--     _offline_at (0228: never ahead of now, a time over three days old replaced by now; no client id → now).
-- Every check stays as it was and in the same order: the stay checked in, the order this property's and open, no bill out on
-- it, the roles that may not (chef, store, housekeeping, employee). The replay answer is reached only for an order not open.
--
-- The signature changes (two arguments added), so the old one is dropped and the new one made in this one transaction; the
-- live code's two-argument call (p_order_id, p_booking_id by name) still resolves. No other function calls it (pg_depend: 0);
-- _post_room_order (room service, 0170) calls _post_order_to_folio directly. Grants as they were: authenticated, service_role.

drop function if exists public.post_order_to_room(uuid, uuid);

create function public.post_order_to_room(p_order_id uuid, p_booking_id uuid, p_client_id uuid default null, p_at timestamptz default null)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare rid uuid := auth_restaurant_id(); ono int; v_at timestamptz := _offline_at(p_at, p_client_id);
begin
  if not exists (select 1 from bookings where id = p_booking_id and restaurant_id = rid and status = 'checked_in') then
    -- 0243: a queued posting that already landed (its order is billed to this very stay) is done; the stay may be checked out since
    if p_client_id is not null and exists (select 1 from orders where id = p_order_id and restaurant_id = rid and booking_id = p_booking_id and status = 'billed') then return; end if;
    raise exception 'guest not checked in';
  end if;
  -- 0098: the order must be this property's and still open (a billed order posted again is charged twice)
  if not exists (select 1 from orders where id = p_order_id and restaurant_id = rid and status = 'open') then
    -- 0243: the same posting sent again — its order is already billed to this stay — answers done, charges nothing twice
    if p_client_id is not null and exists (select 1 from orders where id = p_order_id and restaurant_id = rid and booking_id = p_booking_id and status = 'billed') then return; end if;
    raise exception 'order not found or already settled';
  end if;
  -- 0200: an order whose bill is out is paid through the bill, not charged to the room as well; and only the roles that bill
  if exists (select 1 from bills where order_id = p_order_id and status <> 'void') then raise exception 'this order already has a bill — take payment or void it'; end if;
  if auth_role()::text in ('chef', 'store', 'housekeeping', 'employee') then raise exception 'your role cannot charge an order to a room' using errcode = '42501'; end if;
  select order_no into ono from orders where id = p_order_id;
  update orders set booking_id = p_booking_id, status = 'billed' where id = p_order_id and restaurant_id = rid;
  update order_items set status = 'served' where order_id = p_order_id and status <> 'cancelled';
  update kots set status = 'served' where order_id = p_order_id;
  -- 0225: the food with its GST as before (0155: per dish rate; 0100: only where GST is collected); the liquor with its VAT
  perform _post_order_to_folio(p_order_id, p_booking_id, 'Restaurant order #'||ono, 'GST on order #'||ono, 'order #'||ono);
  -- 0243: a posting kept on a device is dated when it was done (its lines were just written with now())
  if p_client_id is not null then
    update booking_charges set created_at = v_at where booking_id = p_booking_id and ref_type = 'order' and ref_id = p_order_id;
  end if;
  update dining_tables t set status = 'free' where t.id = (select table_id from orders where id = p_order_id)
    and not exists (select 1 from orders where table_id = t.id and status = 'open');
end $function$;

revoke all on function public.post_order_to_room(uuid, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.post_order_to_room(uuid, uuid, uuid, timestamptz) to authenticated, service_role;
