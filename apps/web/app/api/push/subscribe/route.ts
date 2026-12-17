import { caller, done, json, none, pushEnabled } from "@/lib/pushApi";
import { plausibleEndpoint } from "@/lib/webpush";

/** Save this device's push address and keys for the signed-in person (0239 push_save: their own row, an upsert on the address). */
export const dynamic = "force-dynamic";
type Body = { endpoint?: string; keys?: { p256dh?: string; auth?: string }; muted?: string[] };
export async function POST(req: Request) {
  if (!pushEnabled()) return none(404);
  const c = await caller(req, { write: true }); if ("error" in c) return c.error;
  const b = await json<Body>(req);
  if (!b || !plausibleEndpoint(b.endpoint) || typeof b.keys?.p256dh !== "string" || typeof b.keys?.auth !== "string") return none(400);
  const muted = Array.isArray(b.muted) ? b.muted.filter((k) => typeof k === "string" && /^[a-z]{2,20}$/.test(k)).slice(0, 30) : [];
  const { error } = await c.s.rpc("push_save", { p_endpoint: b.endpoint, p_p256dh: b.keys.p256dh, p_auth: b.keys.auth, p_user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null, p_muted: muted });
  return error ? none(400) : done();
}
