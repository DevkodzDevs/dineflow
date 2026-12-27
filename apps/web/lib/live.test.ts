import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { FEATURES, DEFAULT_FEATURES } from "@dineflow/shared";
import { forecast, sellOut, tiles, kitchen, roomState, istMinute, hm, stepWhen, type Order, type Table } from "./live";
import { seesFresh } from "@/components/shell/sections";

const at = (h: number, m = 0) => Date.UTC(2026, 11, 28, h, m) - 5.5 * 3600e3;   // an IST time
const day = (o: Record<number, number>) => Array.from({ length: 24 }, (_, h) => o[h] ?? 0);
const usual = (money: number[], days = 8, spread = 0.2) => ({ days, same: true, spread, money });

describe("the estimate", () => {
  const u = usual(day({ 13: 10000, 20: 30000 }));
  it("says nothing before three days, or with no sales to learn from", () => {
    expect(forecast(500, usual(day({ 13: 1 }), 2), at(12))).toBeNull(); expect(forecast(500, usual(day({})), at(12))).toBeNull(); expect(forecast(0, null, at(12))).toBeNull();
  });
  it("is a normal day in the morning, whatever little has come in", () => {
    const f = forecast(0, u, at(9))!; expect(f.mid).toBe(40000); expect(f.low).toBe(32000); expect(f.high).toBe(48000);
  });
  it("moves with the day: a double lunch lifts the evening, but not to double", () => {
    const f = forecast(20000, u, at(15))!; expect(f.mid).toBeGreaterThan(50000); expect(f.mid).toBeLessThan(80000); expect(f.pace).toBe(25);
  });
  it("never below what is already in the drawer, and closes on it at night", () => {
    for (const h of [0, 9, 13, 20, 23]) { const f = forecast(90000, u, at(h, 30))!; expect(f.low).toBeGreaterThanOrEqual(90000); expect(f.high).toBeGreaterThanOrEqual(f.low); }
    expect(forecast(41230, u, at(23))).toMatchObject({ mid: 41230, done: true });
  });
  it("one freak day cannot stretch it past half or double", () => { expect(forecast(1e6, u, at(15))!.high).toBeLessThan(1e6 + 60000); });
});

describe("what runs out", () => {
  const h = { 19: 4, 20: 8, 21: 4 };
  it("walks the hours until the last portion", () => {
    expect(sellOut([{ id: "a", name: "Biryani", left: 8, h }], 8, at(18))).toEqual([{ id: "a", name: "Biryani", left: 8, at: 20 * 60 + 30 }]);
    expect(hm(20 * 60 + 30)).toBe("8:30 pm"); expect(hm(5)).toBe("12:05 am"); expect(hm(720)).toBe("12:00 pm");
  });
  it("counts only the hours left, and leaves out what lasts the day", () => {
    expect(sellOut([{ id: "a", name: "B", left: 8, h }], 8, at(20, 30))[0].at).toBe(22 * 60);   // 4 more this hour, 4 the next
    expect(sellOut([{ id: "a", name: "B", left: 17, h }, { id: "c", name: "uncounted", left: null, h }], 8, at(18))).toEqual([]);
  });
  it("a busy day runs out sooner; out now comes first; at most four; quiet before three days", () => {
    expect(sellOut([{ id: "a", name: "B", left: 8, h }], 8, at(18), 100)[0].at).toBe(20 * 60);
    expect(sellOut([{ id: "a", name: "B", left: 1, h }, { id: "z", name: "Z", left: 0, h }], 8, at(18)).map((x) => x.id)).toEqual(["z", "a"]);
    expect(sellOut(Array.from({ length: 9 }, (_, i) => ({ id: String(i), name: "x", left: 1, h })), 8, at(18))).toHaveLength(4);
    expect(sellOut([{ id: "a", name: "B", left: 0, h }], 2, at(18))).toEqual([]);
  });
});

describe("the floor", () => {
  const now = at(19); const T = (id: string, status = "free"): Table => ({ id, name: id.toUpperCase(), zone: null, status });
  const O = (id: string, table: string | null, items: [string, number][], bill?: string): Order => ({ id, order_no: 1, type: "dine_in", table_id: table, created_at: new Date(now - 40 * 60000).toISOString(), bills: bill ? [{ status: bill }] : [], order_items: items.map(([status, m]) => ({ status, created_at: new Date(now - m * 60000).toISOString() })) });
  const orders = [O("o1", "t1", [["preparing", 25], ["served", 30]]), O("o2", "t2", [["served", 30]], "unpaid"), O("o3", null, [["ready", 5], ["pending", 2]])];
  it("reads each table as Orders does", () => {
    const f = tiles({ tables: [T("t1"), T("t2"), T("t3"), T("t4", "cleaning"), T("t5"), T("t6", "occupied"), T("t7")], orders, cleans: [{ table_id: "t4" }], booked: [{ table_id: "t5", at_time: "20:00", guest_name: "A" }], queued: [], merged: { o2: ["t7"] } }, 20, now);
    expect(f.map((x) => x.svc)).toEqual(["cook", "bill", "free", "clean", "hold", "eat", "bill"]); expect(f.map((x) => x.late)).toEqual([true, false, false, false, false, false, false]); expect(f[0].mins).toBe(40);
  });
  it("counts the kitchen by dish", () => { expect(kitchen(orders, 20, now)).toEqual({ waiting: 1, cooking: 1, ready: 1, late: 1 }); });
  it("a room: a guest, to clean, arriving, closed, ready", () => {
    const R = (status: string, condition: string | null = "clean", coming = false) => roomState({ id: "1", number: "1", floor: 1, status, condition, coming });
    expect([R("occupied", "dirty"), R("cleaning"), R("available", "dirty", true), R("available", "clean", true), R("reserved"), R("maintenance"), R("available")]).toEqual(["guest", "clean", "clean", "coming", "coming", "closed", "ready"]);
  });
  it("a step is now, soon or later", () => { const s = (m: number) => ({ at: new Date(now + m * 60000).toISOString() }); expect([s(-5), s(30), s(90)].map((x) => stepWhen(x, now))).toEqual(["now", "soon", "later"]); expect(istMinute(now)).toBe(19 * 60); });
});

describe("the add-ons", () => {
  it("both are off until switched on, and Live is the owner's and managers'", () => {
    expect(FEATURES.find((f) => f.key === "live")).toMatchObject({ on: false, kind: "screen" }); expect(FEATURES.find((f) => f.key === "owner-alert")).toMatchObject({ on: false, kind: "feature" });
    expect(DEFAULT_FEATURES).not.toContain("live"); expect(DEFAULT_FEATURES).not.toContain("owner-alert");
    expect(["owner", "manager", "supervisor", "cashier", "waiter"].map((r) => seesFresh("live", r, "service", ["live"]))).toEqual([true, true, false, false, false]); expect(seesFresh("live", "owner", null, [])).toBe(false);
  });
  it("autopilot never touches money: no bill, order, payment or cash is written by 0259", () => {
    const sql = readFileSync("../../supabase/migrations/0259_live.sql", "utf8").replace(/--.*$/gm, "");
    const wrote = [...sql.matchAll(/\b(?:insert into|update|delete from)\s+(?:public\.)?([a-z_]+)/gi)].map((m) => m[1]).filter((t) => t !== "set");
    expect([...new Set(wrote)].sort()).toEqual(["autopilot", "day_shape", "housekeeping_tasks", "jobs", "table_cleanings"]);
  });
});

it("the owner alert's defaults are the table's own", async () => {
  const { LIMIT_DEFAULTS } = await import("./alertLimits"); const sql = readFileSync("../../supabase/migrations/0258_owner_alert.sql", "utf8");
  for (const [k, v] of Object.entries(LIMIT_DEFAULTS)) expect(sql, k).toMatch(new RegExp(`${k} numeric default ${v} `));
});
