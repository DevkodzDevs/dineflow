"use server";
import { guestError } from "@/lib/guestError";
import { publicWrite, visitor } from "@/lib/visitor";

/** A guest's private rating (0103 `feedback_submit`; 0109 adds five an hour from one visitor, keyed by the fingerprint
 *  lib/visitor.ts makes); the limits and the length cuts are the function's own. Since 0231 the service role only, so
 *  the fingerprint is ours: no visitor_gate call here — the function's own five-an-hour is the per-visitor limit. */
export async function sendFeedback(slug: string, table: string | null, rating: number, tags: string[], comment: string, name: string, phone: string) {
  const g = await publicWrite(null); if ("error" in g) return g;
  const { error } = await g.db.rpc("feedback_submit", { p_slug: slug, p_table: table, p_rating: rating, p_tags: tags, p_comment: comment || null, p_name: name || null, p_phone: phone || null, p_ip_hash: await visitor() });
  if (error) return guestError(error, "feedback"); return { ok: true };
}
