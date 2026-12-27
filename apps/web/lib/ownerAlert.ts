import "server-only";
import { adminClient, serviceRoleConfigured } from "@/lib/supabase/admin";
import { deliver, later, pushClip, recipients } from "@/lib/pushEvents";
import { emailConfigured, sendNotice } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";

/**
 * Owner alert (0258, the add-on `owner-alert`): the owner is away, a bill is cancelled — their phone says so at once. The database raises
 * the line (`_owner_alert()` on the audit trail, and the Security Guard's own); this carries it out: a push to the phones that have it
 * on, else one email to the owner's confirmed address. It runs after the answer has gone (`later`), so no till waits for it, and a
 * failure here never fails the bill.
 *
 * Asked from the actions that void, discount, refund, cancel and move cash, and from /api/version for what arrived another way (work done
 * offline and sent later). `owner_alerts_claim` hands each line out once. Off, one cheap read: nothing is claimed.
 */
export const MAILS_A_DAY = 30;   // Gmail gives ~500 a day for every property's codes together; the bell and the list still have every line

export type Told = { id: number; restaurant_id: string; kind: string; severity: string; title: string; detail: Record<string, unknown> | null; at: string; property: string; mails: number };
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
/** "By Ravi · wrong table · 9:40 pm" */
export const underline = (a: Pick<Told, "detail" | "at">) => [a.detail?.by ? `By ${String(a.detail.by)}` : "", typeof a.detail?.reason === "string" ? a.detail.reason : "", clock(a.at)].filter(Boolean).join(" · ");

/** One email for everything one property has to say this minute. */
export function noticeOf(rows: Told[]): { subject: string; heading: string; lines: [string, string][] } {
  const one = rows.length === 1;
  return { subject: `${one ? pushClip(rows[0].title, 90) : `${rows.length} things to look at`} — ${pushClip(rows[0].property, 40)}`, heading: one ? "Something to look at" : `${rows.length} things to look at`, lines: rows.map((a) => [a.title, underline(a)]) };
}

export async function tellOwner(rid: string | null = null): Promise<{ claimed: number; woken: number; mailed: number }> {
  const out = { claimed: 0, woken: 0, mailed: 0 };
  if (!serviceRoleConfigured()) return out;
  const db = adminClient();
  const { data } = await db.rpc("owner_alerts_claim", { p_rid: rid });
  const rows = (data ?? []) as Told[]; out.claimed = rows.length;
  for (const id of new Set(rows.map((r) => r.restaurant_id))) {
    const mine = rows.filter((r) => r.restaurant_id === id);
    const [people, { data: owners }] = await Promise.all([recipients(id, "security"),
      db.from("profiles").select("id, contact_email, contact_verified_at").eq("restaurant_id", id).eq("role", "owner").eq("is_active", true)]);
    const own = (owners ?? []) as { id: string; contact_email: string | null; contact_verified_at: string | null }[]; const ownIds = own.map((o) => o.id);
    let reached = 0;
    for (const a of mine) {
      const line = { kind: "security" as const, title: pushClip(a.title, 80), body: underline(a), url: "/security", tag: `security:${a.id}`, dedupe: `security:${a.id}` };
      const o = await deliver(ownIds, id, line); reached += o.woken;
      const m = await deliver(people.filter((p) => !ownIds.includes(p)), id, line);
      out.woken += o.woken + m.woken;
    }
    if (reached || !emailConfigured() || mine[0].mails > MAILS_A_DAY) continue;
    const n = noticeOf(mine);
    // the confirmed address only: these are the property's money figures
    for (const o of own) if (o.contact_email && o.contact_verified_at && (await sendNotice(o.contact_email, { ...n, property: mine[0].property, path: "/security" })).ok) out.mailed++;
  }
  return out;
}

/** After an action that may have raised a line: say it once the answer has gone. */
export function tellOwnerSoon() {
  later(async () => {
    const s = await createClient(); const { data } = await s.rpc("auth_restaurant_id");
    if (typeof data === "string") await tellOwner(data);
  });
}
let asked = 0;
/** From /api/version: every property's, at most once a minute per server. */
export async function sweepOwner(now = Date.now()) { if (now - asked < 60_000) return; asked = now; await tellOwner(); }
