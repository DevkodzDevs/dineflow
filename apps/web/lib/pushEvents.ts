import "server-only";
import { after } from "next/server";
import { modulesFor } from "@dineflow/shared";
import { adminClient, serviceRoleConfigured } from "@/lib/supabase/admin";
import { afterOutcome, configured, sendPush } from "@/lib/webpush";
import { KINDS, kindsFor, type NotifyKind } from "@/lib/notify";

/**
 * Which events reach a closed app, and to whom (2026-12-17, decisions.md). The same events and the same visibility rules as the
 * bell (lib/notify.ts `kindsFor`): a person is pushed about a kind only if the bell would offer it to them, i.e. they hold the
 * section (or the team) it belongs to. Every event is sent from the server path that already creates it, after the write
 * succeeded, never blocking and never failing the user's action (`after()` at the call site, and nothing here throws).
 *
 * One line per event per device (`push_inbox`, unique on device + dedupe): a repeated call, a retried webhook or a second
 * tab asking again pushes nobody twice. The push itself carries no words — the service worker asks `/api/push/latest`.
 */

export type PushKind = NotifyKind | "test";
export type PushLine = { kind: PushKind; title: string; body: string; url: string; tag: string; dedupe: string };

const clip = (s: unknown, n: number) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
export const pushClip = clip;
/** the screen a kind opens — the bell's own list */
export const hrefOf = (kind: NotifyKind) => KINDS.find((k) => k.kind === kind)?.href ?? "/dashboard";

/** How long a line is worth delivering: a chat message or a table's order is stale in an hour, a security alert is not. */
export const ttlFor = (kind: PushKind) => (kind === "security" ? 6 * 3600 : kind === "test" ? 300 : 3600);

type Person = { id: string; role: string; department?: string | null; position?: string | null; allowed_modules?: string[] | null; is_active?: boolean | null };
type Property = { property_type: string; enabled_modules?: string[] | null };

/** Would the bell offer this kind to this person? (the layout's modules, then kindsFor; the security rule is the Notifier's) */
export function hears(kind: NotifyKind, p: Person, prop: Property): boolean {
  if (p.is_active === false) return false;
  if (kind === "security") return p.role === "owner" || p.role === "manager";
  const mods = modulesFor(prop.property_type as never, p.role as never, prop.enabled_modules ?? null, p.allowed_modules ?? null);
  return kindsFor(mods, p.role, p.department ?? null, p.position ?? null).includes(kind);
}

/** Everyone at this property who hears `kind` (never `except`). Empty on any error. */
export async function recipients(rid: string, kind: NotifyKind, except: string[] = []): Promise<string[]> {
  try {
    const db = adminClient();
    const [prop, people] = await Promise.all([
      db.from("restaurants").select("property_type, enabled_modules").eq("id", rid).maybeSingle(),
      db.from("profiles").select("id, role, department, position, allowed_modules, is_active").eq("restaurant_id", rid),
    ]);
    if (!prop.data || !people.data) return [];
    return (people.data as Person[]).filter((p) => !except.includes(p.id) && hears(kind, p, prop.data as Property)).map((p) => p.id);
  } catch { return []; }
}

type SubRow = { id: string; user_id: string; endpoint: string; fail_count: number; muted: string[] | null };

/**
 * Write the line for each of these people's devices and wake the ones that did not have it yet. A device that switched this kind
 * off ("Alert me about") is skipped; a test is never muted. Returns how many devices were woken. Off (0, no error) when Web
 * Push is not configured or the server has no service-role key.
 */
export async function deliver(userIds: string[], rid: string | null, line: PushLine): Promise<{ devices: number; woken: number }> {
  const none = { devices: 0, woken: 0 };
  if (!userIds.length || !configured() || !serviceRoleConfigured()) return none;
  try {
    const db = adminClient();
    const { data } = await db.from("push_subscriptions").select("id, user_id, endpoint, fail_count, muted").in("user_id", userIds);
    const subs = ((data ?? []) as SubRow[]).filter((s) => line.kind === "test" || !(s.muted ?? []).includes(line.kind));
    if (!subs.length) return none;
    const rows = subs.map((s) => ({ sub_id: s.id, user_id: s.user_id, restaurant_id: rid, kind: line.kind, title: clip(line.title, 90), body: clip(line.body, 200), url: line.url, tag: line.tag, dedupe: line.dedupe }));
    // ignore-duplicates answers only the rows it really inserted: a device that already has this event is not woken again
    const fresh = await db.from("push_inbox").upsert(rows, { onConflict: "sub_id,dedupe", ignoreDuplicates: true }).select("sub_id");
    if (fresh.error) return { devices: subs.length, woken: 0 };
    const isNew = new Set((fresh.data ?? []).map((r: { sub_id: string }) => r.sub_id));
    const go = subs.filter((s) => isNew.has(s.id));
    let woken = 0;
    await Promise.all(go.map(async (s) => {
      const r = await sendPush({ endpoint: s.endpoint }, { ttl: ttlFor(line.kind), urgency: "high" });
      const a = afterOutcome(r.outcome, s.fail_count);
      if (a.ok) woken++;
      try {
        if (a.delete) await db.from("push_subscriptions").delete().eq("id", s.id);
        else await db.from("push_subscriptions").update(a.ok ? { last_ok_at: new Date().toISOString(), fail_count: 0 } : { fail_count: a.failCount }).eq("id", s.id);
      } catch { /* the counters are not worth failing for */ }
    }));
    return { devices: subs.length, woken };
  } catch { return none; }
}

/** Run a push after the response has gone (Vercel keeps the function alive for it); outside a request, just start it. Never throws. */
export function later(fn: () => Promise<unknown>) {
  const run = async () => { try { await fn(); } catch { /* a push never fails what it is about */ } };
  try { after(run); } catch { void run(); }
}

/* ── the events ─────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** A chat message just sent: to its one recipient. The caller has already proved the message is theirs and recent. */
export async function pushChat(m: { id: string; rid: string; fromId: string; toId: string; fromName: string; body: string }) {
  return deliver([m.toId], m.rid, { kind: "chat", title: clip(m.fromName, 60) || "New message", body: clip(m.body, 140), url: `/chat?with=${m.fromId}`, tag: `chat:${m.id}`, dedupe: `chat:${m.id}` });
}
/** An announcement: everyone at the property but its author. */
export async function pushAnnounce(a: { id: string; rid: string; authorId: string; authorName: string; body: string }) {
  const to = await recipients(a.rid, "announce", [a.authorId]);
  return deliver(to, a.rid, { kind: "announce", title: `Announcement · ${clip(a.authorName, 40) || "the management"}`, body: clip(a.body, 200), url: "/chat?with=news", tag: `announce:${a.id}`, dedupe: `announce:${a.id}` });
}

type Online = { id: string; restaurant_id: string; display_id: string | null; customer_name: string | null; gross: number | null; table_id: string | null; order_id: string | null; status: string | null; pay_status: string | null };
/**
 * A new online order (the storefront, a partner's webhook) or a table's QR order. A table's order is a call card for whoever
 * hears calls (Orders), the rest go to whoever hears online orders — the Notifier's own split. A prepaid order still
 * waiting for its money is not an order yet and is not pushed.
 */
export async function pushOnlineOrder(orderId: string) {
  if (!configured() || !serviceRoleConfigured() || !orderId) return;
  try {
    const db = adminClient();
    const { data } = await db.from("online_orders").select("id, restaurant_id, display_id, customer_name, gross, table_id, order_id, status, pay_status").eq("id", orderId).maybeSingle();
    const o = data as Online | null;
    if (!o || o.pay_status === "pending" || o.status === "rejected" || o.status === "cancelled") return;
    const money = Number(o.gross) ? `₹${Math.round(Number(o.gross)).toLocaleString("en-IN")}` : "";
    if (o.table_id) {
      const t = await db.from("dining_tables").select("name").eq("id", o.table_id).maybeSingle();
      const name = (t.data as { name?: string } | null)?.name || "A table";
      const to = await recipients(o.restaurant_id, "call");
      await deliver(to, o.restaurant_id, { kind: "call", title: `${clip(name, 40)} placed an order`, body: [money, "accept to send"].filter(Boolean).join(" · "), url: hrefOf("call"), tag: `call:${o.id}`, dedupe: `online:${o.id}` });
      return;
    }
    const to = await recipients(o.restaurant_id, "online");
    await deliver(to, o.restaurant_id, { kind: "online", title: `New online order${o.display_id ? ` #${clip(o.display_id, 20)}` : ""}`, body: [clip(o.customer_name, 40), money].filter(Boolean).join(" · ") || "Open to accept it", url: hrefOf("online"), tag: `online:${o.id}`, dedupe: `online:${o.id}` });
  } catch { /* never fails the order */ }
}

/** A table booked from the storefront. */
export async function pushReservation(id: string) {
  if (!configured() || !serviceRoleConfigured() || !id) return;
  try {
    const db = adminClient();
    const { data } = await db.from("reservations").select("id, restaurant_id, guest_name, party_size, on_date, at_time, created_at").eq("id", id).maybeSingle();
    const r = data as { id: string; restaurant_id: string; guest_name: string | null; party_size: number | null; on_date: string; at_time: string; created_at: string } | null;
    if (!r || Date.now() - new Date(r.created_at).getTime() > 15 * 60000) return;   // an old row is not news
    const when = `${new Date(`${r.on_date.slice(0, 10)}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} ${String(r.at_time).slice(0, 5)}`;
    const to = await recipients(r.restaurant_id, "reservation");
    await deliver(to, r.restaurant_id, { kind: "reservation", title: "New table booking", body: [clip(r.guest_name, 40), r.party_size ? `${r.party_size} people` : "", when].filter(Boolean).join(" · "), url: hrefOf("reservation"), tag: `reservation:${r.id}`, dedupe: `reservation:${r.id}` });
  } catch { /* never fails the booking */ }
}

/** A room booked on the property's website or arriving from an OTA. */
export async function pushRoomBooking(id: string) {
  if (!configured() || !serviceRoleConfigured() || !id) return;
  try {
    const db = adminClient();
    const { data } = await db.from("bookings").select("id, restaurant_id, booking_no, adults, children, check_in, source, is_block, created_at").eq("id", id).maybeSingle();
    const b = data as { id: string; restaurant_id: string; booking_no: string | number | null; adults: number | null; children: number | null; check_in: string | null; source: string | null; is_block: boolean | null; created_at: string } | null;
    if (!b || b.is_block || Date.now() - new Date(b.created_at).getTime() > 15 * 60000) return;
    const guests = Number(b.adults ?? 0) + Number(b.children ?? 0) || 1;
    const arrives = b.check_in ? `arrives ${new Date(`${b.check_in.slice(0, 10)}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}` : "";
    const to = await recipients(b.restaurant_id, "booking");
    await deliver(to, b.restaurant_id, { kind: "booking", title: `New room booking${b.booking_no ? ` #${b.booking_no}` : ""}`, body: [`${guests} guest${guests === 1 ? "" : "s"}`, arrives, String(b.source ?? "").replace("_", " ")].filter(Boolean).join(" · "), url: hrefOf("booking"), tag: `booking:${b.id}`, dedupe: `booking:${b.id}` });
  } catch { /* never fails the booking */ }
}

/* ── Security Guard (0203) ──────────────────────────────────────────────────────────────────────────────────────────── */
/* The alerts are raised by database triggers — there is no server code path at the moment one is written. So this reads the
   newest ones and pushes any a device has not had (the inbox's unique line makes a second read harmless). It runs after a
   failed sign-in, from /api/version (every open screen asks every 5 minutes) and by hand — never more than once a minute per
   server instance. Master control's own alerts (no property) stay in the bell. */
let sweptAt = 0;
const swept = new Set<number>();   // alerts this instance already pushed (the inbox would refuse a second line anyway; this saves the queries)
export async function sweepSecurity(opts: { force?: boolean; now?: number } = {}): Promise<number> {
  const now = opts.now ?? Date.now();
  if (!opts.force && now - sweptAt < 60_000) return 0;
  sweptAt = now;
  if (!configured() || !serviceRoleConfigured()) return 0;
  try {
    const db = adminClient();
    const { data } = await db.from("security_alerts").select("id, restaurant_id, kind, severity, title").not("restaurant_id", "is", null).gte("at", new Date(now - 30 * 60000).toISOString()).order("id", { ascending: false }).limit(10);
    let sent = 0;
    for (const a of (data ?? []) as { id: number; restaurant_id: string; severity: string; title: string }[]) {
      if (swept.has(a.id)) continue;
      swept.add(a.id); if (swept.size > 200) swept.delete(swept.values().next().value as number);
      const to = await recipients(a.restaurant_id, "security");
      const r = await deliver(to, a.restaurant_id, { kind: "security", title: clip(a.title, 80) || "Security alert", body: a.severity === "high" ? "Urgent — open the Audit trail" : "Open the Audit trail", url: hrefOf("security"), tag: `security:${a.id}`, dedupe: `security:${a.id}` });
      sent += r.woken;
    }
    return sent;
  } catch { return 0; }
}
