-- 0219 · Signage schedules — a TV plays another loop at set times of the week (2026-12-08)
--
-- The owner, after 0218: yes to "time schedules — breakfast ads in the morning, dinner ads in the evening".
--
--  1. signage_slots — one TV's times: which days (a bit each, Monday = 1 … Sunday = 64), from and to (minutes after
--     midnight, India time — the business day), and the loop it plays then. `to` before `from` runs past midnight into
--     the next day (a bar's 22:00–02:00). Outside every time the TV plays its own loop (signage_screens.playlist_id),
--     as before. Times of one TV may not overlap; 24 at most. A loop removed takes its times with it.
--  2. signage_screen_schedule(screen, slots) saves one TV's times whole (like signage_playlist_save saves a loop).
--  3. signage_board() gives each TV its `slots`.
--  4. signage_feed() gives the TV its `slots` and every loop they name (`loops`, with their items), so the TV changes loop
--     on the minute by its own clock — set from the answer's `at` — and plays on through a change with no internet: the
--     files of every scheduled loop are downloaded beforehand. The version includes the times and those loops.
--
-- Additive: one table, two helpers, one write; signage_board and signage_feed re-made with more in their answers.

-- ─────────────────────────── 1 · the times ───────────────────────────
create table if not exists public.signage_slots (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  screen_id uuid not null references public.signage_screens(id) on delete cascade,
  playlist_id uuid not null references public.signage_playlists(id) on delete cascade,
  days smallint not null check (days between 1 and 127),
  start_min smallint not null check (start_min between 0 and 1439),
  end_min smallint not null check (end_min between 0 and 1439),
  position int not null,
  created_at timestamptz not null default now(),
  check (start_min <> end_min),
  unique (screen_id, position)
);
create index if not exists signage_slots_playlist on public.signage_slots (playlist_id);
create index if not exists signage_slots_restaurant on public.signage_slots (restaurant_id);

alter table public.signage_slots enable row level security;
revoke all on public.signage_slots from anon, authenticated;
grant select on public.signage_slots to authenticated;
drop policy if exists signage_slots_read on public.signage_slots;
create policy signage_slots_read on public.signage_slots for select to authenticated
  using (restaurant_id = auth_restaurant_id() and auth_role()::text in ('owner', 'manager'));

-- ─────────────────────────── 2 · helpers ───────────────────────────
/** One TV's times, in order, as the page and the TV read them. */
create or replace function public._signage_slots_json(p_screen uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', sl.id, 'days', sl.days, 'start', sl.start_min, 'end', sl.end_min,
           'playlist_id', sl.playlist_id) order by sl.position), '[]'::jsonb)
    from signage_slots sl where sl.screen_id = p_screen;
$$;
revoke all on function public._signage_slots_json(uuid) from public, anon, authenticated;

/** One loop as the TV plays it: its settings and its items (a picture's seconds already its own or the loop's). */
create or replace function public._signage_feed_loop(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'playlist', jsonb_build_object('id', p.id, 'name', p.name, 'loop', p.repeats, 'transition', p.transition, 'fit', p.fit, 'seconds', p.seconds),
           'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'kind', m.kind, 'path', m.object_path, 'mime', m.mime, 'bytes', m.bytes,
                        'seconds', coalesce(i.seconds, p.seconds), 'duration_ms', m.duration_ms) order by i.position)
                      from signage_items i join signage_media m on m.id = i.media_id where i.playlist_id = p.id), '[]'::jsonb))
    from signage_playlists p where p.id = p_id;
$$;
revoke all on function public._signage_feed_loop(uuid) from public, anon, authenticated;

-- ─────────────────────────── 3 · saving one TV's times ───────────────────────────
/** Replace one TV's times with `p_slots` — [{days, start, end, playlist_id}] in order. Each loop must be this property's,
 *  days 1–127, from and to 0–1439 and not equal; no two times of the TV may share a minute of the week. Answers the
 *  saved times. */
create or replace function public.signage_screen_schedule(p_screen uuid, p_slots jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); e jsonb; i int := 0; a int; b int;
begin
  if not exists (select 1 from signage_screens where id = p_screen and restaurant_id = rid) then raise exception 'that TV is not here any more'; end if;
  if p_slots is null or jsonb_typeof(p_slots) <> 'array' then raise exception 'the times did not arrive'; end if;
  if jsonb_array_length(p_slots) > 24 then raise exception 'a TV keeps 24 times at most'; end if;
  for e in select x from jsonb_array_elements(p_slots) x loop
    i := i + 1;
    -- a missing key's jsonb_typeof is null, so each is coalesced: a null in this test would let the time through
    if jsonb_typeof(e) <> 'object' or coalesce(jsonb_typeof(e->'days'), '') <> 'number' or coalesce(jsonb_typeof(e->'start'), '') <> 'number'
       or coalesce(jsonb_typeof(e->'end'), '') <> 'number' or coalesce(jsonb_typeof(e->'playlist_id'), '') <> 'string' then
      raise exception 'time %: days, from, to and a loop are needed', i;
    end if;
    if (e->>'days')::numeric not between 1 and 127 or (e->>'days')::numeric % 1 <> 0 then raise exception 'time %: pick at least one day', i; end if;
    a := (e->>'start')::int; b := (e->>'end')::int;
    if a not between 0 and 1439 or b not between 0 and 1439 then raise exception 'time %: from and to must be a time of day', i; end if;
    if a = b then raise exception 'time %: from and to cannot be the same', i; end if;
    if (e->>'playlist_id') !~ '^[0-9a-f-]{36}$'
       or not exists (select 1 from signage_playlists where id = (e->>'playlist_id')::uuid and restaurant_id = rid) then
      raise exception 'time %: that loop is not here any more', i;
    end if;
  end loop;
  -- no two times share a minute of the week: each day ticked is a stretch [from, from + length) in minutes from Monday
  -- 00:00; past Sunday midnight it carries on from Monday 00:00.
  select x.k, y.k into a, b
    from (with s as (select o::int as k, (e2->>'days')::int as d, (e2->>'start')::int as f, (e2->>'end')::int as t
                       from jsonb_array_elements(p_slots) with ordinality as q(e2, o)),
               sp as (select k, dd * 1440 + f as lo, dd * 1440 + f + ((t - f + 1440) % 1440) as hi
                        from s, generate_series(0, 6) dd where (d >> dd) & 1 = 1)
          select k, lo, least(hi, 10080) as hi from sp union all select k, 0, hi - 10080 from sp where hi > 10080) x
    join (with s as (select o::int as k, (e2->>'days')::int as d, (e2->>'start')::int as f, (e2->>'end')::int as t
                       from jsonb_array_elements(p_slots) with ordinality as q(e2, o)),
               sp as (select k, dd * 1440 + f as lo, dd * 1440 + f + ((t - f + 1440) % 1440) as hi
                        from s, generate_series(0, 6) dd where (d >> dd) & 1 = 1)
          select k, lo, least(hi, 10080) as hi from sp union all select k, 0, hi - 10080 from sp where hi > 10080) y
      on x.k < y.k and x.lo < y.hi and y.lo < x.hi
   order by x.k, y.k limit 1;
  if a is not null and b is not null then raise exception 'times % and % overlap', a, b; end if;

  delete from signage_slots where screen_id = p_screen;
  insert into signage_slots (restaurant_id, screen_id, playlist_id, days, start_min, end_min, position)
    select rid, p_screen, (e2->>'playlist_id')::uuid, (e2->>'days')::smallint, (e2->>'start')::smallint, (e2->>'end')::smallint, o::int
      from jsonb_array_elements(p_slots) with ordinality as q(e2, o);
  update signage_screens set updated_at = now() where id = p_screen;
  return _signage_slots_json(p_screen);
end $$;
revoke all on function public.signage_screen_schedule(uuid, jsonb) from public, anon;
grant execute on function public.signage_screen_schedule(uuid, jsonb) to authenticated, service_role;

-- ─────────────────────────── 4 · the page: each TV with its times ───────────────────────────
create or replace function public.signage_board() returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); pl uuid;
begin
  if not exists (select 1 from signage_playlists where restaurant_id = rid) then
    insert into signage_playlists (restaurant_id, name) values (rid, 'Main loop') returning id into pl;
  end if;
  if not exists (select 1 from signage_screens where restaurant_id = rid) then
    insert into signage_screens (restaurant_id, name, playlist_id)
      values (rid, 'Main TV', coalesce(pl, (select id from signage_playlists where restaurant_id = rid order by created_at limit 1)));
  end if;
  return jsonb_build_object(
    'screens', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'key', s.key, 'playlist_id', s.playlist_id,
                    'orientation', s.orientation, 'last_seen_at', s.last_seen_at, 'slots', _signage_slots_json(s.id)) order by s.created_at)
                  from signage_screens s where s.restaurant_id = rid), '[]'::jsonb),
    'playlists', coalesce((select jsonb_agg(_signage_playlist_json(p.id) order by p.created_at) from signage_playlists p where p.restaurant_id = rid), '[]'::jsonb),
    'media', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'name', m.name, 'path', m.object_path, 'bytes', m.bytes,
                    'mime', m.mime, 'width', m.width, 'height', m.height, 'duration_ms', m.duration_ms, 'created_at', m.created_at) order by m.created_at desc)
                  from signage_media m where m.restaurant_id = rid), '[]'::jsonb),
    'used', coalesce((select sum(bytes) from signage_media where restaurant_id = rid), 0),
    'cap', _signage_cap(),
    'at', now());
end $$;
revoke all on function public.signage_board() from public, anon;
grant execute on function public.signage_board() to authenticated, service_role;

-- ─────────────────────────── 5 · the TV: its times and their loops ───────────────────────────
create or replace function public.signage_feed(p_key text, p_have text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s signage_screens; r restaurants; feats text[]; ver text; p signage_playlists; dl jsonb;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{16,64}$' then return null; end if;
  select * into s from signage_screens where key = p_key;
  if s.id is null then return null; end if;
  select * into r from restaurants where id = s.restaurant_id and membership_state_for(id) in ('trial', 'active');
  if r.id is null then return null; end if;
  feats := coalesce(r.enabled_features,
                    (select pl.features from plans pl where pl.is_active and r.property_type::text = any(pl.property_types) order by pl.key limit 1),
                    default_features());
  if not ('signage' = any(feats)) then return null; end if;
  if s.last_seen_at is null or s.last_seen_at < now() - interval '1 minute' then
    update signage_screens set last_seen_at = now() where id = s.id;
  end if;
  select * into p from signage_playlists where id = s.playlist_id;
  ver := md5(concat_ws('|', s.updated_at, s.orientation, p.id, p.updated_at, r.name, r.logo_url,
           (select string_agg(concat_ws(',', sl.days, sl.start_min, sl.end_min, sl.playlist_id, pp.updated_at), ';' order by sl.position)
              from signage_slots sl join signage_playlists pp on pp.id = sl.playlist_id where sl.screen_id = s.id)));
  if p_have is not null and p_have = ver then return jsonb_build_object('same', true, 'at', now()); end if;
  dl := case when p.id is null then null else _signage_feed_loop(p.id) end;
  return jsonb_build_object(
    'version', ver, 'name', r.name, 'logo', r.logo_url,
    'screen', jsonb_build_object('id', s.id, 'name', s.name, 'orientation', s.orientation),
    'playlist', dl->'playlist',
    'items', coalesce(dl->'items', '[]'::jsonb),
    'slots', (select coalesce(jsonb_agg(jsonb_build_object('days', sl.days, 'start', sl.start_min, 'end', sl.end_min, 'playlist_id', sl.playlist_id)
                order by sl.position), '[]'::jsonb) from signage_slots sl where sl.screen_id = s.id),
    'loops', (select coalesce(jsonb_agg(_signage_feed_loop(x.pid)), '[]'::jsonb)
                from (select distinct sl.playlist_id as pid from signage_slots sl where sl.screen_id = s.id
                       and sl.playlist_id is distinct from s.playlist_id) x),
    'at', now());
end $$;
revoke all on function public.signage_feed(text, text) from public;
grant execute on function public.signage_feed(text, text) to anon, authenticated, service_role;
