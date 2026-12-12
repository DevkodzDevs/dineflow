"use client";
/**
 * The front desk's writes that keep working with no line (0228, 2026-12-12 — launch list B6b; the owner chose to build it on the
 * live database before staging). As daily.ts: the screen's own server action when the line is up; with no line — or a send that
 * gets no answer — the outbox (lib/offline/sync.ts), with a client id made here (sent again = landed once) and the moment it was
 * done (believed by the server only with that id, in the past, within three days — so cash paid at check-out lands in that
 * shift's drawer, and a late check-out is reckoned when the guest paid, not when the line came back).
 *
 * Every check a live call makes is made again when a queued one lands (the room still free and ready, the guest still in, the
 * balance paid); a refusal is held for a person in the outbox, never dropped. A check-out waits for that stay's queued check-in
 * and folio lines to land first (sync.ts, `blocksCheckOut`).
 *
 * Not kept on the device (they still say "no internet"): the final tax invoice, posting a restaurant order to the room, the late
 * check-out waiver, cancelling or moving a booking. A queued booking for a returning guest does not update that guest's record.
 */
import { bookingSchema, paymentSchema } from "@dineflow/shared";
import { z } from "zod";
import { sendOrQueue, enqueue } from "./sync";
import { checkIn, checkOut, addCharge, createBooking } from "@/app/(app)/frontdesk/actions";

export type Queued = { ok: true; queued: true };
const QUEUED: Queued = { ok: true, queued: true };
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();

/** Check a guest in. A replay of a check-in that already happened is done (check_in, 0228). */
export async function checkInAnywhere(bookingId: string, label = "Guest") {
  const cid = id();
  return (await sendOrQueue(() => checkIn(bookingId, cid), () => enqueue("check_in", { booking_id: bookingId, client_id: cid, at: now() }, `${label} · check-in`))) ?? QUEUED;
}

/** Check a guest out with what they paid. Kept on the device: the invoice is made when it lands. */
export async function checkOutAnywhere(bookingId: string, payments: { method: string; amount: number; ref?: string }[], label = "Guest") {
  const p = z.array(paymentSchema).safeParse(payments.filter((x) => Number(x.amount) > 0).map((x) => ({ ...x, ref: x.ref?.trim() || undefined })));
  if (!p.success) return { error: "Enter payment" };
  const cid = id(); const total = p.data.reduce((t, x) => t + x.amount, 0);
  return (await sendOrQueue(() => checkOut(bookingId, p.data, cid),
    () => enqueue("check_out", { booking_id: bookingId, payments: p.data, client_id: cid, at: now() }, `${label} · check-out · ₹${total}`))) ?? QUEUED;
}

/** A folio line: an extra charge or a discount. */
export async function addChargeAnywhere(bookingId: string, kind: "extra" | "discount", description: string, amount: number, label = "Folio") {
  const cid = id();
  return (await sendOrQueue(() => addCharge(bookingId, kind, description, amount, cid),
    () => enqueue("folio_charge", { booking_id: bookingId, kind, description: description.trim(), amount: Math.abs(amount), client_id: cid, at: now() }, `${label} · ${kind} · ₹${Math.abs(amount)}`))) ?? QUEUED;
}

/** A new booking. Checked here as the server action checks it; the room is checked again when it lands. */
export async function createBookingAnywhere(input: unknown, label = "Booking") {
  const p = bookingSchema.safeParse(input); if (!p.success) return { error: p.error.issues[0].message };
  const cid = id(); const d = p.data;
  return (await sendOrQueue(() => createBooking(input, cid), () => enqueue("booking_new", {
    guest: d.guest, room_id: d.room_id, check_in: d.check_in, check_out: d.check_out, adults: d.adults, children: d.children, rate: d.rate,
    advance: d.advance, advance_method: d.advance > 0 ? d.advance_method : null, source: d.source, notes: d.notes ?? null, client_id: cid, at: now(),
  }, `${label} · ${d.guest.full_name}`))) ?? QUEUED;
}
