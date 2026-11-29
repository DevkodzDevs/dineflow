-- 0197 — "Update available" with what changed (2026-11-27).
--
-- The owner: "when we make changes, an app that is already installed must show 'update available'; the client taps
-- Update, sees what changed, and it updates properly." Every installed DineFlow (the Windows app, the Android app, an
-- iPhone's Home Screen app, a browser) opens the live site, so a deploy is the update; the app notices the new build
-- (/api/version) and shows a banner. These are the words in it: one row per update, written on Master control →
-- App files → "What's new", one change per line. The Windows and Android files keep their own notes (app_releases).
--
-- Not secret — the same words every client is shown — so anyone signed in (and the sign-in pages) may read them.
-- Writes go only through the two Master-control functions below.

create table if not exists public.app_updates (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  notes text not null default '' check (length(notes) <= 2000),
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz not null default now()
);
create index if not exists app_updates_published on public.app_updates (published_at desc);
alter table public.app_updates enable row level security;

drop policy if exists app_updates_read on public.app_updates;
create policy app_updates_read on public.app_updates for select to anon, authenticated using (true);
revoke insert, update, delete on public.app_updates from anon, authenticated;
grant select on public.app_updates to anon, authenticated;

/** Publish what changed. Lines are trimmed, blank ones dropped. */
create or replace function public.app_update_publish(p_title text, p_notes text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid; t text := btrim(coalesce(p_title, '')); n text;
begin
  if not is_master() then raise exception 'only Master control can publish update notes' using errcode = '42501'; end if;
  if t = '' then raise exception 'give the update a title'; end if;
  if length(t) > 120 then raise exception 'the title is longer than 120 characters'; end if;
  select coalesce(string_agg(btrim(l), E'\n' order by i), '') into n
    from unnest(string_to_array(replace(coalesce(p_notes, ''), E'\r', ''), E'\n')) with ordinality as x(l, i)
   where btrim(l) <> '';
  if length(n) > 2000 then raise exception 'the changes are longer than 2000 characters'; end if;
  insert into app_updates (title, notes, published_by) values (t, n, auth.uid()) returning id into rid;
  insert into admin_log (actor, action, target, meta) values (auth.uid(), 'app_update_publish', rid, jsonb_build_object('title', t));
  return rid;
end $$;
revoke all on function public.app_update_publish(text, text) from public, anon;
grant execute on function public.app_update_publish(text, text) to authenticated;

/** Take a note back (a typo, or published by mistake). */
create or replace function public.app_update_remove(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_master() then raise exception 'only Master control can remove update notes' using errcode = '42501'; end if;
  delete from app_updates where id = p_id;
  if not found then raise exception 'no such update note'; end if;
  insert into admin_log (actor, action, target, meta) values (auth.uid(), 'app_update_remove', p_id, '{}'::jsonb);
end $$;
revoke all on function public.app_update_remove(uuid) from public, anon;
grant execute on function public.app_update_remove(uuid) to authenticated;
