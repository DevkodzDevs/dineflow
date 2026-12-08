import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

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
