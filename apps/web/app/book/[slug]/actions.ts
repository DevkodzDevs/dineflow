"use server";
import { later, pushRoomBooking } from "@/lib/pushEvents";

/**
 * A guest just booked a room on the property's own page (`public_book` runs from the browser, so there is no server step to hang
 * the push on). The browser says "this booking was made"; the server checks it for itself — the booking exists, is not a block,
 * is under 15 minutes old, and nobody has been told of it yet — and then tells the front desk, closed app or not (Web Push,
 * 2026-12-17). Anything else — a made-up id, an old booking, a second call — pushes nothing. Never an error to the guest.
 */
export async function bookingMade(bookingId: string): Promise<void> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(bookingId ?? ""))) return;
  later(() => pushRoomBooking(bookingId));
}
