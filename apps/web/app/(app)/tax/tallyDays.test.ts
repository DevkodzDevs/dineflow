import { describe, it, expect, vi, beforeEach } from "vitest";

/** tallyDays (the Tally file's reads) against a stand-in database: PostgREST answers at most 1,000 rows a call, so a read
 *  that asks once loses the rest, and a read whose error is dropped looks like an empty one. 2026-12-17 (T6): the
 *  packing & delivery read — it was `.limit(1000)` and `{ data }` only. */
type Call = { table: string; select: string; filters: [string, string, unknown][]; order: string[]; range: [number, number] | null; limit: number | null };
type Reply = { data: unknown[] | null; error: { message: string } | null };
const h = vi.hoisted(() => ({
  calls: [] as Call[],
  reply: (() => ({ data: [], error: null })) as (c: Call) => Reply,
  admin: false,
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth", () => ({ requireSession: async () => ({ isAdmin: h.admin, restaurant: { id: "r1" }, profile: { role: "owner" } }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async () => ({ data: { sales: [{ day: "2026-12-01", bills: 1500, total: 0 }, { day: "2026-12-02", bills: 1, total: 0 }], expenses: [], stays: [] }, error: null }),
    from: (table: string) => {
      const c: Call = { table, select: "", filters: [], order: [], range: null, limit: null };
      const q = {
        select: (s: string) => { c.select = s; return q; },
        eq: (k: string, v: unknown) => { c.filters.push(["eq", k, v]); return q; },
        neq: (k: string, v: unknown) => { c.filters.push(["neq", k, v]); return q; },
        gt: (k: string, v: unknown) => { c.filters.push(["gt", k, v]); return q; },
        gte: (k: string, v: unknown) => { c.filters.push(["gte", k, v]); return q; },
        lt: (k: string, v: unknown) => { c.filters.push(["lt", k, v]); return q; },
        order: (k: string) => { c.order.push(k); return q; },
        range: (a: number, b: number) => { c.range = [a, b]; return q; },
        limit: (n: number) => { c.limit = n; return q; },
        then: (ok: (r: Reply) => unknown, no?: (e: unknown) => unknown) => { h.calls.push(c); return Promise.resolve(h.reply(c)).then(ok, no); },
      };
      return q;
    },
  }),
}));

import { tallyDays } from "./actions";

const isCharges = (c: Call) => c.table === "bills" && c.select === "paid_at, charges";
/** 1,500 paid bills with ₹10 packing each on 1 Dec, and one of ₹25 on 2 Dec — answered a page at a time, as PostgREST does */
const BILLS = [...Array.from({ length: 1500 }, (_, i) => ({ paid_at: `2026-12-01T${String(10 + (i % 12)).padStart(2, "0")}:00:00+05:30`, charges: 10 })),
  { paid_at: "2026-12-02T09:30:00+05:30", charges: 25 }];
const page = (rows: unknown[], c: Call): Reply => {
  const [a, b] = c.range ?? [0, Math.min(c.limit ?? 1000, 1000) - 1];
  return { data: rows.slice(a, Math.min(b, a + 999) + 1), error: null };
};

beforeEach(() => { h.calls = []; h.admin = false; h.reply = (c) => (isCharges(c) ? page(BILLS, c) : { data: [], error: null }); });

describe("tallyDays — the day's packing & delivery (T6, 2026-12-17)", () => {
  it("reads every page: 1,501 bills reach the sales ledger, not the first 1,000", async () => {
    const r = await tallyDays("2026-12-01", "2026-12-02");
    if (!("data" in r) || !r.data) throw new Error(`no data: ${JSON.stringify(r)}`);
    expect(r.data.sales.find((d) => d.day === "2026-12-01")?.charges).toBe(15000);   // 1,500 × ₹10 — one call of 1,000 gave 10,000
    expect(r.data.sales.find((d) => d.day === "2026-12-02")?.charges).toBe(25);      // the 1,501st bill — one call of 1,000 lost it
    const reads = h.calls.filter(isCharges);
    expect(reads.map((c) => c.range)).toEqual([[0, 999], [1000, 1999]]);
    expect(reads.every((c) => c.limit === null && c.order.includes("bill_no"))).toBe(true);   // paged in a fixed order, no cap
    expect(reads[0].filters).toEqual(expect.arrayContaining([["eq", "status", "paid"], ["gt", "charges", 0], ["gte", "paid_at", "2026-12-01T00:00:00+05:30"], ["lt", "paid_at", "2026-12-03T00:00:00+05:30"]]));
  });

  it("a failed read is said, not passed over as a period without packing charges", async () => {
    h.reply = (c) => (isCharges(c) ? { data: null, error: { message: "canceling statement due to statement timeout" } } : { data: [], error: null });
    const r = await tallyDays("2026-12-01", "2026-12-02");
    expect(r).toEqual({ error: "canceling statement due to statement timeout" });
  });

  it("a failure on a later page is said too (nothing half-read goes into the file)", async () => {
    h.reply = (c) => (isCharges(c) ? (c.range?.[0] ? { data: null, error: { message: "JWT expired" } } : page(BILLS, c)) : { data: [], error: null });
    expect(await tallyDays("2026-12-01", "2026-12-02")).toEqual({ error: "JWT expired" });
  });

  it("the master's read is pinned to the property it stands in", async () => {
    h.admin = true;
    await tallyDays("2026-12-01", "2026-12-02");
    expect(h.calls.filter(isCharges).every((c) => c.filters.some(([op, k, v]) => op === "eq" && k === "restaurant_id" && v === "r1"))).toBe(true);
  });
});
