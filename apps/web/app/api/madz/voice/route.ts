import { NextResponse } from "next/server";
import { allow } from "@/lib/ratelimit";
import { featureOn, requireSession } from "@/lib/auth";
import { isMood, sayAloud, voiceReady } from "@/lib/madz/eleven";

/**
 * Madz's real voice (2026-12-24): one short line in, its sound and the time each letter ends out. Only for a signed-in person
 * of a property with the robot, 60 lines per 10 minutes, 400 characters. 503 when the server has no voice key: the page then
 * uses the device's own voice (lib/madz/voice.ts).
 */
export const dynamic = "force-dynamic";
const no = (status: number) => NextResponse.json({ off: true }, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  const session = await requireSession();
  if (!featureOn(session, "pet-robot")) return no(403);
  if (!voiceReady()) return no(503);
  if (!allow(`madz-voice:${session.profile.id ?? session.restaurant.id}`, 60, 10 * 60_000)) return no(429);
  const body = (await req.json().catch(() => ({}))) as { text?: unknown; mood?: unknown };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return no(400);
  if (text.length > 400) return no(413);
  const r = await sayAloud(text, isMood(body.mood) ? body.mood : "info");
  if (!r.ok) { console.error("madz voice: the voice service answered", r.status); return no(r.status === 401 || r.status === 402 || r.status === 403 ? 503 : 502); }
  return NextResponse.json({ audio: r.audio, ends: r.ends }, { headers: { "cache-control": "no-store" } });
}
