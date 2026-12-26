/**
 * One answer to "what is this table?" (2026-12-27, the owner: T2 read "At table" on Orders and "Free · Ready to seat" on Tables
 * at the same minute — a guest with a booking had been seated and had not ordered yet; "what one screen shows, every screen
 * must show; reserved, booked or in use, it must never say Free"). Orders, Tables, Pulse, the front desk, the Control room's
 * count, Madz and Assist all ask here; the database's own answers (0249) follow the same order.
 *
 * An open order is the caller's to check first — it knows its order's state, and a merged party's (lib/merged.ts). Then:
 *   occupied  → "seated"    guests are sitting there and nothing is ordered yet
 *   cleaning  → "clean"     it takes no order until it is marked clean (0166)
 *   reserved  → "reserved"  marked by hand or by hold_due, booked for later today, or held for a party in the queue
 *   else        "free"
 */
export type Mark = "seated" | "clean" | "reserved" | "free";
/** Why a table is not anybody's to take: a booking (its time) or a party in the queue (no time). */
export type Hold = { table_id: string; at_time: string | null; guest_name: string };
export type BookedRow = { table_id: string | null; at_time: string; guest_name: string; status?: string };
export type QueuedRow = { table_id: string | null; table_ids?: string[] | null; name: string };

/** A booking still holds its table this long after its time — the party may be running late (hold_due keeps the same). */
export const GRACE_MIN = 30;
const minsOf = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
const istMin = (now: number) => minsOf(new Date(now + 5.5 * 3600e3).toISOString().slice(11, 16));
/** Has a booking's time not passed yet (with the half hour's grace)? `at_time` is today's, in IST. */
export const stillDue = (at_time: string, now = Date.now()) => minsOf(at_time) >= istMin(now) - GRACE_MIN;

/** table id → what holds it: today's bookings still to come (the earliest first), then the queue's tables. */
export function holds(booked: BookedRow[] | null | undefined, queued: QueuedRow[] | null | undefined, now = Date.now()): Map<string, Hold> {
  const out = new Map<string, Hold>();
  for (const b of [...(booked ?? [])].sort((x, y) => x.at_time.localeCompare(y.at_time)))
    if (b.table_id && b.status !== "seated" && stillDue(b.at_time, now) && !out.has(b.table_id)) out.set(b.table_id, { table_id: b.table_id, at_time: b.at_time, guest_name: b.guest_name });
  for (const w of queued ?? []) for (const id of w.table_id ? [w.table_id, ...(w.table_ids ?? [])] : [])
    if (!out.has(id)) out.set(id, { table_id: id, at_time: null, guest_name: w.name });
  return out;
}

/** The state of a table with no open order on it. */
export const tableMark = (status: string | null | undefined, cleaning: boolean, held: boolean): Mark =>
  status === "occupied" ? "seated" : cleaning ? "clean" : status === "reserved" || held ? "reserved" : "free";

/* ── rooms ── every screen reads the one rooms.status, and hold_due turns a booked room "reserved" on its arrival day — but only
   when a screen that calls it is drawn, and that screen's own read may be ahead of it: a room booked for tonight still read Vacant · Book on
   Housekeeping, the Control room and the first draw of Rooms (2026-12-27). So a screen that lists rooms says it from the bookings too. */
export type RoomBooking = { room_id: string | null; status: string; check_in: string; check_out: string; is_block?: boolean | null };
/** The rooms booked for tonight and not checked in yet — the same bookings hold_due holds (a block is not a guest arriving). */
export const arriving = (bookings: RoomBooking[] | null | undefined, today: string): Set<string> =>
  new Set((bookings ?? []).filter((b) => b.room_id && b.status === "reserved" && !b.is_block && b.check_in <= today && b.check_out > today).map((b) => b.room_id as string));
/** A room list with those shown as reserved, never available. */
export const roomsNow = <T extends { id: string; status: string }>(rooms: T[] | null | undefined, held: Set<string>): T[] =>
  (rooms ?? []).map((r) => (r.status === "available" && held.has(r.id) ? { ...r, status: "reserved" } : r));
