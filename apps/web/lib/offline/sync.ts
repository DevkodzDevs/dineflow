"use client";
import { getClient } from "@/lib/supabase/lazy";
import { allJobs, delJob, putJob, metaSet, type Job, type JobKind } from "./db";
import { balanceDue } from "@dineflow/shared";
import { reach, isSkewError } from "@/lib/reach";
import { isDown, answerError, inTime, NO_SERVER } from "./down";
import { isWorkLocked } from "@/lib/workLock";

type State = { online: boolean; why?: "line" | "server" | null; pending: number; held: number; syncing: boolean; lastError: string | null; lastSyncAt: number | null; justSynced: number };
type Listener = (s: State) => void;
const listeners = new Set<Listener>();
let state: State = { online: true, pending: 0, held: 0, syncing: false, lastError: null, lastSyncAt: null, justSynced: 0 };
const emit = () => listeners.forEach((l) => l(state));
export const subscribe = (l: Listener) => { listeners.add(l); l(state); return () => listeners.delete(l); };
const set = (p: Partial<State>) => { state = { ...state, ...p }; emit(); };

/** Anything queued shows on screen straight away; these listeners let a screen paint its own optimistic row. */
type QueueListener = (jobs: Job[]) => void;
const qls = new Set<QueueListener>();
export const onQueue = (l: QueueListener) => { qls.add(l); void allJobs().then(l); return () => qls.delete(l); };
// "pending" is what the outbox is still working on; anything held is waiting on a person instead
const pushQueue = async () => { const j = await allJobs(); set({ pending: j.filter((x) => !x.held).length, held: j.filter((x) => x.held).length }); qls.forEach((l) => l(j)); };

/** The jobs the outbox has stopped trying on its own, newest first. */
export const heldJobs = async (): Promise<Job[]> => (await allJobs()).filter((j) => j.held).sort((a, b) => (b.heldAt ?? 0) - (a.heldAt ?? 0));

/** Put a held job back in the queue and try it straight away. */
export async function retryJob(id: string) {
  const j = (await allJobs()).find((x) => x.id === id); if (!j) return;
  await putJob({ ...j, held: false, heldAt: undefined, tries: 0, nextTry: undefined });
  await pushQueue(); set({ lastError: null }); void flush();
}
/** Throw a held job away. Only ever a person's decision, never the outbox's. */
export async function discardJob(id: string) { await delJob(id); await pushQueue(); }

/** Queue a write. Returns at once — the person keeps working whether or not there is a connection. */
/** The outlet this device is working in (set by OfflineProvider from the session). A queued write carries it, and is
 *  sent only while the device is in that outlet again — never into the outlet it happens to be in when the line returns. */
let currentOutlet: string | null = null;
export const setOfflineOutlet = (id: string | null) => { currentOutlet = id; };
export async function enqueue(kind: JobKind, args: Record<string, unknown>, label: string, show?: unknown) {
  const job: Job = { id: crypto.randomUUID(), kind, args, at: Date.now(), tries: 0, label, outlet: currentOutlet ?? undefined, ...(show === undefined ? {} : { show }) };
  await putJob(job); await pushQueue(); void flush();
  return job.id;
}

/** A write that never reached the server — no answer at all (Wi-Fi with no internet, the line dropped mid-tap) — as opposed
 *  to the server answering "no". Chrome says "Failed to fetch", Safari "Load failed", Firefox "NetworkError…". */
export const isNetworkError = (e: unknown) => {
  const m = String((e as { message?: string } | null)?.message ?? e ?? "");
  return (e instanceof TypeError && !/is not a function|cannot read|undefined|null/i.test(m)) ||
    /failed to fetch|load failed|networkerror|network request failed|fetch failed|internet connection appears to be offline|err_internet_disconnected|err_network/i.test(m);
};
/** The browser can say "online" while nothing gets through (2026-11-03, the owner: "work perfectly when the internet is
 *  disconnected"). A send that got no answer marks the app offline; the 15 s probe of /api/health brings it back. */
export const markUnreachable = (why: "line" | "server" = "line") => { if (state.online || state.why !== why) set({ online: false, why }); tellWorker("down"); };
/** The worker serves the device's copy of a page at once while the server is down (sw.js), and asks the server again once
 *  the app says it is back (2026-12-20). */
export const tellWorker = (m: "down" | "up") => { try { navigator.serviceWorker?.controller?.postMessage({ df: m }); } catch { /* no worker */ } };
/** Is the server or its database down right now? `/api/health?deep=1` answers 503 when the database does not answer; no
 *  answer at all is the line. Asked only after a failure that does not say which it was. */
export async function serverDown(): Promise<"line" | "server" | null> {
  try { const r = await inTime(fetch("/api/health?deep=1", { cache: "no-store" }), 6000); return r.ok ? null : "server"; }
  catch (e) { return isNetworkError(e) ? "line" : "server"; }
}
/** How long a write that can be kept waits for the server before it is kept instead (a database that hangs). */
const SEND_WAIT = 15000;
/** …and a write that needs the server (it may be slow on purpose — a night audit, the day's sheet). */
const LINE_WAIT = 45000;
/** Why a call failed, when it failed because nothing is there to answer: the line, or the server / database. Null when it is
 *  the server's own answer (a refusal, or a fault in the code — those are the screen's, never kept). */
async function outage(e: unknown, thrown: boolean): Promise<"line" | "server" | null> {
  if (isSkewError(e)) return null;   // a tab older than the build: reload it (reach), never kept
  if (isNetworkError(e)) return "line";
  if (isDown(e)) return "server";
  // a server action that threw: a production build hides its message — ask whether the database is there
  return thrown ? serverDown() : null;
}
/** What a write that needs the server says, by what is missing. */
const noAnswer = (why: "line" | "server" | null | undefined) => ({ error: why === "server" ? NO_SERVER : NO_LINE });
/** Is there a line right now, as the app knows it (the browser's word, and no send left unanswered)? */
export const isOnline = () => state.online && (typeof navigator === "undefined" || navigator.onLine);
/**
 * Send now, or keep it on the device. `send` is the screen's own online call; when the app is offline, or the send gets no
 * answer at all, the write goes to the outbox instead (`queue`) and null comes back — the screen carries on as if it had
 * gone. A refusal from the server (an error answer) is the screen's to show, as before.
 */
export async function sendOrQueue<T>(send: () => Promise<T>, queue: () => Promise<unknown>): Promise<T | null> {
  if (!state.online || (typeof navigator !== "undefined" && !navigator.onLine)) { await queue(); return null; }
  let r: T;
  try { r = await inTime(send(), SEND_WAIT); }
  catch (e) { const why = await outage(e, true); if (!why) throw e; markUnreachable(why); await queue(); return null; }
  // 2026-12-20: the server answered, but its database was not there — kept, exactly as with no line
  const err = answerError(r); if (err && isDown(err)) { markUnreachable("server"); await queue(); return null; }
  return r;
}

/** What a write that needs the line says when there is none. */
export const NO_LINE = "No internet — nothing was saved. This needs the line: try again when you're back online.";
/**
 * Send now, or say plainly that it needs the line — for writes that must not wait on the device (2026-11-30, launch list
 * B6): a check-in, a check-out with its payment, a folio charge, a new booking. Their server calls threw a network error
 * offline, which no handler caught, and the screen fell to the error page. Offline, or with no answer at all, this returns
 * `{ error: NO_LINE }` — the shape every one of those calls already answers with — and nothing is kept or sent later.
 */
export async function lineOnly<T>(send: () => Promise<T>): Promise<T | { error: string }> {
  if (!isOnline()) return noAnswer(state.why);
  let r: T;
  try { r = await inTime(send(), LINE_WAIT); }
  catch (e) { const why = await outage(e, true); if (!why) throw e; markUnreachable(why); return noAnswer(why); }
  const err = answerError(r); if (err && isDown(err)) { markUnreachable("server"); return noAnswer("server"); }
  return r;
}

/**
 * A call that needs the line, made safe for any screen (2026-12-20): offline, or with no answer, it says so (`NO_LINE`) and the
 * app goes offline; a tab older than the build reloads (`reach`); anything else comes back as an answer. Without it a tap on
 * Recall, Cancel or Move with the line gone threw, and the whole screen fell to "Connection lost" mid-service.
 */
export const needsLine = <T,>(send: () => Promise<T>): Promise<T | { error: string }> => reach(() => lineOnly(send));
/**
 * The same, for a handler that sends both kinds — writes kept on the device (the `…Anywhere` helpers, which queue offline and
 * never throw) and writes that need the line (2026-12-20: Housekeeping's, Cleaning's and Work's one `act`). It does not refuse
 * up front, so a kept write still queues; a send that gets no answer says `NO_LINE` and the app goes offline.
 */
export const answered = <T,>(send: Promise<T> | (() => Promise<T>)): Promise<T | { error: string }> => reach(async () => {
  let r: T;
  try { r = await (typeof send === "function" ? send() : send); }
  catch (e) { const why = await outage(e, true); if (!why) throw e; markUnreachable(why); return noAnswer(why); }
  const err = answerError(r); if (err && isDown(err)) { markUnreachable("server"); return noAnswer("server"); }
  return r;
});

/** Payments taken on the device, fitted to what the bill came to on the server. They match unless the order changed between
 *  the provisional bill and the sync; cash given over the total is change, never takings. Short is the caller's to refuse. */
export function fitPayments<P extends { method: string; amount: number }>(pays: P[], total: number): { pays: P[]; short: number } {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  let over = r2(pays.reduce((t, p) => t + Number(p.amount || 0), 0) - total);
  if (over < -0.01) return { pays, short: r2(-over) };
  const out = pays.map((p) => ({ ...p }));
  // cash first (it is change), then whatever else was typed over
  for (const cash of [true, false]) for (let i = out.length - 1; i >= 0 && over > 0.005; i--) {
    if ((out[i].method === "cash") !== cash) continue;
    const cut = Math.min(over, Number(out[i].amount)); out[i].amount = r2(Number(out[i].amount) - cut); over = r2(over - cut);
  }
  return { pays: out.filter((p) => Number(p.amount) > 0), short: 0 };
}
/** The order a job was taken on. An order placed offline has no id yet — only the `client_id` its place_order job carries
 *  (orders.client_id, 0004); once that job has landed, the id is one read away. */
type Db = Awaited<ReturnType<typeof getClient>>;
async function orderOf(s: Db, a: { order_id?: string | null; order_client?: string | null }): Promise<string> {
  if (a.order_id) return a.order_id;
  const { data, error } = await s.from("orders").select("id").eq("client_id", a.order_client as string).limit(1).maybeSingle();
  if (error) throw error;
  if (!data?.id) throw new Error("order not found — the order this belongs to never reached the server");
  return data.id as string;
}
/** The order placed offline that a later job hangs on (more dishes for it, its bill and payment). */
export const waitsOn = (j: Job): string | null => {
  const a = j.args as { add_to_client?: string; order_client?: string };
  return j.kind === "place_order" ? a.add_to_client ?? null : j.kind === "bill_settle" ? a.order_client ?? null : null;
};
/** A check-out waits for that stay's check-in, folio lines and restaurant postings (0243) still on the device (0228): sent first, or held for a person —
 *  never an invoice made without a line the desk typed before it. */
export const blocksCheckOut = (x: Job, booking: string) => (x.kind === "check_in" || x.kind === "folio_charge" || x.kind === "room_post") && (x.args as { booking_id?: string }).booking_id === booking;
/** What a queued change is about (0240): one table booking, or one stay's room. 2026-12-20: and one kitchen ticket, one table,
 *  one housekeeping task, one cleaning job — the moves a screen makes one after another on the same thing. */
const target = (x: Job): string | null => {
  const a = x.args as { id?: string; booking_id?: string; kind?: string; kot?: string };
  switch (x.kind) {
    case "reservation_set": return `res:${a.id}`;
    case "booking_move": return `stay:${a.booking_id}`;
    case "kot_status": case "kot_fire": return `kot:${a.id}`;
    case "item_status": return a.kot ? `kot:${a.kot}` : null;     // a line bump carries its ticket since 2026-12-20
    case "table_status": return `table:${a.id}`;
    // 0250: a shelf counted after the goods came is the count of a shelf with those goods on it
    case "pantry_add": case "pantry_receive": case "stock_count": return "pantry";
    case "hk_status": return `hk:${a.id}`;
    case "clean_take": case "clean_done": return `clean:${a.kind}:${a.id}`;
    default: return null;
  }
};
/** The dishes a line bump moves (an older queued one carries no ticket: its lines are all there is to go by). */
const linesOf = (x: Job): string[] => (x.kind === "item_status" ? ((x.args as { ids?: string[] }).ids ?? []) : []);
/** The order a job adds dishes to, in the floor's words: a server id, or `local:<client id>` for one still on this device. */
const addsTo = (x: Job): string | null => {
  if (x.kind !== "place_order") return null;
  const a = x.args as { add_to?: string; add_to_client?: string };
  return a.add_to ?? (a.add_to_client ? `local:${a.add_to_client}` : null);
};
/** The order a job closes: its bill and payment, or its posting to a stay. */
const closes = (x: Job): string | null => {
  const a = x.args as { order_id?: string; order_client?: string };
  return x.kind === "bill_settle" ? a.order_id ?? (a.order_client ? `local:${a.order_client}` : null) : x.kind === "room_post" ? a.order_id ?? null : null;
};
/** Does `j` wait for `x` (0240)? A later change to the same table booking, or to the same stay's room, waits for the earlier
 *  one still on the device — sent first, or held for a person; never the second before the first. And a check-in waits for
 *  that stay's room move made before it: the guest is checked in to the room they were moved to, not the one first booked.
 *
 *  2026-12-20 (the owner: "check that everything works offline, perfectly"): a job that failed once backs off, and the pass
 *  went on to the jobs after it — so a ticket bumped Preparing then Ready offline could land Ready, then Preparing, and jump
 *  back on the kitchen screen; and a bill paid offline went ahead of the dishes added to that order before it, so the server
 *  billed fewer dishes than the guest paid for and the difference was trimmed off the payment as "change". Now the same
 *  ticket, table, task or cleaning job keeps its order, and a bill or a room posting waits for the dishes added before it. */
export const waitsBehind = (x: Job, j: Job) => {
  const before = x.at < j.at || (x.at === j.at && x.id < j.id);   // a tie broken by id, so two jobs never wait for each other
  if (!before || x.id === j.id) return false;
  const t = target(j);
  if (t && target(x) === t) return true;
  const lj = linesOf(j); if (lj.length && linesOf(x).some((id) => lj.includes(id))) return true;
  const c = closes(j); if (c && addsTo(x) === c) return true;
  const same = (x.args as { booking_id?: string }).booking_id === (j.args as { booking_id?: string }).booking_id;
  if (j.kind === "check_in" && x.kind === "booking_move" && same) return true;
  // 0243: a posting to a stay waits for that stay's check-in made before it — the order goes on a stay that is in
  return j.kind === "room_post" && x.kind === "check_in" && same;
};
/** A job that makes an order on the server named by its client id — the till's order, or a Manual bill (0198/0199). */
export const makesOrder = (x: Job, cid: string) =>
  ((x.kind === "place_order" && !(x.args as { add_to_client?: string }).add_to_client) || x.kind === "manual_order") && (x.args as { client_id?: string }).client_id === cid;

async function run(job: Job) {
  // only reached when there is a queued write to send, which is long after the screen has painted
  const s = await getClient();
  const fail = (e: { message?: string } | null) => { if (e) throw e; };
  switch (job.kind) {
    case "place_order": {
      // the till queues the order as it would send it online: customer_name / customer_phone, and a delivery address
      const a = job.args as Record<string, never>;
      // 2026-11-22: more dishes for an order that was itself placed offline — it has an id by now (flush sends its order first)
      if (a.add_to_client) { fail((await s.rpc("order_add_items", { p_order_id: await orderOf(s, { order_client: a.add_to_client }), p_items: a.items, p_note: a.note, p_client_id: a.client_id, p_placed_at: a.placed_at })).error); break; }
      // 0165: Add items on an open order — a new kitchen ticket on it; client_id makes a replay a no-op
      if (a.add_to) { fail((await s.rpc("order_add_items", { p_order_id: a.add_to, p_items: a.items, p_note: a.note, p_client_id: a.client_id, p_placed_at: a.placed_at })).error); break; }
      const { data: id, error } = await s.rpc("place_order", { p_table_id: a.table_id, p_type: a.type, p_items: a.items, p_customer: a.customer ?? { name: a.customer_name ?? null, phone: a.customer_phone ?? null }, p_note: a.note, p_client_id: a.client_id, p_placed_at: a.placed_at, p_promise: a.promise ?? false });
      fail(error);
      // the order is in; an address that does not save must not send the order a second time (client_id would refuse it anyway)
      if (a.delivery_address && id) await s.rpc("order_delivery", { p_order: id, p_address: a.delivery_address });
      break;
    }
    case "generate_bill": { const a = job.args as Record<string, never>; fail((await s.rpc("generate_bill", { p_order_id: a.order_id, p_discount_pct: a.disc_pct, p_discount_amount: a.disc_amt })).error); break; }
    /* 2026-11-22, offline Step 2 — a bill raised and paid with no line. The device showed a provisional bill (computeBill, no
       number); here the server raises the real one, so **the bill takes its number in the sequence when it syncs** (the owner's
       rule: GST wants an unbroken run) — then the payment taken at the table settles it. Replay-safe at every step: a bill the
       order already has is used, a paid one ends the job, settle_bill carries the client id. If the server's total is more
       than what was taken (a dish added from another device, a price changed), the bill stays unpaid and the job is held
       with the difference — never settled short, never quietly topped up. */
    case "bill_settle": {
      const a = job.args as { order_id?: string; order_client?: string; disc_pct?: number; disc_amt?: number; service_on?: boolean; payments: { method: string; amount: number; ref?: string | null }[]; client_id: string };
      const oid = await orderOf(s, a);
      const last = async () => { const r = await s.from("bills").select("id, total, status, payments(amount)").eq("order_id", oid).neq("status", "void").order("created_at", { ascending: false }).limit(1).maybeSingle(); fail(r.error); return r.data as { id: string; total: number; status: string; payments?: { amount: number }[] | null } | null; };
      let bill = await last();
      if (!bill) {
        const g = await s.rpc("generate_bill", { p_order_id: oid, p_discount_pct: a.disc_pct ?? 0, p_discount_amount: a.disc_amt ?? 0, ...(a.service_on === undefined ? {} : { p_service_charge: a.service_on }) });
        // "bill already exists": another till raised it between the read and the call — use that one
        if (g.error && !/bill already exists/i.test(g.error.message ?? "")) throw g.error;
        bill = await last();
        if (!bill) throw new Error("bill not found after it was raised");
      }
      if (bill.status === "paid") break;
      // 0238: a bill part-paid at the counter meanwhile is settled for its balance — what was taken there is already on it
      const owed = balanceDue(bill.total, bill.payments), before = Math.round((Number(bill.total) - owed) * 100) / 100;
      const fit = fitPayments(a.payments, owed);
      if (fit.short > 0) throw new Error(`short by ${fit.short.toFixed(2)} — the bill came to ${Number(bill.total).toFixed(2)}${before > 0 ? ` (${before.toFixed(2)} of it paid at the counter)` : ""} when it synced; take the rest on the bill`);
      fail((await s.rpc("settle_bill", { p_bill_id: bill.id, p_payments: fit.pays, p_client_id: a.client_id })).error);
      break;
    }
    case "settle_bill": { const a = job.args as Record<string, never>; fail((await s.rpc("settle_bill", { p_bill_id: a.bill_id, p_payments: a.payments, p_client_id: a.client_id })).error); break; }
    case "item_status": { const a = job.args as { ids: string[]; status: string }; fail((await s.from("order_items").update({ status: a.status }).in("id", a.ids)).error); break; }
    // a bump moves the ticket's lines, as the online path does (setKotStatus): stock is drawn from the line
    // status (0092) and sync_kot_status rebuilds the ticket from its lines — setting kots.status directly took no
    // stock and the ticket jumped back
    case "kot_status": { const a = job.args as { id: string; status: string }; fail((await s.from("order_items").update({ status: a.status }).eq("kot_id", a.id).neq("status", "cancelled")).error); break; }
    case "kot_fire": { const a = job.args as { id: string }; fail((await s.rpc("fire_kot", { p_kot_id: a.id })).error); break; }
    case "table_status": { const a = job.args as { id: string; status: string }; fail((await s.from("dining_tables").update({ status: a.status }).eq("id", a.id)).error); break; }
    case "hk_status": { const a = job.args as { id: string; status: string }; fail((await s.from("housekeeping_tasks").update({ status: a.status }).eq("id", a.id)).error); break; }
    case "walkin_add": { const a = job.args as Record<string, never>; fail((await s.rpc("walkin_add", { p_name: a.name, p_phone: a.phone, p_party: a.party, p_client_id: a.client_id ?? null, p_note: a.note ?? null })).error); break; }   // 0168: a replay returns the same walk-in; 0179: the request too
    case "walkin_set": { const a = job.args as Record<string, never>; fail((await s.rpc("walkin_set", { p_id: a.id, p_status: a.status, p_table: a.table ?? null, p_more: a.more ?? [] })).error); break; }   // 0180: joined tables
    case "walkin_hold": { const a = job.args as { id: string; table: string; more?: string[] }; fail((await s.rpc("walkin_hold", { p_id: a.id, p_table: a.table, p_more: a.more ?? [] })).error); break; }
    // 0169: sent with when it was counted, so the sales since are kept (a job queued before has none: 0017's rule)
    case "stock_count": { const a = job.args as { counts: unknown; counted_at?: string }; fail((await s.rpc("stock_count", { p_counts: a.counts, p_counted_at: a.counted_at ?? null })).error); break; }
    // 0250: the id made on the device is the batch's own, so a list sent twice lands once
    case "pantry_add": { const a = job.args as Record<string, never>; fail((await s.rpc("pantry_add", { p_id: a.id, p_mode: a.mode, p_lines: a.lines, p_supplier: a.supplier || null, p_supplier_id: a.supplierId || null, p_invoice: a.invoice || null, p_at: a.at })).error); break; }
    case "pantry_receive": { const a = job.args as Record<string, never>; fail((await s.rpc("pantry_receive", { p_id: a.id, p_po: a.po, p_lines: a.lines ?? null, p_at: a.at })).error); break; }
    case "stock": { fail((await s.from("stock_ledger").insert(job.args)).error); break; }
    /* 0240: a badge read with no line — the moment it was read and its client id (sent again = the punch already made). A punch
       queued before 0240 has neither and is sent as it always was. */
    case "punch": { const a = job.args as { code: string; client_id?: string; at?: string }; fail((await s.rpc("labour_punch", { p_code: a.code, ...(a.client_id ? { p_client_id: a.client_id, p_at: a.at ?? null } : {}) })).error); break; }
    case "staff_punch": { const a = job.args as Record<string, never>; fail((await s.rpc("staff_punch_code", { p_code: a.code, p_client_id: a.client_id, p_at: a.at })).error); break; }
    /* 0199 (2026-11-27, the owner: "everything kept on the device, then updated correctly with no mistakes"). Each carries the
       client id it was made with (sent twice = landed once) and the moment it was done on the device (p_at / p_placed_at —
       believed by the server only with the client id, in the past, within three days). */
    case "manual_order": { const a = job.args as Record<string, never>; fail((await s.rpc("manual_order", { p_lines: a.lines, p_type: a.type, p_customer: a.customer ?? {}, p_note: null, p_client_id: a.client_id, p_placed_at: a.placed_at })).error); break; }
    case "cash_move": { const a = job.args as Record<string, never>; fail((await s.rpc("cash_move", { p_kind: a.kind, p_amount: a.amount, p_reason: a.reason, p_note: a.note ?? null, p_client_id: a.client_id, p_at: a.at })).error); break; }
    case "expense_add": { const a = job.args as Record<string, never>; fail((await s.rpc("expense_add", { p_spent_on: a.spent_on ?? null, p_category: a.category, p_payee: a.payee ?? null, p_amount: a.amount, p_gst: a.gst ?? 0, p_method: a.method, p_ref: a.ref ?? null, p_note: a.note ?? null, p_client_id: a.client_id, p_at: a.at })).error); break; }
    // a newer change to the room made elsewhere wins: the server answers "newer" and leaves the room as it is
    case "room_condition": { const a = job.args as Record<string, never>; fail((await s.rpc("set_room_condition", { p_room_id: a.room_id, p_condition: a.condition, p_at: a.at, p_client_id: a.client_id })).error); break; }
    case "clean_take": { const a = job.args as Record<string, never>; fail((await s.rpc("clean_take", { p_kind: a.kind, p_id: a.id, p_at: a.at, p_client_id: a.client_id })).error); break; }
    // 0228 (B6b): the front desk, each with its client id and the moment it was done
    case "booking_new": { const a = job.args as Record<string, never> & { advance: number }; fail((await s.rpc("create_booking", { p_guest: a.guest, p_room_id: a.room_id, p_check_in: a.check_in, p_check_out: a.check_out, p_adults: a.adults, p_children: a.children, p_rate: a.rate, p_advance: a.advance, p_source: a.source, p_notes: a.notes ?? null, p_advance_method: a.advance > 0 ? a.advance_method : null, p_client_id: a.client_id, p_at: a.at })).error); break; }
    case "check_in": { const a = job.args as Record<string, never>; fail((await s.rpc("check_in", { p_booking_id: a.booking_id, p_client_id: a.client_id, p_at: a.at })).error); break; }
    case "check_out": { const a = job.args as Record<string, never>; fail((await s.rpc("check_out", { p_booking_id: a.booking_id, p_payments: a.payments, p_client_id: a.client_id, p_at: a.at })).error); break; }
    case "folio_charge": { const a = job.args as Record<string, never>; fail((await s.rpc("booking_charge_add", { p_booking_id: a.booking_id, p_kind: a.kind, p_description: a.description, p_amount: a.amount, p_client_id: a.client_id, p_at: a.at })).error); break; }
    case "clean_done": { const a = job.args as Record<string, never>; fail((await s.rpc("clean_done", { p_kind: a.kind, p_id: a.id, p_note: a.note ?? null, p_at: a.at, p_client_id: a.client_id })).error); break; }
    // 0240: a table booking taken, then seated / done / did not come / cancelled; a stay moved to a ready room — each lands once
    case "reservation_add": { const a = job.args as Record<string, never>; fail((await s.rpc("reservation_add", { p_name: a.name, p_phone: a.phone, p_date: a.date, p_time: a.time, p_party: a.party, p_note: a.note ?? null, p_table: a.table ?? null, p_stay: a.stay ?? null, p_client_id: a.client_id, p_at: a.at })).error); break; }
    case "reservation_set": { const a = job.args as Record<string, never>; fail((await s.rpc("reservation_set", { p_id: a.id, p_status: a.status, p_table: a.table ?? null, p_client_id: a.client_id, p_at: a.at })).error); break; }
    case "booking_move": { const a = job.args as Record<string, never>; fail((await s.rpc("booking_move_room", { p_booking: a.booking_id, p_room: a.room_id, p_client_id: a.client_id, p_at: a.at })).error); break; }
    // 0243: a restaurant order posted to a stay — sent again, the posting already made answers done (its order is on this stay)
    case "room_post": { const a = job.args as Record<string, never>; fail((await s.rpc("post_order_to_room", { p_order_id: a.order_id, p_booking_id: a.booking_id, p_client_id: a.client_id, p_at: a.at })).error); break; }
  }
}

/**
 * The write already landed — a retry of something the server had taken. Every queued write carries
 * a client id for exactly this, so the second attempt is refused as a duplicate. Nothing is lost by
 * forgetting it, and keeping it would show the person a failure that never happened.
 */
/* Narrowed 2026-11-03: a bare /already/ also matched refusals that mean "not done" ("the bill for this table is already out"),
   and those jobs were deleted as if they had landed. */
/* "already done" (0199): a cleaning job finished — by this device's earlier send, or by someone else meanwhile — is finished */
const alreadyDone = (msg: string) => /duplicate key|already exists|already paid|already settled|already accepted|already recorded|already done/i.test(msg);
/** A rejection that will never succeed however many times we try — bad data, not a bad connection. */
/* "short by" (2026-11-22): a payment that does not cover the bill will not cover it on the sixth try either */
/* 0199: someone else is on the job or it is given to them; the switch was turned off or the role cannot — a person decides */
/* 0228: the front desk — the room taken or not ready, the guest not in, a balance left, room service still open, a closed stay */
/* 0243: a posting to a stay checked out meanwhile, or to an order whose bill was made meanwhile (the order taken elsewhere is "not found") */
/* 0240: badge attendance turned off, a punch dated ahead or more than a day old; Reservations not open to this person, a table
   booked meanwhile, a booking that moved on meanwhile, a table with an order open; a room booked for those nights, a stay
   checked in before its move; a table booking missing its name, phone, date or party */
const permanent = (msg: string) => /violates|not found|permission|invalid input|malformed|syntax|short by|already on it|is given to|another team|another department|was skipped|manual billing is off|only the owner|only a cashier|your role cannot|cannot be more than|must be more than|is not free|is not checked in|remains|still open|out of order|still has a guest|being cleaned|touch-up|not been inspected|stay is closed|only the front desk|say what the line|give an amount|a folio line is|longer than|turned off|this punch is|not open to you|is booked at|is booked for|meanwhile|already has #|guest not checked in|already has a bill|can change room|say who|say how many|give the guest|give the date/i.test(msg);

let running = false;
export async function flush(): Promise<number> {
  if (running || typeof navigator === "undefined" || !navigator.onLine || !state.online) return 0;
  running = true; set({ syncing: true });
  let sent = 0;
  try {
    const jobs = (await allJobs()).sort((a, b) => a.at - b.at);
    for (const j of jobs) {
      if (j.held) continue;                                              // waiting on a person, not on us
      if (j.outlet && currentOutlet && j.outlet !== currentOutlet) {     // taken in another outlet: wait for it
        set({ lastError: `"${j.label}" waits until this device is back in the outlet it was taken in` }); continue;
      }
      if (j.nextTry && Date.now() < j.nextTry) continue;                 // still backing off
      /* more dishes, or the bill, for an order placed offline: not before that order has gone. Read fresh — it may have
         gone a moment ago in this same pass. A held order holds what hangs on it; nothing is lost, both wait for a person. */
      const dep = waitsOn(j);
      if (dep && (await allJobs()).some((x) => x.id !== j.id && makesOrder(x, dep))) continue;
      const stay = j.kind === "check_out" ? (j.args as { booking_id?: string }).booking_id : undefined;
      if (stay && (await allJobs()).some((x) => x.id !== j.id && blocksCheckOut(x, stay))) continue;
      // 0240: a second change to the same thing, a check-in after a move, a bill after the dishes added to it — after the one before
      if ((await allJobs()).some((x) => waitsBehind(x, j))) continue;
      try { await inTime(run(j), 30000); await delJob(j.id); sent++; set({ lastError: null }); await pushQueue(); }
      catch (e) {
        const msg = (e as { message?: string }).message ?? "failed";
        /* no answer at all, or the server / its database not there (2026-12-20): the outage is down, not the job — stop here,
           keep its place, count no try, and wait for the probe. It used to back off and count, and after six tries (about a
           minute of outage) every job was held for a person. */
        if (isNetworkError(e) || isDown(e)) { markUnreachable(isNetworkError(e) ? "line" : "server"); set({ lastError: null }); break; }
        /* 0256: outside the work area nothing is taken — the job waits, with no try counted, until the device is back inside */
        if (isWorkLocked(msg)) { set({ lastError: msg }); break; }
        /* 0243: a posting answers done itself when its order is already on this stay; "order not found or already settled" then
           means the order went elsewhere (billed at the counter, or another stay) — a person sees it, it is not quietly dropped */
        if (alreadyDone(msg) && j.kind !== "room_post") { await delJob(j.id); await pushQueue(); }
        else if (permanent(msg) || j.tries >= 6) {
          /* Held, not dropped. This used to delete the job outright, so an order taken from a guest
             on a bad connection could disappear with nothing but a toast to say so. It now stays in
             the outbox until somebody sends it again or decides to throw it away. */
          await putJob({ ...j, held: true, heldAt: Date.now(), error: msg, nextTry: undefined });
          set({ lastError: `"${j.label}" needs attention: ${msg}` }); await pushQueue();
        }
        else {
          const wait = Math.min(60000, 2 ** j.tries * 1000);              // 1s, 2s, 4s … capped at a minute
          await putJob({ ...j, tries: j.tries + 1, error: msg, nextTry: Date.now() + wait });
          set({ lastError: msg }); await pushQueue();
          if (!navigator.onLine) break;
        }
      }
    }
  } finally {
    running = false;
    const at = sent ? Date.now() : state.lastSyncAt;
    if (sent) void metaSet("lastSyncAt", at);
    set({ syncing: false, lastSyncAt: at, justSynced: sent ? sent : 0 });
    if (sent) { window.dispatchEvent(new CustomEvent("dineflow:synced", { detail: { sent } })); setTimeout(() => set({ justSynced: 0 }), 4000); }
  }
  return sent;
}

/** Was this page answered from the device's copy (sw.js `kept`)? Then it was drawn for whatever address the copy was made
 *  at, not this one, and the server did not answer — whatever `navigator.onLine` says. */
/** Why the service worker answered this page from the device's copy (sw.js `kept`): "server", "slow", "line", or "copy"
 *  from a worker before 2026-12-20; null when the page came from the server. */
export const copyWhy = (): string | null => {
  try { const t = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.serverTiming?.find((s) => s.name === "df-copy"); return t ? t.description || "copy" : null; } catch { return null; }
};
export const fromDeviceCopy = () => copyWhy() !== null;

/** Back: the app is online again, the worker asks the server for pages again, and the outbox sends what it kept. */
export const markReachable = () => { set({ online: true, why: null }); tellWorker("up"); void flush(); };
/** The probe while the app is out: back only when the database answers too (2026-12-20). `?deep=1` is 503 while it is down,
 *  so the outbox does not empty itself into an outage, and pages are not taken from a server that cannot draw them. */
export async function probeBack(): Promise<boolean> {
  if (state.online) return true;
  if ((await serverDown()) !== null) return false;
  markReachable(); return true;
}

export function startSync() {
  if (typeof window === "undefined") return;
  const on = markReachable;
  const off = () => set({ online: false });
  window.addEventListener("online", on); window.addEventListener("offline", off);
  // a connection can come back without the browser noticing; a quiet ping every 20 s catches it
  const probe = probeBack;
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void flush(); });
  /* A page the service worker answered from the device's copy (sw.js `kept`, Server-Timing: df-copy) means the server did
     not answer — Wi-Fi with no internet reads "online" to the browser. Start offline; the probe below brings it back. */
  const cw = copyWhy();
  set({ online: navigator.onLine && !cw, why: navigator.onLine && cw === "server" ? "server" : null }); void pushQueue();
  // opened from the copy: the worker's reason shows at once; ask once whether it is the line or the server (2026-12-20)
  if (!state.online) void serverDown().then((why) => { if (!state.online && why) set({ why }); });
  const t = setInterval(() => { void flush(); void probe(); }, 15000);
  return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); clearInterval(t); };
}
