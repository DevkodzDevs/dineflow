-- 0262 · bills, payments and guests are read only by the people whose screens show them (F2, full test 2026-12-19)
-- Every table had one rule: "it is your property". So a cleaner's or a gardener's own login could read every bill, payment,
-- invoice, booking and guest (phone numbers) straight from the API, though no screen showed them. A second, narrowing rule per
-- table now asks for the section that shows it — the same sections the screens ask for (effective_modules), so a section
-- switched on for one person opens the data with it. Two levels:
--   · all of it:   the sections that work with the records (billing, invoices, front desk, reports …)
--   · what is on:  the sections that only need today's state — an order taker sees recent and unpaid bills, room care and order
--                  taking see the stays of now and their guests. Old bills and old guests stay closed.
-- Functions that run as the owner (security definer: paying, the shift close, reports) are not touched. The service role
-- and the control room's own reads go on as before. Reads only; nothing about writing changes.

-- The two questions under every rule keep their plan (plpgsql) instead of being planned again on every call (sql). The queries
-- are word for word the ones that were there: the property lookup 520 -> 206 us, asked by every table read and every live
-- update, which pays for the new rule and more.
create or replace function public.auth_restaurant_id() returns uuid
language plpgsql stable security definer set search_path to 'public' as $function$
begin
  return coalesce(
    (select coalesce(_outlet_current(), p.restaurant_id) from profiles p where p.id = auth.uid() and p.is_active),
    (select c.restaurant_id from admin_session_context c
       join platform_admins p on p.user_id = c.user_id
      where c.session_id = auth_session_id() and c.user_id = auth.uid()),
    (select c.restaurant_id from admin_context c
       join platform_admins p on p.user_id = c.user_id
      where c.user_id = auth.uid() and auth_session_id() is null)
  );
end $function$;

create or replace function public.effective_modules(p_user uuid) returns text[]
language plpgsql stable security definer set search_path to 'public' as $function$
begin
  return (
    select coalesce(array(
      select m from unnest(
        case when p.role = 'owner' then rm.ceiling else coalesce(p.allowed_modules, rm.default_set) end
      ) m
      where m = any(rm.ceiling)
        and (r.enabled_modules is null or m = any(r.enabled_modules) or m in ('dashboard', 'settings'))
        and (m <> 'dashboard' or p.role = 'owner' or (p.role = 'manager' and 'dashboard' = any(coalesce(p.allowed_modules, '{}'::text[]))))
    ), '{}'::text[])
    from acting_profile() p
    join role_modules rm on rm.role = p.role
    join restaurants r on r.id = p.restaurant_id
    where p.id = p_user
  );
end $function$;

create or replace function public._opens(p text[]) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return coalesce(effective_modules(auth.uid()) && p, false);
end $$;
revoke all on function public._opens(text[]) from public, anon;
grant execute on function public._opens(text[]) to authenticated;

drop policy if exists bills_read on public.bills;
create policy bills_read on public.bills as restrictive for select to authenticated using (
  (select _opens('{dashboard,billing,invoices,tax,reports}'))
  or ((status = 'unpaid' or created_at >= now() - interval '2 days' or paid_at >= now() - interval '2 days') and (select _opens('{orders}')))
  or (customer_id is not null and (select _opens('{customers}'))));          -- a customer's visits, on Customers

drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments as restrictive for select to authenticated using (
  (select _opens('{dashboard,billing,invoices,tax,reports}'))
  or ((select _opens('{orders}')) and exists (select 1 from bills b where b.id = bill_id)));   -- of a bill they can see

drop policy if exists credit_notes_narrow on public.credit_notes;
create policy credit_notes_narrow on public.credit_notes as restrictive for select to authenticated using (
  (select _opens('{dashboard,billing,invoices,tax,reports}')));

drop policy if exists invoices_read on public.invoices;
create policy invoices_read on public.invoices as restrictive for select to authenticated using (
  (select _opens('{dashboard,billing,invoices,tax,reports,frontdesk}')));

drop policy if exists customers_read on public.customers;
create policy customers_read on public.customers as restrictive for select to authenticated using (
  (select _opens('{dashboard,billing,customers,reports}')) or (select is_platform_admin()));

drop policy if exists bookings_read on public.bookings;
create policy bookings_read on public.bookings as restrictive for select to authenticated using (
  (select _opens('{dashboard,frontdesk,guests,invoices,tax,reports,channels}'))
  or ((status in ('reserved', 'checked_in') or check_out >= current_date - 2)      -- the stays of now, and one just ended
      and (select _opens('{rooms,housekeeping,facilities,reservations,orders,billing}'))));

drop policy if exists guests_read on public.guests;
create policy guests_read on public.guests as restrictive for select to authenticated using (
  (select _opens('{dashboard,frontdesk,guests,invoices,reports}'))
  or ((select _opens('{rooms,housekeeping,facilities,reservations,orders,billing}'))
      and exists (select 1 from bookings b where b.guest_id = guests.id)));        -- a guest of a stay they can see

drop policy if exists booking_charges_read on public.booking_charges;
create policy booking_charges_read on public.booking_charges as restrictive for select to authenticated using (
  (select _opens('{dashboard,frontdesk,billing,invoices,tax,reports}')));
