import { NextResponse } from "next/server";
import { caller, json, none } from "@/lib/pushApi";

/**
 * What is waiting for this device (the service worker's question when a push arrives — public/sw.js). The push carries no
 * words; this does, and only to the signed-in person the device belongs to (0239 push_take: that device's own lines, the
 * newest five of the last half hour, handed over once). No session or an unknown device: `{ items: null }` and the worker shows
 * its generic "something new". Never cached.
 */
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const c = await caller(req, { write: true }); if ("error" in c) return c.error;
  const b = await json<{ endpoint?: string }>(req);
  if (!b || typeof b.endpoint !== "string" || b.endpoint.length > 1000) return none(400);
  const { data, error } = await c.s.rpc("push_take", { p_endpoint: b.endpoint });
  if (error) return none(500);
  return NextResponse.json({ ok: true, items: Array.isArray(data) ? data : null }, { headers: { "cache-control": "no-store" } });
}
