import { NextResponse } from "next/server";
import { vapidKeys } from "@/lib/webpush";
import { pushEnabled } from "@/lib/pushApi";

/**
 * Is Web Push switched on here, and the public key a browser subscribes with (2026-12-17). The key is public by design (it is
 * sent to every push service); the private half never leaves the server. `enabled:false` hides the switch on every screen:
 * either VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set, or the server has no SUPABASE_SERVICE_ROLE_KEY to write what a push
 * is about. Never cached.
 */
export const dynamic = "force-dynamic";
export async function GET() {
  const k = vapidKeys();
  return NextResponse.json(pushEnabled() && k ? { enabled: true, key: k.publicKey } : { enabled: false }, { headers: { "cache-control": "no-store" } });
}
