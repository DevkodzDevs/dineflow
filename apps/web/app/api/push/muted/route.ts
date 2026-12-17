import { caller, done, json, none, pushEnabled } from "@/lib/pushApi";

/** The kinds this device switched off in "Alert me about" — so a closed app is not woken for them (0239 push_muted). */
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  if (!pushEnabled()) return none(404);
  const c = await caller(req, { write: true }); if ("error" in c) return c.error;
  const b = await json<{ endpoint?: string; muted?: string[] }>(req);
  if (!b || typeof b.endpoint !== "string" || !Array.isArray(b.muted)) return none(400);
  const muted = b.muted.filter((k) => typeof k === "string" && /^[a-z]{2,20}$/.test(k)).slice(0, 30);
  const { error } = await c.s.rpc("push_muted", { p_endpoint: b.endpoint, p_muted: muted });
  return error ? none(400) : done();
}
