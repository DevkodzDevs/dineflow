-- 0231 — Per-address limits on the public writes (launch list B3b, 2026-12-17).
--
-- Until now a guest page's writes — an order, a table or room booking, a queue place, an online check-in, a waiter call,
-- a coupon or tracking lookup, a pay-link review or "I've paid", the Try-demo sandbox — could be called by anyone holding
-- the public (anon) key, straight at the database's API. They have per-phone, per-place and per-property limits (0098,
-- 0109), but nothing per sender: one address could cycle phone numbers, or spread across every listed property.
--
-- The owner's choice (2026-12-17, decisions.md): every public write goes through the app's server, which knows the
-- visitor's address and sends the database only a keyed daily fingerprint of it (HMAC-SHA256 of the address and the IST
-- date, as 0109's feedback limit). The address itself never reaches the database. For the fingerprint to be trusted the
-- database must refuse these calls from anyone else, so:
--
--   * visitor_gate(fingerprint, kind) — one more hit for this visitor and kind, or an exception in plain words when the
--     visitor's window is full. Service role only. Called by the app before each public write (lib/visitor.ts). A hit is
--     counted when the gate lets it through, whether the write after it succeeds or not (two calls, two transactions).
--   * The public writes lose anon's and authenticated's EXECUTE; the service role keeps it. Their bodies do not change.
--
-- The limits are per visitor across all of DineFlow and sized for a busy restaurant's or hotel's own guest Wi-Fi, where
-- every guest shares one address (a 40-table QR rush, a tour group checking in). The per-place limits stay underneath.
--
-- Left with anon on purpose: report_client_error (the crash log must work when the app itself does not), website_hit (a
-- tally, keeps nothing about the visitor), and the machine writes that carry their own secret token (box_push, box_sync,
-- data_node_call, ingest_online_order, delivery_rider_set, proof_open, signage_feed, signage_now).

create or replace function public.visitor_gate(p_visitor text, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare
  h text := nullif(left(regexp_replace(lower(coalesce(p_visitor, '')), '[^a-f0-9]', '', 'g'), 64), '');
  lim integer; win interval; msg text;
begin
  select l.n, l.w, l.m into lim, win, msg from (values
    ('order',    200, interval '1 hour', 'Too many orders from this connection just now. Please wait a little, or ask the staff.'),
    ('reserve',   30, interval '1 hour', 'Too many table bookings from this connection just now. Please call the restaurant.'),
    ('call',     200, interval '1 hour', 'Too many calls from this connection just now. Please wave to the staff.'),
    ('coupon',    60, interval '1 hour', 'Too many codes tried from this connection. Please try again later.'),
    ('track',     60, interval '1 hour', 'Too many look-ups from this connection. Please try again later, or call the restaurant.'),
    ('review',    60, interval '1 hour', 'Too many reviews from this connection just now. Please try again later.'),
    ('claim',     60, interval '1 hour', 'Too many payment notes from this connection just now. Please tell the counter.'),
    ('book',      10, interval '1 hour', 'Too many room bookings from this connection just now. Please call the property.'),
    ('queue',     60, interval '1 hour', 'Too many queue joins from this connection just now. Please ask at the door.'),
    ('unqueue',  120, interval '1 hour', 'Please ask at the door.'),
    ('checkin',  100, interval '1 hour', 'Too many check-ins from this connection just now. Please finish at the front desk.'),
    ('demo',       5, interval '1 hour', 'Too many demo properties from this connection. Please try again in an hour.')
  ) as l(k, n, w, m) where l.k = p_kind;
  if lim is null then raise exception 'visitor_gate: unknown kind' using errcode = '22023'; end if;
  if h is null then return; end if;                         -- no address known (a local server): the other limits hold
  if not _hit('ip:' || p_kind || ':' || h, lim, win) then raise exception '%', msg; end if;
end $$;
revoke execute on function public.visitor_gate(text, text) from public, anon, authenticated;
grant execute on function public.visitor_gate(text, text) to service_role;

-- the public writes: the app's server only
revoke execute on function public.dine_order(text, jsonb, jsonb, text, text, uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.dine_reserve(text, jsonb, date, time without time zone, integer, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.dine_call(text, text, text) from public, anon, authenticated;
revoke execute on function public.dine_coupon(text, text, numeric, text) from public, anon, authenticated;
revoke execute on function public.dine_track(text, text) from public, anon, authenticated;
revoke execute on function public.feedback_submit(text, text, integer, text[], text, text, text) from public, anon, authenticated;
revoke execute on function public.feedback_submit(text, text, integer, text[], text, text, text, text) from public, anon, authenticated;
revoke execute on function public.pay_link_review(text, integer, text, text) from public, anon, authenticated;
revoke execute on function public.pay_link_claim(text, text) from public, anon, authenticated;
revoke execute on function public.public_book(text, uuid, date, date, jsonb, integer, integer) from public, anon, authenticated;
revoke execute on function public.queue_join(text, text, text, integer, text, boolean) from public, anon, authenticated;
revoke execute on function public.queue_leave(text) from public, anon, authenticated;
revoke execute on function public.checkin_submit(text, jsonb) from public, anon, authenticated;
revoke execute on function public.create_demo_sandbox(property_type) from public, anon, authenticated;

grant execute on function public.dine_order(text, jsonb, jsonb, text, text, uuid, text, text, text) to service_role;
grant execute on function public.dine_reserve(text, jsonb, date, time without time zone, integer, text, text, uuid) to service_role;
grant execute on function public.dine_call(text, text, text) to service_role;
grant execute on function public.dine_coupon(text, text, numeric, text) to service_role;
grant execute on function public.dine_track(text, text) to service_role;
grant execute on function public.feedback_submit(text, text, integer, text[], text, text, text) to service_role;
grant execute on function public.feedback_submit(text, text, integer, text[], text, text, text, text) to service_role;
grant execute on function public.pay_link_review(text, integer, text, text) to service_role;
grant execute on function public.pay_link_claim(text, text) to service_role;
grant execute on function public.public_book(text, uuid, date, date, jsonb, integer, integer) to service_role;
grant execute on function public.queue_join(text, text, text, integer, text, boolean) to service_role;
grant execute on function public.queue_leave(text) to service_role;
grant execute on function public.checkin_submit(text, jsonb) to service_role;
grant execute on function public.create_demo_sandbox(property_type) to service_role;
