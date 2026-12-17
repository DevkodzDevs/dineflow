-- 0236 — Staff corner, T10: Carrom live, two colleagues on two devices.
--
-- A match is two rounds (corner_sessions, game 'carrom') joined by one row here. The shooter's device simulates each shot
-- (the physics is deterministic: lib/corner/carromPhysics.ts) and sends the shot, the resting board and its hash; the other
-- device replays the shot and compares hashes — a difference is flagged and the match ends with no score for either.
-- Only a live match scores Carrom (0233 refuses a one-device Carrom score): points pocketed, plus 10 for a win.
--
-- The line: a private Realtime Broadcast topic per match ('crn:' + 32 hex), sent by the database (realtime.send) and
-- readable only by the match's two players; nobody may send from a browser (no insert policy). The line only makes it
-- fast: every shot is also stored, so corner_match_get(match, after_seq) carries a device that missed some (the fallback
-- when the line does not join is polling it every 2 s).
--
-- Calls (all definer, all through _corner_rid(): signed in, a member, the add-on on):
--   corner_match_open(p_session)                → {match, topic, seq}   the host's open round becomes a waiting table
--   corner_match_list()                         → [{match, host, name, created_at}] waiting tables in this property (10 min)
--   corner_match_join(p_match, p_session)       → the match            a colleague's open round joins; host plays first (white)
--   corner_match_shot(p_match, p_seq, p_shot, p_state, p_hash, p_next, p_points, p_over, p_winner) → the match
--   corner_match_get(p_match, p_after)          → the match + the shots after p_after
--   corner_match_flag(p_match, p_seq, p_hash)   → ends 'disputed', no score
--   corner_match_leave(p_match)                 → ends 'left' (or 'expired' if nobody joined), no score
-- A player locked by new work (0233's rule) cannot shoot: the match ends 'left' for both.

create table if not exists public.corner_matches (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references public.restaurants(id) on delete cascade,
  host_id        uuid not null references public.profiles(id) on delete cascade,
  guest_id       uuid references public.profiles(id) on delete cascade,
  host_session   uuid not null references public.corner_sessions(id) on delete cascade,
  guest_session  uuid references public.corner_sessions(id) on delete cascade,
  topic          text not null unique,
  status         text not null default 'waiting' check (status in ('waiting','playing','done','left','disputed','expired')),
  seq            int  not null default 0,
  turn           text not null default 'host' check (turn in ('host','guest')),
  state          jsonb,
  hash           text,
  shots          jsonb not null default '[]'::jsonb,
  points         jsonb not null default '{"host":0,"guest":0}'::jsonb,
  winner         text check (winner in ('host','guest','draw')),
  why            text,
  created_at     timestamptz not null default now(),
  started_at     timestamptz,
  updated_at     timestamptz not null default now()
);
create index if not exists corner_matches_rid_idx on public.corner_matches (restaurant_id, status, created_at desc);
create index if not exists corner_matches_host_idx on public.corner_matches (host_id);
create index if not exists corner_matches_guest_idx on public.corner_matches (guest_id);
create index if not exists corner_matches_host_session_idx on public.corner_matches (host_session);
create index if not exists corner_matches_guest_session_idx on public.corner_matches (guest_session);

alter table public.corner_matches enable row level security;
revoke all on public.corner_matches from anon, authenticated;
grant select on public.corner_matches to authenticated;
drop policy if exists corner_matches_read on public.corner_matches;
create policy corner_matches_read on public.corner_matches for select to authenticated
  using (restaurant_id = (select auth_restaurant_id()));

-- the line: only the two players may listen on their match's topic; nobody may send
do $rt$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists corner_match_listen on realtime.messages';
    execute $p$create policy corner_match_listen on realtime.messages for select to authenticated
              using (realtime.messages.extension = 'broadcast'
                     and exists (select 1 from public.corner_matches m
                                  where m.topic = (select realtime.topic())
                                    and (select auth.uid()) in (m.host_id, m.guest_id)))$p$;
  end if;
end $rt$;

/** The switch for the line: false and both devices poll (no deploy). */
create or replace function public._corner_rt() returns boolean language sql immutable set search_path = public as $$ select true $$;
revoke all on function public._corner_rt() from public, anon, authenticated;

/** Tell both players something. A Realtime fault never fails the write that called it. */
create or replace function public._corner_poke(p_topic text, p_event text, p_payload jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not _corner_rt() or p_topic is null then return; end if;
  begin
    perform realtime.send(coalesce(p_payload, '{}'::jsonb), p_event, p_topic, true);
  exception when others then null;
  end;
end $$;
revoke all on function public._corner_poke(text, text, jsonb) from public, anon, authenticated;

/** The match as a player reads it (the shots after p_after only). */
create or replace function public._corner_match_json(m public.corner_matches, p_after int) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('match', m.id, 'topic', m.topic, 'status', m.status, 'seq', m.seq, 'turn', m.turn,
    'host', jsonb_build_object('id', m.host_id, 'name', (select coalesce(nullif(btrim(p.display_name), ''), p.full_name) from profiles p where p.id = m.host_id)),
    'guest', case when m.guest_id is null then null else
             jsonb_build_object('id', m.guest_id, 'name', (select coalesce(nullif(btrim(p.display_name), ''), p.full_name) from profiles p where p.id = m.guest_id)) end,
    'state', m.state, 'hash', m.hash, 'points', m.points, 'winner', m.winner, 'why', m.why,
    'shots', coalesce((select jsonb_agg(s order by (s->>'seq')::int) from jsonb_array_elements(m.shots) s
                        where (s->>'seq')::int > coalesce(p_after, 0)), '[]'::jsonb),
    'created_at', m.created_at, 'started_at', m.started_at, 'updated_at', m.updated_at, 'now', now());
$$;
revoke all on function public._corner_match_json(public.corner_matches, int) from public, anon, authenticated;

/** End a match: close both rounds. Scores stand only for 'done', and only when neither player was locked by new work. */
create or replace function public._corner_match_close(p_id uuid, p_status text, p_why text) returns public.corner_matches
language plpgsql security definer set search_path = public as $$
declare m corner_matches; hs corner_sessions; gs corner_sessions; st text := p_status; v_why text := p_why;
        b jsonb; hsc int; gsc int;
begin
  select * into m from corner_matches where id = p_id for update;
  select * into hs from corner_sessions where id = m.host_session;
  select * into gs from corner_sessions where id = m.guest_session;
  if st = 'done' then
    b := _corner_busy_at(m.restaurant_id, _corner_watch(m.host_id), hs.started_at);
    if b is null and gs.id is not null then b := _corner_busy_at(m.restaurant_id, _corner_watch(m.guest_id), gs.started_at); end if;
    if b is not null and (b->>'at')::timestamptz < now() - interval '3 seconds' then
      st := 'left'; v_why := 'new work came in during the match (' || (b->>'kind') || ')';
    end if;
  end if;
  if st = 'done' then
    hsc := least(greatest(coalesce((m.points->>'host')::int, 0), 0), 9) + case when m.winner = 'host' then 10 else 0 end;
    gsc := least(greatest(coalesce((m.points->>'guest')::int, 0), 0), 9) + case when m.winner = 'guest' then 10 else 0 end;
  end if;
  update corner_sessions x set
      status = case when st = 'done' then 'done' when st = 'disputed' then 'refused' else 'left' end,
      score = case when st <> 'done' then null when x.id = m.host_session then hsc else gsc end,
      ended_at = now(), seconds = least(extract(epoch from now() - x.started_at), x.allow_s)::int,
      why = coalesce(v_why, 'live match ' || st),
      stats = jsonb_build_object('match', m.id, 'points', m.points, 'winner', m.winner, 'shots', m.seq)
   where x.id in (m.host_session, m.guest_session) and x.status = 'open';
  update corner_matches set status = st, why = v_why, updated_at = now() where id = p_id returning * into m;
  perform _corner_poke(m.topic, 'end', jsonb_build_object('status', st, 'why', v_why, 'winner', m.winner, 'points', m.points));
  return m;
end $$;
revoke all on function public._corner_match_close(uuid, text, text) from public, anon, authenticated;

/** The caller's own open Carrom round, or an error. */
create or replace function public._corner_my_carrom(p_session uuid) returns public.corner_sessions
language plpgsql stable security definer set search_path = public as $$
declare s corner_sessions;
begin
  select * into s from corner_sessions x
   where x.id = p_session and x.profile_id = auth.uid() and x.game = 'carrom' and x.status = 'open';
  if not found then raise exception 'Start a Carrom round first.' using errcode = '22023'; end if;
  return s;
end $$;
revoke all on function public._corner_my_carrom(uuid) from public, anon, authenticated;

create or replace function public.corner_match_open(p_session uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _corner_rid(); s corner_sessions; m corner_matches;
begin
  s := _corner_my_carrom(p_session);
  select * into m from corner_matches x where x.host_session = s.id;
  if not found then
    -- one waiting table per person: an older one of theirs expires
    update corner_matches x set status = 'expired', why = 'a new table was opened', updated_at = now()
     where x.host_id = auth.uid() and x.status = 'waiting';
    insert into corner_matches (restaurant_id, host_id, host_session, topic)
    values (rid, auth.uid(), s.id, 'crn:' || replace(gen_random_uuid()::text, '-', ''))
    returning * into m;
  end if;
  return _corner_match_json(m, 0);
end $$;
revoke all on function public.corner_match_open(uuid) from public, anon;
grant execute on function public.corner_match_open(uuid) to authenticated;

create or replace function public.corner_match_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := _corner_rid(); out jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('match', m.id, 'host', m.host_id,
           'name', coalesce(nullif(btrim(p.display_name), ''), p.full_name), 'created_at', m.created_at,
           'mine', m.host_id = auth.uid()) order by m.created_at desc), '[]'::jsonb)
    into out
    from corner_matches m join profiles p on p.id = m.host_id
    join corner_sessions s on s.id = m.host_session and s.status = 'open'
   where m.restaurant_id = rid and m.status = 'waiting' and m.created_at > now() - interval '10 minutes';
  return out;
end $$;
revoke all on function public.corner_match_list() from public, anon;
grant execute on function public.corner_match_list() to authenticated;

create or replace function public.corner_match_join(p_match uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _corner_rid(); s corner_sessions; m corner_matches;
begin
  s := _corner_my_carrom(p_session);
  select * into m from corner_matches x where x.id = p_match and x.restaurant_id = rid for update;
  if not found then raise exception 'That table is not here any more.' using errcode = '22023'; end if;
  if m.guest_id = auth.uid() then return _corner_match_json(m, 0); end if;
  if m.host_id = auth.uid() then raise exception 'That is your own table.' using errcode = '22023'; end if;
  if m.status <> 'waiting' or m.created_at < now() - interval '10 minutes' then
    raise exception 'Someone else took that table, or it closed.' using errcode = '22023';
  end if;
  if not exists (select 1 from corner_sessions x where x.id = m.host_session and x.status = 'open') then
    raise exception 'The host has left that table.' using errcode = '22023';
  end if;
  update corner_matches set guest_id = auth.uid(), guest_session = s.id, status = 'playing', turn = 'host',
         started_at = now(), updated_at = now()
   where id = m.id returning * into m;
  perform _corner_poke(m.topic, 'join', jsonb_build_object('guest', auth.uid(), 'seq', m.seq));
  return _corner_match_json(m, 0);
end $$;
revoke all on function public.corner_match_join(uuid, uuid) from public, anon;
grant execute on function public.corner_match_join(uuid, uuid) to authenticated;

/** One shot. Only the player whose turn it is, only the next number. p_shot: {x, vx, vy} (integers); p_state: the resting
 *  board; p_next: whose turn after it; p_points: {host, guest}; p_over: the match ended with this shot (p_winner). */
create or replace function public.corner_match_shot(p_match uuid, p_seq int, p_shot jsonb, p_state jsonb, p_hash text,
                                                    p_next text, p_points jsonb, p_over boolean, p_winner text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _corner_rid(); uid uuid := auth.uid(); m corner_matches; me text; lk jsonb; hp int; gp int; shot jsonb;
begin
  select * into m from corner_matches x where x.id = p_match and x.restaurant_id = rid for update;
  if not found or uid not in (m.host_id, coalesce(m.guest_id, m.host_id)) then
    raise exception 'That match is not yours.' using errcode = '42501';
  end if;
  if m.status <> 'playing' then return _corner_match_json(m, p_seq - 1); end if;
  me := case when uid = m.host_id then 'host' else 'guest' end;
  if m.turn <> me then raise exception 'It is not your turn.' using errcode = '22023'; end if;
  if p_seq is distinct from m.seq + 1 then raise exception 'That shot is out of order.' using errcode = '22023'; end if;
  if p_next not in ('host', 'guest') then raise exception 'Whose turn is next?' using errcode = '22023'; end if;
  if jsonb_typeof(p_shot) <> 'object' or jsonb_typeof(p_shot->'vx') <> 'number' or jsonb_typeof(p_shot->'vy') <> 'number'
     or jsonb_typeof(p_shot->'x') <> 'number' then
    raise exception 'That shot does not read.' using errcode = '22023';
  end if;
  if p_state is null or octet_length(p_state::text) > 8000 or p_hash is null or length(p_hash) > 64 then
    raise exception 'That board does not read.' using errcode = '22023';
  end if;
  hp := coalesce((p_points->>'host')::int, -1); gp := coalesce((p_points->>'guest')::int, -1);
  if hp < 0 or gp < 0 or hp > 9 or gp > 9 then raise exception 'Those points do not read.' using errcode = '22023'; end if;
  if p_over and p_winner not in ('host', 'guest', 'draw') then raise exception 'Who won?' using errcode = '22023'; end if;
  if m.seq >= 400 then raise exception 'That match has run too long.' using errcode = '22023'; end if;

  lk := _corner_lock(rid, uid, _corner_cfg(rid));
  if lk->>'lock_until' is not null then
    m := _corner_match_close(m.id, 'left', 'new work came in (' || (lk->>'kind') || ')');
    return _corner_match_json(m, p_seq - 1);
  end if;

  shot := jsonb_build_object('seq', p_seq, 'by', me, 'x', (p_shot->>'x')::int, 'vx', (p_shot->>'vx')::int, 'vy', (p_shot->>'vy')::int,
                             'hash', p_hash, 'next', p_next, 'points', jsonb_build_object('host', hp, 'guest', gp));
  update corner_matches set seq = p_seq, turn = p_next, state = p_state, hash = p_hash,
         points = jsonb_build_object('host', hp, 'guest', gp), shots = shots || jsonb_build_array(shot),
         winner = case when p_over then p_winner else null end, updated_at = now()
   where id = m.id returning * into m;
  perform _corner_poke(m.topic, 'shot', shot);
  if p_over then m := _corner_match_close(m.id, 'done', null); end if;
  return _corner_match_json(m, p_seq - 1);
end $$;
revoke all on function public.corner_match_shot(uuid, int, jsonb, jsonb, text, text, jsonb, boolean, text) from public, anon;
grant execute on function public.corner_match_shot(uuid, int, jsonb, jsonb, text, text, jsonb, boolean, text) to authenticated;

create or replace function public.corner_match_get(p_match uuid, p_after int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _corner_rid(); m corner_matches;
begin
  select * into m from corner_matches x where x.id = p_match and x.restaurant_id = rid;
  if not found or auth.uid() not in (m.host_id, coalesce(m.guest_id, m.host_id)) then
    raise exception 'That match is not yours.' using errcode = '42501';
  end if;
  -- a match nobody moved for 3 minutes ends; a waiting table nobody joined in 10 minutes closes
  if m.status = 'playing' and m.updated_at < now() - interval '3 minutes' then
    m := _corner_match_close(m.id, 'left', 'nobody played for 3 minutes');
  elsif m.status = 'waiting' and m.created_at < now() - interval '10 minutes' then
    m := _corner_match_close(m.id, 'expired', 'nobody joined');
  end if;
  return _corner_match_json(m, p_after);
end $$;
revoke all on function public.corner_match_get(uuid, int) from public, anon;
grant execute on function public.corner_match_get(uuid, int) to authenticated;

create or replace function public.corner_match_flag(p_match uuid, p_seq int, p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _corner_rid(); m corner_matches;
begin
  select * into m from corner_matches x where x.id = p_match and x.restaurant_id = rid;
  if not found or auth.uid() not in (m.host_id, coalesce(m.guest_id, m.host_id)) then
    raise exception 'That match is not yours.' using errcode = '42501';
  end if;
  if m.status in ('playing', 'waiting') then
    m := _corner_match_close(m.id, 'disputed', 'the two boards did not agree after shot ' || coalesce(p_seq, 0));
  end if;
  return _corner_match_json(m, 0);
end $$;
revoke all on function public.corner_match_flag(uuid, int, text) from public, anon;
grant execute on function public.corner_match_flag(uuid, int, text) to authenticated;

create or replace function public.corner_match_leave(p_match uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _corner_rid(); m corner_matches;
begin
  select * into m from corner_matches x where x.id = p_match and x.restaurant_id = rid;
  if not found or auth.uid() not in (m.host_id, coalesce(m.guest_id, m.host_id)) then
    raise exception 'That match is not yours.' using errcode = '42501';
  end if;
  if m.status = 'waiting' then m := _corner_match_close(m.id, 'expired', 'the host left');
  elsif m.status = 'playing' then m := _corner_match_close(m.id, 'left', 'a player left');
  end if;
  return _corner_match_json(m, 0);
end $$;
revoke all on function public.corner_match_leave(uuid) from public, anon;
grant execute on function public.corner_match_leave(uuid) to authenticated;
