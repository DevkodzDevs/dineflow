"use client";
/**
 * Table bookings that keep working with no line (0240, 2026-12-17). As desk.ts: the screen's own server action when the line is
 * up; with no line — or a send that gets no answer — the outbox (sync.ts), with a client id made here (sent again = landed once)
 * and the moment it was done (believed by the server only with that id, in the past, within three days).
 *
 * When it lands every check runs again: a new booking's table must still be free then (no other live booking on it within 90
 * minutes that day); a party is seated only at a free table; a booking that moved on meanwhile is not turned back — a cancelled
 * booking is not seated, a seated party is not cancelled — and says so. A refusal is held for a person, never dropped. A second
 * change to the same booking waits for the first (sync.ts, `waitsBehind`).
 *
 * Not kept on the device: seating, finishing or cancelling a booking that is itself still on this device (it has no number yet —
 * it can be once it has gone). A booking that lands from the outbox sends no WhatsApp confirmation (the online one does).
 */
import { sendOrQueue, enqueue } from "./sync";
import { addWalkIn, setReservation, type NewTableBooking } from "@/app/(app)/reservations/actions";

export type Queued = { ok: true; queued: true };
const QUEUED: Queued = { ok: true, queued: true };
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
/** What the Reservations screen draws for a queued new booking (never sent): the table's name. */
export type AddShow = { tableName?: string | null };

/** A new table booking. */
export async function addReservationAnywhere(v: NewTableBooking, show: AddShow = {}) {
  const cid = id();
  const w = { ...v, name: v.name.trim(), phone: v.phone.trim(), note: v.note.trim() };
  return (await sendOrQueue(() => addWalkIn(w, cid), () => enqueue("reservation_add", {
    name: w.name, phone: w.phone, date: w.date, time: w.time, party: w.party, note: w.note || null, table: w.table || null, stay: w.stay || null,
    client_id: cid, at: now(),
  }, `Table booking · ${w.name} · ${w.time.slice(0, 5)}`, show))) ?? QUEUED;
}

/** Seat a party (at a table, or without one), mark it done, did not come, or cancelled. "Confirmed" is not here: it sends the
 *  guest's WhatsApp, which needs the line. */
export async function setReservationAnywhere(r: { id: string; guest_name: string }, status: "seated" | "completed" | "cancelled" | "no_show", tableId?: string | null) {
  const cid = id();
  const word = status === "seated" ? "seated" : status === "completed" ? "done" : status === "no_show" ? "did not come" : "cancelled";
  return (await sendOrQueue(() => setReservation(r.id, status, tableId, cid),
    () => enqueue("reservation_set", { id: r.id, status, table: tableId ?? null, client_id: cid, at: now() }, `${r.guest_name} · ${word}`))) ?? QUEUED;
}
