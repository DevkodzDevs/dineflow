-- 0218 · Signage — the property's own pictures and videos on its TVs, in a loop (2026-12-08)
--
-- The owner: "a screen option like the LED TV controller in restaurants and hotels — upload ads, images or videos and it
-- keeps running in loop mode; carousel, image sliders; whatever we select and run, if we choose loop it keeps looping."
--
--  1. signage_media — the property's library: a picture or a video in the public bucket `signage`, one folder per
--     property (<property id>/…). Size and type are read from the stored object itself, never from the browser. A
--     property keeps at most 250 MB (_signage_cap) and 300 files; a file is 50 MB at most (the bucket's limit).
--  2. signage_playlists — a loop: its name, Loop forever or Play once, the transition (fade / slide / none), how a
--     picture fills the screen (cover / contain) and how long a picture stays (seconds). signage_items are its pictures
--     and videos in order; a picture may carry its own seconds, a video plays to its end.
--  3. signage_screens — a TV: its name, its own secret key (the link /screen/tv/<key>), the loop it plays, which way the
--     TV is mounted (landscape, or portrait turned left / right) and when it last asked for its feed.
--  4. Writes only through definer RPCs that check the caller (owner or manager of this property, the add-on on):
--     signage_board (the whole page; makes the first loop and the first TV), signage_media_add, signage_media_remove,
--     signage_playlist_save, signage_playlist_remove, signage_screen_save, signage_screen_rotate, signage_screen_remove.
--     The tables have no write grant for the API roles.
--  5. signage_feed(key, have) is the TV's only call (anon, like screen_feed): what to play — or {same:true} when nothing
--     changed since `have`, so a TV asking every 30 s moves a few bytes, not the whole list. It notes last_seen_at at most
--     once a minute. A wrong or rotated key, a closed property or the add-on off answer null.
--  6. An add-on, 'signage' (on by default — default_features() re-made with it).

-- ─────────────────────────── 1 · the bucket ───────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signage', 'signage', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists signage_select on storage.objects;
create policy signage_select on storage.objects for select to authenticated
  using (bucket_id = 'signage' and (storage.foldername(name))[1] = public.auth_restaurant_id()::text and public.auth_role()::text in ('owner', 'manager'));
drop policy if exists signage_insert on storage.objects;
create policy signage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'signage' and (storage.foldername(name))[1] = public.auth_restaurant_id()::text and public.auth_role()::text in ('owner', 'manager'));
drop policy if exists signage_update on storage.objects;
create policy signage_update on storage.objects for update to authenticated
  using (bucket_id = 'signage' and (storage.foldername(name))[1] = public.auth_restaurant_id()::text and public.auth_role()::text in ('owner', 'manager'))
  with check (bucket_id = 'signage' and (storage.foldername(name))[1] = public.auth_restaurant_id()::text and public.auth_role()::text in ('owner', 'manager'));
drop policy if exists signage_delete on storage.objects;
create policy signage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'signage' and (storage.foldername(name))[1] = public.auth_restaurant_id()::text and public.auth_role()::text in ('owner', 'manager'));

-- ─────────────────────────── 2 · the tables ───────────────────────────
create table if not exists public.signage_media (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  kind text not null check (kind in ('image', 'video')),
  name text not null check (length(name) between 1 and 120),
  object_path text not null unique,
  bytes bigint not null check (bytes >= 0),
  mime text not null,
  width int check (width is null or width between 1 and 20000),
  height int check (height is null or height between 1 and 20000),
  duration_ms int check (duration_ms is null or duration_ms between 0 and 14400000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists signage_media_restaurant on public.signage_media (restaurant_id, created_at desc);
create index if not exists signage_media_created_by on public.signage_media (created_by);

create table if not exists public.signage_playlists (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  repeats boolean not null default true,          -- "loop" is a PL/pgSQL word: p.loop cannot be read inside a function
  transition text not null default 'fade' check (transition in ('fade', 'slide', 'none')),
  fit text not null default 'cover' check (fit in ('cover', 'contain')),
  seconds int not null default 8 check (seconds between 2 and 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists signage_playlists_restaurant on public.signage_playlists (restaurant_id, created_at);

create table if not exists public.signage_items (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.signage_playlists(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  media_id uuid not null references public.signage_media(id) on delete cascade,
  position int not null check (position >= 0),
  seconds int check (seconds is null or seconds between 2 and 600),
  unique (playlist_id, position)
);
create index if not exists signage_items_media on public.signage_items (media_id);
create index if not exists signage_items_restaurant on public.signage_items (restaurant_id);

create table if not exists public.signage_screens (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  key text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  playlist_id uuid references public.signage_playlists(id) on delete set null,
  orientation text not null default 'landscape' check (orientation in ('landscape', 'portrait_left', 'portrait_right')),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists signage_screens_restaurant on public.signage_screens (restaurant_id, created_at);
create index if not exists signage_screens_playlist on public.signage_screens (playlist_id);

alter table public.signage_media enable row level security;
alter table public.signage_playlists enable row level security;
alter table public.signage_items enable row level security;
alter table public.signage_screens enable row level security;
revoke all on public.signage_media, public.signage_playlists, public.signage_items, public.signage_screens from anon, authenticated;
grant select on public.signage_media, public.signage_playlists, public.signage_items, public.signage_screens to authenticated;

drop policy if exists signage_media_read on public.signage_media;
create policy signage_media_read on public.signage_media for select to authenticated
  using (restaurant_id = auth_restaurant_id() and auth_role()::text in ('owner', 'manager'));
drop policy if exists signage_playlists_read on public.signage_playlists;
create policy signage_playlists_read on public.signage_playlists for select to authenticated
  using (restaurant_id = auth_restaurant_id() and auth_role()::text in ('owner', 'manager'));
drop policy if exists signage_items_read on public.signage_items;
create policy signage_items_read on public.signage_items for select to authenticated
  using (restaurant_id = auth_restaurant_id() and auth_role()::text in ('owner', 'manager'));
drop policy if exists signage_screens_read on public.signage_screens;
create policy signage_screens_read on public.signage_screens for select to authenticated
  using (restaurant_id = auth_restaurant_id() and auth_role()::text in ('owner', 'manager'));

-- ─────────────────────────── 3 · who may, and how much ───────────────────────────
/** The caller's property, when they may run its signage: signed in, the owner or a manager, the add-on on. */
create or replace function public._signage_rid() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id();
begin
  if rid is null or auth.uid() is null then raise exception 'sign in to a property first' using errcode = '42501'; end if;
  if coalesce(auth_role()::text, '') not in ('owner', 'manager') then raise exception 'only the owner or a manager can change the TV screens' using errcode = '42501'; end if;
  if not has_feature('signage') then raise exception 'Signage is switched off for this property' using errcode = '42501'; end if;
  return rid;
end $$;
revoke all on function public._signage_rid() from public, anon, authenticated;

/** How much one property may keep: 250 MB (Supabase Free holds 1 GB for every property together — raise it on Pro). */
create or replace function public._signage_cap() returns bigint language sql immutable set search_path = public as $$ select 262144000::bigint $$;
revoke all on function public._signage_cap() from public, anon, authenticated;

/** A tidy name, or an exception that says what is wrong. */
create or replace function public._signage_name(p text, p_max int) returns text
language plpgsql immutable set search_path = public as $$
declare n text := btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:]]', '', 'g'));
begin
  if n = '' then raise exception 'give it a name'; end if;
  if length(n) > p_max then raise exception 'that name is too long (% letters at most)', p_max; end if;
  return n;
end $$;
revoke all on function public._signage_name(text, int) from public, anon, authenticated;

/** One loop with its items, as the page and the TV read it. */
create or replace function public._signage_playlist_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'loop', p.repeats, 'transition', p.transition, 'fit', p.fit, 'seconds', p.seconds,
           'updated_at', p.updated_at,
           'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'media_id', i.media_id, 'seconds', i.seconds) order by i.position)
                                from signage_items i where i.playlist_id = p.id), '[]'::jsonb))
    from signage_playlists p where p.id = p_id;
$$;
revoke all on function public._signage_playlist_json(uuid) from public, anon, authenticated;

-- ─────────────────────────── 4 · the page ───────────────────────────
/** The whole Signage page in one call: the TVs, the loops, the library and the space used. The first visit makes a loop
 *  ("Main loop") and a TV ("Main TV") that plays it, so there is always a link to open. */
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
                    'orientation', s.orientation, 'last_seen_at', s.last_seen_at) order by s.created_at)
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

-- ─────────────────────────── 5 · the library ───────────────────────────
/** Register a file the browser has just sent to <property id>/… in the bucket. Its size and type are the stored
 *  object's own; a file past the property's 250 MB or 300 files is refused (the caller then removes the object). */
create or replace function public.signage_media_add(p_path text, p_name text, p_width int default null, p_height int default null, p_duration_ms int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); o record; sz bigint; mt text; k text; used bigint; m signage_media;
begin
  if p_path is null or p_path !~ ('^' || rid::text || '/[^/]+$') or p_path ~ '\.\.' then raise exception 'that file is not in this property''s folder' using errcode = '42501'; end if;
  select metadata into o from storage.objects where bucket_id = 'signage' and name = p_path;
  if not found then raise exception 'the file did not arrive — try again'; end if;
  sz := coalesce((o.metadata->>'size')::bigint, 0);
  mt := lower(coalesce(o.metadata->>'mimetype', ''));
  k := case when mt like 'image/%' then 'image' when mt like 'video/%' then 'video' end;
  if k is null then raise exception 'only pictures (JPG, PNG, WebP, GIF) and videos (MP4, WebM) can go on a TV'; end if;
  if sz > 52428800 then raise exception 'a file is 50 MB at most'; end if;
  if (select count(*) from signage_media where restaurant_id = rid) >= 300 then raise exception 'the library holds 300 files at most — remove some first'; end if;
  used := coalesce((select sum(bytes) from signage_media where restaurant_id = rid), 0);
  if used + sz > _signage_cap() then
    raise exception 'the TV library is full (% MB of % MB used) — remove something first', round(used / 1048576.0), round(_signage_cap() / 1048576.0);
  end if;
  insert into signage_media (restaurant_id, kind, name, object_path, bytes, mime, width, height, duration_ms, created_by)
  values (rid, k, _signage_name(p_name, 120), p_path, sz, mt,
          case when p_width between 1 and 20000 then p_width end, case when p_height between 1 and 20000 then p_height end,
          case when k = 'video' and p_duration_ms between 0 and 14400000 then p_duration_ms end, auth.uid())
  returning * into m;
  return jsonb_build_object('id', m.id, 'kind', m.kind, 'name', m.name, 'path', m.object_path, 'bytes', m.bytes, 'mime', m.mime,
           'width', m.width, 'height', m.height, 'duration_ms', m.duration_ms, 'created_at', m.created_at);
end $$;
revoke all on function public.signage_media_add(text, text, int, int, int) from public, anon;
grant execute on function public.signage_media_add(text, text, int, int, int) to authenticated, service_role;

/** Take a file out of the library and out of every loop that has it (those loops count as changed, so their TVs move
 *  on). Answers the object's path — the caller removes the object from the bucket. */
create or replace function public.signage_media_remove(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); path text;
begin
  update signage_playlists set updated_at = now()
   where restaurant_id = rid and id in (select playlist_id from signage_items where media_id = p_id and restaurant_id = rid);
  delete from signage_media where id = p_id and restaurant_id = rid returning object_path into path;
  if path is null then raise exception 'that file is not in the library any more'; end if;
  return jsonb_build_object('path', path);
end $$;
revoke all on function public.signage_media_remove(uuid) from public, anon;
grant execute on function public.signage_media_remove(uuid) to authenticated, service_role;

-- ─────────────────────────── 6 · loops ───────────────────────────
/** Make a loop (p_id null) or change one: its settings and its items, all at once — p_items is
 *  [{media_id, seconds?}, …] in playing order (at most 100; a file may appear more than once). Answers the loop. */
create or replace function public.signage_playlist_save(p_id uuid, p_name text, p_loop boolean, p_transition text, p_fit text, p_seconds int, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); pid uuid; n int; bad int;
begin
  if p_transition is null or p_transition not in ('fade', 'slide', 'none') then raise exception 'pick a transition: fade, slide or none'; end if;
  if p_fit is null or p_fit not in ('cover', 'contain') then raise exception 'pick how a picture fills the screen'; end if;
  if p_seconds is null or p_seconds not between 2 and 600 then raise exception 'a picture stays between 2 seconds and 10 minutes'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'the items are missing'; end if;
  n := jsonb_array_length(p_items);
  if n > 100 then raise exception 'a loop holds 100 items at most'; end if;
  select count(*) into bad from jsonb_array_elements(p_items) e
   where jsonb_typeof(e) <> 'object'
      or (e->>'media_id') is null
      or (e->>'media_id') !~ '^[0-9a-fA-F-]{36}$'
      or not exists (select 1 from signage_media m where m.id = (e->>'media_id')::uuid and m.restaurant_id = rid)
      or ((e->>'seconds') is not null and ((e->>'seconds') !~ '^\d{1,3}$' or (e->>'seconds')::int not between 2 and 600));
  if bad > 0 then raise exception 'one of the items is not in this property''s library'; end if;
  if p_id is null then
    if (select count(*) from signage_playlists where restaurant_id = rid) >= 20 then raise exception 'a property keeps 20 loops at most'; end if;
    insert into signage_playlists (restaurant_id, name, repeats, transition, fit, seconds)
      values (rid, _signage_name(p_name, 60), coalesce(p_loop, true), p_transition, p_fit, p_seconds) returning id into pid;
  else
    update signage_playlists set name = _signage_name(p_name, 60), repeats = coalesce(p_loop, true), transition = p_transition, fit = p_fit,
                                 seconds = p_seconds, updated_at = now()
     where id = p_id and restaurant_id = rid returning id into pid;
    if pid is null then raise exception 'that loop is not here any more'; end if;
    delete from signage_items where playlist_id = pid;
  end if;
  insert into signage_items (playlist_id, restaurant_id, media_id, position, seconds)
  select pid, rid, (e->>'media_id')::uuid, (o - 1)::int, nullif(e->>'seconds', '')::int
    from jsonb_array_elements(p_items) with ordinality as t(e, o);
  return _signage_playlist_json(pid);
end $$;
revoke all on function public.signage_playlist_save(uuid, text, boolean, text, text, int, jsonb) from public, anon;
grant execute on function public.signage_playlist_save(uuid, text, boolean, text, text, int, jsonb) to authenticated, service_role;

/** Remove a loop. The last one stays (a TV always has something to be pointed at); a TV that played it plays nothing
 *  until another loop is picked for it. */
create or replace function public.signage_playlist_remove(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); gone uuid;
begin
  if (select count(*) from signage_playlists where restaurant_id = rid) <= 1 then raise exception 'keep at least one loop'; end if;
  update signage_screens set updated_at = now() where playlist_id = p_id and restaurant_id = rid;
  delete from signage_playlists where id = p_id and restaurant_id = rid returning id into gone;
  if gone is null then raise exception 'that loop is not here any more'; end if;
end $$;
revoke all on function public.signage_playlist_remove(uuid) from public, anon;
grant execute on function public.signage_playlist_remove(uuid) to authenticated, service_role;

-- ─────────────────────────── 7 · TVs ───────────────────────────
/** Add a TV (p_id null) or change one: its name, the loop it plays (null: nothing), which way it is mounted. */
create or replace function public.signage_screen_save(p_id uuid, p_name text, p_playlist_id uuid, p_orientation text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); s signage_screens;
begin
  if p_orientation is null or p_orientation not in ('landscape', 'portrait_left', 'portrait_right') then raise exception 'pick which way the TV is mounted'; end if;
  if p_playlist_id is not null and not exists (select 1 from signage_playlists where id = p_playlist_id and restaurant_id = rid) then
    raise exception 'that loop is not here any more';
  end if;
  if p_id is null then
    if (select count(*) from signage_screens where restaurant_id = rid) >= 20 then raise exception 'a property keeps 20 TVs at most'; end if;
    insert into signage_screens (restaurant_id, name, playlist_id, orientation) values (rid, _signage_name(p_name, 60), p_playlist_id, p_orientation) returning * into s;
  else
    update signage_screens set name = _signage_name(p_name, 60), playlist_id = p_playlist_id, orientation = p_orientation, updated_at = now()
     where id = p_id and restaurant_id = rid returning * into s;
    if s.id is null then raise exception 'that TV is not here any more'; end if;
  end if;
  return jsonb_build_object('id', s.id, 'name', s.name, 'key', s.key, 'playlist_id', s.playlist_id, 'orientation', s.orientation, 'last_seen_at', s.last_seen_at);
end $$;
revoke all on function public.signage_screen_save(uuid, text, uuid, text) from public, anon;
grant execute on function public.signage_screen_save(uuid, text, uuid, text) to authenticated, service_role;

/** A new link for one TV: the old link stops at once (the TV on it says it was switched off). Answers the new key. */
create or replace function public.signage_screen_rotate(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); k text;
begin
  update signage_screens set key = encode(extensions.gen_random_bytes(12), 'hex'), last_seen_at = null, updated_at = now()
   where id = p_id and restaurant_id = rid returning key into k;
  if k is null then raise exception 'that TV is not here any more'; end if;
  return k;
end $$;
revoke all on function public.signage_screen_rotate(uuid) from public, anon;
grant execute on function public.signage_screen_rotate(uuid) to authenticated, service_role;

create or replace function public.signage_screen_remove(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); gone uuid;
begin
  delete from signage_screens where id = p_id and restaurant_id = rid returning id into gone;
  if gone is null then raise exception 'that TV is not here any more'; end if;
end $$;
revoke all on function public.signage_screen_remove(uuid) from public, anon;
grant execute on function public.signage_screen_remove(uuid) to authenticated, service_role;

-- ─────────────────────────── 8 · the TV's own call ───────────────────────────
/** What the TV with this key plays. `p_have` is the version the TV already has: when nothing changed the answer is
 *  {same:true}. Null for a wrong or rotated key, a property that is not in trial or membership, or the add-on off. */
create or replace function public.signage_feed(p_key text, p_have text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s signage_screens; r restaurants; feats text[]; ver text; p signage_playlists;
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
  ver := md5(concat_ws('|', s.updated_at, s.orientation, p.id, p.updated_at, r.name, r.logo_url));
  if p_have is not null and p_have = ver then return jsonb_build_object('same', true, 'at', now()); end if;
  return jsonb_build_object(
    'version', ver, 'name', r.name, 'logo', r.logo_url,
    'screen', jsonb_build_object('id', s.id, 'name', s.name, 'orientation', s.orientation),
    'playlist', case when p.id is null then null else jsonb_build_object('id', p.id, 'name', p.name, 'loop', p.repeats, 'transition', p.transition,
                  'fit', p.fit, 'seconds', p.seconds) end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'kind', m.kind, 'path', m.object_path, 'mime', m.mime, 'bytes', m.bytes,
                  'seconds', coalesce(i.seconds, p.seconds), 'duration_ms', m.duration_ms) order by i.position)
                from signage_items i join signage_media m on m.id = i.media_id where i.playlist_id = p.id), '[]'::jsonb),
    'at', now());
end $$;
revoke all on function public.signage_feed(text, text) from public;
grant execute on function public.signage_feed(text, text) to anon, authenticated, service_role;

-- ─────────────────────────── 9 · the add-on ───────────────────────────
create or replace function public.default_features() returns text[]
language sql immutable set search_path = public as $$
  select array['intelligence','controls','audit','chain','payroll','expenses','tasks','work-records','voice','cleaning','tables',
               'lock','connections','night-audit','promise','till-pairings','receipt-extras','ai','till-voice','scan-vision','whatsapp',
               'website','files','chat','signage']::text[];
$$;

notify pgrst, 'reload schema';
