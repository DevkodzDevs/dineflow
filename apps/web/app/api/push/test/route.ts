import { caller, done, none, pushEnabled } from "@/lib/pushApi";
import { allow } from "@/lib/ratelimit";
import { deliver } from "@/lib/pushEvents";

/** "Send a test": a push to the caller's own devices, so they can see it works while the app is closed. Six a minute. */
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  if (!pushEnabled()) return none(404);
  const c = await caller(req, { write: true }); if ("error" in c) return c.error;
  if (!allow(`push-test:${c.userId}`, 6, 60_000)) return none(429);
  const id = `${Date.now()}`;
  const r = await deliver([c.userId], c.rid, { kind: "test", title: "DineFlow — test", body: "Notifications work on this device, even when the app is closed.", url: "/me", tag: `test:${id}`, dedupe: `test:${id}` });
  return done({ devices: r.devices, woken: r.woken });
}
