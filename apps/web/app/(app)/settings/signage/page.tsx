import { headers } from "next/headers";
import { requireSession } from "@/lib/auth";
import { signageBoard } from "./actions";
import { SignageClient } from "./SignageClient";

export const metadata = { title: "TV signage" };
export const dynamic = "force-dynamic";

/** Settings → TV signage (0218): the property's pictures and videos, the loops they play in, and the TVs that play them.
 *  The owner and managers only (signage_board says so itself); the add-on gate is the layout's (FEATURE_ROUTES).
 *  `?remote=<tv id>` opens that TV's Remote on load (0229). */
export default async function SignagePage({ searchParams }: { searchParams: Promise<{ remote?: string | string[] }> }) {
  await requireSession();
  const sp = await searchParams;
  const remote = Array.isArray(sp.remote) ? sp.remote[0] : sp.remote;
  const r = await signageBoard();
  const h = await headers();
  const base = process.env.NEXT_PUBLIC_CLOUD_URL || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"}`;
  return (
    <>
      <div className="flex items-center gap-3 mb-6">
        <div><div className="text-xs font-semibold uppercase tracking-[0.14em] text-steel">Self-service</div><h1 className="text-3xl">TV signage</h1></div>
      </div>
      <SignageClient base={base} storage={process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""} initial={"board" in r ? r.board : null} error={"error" in r ? r.error : null} openRemote={remote && /^[0-9a-f-]{36}$/i.test(remote) ? remote : null} />
    </>
  );
}
