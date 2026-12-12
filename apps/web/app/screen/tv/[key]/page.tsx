import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import type { SignFeed } from "@/lib/signage";
import { SignagePlayer } from "./SignagePlayer";

export const dynamic = "force-dynamic";
export const metadata = { title: "TV", robots: { index: false, follow: false } };

/** A signage TV (Settings → TV signage, 0218): the property's pictures and videos, full screen, in a loop. The key in
 *  the link is the only thing that opens it; a new link in Settings switches the old one off. */
export default async function SignageTvPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[0-9a-f]{16,64}$/.test(key)) notFound();
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await anon.rpc("signage_feed", { p_key: key, p_have: null });
  if (error || !data || (data as { same?: boolean }).same) notFound();
  return <SignagePlayer k={key} initial={data as SignFeed} storage={process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""} />;
}
