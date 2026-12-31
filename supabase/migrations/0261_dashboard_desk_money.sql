-- 0261 · the dashboard counts the money the front desk took (F8, full test 2026-12-19)
-- "Taken today" was paid bills plus tonight's room rates: money still to come was in it, and money the front desk had really
-- taken (a stay paid at check-out, an advance) was not. desk_today is the cash-up's own rule (0208): the stay's payment lines,
-- which are stored negative, on the day they were paid. A dish charged to a room has no paid bill, so nothing is counted twice.
-- The week counts both too. sales_today stays what it was: paid bills.

CREATE OR REPLACE FUNCTION public.dashboard_figures()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rid uuid := auth_restaurant_id();
  today date := (now() at time zone 'Asia/Kolkata')::date;
  t0 timestamptz := (today::timestamp at time zone 'Asia/Kolkata');          -- 00:00 IST today
  w0 timestamptz := ((today - 6)::timestamp at time zone 'Asia/Kolkata');    -- 00:00 IST six days ago
  out jsonb;
begin
  if rid is null then raise exception 'not signed in to a property' using errcode = '42501'; end if;
  if not has_module('dashboard') then raise exception 'no access to the control room' using errcode = '42501'; end if;

  select jsonb_build_object(
    'sales_today', coalesce((select sum(total) from bills where restaurant_id = rid and status = 'paid' and paid_at >= t0), 0),
    'bills_today', (select count(*) from bills where restaurant_id = rid and status = 'paid' and paid_at >= t0),
    -- 0261: taken at the front desk today (stay payments and advances, less what was given back)
    'desk_today', coalesce((select sum(-amount) from booking_charges where restaurant_id = rid and pay_method is not null and created_at >= t0), 0),
    -- seven days, oldest first, every day present even with no sales
    'week', (select jsonb_agg(jsonb_build_object('day', to_char(d, 'YYYY-MM-DD'), 'total', coalesce(b.total, 0) + coalesce(k.total, 0)) order by d)
             from generate_series(today - 6, today, interval '1 day') d
             left join (select (paid_at at time zone 'Asia/Kolkata')::date as day, sum(total) as total
                        from bills where restaurant_id = rid and status = 'paid' and paid_at >= w0 group by 1) b on b.day = d::date
             left join (select (created_at at time zone 'Asia/Kolkata')::date as day, sum(-amount) as total
                        from booking_charges where restaurant_id = rid and pay_method is not null and created_at >= w0 group by 1) k on k.day = d::date),
    'top', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'qty', qty) order by qty desc, name)
                     from (select name_snapshot as name, sum(qty) as qty from order_items
                           where restaurant_id = rid and created_at >= t0 and status <> 'cancelled'
                           group by name_snapshot order by sum(qty) desc, name_snapshot limit 5) x), '[]'::jsonb)
  ) into out;
  return out;
end $function$;

