import { staffContacts, type Contact } from "@/lib/staffContacts";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireSession, featureOn } from "@/lib/auth";
import { PageHeader } from "@/components/shell/PageHeader";
import { SecurityList, type Alert } from "@/components/security/SecurityList";
import { AlertLimits } from "@/components/security/AlertLimits";
import { LIMIT_DEFAULTS, type Limits } from "@/lib/alertLimits";
import { configured } from "@/lib/webpush";
import { emailConfigured } from "@/lib/email";
export const metadata = { title: "Security" };
export const dynamic = "force-dynamic";

/** The Security Guard's alerts for this property (0203) — the owner's and managers'. RLS hands them only their own. */
export default async function SecurityPage() {
  const session = await requireSession();
  if (!["owner", "manager"].includes(session.profile.role)) redirect("/dashboard");
  const s = await createClient();
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const own = featureOn(session, "owner-alert");
  const [{ data }, { data: lim }, { data: boss }, known] = await Promise.all([s.from("security_alerts").select("id, restaurant_id, kind, severity, title, detail, at, seen_at")
    .eq("restaurant_id", session.profile.restaurant_id).gte("at", since).order("at", { ascending: false }).limit(200),
    own ? s.from("alert_limits").select("bill_void, order_cancel, discount_pct, refund, cash_short, cash_out").maybeSingle() : { data: null },
    own ? s.from("profiles").select("id").eq("restaurant_id", session.profile.restaurant_id).eq("role", "owner").eq("is_active", true).limit(1).maybeSingle() : { data: null },
    own ? staffContacts(s) : new Map<string, Contact>()]);
  const me = known.get((boss?.id as string | undefined) ?? "");
  // where it goes, said plainly: a phone with alerts on, else the owner's confirmed email (lib/ownerAlert.ts)
  const mail = emailConfigured() && !!me?.contact_email && !!me.contact_verified_at;
  const goes = configured() ? (mail ? "To the owner's phone, or email" : "To the owner's phone") : mail ? "To the owner's email" : "Confirm the owner's email in My profile";
  return (
    <>
      <PageHeader eyebrow="Security Guard" title="Security" sub="Watched all the time" />
      {own && <AlertLimits limits={{ ...LIMIT_DEFAULTS, ...((lim ?? {}) as Partial<Limits>) }} may={session.profile.role === "owner"} goes={goes} />}
      <SecurityList alerts={(data ?? []) as Alert[]} />
    </>
  );
}
