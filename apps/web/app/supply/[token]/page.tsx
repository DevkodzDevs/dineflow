import { notFound } from "next/navigation";
import { adminClient, serviceRoleConfigured } from "@/lib/supabase/admin";
import { SupplyClient, type Supply } from "./SupplyClient";
export const dynamic = "force-dynamic";
export const metadata = { title: "Order", robots: { index: false, follow: false } };

/**
 * The page a supplier opens from the order on WhatsApp (2026-12-27, Smart Pantry step 5). No login: the random id in the link is
 * the key, and it shows that one order only (0253). Read with the service role, because the public key cannot call supply_view.
 */
export default async function SupplyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token) || !serviceRoleConfigured()) notFound();
  const { data, error } = await adminClient().rpc("supply_view", { p_link: token });
  if (error) { console.error("[supply]", error.code, error.message.slice(0, 200)); throw new Error("supply_view"); }
  if (!data) notFound();
  /* what the property last paid is not the supplier's to see: another one may have given that price */
  const o = data as Omit<Supply, "lines"> & { lines: (Supply["lines"][number] & { cost?: number })[] };
  return <SupplyClient token={token} order={{ ...o, lines: o.lines.map(({ cost: _paid, ...l }) => { void _paid; return l; }) }} />;
}
