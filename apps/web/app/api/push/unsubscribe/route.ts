import { caller, done, json, none } from "@/lib/pushApi";

/** Switch this device off: delete the caller's own subscription (0239 push_remove). Works with Web Push off too, so a device can always be cleaned up. */
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const c = await caller(req, { write: true }); if ("error" in c) return c.error;
  const b = await json<{ endpoint?: string }>(req);
  if (!b || typeof b.endpoint !== "string" || b.endpoint.length > 1000) return none(400);
  const { error } = await c.s.rpc("push_remove", { p_endpoint: b.endpoint });
  return error ? none(400) : done();
}
