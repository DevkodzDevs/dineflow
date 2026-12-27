import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { WORK_COOKIE, type WorkState } from "@/lib/workLock";

/**
 * Where this device is, told to the database (0256 `work_here`), and what it may do now. The property's own computer says so by
 * its cookie and needs no location. Asked by WorkGuard: on opening, on coming back to the app, and every five minutes in view —
 * only at a property whose lock is on (or listing). The database keeps the distance, not the place.
 */
export const dynamic = "force-dynamic";
const say = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { lat?: number; lng?: number; accuracy?: number };
  const s = await createClient(), token = (await cookies()).get(WORK_COOKIE)?.value;
  if (token) {
    const { data } = await s.rpc("work_device_here", { p_token: token });
    if (data) return say(data as WorkState);
  }
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const { data, error } = await s.rpc("work_here", { p_lat: num(b.lat), p_lng: num(b.lng), p_accuracy: num(b.accuracy) });
  if (error) return say({ error: "not now" }, error.code === "42501" ? 401 : 503);
  return say({ ...(data as WorkState), gps: !!token || undefined });
}
