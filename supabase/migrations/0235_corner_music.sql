-- 0235 — Staff corner, T3: music for the team.
--
-- The signage music tables (0229) are readable by the owner and a manager only. Staff hear the loops the owner ticked in the
-- Corner's Setup (corner_settings.music_loops) through one definer read, corner_music(). Nothing in signage is changed; songs
-- stay in the public `signage` bucket and are uploaded where they always were (Settings → TV signage).
--
-- corner_music() → {
--   on:      boolean      — may this person play now
--   why:     null | 'off' (the owner has music off) | 'signage' (the TV signage add-on is off) | 'break' (break time only, and
--            this is not a break)
--   loops:   [{ id, name, shuffle, repeat, crossfade, items: [{ id, kind:'audio', path, mime, bytes, duration_ms, name }] }]
--            — the ticked loops in the owner's order, only when on; a loop with no song is left out
--   choices: [{ id, name, songs }] — every music loop of the property, for the owner's Setup only (null for anyone else)
--   next_break: timestamptz | null — when 'break', the next window's start
-- }

create or replace function public.corner_music() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  rid uuid := _corner_rid(); cfg jsonb; why text; loops jsonb := '[]'::jsonb; choices jsonb; ids uuid[];
begin
  cfg := _corner_cfg(rid);
  if not coalesce((cfg->>'music_on')::boolean, false) then why := 'off';
  elsif not has_feature('signage') then why := 'signage';
  elsif coalesce((cfg->>'music_break_only')::boolean, false) and (cfg->>'break_mode') <> 'any'
        and not _corner_in_break(cfg->'breaks', now()) then why := 'break';
  end if;

  if why is null then
    select coalesce(array_agg(x::uuid), '{}') into ids from jsonb_array_elements_text(coalesce(cfg->'music_loops', '[]'::jsonb)) x;
    select coalesce(jsonb_agg(l.j order by l.ord), '[]'::jsonb) into loops
      from (select u.ord,
                   jsonb_build_object('id', ml.id, 'name', ml.name, 'shuffle', ml.shuffle, 'repeat', ml.repeat_mode, 'crossfade', ml.crossfade,
                     'items', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', 'audio', 'path', m.object_path, 'mime', m.mime,
                                                                   'bytes', m.bytes, 'duration_ms', m.duration_ms, 'name', m.name) order by mi.position)
                                 from signage_music_items mi join signage_media m on m.id = mi.media_id
                                where mi.music_id = ml.id and m.kind = 'audio'), '[]'::jsonb)) j
              from unnest(ids) with ordinality u(id, ord)
              join signage_music_loops ml on ml.id = u.id and ml.restaurant_id = rid) l
     where jsonb_array_length(l.j->'items') > 0;
  end if;

  if auth_role()::text = 'owner' then
    select coalesce(jsonb_agg(jsonb_build_object('id', ml.id, 'name', ml.name,
                     'songs', (select count(*) from signage_music_items mi where mi.music_id = ml.id)) order by ml.created_at), '[]'::jsonb)
      into choices from signage_music_loops ml where ml.restaurant_id = rid;
  end if;

  return jsonb_build_object('on', why is null, 'why', why, 'loops', loops, 'choices', choices,
    'next_break', case when why = 'break' then _corner_next_break(cfg->'breaks', now()) end);
end $$;
revoke all on function public.corner_music() from public, anon;
grant execute on function public.corner_music() to authenticated;
