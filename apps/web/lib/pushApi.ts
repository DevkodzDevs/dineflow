import "server-only";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { crossSite } from "@/lib/sameOrigin";
import { configured } from "@/lib/webpush";
import { serviceRoleConfigured } from "@/lib/supabase/admin";

/** Notifications when the app is closed work only when both VAPID keys are set and the server can write the inbox. */
export const pushEnabled = () => configured() && serviceRoleConfigured();

export const none = (status = 200) => NextResponse.json({ ok: false }, { status, headers: { "cache-control": "no-store" } });
export const done = (body: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...body }, { headers: { "cache-control": "no-store" } });

type Bundle = { user_id: string | null; profile: { id: string; full_name: string; restaurant_id: string } | null; acting_as: string | null } | null;

/** The signed-in caller (the app's own session_bundle — one call), or null. Every write route also refuses a cross-site request. */
export async function caller(req: Request, opts: { write?: boolean } = {}) {
  if (opts.write && crossSite(req)) return { error: none(403) } as const;
  const s = await createClient();
  const { data } = await s.rpc("session_bundle");
  const b = data as Bundle;
  if (!b?.user_id) return { error: none(401) } as const;
  return { s, userId: b.user_id, name: b.profile?.full_name ?? "", rid: b.profile?.restaurant_id ?? b.acting_as ?? null } as const;
}

export async function json<T = Record<string, unknown>>(req: Request): Promise<T | null> {
  try { const t = await req.text(); if (t.length > 4000) return null; return JSON.parse(t) as T; } catch { return null; }
}
