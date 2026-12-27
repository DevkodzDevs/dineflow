import Link from "next/link";
import { ShoppingBag, Phone } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { holdDue } from "@/lib/holdDue";
import { requireSession, featureOn } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { dayBefore, isOnDuty } from "@/lib/duty";
import { CLEAN_BOSSES, isCleaner, doesWork, crewOf } from "@/lib/notify";
import { positionByKey } from "@dineflow/shared";
import { SvcHead } from "@/components/ui/Service";
import { Say } from "@/components/ui/Say";
import type { BookedRow, QueuedRow } from "@/lib/floor";
import { mergedRows, mergedTables, type MergedRow } from "@/lib/merged";
import type { FloorNext } from "@/lib/nextUp";
import { OrdersClient } from "./OrdersClient";

export const metadata = { title: "Orders" };
export const dynamic = "force-dynamic";

type Floor = { tables: unknown[] | null; orders: unknown[] | null; calls: unknown[] | null; cleans: unknown[] | null; people: unknown[] | null; qr: unknown[] | null; merged_from: MergedRow[] | null;
  /** what holds a table (lib/floor.ts), from 0249 on: today's bookings still to come, the queue's tables */
  booked?: BookedRow[] | null; queued?: QueuedRow[] | null;
  /** what the waiter card reads (0257) — null while the add-on is off */
  next?: FloorNext };

/* The floor's seven lists in one request (0214, 2026-12-05): the live API has 10 database connections for everyone, and
   seven requests at once for one screen made taps queue ("stays loading", shell-and-nav.md). orders_floor() reads the same
   lists, in the same shapes, as the caller (security invoker — the same row policies). Until 0214 is in the database (or if
   it fails) the seven separate reads below answer instead. */
async function readFloor(s: Awaited<ReturnType<typeof createClient>>): Promise<Floor> {
  const { data, error } = await s.rpc("orders_floor");
  if (!error && data) return data as Floor;
  const [{ data: tables }, { data: orders }, { data: calls }, { data: cleans }, { data: people }, { data: qr }, { data: merged_from }, { data: booked }, { data: queued }] = await Promise.all([
    s.from("dining_tables").select("*").order("sort_order"),
    // a printed, unpaid bill turns the table violet ("Bill"); each dish's own time decides LATE
    s.from("orders").select("id, order_no, type, table_id, customer_name, status, created_at, token_no, bills(status), order_items(id, name_snapshot, qty, price_snapshot, status, created_at, gst_rate, notes)").eq("status", "open").order("created_at"),
    // tables calling from their QR in the last half hour (0103) — a badge on the card until someone answers
    s.from("service_calls").select("id, table_id, kind, created_at").eq("status", "open").gte("created_at", new Date(Date.now() - 30 * 60000).toISOString()).order("created_at"),
    // tables paid and left, not yet cleaned (0111) — and the names of whoever has them
    s.from("table_cleanings").select("id, table_id, status, created_at, assigned_to, taken_by, taken_at").in("status", ["pending", "in_progress"]),
    s.from("profiles").select("id, full_name, role, department, position").eq("is_active", true),
    // orders placed from a table's QR, waiting for someone to accept them into the kitchen (2026-10-27)
    s.from("online_orders").select("id, table_id, display_id, gross, items, created_at").eq("status", "new").is("order_id", null).not("table_id", "is", null).gte("created_at", new Date(Date.now() - 12 * 3600e3).toISOString()).order("created_at"),
    // the tables merged into an open order (lib/merged.ts): their cards show the order they joined, "With T3"
    mergedRows(s),
    s.from("reservations").select("table_id, at_time, guest_name").eq("on_date", todayIST()).in("status", ["requested", "confirmed"]).not("table_id", "is", null),
    s.from("walkins").select("name, table_id, table_ids").in("status", ["waiting", "called"]).not("table_id", "is", null),
  ]);
  return { tables, orders, calls, cleans, people, qr, merged_from, booked, queued };
}

export default async function OrdersPage() {
  const s = await createClient(); const held = holdDue(s);   // a booking due now holds its table or room (0154)
  const [session, { tables, orders, calls, cleans, people, qr, merged_from: mergedFrom, booked, queued, next }] = await Promise.all([requireSession(), readFloor(s)]);
  const merged = mergedTables(mergedFrom, (orders ?? []) as { id: string; table_id: string | null }[]);
  const staff = (people ?? []) as { id: string; full_name: string; role: string; department: string | null; position: string | null }[];
  const nameOf = new Map(staff.map((p) => [p.id, p.full_name]));
  /* who does what with a table to clean (2026-10-30): a cleaner takes it, an owner / manager / supervisor gives it out
     (lib/notify.ts isCleaner, CLEAN_BOSSES), everyone else only sees who has it */
  const role = session.profile.role; const boss = CLEAN_BOSSES.includes(role);
  // no table cleaner (or room cleaner) on staff → the rule before 2026-12-27 still stands (lib/notify.ts crewOf)
  const has = crewOf(staff);
  const cleaner = isCleaner(role, session.profile.department ?? null, session.profile.position ?? null, has);
  const onDuty = new Set<string>();
  if (boss && cleans?.length) {
    const { data: att } = await s.from("staff_attendance").select("profile_id, work_date, in_at, out_at, resumed_at").gte("work_date", dayBefore(todayIST())).not("in_at", "is", null).is("out_at", null);
    (att ?? []).forEach((a) => { if (isOnDuty(a, todayIST())) onDuty.add(a.profile_id as string); });   // 0255: a night duty too
  }
  // the people a table can be given to (2026-11-01, the owner: "only the cleaning people — never the owner, manager or
  // supervisor"): the cleaners, on duty first, then by name. A property with no cleaner at all gets everyone below the
  // bosses instead, so a table can still be given to someone; one run by its bosses alone, the bosses (JobCard's peopleFor does the same).
  // 2026-12-27 (the owner: "only the ones who clean — nobody unwanted"): the table cleaners alone (isCleaner: Busser, Cleaner,
  // Public Area Attendant); none on staff → as before (Housekeeping and a Busser); none → everyone below the bosses
  const below = staff.filter((p) => !CLEAN_BOSSES.includes(p.role));
  const cleaners = below.filter((p) => isCleaner(p.role, p.department, p.position, has));
  const roomCrew = below.filter((p) => doesWork("room", null, p.role, p.department, p.position, has));
  const crew = boss ? (cleaners.length ? cleaners : roomCrew.length ? roomCrew : below.length ? below : staff)
    .map((p) => ({ id: p.id, name: p.full_name, title: positionByKey(p.position)?.title ?? null, on_duty: onDuty.has(p.id), cleans: isCleaner(p.role, p.department, p.position, has) }))
    .sort((a, b) => Number(b.on_duty) - Number(a.on_duty) || a.name.localeCompare(b.name)) : [];
  const cleaning =((cleans ?? []) as { id: string; table_id: string; status: "pending" | "in_progress"; created_at: string; assigned_to: string | null; taken_by: string | null; taken_at: string | null }[])
    .map((c) => ({ ...c, assigned_name: c.assigned_to ? nameOf.get(c.assigned_to) ?? "someone" : null, taken_name: c.taken_by ? nameOf.get(c.taken_by) ?? "someone" : null }));
  await held;
  return (
    <>
      {/* dine-in starts from a table on the floor; the header's one button is for an order with no table */}
      <SvcHead icon="orders" title="Orders" sub="Tap a table"
        actions={<>
          <Link href="/orders/phone" className="svc-btn quiet sm !px-4" data-phone-order-link><Phone size={18} aria-hidden /> Phone</Link>
          <Link href="/orders/new?type=takeaway" className="svc-btn go sm !px-5" data-new-parcel><ShoppingBag size={19} aria-hidden /><Say w="parcel" /></Link>
        </>} />
      <OrdersClient tables={(tables ?? []) as never} orders={(orders ?? []) as never} calls={(calls ?? []) as never} qrOrders={(qr ?? []) as never} lateAt={Number(session.restaurant.kds_target_minutes ?? 15)}
        cleaning={cleaning} me={session.profile.id} boss={boss} cleaner={cleaner} crew={crew} merged={merged} booked={booked ?? []} queued={queued ?? []} bar={featureOn(session, "bar")} next={next ?? null} seesAll={["owner", "manager", "supervisor", "supervisor_2"].includes(role)} at={Date.now()} />
    </>
  );
}
