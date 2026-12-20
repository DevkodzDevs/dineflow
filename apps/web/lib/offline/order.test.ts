/**
 * 2026-12-20 — the order things were done in survives a failed send (the owner: "check that everything works offline,
 * perfectly"). A job whose send fails once backs off, and the pass goes on to the jobs after it. Before this, that let:
 *   - a kitchen ticket bumped Preparing → Ready offline land as Ready, then Preparing: the ticket jumped back on the screen;
 *   - a bill paid offline go ahead of the dishes added to that order before it: the server billed fewer dishes than the guest
 *     paid for, and the difference was trimmed off the payment as "change" — money taken and never recorded.
 * As the other outbox tests: the real outbox over the stand-in IndexedDB, only the database at the bottom replaced.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Job, JobKind } from "./db";

type Sent = { to: string; what: Record<string, unknown> };
const sent: Sent[] = [];
/** which sends get no good answer this time: a back-off ("timeout"), or a refusal a person must see */
let failing: (s: Sent) => string | null = () => null;
const answer = (s: Sent) => { sent.push(s); const m = failing(s); return { data: s.to === "place_order" ? `o-${s.what.p_client_id}` : null, error: m ? { message: m } : null }; };
const server = { orders: new Map<string, string>(), bills: [] as { id: string; order_id: string; total: number; status: string }[] };
const rpc = async (fn: string, args: Record<string, unknown>) => {
  const r = answer({ to: fn, what: args });
  if (r.error) return r;
  if (fn === "place_order") server.orders.set(args.p_client_id as string, `o-${args.p_client_id}`);
  if (fn === "generate_bill") server.bills.push({ id: `b-${args.p_order_id}`, order_id: args.p_order_id as string, total: 300, status: "unpaid" });
  if (fn === "settle_bill") server.bills.find((b) => b.id === args.p_bill_id)!.status = "paid";
  return r;
};
/** reads (an order by client id, an order's last bill) and the kitchen's / floor's straight writes */
const from = (table: string) => {
  const f: Record<string, unknown> = {}; let patch: Record<string, unknown> | null = null;
  const q = {
    select: () => q, update: (p: Record<string, unknown>) => { patch = p; return q; }, eq: (k: string, v: unknown) => { f[k] = v; return q; },
    in: (k: string, v: unknown) => { f[k] = v; return q; }, neq: () => q, order: () => q, limit: () => q,
    maybeSingle: async () => {
      if (table === "orders") { const id = server.orders.get(f.client_id as string); return { data: id ? { id } : null, error: null }; }
      if (table === "bills") return { data: server.bills.filter((b) => b.order_id === f.order_id).at(-1) ?? null, error: null };
      return { data: null, error: null };
    },
    then: (ok: (r: unknown) => void) => ok(answer({ to: `${table}.update`, what: { ...patch, ...f } })),
  };
  return q;
};
vi.mock("@/lib/supabase/lazy", () => ({ getClient: async () => ({ rpc, from }) }));

const { flush, waitsBehind } = await import("./sync");
const { allJobs, delJob, putJob } = await import("./db");

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const clear = async () => { for (const j of await allJobs()) await delJob(j.id); };
beforeEach(async () => { await tick(20); await clear(); sent.length = 0; failing = () => null; server.orders.clear(); server.bills.length = 0; });

let clock = 1_700_000_000_000;
const seed = async (kind: JobKind, args: Record<string, unknown>): Promise<Job> => {
  const j: Job = { id: crypto.randomUUID(), kind, args, at: (clock += 1000), tries: 0, label: kind }; await putJob(j); return j;
};
const left = async () => (await allJobs()).sort((a, b) => a.at - b.at);
const statuses = () => sent.filter((s) => s.to === "order_items.update").map((s) => s.what.status);
const BUSY = "canceling statement due to statement timeout";   // a server that answered, but not this time: tried again later

describe("the kitchen: one ticket's moves land in the order they were made", () => {
  it("Preparing fails once: Ready is not sent before it, and the ticket never jumps back", async () => {
    failing = (s) => (s.what.status === "preparing" && !sent.some((x, i) => i < sent.length - 1 && x.what.status === "preparing") ? BUSY : null);
    await seed("kot_status", { id: "k1", status: "preparing" });
    await seed("kot_status", { id: "k1", status: "ready" });
    await flush();
    expect(statuses()).toEqual(["preparing"]);                         // tried, backed off; Ready waited
    const [a, b] = await left(); expect(a.tries).toBe(1); expect(b.tries).toBe(0);
    await putJob({ ...a, nextTry: undefined }); await flush();          // its turn again
    expect(statuses()).toEqual(["preparing", "preparing", "ready"]);   // last word: Ready
    expect(await allJobs()).toHaveLength(0);
  });

  it("another ticket's move is not held up", async () => {
    failing = (s) => (s.what.kot_id === "k1" ? BUSY : null);
    await seed("kot_status", { id: "k1", status: "preparing" });
    await seed("kot_status", { id: "k1", status: "ready" });
    await seed("kot_status", { id: "k2", status: "ready" });
    await flush();
    expect(sent.map((s) => [s.what.kot_id, s.what.status])).toEqual([["k1", "preparing"], ["k2", "ready"]]);
  });

  it("a station's line bump and the ticket's bump on the same ticket keep their order", async () => {
    failing = (s) => (s.to === "order_items.update" && Array.isArray(s.what.id) && sent.filter((x) => Array.isArray(x.what.id)).length === 1 ? BUSY : null);
    await seed("item_status", { ids: ["i1", "i2"], status: "ready", kot: "k1" });
    await seed("kot_status", { id: "k1", status: "served" });
    await flush();
    expect(statuses()).toEqual(["ready"]);                             // Served waits for the lines' Ready
  });

  it("a line bump queued before today (no ticket on it) still waits for an earlier bump of the same dish", () => {
    const a: Job = { id: "a", kind: "item_status", args: { ids: ["i1"], status: "ready" }, at: 1, tries: 0, label: "" };
    const b: Job = { id: "b", kind: "item_status", args: { ids: ["i1"], status: "preparing" }, at: 2, tries: 0, label: "" };
    const c: Job = { id: "c", kind: "item_status", args: { ids: ["i9"], status: "ready" }, at: 3, tries: 0, label: "" };
    expect(waitsBehind(a, b)).toBe(true); expect(waitsBehind(b, a)).toBe(false); expect(waitsBehind(a, c)).toBe(false);
  });

  it("firing a held course and bumping it: the bump waits for the fire", () => {
    const fire: Job = { id: "f", kind: "kot_fire", args: { id: "k3" }, at: 1, tries: 0, label: "" };
    const bump: Job = { id: "g", kind: "kot_status", args: { id: "k3", status: "preparing" }, at: 2, tries: 0, label: "" };
    expect(waitsBehind(fire, bump)).toBe(true);
  });
});

describe("the floor, housekeeping and cleaning: the same thing changed twice", () => {
  it.each([
    ["table_status", { id: "t1", status: "reserved" }, { id: "t1", status: "free" }, { id: "t2", status: "free" }],
    ["hk_status", { id: "h1", status: "in_progress" }, { id: "h1", status: "done" }, { id: "h2", status: "done" }],
  ] as const)("%s: the second waits for the first; another one does not", (kind, first, second, other) => {
    const a: Job = { id: "a", kind, args: { ...first }, at: 1, tries: 0, label: "" };
    const b: Job = { id: "b", kind, args: { ...second }, at: 2, tries: 0, label: "" };
    const c: Job = { id: "c", kind, args: { ...other }, at: 3, tries: 0, label: "" };
    expect(waitsBehind(a, b)).toBe(true); expect(waitsBehind(a, c)).toBe(false);
  });
  it("a cleaning job is finished only after it was taken — but a table and a room of the same id are different jobs", () => {
    const take: Job = { id: "a", kind: "clean_take", args: { kind: "room", id: "r1" }, at: 1, tries: 0, label: "" };
    const done: Job = { id: "b", kind: "clean_done", args: { kind: "room", id: "r1" }, at: 2, tries: 0, label: "" };
    const table: Job = { id: "c", kind: "clean_done", args: { kind: "table", id: "r1" }, at: 3, tries: 0, label: "" };
    expect(waitsBehind(take, done)).toBe(true); expect(waitsBehind(take, table)).toBe(false);
  });
});

describe("a bill paid offline waits for the dishes added to that order before it", () => {
  it("a server order: the added dishes back off — the bill is not raised without them", async () => {
    failing = (s) => (s.to === "order_add_items" && sent.filter((x) => x.to === "order_add_items").length === 1 ? BUSY : null);
    await seed("place_order", { add_to: "o-9", items: [{ qty: 1 }], client_id: "add1" });
    await seed("bill_settle", { order_id: "o-9", payments: [{ method: "upi", amount: 300 }], client_id: "pay1" });
    await flush();
    expect(sent.map((s) => s.to)).toEqual(["order_add_items"]);                // no bill for fewer dishes than were paid for
    const [add] = await left(); await putJob({ ...add, nextTry: undefined }); await flush();
    expect(sent.map((s) => s.to)).toEqual(["order_add_items", "order_add_items", "generate_bill", "settle_bill"]);
    expect(sent.at(-1)!.what.p_payments).toEqual([{ method: "upi", amount: 300 }]);   // the whole payment, nothing trimmed
  });

  it("…and while those dishes are held for a person, so is nothing else: the bill waits, untried", async () => {
    failing = (s) => (s.to === "order_add_items" ? "menu item not found" : null);
    await seed("place_order", { add_to: "o-9", items: [{ qty: 1 }], client_id: "add1" });
    await seed("bill_settle", { order_id: "o-9", payments: [{ method: "cash", amount: 300 }], client_id: "pay1" });
    await seed("bill_settle", { order_id: "o-8", payments: [{ method: "cash", amount: 300 }], client_id: "pay2" });   // another table's goes
    await flush();
    expect(sent.map((s) => [s.to, s.what.p_order_id])).toEqual([["order_add_items", "o-9"], ["generate_bill", "o-8"], ["settle_bill", undefined]]);
    const [add, bill] = await left(); expect(add.held).toBe(true); expect(bill.held).toBeFalsy(); expect(bill.tries).toBe(0);
  });

  it("an order still on the device: its bill waits for the dishes added to it, not only for the order", async () => {
    failing = (s) => (s.to === "order_add_items" && sent.filter((x) => x.to === "order_add_items").length === 1 ? BUSY : null);
    await seed("place_order", { table_id: "t3", type: "dine_in", items: [{ qty: 2 }], client_id: "c1" });
    await seed("place_order", { add_to_client: "c1", items: [{ qty: 1 }], client_id: "add1" });
    await seed("bill_settle", { order_client: "c1", payments: [{ method: "cash", amount: 300 }], client_id: "pay1" });
    await flush();
    expect(sent.map((s) => s.to)).toEqual(["place_order", "order_add_items"]);
    expect(server.bills).toHaveLength(0);
  });

  it("a posting to a room waits for the dishes added to that order before it", () => {
    const add: Job = { id: "a", kind: "place_order", args: { add_to: "o-9", client_id: "x" }, at: 1, tries: 0, label: "" };
    const post: Job = { id: "b", kind: "room_post", args: { order_id: "o-9", booking_id: "s1" }, at: 2, tries: 0, label: "" };
    const elsewhere: Job = { id: "c", kind: "room_post", args: { order_id: "o-7", booking_id: "s1" }, at: 3, tries: 0, label: "" };
    expect(waitsBehind(add, post)).toBe(true); expect(waitsBehind(add, elsewhere)).toBe(false);
  });

  it("dishes added after the bill was paid on the device do not hold the bill (time decides)", () => {
    const bill: Job = { id: "a", kind: "bill_settle", args: { order_id: "o-9" }, at: 1, tries: 0, label: "" };
    const add: Job = { id: "b", kind: "place_order", args: { add_to: "o-9" }, at: 2, tries: 0, label: "" };
    expect(waitsBehind(add, bill)).toBe(false);
  });
});
