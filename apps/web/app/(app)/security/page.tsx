import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { PageHeader } from "@/components/shell/PageHeader";
import { SecurityList, type Alert } from "@/components/security/SecurityList";
export const metadata = { title: "Security" };
export const dynamic = "force-dynamic";

/** The Security Guard's alerts for this property (0203) — the owner's and managers'. RLS hands them only their own. */
export default async function SecurityPage() {
  const session = await requireSession();
  if (!["owner", "manager"].includes(session.profile.role)) redirect("/dashboard");
  const s = await createClient();
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const { data } = await s.from("security_alerts").select("id, restaurant_id, kind, severity, title, detail, at, seen_at")
    .eq("restaurant_id", session.profile.restaurant_id).gte("at", since).order("at", { ascending: false }).limit(200);
  return (
    <>
      <PageHeader eyebrow="Security Guard" title="Security" sub="Watched all the time" />
      <SecurityList alerts={(data ?? []) as Alert[]} />
    </>
  );
}
