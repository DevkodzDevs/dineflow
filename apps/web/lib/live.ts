import { holds, tableMark, type BookedRow, type QueuedRow } from "@/lib/floor";
import { orderState, isLate, type Svc } from "@/lib/service";

/**
 * Live (0259): the sums behind the page — no database, no clock of its own, so they are tested (live.test.ts).
 * A table reads here exactly as it reads on Orders: the same rule (lib/floor.ts, lib/service.ts) and the same colours (`.st-*`).
 */
export type Line = { status: string; created_at?: string | null };
export type Order = { id: string; order_no: number; type: string; table_id: string | null; created_at: string; bills: { status: string }[] | null; order_items: Line[] | null };
export type Table = { id: string; name: string; zone: string | null; status: string; capacity?: number };
export type Tile = { id: string; name: string; zone: string; svc: Svc; late: boolean; mins: number | null; order: string | null };

const minsSince = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));

export function tiles(f: { tables: Table[]; orders: Order[]; cleans: { table_id: string }[]; booked: BookedRow[]; queued: QueuedRow[]; merged: Record<string, string[]> }, lateAt: number, now: number): Tile[] {
  const at = new Map(f.orders.filter((o) => o.table_id).map((o) => [o.table_id as string, o]));
  const dirty = new Set(f.cleans.map((c) => c.table_id)); const held = holds(f.booked, f.queued, now);
  for (const o of f.orders) for (const t of f.merged[o.id] ?? []) if (!at.has(t) && !dirty.has(t)) at.set(t, o);
  return f.tables.map((t) => {
    const o = at.get(t.id); const base = { id: t.id, name: t.name, zone: t.zone || "Tables" };
    if (o) return { ...base, svc: orderState(o.order_items ?? [], (o.bills ?? []).some((b) => b.status === "unpaid")), late: isLate(o.order_items ?? [], lateAt, o.created_at, now), mins: minsSince(o.created_at, now), order: o.id };
    const m = tableMark(t.status, dirty.has(t.id), held.has(t.id));
    return { ...base, svc: m === "seated" ? "eat" as const : m === "reserved" ? "hold" as const : m, late: false, mins: null, order: null };
  });
}

/** The kitchen in four numbers: dishes waiting, cooking, at the pass, and how many of those not done are late. */
export function kitchen(orders: Order[], lateAt: number, now: number): { waiting: number; cooking: number; ready: number; late: number } {
  const k = { waiting: 0, cooking: 0, ready: 0, late: 0 };
  for (const o of orders) for (const i of o.order_items ?? []) {
    if (i.status === "pending") k.waiting++; else if (i.status === "preparing") k.cooking++; else if (i.status === "ready") k.ready++; else continue;
    if (isLate([i], lateAt, o.created_at, now)) k.late++;
  }
  return k;
}

/* ── a room's colour ── the words Rooms uses, in the floor's colours */
export type Room = { id: string; number: string; floor: number | null; status: string; condition: string | null; coming: boolean };
export type RoomState = "ready" | "guest" | "coming" | "clean" | "closed";
export const roomState = (r: Room): RoomState => r.status === "occupied" ? "guest" : r.status === "maintenance" ? "closed" : r.status === "cleaning" || ((r.condition === "dirty" || r.condition === "pickup") && r.status !== "occupied") ? "clean" : r.status === "reserved" || r.coming ? "coming" : "ready";
export const ROOM_LOOK: Record<RoomState, { word: string; cls: string }> = {
  ready: { word: "Ready", cls: "st-free" }, guest: { word: "Guest", cls: "st-eat" }, coming: { word: "Arriving", cls: "st-hold" }, clean: { word: "To clean", cls: "st-clean" }, closed: { word: "Closed", cls: "st-late" } };

/* ── today, as an estimate ── */
export type Usual = { days: number; same: boolean; spread: number; money: number[] };
export const MIN_DAYS = 3;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
/** Minutes since midnight in India. */
export const istMinute = (now: number) => { const d = new Date(now + 5.5 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
/** How much of an hourly list falls between a minute of the day and midnight. */
const restOf = (h: number[], min: number) => { const at = Math.floor(min / 60); return h.slice(at + 1).reduce((a, b) => a + Number(b), 0) + Number(h[at] ?? 0) * (1 - (min % 60) / 60); };
const neat = (n: number) => { const s = n >= 10000 ? 500 : n >= 1000 ? 100 : 10; return Math.round(n / s) * s; };

export type Forecast = { low: number; high: number; mid: number; pace: number; done: boolean };
/**
 * What today will come to: the bills so far, and the rest of a normal day like this one, moved by how today is going. How today is going
 * counts for little at breakfast and fully at night (weighted by how much of the day is behind us), and never by more than half or double.
 * Null until there are three days to learn from.
 */
export function forecast(sofar: number, u: Usual | null, now: number): Forecast | null {
  if (!u || u.days < MIN_DAYS) return null;
  const total = u.money.reduce((a, b) => a + Number(b), 0); if (!(total > 0)) return null;
  const rest = restOf(u.money, istMinute(now)), past = total - rest, share = past / total;
  const ratio = past > 0 ? clamp(sofar / past, 0.5, 2) : 1;
  const left = rest * (1 + (ratio - 1) * share), band = left * clamp(Number(u.spread) || 0, 0.1, 0.5);
  const lo = Math.max(sofar, neat(sofar + left - band)), hi = Math.max(lo, neat(sofar + left + band));
  return { low: lo, high: hi, mid: Math.max(sofar, neat(sofar + left)), pace: Math.round((ratio - 1) * 100 * share), done: rest < total * 0.02 };
}

export type Dish = { id: string; name: string; left: number | null; h: Record<string, number> | null };
export type SellOut = { id: string; name: string; left: number; at: number | null };
/** The dishes that will run out today, soonest first: what is left, walked through the hours at the rate this dish usually sells. `at` = minutes since midnight; null = out now. */
export function sellOut(dishes: Dish[], days: number, now: number, pace = 0, max = 4): SellOut[] {
  if (days < MIN_DAYS) return [];
  const min = istMinute(now), k = 1 + clamp(pace, -50, 100) / 100; const out: SellOut[] = [];
  for (const d of dishes) {
    if (d.left == null) continue;
    if (d.left <= 0) { out.push({ id: d.id, name: d.name, left: 0, at: null }); continue; }
    let left = d.left;
    for (let h = Math.floor(min / 60); h < 24; h++) {
      const from = h === Math.floor(min / 60) ? min % 60 : 0, rate = (Number(d.h?.[h]) || 0) * k, sells = rate * (1 - from / 60);
      if (sells > 0 && sells >= left) { out.push({ id: d.id, name: d.name, left: d.left, at: Math.min(1439, Math.round(h * 60 + from + (left / rate) * 60)) }); break; }
      left -= sells;
    }
  }
  return out.sort((a, b) => (a.at ?? -1) - (b.at ?? -1)).slice(0, max);
}
/** 1170 → "7:30 pm" */
export const hm = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "am" : "pm"}`;

/* ── get ready ── */
export type Step = { ref: string; kind: "kitchen" | "table" | "room"; title: string; at: string; due: string; party: number | null; guest: string | null };
/** now: start it · soon: within the hour · later */
export const stepWhen = (s: Pick<Step, "at">, now: number): "now" | "soon" | "later" => { const m = (new Date(s.at).getTime() - now) / 60000; return m <= 0 ? "now" : m <= 60 ? "soon" : "later"; };
