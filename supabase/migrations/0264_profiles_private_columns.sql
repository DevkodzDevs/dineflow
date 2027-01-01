-- 0264 · a colleague's phone, emails and emergency contact are no longer readable from the table (2 of 2)
-- AFTER the code that reads them through staff_contacts() (0263) is live: older code asks the table for these columns and
-- would be refused. Everything else on profiles reads as before. A column added to profiles later is closed until it is
-- granted here-style: grant select (new_column) on public.profiles to authenticated, anon;
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'profiles'
     and column_name not in ('email', 'phone', 'contact_email', 'contact_verified_at', 'emergency_name', 'emergency_phone');
  revoke select on public.profiles from authenticated, anon;
  execute format('grant select (%s) on public.profiles to authenticated, anon', cols);
end $$;
