-- 0232 — Try Demo was broken for everyone (found 2026-12-17 on the live site).
--
-- What was wrong: create_demo_sandbox() first runs _sweep_expired_demos(), which deletes each expired demo with
-- `delete from restaurants`. Two expired demos (the demo-video sandboxes, expired 13 Dec 23:59 IST) have stock
-- purchases; purchase_items.ingredient_id → ingredients is NO ACTION, so the cascade could delete an ingredient
-- before its purchase lines and the statement failed with "violates foreign key constraint
-- purchase_items_ingredient_id_fkey". The error rolled back the whole call, so every Try Demo since then answered
-- with that error instead of a demo.
--
-- What it is now:
--   1. create_demo_sandbox() runs the sweep in its own block: a sweep that fails never stops a visitor's demo.
--   2. _sweep_expired_demos() deletes the rows behind the NO ACTION keys first (purchase lines, bills, bookings), and
--      each demo in its own block, so one demo that cannot go never keeps the others (or the visitor) waiting.
-- Body of create_demo_sandbox is otherwise the live one, unchanged. create or replace keeps the grants (0231 edits them).

create or replace function public._sweep_expired_demos()
returns integer
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare r record; n int := 0;
begin
  for r in select id from restaurants where demo_expires_at is not null and demo_expires_at < now() loop
    begin
      -- rows held by NO ACTION keys go first, so the restaurant's cascade order no longer matters
      delete from purchase_items where restaurant_id = r.id;
      delete from bills where restaurant_id = r.id;
      delete from bookings where restaurant_id = r.id;
      -- collect user ids before cascade deletes profiles
      delete from auth.users where id in (select p.id from profiles p where p.restaurant_id = r.id);
      delete from restaurants where id = r.id;
      n := n + 1;
    exception when others then
      raise warning '_sweep_expired_demos: demo % kept: %', r.id, sqlerrm;
    end;
  end loop;
  return n;
end $function$;

create or replace function public.create_demo_sandbox(p_type property_type default 'restaurant'::property_type)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth', 'extensions'
as $function$
declare
  rid uuid; v_slug text; v_code text; uid uuid; temp_pw text; login_email text;
  demo_modules text[];
begin
  -- 0098: the sweep was the caller's job. 0232: in its own block, so a sweep that fails never stops this demo.
  begin
    perform _sweep_expired_demos();
  exception when others then
    raise warning 'create_demo_sandbox: sweep skipped: %', sqlerrm;
  end;
  -- rate limit: no more than 10 demo properties per hour globally
  if (select count(*) from restaurants where demo_expires_at is not null
        and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many demo requests. Try again in a few minutes.';
  end if;

  v_slug := 'demo-' || substr(encode(gen_random_bytes(4), 'hex'), 1, 8);
  v_code := 'demo-' || substr(encode(gen_random_bytes(4), 'hex'), 1, 8);
  login_email := v_code || '@demo.dineflow.cloud';
  temp_pw := gen_temp_password();

  insert into restaurants(name, slug, code, property_type, booking_slug, demo_expires_at,
                          membership, membership_plan, membership_ends_at,
                          enabled_modules)
    values ('Demo ' || initcap(p_type::text), v_slug, v_code, p_type, v_slug,
            now() + interval '8 hours', 'active', 'demo', now() + interval '8 hours',
            array['dashboard','orders','menu','billing','kitchen','reports','inventory',
                  case when p_type in ('hotel','resort') then 'rooms' else 'reservations' end,
                  case when p_type in ('hotel','resort') then 'frontdesk' else 'pulse' end])
    returning id into rid;

  -- create a throwaway auth user
  uid := gen_random_uuid();
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values (uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', login_email,
          crypt(temp_pw, gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}',
          jsonb_build_object('full_name', 'Demo ' || initcap(p_type::text)),
          now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text,
          jsonb_build_object('sub', uid::text, 'email', login_email, 'email_verified', true),
          'email', now(), now(), now());

  insert into profiles(id, restaurant_id, full_name, email, role, must_change_password, is_active)
    values (uid, rid, 'Demo User', login_email, 'owner', false, true);

  -- seed sample data using the demo user's context
  begin
    perform set_config('request.jwt.claim.sub', uid::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', uid::text)::text, true);
    perform seed_demo_data();
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
  exception when others then
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    -- sample data failure is not fatal for the demo
  end;

  return jsonb_build_object('ok', true, 'login_email', login_email, 'password', temp_pw,
    'type', p_type, 'expires_in_hours', 8, 'id', rid);
end $function$;

-- 3. Master control's Delete property had the same hole: any property that ever received stock (purchase lines), or with
--    bills on orders or bookings on rooms/guests, could fail with the same foreign-key error. The rows behind the NO ACTION
--    keys go first; the rest of the body is the live one, unchanged.
create or replace function public.admin_delete_property(p_restaurant_id uuid, p_confirm_name text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare r restaurants%rowtype; uids uuid[]; summary jsonb;
begin
  if not is_platform_admin() then raise exception 'only master control can do this'; end if;
  select * into r from restaurants where id = p_restaurant_id;
  if not found then raise exception 'that property no longer exists'; end if;
  if lower(trim(coalesce(p_confirm_name, ''))) <> lower(trim(r.name)) then
    raise exception 'Type the property name exactly to confirm. Expected "%".', r.name;
  end if;

  summary := admin_delete_preview(p_restaurant_id);

  -- the people who belong to this property, minus anyone who is also a platform admin: deleting a
  -- master's own account because they happened to hold a profile here would lock them out entirely
  select coalesce(array_agg(p.id), '{}') into uids
    from profiles p
   where p.restaurant_id = r.id
     and not exists (select 1 from platform_admins a where a.user_id = p.id);

  -- membership_keys.redeemed_by is NO ACTION and would refuse the delete
  update membership_keys set redeemed_by = null where redeemed_by = r.id;
  update membership_keys set restaurant_id = null where restaurant_id = r.id;

  -- written before the row disappears, and it names the property because the id is about to be dead
  insert into admin_log(actor, action, target, meta)
    values (auth.uid(), 'delete_property', r.id, summary || jsonb_build_object('deleted_logins', array_length(uids, 1)));

  -- 0232: the rows behind the other NO ACTION keys, so the cascade's order cannot refuse the delete
  delete from purchase_items where restaurant_id = r.id;
  delete from bills where restaurant_id = r.id;
  delete from bookings where restaurant_id = r.id;

  delete from restaurants where id = r.id;    -- everything else cascades from here
  if array_length(uids, 1) > 0 then
    delete from auth.users where id = any(uids);
  end if;

  -- if Master control was standing inside it, step back out to the estate list
  delete from admin_context where user_id = auth.uid() and restaurant_id is null;
  delete from admin_session_context where user_id = auth.uid() and restaurant_id is null;

  return jsonb_build_object('ok', true, 'name', r.name, 'deleted', summary);
end $function$;
