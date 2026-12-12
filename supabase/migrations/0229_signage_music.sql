-- 0229 · Music on the TVs — songs, music loops, a phone remote (2026-12-13, launch.md B20)
--
-- The owner (Tanglish): "songs — like karaoke — music loop control options in our application". Built inside TV signage
-- (0218/0219): the same add-on, page and TV link.
--
--  1. Songs: the bucket takes audio (MP3, M4A/AAC, OGG, WAV, WebM audio); signage_media.kind gains 'audio' (its length is
--     kept). The caps stay (50 MB a file, 250 MB and 300 files a property). A song cannot go in a picture loop.
--  2. Music loops: signage_music_loops (shuffle, repeat all / one / off) + signage_music_items (songs in order, each once).
--  3. Each TV: the music it plays under its pictures (music_id), whether its videos play with sound (video_sound), its
--     volume and play/pause, a counter of remote presses (cmd_seq) with the last one-shot press (cmd), and what the TV last
--     said it is playing (now_playing).
--  4. The remote: signage_remote() (owner / manager) and signage_now() (the TV, anon, by its key). Every press and report
--     is kept in the row and carried by the feed, so a TV that restarts resumes the commanded state; Realtime only makes
--     it fast — a Broadcast on one PRIVATE channel per TV (topic 'sgn:' + 32 hex derived from its secret key and id),
--     sent from these definer functions with realtime.send(). Clients may only listen (a select policy on
--     realtime.messages for topics 'sgn:%'; no insert policy, so no client can send). Knowing a topic is knowing the TV
--     link: the topic is given only by the feed (to whoever holds the link) and to the owner or manager.
--     _signage_rt() is the switch: re-made to false, TVs fall back to polling with no deploy.
--  5. signage_feed: the music, the remote state and the line; the remote state also rides the {same:true} answer, and
--     presses / reports never change the version. signage_board: each TV's sound and a top-level music list.
--
-- Additive: two tables, eight columns, one policy; signage_media_add, signage_media_remove, signage_playlist_save,
-- signage_board and signage_feed re-made with the same signatures and grants; default_features() is NOT re-made.

-- ─────────────────────────── 1 · songs in the bucket and the library ───────────────────────────
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm',
                                  'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/webm']
 where id = 'signage';

alter table public.signage_media drop constraint if exists signage_media_kind_check;
alter table public.signage_media add constraint signage_media_kind_check check (kind in ('image', 'video', 'audio'));

-- ─────────────────────────── 2 · music loops ───────────────────────────
create table if not exists public.signage_music_loops (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  shuffle boolean not null default false,
  repeat_mode text not null default 'all' check (repeat_mode in ('all', 'one', 'off')),   -- the JSON says "repeat"
  crossfade smallint not null default 0 check (crossfade between 0 and 12),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists signage_music_loops_restaurant on public.signage_music_loops (restaurant_id, created_at);

create table if not exists public.signage_music_items (
  id uuid primary key default gen_random_uuid(),
  music_id uuid not null references public.signage_music_loops(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  media_id uuid not null references public.signage_media(id) on delete cascade,
  position int not null check (position >= 0),
  unique (music_id, position),
  unique (music_id, media_id)
);
create index if not exists signage_music_items_media on public.signage_music_items (media_id);
create index if not exists signage_music_items_restaurant on public.signage_music_items (restaurant_id);

alter table public.signage_music_loops enable row level security;
alter table public.signage_music_items enable row level security;
revoke all on public.signage_music_loops, public.signage_music_items from anon, authenticated;
grant select on public.signage_music_loops, public.signage_music_items to authenticated;
drop policy if exists signage_music_loops_read on public.signage_music_loops;
create policy signage_music_loops_read on public.signage_music_loops for select to authenticated
  using (restaurant_id = auth_restaurant_id() and auth_role()::text in ('owner', 'manager'));
drop policy if exists signage_music_items_read on public.signage_music_items;
create policy signage_music_items_read on public.signage_music_items for select to authenticated
  using (restaurant_id = auth_restaurant_id() and auth_role()::text in ('owner', 'manager'));

-- ─────────────────────────── 3 · each TV's sound ───────────────────────────
alter table public.signage_screens add column if not exists music_id uuid references public.signage_music_loops(id) on delete set null;
alter table public.signage_screens add column if not exists video_sound boolean not null default false;
alter table public.signage_screens add column if not exists volume smallint not null default 70 check (volume between 0 and 100);
alter table public.signage_screens add column if not exists playing boolean not null default true;
alter table public.signage_screens add column if not exists cmd_seq integer not null default 0;
alter table public.signage_screens add column if not exists cmd jsonb;
alter table public.signage_screens add column if not exists now_playing jsonb;
alter table public.signage_screens add column if not exists now_playing_at timestamptz;
create index if not exists signage_screens_music on public.signage_screens (music_id);

-- ─────────────────────────── 4 · the line: clients may listen on 'sgn:' topics, never send ───────────────────────────
do $rt$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists signage_tv_listen on realtime.messages';
    execute $p$create policy signage_tv_listen on realtime.messages for select to anon, authenticated
              using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) like 'sgn:%')$p$;
  end if;
end $rt$;

-- ─────────────────────────── 5 · helpers ───────────────────────────
/** The switch for the Realtime line: false and every TV falls back to polling (no deploy). */
create or replace function public._signage_rt() returns boolean language sql immutable set search_path = public as $$ select true $$;
revoke all on function public._signage_rt() from public, anon, authenticated;

/** One TV's private topic: derived from its secret key and id, so a new link gives a new topic. */
create or replace function public._signage_topic(p_key text, p_id uuid) returns text
language sql immutable set search_path = public as $$
  select 'sgn:' || left(encode(sha256(convert_to(p_key || ':' || p_id::text, 'UTF8')), 'hex'), 32)
$$;
revoke all on function public._signage_topic(text, uuid) from public, anon, authenticated;

/** What the remote has set on a TV: the press counter, play / pause, the volume and the last one-shot press. */
create or replace function public._signage_remote_json(s public.signage_screens) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('seq', s.cmd_seq, 'playing', s.playing, 'volume', s.volume, 'cmd', s.cmd)
$$;
revoke all on function public._signage_remote_json(public.signage_screens) from public, anon, authenticated;

/** One music loop as the page reads it (the songs as media ids, in order). */
create or replace function public._signage_music_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', ml.id, 'name', ml.name, 'shuffle', ml.shuffle, 'repeat', ml.repeat_mode, 'crossfade', ml.crossfade,
           'updated_at', ml.updated_at,
           'items', coalesce((select jsonb_agg(mi.media_id order by mi.position) from signage_music_items mi where mi.music_id = ml.id), '[]'::jsonb))
    from signage_music_loops ml where ml.id = p_id;
$$;
revoke all on function public._signage_music_json(uuid) from public, anon, authenticated;

/** Tell one TV something over its line. A Realtime fault never fails the write that called it. */
create or replace function public._signage_poke(p_screen uuid, p_event text, p_payload jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if not _signage_rt() then return; end if;
  select key into k from signage_screens where id = p_screen;
  if k is null then return; end if;
  begin
    perform realtime.send(coalesce(p_payload, '{}'::jsonb), p_event, _signage_topic(k, p_screen), true);
  exception when others then null;
  end;
end $$;
revoke all on function public._signage_poke(uuid, text, jsonb) from public, anon, authenticated;

/** Every TV playing this music: ask its feed again now. */
create or replace function public._signage_poke_music(p_music uuid) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  for sid in select id from signage_screens where music_id = p_music loop
    perform _signage_poke(sid, 'feed', '{}'::jsonb);
  end loop;
end $$;
revoke all on function public._signage_poke_music(uuid) from public, anon, authenticated;

-- ─────────────────────────── 6 · the library: songs ───────────────────────────
create or replace function public.signage_media_add(p_path text, p_name text, p_width int default null, p_height int default null, p_duration_ms int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); o record; sz bigint; mt text; k text; used bigint; m signage_media;
begin
  if p_path is null or p_path !~ ('^' || rid::text || '/[^/]+$') or p_path ~ '\.\.' then raise exception 'that file is not in this property''s folder' using errcode = '42501'; end if;
  select metadata into o from storage.objects where bucket_id = 'signage' and name = p_path;
  if not found then raise exception 'the file did not arrive — try again'; end if;
  sz := coalesce((o.metadata->>'size')::bigint, 0);
  mt := lower(coalesce(o.metadata->>'mimetype', ''));
  k := case when mt like 'image/%' then 'image' when mt like 'video/%' then 'video' when mt like 'audio/%' then 'audio' end;
  if k is null then raise exception 'only pictures (JPG, PNG, WebP, GIF), videos (MP4, WebM) and songs (MP3, M4A, AAC, OGG, WAV) can go on a TV'; end if;
  if sz > 52428800 then raise exception 'a file is 50 MB at most'; end if;
  if (select count(*) from signage_media where restaurant_id = rid) >= 300 then raise exception 'the library holds 300 files at most — remove some first'; end if;
  used := coalesce((select sum(bytes) from signage_media where restaurant_id = rid), 0);
  if used + sz > _signage_cap() then
    raise exception 'the TV library is full (% MB of % MB used) — remove something first', round(used / 1048576.0), round(_signage_cap() / 1048576.0);
  end if;
  insert into signage_media (restaurant_id, kind, name, object_path, bytes, mime, width, height, duration_ms, created_by)
  values (rid, k, _signage_name(p_name, 120), p_path, sz, mt,
          case when k <> 'audio' and p_width between 1 and 20000 then p_width end, case when k <> 'audio' and p_height between 1 and 20000 then p_height end,
          case when k in ('video', 'audio') and p_duration_ms between 0 and 14400000 then p_duration_ms end, auth.uid())
  returning * into m;
  return jsonb_build_object('id', m.id, 'kind', m.kind, 'name', m.name, 'path', m.object_path, 'bytes', m.bytes, 'mime', m.mime,
           'width', m.width, 'height', m.height, 'duration_ms', m.duration_ms, 'created_at', m.created_at);
end $$;
revoke all on function public.signage_media_add(text, text, int, int, int) from public, anon;
grant execute on function public.signage_media_add(text, text, int, int, int) to authenticated, service_role;

/** Take a file out of the library, every loop and every music loop that has it (they count as changed, so their TVs move
 *  on). Answers the object's path — the caller removes the object from the bucket. */
create or replace function public.signage_media_remove(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); path text; mid uuid;
begin
  update signage_playlists set updated_at = now()
   where restaurant_id = rid and id in (select playlist_id from signage_items where media_id = p_id and restaurant_id = rid);
  for mid in update signage_music_loops set updated_at = now()
              where restaurant_id = rid and id in (select music_id from signage_music_items where media_id = p_id and restaurant_id = rid)
             returning id loop
    perform _signage_poke_music(mid);
  end loop;
  delete from signage_media where id = p_id and restaurant_id = rid returning object_path into path;
  if path is null then raise exception 'that file is not in the library any more'; end if;
  return jsonb_build_object('path', path);
end $$;
revoke all on function public.signage_media_remove(uuid) from public, anon;
grant execute on function public.signage_media_remove(uuid) to authenticated, service_role;

/** Rename a file (a song's name is its title on the TV and the remote). */
create or replace function public.signage_media_rename(p_id uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); m signage_media; mid uuid;
begin
  update signage_media set name = _signage_name(p_name, 120) where id = p_id and restaurant_id = rid returning * into m;
  if m.id is null then raise exception 'that file is not in the library any more'; end if;
  for mid in update signage_music_loops set updated_at = now()
              where restaurant_id = rid and id in (select music_id from signage_music_items where media_id = p_id)
             returning id loop
    perform _signage_poke_music(mid);
  end loop;
  return jsonb_build_object('id', m.id, 'name', m.name);
end $$;
revoke all on function public.signage_media_rename(uuid, text) from public, anon;
grant execute on function public.signage_media_rename(uuid, text) to authenticated, service_role;

-- ─────────────────────────── 7 · picture loops refuse songs ───────────────────────────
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
  if exists (select 1 from jsonb_array_elements(p_items) e join signage_media m on m.id = (e->>'media_id')::uuid where m.kind = 'audio') then
    raise exception 'a song goes in a music loop, not a picture loop';
  end if;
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

-- ─────────────────────────── 8 · music loops ───────────────────────────
/** Make a music loop (p_id null) or change one, all at once: p_items is the songs' media ids in playing order (at most
 *  100, each a song of this property, each once). Answers the loop; every TV playing it asks its feed again. */
create or replace function public.signage_music_save(p_id uuid, p_name text, p_shuffle boolean, p_repeat text, p_crossfade int, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); mid uuid; n int; bad int;
begin
  if p_repeat is null or p_repeat not in ('all', 'one', 'off') then raise exception 'pick a repeat: all, one or off'; end if;
  if p_crossfade is not null and p_crossfade not between 0 and 12 then raise exception 'a crossfade is 0 to 12 seconds'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'the songs are missing'; end if;
  n := jsonb_array_length(p_items);
  if n > 100 then raise exception 'a music loop holds 100 songs at most'; end if;
  select count(*) into bad from jsonb_array_elements(p_items) e
   where jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '^[0-9a-fA-F-]{36}$'
      or not exists (select 1 from signage_media m where m.id = (e #>> '{}')::uuid and m.restaurant_id = rid and m.kind = 'audio');
  if bad > 0 then raise exception 'one of the songs is not in this property''s library'; end if;
  if (select count(distinct e #>> '{}') from jsonb_array_elements(p_items) e) <> n then raise exception 'a song is in the loop twice'; end if;
  if p_id is null then
    if (select count(*) from signage_music_loops where restaurant_id = rid) >= 20 then raise exception 'a property keeps 20 music loops at most'; end if;
    insert into signage_music_loops (restaurant_id, name, shuffle, repeat_mode, crossfade)
      values (rid, _signage_name(p_name, 60), coalesce(p_shuffle, false), p_repeat, coalesce(p_crossfade, 0)) returning id into mid;
  else
    update signage_music_loops set name = _signage_name(p_name, 60), shuffle = coalesce(p_shuffle, false), repeat_mode = p_repeat,
                                   crossfade = coalesce(p_crossfade, crossfade), updated_at = now()
     where id = p_id and restaurant_id = rid returning id into mid;
    if mid is null then raise exception 'that music loop is not here any more'; end if;
    delete from signage_music_items where music_id = mid;
  end if;
  insert into signage_music_items (music_id, restaurant_id, media_id, position)
  select mid, rid, (e #>> '{}')::uuid, (o - 1)::int from jsonb_array_elements(p_items) with ordinality as t(e, o);
  perform _signage_poke_music(mid);
  return _signage_music_json(mid);
end $$;
revoke all on function public.signage_music_save(uuid, text, boolean, text, int, jsonb) from public, anon;
grant execute on function public.signage_music_save(uuid, text, boolean, text, int, jsonb) to authenticated, service_role;

/** Remove a music loop; a TV that played it plays no music until another is picked. */
create or replace function public.signage_music_remove(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); gone uuid;
begin
  if not exists (select 1 from signage_music_loops where id = p_id and restaurant_id = rid) then raise exception 'that music loop is not here any more'; end if;
  perform _signage_poke_music(p_id);
  delete from signage_music_loops where id = p_id and restaurant_id = rid returning id into gone;
end $$;
revoke all on function public.signage_music_remove(uuid) from public, anon;
grant execute on function public.signage_music_remove(uuid) to authenticated, service_role;

/** The remote's Shuffle and Repeat: change only these (null keeps the value). */
create or replace function public.signage_music_mode(p_id uuid, p_shuffle boolean, p_repeat text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); mid uuid;
begin
  if p_repeat is not null and p_repeat not in ('all', 'one', 'off') then raise exception 'pick a repeat: all, one or off'; end if;
  update signage_music_loops set shuffle = coalesce(p_shuffle, shuffle), repeat_mode = coalesce(p_repeat, repeat_mode), updated_at = now()
   where id = p_id and restaurant_id = rid returning id into mid;
  if mid is null then raise exception 'that music loop is not here any more'; end if;
  perform _signage_poke_music(mid);
  return _signage_music_json(mid);
end $$;
revoke all on function public.signage_music_mode(uuid, boolean, text) from public, anon;
grant execute on function public.signage_music_mode(uuid, boolean, text) to authenticated, service_role;

-- ─────────────────────────── 9 · a TV's sound, and the remote ───────────────────────────
/** The music a TV plays (null: none) and whether its videos play with sound. */
create or replace function public.signage_screen_sound(p_id uuid, p_music_id uuid, p_video_sound boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); s signage_screens;
begin
  if p_music_id is not null and not exists (select 1 from signage_music_loops where id = p_music_id and restaurant_id = rid) then
    raise exception 'that music loop is not here any more';
  end if;
  update signage_screens set music_id = p_music_id, video_sound = coalesce(p_video_sound, false), updated_at = now()
   where id = p_id and restaurant_id = rid returning * into s;
  if s.id is null then raise exception 'that TV is not here any more'; end if;
  perform _signage_poke(s.id, 'feed', '{}'::jsonb);
  return jsonb_build_object('music_id', s.music_id, 'video_sound', s.video_sound, 'volume', s.volume, 'playing', s.playing,
           'seq', s.cmd_seq, 'topic', _signage_topic(s.key, s.id));
end $$;
revoke all on function public.signage_screen_sound(uuid, uuid, boolean) from public, anon;
grant execute on function public.signage_screen_sound(uuid, uuid, boolean) to authenticated, service_role;

/** A press on the remote. 'state' only reads. play / pause / volume set the kept state; next / prev / jump / seek (the
 *  TV's music) and skip / show (its pictures and videos) are one-shot presses the TV applies once. Every press but
 *  'state' counts (cmd_seq) and is sent down the TV's line; none changes the feed's version. */
create or replace function public.signage_remote(p_screen uuid, p_op text, p_item uuid default null, p_value int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _signage_rid(); s signage_screens; c jsonb := null;
begin
  select * into s from signage_screens where id = p_screen and restaurant_id = rid for update;
  if s.id is null then raise exception 'that TV is not here any more'; end if;
  if p_op is null or p_op not in ('state', 'play', 'pause', 'volume', 'next', 'prev', 'jump', 'seek', 'skip', 'show') then
    raise exception 'that button is not known';
  end if;
  if p_op <> 'state' then
    if p_op in ('next', 'prev', 'jump', 'seek') and s.music_id is null then raise exception 'pick music for this TV first'; end if;
    if p_op = 'volume' and (p_value is null or p_value not between 0 and 100) then raise exception 'the volume is 0 to 100'; end if;
    if p_op = 'seek' and (p_value is null or p_value not between 0 and 14400) then raise exception 'that point is not in the song'; end if;
    if p_op = 'jump' and (p_item is null or not exists (select 1 from signage_music_items where music_id = s.music_id and media_id = p_item)) then
      raise exception 'that song is not in this TV''s music';
    end if;
    if p_op = 'show' and (p_item is null or not exists (select 1 from signage_media where id = p_item and restaurant_id = rid and kind in ('image', 'video'))) then
      raise exception 'that picture or video is not in the library';
    end if;
    if p_op in ('next', 'prev', 'jump', 'seek', 'skip', 'show') then
      c := jsonb_build_object('seq', s.cmd_seq + 1, 'op', p_op, 'item', p_item, 'value', p_value, 'at', now());
    end if;
    update signage_screens
       set cmd_seq = cmd_seq + 1,
           playing = case when p_op = 'pause' then false when p_op in ('play', 'next', 'prev', 'jump', 'seek') then true else playing end,
           volume = case when p_op = 'volume' then p_value else volume end,
           cmd = coalesce(c, cmd)
     where id = s.id returning * into s;
    perform _signage_poke(s.id, 'remote', _signage_remote_json(s));
  end if;
  return _signage_remote_json(s) || jsonb_build_object('now', s.now_playing, 'now_at', s.now_playing_at, 'topic', _signage_topic(s.key, s.id), 'at', now());
end $$;
revoke all on function public.signage_remote(uuid, text, uuid, int) from public, anon;
grant execute on function public.signage_remote(uuid, text, uuid, int) to authenticated, service_role;

/** The TV says what it is playing (anon, by its key). Never raises; ignores a bad key or report, a TV with no sound, a
 *  closed property or the add-on off, a report under 300 ms after the last and the same report within a second. */
create or replace function public.signage_now(p_key text, p_now jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare s signage_screens; r restaurants; feats text[]; st text; it uuid := null; v jsonb;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{16,64}$' then return; end if;
  if p_now is null or jsonb_typeof(p_now) <> 'object' or length(p_now::text) > 600 then return; end if;
  st := p_now->>'state';
  if st is null or st not in ('playing', 'paused', 'blocked', 'ended', 'video', 'idle') then return; end if;
  select * into s from signage_screens where key = p_key;
  if s.id is null or (s.music_id is null and not s.video_sound) then return; end if;
  if s.now_playing_at is not null and s.now_playing_at > now() - interval '300 milliseconds' then return; end if;
  select * into r from restaurants where id = s.restaurant_id and membership_state_for(id) in ('trial', 'active');
  if r.id is null then return; end if;
  feats := coalesce(r.enabled_features,
                    (select pl.features from plans pl where pl.is_active and r.property_type::text = any(pl.property_types) order by pl.key limit 1),
                    default_features());
  if not ('signage' = any(feats)) then return; end if;
  if (p_now->>'item') ~ '^[0-9a-fA-F-]{36}$' then
    select id into it from signage_media where id = (p_now->>'item')::uuid and restaurant_id = s.restaurant_id;
  end if;
  v := jsonb_build_object('state', st, 'item', it,
         'pos', case when jsonb_typeof(p_now->'pos') = 'number' then least(greatest(round((p_now->>'pos')::numeric, 1), 0), 14400) else 0 end,
         'dur', case when jsonb_typeof(p_now->'dur') = 'number' then least(greatest(round((p_now->>'dur')::numeric, 1), 0), 14400) end,
         'vol_fixed', coalesce(jsonb_typeof(p_now->'vol_fixed') = 'boolean' and (p_now->>'vol_fixed')::boolean, false),
         'line', coalesce(jsonb_typeof(p_now->'line') = 'boolean' and (p_now->>'line')::boolean, false));
  if s.now_playing = v and s.now_playing_at > now() - interval '1 second' then return; end if;
  update signage_screens set now_playing = v, now_playing_at = now() where id = s.id;
  perform _signage_poke(s.id, 'now', v || jsonb_build_object('at', now()));
exception when others then return;
end $$;
revoke all on function public.signage_now(text, jsonb) from public;
grant execute on function public.signage_now(text, jsonb) to anon, authenticated, service_role;

-- ─────────────────────────── 10 · the page: each TV's sound, and the music loops ───────────────────────────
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
                    'orientation', s.orientation, 'last_seen_at', s.last_seen_at, 'slots', _signage_slots_json(s.id),
                    'music_id', s.music_id, 'video_sound', s.video_sound, 'volume', s.volume, 'playing', s.playing, 'seq', s.cmd_seq,
                    'now', s.now_playing, 'now_at', s.now_playing_at, 'topic', _signage_topic(s.key, s.id)) order by s.created_at)
                  from signage_screens s where s.restaurant_id = rid), '[]'::jsonb),
    'playlists', coalesce((select jsonb_agg(_signage_playlist_json(p.id) order by p.created_at) from signage_playlists p where p.restaurant_id = rid), '[]'::jsonb),
    'music', coalesce((select jsonb_agg(_signage_music_json(ml.id) order by ml.created_at) from signage_music_loops ml where ml.restaurant_id = rid), '[]'::jsonb),
    'media', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'name', m.name, 'path', m.object_path, 'bytes', m.bytes,
                    'mime', m.mime, 'width', m.width, 'height', m.height, 'duration_ms', m.duration_ms, 'created_at', m.created_at) order by m.created_at desc)
                  from signage_media m where m.restaurant_id = rid), '[]'::jsonb),
    'used', coalesce((select sum(bytes) from signage_media where restaurant_id = rid), 0),
    'cap', _signage_cap(),
    'at', now());
end $$;
revoke all on function public.signage_board() from public, anon;
grant execute on function public.signage_board() to authenticated, service_role;

-- ─────────────────────────── 11 · the TV: its music, the remote state and the line ───────────────────────────
create or replace function public.signage_feed(p_key text, p_have text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s signage_screens; r restaurants; feats text[]; ver text; p signage_playlists; dl jsonb; ml signage_music_loops; snd boolean;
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
  select * into ml from signage_music_loops where id = s.music_id;
  snd := ml.id is not null or s.video_sound;
  ver := md5(concat_ws('|', s.updated_at, s.orientation, p.id, p.updated_at, r.name, r.logo_url,
           (select string_agg(concat_ws(',', sl.days, sl.start_min, sl.end_min, sl.playlist_id, pp.updated_at), ';' order by sl.position)
              from signage_slots sl join signage_playlists pp on pp.id = sl.playlist_id where sl.screen_id = s.id),
           'm', coalesce(ml.id::text, '-'), coalesce(ml.updated_at::text, '-'), 'v', s.video_sound::text, 'rt', _signage_rt()::text));
  if p_have is not null and p_have = ver then
    return jsonb_build_object('same', true, 'at', now())
        || case when snd then jsonb_build_object('remote', _signage_remote_json(s)) else '{}'::jsonb end;
  end if;
  dl := case when p.id is null then null else _signage_feed_loop(p.id) end;
  return jsonb_build_object(
    'version', ver, 'name', r.name, 'logo', r.logo_url,
    'screen', jsonb_build_object('id', s.id, 'name', s.name, 'orientation', s.orientation, 'video_sound', s.video_sound),
    'playlist', dl->'playlist',
    'items', coalesce(dl->'items', '[]'::jsonb),
    'slots', (select coalesce(jsonb_agg(jsonb_build_object('days', sl.days, 'start', sl.start_min, 'end', sl.end_min, 'playlist_id', sl.playlist_id)
                order by sl.position), '[]'::jsonb) from signage_slots sl where sl.screen_id = s.id),
    'loops', (select coalesce(jsonb_agg(_signage_feed_loop(x.pid)), '[]'::jsonb)
                from (select distinct sl.playlist_id as pid from signage_slots sl where sl.screen_id = s.id
                       and sl.playlist_id is distinct from s.playlist_id) x),
    'music', case when ml.id is null then null else jsonb_build_object('id', ml.id, 'name', ml.name, 'shuffle', ml.shuffle, 'repeat', ml.repeat_mode,
               'crossfade', ml.crossfade,
               'items', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', 'audio', 'path', m.object_path, 'mime', m.mime, 'bytes', m.bytes,
                          'duration_ms', m.duration_ms, 'name', m.name) order by mi.position)
                        from signage_music_items mi join signage_media m on m.id = mi.media_id where mi.music_id = ml.id), '[]'::jsonb)) end,
    'remote', case when snd then _signage_remote_json(s) end,
    'rt', case when snd and _signage_rt() then jsonb_build_object('topic', _signage_topic(s.key, s.id), 'private', true) end,
    'at', now());
end $$;
revoke all on function public.signage_feed(text, text) from public;
grant execute on function public.signage_feed(text, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
