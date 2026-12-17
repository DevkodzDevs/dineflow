"use server";
import { guestError } from "@/lib/guestError";
import { publicWrite } from "@/lib/visitor";

/** A place in the door queue (`queue_join`). Since 0231 the service role only: this server counts the visitor first
 *  (lib/visitor.ts), then the function's own per-phone and per-place limits apply. */
export async function joinQueue(slug: string, name: string, phone: string, party: number, note: string | null, waOk: boolean) {
  const g = await publicWrite("queue"); if ("error" in g) return g;
  const { data, error } = await g.db.rpc("queue_join", { p_slug: slug, p_name: name, p_phone: phone, p_party: party, p_note: note, p_wa_ok: waOk });
  if (error) return guestError(error, "queue");
  return { ok: true as const, place: data as unknown };
}

/** Leaving the queue by the place's own token (`queue_leave`). */
export async function leaveQueue(token: string) {
  const g = await publicWrite("unqueue"); if ("error" in g) return g;
  const { error } = await g.db.rpc("queue_leave", { p_token: token });
  if (error) return guestError(error, "queue");
  return { ok: true as const };
}
