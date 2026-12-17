"use server";
import { guestError } from "@/lib/guestError";
import { publicWrite } from "@/lib/visitor";

/** Online check-in by the booking's link (`checkin_submit`). Since 0231 the service role only: this server counts the
 *  visitor first (lib/visitor.ts) — sized for a tour group checking in on the hotel's own Wi-Fi. */
export async function submitCheckin(token: string, data: Record<string, unknown>) {
  const g = await publicWrite("checkin"); if ("error" in g) return g;
  const { error } = await g.db.rpc("checkin_submit", { p_token: token, p_data: data });
  if (error) return guestError(error, "checkin");
  return { ok: true as const };
}
