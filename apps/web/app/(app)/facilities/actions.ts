"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { wrote } from "@/lib/wrote";
const bump = () => ["/facilities", "/frontdesk"].forEach((p) => revalidatePath(p, "layout"));
export async function saveFacility(fd: FormData) {
  const s = await createClient(); const id = fd.get("id") as string | null;
  const row = { name: String(fd.get("name")), kind: String(fd.get("kind") || "activity"), rate: Number(fd.get("rate") || 0), duration_minutes: Number(fd.get("duration_minutes") || 60), capacity: Number(fd.get("capacity") || 1) };
  const { error } = await (id ? s.from("facilities").update(row).eq("id", id) : s.from("facilities").insert(row)); if (error) return { error: error.message }; bump(); return { ok: true };
}
/** The amount is the facility's own rate × people, read on the server (2026-11-29, review) — `amount` from the screen is ignored. */
export async function bookFacility(facilityId: string, startsAt: string, people: number, _amount: number, bookingId: string | null, guestName: string) {
  const s = await createClient();
  const n = Math.round(Number(people));
  if (!Number.isFinite(n) || n < 1 || n > 500) return { error: "How many people — 1 or more" };
  const { data: f } = await s.from("facilities").select("rate").eq("id", facilityId).maybeSingle();
  if (!f) return { error: "That facility is not here" };
  const amount = Math.round(Number(f.rate ?? 0) * n * 100) / 100;
  const { error } = await s.from("facility_bookings").insert({ facility_id: facilityId, starts_at: startsAt, people: n, amount, booking_id: bookingId, guest_name: guestName });
  if (error) return { error: error.message }; bump(); return { ok: true };
}
export async function cancelFacilityBooking(id: string) {
  const s = await createClient(); const bad = wrote(await s.from("facility_bookings").update({ status: "cancelled" }).eq("id", id).select("id"), "That booking could not be cancelled.");
  if (bad) return bad; bump(); return { ok: true };
}
