import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { KEY_RE } from "@/lib/signage";

export const dynamic = "force-dynamic";

/**
 * A signage TV's feed as a plain GET (0218 signage_feed) — the fallback when the TV cannot reach the database's API
 * directly, and the check that this app answers before a TV reloads itself for a new build. `?have=<version>`
 * answers {same:true} when nothing changed. 404 when the key is wrong or rotated, the place is closed, or the add-on is off.
 */
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const noStore = { "cache-control": "no-store" };
  if (!/^[0-9a-f]{16,64}$/.test(key)) return NextResponse.json(null, { status: 404, headers: noStore });
  const have = new URL(req.url).searchParams.get("have");
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await anon.rpc("signage_feed", { p_key: key, p_have: have && /^[0-9a-f]{32}$/.test(have) ? have : null });
  if (error) return NextResponse.json({ error: "unavailable" }, { status: 503, headers: noStore });
  if (!data) return NextResponse.json(null, { status: 404, headers: noStore });
  return NextResponse.json(data, { headers: noStore });
}

/**
 * What a TV says it is playing (0229 signage_now) — the fallback when the TV cannot reach the database's API directly.
 * Body `{ now }`; answers 204 whatever the database says (a report that does not land is not worth an error on a TV). The
 * database throws away anything it does not like — a bad key, a TV with no sound set, a report too soon after the last.
 */
export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const noStore = { "cache-control": "no-store" };
  if (!KEY_RE.test(key)) return new NextResponse(null, { status: 404, headers: noStore });
  let now: unknown = null;
  try {
    const text = await req.text();
    if (text.length <= 2000) now = (JSON.parse(text) as { now?: unknown } | null)?.now ?? null;
  } catch { /* an unreadable body is a report of nothing */ }
  if (now && typeof now === "object") {
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    try { await anon.rpc("signage_now", { p_key: key, p_now: now }); } catch { /* as above */ }
  }
  return new NextResponse(null, { status: 204, headers: noStore });
}
