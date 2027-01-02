-- 0267 · Team tests — people without a DineFlow or Claude login test the app from a link and send what they find (2027-01-02)
--
-- The owner: "I will share this with my teammates, they do not have Claude; if they mention an issue, how do I receive it?
-- Pass must show as pass, a problem must say what it is, with a screenshot, and I need a final report."
--
--  1. qa_rounds — one round of testing. qa_testers — a person in it, with their own secret link (/test/<token>) and the part
--     they test (null = every part). qa_results — one row per person and step: pass, problem or retest. When a problem is
--     passed after a fix its note and screenshots stay on the row (was_problem), so the report can say what was fixed.
--     The steps themselves live in the code (apps/web/lib/qa/steps.ts); a row holds only the step's id, "1-04".
--  2. Only the master reads the tables. Nobody writes them: the master writes through qa_round_* / qa_tester_* / qa_retest,
--     a tester through qa_open / qa_save / qa_shot_slot, which only this app's server (the service role) may call.
--  3. qa-shots — a private bucket for the screenshots, one folder per tester. The server signs each upload after qa_shot_slot
--     has checked the link; the master reads them by a signed address.

create table if not exists public.qa_rounds (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  place text check (place is null or length(place) <= 120),      -- where they test: shown on their page
  is_open boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists qa_rounds_created_by on public.qa_rounds (created_by);

create table if not exists public.qa_testers (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.qa_rounds(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  part int check (part between 1 and 4),
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
create index if not exists qa_testers_round on public.qa_testers (round_id, created_at);

create table if not exists public.qa_results (
  tester_id uuid not null references public.qa_testers(id) on delete cascade,
  step text not null check (step ~ '^[1-4]-[0-9]{2}$'),
  status text not null check (status in ('pass', 'problem', 'retest')),
  severity text check (severity in ('stop', 'wrong', 'small')),
  note text check (note is null or length(note) <= 2000),
  shots text[] not null default '{}' check (cardinality(shots) <= 4),
  was_problem boolean not null default false,
  device text check (device is null or length(device) <= 200),
  updated_at timestamptz not null default now(),
  primary key (tester_id, step)
);

alter table public.qa_rounds enable row level security;
alter table public.qa_testers enable row level security;
alter table public.qa_results enable row level security;
drop policy if exists qa_rounds_read on public.qa_rounds;
create policy qa_rounds_read on public.qa_rounds for select to authenticated using ((select is_master()));
drop policy if exists qa_testers_read on public.qa_testers;
create policy qa_testers_read on public.qa_testers for select to authenticated using ((select is_master()));
drop policy if exists qa_results_read on public.qa_results;
create policy qa_results_read on public.qa_results for select to authenticated using ((select is_master()));
revoke all on public.qa_rounds, public.qa_testers, public.qa_results from anon, authenticated;
grant select on public.qa_rounds, public.qa_testers, public.qa_results to authenticated;
grant all on public.qa_rounds, public.qa_testers, public.qa_results to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('qa-shots', 'qa-shots', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists qa_shots_read on storage.objects;
create policy qa_shots_read on storage.objects for select to authenticated using (bucket_id = 'qa-shots' and public.is_master());
drop policy if exists qa_shots_delete on storage.objects;
create policy qa_shots_delete on storage.objects for delete to authenticated using (bucket_id = 'qa-shots' and public.is_master());

-- ─────────────────────────── the master ───────────────────────────
create or replace function public.qa_round_add(p_name text, p_place text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not is_master() then raise exception 'Master control only' using errcode = '42501'; end if;
  insert into qa_rounds (name, place, created_by) values (left(btrim(p_name), 80), nullif(left(btrim(coalesce(p_place, '')), 120), ''), auth.uid()) returning id into v;
  return v;
end $$;

create or replace function public.qa_round_set(p_id uuid, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_master() then raise exception 'Master control only' using errcode = '42501'; end if;
  update qa_rounds set is_open = p_open where id = p_id;
  if not found then raise exception 'That round is gone'; end if;
end $$;

-- the round, its people and answers; answers the screenshots' paths so the caller can empty the bucket
create or replace function public.qa_round_remove(p_id uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v text[];
begin
  if not is_master() then raise exception 'Master control only' using errcode = '42501'; end if;
  select coalesce(array_agg(o.name), '{}') into v from storage.objects o
    where o.bucket_id = 'qa-shots' and split_part(o.name, '/', 1) in (select t.id::text from qa_testers t where t.round_id = p_id);
  delete from qa_rounds where id = p_id;
  return v;
end $$;

create or replace function public.qa_tester_add(p_round uuid, p_name text, p_part int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not is_master() then raise exception 'Master control only' using errcode = '42501'; end if;
  if (select count(*) from qa_testers where round_id = p_round) >= 50 then raise exception 'A round takes 50 people at most'; end if;
  insert into qa_testers (round_id, name, part) values (p_round, left(btrim(p_name), 60), p_part) returning id into v;
  return v;
end $$;

create or replace function public.qa_tester_set(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_master() then raise exception 'Master control only' using errcode = '42501'; end if;
  update qa_testers set is_active = p_active where id = p_id;
  if not found then raise exception 'That person is gone'; end if;
end $$;

-- fixed: the same person is asked to try the step again
create or replace function public.qa_retest(p_tester uuid, p_step text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_master() then raise exception 'Master control only' using errcode = '42501'; end if;
  update qa_results set status = 'retest', updated_at = now() where tester_id = p_tester and step = p_step and status = 'problem';
  if not found then raise exception 'That step is not a problem any more'; end if;
end $$;

-- ─────────────────────────── the tester, through the app's server ───────────────────────────
create or replace function public._qa_tester(p_token text) returns public.qa_testers
language sql stable security definer set search_path = public as $$
  select t from qa_testers t join qa_rounds r on r.id = t.round_id
   where t.token = p_token and length(p_token) = 40 and t.is_active and r.is_open;
$$;

create or replace function public.qa_open(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t qa_testers := _qa_tester(p_token);
begin
  if t.id is null then return null; end if;
  if t.last_seen_at is null or t.last_seen_at < now() - interval '1 minute' then update qa_testers set last_seen_at = now() where id = t.id; end if;
  return jsonb_build_object('name', t.name, 'part', t.part,
    'round', (select jsonb_build_object('name', r.name, 'place', r.place) from qa_rounds r where r.id = t.round_id),
    'results', coalesce((select jsonb_agg(jsonb_build_object('step', x.step, 'status', x.status, 'severity', x.severity, 'note', x.note, 'shots', x.shots) order by x.step)
                           from qa_results x where x.tester_id = t.id), '[]'::jsonb));
end $$;

create or replace function public.qa_save(p_token text, p_step text, p_status text, p_severity text default null, p_note text default null,
  p_shots text[] default '{}', p_device text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t qa_testers := _qa_tester(p_token); shots text[] := coalesce(p_shots, '{}');
begin
  if t.id is null then raise exception 'This link is closed. Ask the person who sent it.' using errcode = 'P0002'; end if;
  if p_step !~ '^[1-4]-[0-9]{2}$' or (t.part is not null and left(p_step, 1)::int <> t.part) then raise exception 'That step is not yours'; end if;
  if not _hit('qa:' || t.id, 600, interval '1 hour') then raise exception 'Too many changes just now. Please wait a little.'; end if;
  -- '' takes an answer back. A step that was ever a problem is not wiped: its history stays for the report.
  if coalesce(p_status, '') = '' then
    delete from qa_results where tester_id = t.id and step = p_step and not was_problem; return;
  end if;
  if p_status not in ('pass', 'problem') then raise exception 'Pass or Problem'; end if;
  if cardinality(shots) > 4 then raise exception 'Four screenshots at most'; end if;
  if exists (select 1 from unnest(shots) s where s not like t.id::text || '/%'
             or not exists (select 1 from storage.objects o where o.bucket_id = 'qa-shots' and o.name = s)) then raise exception 'That screenshot did not arrive. Please add it again.'; end if;
  insert into qa_results as q (tester_id, step, status, severity, note, shots, was_problem, device)
  values (t.id, p_step, p_status,
    case when p_status = 'problem' then coalesce(p_severity, 'wrong') end,
    case when p_status = 'problem' then nullif(left(btrim(coalesce(p_note, '')), 2000), '') end,
    case when p_status = 'problem' then shots else '{}' end,
    p_status = 'problem', left(p_device, 200))
  on conflict (tester_id, step) do update set status = excluded.status, device = excluded.device, updated_at = now(),
    was_problem = q.was_problem or excluded.was_problem,
    severity = case when excluded.status = 'problem' then excluded.severity else q.severity end,
    note = case when excluded.status = 'problem' then excluded.note else q.note end,
    shots = case when excluded.status = 'problem' then excluded.shots else q.shots end;
end $$;

-- a place for one screenshot in this tester's folder: 60 an hour, 200 in all
create or replace function public.qa_shot_slot(p_token text) returns text
language plpgsql security definer set search_path = public as $$
declare t qa_testers := _qa_tester(p_token);
begin
  if t.id is null then raise exception 'This link is closed. Ask the person who sent it.' using errcode = 'P0002'; end if;
  if not _hit('qa-shot:' || t.id, 60, interval '1 hour')
     or (select count(*) from storage.objects where bucket_id = 'qa-shots' and name like t.id::text || '/%') >= 200 then raise exception 'Too many screenshots just now. Please wait a little.'; end if;
  return t.id::text || '/' || gen_random_uuid()::text || '.jpg';
end $$;

revoke all on function public.qa_round_add(text, text), public.qa_round_set(uuid, boolean), public.qa_round_remove(uuid), public.qa_tester_add(uuid, text, int),
  public.qa_tester_set(uuid, boolean), public.qa_retest(uuid, text), public._qa_tester(text), public.qa_open(text),
  public.qa_save(text, text, text, text, text, text[], text), public.qa_shot_slot(text) from public, anon, authenticated;
grant execute on function public.qa_round_add(text, text), public.qa_round_set(uuid, boolean), public.qa_round_remove(uuid), public.qa_tester_add(uuid, text, int),
  public.qa_tester_set(uuid, boolean), public.qa_retest(uuid, text) to authenticated;
grant execute on function public.qa_open(text), public.qa_save(text, text, text, text, text, text[], text), public.qa_shot_slot(text) to service_role;
