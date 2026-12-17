-- 0233 — Staff corner, T1: the add-on's settings, a round of a break game, and the calls the /corner screen makes.
--
-- The owner (2026-12-17): a corner for every staff login — a team scoreboard, break games and music — as an add-on,
-- off by default, switched on per property in Master control (the `corner` key in packages/shared/src/features.ts;
-- default_features() is untouched because it is off by default, as the Bar's was). docs/sections/corner.md.
--
-- Rules the server keeps, whatever a browser claims:
--   * games run only in break time (weekly windows in IST, or "any time"), within a daily allowance of minutes;
--   * new work for a person's sections (a kitchen ticket, food ready, a table calling, an online order) locks the games
--     for a cool-down, and a round that work arrived during scores nothing;
--   * a score above what the game can give, or faster than it can be earned, is refused; Menu Master's is recomputed.
-- Every write is a definer function; the browser reads its own property's rows and writes none.

-- ═══ tables ════════════════════════════════════════════════════════════════════════════════════════════════════

create table if not exists public.corner_settings (
  restaurant_id    uuid primary key references public.restaurants(id) on delete cascade,
  games_on         boolean not null default true,
  board_on         boolean not null default true,
  games            text[]  not null default array['menu_master','super_over','kitchen_rush','tray_runner','carrom'],
  break_mode       text    not null default 'windows' check (break_mode in ('windows', 'any')),
  breaks           jsonb   not null default '[{"days":[1,2,3,4,5,6,7],"from":"15:00","to":"17:00"}]'::jsonb,
  daily_minutes    int     not null default 15 check (daily_minutes between 5 and 120),
  lock_minutes     int     not null default 5  check (lock_minutes between 1 and 30),
  offline_play     boolean not null default true,
  show_amounts     boolean not null default false,
  music_on         boolean not null default false,
  music_break_only boolean not null default false,
  music_loops      uuid[]  not null default '{}',
  prize            text    check (prize is null or char_length(prize) <= 80),
  updated_at       timestamptz not null default now(),
  updated_by       uuid
);
comment on table public.corner_settings is
  'Staff corner (0233): one row per property; no row = the defaults. Written only by corner_settings_save (owner).';

create table if not exists public.corner_sessions (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  profile_id    uuid not null references public.profiles(id) on delete cascade,
  game          text not null check (game in ('menu_master','super_over','kitchen_rush','tray_runner','carrom')),
  day           date not null,
  started_at    timestamptz not null default now(),
  ended_at      timestamptz,
  allow_s       int  not null check (allow_s between 1 and 600),
  seconds       int  not null default 0,
  status        text not null default 'open' check (status in ('open','done','locked','over','refused','left','expired')),
  score         int,
  stats         jsonb,
  seed          int  not null,
  client_id     uuid,
  why           text,
  voided_at     timestamptz,
  voided_by     uuid
);
comment on table public.corner_sessions is
  'Staff corner (0233): one row per round of a break game. Opened by corner_session_start, closed by corner_session_end.';

create index if not exists corner_sessions_board_idx on public.corner_sessions (restaurant_id, day, game, score desc)
  where status = 'done' and voided_at is null;
create index if not exists corner_sessions_me_idx on public.corner_sessions (profile_id, day);
create unique index if not exists corner_sessions_one_open on public.corner_sessions (profile_id) where status = 'open';
create unique index if not exists corner_sessions_client_key on public.corner_sessions (profile_id, client_id) where client_id is not null;

alter table public.corner_settings enable row level security;
alter table public.corner_sessions enable row level security;
revoke all on public.corner_settings from anon, authenticated;
revoke all on public.corner_sessions from anon, authenticated;
grant select on public.corner_settings to authenticated;
grant select on public.corner_sessions to authenticated;
drop policy if exists corner_settings_read on public.corner_settings;
create policy corner_settings_read on public.corner_settings for select to authenticated
  using (restaurant_id = (select auth_restaurant_id()));
drop policy if exists corner_sessions_read on public.corner_sessions;
create policy corner_sessions_read on public.corner_sessions for select to authenticated
  using (restaurant_id = (select auth_restaurant_id()));

-- ═══ helpers (not callable from a browser) ═════════════════════════════════════════════════════════════════════

/** The caller's property, once they are one of its people and the property has the add-on — else a plain refusal. */
create or replace function public._corner_rid() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id();
begin
  if rid is null or auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not _chat_member(auth.uid(), rid) then
    raise exception 'Only the people of this property use its Staff corner.' using errcode = '42501';
  end if;
  if not has_feature('corner') then
    raise exception 'Staff corner is off for this property. Master control switches it on.' using errcode = '42501';
  end if;
  return rid;
end $$;
revoke all on function public._corner_rid() from public, anon, authenticated;

/** The property's settings as jsonb — its row, or the defaults when there is none. */
create or replace function public._corner_cfg(p_rid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object(
       'games_on', s.games_on, 'board_on', s.board_on, 'games', to_jsonb(s.games), 'break_mode', s.break_mode,
       'breaks', s.breaks, 'daily_minutes', s.daily_minutes, 'lock_minutes', s.lock_minutes, 'offline_play', s.offline_play,
       'show_amounts', s.show_amounts, 'music_on', s.music_on, 'music_break_only', s.music_break_only,
       'music_loops', to_jsonb(s.music_loops), 'prize', s.prize)
       from corner_settings s where s.restaurant_id = p_rid),
    jsonb_build_object(
       'games_on', true, 'board_on', true,
       'games', '["menu_master","super_over","kitchen_rush","tray_runner","carrom"]'::jsonb, 'break_mode', 'windows',
       'breaks', '[{"days":[1,2,3,4,5,6,7],"from":"15:00","to":"17:00"}]'::jsonb, 'daily_minutes', 15, 'lock_minutes', 5,
       'offline_play', true, 'show_amounts', false, 'music_on', false, 'music_break_only', false,
       'music_loops', '[]'::jsonb, 'prize', null));
$$;
revoke all on function public._corner_cfg(uuid) from public, anon, authenticated;

/** A game's limits: the longest round (s), the highest score, the most it can earn a second (null = not checked
 *  that way), and the shortest round that can score. Mirrored as BOUNDS in apps/web/lib/corner.ts (a test reads this). */
create or replace function public._corner_game(p_game text) returns jsonb
language sql immutable set search_path = public as $$
  select case p_game
    when 'menu_master'  then '{"cap":180,"max":1500,"rate":null,"min":10}'::jsonb
    when 'super_over'   then '{"cap":240,"max":150,"rate":2,"min":20}'::jsonb
    when 'kitchen_rush' then '{"cap":180,"max":9000,"rate":50,"min":20}'::jsonb
    when 'tray_runner'  then '{"cap":180,"max":5400,"rate":30,"min":10}'::jsonb
    when 'carrom'       then '{"cap":300,"max":null,"rate":null,"min":20}'::jsonb
  end;
$$;
revoke all on function public._corner_game(text) from public, anon, authenticated;

/** Is this moment inside one of the break windows (IST)? A window past midnight belongs to its ticked day in the
 *  evening and to the day before in the small hours — the same rule as the Bar's happy hour (0224). */
create or replace function public._corner_in_break(p_breaks jsonb, p_at timestamptz) returns boolean
language plpgsql stable set search_path = public as $$
declare w jsonb; loc timestamp; t time; dow int; prev int; f time; e time; days int[];
begin
  loc := coalesce(p_at, now()) at time zone 'Asia/Kolkata';
  t := loc::time; dow := extract(isodow from loc)::int; prev := case when dow = 1 then 7 else dow - 1 end;
  for w in select x from jsonb_array_elements(coalesce(p_breaks, '[]'::jsonb)) x loop
    begin
      f := (w->>'from')::time; e := (w->>'to')::time;
      select coalesce(array_agg(d::int), '{}') into days from jsonb_array_elements_text(coalesce(w->'days', '[]'::jsonb)) d;
    exception when others then continue;
    end;
    if f is null or e is null or f = e then continue; end if;
    if f < e then
      if dow = any(days) and t >= f and t < e then return true; end if;
    elsif (dow = any(days) and t >= f) or (prev = any(days) and t < e) then
      return true;
    end if;
  end loop;
  return false;
end $$;
revoke all on function public._corner_in_break(jsonb, timestamptz) from public, anon, authenticated;

/** The next moment a break window opens, within a week, or null. */
create or replace function public._corner_next_break(p_breaks jsonb, p_at timestamptz) returns timestamptz
language plpgsql stable set search_path = public as $$
declare w jsonb; d0 date; i int; dd date; f time; days int[]; c timestamptz; best timestamptz;
begin
  d0 := (coalesce(p_at, now()) at time zone 'Asia/Kolkata')::date;
  for w in select x from jsonb_array_elements(coalesce(p_breaks, '[]'::jsonb)) x loop
    begin
      f := (w->>'from')::time;
      select coalesce(array_agg(d::int), '{}') into days from jsonb_array_elements_text(coalesce(w->'days', '[]'::jsonb)) d;
    exception when others then continue;
    end;
    if f is null then continue; end if;
    for i in 0..7 loop
      dd := d0 + i;
      if extract(isodow from dd)::int = any(days) then
        c := (dd + f) at time zone 'Asia/Kolkata';
        if c > coalesce(p_at, now()) and (best is null or c < best) then best := c; end if;
      end if;
    end loop;
  end loop;
  return best;
end $$;
revoke all on function public._corner_next_break(jsonb, timestamptz) from public, anon, authenticated;

/** Seconds of play a person has used on an IST day. An open round counts what it has run (up to its allowance), so a
 *  read never has to write. */
create or replace function public._corner_used(p_uid uuid, p_day date) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when s.status = 'open'
                           then least(extract(epoch from now() - s.started_at), s.allow_s)
                           else s.seconds end), 0)::int
    from corner_sessions s where s.profile_id = p_uid and s.day = p_day;
$$;
revoke all on function public._corner_used(uuid, date) from public, anon, authenticated;

/** Which work alerts lock this person: the bell's order alerts, by the sections they hold. Front desk, housekeeping,
 *  stores and plain staff hold none of them and are never locked. */
create or replace function public._corner_watch(p_uid uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare m text[] := coalesce(effective_modules(p_uid), '{}'); k text[] := '{}';
begin
  if 'kitchen' = any(m) then k := k || array['kot']; end if;
  if 'orders' = any(m) then k := k || array['ready', 'call']; end if;
  if 'online-orders' = any(m) then k := k || array['online']; end if;
  return k;
end $$;
revoke all on function public._corner_watch(uuid) from public, anon, authenticated;

/** The newest watched work event after p_since: {at, kind}, or null. Each read stays on an existing index. */
create or replace function public._corner_busy_at(p_rid uuid, p_kinds text[], p_since timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a timestamptz; best timestamptz; bk text;
begin
  if p_kinds is null or cardinality(p_kinds) = 0 then return null; end if;
  if 'kot' = any(p_kinds) then
    select max(k.created_at) into a from kots k
     where k.restaurant_id = p_rid and k.created_at > p_since;
    if a is not null and (best is null or a > best) then best := a; bk := 'kot'; end if;
  end if;
  if 'ready' = any(p_kinds) then
    select max(k.ready_at) into a from kots k where k.restaurant_id = p_rid and k.ready_at > p_since;
    if a is not null and (best is null or a > best) then best := a; bk := 'ready'; end if;
  end if;
  if 'call' = any(p_kinds) then
    select max(c.created_at) into a from service_calls c where c.restaurant_id = p_rid and c.created_at > p_since;
    if a is not null and (best is null or a > best) then best := a; bk := 'call'; end if;
    select max(o.placed_at) into a from online_orders o
     where o.restaurant_id = p_rid and o.placed_at > p_since and o.table_id is not null;
    if a is not null and (best is null or a > best) then best := a; bk := 'call'; end if;
  end if;
  if 'online' = any(p_kinds) then
    select max(o.placed_at) into a from online_orders o where o.restaurant_id = p_rid and o.placed_at > p_since;
    if a is not null and (best is null or a > best) then best := a; bk := 'online'; end if;
  end if;
  if best is null then return null; end if;
  return jsonb_build_object('at', best, 'kind', bk);
end $$;
revoke all on function public._corner_busy_at(uuid, text[], timestamptz) from public, anon, authenticated;

/** The lock now: {lock_until, kind} — both null when the games are not locked. */
create or replace function public._corner_lock(p_rid uuid, p_uid uuid, p_cfg jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare lm int := coalesce((p_cfg->>'lock_minutes')::int, 5); b jsonb;
begin
  b := _corner_busy_at(p_rid, _corner_watch(p_uid), now() - make_interval(mins => lm));
  if b is null then return jsonb_build_object('lock_until', null, 'kind', null); end if;
  return jsonb_build_object('lock_until', (b->>'at')::timestamptz + make_interval(mins => lm), 'kind', b->>'kind');
end $$;
revoke all on function public._corner_lock(uuid, uuid, jsonb) from public, anon, authenticated;

-- ═══ the screen's calls ════════════════════════════════════════════════════════════════════════════════════════

/** The whole /corner screen in one call. */
create or replace function public.corner_board() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  rid uuid := _corner_rid(); uid uuid := auth.uid(); cfg jsonb; d date := (now() at time zone 'Asia/Kolkata')::date;
  used int; lk jsonb; nm text; bests jsonb; role text;
begin
  cfg := _corner_cfg(rid);
  used := _corner_used(uid, d);
  lk := _corner_lock(rid, uid, cfg);
  select coalesce(nullif(btrim(p.display_name), ''), p.full_name) into nm from profiles p where p.id = uid;
  role := auth_role()::text;
  select coalesce(jsonb_agg(jsonb_build_object('game', g.game, 'best', g.best, 'today', g.today) order by g.game), '[]'::jsonb)
    into bests
    from (select s.game, max(s.score) as best, max(s.score) filter (where s.day = d) as today
            from corner_sessions s
           where s.profile_id = uid and s.restaurant_id = rid and s.status = 'done' and s.voided_at is null
           group by s.game) g;
  return jsonb_build_object(
    'me', jsonb_build_object('id', uid, 'name', nm, 'role', role,
                             'can_setup', role = 'owner', 'can_void', coalesce(role in ('owner', 'manager'), false)),
    'settings', cfg,
    'in_break', (cfg->>'break_mode') = 'any' or _corner_in_break(cfg->'breaks', now()),
    'next_break', case when (cfg->>'break_mode') = 'any' then null else _corner_next_break(cfg->'breaks', now()) end,
    'used_s', used,
    'remaining_s', greatest((cfg->>'daily_minutes')::int * 60 - used, 0),
    'lock_until', lk->'lock_until',
    'lock_kind', lk->'kind',
    'bests', bests,
    'now', now());
end $$;
revoke all on function public.corner_board() from public, anon;
grant execute on function public.corner_board() to authenticated;

/** The lock alone — asked when a tab comes back into view. */
create or replace function public.corner_busy() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := _corner_rid(); lk jsonb;
begin
  lk := _corner_lock(rid, auth.uid(), _corner_cfg(rid));
  return jsonb_build_object('lock_until', lk->'lock_until', 'kind', lk->'kind', 'now', now());
end $$;
revoke all on function public.corner_busy() from public, anon;
grant execute on function public.corner_busy() to authenticated;

/** The property's dishes for the games that use its own menu (Menu Master, Kitchen Rush): up to 300. */
create or replace function public.corner_menu() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := _corner_rid(); out jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'price', m.price, 'veg', m.is_veg,
                                               'category', c.name, 'photo', m.image_url) order by m.name), '[]'::jsonb)
    into out
    from (select * from menu_items mi
           where mi.restaurant_id = rid and coalesce(mi.is_active, true) and coalesce(mi.is_available, true)
             and mi.price > 0 and coalesce(mi.tax_class, 'gst') <> 'liquor'
           order by mi.name limit 300) m
    left join categories c on c.id = m.category_id;
  return out;
end $$;
revoke all on function public.corner_menu() from public, anon;
grant execute on function public.corner_menu() to authenticated;

/** The owner's settings. Keys that are sent replace the saved ones; keys that are not keep theirs. Returns the saved
 *  settings. Owner only — a manager who plays should not set their own limit. */
create or replace function public.corner_settings_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  rid uuid := _corner_rid(); uid uuid := auth.uid(); cur jsonb; n jsonb; w jsonb; d jsonb;
  v_games text[]; v_loops uuid[]; v_prize text; nb int := 0; f time; e time;
  known text[] := array['menu_master','super_over','kitchen_rush','tray_runner','carrom'];
begin
  if auth_role()::text is distinct from 'owner' then
    raise exception 'Only the owner sets the Staff corner.' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Nothing to save.' using errcode = '22023'; end if;
  cur := _corner_cfg(rid);
  n := cur || (p - array(select k from jsonb_object_keys(p) k where k <> all(array[
         'games_on','board_on','games','break_mode','breaks','daily_minutes','lock_minutes','offline_play','show_amounts',
         'music_on','music_break_only','music_loops','prize'])));

  -- the switches
  if jsonb_typeof(n->'games_on') <> 'boolean' or jsonb_typeof(n->'board_on') <> 'boolean'
     or jsonb_typeof(n->'offline_play') <> 'boolean' or jsonb_typeof(n->'show_amounts') <> 'boolean'
     or jsonb_typeof(n->'music_on') <> 'boolean' or jsonb_typeof(n->'music_break_only') <> 'boolean' then
    raise exception 'A switch must be on or off.' using errcode = '22023';
  end if;
  -- the games
  if jsonb_typeof(n->'games') <> 'array' then raise exception 'Pick the games.' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct g), '{}') into v_games from jsonb_array_elements_text(n->'games') g;
  if cardinality(v_games) = 0 then raise exception 'Pick at least one game.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v_games) g where g <> all(known)) then
    raise exception 'That is not one of the games.' using errcode = '22023';
  end if;
  -- break time
  if coalesce(n->>'break_mode', '') not in ('windows', 'any') then
    raise exception 'Break time is set windows or any time.' using errcode = '22023';
  end if;
  if jsonb_typeof(n->'breaks') <> 'array' or jsonb_array_length(n->'breaks') > 6 then
    raise exception 'Up to six break windows.' using errcode = '22023';
  end if;
  for w in select x from jsonb_array_elements(n->'breaks') x loop
    nb := nb + 1;
    if jsonb_typeof(w) <> 'object' or jsonb_typeof(w->'days') <> 'array' or jsonb_array_length(w->'days') = 0 then
      raise exception 'Break window %: pick its days.', nb using errcode = '22023';
    end if;
    for d in select x from jsonb_array_elements(w->'days') x loop
      if jsonb_typeof(d) <> 'number' or (d#>>'{}')::numeric not in (1,2,3,4,5,6,7) then
        raise exception 'Break window %: a day is 1 (Monday) to 7 (Sunday).', nb using errcode = '22023';
      end if;
    end loop;
    if coalesce(w->>'from', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(w->>'to', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'Break window %: times are HH:MM.', nb using errcode = '22023';
    end if;
    f := (w->>'from')::time; e := (w->>'to')::time;
    if f = e then raise exception 'Break window %: it starts and ends at the same time.', nb using errcode = '22023'; end if;
  end loop;
  if n->>'break_mode' = 'windows' and nb = 0 then
    raise exception 'Add a break window, or set break time to any time.' using errcode = '22023';
  end if;
  -- minutes
  if jsonb_typeof(n->'daily_minutes') <> 'number' or (n->>'daily_minutes')::numeric <> trunc((n->>'daily_minutes')::numeric)
     or (n->>'daily_minutes')::int not between 5 and 120 then
    raise exception 'Minutes a day: 5 to 120.' using errcode = '22023';
  end if;
  if jsonb_typeof(n->'lock_minutes') <> 'number' or (n->>'lock_minutes')::numeric <> trunc((n->>'lock_minutes')::numeric)
     or (n->>'lock_minutes')::int not between 1 and 30 then
    raise exception 'Minutes after new work: 1 to 30.' using errcode = '22023';
  end if;
  -- music loops: this property's own, up to 20
  if jsonb_typeof(n->'music_loops') <> 'array' or jsonb_array_length(n->'music_loops') > 20 then
    raise exception 'Up to 20 music loops.' using errcode = '22023';
  end if;
  begin
    select coalesce(array_agg(distinct x::uuid), '{}') into v_loops from jsonb_array_elements_text(n->'music_loops') x;
  exception when others then raise exception 'That is not a music loop.' using errcode = '22023';
  end;
  if exists (select 1 from unnest(v_loops) l
              where not exists (select 1 from signage_music_loops m where m.id = l and m.restaurant_id = rid)) then
    raise exception 'That music loop is not this property''s.' using errcode = '22023';
  end if;
  -- the prize line
  if n->'prize' is not null and jsonb_typeof(n->'prize') not in ('string', 'null') then
    raise exception 'The prize is a line of text.' using errcode = '22023';
  end if;
  v_prize := nullif(btrim(coalesce(n->>'prize', '')), '');
  if char_length(v_prize) > 80 then raise exception 'The prize line: up to 80 letters.' using errcode = '22023'; end if;

  insert into corner_settings as s (restaurant_id, games_on, board_on, games, break_mode, breaks, daily_minutes, lock_minutes,
                                    offline_play, show_amounts, music_on, music_break_only, music_loops, prize, updated_at, updated_by)
  values (rid, (n->>'games_on')::boolean, (n->>'board_on')::boolean, v_games, n->>'break_mode', n->'breaks',
          (n->>'daily_minutes')::int, (n->>'lock_minutes')::int, (n->>'offline_play')::boolean, (n->>'show_amounts')::boolean,
          (n->>'music_on')::boolean, (n->>'music_break_only')::boolean, v_loops, v_prize, now(), uid)
  on conflict (restaurant_id) do update set
    games_on = excluded.games_on, board_on = excluded.board_on, games = excluded.games, break_mode = excluded.break_mode,
    breaks = excluded.breaks, daily_minutes = excluded.daily_minutes, lock_minutes = excluded.lock_minutes,
    offline_play = excluded.offline_play, show_amounts = excluded.show_amounts, music_on = excluded.music_on,
    music_break_only = excluded.music_break_only, music_loops = excluded.music_loops, prize = excluded.prize,
    updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  return _corner_cfg(rid);
end $$;
revoke all on function public.corner_settings_save(jsonb) from public, anon;
grant execute on function public.corner_settings_save(jsonb) to authenticated;

/** Start a round. A refusal is an answer, not an error: {ok:false, why: off|game|break|limit|busy, ...}. The same
 *  client id twice returns the same round. Starting closes this person's earlier open round as expired. */
create or replace function public.corner_session_start(p_game text, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  rid uuid := _corner_rid(); uid uuid := auth.uid(); cfg jsonb; d date := (now() at time zone 'Asia/Kolkata')::date;
  used int; rem int; lk jsonb; g jsonb; s corner_sessions;
begin
  if p_client_id is not null then
    select * into s from corner_sessions x where x.profile_id = uid and x.client_id = p_client_id;
    if found then
      return jsonb_build_object('ok', s.status = 'open', 'session', s.id, 'seed', s.seed, 'allow_s', s.allow_s,
                                'status', s.status, 'now', now());
    end if;
  end if;
  g := _corner_game(p_game);
  if g is null then raise exception 'That is not one of the games.' using errcode = '22023'; end if;
  cfg := _corner_cfg(rid);
  if not (cfg->>'games_on')::boolean then
    return jsonb_build_object('ok', false, 'why', 'off', 'now', now());
  end if;
  if not (cfg->'games') ? p_game then
    return jsonb_build_object('ok', false, 'why', 'game', 'now', now());
  end if;
  if cfg->>'break_mode' = 'windows' and not _corner_in_break(cfg->'breaks', now()) then
    return jsonb_build_object('ok', false, 'why', 'break', 'next_break', _corner_next_break(cfg->'breaks', now()), 'now', now());
  end if;
  -- an earlier open round of this person ends here, charged for what it ran
  update corner_sessions x set status = 'expired', ended_at = now(),
         seconds = least(extract(epoch from now() - x.started_at), x.allow_s)::int, why = 'a new round started'
   where x.profile_id = uid and x.status = 'open';
  used := _corner_used(uid, d);
  rem := (cfg->>'daily_minutes')::int * 60 - used;
  if rem < 30 then
    return jsonb_build_object('ok', false, 'why', 'limit', 'used_s', used, 'now', now());
  end if;
  lk := _corner_lock(rid, uid, cfg);
  if lk->>'lock_until' is not null then
    return jsonb_build_object('ok', false, 'why', 'busy', 'lock_until', lk->'lock_until', 'kind', lk->'kind', 'now', now());
  end if;
  insert into corner_sessions (restaurant_id, profile_id, game, day, allow_s, seed, client_id)
  values (rid, uid, p_game, d, least((g->>'cap')::int, rem), floor(random() * 2147483646)::int + 1, p_client_id)
  returning * into s;
  return jsonb_build_object('ok', true, 'session', s.id, 'seed', s.seed, 'allow_s', s.allow_s, 'now', now());
end $$;
revoke all on function public.corner_session_start(text, uuid) from public, anon;
grant execute on function public.corner_session_start(text, uuid) to authenticated;

/** End a round. The time it ran always counts toward the day. The score stands only when no work for this person came
 *  in during it, it kept to its allowance, and it is within what the game can give. A closed round returns its answer. */
create or replace function public.corner_session_end(p_session uuid, p_score int, p_stats jsonb, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  rid uuid := _corner_rid(); uid uuid := auth.uid(); cfg jsonb; s corner_sessions; g jsonb;
  wall numeric; secs int; st text; sc int; v_why text; b jsonb; best int; used int; ans jsonb; n int := 0; ms numeric;
  seen uuid[] := '{}'; item uuid; ok boolean;
begin
  select * into s from corner_sessions x where x.id = p_session and x.profile_id = uid and x.restaurant_id = rid for update;
  if not found then raise exception 'That round is not yours.' using errcode = '42501'; end if;
  cfg := _corner_cfg(rid);
  if s.status = 'open' then
    g := _corner_game(s.game);
    wall := extract(epoch from now() - s.started_at);
    secs := least(wall, s.allow_s)::int;
    sc := p_score;
    if p_reason in ('lock', 'left', 'practice') then
      st := case when p_reason = 'lock' then 'locked' else 'left' end; sc := null; v_why := p_reason;
    else
      b := _corner_busy_at(rid, _corner_watch(uid), s.started_at);
      if b is not null and (b->>'at')::timestamptz < now() - interval '3 seconds' then
        st := 'locked'; sc := null; v_why := 'new work came in during the round (' || (b->>'kind') || ')';
      elsif wall > s.allow_s + 10 then
        st := 'over'; sc := null; v_why := 'the round ran past its time';
      elsif s.game = 'carrom' then
        st := 'refused'; sc := null; v_why := 'Carrom scores only in a live match';
      else
        if s.game = 'menu_master' then
          -- recomputed: each of the first ten distinct dishes answered with this property's own price scores 100,
          -- plus up to 50 for speed (50 under a second, one less for every 200 ms after)
          sc := 0;
          for ans in select x from jsonb_array_elements(case when jsonb_typeof(p_stats->'answers') = 'array'
                                                             then p_stats->'answers' else '[]'::jsonb end) x loop
            exit when n >= 10;
            begin item := (ans->>'item')::uuid; exception when others then continue; end;
            if item is null or item = any(seen) then continue; end if;
            seen := seen || item; n := n + 1;
            select exists (select 1 from menu_items m where m.id = item and m.restaurant_id = rid
                             and m.price = (ans->>'price')::numeric) into ok;
            if ok then
              ms := greatest(coalesce((ans->>'ms')::numeric, 60000), 0);
              sc := sc + 100 + greatest(0, least(50, 50 - floor(greatest(ms - 1000, 0) / 200)))::int;
            end if;
          end loop;
        end if;
        if sc is null or sc < 0 then
          st := 'refused'; sc := null; v_why := 'no score';
        elsif (g->>'max') is not null and sc > (g->>'max')::int then
          st := 'refused'; v_why := 'more than the game gives'; sc := null;
        elsif (g->>'rate') is not null and sc > ceil((g->>'rate')::numeric * wall) + 1 then
          st := 'refused'; v_why := 'faster than the game can be played'; sc := null;
        elsif wall < (g->>'min')::int then
          st := 'refused'; v_why := 'too short a round'; sc := null;
        else
          st := 'done';
        end if;
      end if;
    end if;
    update corner_sessions x set status = st, score = sc, ended_at = now(), seconds = secs, why = v_why,
           stats = case when p_stats is null or octet_length(p_stats::text) > 16000 then null else p_stats end
     where x.id = s.id
    returning * into s;
  end if;
  select max(x.score) into best from corner_sessions x
   where x.profile_id = uid and x.game = s.game and x.status = 'done' and x.voided_at is null;
  used := _corner_used(uid, s.day);
  return jsonb_build_object('ok', true, 'status', s.status, 'score', s.score, 'best', best, 'why', s.why,
                            'used_s', used, 'remaining_s', greatest((cfg->>'daily_minutes')::int * 60 - used, 0));
end $$;
revoke all on function public.corner_session_end(uuid, int, jsonb, text) from public, anon;
grant execute on function public.corner_session_end(uuid, int, jsonb, text) to authenticated;

/** The owner or a manager takes a score off the board. */
create or replace function public.corner_score_void(p_session uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _corner_rid(); uid uuid := auth.uid(); r text;
begin
  r := auth_role()::text;
  if r is null or r not in ('owner', 'manager') then
    raise exception 'Only the owner or a manager takes a score off the board.' using errcode = '42501';
  end if;
  update corner_sessions x set voided_at = now(), voided_by = uid
   where x.id = p_session and x.restaurant_id = rid and x.voided_at is null;
  if not found then raise exception 'That score is not on this property''s board.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.corner_score_void(uuid) from public, anon;
grant execute on function public.corner_score_void(uuid) to authenticated;
