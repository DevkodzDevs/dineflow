-- 0213 · Chat — the people of one property talk to each other (2026-12-02)
--
-- The owner: "a chat option — only the people inside one property chat; each person a separate chat history; when the
-- top three levels make an announcement, highlight it; chat notifications with vibration."
--
--  1. chat_messages — one-to-one, between two people of the same property. A row is read by its two people only (RLS:
--     from_id or to_id is the caller, inside the caller's property). read_at is set by the one it was sent to, so the
--     sender sees "Seen". client_id is the sender's own id for the message: a resend after a dropped line returns the
--     first row instead of a second one.
--  2. chat_announcements — from the top three levels (role_rank ≥ 60: owner, manager, supervisor) to the whole
--     property. Read only — nobody answers on it (a private message answers). Everyone of the property reads them.
--  3. chat_announcement_reads — who has seen which announcement. A person reads their own row; the top three read all
--     of the property's (the "Seen by" list).
--  4. "The people of the property" (_chat_member): an active profile whose property it is, or who works there through
--     outlet access (a chain's owner or manager standing in this outlet). The master standing in a property is not one
--     of its people and has no chat there.
--  5. Writes only through definer RPCs that check the caller (search_path pinned): chat_send, chat_read, chat_announce,
--     chat_announce_remove, chat_announce_seen. Reads that answer a whole screen: chat_board, chat_unread,
--     chat_announce_readers. The tables have no write grant for the API roles.
--  6. An add-on, 'chat' (on by default — default_features() re-made with it; a property or plan that saved its own list
--     gets it when the master ticks it). Off, every RPC refuses and the layout hides the screen.
--  7. Realtime: chat_messages and chat_announcements join supabase_realtime; the screen and the bell listen with filters
--     (to_id / from_id = me, restaurant_id = this property) and RLS still decides what arrives.

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  from_id uuid not null references public.profiles(id) on delete cascade,
  to_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 2000),
  client_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  constraint chat_messages_not_self check (from_id <> to_id)
);
create index if not exists chat_messages_pair on public.chat_messages (restaurant_id, from_id, to_id, created_at desc);
create index if not exists chat_messages_unread on public.chat_messages (to_id, from_id) where read_at is null;
create index if not exists chat_messages_to on public.chat_messages (to_id);
create unique index if not exists chat_messages_client on public.chat_messages (from_id, client_id) where client_id is not null;

create table if not exists public.chat_announcements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null,
  author_role text not null,
  body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists chat_announcements_restaurant on public.chat_announcements (restaurant_id, created_at desc);
create index if not exists chat_announcements_author on public.chat_announcements (author_id);

create table if not exists public.chat_announcement_reads (
  announcement_id uuid not null references public.chat_announcements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  read_at timestamptz not null default clock_timestamp(),
  primary key (announcement_id, user_id)
);
create index if not exists chat_announcement_reads_user on public.chat_announcement_reads (user_id);
create index if not exists chat_announcement_reads_restaurant on public.chat_announcement_reads (restaurant_id);

alter table public.chat_messages enable row level security;
alter table public.chat_announcements enable row level security;
alter table public.chat_announcement_reads enable row level security;
revoke all on public.chat_messages, public.chat_announcements, public.chat_announcement_reads from anon, authenticated;
grant select on public.chat_messages, public.chat_announcements, public.chat_announcement_reads to authenticated;

drop policy if exists chat_messages_read on public.chat_messages;
create policy chat_messages_read on public.chat_messages for select to authenticated
  using (restaurant_id = auth_restaurant_id() and (from_id = auth.uid() or to_id = auth.uid()));

drop policy if exists chat_announcements_read on public.chat_announcements;
create policy chat_announcements_read on public.chat_announcements for select to authenticated
  using (restaurant_id = auth_restaurant_id());

drop policy if exists chat_announcement_reads_read on public.chat_announcement_reads;
create policy chat_announcement_reads_read on public.chat_announcement_reads for select to authenticated
  using (restaurant_id = auth_restaurant_id() and (user_id = auth.uid() or role_rank(auth_role()) >= 60));

/** Is this person one of the property's people: active, and theirs — by profile or by outlet access? */
create or replace function public._chat_member(p_user uuid, p_rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = p_user and p.is_active
                   and (p.restaurant_id = p_rid or exists (select 1 from outlet_access oa where oa.user_id = p.id and oa.restaurant_id = p_rid)))
$$;
revoke all on function public._chat_member(uuid, uuid) from public, anon, authenticated;

/** The caller's property, once they are one of its people and the property has Chat on — else a plain refusal. */
create or replace function public._chat_rid() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id();
begin
  if rid is null or auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if not _chat_member(auth.uid(), rid) then raise exception 'only the people of this property can chat here' using errcode = '42501'; end if;
  if not has_feature('chat') then raise exception 'Chat is switched off for this property' using errcode = '42501'; end if;
  return rid;
end $$;
revoke all on function public._chat_rid() from public, anon, authenticated;

/** The whole screen in one call: me, everyone I can talk to with our last message and my unread count, and the
 *  property's announcements (the last 50) with whether I have seen each and how many have. */
create or replace function public.chat_board() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := _chat_rid(); me uuid := auth.uid(); res jsonb;
begin
  with people as (
    select p.id, coalesce(nullif(trim(p.display_name), ''), nullif(trim(p.full_name), ''), 'Staff') as name, p.role::text as role,
           p.position_title, p.avatar_tone, role_rank(p.role) as rank
      from profiles p
     where p.is_active and p.id <> me
       and (p.restaurant_id = rid or exists (select 1 from outlet_access oa where oa.user_id = p.id and oa.restaurant_id = rid))
  ), lst as (
    select pe.*, l.body as last_body, l.created_at as last_at, (l.from_id = me) as last_mine, l.read_at as last_read,
           (select count(*) from chat_messages u where u.to_id = me and u.from_id = pe.id and u.restaurant_id = rid and u.read_at is null)::int as unread
      from people pe
      left join lateral (
        select m.body, m.created_at, m.from_id, m.read_at from chat_messages m
         where m.restaurant_id = rid and ((m.from_id = me and m.to_id = pe.id) or (m.from_id = pe.id and m.to_id = me))
         order by m.created_at desc limit 1) l on true
  )
  select jsonb_build_object(
    'me', jsonb_build_object('id', me, 'rank', (select role_rank(role) from profiles where id = me)),
    'people', coalesce((select jsonb_agg(to_jsonb(r) order by r.last_at desc nulls last, r.rank desc, r.name) from lst r), '[]'::jsonb),
    'audience', (select count(*) from people)::int,
    'announcements', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'author_id', a.author_id, 'author_name', a.author_name, 'author_role', a.author_role, 'body', a.body,
        'created_at', a.created_at,
        'seen', a.author_id = me or exists (select 1 from chat_announcement_reads s where s.announcement_id = a.id and s.user_id = me),
        'seen_n', (select count(*) from chat_announcement_reads s where s.announcement_id = a.id and s.user_id is distinct from a.author_id)
      ) order by a.created_at desc)
      from (select * from chat_announcements where restaurant_id = rid order by created_at desc limit 50) a), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke all on function public.chat_board() from public, anon;
grant execute on function public.chat_board() to authenticated;

/** Send one message to one person of my property. A resend with the same client id answers the first row. */
create or replace function public.chat_send(p_to uuid, p_body text, p_client_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid := _chat_rid(); me uuid := auth.uid(); msg text := btrim(coalesce(p_body, ''), E' \t\r\n'); m chat_messages; n int;
begin
  if p_client_id is not null then
    select * into m from chat_messages where from_id = me and client_id = p_client_id;
    if m.id is not null then return jsonb_build_object('id', m.id, 'created_at', m.created_at, 'replay', true); end if;
  end if;
  if p_to is null or p_to = me then raise exception 'choose who to send it to'; end if;
  if not _chat_member(p_to, rid) then raise exception 'that person is not at this property any more' using errcode = '42501'; end if;
  if length(msg) < 1 then raise exception 'write a message first'; end if;
  if length(msg) > 2000 then raise exception 'that is too long — 2000 letters at most'; end if;
  select count(*) into n from chat_messages where from_id = me and created_at > clock_timestamp() - interval '1 minute';
  if n >= 40 then raise exception 'slow down a little — too many messages in one minute'; end if;
  insert into chat_messages (restaurant_id, from_id, to_id, body, client_id) values (rid, me, p_to, msg, p_client_id) returning * into m;
  return jsonb_build_object('id', m.id, 'created_at', m.created_at, 'replay', false);
end $$;
revoke all on function public.chat_send(uuid, text, uuid) from public, anon;
grant execute on function public.chat_send(uuid, text, uuid) to authenticated;

/** I have read what this person sent me: their messages to me are marked read (they see "Seen"). Answers how many. */
create or replace function public.chat_read(p_peer uuid) returns int
language plpgsql security definer set search_path = public as $$
declare rid uuid := _chat_rid(); n int;
begin
  update chat_messages set read_at = clock_timestamp()
   where to_id = auth.uid() and from_id = p_peer and restaurant_id = rid and read_at is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.chat_read(uuid) from public, anon;
grant execute on function public.chat_read(uuid) to authenticated;

/** An announcement to the whole property — the top three levels only (owner, manager, supervisor); 30 a day. */
create or replace function public.chat_announce(p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid := _chat_rid(); me profiles; msg text := btrim(coalesce(p_body, ''), E' \t\r\n'); aid uuid; n int;
begin
  select * into me from profiles where id = auth.uid();
  if role_rank(me.role) < 60 then raise exception 'only the owner, a manager or a supervisor can make an announcement' using errcode = '42501'; end if;
  if length(msg) < 1 then raise exception 'write the announcement first'; end if;
  if length(msg) > 1000 then raise exception 'that is too long — 1000 letters at most'; end if;
  select count(*) into n from chat_announcements
   where author_id = me.id and created_at >= ((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata';
  if n >= 30 then raise exception 'thirty announcements a day is the most'; end if;
  insert into chat_announcements (restaurant_id, author_id, author_name, author_role, body)
  values (rid, me.id, coalesce(nullif(trim(me.display_name), ''), nullif(trim(me.full_name), ''), 'Staff'), me.role::text, msg)
  returning id into aid;
  insert into chat_announcement_reads (announcement_id, user_id, restaurant_id) values (aid, me.id, rid);
  return aid;
end $$;
revoke all on function public.chat_announce(text) from public, anon;
grant execute on function public.chat_announce(text) to authenticated;

/** Take an announcement down — the one who made it, or the owner. */
create or replace function public.chat_announce_remove(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare rid uuid := _chat_rid(); a chat_announcements;
begin
  select * into a from chat_announcements where id = p_id and restaurant_id = rid;
  if a.id is null then raise exception 'that announcement is not here'; end if;
  if a.author_id is distinct from auth.uid() and auth_role()::text <> 'owner' then
    raise exception 'only the one who made it, or the owner, can take it down' using errcode = '42501';
  end if;
  delete from chat_announcements where id = a.id;
end $$;
revoke all on function public.chat_announce_remove(uuid) from public, anon;
grant execute on function public.chat_announce_remove(uuid) to authenticated;

/** I have seen these announcements (only the property's own are marked). Answers how many were new. */
create or replace function public.chat_announce_seen(p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare rid uuid := _chat_rid(); n int;
begin
  insert into chat_announcement_reads (announcement_id, user_id, restaurant_id)
  select a.id, auth.uid(), rid from chat_announcements a where a.restaurant_id = rid and a.id = any(coalesce(p_ids, '{}'))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.chat_announce_seen(uuid[]) from public, anon;
grant execute on function public.chat_announce_seen(uuid[]) to authenticated;

/** Who has seen an announcement and who has not — for the top three. */
create or replace function public.chat_announce_readers(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := _chat_rid(); a chat_announcements;
begin
  if role_rank(auth_role()) < 60 then raise exception 'only the owner, a manager or a supervisor sees who read it' using errcode = '42501'; end if;
  select * into a from chat_announcements where id = p_id and restaurant_id = rid;
  if a.id is null then raise exception 'that announcement is not here'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(nullif(trim(p.display_name), ''), nullif(trim(p.full_name), ''), 'Staff'),
                                                     'role', p.role::text, 'read_at', s.read_at) order by s.read_at nulls last, p.full_name)
      from profiles p
      left join chat_announcement_reads s on s.announcement_id = a.id and s.user_id = p.id
     where p.is_active and p.id is distinct from a.author_id
       and (p.restaurant_id = rid or exists (select 1 from outlet_access oa where oa.user_id = p.id and oa.restaurant_id = rid))), '[]'::jsonb);
end $$;
revoke all on function public.chat_announce_readers(uuid) from public, anon;
grant execute on function public.chat_announce_readers(uuid) to authenticated;

/** What is waiting for me: unread messages and unseen announcements (the menu's and the top bar's count). Quiet — never
 *  raises: someone who cannot chat simply has nothing waiting. */
create or replace function public.chat_unread() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := auth_restaurant_id(); me uuid := auth.uid();
begin
  if rid is null or me is null or not _chat_member(me, rid) or not has_feature('chat') then return jsonb_build_object('dm', 0, 'announce', 0); end if;
  return jsonb_build_object(
    'dm', (select count(*) from chat_messages where to_id = me and restaurant_id = rid and read_at is null)::int,
    'announce', (select count(*) from chat_announcements a where a.restaurant_id = rid and a.author_id is distinct from me
                   and a.created_at > clock_timestamp() - interval '30 days'
                   and not exists (select 1 from chat_announcement_reads s where s.announcement_id = a.id and s.user_id = me))::int);
end $$;
revoke all on function public.chat_unread() from public, anon;
grant execute on function public.chat_unread() to authenticated;

-- 6. the add-on: on by default (features.ts marks it on; features.test.ts reads this list)
create or replace function public.default_features() returns text[]
language sql immutable set search_path = public as $$
  select array['intelligence','controls','audit','chain','payroll','expenses','tasks','work-records','voice','cleaning','tables',
               'lock','connections','night-audit','promise','till-pairings','receipt-extras','ai','till-voice','scan-vision','whatsapp',
               'website','files','chat']::text[];
$$;

-- 7. realtime
do $$ begin alter publication supabase_realtime add table public.chat_messages; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.chat_announcements; exception when others then null; end $$;

notify pgrst, 'reload schema';
