-- 0239 · Notifications when the app is closed (Web Push).
--
-- The owner's gap: the bell, the sound and the phone's own notification all need DineFlow to be OPEN (a realtime channel in a
-- running page). A closed app, a locked phone or a phone that has put the page to sleep got nothing — chat.md said "there is no
-- web push". This adds the two tables the server needs to change that:
--
--   push_subscriptions  one row per browser/device that said yes (its push address and keys), owned by one person
--   push_inbox          what a push is about: one row per device per event. A Web Push here carries NO payload (nothing to
--                       encrypt); the service worker wakes, asks /api/push/latest, and push_take() hands that device its
--                       waiting lines exactly once.
--
-- Who writes what:
--   * the signed-in person: push_save / push_muted / push_remove (their own device only) and push_take (their own device's
--     waiting lines). No table is written straight through the API: INSERT and UPDATE are revoked, only a person's own
--     DELETE of their own subscription is left (RLS).
--   * the server (service role, SUPABASE_SERVICE_ROLE_KEY): reads subscriptions, writes push_inbox, stamps last_ok_at /
--     fail_count, deletes a subscription the push service says is gone (404 / 410).
--   * anon: nothing.
-- Additive only: two new tables, five new functions, nothing existing is touched.

-- 1 · the devices -----------------------------------------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  restaurant_id uuid references public.restaurants(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  muted text[] not null default '{}',          -- the kinds this device switched off in "Alert me about"
  created_at timestamptz not null default clock_timestamp(),   -- the real moment, so "the newest ten" is never a tie
  last_ok_at timestamptz,
  fail_count integer not null default 0
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
create index if not exists push_subscriptions_rid on public.push_subscriptions (restaurant_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_subscriptions_own_read on public.push_subscriptions;
create policy push_subscriptions_own_read on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists push_subscriptions_own_delete on public.push_subscriptions;
create policy push_subscriptions_own_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
revoke all on table public.push_subscriptions from public, anon, authenticated;
-- the person may read and delete their own rows; the keys (p256dh, auth) are never handed back to the browser
grant select (id, user_id, restaurant_id, endpoint, user_agent, muted, created_at, last_ok_at, fail_count) on public.push_subscriptions to authenticated;
grant delete on public.push_subscriptions to authenticated;

-- 2 · the waiting lines -----------------------------------------------------------------------------------------------------
create table if not exists public.push_inbox (
  id bigserial primary key,
  sub_id uuid not null references public.push_subscriptions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  restaurant_id uuid references public.restaurants(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  url text not null default '/dashboard',
  tag text,
  dedupe text not null,                        -- one line per device per event: a repeated event is not pushed twice
  created_at timestamptz not null default now(),
  shown_at timestamptz
);
create unique index if not exists push_inbox_once on public.push_inbox (sub_id, dedupe);
create index if not exists push_inbox_waiting on public.push_inbox (sub_id, created_at desc) where shown_at is null;
create index if not exists push_inbox_user on public.push_inbox (user_id);
alter table public.push_inbox enable row level security;
drop policy if exists push_inbox_own_read on public.push_inbox;
create policy push_inbox_own_read on public.push_inbox for select to authenticated using (user_id = auth.uid());
revoke all on table public.push_inbox from public, anon, authenticated;
grant select on public.push_inbox to authenticated;
revoke usage, select on sequence public.push_inbox_id_seq from public, anon, authenticated;

-- 3 · save this device (an upsert on the address: a phone that signs in as someone else takes the address over) -------------------
create or replace function public.push_save(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null, p_muted text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); rid uuid; sid uuid;
begin
  if me is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if p_endpoint is null or p_endpoint !~ '^https://[^\s]+$' or length(p_endpoint) > 1000 then raise exception 'that is not a push address'; end if;
  if coalesce(length(p_p256dh), 0) < 20 or length(p_p256dh) > 200 or coalesce(length(p_auth), 0) < 8 or length(p_auth) > 100 then
    raise exception 'that device sent no usable keys';
  end if;
  rid := auth_restaurant_id();
  insert into push_subscriptions (user_id, restaurant_id, endpoint, p256dh, auth, user_agent, muted)
  values (me, rid, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300), coalesce(p_muted, '{}'))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, restaurant_id = excluded.restaurant_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, muted = excluded.muted, fail_count = 0
  returning id into sid;
  -- a person keeps at most ten devices: the newest stay
  delete from push_subscriptions
   where user_id = me and id <> sid
     and id not in (select id from push_subscriptions where user_id = me and id <> sid order by coalesce(last_ok_at, created_at) desc limit 9);
  return sid;
end $$;
revoke all on function public.push_save(text, text, text, text, text[]) from public, anon;
grant execute on function public.push_save(text, text, text, text, text[]) to authenticated;

-- 4 · which kinds this device does not want ("Alert me about" switched off) ---------------------------------------------------
create or replace function public.push_muted(p_endpoint text, p_muted text[]) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  update push_subscriptions set muted = coalesce(p_muted, '{}') where endpoint = p_endpoint and user_id = auth.uid();
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.push_muted(text, text[]) from public, anon;
grant execute on function public.push_muted(text, text[]) to authenticated;

-- 5 · switch this device off ----------------------------------------------------------------------------------------------------
create or replace function public.push_remove(p_endpoint text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.push_remove(text) from public, anon;
grant execute on function public.push_remove(text) to authenticated;

-- 6 · the service worker's question: "what is waiting for this device?" — answered once, newest five, the last half hour ---------
-- null: this address is not (or no longer) this person's — the worker shows the generic line.
create or replace function public.push_take(p_endpoint text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); sid uuid; out jsonb;
begin
  if me is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select id into sid from push_subscriptions where endpoint = p_endpoint and user_id = me;
  if sid is null then return null; end if;
  delete from push_inbox where sub_id = sid and created_at < now() - interval '2 days';
  with t as (
    update push_inbox set shown_at = now()
     where sub_id = sid and shown_at is null and created_at > now() - interval '30 minutes'
    returning id, kind, title, body, url, tag
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'title', title, 'body', body, 'url', url, 'tag', tag) order by id desc), '[]'::jsonb)
    into out from (select * from t order by id desc limit 5) x;
  return out;
end $$;
revoke all on function public.push_take(text) from public, anon;
grant execute on function public.push_take(text) to authenticated;
