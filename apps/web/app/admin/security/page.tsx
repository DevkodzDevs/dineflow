import { createClient } from "@/lib/supabase/server";
import { SecurityList, type Alert } from "@/components/security/SecurityList";
export const metadata = { title: "Security · Master control" };
export const dynamic = "force-dynamic";

/** Every Security Guard alert on the platform (0203) — the master's: new master logins, new backup nodes, failed sign-ins from
 *  one address, and each property's own. Master control's layout already refuses anyone else; RLS does too. */
export default async function AdminSecurityPage() {
  const s = await createClient();
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const { data } = await s.from("security_alerts").select("id, restaurant_id, kind, severity, title, detail, at, seen_at, restaurants(name)")
    .gte("at", since).order("at", { ascending: false }).limit(300);
  const alerts = ((data ?? []) as unknown as (Alert & { restaurants: { name: string } | null })[]).map((a) => ({ ...a, property: a.restaurants?.name ?? null }));
  return (
    <div className="space-y-4">
      <div><div className="eyebrow">Security Guard</div><h1 className="text-[34px] md:text-[44px] mt-1">Security</h1></div>
      <SecurityList alerts={alerts} showProperty />
    </div>
  );
}
