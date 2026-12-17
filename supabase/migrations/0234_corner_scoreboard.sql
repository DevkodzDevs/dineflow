-- 0234 — Staff corner, T2: the team scoreboard.
--
-- corner_board() (0233) is re-made with the same signature and grants; it now also carries
--   scores: { today, week, last_week }   — each block from _corner_scores() below, or null when the owner switched the board off.
--
-- What each list means (computed on read, nothing stored):
--   sellers  paid bills of the period, credited to the login that opened the order (orders.created_by). Rupees only for the
--            owner and a manager, or for everyone when the owner ticked show_amounts.
--   turns    dine-in orders at a table, seated (orders.created_at) to paid (bills.paid_at), 10 min to 4 h; the median per
--            opener; at least 3 tables in a day, 5 in a week.
--   reviews  guest ratings at a table, credited to the opener of the newest order at that table in the six hours before
--            the rating. A rating with no table is not credited. Guest name and phone never leave the database.
--   resets   table cleanings finished (done_at - created_at), median per cleaner; at least 3 a day, 5 a week.
--   games    each enabled game's best scores (status done, not voided), top three.
-- Owners are never ranked. Everything is per India day / India week (Monday to Sunday).
-- No new table, no new index: bills_rid_paid_idx, guest_feedback_idx, table_cleanings_day_idx, corner_sessions_board_idx.

/** Who may be ranked: this property's people, never an owner. */
create or replace function public._corner_people(p_rid uuid) returns table (id uuid, name text, tone text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(btrim(p.display_name), ''), p.full_name), p.avatar_tone::text
    from profiles p where p.restaurant_id = p_rid and p.role::text <> 'owner';
$$;
revoke all on function public._corner_people(uuid) from public, anon, authenticated;

create or replace function public._corner_scores(p_rid uuid, p_from date, p_to date, p_amounts boolean, p_games text[])
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t0 timestamptz := (p_from::timestamp at time zone 'Asia/Kolkata');
  t1 timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Kolkata');
  mn int := case when p_to > p_from then 5 else 3 end;
  sellers jsonb; turns jsonb; reviews jsonb; best_review jsonb; resets jsonb; games jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'tone', x.tone, 'n', x.n)
                            || case when p_amounts then jsonb_build_object('amount', x.a) else '{}'::jsonb end
                            order by x.a desc, x.n desc, x.name), '[]'::jsonb)
    into sellers
    from (select pp.id, pp.name, pp.tone, count(*)::int n, round(sum(b.total), 2) a
            from bills b join orders o on o.id = b.order_id join _corner_people(p_rid) pp on pp.id = o.created_by
           where b.restaurant_id = p_rid and b.status = 'paid' and b.paid_at >= t0 and b.paid_at < t1
           group by pp.id, pp.name, pp.tone
           order by a desc, n desc limit 5) x;

  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'tone', x.tone, 'n', x.n, 'minutes', x.m)
                            order by x.m, x.n desc, x.name), '[]'::jsonb)
    into turns
    from (select pp.id, pp.name, pp.tone, count(*)::int n,
                 round((percentile_cont(0.5) within group (order by extract(epoch from b.paid_at - o.created_at)) / 60)::numeric, 1) m
            from bills b join orders o on o.id = b.order_id join _corner_people(p_rid) pp on pp.id = o.created_by
           where b.restaurant_id = p_rid and b.status = 'paid' and b.paid_at >= t0 and b.paid_at < t1
             and o.type = 'dine_in' and o.table_id is not null
             and b.paid_at - o.created_at between interval '10 minutes' and interval '4 hours'
           group by pp.id, pp.name, pp.tone
          having count(*) >= mn
           order by m, n desc limit 5) x;

  with credited as (
    select f.id, f.rating, f.comment, f.created_at, o.created_by
      from guest_feedback f
      join lateral (select o.created_by from orders o
                     where o.restaurant_id = p_rid and o.table_id = f.table_id
                       and o.created_at <= f.created_at and o.created_at > f.created_at - interval '6 hours'
                     order by o.created_at desc limit 1) o on true
     where f.restaurant_id = p_rid and f.table_id is not null and f.rating is not null
       and f.created_at >= t0 and f.created_at < t1
  )
  select
    (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'tone', x.tone, 'n', x.n, 'avg', x.av)
                               order by x.av desc, x.n desc, x.name), '[]'::jsonb)
       from (select pp.id, pp.name, pp.tone, count(*)::int n, round(avg(c.rating)::numeric, 2) av
               from credited c join _corner_people(p_rid) pp on pp.id = c.created_by
              group by pp.id, pp.name, pp.tone
             having count(*) >= case when p_to > p_from then 3 else 1 end
              order by av desc, n desc limit 5) x),
    (select jsonb_build_object('id', pp.id, 'name', pp.name, 'tone', pp.tone, 'rating', c.rating,
                               'comment', left(nullif(btrim(c.comment), ''), 140), 'at', c.created_at)
       from credited c join _corner_people(p_rid) pp on pp.id = c.created_by
      order by c.rating desc, length(coalesce(c.comment, '')) desc, c.created_at desc limit 1)
    into reviews, best_review;

  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'tone', x.tone, 'n', x.n, 'minutes', x.m)
                            order by x.m, x.n desc, x.name), '[]'::jsonb)
    into resets
    from (select pp.id, pp.name, pp.tone, count(*)::int n,
                 round((percentile_cont(0.5) within group (order by extract(epoch from c.done_at - c.created_at)) / 60)::numeric, 1) m
            from table_cleanings c join _corner_people(p_rid) pp on pp.id = c.done_by
           where c.restaurant_id = p_rid and c.created_at >= t0 - interval '1 day' and c.created_at < t1
             and c.done_at >= t0 and c.done_at < t1 and c.done_at > c.created_at
           group by pp.id, pp.name, pp.tone
          having count(*) >= mn
           order by m, n desc limit 5) x;

  select coalesce(jsonb_object_agg(g.game, g.top), '{}'::jsonb)
    into games
    from (select s.game, jsonb_agg(jsonb_build_object('session', s.id, 'id', s.profile_id, 'name', pp.name, 'tone', pp.tone,
                                                      'score', s.score) order by s.score desc, s.ended_at) top
            from (select s.*, row_number() over (partition by s.game order by s.score desc, s.ended_at) rn
                    from corner_sessions s
                   where s.restaurant_id = p_rid and s.day between p_from and p_to and s.status = 'done'
                     and s.voided_at is null and s.score is not null and s.game = any(p_games)
                     and (s.game <> 'carrom' or s.score > 0)) s
            join _corner_people(p_rid) pp on pp.id = s.profile_id
           where s.rn <= 3
           group by s.game) g;

  return jsonb_build_object('from', p_from, 'to', p_to, 'sellers', sellers, 'turns', turns, 'reviews', reviews,
                            'best_review', best_review, 'resets', resets, 'games', games);
end $$;
revoke all on function public._corner_scores(uuid, date, date, boolean, text[]) from public, anon, authenticated;

/** The whole /corner screen in one call — 0233's, plus the scoreboard. */
create or replace function public.corner_board() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  rid uuid := _corner_rid(); uid uuid := auth.uid(); cfg jsonb; d date := (now() at time zone 'Asia/Kolkata')::date;
  used int; lk jsonb; nm text; bests jsonb; role text; wk date; amounts boolean; games text[]; scores jsonb;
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
  if coalesce((cfg->>'board_on')::boolean, true) then
    wk := d - (extract(isodow from d)::int - 1);
    amounts := coalesce(role in ('owner', 'manager'), false) or coalesce((cfg->>'show_amounts')::boolean, false);
    select coalesce(array_agg(x), '{}') into games from jsonb_array_elements_text(cfg->'games') x;
    scores := jsonb_build_object(
      'today', _corner_scores(rid, d, d, amounts, games),
      'week', _corner_scores(rid, wk, d, amounts, games),
      'last_week', _corner_scores(rid, wk - 7, wk - 1, amounts, games));
  end if;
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
    'scores', scores,
    'now', now());
end $$;
revoke all on function public.corner_board() from public, anon;
grant execute on function public.corner_board() to authenticated;
