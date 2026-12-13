-- 0230 — Cloud Box: an InstaBox cloud machine as a fourth kind of backup server (Master control → Data → Cloud Box).
--
-- The owner, 2026-12-13: "put this server in Master control's server section under its own menu name, perfect, with how
-- to use it". A Cloud Box is a cloud Linux VM (instabox.sh) running the same DineFlow data node as a laptop or a NAS. It
-- keeps backups only; it never runs DineFlow. It pauses by itself after 30 idle minutes (free plan) and DineFlow wakes it
-- only when there is work: the Wake button, Back up now, the nightly. No keep-awake of any kind.
--
-- What changes:
--   * data_servers.kind may be 'instabox'; three columns hold the machine's InstaBox id and the last state DineFlow read
--     (box_report — what the page and the Advisor show, so neither calls InstaBox on every render).
--   * data_settings.instabox_api_key — one InstaBox account for DineFlow. Like the off-site secret: written by
--     data_settings_set, shown as "set" + last four by data_settings_get, read only by data_secrets on the server, and
--     never to a node (data_secrets hides it when the caller is one).
--   * data_cloudbox_note() — the server records what InstaBox said (master in a session, or the service role in the cron).
--
-- Every re-created function is its live body (pg_get_functiondef, 2026-12-13) plus the marked 0230 lines.

-- 1. The kind, and the columns --------------------------------------------------------------------------------------------
alter table public.data_servers drop constraint if exists data_servers_kind_check;
alter table public.data_servers add constraint data_servers_kind_check check (kind in ('cloud', 'own', 'laptop', 'nas', 'instabox'));

alter table public.data_servers add column if not exists box_machine_id text;
alter table public.data_servers add column if not exists box_report jsonb;
alter table public.data_servers add column if not exists box_at timestamptz;
alter table public.data_servers drop constraint if exists data_servers_box_machine_id_check;
alter table public.data_servers add constraint data_servers_box_machine_id_check
  check (box_machine_id is null or (kind = 'instabox' and box_machine_id ~ '^[A-Za-z0-9_.-]{1,80}$'));

alter table public.data_settings add column if not exists instabox_api_key text;
-- data_settings and data_servers keep RLS on with nothing granted (0172, 0173): only the functions below reach them.

-- 2. data_server_add — accepts 'instabox' -----------------------------------------------------------------------------------
create or replace function public.data_server_add(p_kind text, p_name text, p_brand text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_token text; v_id uuid;
begin
  if not is_platform_admin() then raise exception 'master only' using errcode = '42501'; end if;
  -- 0230: a Cloud Box (InstaBox) is the fourth kind
  if p_kind not in ('own', 'laptop', 'nas', 'instabox') then raise exception 'a server is your own server, a laptop, a NAS or a Cloud Box'; end if;
  if p_kind = 'nas' and (p_brand is null or p_brand not in ('synology', 'qnap', 'docker', 'linux', 'windows')) then raise exception 'Which NAS is it?'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Give the server a name'; end if;
  if (select count(*) from data_servers) >= 12 then raise exception 'That is enough servers — remove one first'; end if;
  v_token := 'dfn_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into data_servers (kind, name, brand, token_hash, token_hint, created_by)
  values (p_kind, left(trim(p_name), 60), case when p_kind = 'nas' then p_brand end, encode(extensions.digest(v_token, 'sha256'), 'hex'), right(v_token, 4), auth.uid())
  returning id into v_id;
  insert into admin_log (actor, action, target, meta) values (auth.uid(), 'data_server_add', v_id, jsonb_build_object('kind', p_kind, 'name', left(trim(p_name), 60), 'brand', p_brand));
  return jsonb_build_object('id', v_id, 'token', v_token);
end $$;
revoke all on function public.data_server_add(text, text, text) from public, anon;
grant execute on function public.data_server_add(text, text, text) to authenticated;

-- 3. data_servers_get — the box fields --------------------------------------------------------------------------------------
create or replace function public.data_servers_get() returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if not _data_caller() then raise exception 'master only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'kind', s.kind, 'name', s.name, 'token_hint', s.token_hint, 'keep_count', s.keep_count, 'nightly', s.nightly, 'paused', s.paused,
      'note', s.note, 'version', s.version, 'created_at', s.created_at, 'last_seen_at', s.last_seen_at, 'last_report', s.last_report,
      'online', s.kind = 'cloud' or (s.last_seen_at is not null and s.last_seen_at > now() - interval '3 minutes'),
      'files', (select count(*) from data_node_files f where f.server_id = s.id),
      'files_bytes', (select coalesce(sum(f.size_bytes), 0) from data_node_files f where f.server_id = s.id),
      'queued', (select count(*) from data_node_commands c where c.server_id = s.id and c.status in ('queued', 'taken')),
      'failed_24h', (select count(*) from data_node_commands c where c.server_id = s.id and c.status = 'failed' and c.created_at > now() - interval '24 hours'),
      'backups', (select count(*) from data_backups b where b.server_id = s.id and b.status = 'done' and b.kind <> 'property'),
      'last_backup', (select jsonb_build_object('id', b.id, 'at', coalesce(b.finished_at, b.started_at), 'size_bytes', b.size_bytes, 'rows_total', b.rows_total, 'verify_ok', b.verify_ok, 'kind', b.kind)
                        from data_backups b where b.server_id = s.id and b.status = 'done' and b.kind <> 'property' order by b.started_at desc limit 1),
      'active', coalesce((select active_server from data_settings where id), '00000000-0000-4000-8000-000000000001') = s.id,
      'brand', s.brand, 'mirror_files', s.mirror_files, 'mirror_buckets', to_jsonb(s.mirror_buckets), 'mirror_at', s.mirror_at, 'mirror_report', s.mirror_report,
      -- 0230: the Cloud Box's InstaBox machine and the last state read from InstaBox
      'box_machine_id', s.box_machine_id, 'box_report', s.box_report, 'box_at', s.box_at
    ) order by case s.kind when 'cloud' then 0 when 'own' then 1 when 'nas' then 2 when 'instabox' then 3 else 4 end, s.created_at), '[]'::jsonb) from data_servers s);
end $$;
revoke all on function public.data_servers_get() from public, anon;
grant execute on function public.data_servers_get() to authenticated, service_role;

-- 4. data_server_set — the machine id, a Cloud Box only ----------------------------------------------------------------------
create or replace function public.data_server_set(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_buckets text[];
begin
  if not is_platform_admin() then raise exception 'master only' using errcode = '42501'; end if;
  p := coalesce(p, '{}'::jsonb);
  if jsonb_typeof(p->'mirror_buckets') = 'array' then
    select coalesce(array_agg(x), '{}') into v_buckets from jsonb_array_elements_text(p->'mirror_buckets') x where x = any (_mirror_buckets());
  end if;
  -- 0230: an InstaBox machine id or name — letters, digits, _ . - only
  if p ? 'box_machine_id' and nullif(trim(p->>'box_machine_id'), '') is not null and trim(p->>'box_machine_id') !~ '^[A-Za-z0-9_.-]{1,80}$' then
    raise exception 'That does not look like an InstaBox machine id';
  end if;
  update data_servers set
    name = case when nullif(trim(p->>'name'), '') is not null then left(trim(p->>'name'), 60) else name end,
    keep_count = coalesce((p->>'keep_count')::int, keep_count),
    nightly = coalesce((p->>'nightly')::boolean, nightly),
    paused = case when kind = 'cloud' then false else coalesce((p->>'paused')::boolean, paused) end,
    note = case when p ? 'note' then nullif(left(trim(p->>'note'), 300), '') else note end,
    brand = case when kind = 'nas' and p->>'brand' in ('synology', 'qnap', 'docker', 'linux', 'windows') then p->>'brand' else brand end,
    mirror_files = case when kind = 'cloud' then false else coalesce((p->>'mirror_files')::boolean, mirror_files) end,
    mirror_buckets = coalesce(v_buckets, mirror_buckets),
    -- 0230: a new machine id forgets the state read for the old one
    box_machine_id = case when kind = 'instabox' and p ? 'box_machine_id' then nullif(trim(p->>'box_machine_id'), '') else box_machine_id end,
    box_report = case when kind = 'instabox' and p ? 'box_machine_id' and nullif(trim(p->>'box_machine_id'), '') is distinct from box_machine_id then null else box_report end,
    box_at = case when kind = 'instabox' and p ? 'box_machine_id' and nullif(trim(p->>'box_machine_id'), '') is distinct from box_machine_id then null else box_at end
  where id = p_id;
  if not found then raise exception 'no such server'; end if;
  insert into admin_log (actor, action, target, meta) values (auth.uid(), 'data_server_set', p_id, p);
  return data_servers_get();
end $$;
revoke all on function public.data_server_set(uuid, jsonb) from public, anon;
grant execute on function public.data_server_set(uuid, jsonb) to authenticated;

-- 5. data_settings_get — the key as "set" + last four --------------------------------------------------------------------------
create or replace function public.data_settings_get() returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
declare s data_settings;
begin
  if not _data_caller() then raise exception 'master only' using errcode = '42501'; end if;
  select * into s from data_settings where id;
  return jsonb_build_object(
    'keep_count', s.keep_count, 'nightly', s.nightly, 'include_files', s.include_files, 'files_cap_mb', s.files_cap_mb,
    'offsite_on', s.offsite_on, 'offsite_kind', s.offsite_kind, 'offsite_endpoint', s.offsite_endpoint, 'offsite_region', s.offsite_region,
    'offsite_bucket', s.offsite_bucket, 'offsite_prefix', s.offsite_prefix, 'offsite_key_id', s.offsite_key_id,
    'offsite_secret_set', s.offsite_secret is not null, 'offsite_secret_hint', case when s.offsite_secret is null then null else '••••' || right(s.offsite_secret, 4) end,
    'supabase_token_set', s.supabase_token is not null, 'supabase_token_hint', case when s.supabase_token is null then null else '••••' || right(s.supabase_token, 4) end,
    'cleanup', s.cleanup, 'last_download_at', s.last_download_at, 'updated_at', s.updated_at,
    'active_server', coalesce(s.active_server, '00000000-0000-4000-8000-000000000001'),
    -- 0230
    'instabox_api_key_set', s.instabox_api_key is not null,
    'instabox_api_key_hint', case when s.instabox_api_key is null then null else '••••' || right(s.instabox_api_key, 4) end);
end $$;
revoke all on function public.data_settings_get() from public, anon;
grant execute on function public.data_settings_get() to authenticated, service_role;

-- 6. data_settings_set — the key (blank keeps it, clear removes it, never logged) -------------------------------------------------
create or replace function public.data_settings_set(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if not is_platform_admin() then raise exception 'master only' using errcode = '42501'; end if;
  p := coalesce(p, '{}'::jsonb);
  if p ? 'offsite_endpoint' and nullif(trim(p->>'offsite_endpoint'), '') is not null and p->>'offsite_endpoint' !~* '^https://[a-z0-9.-]+(:[0-9]+)?/?$' then
    raise exception 'The off-site address must be https://host — nothing after it';
  end if;
  -- 0230: an InstaBox key is one word of 16–200 characters
  if nullif(trim(p->>'instabox_api_key'), '') is not null and trim(p->>'instabox_api_key') !~ '^[A-Za-z0-9_.-]{16,200}$' then
    raise exception 'That does not look like an InstaBox API key';
  end if;
  update data_settings set
    keep_count = coalesce((p->>'keep_count')::int, keep_count),
    nightly = coalesce((p->>'nightly')::boolean, nightly),
    include_files = coalesce((p->>'include_files')::boolean, include_files),
    files_cap_mb = coalesce((p->>'files_cap_mb')::int, files_cap_mb),
    offsite_on = coalesce((p->>'offsite_on')::boolean, offsite_on),
    offsite_kind = coalesce(nullif(p->>'offsite_kind', ''), offsite_kind),
    offsite_endpoint = case when p ? 'offsite_endpoint' then nullif(rtrim(trim(p->>'offsite_endpoint'), '/'), '') else offsite_endpoint end,
    offsite_region = case when p ? 'offsite_region' then nullif(trim(p->>'offsite_region'), '') else offsite_region end,
    offsite_bucket = case when p ? 'offsite_bucket' then nullif(trim(p->>'offsite_bucket'), '') else offsite_bucket end,
    offsite_prefix = case when p ? 'offsite_prefix' then nullif(trim(both '/' from trim(p->>'offsite_prefix')), '') else offsite_prefix end,
    offsite_key_id = case when p ? 'offsite_key_id' then nullif(trim(p->>'offsite_key_id'), '') else offsite_key_id end,
    -- a secret is replaced only by a new one, and cleared only when asked; a blank box leaves it as it was
    offsite_secret = case when coalesce((p->>'clear_offsite_secret')::boolean, false) then null
                          when nullif(trim(p->>'offsite_secret'), '') is not null then trim(p->>'offsite_secret') else offsite_secret end,
    supabase_token = case when coalesce((p->>'clear_supabase_token')::boolean, false) then null
                          when nullif(trim(p->>'supabase_token'), '') is not null then trim(p->>'supabase_token') else supabase_token end,
    -- 0230
    instabox_api_key = case when coalesce((p->>'clear_instabox_api_key')::boolean, false) then null
                            when nullif(trim(p->>'instabox_api_key'), '') is not null then trim(p->>'instabox_api_key') else instabox_api_key end,
    cleanup = case when jsonb_typeof(p->'cleanup') = 'object' then cleanup || (p->'cleanup') else cleanup end,
    updated_at = now(), updated_by = auth.uid()
  where id;
  insert into admin_log (actor, action, target, meta)
  values (auth.uid(), 'data_settings', null, (p - 'offsite_secret' - 'supabase_token' - 'instabox_api_key') || jsonb_build_object(
    'offsite_secret', case when nullif(trim(p->>'offsite_secret'), '') is not null then 'replaced' end,
    'supabase_token', case when nullif(trim(p->>'supabase_token'), '') is not null then 'replaced' end,
    'instabox_api_key', case when nullif(trim(p->>'instabox_api_key'), '') is not null then 'replaced' end));
  return data_settings_get();
end $$;
revoke all on function public.data_settings_set(jsonb) from public, anon;
grant execute on function public.data_settings_set(jsonb) to authenticated;

-- 7. data_secrets — the key, for the app's server only (never to a node) ----------------------------------------------------------
create or replace function public.data_secrets() returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
declare s data_settings;
begin
  if not _data_caller() then raise exception 'master only' using errcode = '42501'; end if;
  select * into s from data_settings where id;
  return jsonb_build_object('offsite_on', s.offsite_on, 'kind', s.offsite_kind, 'endpoint', s.offsite_endpoint, 'region', s.offsite_region,
    'bucket', s.offsite_bucket, 'prefix', s.offsite_prefix, 'key_id', s.offsite_key_id, 'secret', s.offsite_secret, 'supabase_token', s.supabase_token,
    -- 0230: a node never gets the InstaBox key
    'instabox_api_key', case when _data_node_id() is null then s.instabox_api_key end);
end $$;
revoke all on function public.data_secrets() from public, anon;
grant execute on function public.data_secrets() to authenticated, service_role;

-- 8. data_cloudbox_note — the app's server records what InstaBox answered ----------------------------------------------------------
create or replace function public.data_cloudbox_note(p_id uuid, p_report jsonb, p_log boolean default false) returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  -- the master in a session, or the service role in the nightly; never a node
  if _data_node_id() is not null or not (coalesce(is_platform_admin(), false) or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'master only' using errcode = '42501';
  end if;
  if jsonb_typeof(p_report) is distinct from 'object' or length(p_report::text) > 8000 then raise exception 'a report is one small object'; end if;
  update data_servers set box_report = p_report, box_at = now() where id = p_id and kind = 'instabox';
  if not found then raise exception 'no such Cloud Box'; end if;
  if coalesce(p_log, false) then
    insert into admin_log (actor, action, target, meta) values (auth.uid(), 'data_cloudbox_wake', p_id,
      jsonb_build_object('state', p_report->>'state', 'wake', p_report->>'wake', 'by', case when auth.uid() is null then 'nightly' else 'master' end));
  end if;
end $$;
revoke all on function public.data_cloudbox_note(uuid, jsonb, boolean) from public, anon;
grant execute on function public.data_cloudbox_note(uuid, jsonb, boolean) to authenticated, service_role;
