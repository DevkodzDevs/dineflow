-- 0244 — Staff corner: three games. Double Up (new) joins Kitchen Rush and Menu Master; Super Over and Carrom are
-- retired as Tray Runner was (the owner, 2026-12-18). docs/sections/corner.md · docs/decisions.md.
--
-- What changes:
--   * a round may be of game 'double_up' (the check on corner_sessions);
--   * Double Up's limits in _corner_game: a 180 s round, at most 30000, at most 160 a second, at least 10 s
--     (a strong expectimax bot reached 22,188 and 123 a second; a person at 3–4 moves a second about 9,000);
--   * the defaults (no settings row, and a new row) are the three games;
--   * the owner's Setup accepts only the three (corner_settings_save's `known`), so a retired game cannot be switched
--     back on; a saved list that still names one is cleaned below.
-- What does not: the old rounds of Tray Runner, Super Over and Carrom stay (their limits stay in _corner_game so an
-- old round still reads), and Carrom's live tables and calls (0236) are left as they are. Nothing is dropped.
-- Additive: no table, column or call is removed; corner_settings keeps its RLS policy from 0233 (no new table here).

-- ═══ a round of Double Up is allowed ══════════════════════════════════════════════════════════════════════════
alter table public.corner_sessions drop constraint if exists corner_sessions_game_check;
alter table public.corner_sessions add constraint corner_sessions_game_check
  check (game in ('menu_master','super_over','kitchen_rush','tray_runner','carrom','double_up'));

-- ═══ the three games are the default ══════════════════════════════════════════════════════════════════════════
alter table public.corner_settings alter column games set default array['menu_master','kitchen_rush','double_up'];

/** The property's settings as jsonb — its row, or the defaults when there is none. (0233; 0244: three games.) */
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
       'games', '["menu_master","kitchen_rush","double_up"]'::jsonb, 'break_mode', 'windows',
       'breaks', '[{"days":[1,2,3,4,5,6,7],"from":"15:00","to":"17:00"}]'::jsonb, 'daily_minutes', 15, 'lock_minutes', 5,
       'offline_play', true, 'show_amounts', false, 'music_on', false, 'music_break_only', false,
       'music_loops', '[]'::jsonb, 'prize', null));
$$;
revoke all on function public._corner_cfg(uuid) from public, anon, authenticated;

/** A game's limits: the longest round (s), the highest score, the most it can earn a second (null = not checked
 *  that way), and the shortest round that can score. Mirrored as BOUNDS in apps/web/lib/corner.ts (a test reads this).
 *  0244: double_up added; the retired games keep theirs so an old round still reads. */
create or replace function public._corner_game(p_game text) returns jsonb
language sql immutable set search_path = public as $$
  select case p_game
    when 'menu_master'  then '{"cap":180,"max":1500,"rate":null,"min":10}'::jsonb
    when 'super_over'   then '{"cap":240,"max":150,"rate":2,"min":20}'::jsonb
    when 'kitchen_rush' then '{"cap":180,"max":9000,"rate":50,"min":20}'::jsonb
    when 'tray_runner'  then '{"cap":180,"max":5400,"rate":30,"min":10}'::jsonb
    when 'carrom'       then '{"cap":300,"max":null,"rate":null,"min":20}'::jsonb
    when 'double_up'    then '{"cap":180,"max":30000,"rate":160,"min":10}'::jsonb
  end;
$$;
revoke all on function public._corner_game(text) from public, anon, authenticated;

-- ═══ a saved list that names a retired game ═══════════════════════════════════════════════════════════════════
-- Only the rows that name one; a row left with no game gets the three.
update public.corner_settings s
   set games = case when cardinality(k.kept) = 0 then array['menu_master','kitchen_rush','double_up'] else k.kept end,
       updated_at = now()
  from (select restaurant_id,
               coalesce(array(select g from unnest(games) g where g in ('menu_master','kitchen_rush','double_up')), '{}') kept
          from public.corner_settings
         where games && array['tray_runner','super_over','carrom']) k
 where s.restaurant_id = k.restaurant_id;

-- ═══ the owner's Setup: only the three games ══════════════════════════════════════════════════════════════════
/** The owner's settings. Keys that are sent replace the saved ones; keys that are not keep theirs. Returns the saved
 *  settings. Owner only — a manager who plays should not set their own limit. (0233; 0244: the three games only.) */
create or replace function public.corner_settings_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  rid uuid := _corner_rid(); uid uuid := auth.uid(); cur jsonb; n jsonb; w jsonb; d jsonb;
  v_games text[]; v_loops uuid[]; v_prize text; nb int := 0; f time; e time;
  known text[] := array['menu_master','kitchen_rush','double_up'];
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
