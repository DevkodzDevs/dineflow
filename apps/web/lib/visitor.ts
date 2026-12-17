import "server-only";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient, serviceRoleConfigured } from "@/lib/supabase/admin";
import { guestError } from "@/lib/guestError";
import { visitorHash, type VisitorKind } from "@/lib/visitorHash";

/**
 * The public writes go through here (launch list B3b, 0231). Since 0231 the database takes an order, a booking, a queue
 * place, a check-in, a waiter call, a coupon or tracking look-up, a pay-link note or review and a Try-demo sandbox from
 * the service role only, so a script holding the public key can no longer call them around this server. Before each
 * write `visitor_gate` counts one more for this visitor and kind, and says no in plain words when the visitor's hour is
 * full. The visitor is a keyed daily fingerprint of their address (lib/visitorHash.ts): the address never reaches the
 * database. On Vercel x-forwarded-for is set by the platform itself, so its first entry is the visitor's address.
 *
 *   const g = await publicWrite("order"); if ("error" in g) return g;
 *   const { data, error } = await g.db.rpc("dine_order", …);
 */
export async function visitor(): Promise<string | null> {
  const secret = process.env.RATE_LIMIT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "";
  return visitorHash(ip, secret);
}

/** `kind` null: no gate — for a write whose function keeps its own per-visitor count (feedback_submit, 0109). */
export async function publicWrite(kind: VisitorKind | null): Promise<{ db: SupabaseClient } | { error: string }> {
  if (!serviceRoleConfigured()) {
    console.error(`[visitor:${kind}] SUPABASE_SERVICE_ROLE_KEY is not set — the public writes are off`);
    return { error: "This page cannot take that just now — please ask the staff, or call the property." };
  }
  const db = adminClient();
  const v = kind ? await visitor() : null;
  if (kind && v) {
    const { error } = await db.rpc("visitor_gate", { p_visitor: v, p_kind: kind });
    // Not there yet (this code went live before 0231, which is the safe order — the service role can already run every
    // public write): go on without the per-visitor count rather than turn every guest away.
    if (error && (error.code === "PGRST202" || error.code === "42883")) console.error(`[visitor:${kind}] visitor_gate is missing — apply 0231`);
    else if (error) return guestError(error, `visitor:${kind}`);
  }
  return { db };
}
