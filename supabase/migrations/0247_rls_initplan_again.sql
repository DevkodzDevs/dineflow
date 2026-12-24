-- 0247 · The policies written since 0091 ask "which property?" once per query again (2026-12-23).
--
-- What was wrong: Master control → Testing → Database warned "47 policies call auth_restaurant_id() per row". 0091
-- wrapped all 70 bare calls on 2026-10; the migrations since added new policies written bare, so Postgres again called
-- the function for every row it looked at and could not use the (restaurant_id, …) indexes.
-- What it is now: the 0091 loop, run again — every policy in `public` holding a bare auth_restaurant_id(), auth_role()
-- or is_platform_admin() gets the call wrapped as (SELECT f()), evaluated once per query. The meaning of every policy is
-- unchanged; a policy already wrapped is skipped, and running this twice changes nothing. No table, function or row
-- changes. New policies should be written wrapped from the start (docs/sections/data-and-rls.md).
do $$
declare
  p record;
  q text; c text;
  wrap constant text[] := array['auth_restaurant_id()', 'auth_role()', 'is_platform_admin()'];
  f text;
  stmt text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (qual ~ '(auth_restaurant_id|auth_role|is_platform_admin)\(\)' or with_check ~ '(auth_restaurant_id|auth_role|is_platform_admin)\(\)')
  loop
    q := p.qual; c := p.with_check;
    foreach f in array wrap loop
      -- wrap every bare call; a call already inside "(SELECT f() AS …)" is left alone
      if q is not null then
        q := regexp_replace(q, '(?<!SELECT )' || replace(replace(f, '(', '\('), ')', '\)'), '(SELECT ' || f || ')', 'gi');
      end if;
      if c is not null then
        c := regexp_replace(c, '(?<!SELECT )' || replace(replace(f, '(', '\('), ')', '\)'), '(SELECT ' || f || ')', 'gi');
      end if;
    end loop;
    if q is not distinct from p.qual and c is not distinct from p.with_check then continue; end if;
    stmt := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    if q is not null then stmt := stmt || format(' using (%s)', q); end if;
    if c is not null then stmt := stmt || format(' with check (%s)', c); end if;
    execute stmt;
  end loop;
end $$;
