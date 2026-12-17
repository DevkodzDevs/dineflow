"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { bookingSchema, paymentSchema } from "@dineflow/shared";
import { z } from "zod";
import { requireSession, featureOn } from "@/lib/auth";
import { queueWhatsApp } from "@/lib/whatsapp";
import { waDate, firstName } from "@/lib/wa";
const bump = () => ["/frontdesk", "/rooms", "/housekeeping", "/guests", "/dashboard"].forEach((p) => revalidatePath(p, "layout"));

export async function createBooking(input: unknown, clientId?: string) {
  const p = bookingSchema.safeParse(input); if (!p.success) return { error: p.error.issues[0].message };
  const s = await createClient(); const d = p.data;
  const { data, error } = await s.rpc("create_booking", { p_guest: d.guest, p_room_id: d.room_id, p_check_in: d.check_in, p_check_out: d.check_out, p_adults: d.adults, p_children: d.children, p_rate: d.rate, p_advance: d.advance, p_source: d.source, p_notes: d.notes ?? null, p_advance_method: d.advance > 0 ? d.advance_method : null, p_client_id: clientId ?? null });
  if (error) return { error: error.message };
  // a returning guest: what was asked for because their record lacked it (2026-11-04 — all five are required) is kept on the record
  if (d.guest.id) await s.from("guests").update({ phone: d.guest.phone, email: d.guest.email, id_type: d.guest.id_type, id_last4: d.guest.id_last4 }).eq("id", d.guest.id);
  await tellGuestBooked(s, data as string);   // 0177: queued, best effort — the booking is made
  bump(); return { ok: true, id: data as string };
}
/** 0177: a room booked at the desk → the guest's WhatsApp (dineflow_booking), queued through wa_queue after create_booking. Nothing
 *  when the add-on, the settings or the switch is off, or the guest has no number; never fails the action. */
async function tellGuestBooked(s: Awaited<ReturnType<typeof createClient>>, id: string) {
  try {
    const session = await requireSession(); if (!featureOn(session, "whatsapp")) return;
    const { data: b } = await s.from("bookings").select("booking_no, check_in, check_out, rooms(number), guests(full_name, phone)").eq("id", id).maybeSingle();
    const g = (b?.guests as unknown as { full_name: string; phone: string | null } | null) ?? null;
    const room = (b?.rooms as unknown as { number: string } | null)?.number;
    if (!b || !g?.phone) return;
    await queueWhatsApp(s, session, { kind: "booking", to: g.phone, dedupe: `booking:${id}`,
      params: [firstName(g.full_name ?? "") || "Guest", session.restaurant.name, room ?? "-", waDate(b.check_in), waDate(b.check_out), String(b.booking_no)] });
  } catch { /* the booking stands either way */ }
}
/** Moves a booking that has not checked in to another room — offered when its own room is not ready. 0240: with the client id
 *  the device made (lib/offline/desk.ts), so a move whose answer was lost and is then queued is made once; every move is written
 *  down in booking_moves. */
export async function moveRoom(id: string, roomId: string, clientId?: string) { const s = await createClient(); const { data, error } = await s.rpc("booking_move_room", { p_booking: id, p_room: roomId, p_client_id: clientId ?? null }); if (error) return { error: error.message }; bump(); return { ok: true as const, number: data as string }; }
export async function checkIn(id: string, clientId?: string) { const s = await createClient(); const { error } = await s.rpc("check_in", { p_booking_id: id, p_client_id: clientId ?? null }); if (error) return { error: error.message }; bump(); return { ok: true }; }
export async function checkOut(id: string, payments: unknown, clientId?: string) {
  const p = z.array(paymentSchema).safeParse(payments); if (!p.success) return { error: "Enter payment" };
  const s = await createClient(); const { data, error } = await s.rpc("check_out", { p_booking_id: id, p_payments: p.data, p_client_id: clientId ?? null }); if (error) return { error: error.message }; bump(); revalidatePath("/invoices"); return { ok: true, invoiceId: data as string | null };
}
/** 0171: waive a stay's late check-out, or charge it again (owner / manager / supervisor; the guest still in). */
export async function waiveLate(id: string, waive: boolean) { const s = await createClient(); const { error } = await s.rpc("late_checkout_waive", { p_booking_id: id, p_waive: waive }); if (error) return { error: error.message }; bump(); revalidatePath(`/frontdesk/${id}`); return { ok: true as const }; }
export async function cancelBooking(id: string) {
  const s = await createClient();
  const { data: b, error } = await s.from("bookings").update({ status: "cancelled" }).eq("id", id).eq("status", "reserved").select("room_id").maybeSingle();
  if (error) return { error: error.message };
  // it used to answer ok when nothing matched — a booking already checked in looked cancelled
  if (!b) return { error: "Only a reserved booking can be cancelled." };
  if (b.room_id) await s.from("rooms").update({ status: "available" }).eq("id", b.room_id).eq("status", "reserved");
  bump(); return { ok: true };
}
/** 0228: through booking_charge_add (it was a straight insert): the role list as the table's policy, a closed stay refused, and a
 *  client id so a send whose answer was lost, then queued, lands once. */
export async function addCharge(bookingId: string, kind: "extra" | "discount", description: string, amount: number, clientId?: string) {
  const s = await createClient(); const { error } = await s.rpc("booking_charge_add", { p_booking_id: bookingId, p_kind: kind, p_description: description, p_amount: Math.abs(amount), p_client_id: clientId ?? null });
  if (error) return { error: error.message }; bump(); return { ok: true };
}
/** The close of the hotel's business date: no-shows marked, their rooms released, the day's numbers kept. */
export async function runNightAudit(date: string, markNoShows: boolean, notes: string) {
  const s = await createClient(); const { data, error } = await s.rpc("run_night_audit", { p_date: date, p_mark_no_shows: markNoShows, p_notes: notes.trim() || null });
  if (error) return { error: error.message }; bump(); revalidatePath("/reports"); revalidatePath("/frontdesk/night-audit"); return { ok: true, audit: data as unknown };
}
/** `clientId` (0243): the device's id for this posting — sent again (a lost answer, the outbox) it is the posting already made. */
export async function postOrderToRoom(orderId: string, bookingId: string, clientId?: string) {
  const s = await createClient();
  const { error } = await s.rpc("post_order_to_room", { p_order_id: orderId, p_booking_id: bookingId, ...(clientId ? { p_client_id: clientId } : {}) });
  if (error) return { error: error.message };
  ["/orders", "/billing", "/kitchen"].forEach((p) => revalidatePath(p)); bump(); return { ok: true };
}
