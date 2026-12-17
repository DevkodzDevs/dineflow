"use server";
import { guestError } from "@/lib/guestError";
import { later, pushRoomBooking } from "@/lib/pushEvents";
import { publicWrite } from "@/lib/visitor";

/** A room booked from the property's page (0098 `public_book`). Since 0231 the service role only: this server counts the
 *  visitor first (lib/visitor.ts), then the function's own per-phone and per-property limits apply. A booking made here also
 *  tells the front desk, closed app or not (Web Push, 2026-12-17) — after the answer, never an error to the guest; the push
 *  itself checks the booking is new and not told yet, so nothing is sent twice. */
export async function bookRoom(slug: string, roomTypeId: string, checkIn: string, checkOut: string, guest: { full_name: string; phone: string; email: string; note: string }, adults: number, children: number) {
  const g = await publicWrite("book"); if ("error" in g) return g;
  const { data, error } = await g.db.rpc("public_book", { p_slug: slug, p_room_type_id: roomTypeId, p_check_in: checkIn, p_check_out: checkOut, p_guest: guest, p_adults: adults, p_children: children });
  if (error) return guestError(error, "book");
  const booking = data as { booking_id: string; nights: number; rate: number; total: number };
  if (booking?.booking_id) later(() => pushRoomBooking(booking.booking_id));
  return { ok: true as const, booking };
}
