import { createClient } from "@/lib/supabase/server";
import { holdDue } from "@/lib/holdDue";
import { requireSession } from "@/lib/auth";
import { PageHeader } from "@/components/shell/PageHeader";
import { todayIST } from "@/lib/format";
import { arriving, holds, roomsNow, tableMark, type BookedRow, type QueuedRow } from "@/lib/floor";
import { mergedTables } from "@/lib/merged";
import { modulesFor, gstCollectable } from "@dineflow/shared";
import { FrontDeskClient } from "./FrontDeskClient";
export const metadata = { title: "Front desk" };
export const dynamic = "force-dynamic";
export default async function FrontDesk({ searchParams }: { searchParams: Promise<{ new?: string; room?: string }> }) {
  const { new: fresh, room } = await searchParams;
  const s = await createClient(); const today = todayIST(); const held = holdDue(s);   // a booking due now holds its table or room (0154)
  // the session is fetched alongside the rows, not in front of them — one round trip, not two
  const [session, { data: bookings }, { data: rooms }, { data: types }, { data: guests }, { data: tableBookings }, { data: dtables }, { data: openOrders }, { data: cleanings }, { data: queued }] = await Promise.all([
    requireSession(),
    s.from("bookings").select("*, guests(full_name, phone, vip, preferences), rooms(number, floor, condition, room_types(name))").in("status", ["reserved", "checked_in"]).order("check_in"),
    s.from("rooms").select("id, number, floor, status, condition, room_type_id, room_types(name, base_rate, capacity)").order("sort_order"),
    s.from("room_types").select("*").eq("is_active", true),
    s.from("guests").select("id, full_name, phone, vip, email, id_type, id_last4").order("created_at", { ascending: false }).limit(200),
    // today's table bookings (2026-10-30, the owner: "show the table reservations here too"), with the staying guest's room (0157)
    s.from("reservations").select("id, at_time, guest_name, party_size, status, table_id, table:table_id(name), stay:booking_id(rooms(number))").eq("on_date", today).in("status", ["requested", "confirmed", "seated"]).order("at_time"),
    // the dining room (2026-11-04): shown on the desk only where tables are set up
    s.from("dining_tables").select("id, status"),
    // the open orders and, in the same read, the orders merged into them: a merged party's table is on that order (lib/merged.ts)
    s.from("orders").select("id, table_id, status, merged_into").or(`status.eq.open,and(status.eq.cancelled,merged_into.not.is.null,created_at.gte.${new Date(Date.now() - 3 * 864e5).toISOString()})`),
    s.from("table_cleanings").select("table_id").in("status", ["pending", "in_progress"]),
    s.from("walkins").select("name, table_id, table_ids").in("status", ["waiting", "called"]).not("table_id", "is", null),
  ]);
  await held;
  const r = session.restaurant;
  /* free means free (2026-12-27, lib/floor.ts): not seated, reserved, booked for later today or held for the queue */
  const floor = (dtables ?? []) as { id: string; status: string }[];
  const rowsO = (openOrders ?? []) as { id: string; table_id: string | null; status: string; merged_into: string | null }[]; const openNow = rowsO.filter((o) => o.status === "open");
  const joined = new Set(Object.values(mergedTables(rowsO.filter((o) => o.status !== "open"), openNow)).flat());
  const busy = new Set(openNow.map((o) => o.table_id)); const dirty = new Set((cleanings ?? []).map((c: { table_id: string }) => c.table_id));
  const heldBy = holds((tableBookings ?? []) as unknown as BookedRow[], queued as QueuedRow[] | null);
  const n = { use: 0, clean: 0, reserved: 0, free: 0 };
  for (const t of floor) { const m = busy.has(t.id) || (joined.has(t.id) && !dirty.has(t.id)) ? "seated" : tableMark(t.status, dirty.has(t.id), heldBy.has(t.id)); n[m === "seated" ? "use" : m]++; }
  const tables = floor.length ? { total: floor.length, inUse: n.use, cleaning: n.clean, reserved: n.reserved, free: n.free } : null;
  // the GST the folio will add to the room (roomGstFor: the slab by the nightly rate), so Book a room shows the same total
  const tax = { on: gstCollectable(r.gst_scheme, r.gstin), low: Number(r.room_gst_rate ?? 5), high: Number(r.room_gst_rate_high ?? 18), threshold: Number(r.room_gst_threshold ?? 7500) };
  return (
    <>
      <PageHeader eyebrow={session.restaurant.property_type === "resort" ? "Resort · reception" : "Hotel · reception"} title="Front" accent="desk" sub={`Check-in ${session.restaurant.check_in_time.slice(0, 5)} · Check-out ${session.restaurant.check_out_time.slice(0, 5)}`} />
      <FrontDeskClient propertyId={r.id} today={today} bookings={(bookings ?? []) as never} rooms={roomsNow(rooms, arriving(bookings, today)) as never} types={types ?? []} guests={guests ?? []} inspectRule={!!session.restaurant.hk_inspect_required}
        tableBookings={(tableBookings ?? []) as never} tax={tax} openNew={fresh ? { room: room ?? "" } : null} tables={tables} canBook={modulesFor(session.restaurant.property_type, session.profile.role, session.restaurant.enabled_modules ?? null, session.profile.allowed_modules ?? null).includes("reservations")} />
    </>
  );
}
