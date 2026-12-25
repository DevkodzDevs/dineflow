import { NextResponse } from "next/server";
import { allow } from "@/lib/ratelimit";
import { featureOn, requireSession } from "@/lib/auth";
import { placeOf } from "@/lib/weather/forecast";
import { weatherAt } from "@/lib/weather/met";

/**
 * The sky over this property now, for the robot (2026-12-25, `pet-weather`): `{sky, temp, words}`, or `{off}` with why — "place" (the
 * property has no location yet; `mine` says this person may set it), "source" (the server has no WEATHER_CONTACT), "later" (no forecast just now). Only for a signed-in
 * person of a property with the robot and the weather add-on; 30 per 10 minutes. The place itself never goes to the browser.
 */
export const dynamic = "force-dynamic";
const say = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

export async function GET() {
  const session = await requireSession();
  if (!featureOn(session, "pet-robot") || !featureOn(session, "pet-weather")) return say({ off: "later" }, 403);
  if (!allow(`weather:${session.profile.id ?? session.restaurant.id}`, 30, 10 * 60_000)) return say({ off: "later" }, 429);
  const now = await weatherAt(...placeOf(session.restaurant as unknown as Parameters<typeof placeOf>[0]));
  return say("off" in now && now.off === "place" ? { ...now, mine: session.profile.role === "owner" } : now);
}
