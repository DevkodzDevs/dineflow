import { NextResponse } from "next/server";
import { allow } from "@/lib/ratelimit";
import { featureOn, requireSession } from "@/lib/auth";
import { isPref } from "@/lib/madz/commands";
import { answerAhead } from "@/lib/madz/answer";
import { forGood, hearWords, voiceReady } from "@/lib/madz/eleven";

/**
 * Madz's ears for a browser that cannot listen by itself (2026-12-24 — Chrome, Firefox and Edge on an iPhone or iPad): the
 * few seconds in which someone spoke in, the words out — and, when the ask only reads, its answer with them (`reply`), so the
 * page does not make a second trip (2026-12-25). Only for a signed-in person of a property with the robot, 60 per
 * 10 minutes, 1.5 MB. The sound is passed on and forgotten; nothing is stored. 503 when the server has no voice key.
 */
export const dynamic = "force-dynamic";
const MAX = 1_500_000;
const no = (status: number) => NextResponse.json({ off: true }, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  const session = await requireSession();
  if (!featureOn(session, "pet-robot")) return no(403);
  if (!voiceReady()) return no(503);
  if (!allow(`madz-ears:${session.profile.id ?? session.restaurant.id}`, 60, 10 * 60_000)) return no(429);
  const type = (req.headers.get("content-type") ?? "").toLowerCase();
  if (!/^audio\/(webm|mp4|ogg)/.test(type)) return no(415);
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return no(413);
  const bytes = await req.arrayBuffer();
  if (!bytes.byteLength) return no(400);
  if (bytes.byteLength > MAX) return no(413);
  const q = new URL(req.url).searchParams, l = q.get("lang"), pref = q.get("reply");
  const r = await hearWords(new Blob([bytes], { type: type.split(";")[0] }), l === "en" || l === "ta" ? l : "auto");
  /* the service's own reason goes in the log (2026-12-25: "400" alone hid a whole night of refusals); a refusal for good (plan, key,
     account) is 503, so the page says it cannot listen instead of waiting on, and stops sending */
  if (!r.ok) { console.error("madz ears: the voice service answered", r.status, r.why || "(no reason given)"); return no(forGood(r.status, r.why) ? 503 : 502); }
  const reply = isPref(pref) ? await answerAhead(session, r.text, pref, (q.get("path") ?? "").slice(0, 120)) : null;
  return NextResponse.json({ text: r.text, reply }, { headers: { "cache-control": "no-store" } });
}
