-- 0254 · A table to clean is offered only to the people whose job it is (2026-12-27).
--
-- The owner, looking at "Who cleans T3?" on a resort: the list showed the Laundry Supervisor, the Laundry Attendant, a
-- Room Attendant and a Floor Supervisor beside the Busser — "only the cleaners, nobody unwanted". _clean_fits (0158) let
-- the whole Housekeeping team clean tables and rooms. Now, where the property has the people for it:
--   a table — someone with a position: a Busser, a Cleaner or a Public Area Attendant; someone without one: Housekeeping;
--   a room  — Housekeeping, but not the laundry (Laundry Supervisor, Laundry Attendant).
-- And the owner again: "nothing that already works may break". A property with no table cleaner (no active Busser, Cleaner
-- or Public Area Attendant below the bosses) keeps 0158's rule for tables — Housekeeping and a Busser — so a hotel whose
-- room attendants clean the restaurant still works; one whose Housekeeping is only the laundry keeps 0158's rule for rooms.
-- clean_take and clean_auto_assign call this, so the I'll take it button, the automatic hand-out and the Assign lists
-- (lib/notify.ts isCleaner / doesWork / crewOf — change both together) agree. A job given to a person by name is still
-- theirs to take whatever they are (clean_take's own rule, unchanged). Functions only; no table, no policy.

create or replace function public._clean_fits(p_kind text, p_dept text, p_profile uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare r text; d text; pos text; rid uuid;
begin
  select p.role::text, coalesce(p.department, case p.role::text when 'housekeeping' then 'housekeeping' when 'waiter' then 'service'
           when 'cashier' then 'service' when 'chef' then 'kitchen' when 'frontdesk' then 'front_office' when 'store' then 'stores' end),
         nullif(p.position, ''), p.restaurant_id
    into r, d, pos, rid from profiles p where p.id = p_profile and p.is_active;
  if not found or _clean_boss(r) then return false; end if;
  if p_kind = 'table' then
    if pos in ('busser', 'cleaner', 'public_area_attendant') then return true; end if;
    if exists (select 1 from profiles o where o.restaurant_id = rid and o.is_active and not _clean_boss(o.role::text)
                 and o.position in ('busser', 'cleaner', 'public_area_attendant')) then
      return pos is null and d = 'housekeeping';
    end if;
    return d = 'housekeeping' or pos = 'busser';   -- 0158, for a property with no table cleaner
  end if;
  if p_kind = 'room' then
    if d is distinct from 'housekeeping' then return false; end if;
    if coalesce(pos, '') not in ('laundry_supervisor', 'laundry_attendant') then return true; end if;
    -- the laundry cleans rooms only where nobody else in Housekeeping does (0158's rule there)
    return not exists (select 1 from profiles o where o.restaurant_id = rid and o.is_active and not _clean_boss(o.role::text)
                         and coalesce(o.department, case o.role::text when 'housekeeping' then 'housekeeping' end) = 'housekeeping'
                         and coalesce(o.position, '') not in ('laundry_supervisor', 'laundry_attendant'));
  end if;
  return p_dept is null or d = p_dept;
end $$;
revoke all on function public._clean_fits(text, text, uuid) from public, anon;
grant execute on function public._clean_fits(text, text, uuid) to authenticated;

notify pgrst, 'reload schema';
