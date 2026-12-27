import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { DEFAULT_FEATURES, FEATURES } from "@dineflow/shared";
import { waiterNext, kitchenNext, sameAgain, SEAT_MIN, type FloorNext, type CookTicket, type CookLine } from "./nextUp";

const now = Date.parse("2026-12-27T14:00:00Z"); const ago = (m: number) => new Date(now - m * 60000).toISOString();
const tables = [1, 2, 4, 7].map((n) => ({ id: `t${n}`, name: `T${n}` }));
const W = (x: Partial<Parameters<typeof waiterNext>[0]> & { next?: FloorNext }) => waiterNext({ next: { ready: [], seated: {} }, tables, calls: [], qr: [], busy: new Set(), me: "me", all: false, now, ...x });

describe("the waiter card", () => {
  it("off, or nothing to do: nothing", () => {
    expect(W({ next: null, calls: [{ id: "c", table_id: "t7", kind: "bill", created_at: ago(2) }] })).toEqual([]);
    expect(W({})).toEqual([]);
  });
  it("hot food before a new call; a call that has waited longer goes first", () => {
    const ready = [{ kot: "k", order: "o", table_id: "t4", by: "me", at: ago(3), what: "2 Dosai" }];
    const call = (m: number) => [{ id: "c", table_id: "t7", kind: "bill" as const, created_at: ago(m) }];
    expect(W({ next: { ready, seated: {} }, calls: call(2) }).map((x) => x.name)).toEqual(["T4", "T7"]);
    expect(W({ next: { ready, seated: {} }, calls: call(9) }).map((x) => x.name)).toEqual(["T7", "T4"]);
  });
  it("food is for whoever took the order; a boss sees every table's; a QR order's food is everybody's", () => {
    const ready = [{ kot: "a", order: "o", table_id: "t1", by: "someone", at: ago(1), what: null }, { kot: "b", order: "p", table_id: "t2", by: null, at: ago(1), what: null }];
    expect(W({ next: { ready, seated: {} } }).map((x) => x.name)).toEqual(["T2"]);
    expect(W({ next: { ready, seated: {} }, all: true })).toHaveLength(2);
  });
  it("two tickets of one table are one line, as old as the older", () => {
    const ready = [{ kot: "a", order: "o", table_id: "t4", by: "me", at: ago(6), what: "1 Vada" }, { kot: "b", order: "o", table_id: "t4", by: "me", at: ago(1), what: "2 Tea" }];
    expect(W({ next: { ready, seated: {} } })).toMatchObject([{ mins: 6, ids: ["a", "b"], what: "1 Vada, 2 Tea" }]);
  });
  it("seated with no order: only after a few minutes, not once it has ordered, not when it is already calling", () => {
    const at = (m: number) => ({ ready: [], seated: { t2: ago(m) } });
    expect(W({ next: at(SEAT_MIN - 1) })).toEqual([]);
    expect(W({ next: at(8) })).toMatchObject([{ kind: "seat", name: "T2", mins: 8 }]);
    expect(W({ next: at(8), busy: new Set(["t2"]) })).toEqual([]);
    expect(W({ next: at(8), calls: [{ id: "c", table_id: "t2", kind: "waiter", created_at: ago(1) }] }).map((x) => x.kind)).toEqual(["waiter"]);
  });
  it("what was just done here is gone at once", () => {
    expect(W({ calls: [{ id: "c", table_id: "t7", kind: "water", created_at: ago(2) }], done: { c: true } })).toEqual([]);
  });
});

const L = (id: string, name: string, status = "pending", qty = 1): CookLine => ({ id, name, qty, status });
const K = (id: string, lines: CookLine[], x: Partial<CookTicket> = {}): CookTicket => ({ id, where: id.toUpperCase(), status: "pending", created_at: ago(2), lines, mine: lines, ...x });
const C = (tickets: CookTicket[], mins: Record<string, number> = {}, started: Record<string, string> = {}) => kitchenNext({ next: { mins, started, learn: false }, tickets, warnAt: 10, now });

describe("the kitchen card", () => {
  it("off, or an empty board: nothing", () => {
    expect(kitchenNext({ next: null, tickets: [K("t1", [L("a", "Dosai")])], warnAt: 1, now })).toEqual([]);
    expect(C([])).toEqual([]); expect(C([K("t1", [L("a", "Dosai")])])).toEqual([]);
  });
  it("the same dish on three tickets is one pan; on two it is not; one already started does not count", () => {
    const t = [K("t2", [L("a", "Dosai", "pending", 2)]), K("t4", [L("b", "Dosai", "pending", 2)]), K("t9", [L("c", "Dosai")])];
    expect(C(t)).toMatchObject([{ kind: "together", dish: "Dosai", qty: 5, where: ["T2", "T4", "T9"], asks: 0 }]);
    expect(C(t.slice(0, 2))).toEqual([]);
    expect(C([t[0], t[1], K("t9", [L("c", "Dosai", "preparing")], { status: "preparing" })])).toEqual([]);
  });
  it("a pan says how many carry a request", () => {
    const t = [K("t2", [{ ...L("a", "Dosai"), asks: true }]), K("t4", [L("b", "Dosai")], { asks: true }), K("t9", [L("c", "Dosai")])];
    expect(C(t)).toMatchObject([{ asks: 2 }]);
  });
  it("the slow dish first, when the times are known and far apart", () => {
    const t = [K("t6", [L("b", "Biryani"), L("s", "Soup")])];
    expect(C(t, { b: 20, s: 8 })).toMatchObject([{ kind: "first", dish: "Biryani", rest: 12, jobs: [{ kot: "t6", ids: ["b"] }] }]);
    expect(C(t, { b: 12, s: 8 })).toEqual([]);
    expect(C(t, { s: 2 })).toEqual([]);      // biryani's time is only a guess
  });
  it("then the quick dish when the slow one has just its time left — not before", () => {
    const t = [K("t6", [L("b", "Biryani", "preparing"), L("s", "Soup")], { status: "preparing" })];
    expect(C(t, { b: 20, s: 8 }, { t6: ago(5) })).toEqual([]);
    expect(C(t, { b: 20, s: 8 }, { t6: ago(14) })).toMatchObject([{ kind: "now", dish: "Soup", other: "Biryani", left: 6 }]);
    expect(C(t, { b: 20, s: 8 }, { t6: ago(40) })).toMatchObject([{ kind: "now", left: 0 }]);
    // everything else on the ticket is already done: the last dish must never be forgotten
    expect(C([K("t6", [L("b", "Biryani", "ready"), L("s", "Soup")], { status: "preparing" })])).toMatchObject([{ kind: "now", dish: "Soup", other: "" }]);
  });
  it("a dish told to wait is not also put in a pan", () => {
    const t = ["t1", "t2", "t3"].map((x) => K(x, [L(`${x}b`, `Biryani ${x}`), L(`${x}s`, "Soup")]));
    const m = Object.fromEntries(t.flatMap((k) => [[k.lines[0].id, 20], [k.lines[1].id, 5]]));
    expect(C(t, m).map((x) => x.kind)).toEqual(["first", "first", "first"]);
  });
  it("a ticket nobody has started goes before a pan, the oldest first", () => {
    const t = [K("t1", [L("a", "Dosai")]), K("t2", [L("b", "Dosai")]), K("t3", [L("c", "Dosai")]), K("t4", [L("d", "Tea")], { created_at: ago(11) }), K("t5", [L("e", "Tea")], { created_at: ago(14) })];
    expect(C(t).map((x) => x.kind)).toEqual(["late", "late", "together"]); expect(C(t)[0]).toMatchObject({ where: "T5", mins: 14 });
  });
  it("a station is told only about its own dishes", () => {
    const b = L("b", "Biryani", "preparing"), s = L("s", "Soup");
    const at = (mine: CookLine[]) => C([K("t6", [b, s], { status: "preparing", mine })], { b: 20, s: 8 }, { t6: ago(14) });
    expect(at([s])).toHaveLength(1); expect(at([b])).toEqual([]);
  });
});

describe("same again", () => {
  const h = (menu_item_id: string, qty: number, kot_id: string, m: number, status = "served", variant_id: string | null = null) => ({ menu_item_id, variant_id, qty, status, kot_id, created_at: ago(m) });
  it("drinks first, the last round's count, sizes apart, nothing cancelled", () => {
    const got = sameAgain([h("dosai", 2, "k1", 30), h("soda", 4, "k1", 30), h("soda", 2, "k2", 10), h("tea", 1, "k2", 9, "cancelled"), h("lassi", 1, "k1", 30, "served", "L"), h("lassi", 1, "k1", 30, "served", "S")], (id) => id !== "dosai");
    expect(got.map((x) => [x.id, x.variant_id, x.qty])).toEqual([["soda", null, 2], ["lassi", "L", 1], ["lassi", "S", 1], ["dosai", null, 2]]);
  });
});

describe("the switches", () => {
  it("both cards are off until switched on, here and in the database", () => {
    for (const k of ["waiter-card", "kitchen-card"]) { expect(FEATURES.find((f) => f.key === k)).toMatchObject({ on: false, kind: "feature" }); expect(DEFAULT_FEATURES).not.toContain(k); }
    const sql = readFileSync(new URL("../../../supabase/migrations/0257_next_cards.sql", import.meta.url), "utf8");
    expect(sql).toContain("_card_on(rid, 'waiter-card')"); expect(sql).toContain("_card_on(rid, 'kitchen-card')"); expect(sql).not.toContain("function public.default_features");
  });
});
