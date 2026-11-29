-- 0199 · The daily writes, offline (the owner, 2026-11-27: "manual billing must work offline too — keep everything on the device
-- and, once online, update it correctly with no mistakes; and mostly the whole application must run offline").
--
-- The outbox (lib/offline/sync.ts) already sends an order, a bill and its payment, the kitchen's moves, the walk-in list and the
-- stock count once the line is back. This lets five more writes wait on the device the same way: the Manual bill, cash in /
-- out, an expense, a room's condition, and a cleaning job taken or finished. Two rules make a late send correct:
--
--   1. **Once.** Each carries the client id the device made it with. A send whose answer was lost, sent again, finds the
--      first one and returns it (manual_order already did; cash_movements and expenses gain `client_id`, unique per property).
--      A job already finished answers "already done" (the outbox drops it as landed); a take already the sender's answers ok.
--   2. **When it happened.** Each carries the moment it was done on the device (`p_at`). `_offline_at` believes it only with a
--      client id (only the outbox sends both), only in the past (a minute of clock drift allowed) and only within three days —
--      the rule 0167 / the 2026-11-17 review set for an order's placed_at; anything else is now(). So an expense typed at 9 pm
--      and sent next morning is yesterday's, and its cash leaves yesterday's drawer; a room marked dirty at 10:00 and sent at
--      11:00 does **not** undo the "clean" someone else set at 10:30 — the newer change wins (set_room_condition compares
--      condition_at).
--
-- Attendance is deliberately not here: a punch is checked by the server for where and when it was made; a time the phone
-- claims would let anyone clock in for an hour they were not there.
--
-- Every function keeps its old arguments (the new ones default to null), its role checks and its grants. The four replaced
-- functions are dropped and made again because their argument lists grow. No new table, so no new policy: the two new columns
-- sit under their tables' existing RLS.

-- 0 · the moment an offline write happened, or now
create or replace function public._offline_at(p_at timestamptz, p_client_id uuid)
returns timestamptz language sql stable set search_path = public as $$
  select case when p_at is null or p_client_id is null or p_at > now() + interval '1 minute' or p_at < now() - interval '3 days'
              then now() else p_at end
$$;
revoke all on function public._offline_at(timestamptz, uuid) from public, anon, authenticated;

-- 1 · the Manual bill: its order is dated when it was typed (0198's body, plus p_placed_at)
drop function if exists public.manual_order(jsonb, order_type, jsonb, text, uuid);
create or replace function public.manual_order(p_lines jsonb, p_type order_type default 'dine_in', p_customer jsonb default '{}'::jsonb,
                                               p_note text default null, p_client_id uuid default null, p_placed_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); oid uuid; it jsonb; pl jsonb; q integer; at timestamptz := _offline_at(p_placed_at, p_client_id);
begin
  if rid is null then raise exception 'not signed in'; end if;
  if p_client_id is not null then
    select id into oid from orders where restaurant_id = rid and client_id = p_client_id;
    if found then return oid; end if;
  end if;
  if p_type not in ('dine_in', 'takeaway') then raise exception 'A manual bill is for eating here or a parcel' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one item' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_lines) > 100 then raise exception 'At most 100 lines on one bill' using errcode = 'P0001'; end if;
  for it in select x from jsonb_array_elements(p_lines) x loop
    perform _manual_line(rid, it);
    begin q := round((it->>'qty')::numeric)::int; exception when others then q := null; end;
    if q is null or q < 1 or q > 999 then raise exception 'A quantity is between 1 and 999' using errcode = 'P0001'; end if;
  end loop;

  insert into orders(restaurant_id, order_no, table_id, type, status, customer_name, customer_phone, notes, created_by, client_id, created_at, synced_at, served_at)
    values (rid, next_number('order'), null, p_type, 'open', nullif(btrim(left(p_customer->>'name', 80)), ''), nullif(btrim(left(p_customer->>'phone', 20)), ''),
            nullif(btrim(left(coalesce(p_note, ''), 200)), ''), auth.uid(), p_client_id, at, now(), at)
    returning id into oid;
  for it in select x from jsonb_array_elements(p_lines) x loop
    pl := _manual_line(rid, it);
    insert into order_items(restaurant_id, order_id, kot_id, menu_item_id, name_snapshot, price_snapshot, qty, notes, status, addons, components, course, created_at)
      values (rid, oid, null, null, pl->>'name', (pl->>'price')::numeric, round((it->>'qty')::numeric)::int,
              nullif(btrim(left(coalesce(it->>'notes', ''), 120)), ''), 'served', '[]'::jsonb, '[]'::jsonb, 1, at);
  end loop;
  return oid;
end $$;
revoke all on function public.manual_order(jsonb, order_type, jsonb, text, uuid, timestamptz) from public, anon;
grant execute on function public.manual_order(jsonb, order_type, jsonb, text, uuid, timestamptz) to authenticated, service_role;

-- 2 · cash in / out (the live body, plus the client id and the moment)
alter table public.cash_movements add column if not exists client_id uuid;
create unique index if not exists cash_movements_client on public.cash_movements (restaurant_id, client_id) where client_id is not null;
drop function if exists public.cash_move(text, numeric, text, text);
create or replace function public.cash_move(p_kind text, p_amount numeric, p_reason text, p_note text default null,
                                            p_client_id uuid default null, p_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); cid uuid;
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if auth_role() not in ('owner', 'manager', 'supervisor', 'cashier') then raise exception 'your role cannot move cash in or out of the drawer' using errcode = '42501'; end if;
  if p_client_id is not null then
    select id into cid from cash_movements where restaurant_id = rid and client_id = p_client_id;
    if found then return cid; end if;                       -- sent again after a lost answer: the first one stands
  end if;
  if p_kind not in ('in', 'out') then raise exception 'kind must be in or out'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'enter an amount above zero'; end if;
  if length(trim(coalesce(p_reason, ''))) < 2 then raise exception 'say what the cash was for'; end if;
  insert into cash_movements(restaurant_id, kind, amount, reason, note, created_by, client_id, created_at)
    values (rid, p_kind, round(p_amount, 2), trim(p_reason), nullif(trim(coalesce(p_note, '')), ''), auth.uid(), p_client_id, _offline_at(p_at, p_client_id)) returning id into cid;
  return cid;
end $$;
revoke all on function public.cash_move(text, numeric, text, text, uuid, timestamptz) from public, anon;
grant execute on function public.cash_move(text, numeric, text, text, uuid, timestamptz) to authenticated, service_role;

-- 3 · an expense (the live body, plus the client id and the moment: "today" is the day it was typed)
alter table public.expenses add column if not exists client_id uuid;
create unique index if not exists expenses_client on public.expenses (restaurant_id, client_id) where client_id is not null;
drop function if exists public.expense_add(date, text, text, numeric, numeric, text, text, text);
create or replace function public.expense_add(p_spent_on date, p_category text, p_payee text, p_amount numeric, p_gst numeric, p_method text, p_ref text, p_note text,
                                              p_client_id uuid default null, p_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); eid uuid; cm uuid; at timestamptz := _offline_at(p_at, p_client_id);
  today date := (at at time zone 'Asia/Kolkata')::date; d date := coalesce(p_spent_on, today);
begin
  if rid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if auth_role()::text not in ('owner', 'manager', 'supervisor', 'cashier') then raise exception 'your role cannot record expenses' using errcode = '42501'; end if;
  if p_client_id is not null then
    select id into eid from expenses where restaurant_id = rid and client_id = p_client_id;
    if found then return eid; end if;                       -- sent again after a lost answer: the first one stands
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'enter an amount above zero'; end if;
  if p_amount > 10000000 then raise exception 'that amount is too large for one expense'; end if;
  if coalesce(p_gst, 0) < 0 or coalesce(p_gst, 0) > p_amount then raise exception 'the GST cannot be more than the amount'; end if;
  if length(trim(coalesce(p_category, ''))) < 2 then raise exception 'choose what it was for'; end if;
  if coalesce(p_method, 'cash') not in ('cash', 'upi', 'card', 'bank') then raise exception 'paid by cash, UPI, card or bank'; end if;
  if d > today + 1 or d < today - 400 then raise exception 'the date must be within the last year'; end if;
  -- cash paid out on the day it was typed leaves that day's drawer — the day it happened, not the day it reached the server
  if coalesce(p_method, 'cash') = 'cash' and d = today then
    insert into cash_movements (restaurant_id, kind, amount, reason, note, created_by, created_at)
    values (rid, 'out', round(p_amount, 2), 'Expense · ' || left(trim(p_category), 40), nullif(left(trim(coalesce(p_payee, '')), 80), ''), auth.uid(), at)
    returning id into cm;
  end if;
  insert into expenses (restaurant_id, spent_on, category, payee, amount, gst_amount, method, ref, note, cash_movement_id, created_by, client_id, created_at)
  values (rid, d, left(trim(p_category), 40), nullif(left(trim(coalesce(p_payee, '')), 80), ''), round(p_amount, 2), round(coalesce(p_gst, 0), 2),
          coalesce(p_method, 'cash'), nullif(left(trim(coalesce(p_ref, '')), 60), ''), nullif(left(trim(coalesce(p_note, '')), 300), ''), cm, auth.uid(), p_client_id, at)
  returning id into eid;
  return eid;
end $$;
revoke all on function public.expense_add(date, text, text, numeric, numeric, text, text, text, uuid, timestamptz) from public, anon;
grant execute on function public.expense_add(date, text, text, numeric, numeric, text, text, text, uuid, timestamptz) to authenticated, service_role;

-- 4 · a room's condition: the newer change wins. A change made on a device at 10:00 and sent at 11:00 does nothing to a room
--     someone else set at 10:30 — it answers 'newer' and the screen shows the room as it is.
drop function if exists public.set_room_condition(uuid, room_condition);
create or replace function public.set_room_condition(p_room_id uuid, p_condition room_condition, p_at timestamptz default null, p_client_id uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); req boolean; at timestamptz := _offline_at(p_at, p_client_id); was timestamptz;
begin
  if rid is null then raise exception 'not signed in'; end if;
  if p_condition = 'inspected' then raise exception 'an inspection is signed off, not set'; end if;
  select condition_at into was from rooms where id = p_room_id and restaurant_id = rid for update;
  if not found then raise exception 'room not found'; end if;
  if was is not null and was > at then return 'newer'; end if;
  select hk_inspect_required into req from restaurants where id = rid;
  update rooms set condition = p_condition, condition_at = at, inspected_by = null,
    status = case
      when p_condition = 'clean' and status = 'cleaning' and not coalesce(req, false) then 'available'
      when p_condition = 'dirty' and status = 'available' then 'cleaning'
      else status end
  where id = p_room_id and restaurant_id = rid;
  return 'ok';
end $$;
revoke all on function public.set_room_condition(uuid, room_condition, timestamptz, uuid) from public, anon;
grant execute on function public.set_room_condition(uuid, room_condition, timestamptz, uuid) to authenticated, service_role;

-- 4b · the trigger that marks a room dirty as it goes into cleaning (the live body) keeps a time the update already set —
--      it stamped now() over set_room_condition's, so a change made offline read as made when it synced
create or replace function public.rooms_condition_follow()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if new.status = 'cleaning' and old.status is distinct from 'cleaning' then
    new.condition := 'dirty';
    if new.condition_at is not distinct from old.condition_at then new.condition_at := now(); end if;
  end if;
  return new;
end $function$;

-- 5 · a cleaning job taken (the live body, plus the moment). A finished job is refused by _clean_job ("That one is already
--     done"), which the outbox reads as landed — sent twice is finished once.
drop function if exists public.clean_take(text, uuid);
create or replace function public.clean_take(p_kind text, p_id uuid, p_at timestamptz default null, p_client_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare j record; me uuid := _clean_me(); k text := p_kind; dept text; at timestamptz := _offline_at(p_at, p_client_id);
begin
  select * into j from _clean_job(p_kind, p_id);
  if j.status = 'in_progress' then
    if j.taken_by = me then return jsonb_build_object('ok', true); end if;
    raise exception '% is already on it', _clean_name(j.taken_by);
  end if;
  if j.assigned_to is distinct from me then
    -- what kind of work it is: a room under repair is Engineering's, a job its department's
    if p_kind = 'room' then select case when h.kind = 'maintenance' then 'job' else 'room' end, case when h.kind = 'maintenance' then 'engineering' end
                              into k, dept from housekeeping_tasks h where h.id = p_id;
    elsif p_kind = 'job' then select j2.department into dept from jobs j2 where j2.id = p_id; end if;
    if _clean_boss(auth_role()::text) then raise exception 'Owners, managers and supervisors give jobs out — tap Assign' using errcode = '42501'; end if;
    if not _clean_fits(k, dept, me) then
      raise exception '%', case k when 'table' then 'Tables are the cleaners'' — ask a supervisor to give it to you'
        when 'room' then 'Rooms are Housekeeping''s — ask a supervisor to give it to you'
        else 'That job is for another team — ask a supervisor to give it to you' end using errcode = '42501';
    end if;
    if j.assigned_to is not null then
      raise exception 'This one is given to % — ask a supervisor to give it to you', _clean_name(j.assigned_to);
    end if;
  end if;
  if p_kind = 'table' then update table_cleanings set status = 'in_progress', taken_by = me, taken_at = at where id = p_id;
  elsif p_kind = 'job' then update jobs set status = 'in_progress', taken_by = me, taken_at = at where id = p_id;
  else update housekeeping_tasks set status = 'in_progress', taken_by = me, taken_at = at where id = p_id; end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.clean_take(text, uuid, timestamptz, uuid) from public, anon;
grant execute on function public.clean_take(text, uuid, timestamptz, uuid) to authenticated, service_role;

-- 6 · a cleaning job finished (the live body, plus the moment)
drop function if exists public.clean_done(text, uuid, text);
create or replace function public.clean_done(p_kind text, p_id uuid, p_note text default null, p_at timestamptz default null, p_client_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare j record; me uuid := _clean_me(); boss boolean := _clean_may_assign(); n text := nullif(left(trim(coalesce(p_note, '')), 300), '');
  at timestamptz := _offline_at(p_at, p_client_id);
begin
  select * into j from _clean_job(p_kind, p_id);
  if not boss then
    if j.status = 'in_progress' and j.taken_by <> me and j.assigned_to is distinct from me then raise exception '% is on it', _clean_name(j.taken_by); end if;
    if j.status = 'pending' and j.assigned_to is not null and j.assigned_to <> me then raise exception 'This one is given to %', _clean_name(j.assigned_to); end if;
  end if;
  if p_kind = 'table' then
    update table_cleanings set status = 'done', done_by = me, done_at = at, taken_by = coalesce(taken_by, me), note = coalesce(n, note) where id = p_id;
  elsif p_kind = 'job' then
    update jobs set status = 'done', done_by = me, done_at = at, taken_by = coalesce(taken_by, me), note = coalesce(n, note) where id = p_id;
  else
    update housekeeping_tasks set status = 'done', done_by = me, taken_by = coalesce(taken_by, me),
           notes = case when n is null then notes else concat_ws(' — ', nullif(notes, ''), n) end where id = p_id;   -- hk_done marks the room clean
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.clean_done(text, uuid, text, timestamptz, uuid) from public, anon;
grant execute on function public.clean_done(text, uuid, text, timestamptz, uuid) to authenticated, service_role;
