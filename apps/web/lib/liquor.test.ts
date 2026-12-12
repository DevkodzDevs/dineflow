import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateTabName, isBarTab, seesBarMoney, TAB_NAME_MAX, countedMl, validateCount, validateRegisterRange, spanDays, bottlesLabel, validateBrand, validateMeasures, DEFAULT_BAR_MEASURES, costPerUnit, ingredientSchema, isLiquorKind, LIQUOR_KINDS, LIQUOR_LABEL, measureCost, parseRecipeMult } from "@dineflow/shared";

describe("bar measures (0220)", () => {
  it("a peg's cost comes from the bottle: ₹2,000 for 750 ml is ₹80 a 30 ml peg, ₹160 a 60 ml, ₹2,000 the bottle", () => {
    expect(measureCost(2000, 750, 30)).toBe(80);
    expect(measureCost(2000, 750, 60)).toBe(160);
    expect(measureCost(2000, 750, 750)).toBe(2000);
    expect(measureCost("1450", "1000", 30)).toBe(43.5);   // form values arrive as text
    expect(measureCost(2000, 750, 0)).toBe(0);
    // not the rounded per-ml price: ₹2.67 × 30 would be ₹80.10
    expect(costPerUnit(2000, 750)).toBeCloseTo(2.6667, 4);
    expect(measureCost(2000, 750, 1)).toBe(2.67);
  });

  it("no cost without a price and a size", () => {
    expect(measureCost(null, 750, 30)).toBeNull();
    expect(measureCost(2000, null, 30)).toBeNull();
    expect(measureCost("", 750, 30)).toBeNull();
    expect(measureCost(2000, 0, 30)).toBeNull();
    expect(measureCost(-5, 750, 30)).toBeNull();
    expect(measureCost(2000, 750, Number.NaN)).toBeNull();
    expect(costPerUnit(2000, undefined)).toBeNull();
    expect(costPerUnit("abc", 750)).toBeNull();
  });

  it("a size's Uses × is blank for 1, a number from 0.25 up, kept to the column's 4 decimals", () => {
    expect(parseRecipeMult("")).toBe(1);
    expect(parseRecipeMult("  ")).toBe(1);
    expect(parseRecipeMult(null)).toBe(1);
    expect(parseRecipeMult(undefined)).toBe(1);
    expect(parseRecipeMult("2")).toBe(2);
    expect(parseRecipeMult(25)).toBe(25);
    expect(parseRecipeMult("12.5")).toBe(12.5);
    expect(parseRecipeMult("0.25")).toBe(0.25);
    expect(parseRecipeMult(1000 / 30)).toBe(33.3333);   // a litre bottle of a 30 ml recipe
    expect(parseRecipeMult("0")).toBeNull();
    expect(parseRecipeMult("-2")).toBeNull();
    expect(parseRecipeMult("0.1")).toBeNull();
    expect(parseRecipeMult("10001")).toBeNull();
    expect(parseRecipeMult("two")).toBeNull();
    expect(parseRecipeMult(Number.POSITIVE_INFINITY)).toBeNull();
    expect(parseRecipeMult({})).toBeNull();
  });

  it("the liquor kinds are the database's list, each with a label", () => {
    const sql = readFileSync(resolve(__dirname, "../../../supabase/migrations/0220_bar_measures.sql"), "utf8");
    const list = sql.match(/liquor_kind in \(([^)]*)\)/)?.[1] ?? "";
    expect(list.split(",").map((s) => s.trim().replace(/'/g, ""))).toEqual([...LIQUOR_KINDS]);
    for (const k of LIQUOR_KINDS) expect(LIQUOR_LABEL[k]).toMatch(/^[A-Z]/);
    expect(isLiquorKind("rum")).toBe(true);
    expect(isLiquorKind("whiskey")).toBe(false);
    expect(isLiquorKind(null)).toBe(false);
  });

  it("the pantry form keeps a bottle's kind and price, and refuses a kind the database would", () => {
    const base = { name: "Black Dog", unit: "ml", reorder_level: "0", cost_per_unit: "0", pack_qty: "750" };
    const ok = ingredientSchema.safeParse({ ...base, liquor_kind: "whisky", pack_cost: "2000" });
    expect(ok.success && ok.data.liquor_kind === "whisky" && ok.data.pack_cost === 2000).toBe(true);
    const none = ingredientSchema.safeParse({ ...base, liquor_kind: null, pack_cost: null });
    expect(none.success && none.data.liquor_kind === null && none.data.pack_cost === null).toBe(true);
    expect(ingredientSchema.safeParse({ ...base, liquor_kind: "whiskey" }).success).toBe(false);
    expect(ingredientSchema.safeParse({ ...base, pack_cost: "-1" }).success).toBe(false);
  });
});

describe("the Bar screen (0222, T3)", () => {
  it("stock reads in bottles and the ml left over", () => {
    expect(bottlesLabel(9450, 750)).toBe("12 bottles + 450 ml");
    expect(bottlesLabel("1500", "750")).toBe("2 bottles");
    expect(bottlesLabel(750, 750)).toBe("1 bottle");
    expect(bottlesLabel(450, 750)).toBe("450 ml");
    expect(bottlesLabel(751.5, 750)).toBe("1 bottle + 1.5 ml");
    expect(bottlesLabel(0, 750)).toBe("Empty");
    expect(bottlesLabel(-30, 750)).toBe("-30 ml");
    expect(bottlesLabel(1200, null)).toBe("1200 ml");
    expect(bottlesLabel(null, 750)).toBe("—");
    expect(bottlesLabel(749.99, 750)).toBe("1 bottle");   // a hair under a bottle is a bottle, not "0 bottles + 750 ml"
  });

  it("measures: 1 to 8, a name of 1 to 20 characters unique ignoring case, ml above 0 and at most 3000", () => {
    const ok = validateMeasures([{ name: " 30 ml ", ml: "30" }, { name: "60 ml", ml: 60 }]);
    expect(ok).toEqual({ ok: true, value: [{ name: "30 ml", ml: 30 }, { name: "60 ml", ml: 60 }] });
    expect(validateMeasures(DEFAULT_BAR_MEASURES).ok).toBe(true);
    expect(validateMeasures([]).ok).toBe(false);
    expect(validateMeasures("x").ok).toBe(false);
    expect(validateMeasures(Array.from({ length: 9 }, (_, i) => ({ name: `m${i}`, ml: 10 }))).ok).toBe(false);
    expect(validateMeasures(Array.from({ length: 8 }, (_, i) => ({ name: `m${i}`, ml: 10 }))).ok).toBe(true);
    expect(validateMeasures([{ name: "", ml: 30 }]).ok).toBe(false);
    expect(validateMeasures([{ name: "x".repeat(21), ml: 30 }]).ok).toBe(false);
    expect(validateMeasures([{ name: "x".repeat(20), ml: 30 }]).ok).toBe(true);
    expect(validateMeasures([{ name: "Peg", ml: 30 }, { name: "peg", ml: 60 }]).ok).toBe(false);
    expect(validateMeasures([{ name: "Peg", ml: 0 }]).ok).toBe(false);
    expect(validateMeasures([{ name: "Peg", ml: "" }]).ok).toBe(false);
    expect(validateMeasures([{ name: "Jug", ml: 3001 }]).ok).toBe(false);
    expect(validateMeasures([{ name: "Jug", ml: 3000 }]).ok).toBe(true);
  });

  const brand = { name: " Black Dog ", kind: "whisky", bottle_ml: "750", bottle_cost: "2000", vat_rate: "", opening_bottles: "12", sizes: [{ name: "30 ml", ml: 30, price: "180" }, { name: "Full bottle", ml: 750, price: 3600 }] };
  it("a brand: the name, the kind, a bottle up to 5000 ml, 1 to 8 sizes none bigger than the bottle, no price below 0", () => {
    const v = validateBrand(brand);
    expect(v).toEqual({ ok: true, value: { name: "Black Dog", kind: "whisky", bottle_ml: 750, bottle_cost: 2000, opening_bottles: 12, sizes: [{ name: "30 ml", ml: 30, price: 180 }, { name: "Full bottle", ml: 750, price: 3600 }] } });
    // optional things left blank are not sent at all (the database reads a missing key as "none")
    const bare = validateBrand({ name: "Kingfisher", kind: "beer", bottle_ml: 650, sizes: [{ name: "Bottle", ml: 650, price: 0 }] });
    expect(bare.ok && Object.keys(bare.value).sort()).toEqual(["bottle_ml", "kind", "name", "sizes"]);
    expect(validateBrand({ ...brand, name: "  " }).ok).toBe(false);
    expect(validateBrand({ ...brand, name: "x".repeat(81) }).ok).toBe(false);
    expect(validateBrand({ ...brand, kind: "mead" }).ok).toBe(false);
    expect(validateBrand({ ...brand, bottle_ml: 0 }).ok).toBe(false);
    expect(validateBrand({ ...brand, bottle_ml: 5001 }).ok).toBe(false);
    expect(validateBrand({ ...brand, bottle_cost: "-1" }).ok).toBe(false);
    expect(validateBrand({ ...brand, vat_rate: "101" }).ok).toBe(false);
    expect(validateBrand({ ...brand, vat_rate: "5.5" }).ok).toBe(true);
    expect(validateBrand({ ...brand, opening_bottles: "-2" }).ok).toBe(false);
    expect(validateBrand({ ...brand, sizes: [] }).ok).toBe(false);
    expect(validateBrand({ ...brand, sizes: Array.from({ length: 9 }, (_, i) => ({ name: `s${i}`, ml: 10, price: 1 })) }).ok).toBe(false);
    expect(validateBrand({ ...brand, bottle_ml: 700 }).ok).toBe(false);   // the 750 ml size is now bigger than the bottle
    expect(validateBrand({ ...brand, sizes: [{ name: "30 ml", ml: 30, price: -1 }] }).ok).toBe(false);
    expect(validateBrand({ ...brand, sizes: [{ name: "30 ml", ml: 30, price: "" }] }).ok).toBe(false);
    expect(validateBrand({ ...brand, sizes: [{ name: "A", ml: 30, price: 1 }, { name: "a", ml: 60, price: 2 }] }).ok).toBe(false);
  });
});

describe("the closing count and the register (0223)", () => {
  it("countedMl: bottles × size + the open bottle's ml", () => {
    expect(countedMl(2, 450, 750)).toBe(1950);
    expect(countedMl("3", "", 750)).toBe(2250);
    expect(countedMl("", "120.5", 750)).toBe(120.5);
    expect(countedMl(0, 0, 750)).toBe(0);
    expect(countedMl("", 300, null)).toBe(300);          // no bottle size: ml only
    expect(countedMl(1, 0, null)).toBeNull();            // bottles without a size mean nothing
    expect(countedMl(-1, 0, 750)).toBeNull();
    expect(countedMl(1, "abc", 750)).toBeNull();
  });
  const a = "11111111-1111-1111-1111-111111111111", b = "22222222-2222-2222-2222-222222222222";
  it("validateCount: 1–300 lines, each once, numbers ≥ 0, a note of at most 200", () => {
    const ok = validateCount([{ ingredient_id: a, counted_ml: 1500 }, { ingredient_id: b, counted_ml: 0 }], "  end of night ");
    expect(ok.ok && ok.value.note).toBe("end of night");
    expect(ok.ok && ok.value.counts.length).toBe(2);
    expect(validateCount([{ ingredient_id: a, counted_ml: 1 }]).ok).toBe(true);
    expect(validateCount([]).ok).toBe(false);
    expect(validateCount("x").ok).toBe(false);
    expect(validateCount([{ ingredient_id: a, counted_ml: 1 }, { ingredient_id: a, counted_ml: 2 }]).ok).toBe(false);
    expect(validateCount([{ ingredient_id: a, counted_ml: -1 }]).ok).toBe(false);
    expect(validateCount([{ ingredient_id: a, counted_ml: Number.NaN }]).ok).toBe(false);
    expect(validateCount([{ ingredient_id: a, counted_ml: Infinity }]).ok).toBe(false);
    expect(validateCount([{ ingredient_id: a, counted_ml: "5" }]).ok).toBe(false);
    expect(validateCount([{ ingredient_id: a, counted_ml: 10_000_001 }]).ok).toBe(false);
    expect(validateCount([{ ingredient_id: a, counted_ml: 10_000_000 }]).ok).toBe(true);
    expect(validateCount([{ ingredient_id: "", counted_ml: 1 }]).ok).toBe(false);
    expect(validateCount([{ ingredient_id: a, counted_ml: 1 }], "x".repeat(200)).ok).toBe(true);
    expect(validateCount([{ ingredient_id: a, counted_ml: 1 }], "x".repeat(201)).ok).toBe(false);
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ingredient_id: `id${i}`, counted_ml: 1 }));
    expect(validateCount(many(300)).ok).toBe(true);
    expect(validateCount(many(301)).ok).toBe(false);
  });
  it("the register's range: real days, in order, at most 93", () => {
    expect(spanDays("2026-12-01", "2026-12-01")).toBe(1);
    expect(spanDays("2026-09-30", "2026-12-31")).toBe(93);
    expect(validateRegisterRange("2026-12-01", "2026-12-12").ok).toBe(true);
    expect(validateRegisterRange("2026-12-12", "2026-12-01").ok).toBe(false);
    expect(validateRegisterRange("2026-09-30", "2026-12-31").ok).toBe(true);    // 93 days
    expect(validateRegisterRange("2026-09-29", "2026-12-31").ok).toBe(false);   // 94
    expect(validateRegisterRange("2026-13-01", "2026-12-01").ok).toBe(false);
    expect(validateRegisterRange("", "").ok).toBe(false);
  });
});

describe("bar tabs (T5)", () => {
  it("a tab needs the guest's name; phone is optional and loose", () => {
    expect(validateTabName("  Ravi   Kumar ", "")).toEqual({ ok: true, value: { name: "Ravi Kumar", phone: null } });
    expect(validateTabName("Ravi", "+91 98765 43210")).toEqual({ ok: true, value: { name: "Ravi", phone: "+91 98765 43210" } });
    const none = validateTabName("   ");
    expect(!none.ok && none.error).toBe("Type the guest's name for the tab.");
    expect(validateTabName(undefined).ok).toBe(false);
    expect(validateTabName("x".repeat(TAB_NAME_MAX)).ok).toBe(true);
    expect(validateTabName("x".repeat(TAB_NAME_MAX + 1)).ok).toBe(false);
    expect(validateTabName("Ravi", "12345").ok).toBe(false);
    expect(validateTabName("Ravi", "123456").ok).toBe(true);
    expect(validateTabName("Ravi", "1".repeat(16)).ok).toBe(false);
    expect(validateTabName("Ravi", "98a76543").ok).toBe(false);
  });
  it("a bar tab is an open dine_in order with no table", () => {
    expect(isBarTab({ type: "dine_in", table_id: null, status: "open" })).toBe(true);
    expect(isBarTab({ type: "dine_in", table_id: "t1", status: "open" })).toBe(false);
    expect(isBarTab({ type: "takeaway", table_id: null, status: "open" })).toBe(false);
    expect(isBarTab({ type: "dine_in", table_id: null, status: "paid" })).toBe(false);
  });
  it("who sees a tab's phone and bills it", () => {
    for (const r of ["owner", "manager", "cashier"]) expect(seesBarMoney(r, null)).toBe(true);
    expect(seesBarMoney("supervisor", "bar_manager")).toBe(true);
    expect(seesBarMoney("waiter", null)).toBe(false);
    expect(seesBarMoney("supervisor", "head_waiter")).toBe(false);
    expect(seesBarMoney(null, undefined)).toBe(false);
  });
});

import { happyHourPct, happyPrice, validateHappyHour, happyHourLabel, happyHourStatus, type HappyHour } from "@dineflow/shared";

describe("happy hour (0224)", () => {
  const at = (day: string, hm: string) => new Date(`2026-12-${day}T${hm}:00+05:30`);   // 2026-12-11 is a Friday
  const late: HappyHour = { on: true, days: [5], from: "22:00", to: "01:00", pct: 20 };

  it("a window past midnight: the evening is the ticked day's, the small hours belong to the day before", () => {
    expect(happyHourPct(late, at("11", "23:00"))).toBe(20);
    expect(happyHourPct(late, at("12", "00:30"))).toBe(20);
    expect(happyHourPct(late, at("12", "01:00"))).toBe(0);   // to is exclusive
    expect(happyHourPct(late, at("11", "22:00"))).toBe(20);  // from is inclusive
    expect(happyHourPct(late, at("11", "21:59"))).toBe(0);
    expect(happyHourPct(late, at("12", "23:00"))).toBe(0);   // Saturday evening: Saturday is not ticked
    expect(happyHourPct(late, at("10", "23:00"))).toBe(0);   // Thursday
    expect(happyHourPct(late, at("11", "00:30"))).toBe(0);   // Friday's small hours belong to Thursday
  });
  it("is read in India time, whatever zone the Date came from", () => {
    expect(happyHourPct(late, new Date("2026-12-11T17:30:00Z"))).toBe(20);   // 23:00 IST
    expect(happyHourPct(late, new Date("2026-12-11T22:00:00Z"))).toBe(0);    // 03:30 IST Saturday
  });
  it("a same-day window, and Sunday's small hours wrap to Monday", () => {
    const h: HappyHour = { on: true, days: [1, 2, 3, 4, 5], from: "17:00", to: "19:00", pct: 30 };
    expect(happyHourPct(h, at("11", "17:00"))).toBe(30);
    expect(happyHourPct(h, at("11", "18:59"))).toBe(30);
    expect(happyHourPct(h, at("11", "19:00"))).toBe(0);
    expect(happyHourPct(h, at("12", "18:00"))).toBe(0);      // Saturday
    expect(happyHourPct({ ...late, days: [7] }, at("14", "00:30"))).toBe(20);   // Monday 14 Dec 00:30 belongs to Sunday
  });
  it("off, unreadable, from = to or a % out of 1 to 90 is no happy hour", () => {
    expect(happyHourPct({ ...late, on: false }, at("11", "23:00"))).toBe(0);
    expect(happyHourPct(null, at("11", "23:00"))).toBe(0);
    expect(happyHourPct(undefined, at("11", "23:00"))).toBe(0);
    expect(happyHourPct({ ...late, pct: 95 }, at("11", "23:00"))).toBe(0);
    expect(happyHourPct({ ...late, pct: 0 }, at("11", "23:00"))).toBe(0);
    expect(happyHourPct({ ...late, from: "22:00", to: "22:00" }, at("11", "22:00"))).toBe(0);
    expect(happyHourPct({ ...late, from: "25:00" }, at("11", "23:00"))).toBe(0);
  });
  it("the price is rounded to the paise like the database", () => {
    expect(happyPrice(350, 50)).toBe(175);
    expect(happyPrice(180, 33.33)).toBe(120.01);
    expect(happyPrice(280, 20)).toBe(224);
  });
  it("validates in the database's words", () => {
    expect(validateHappyHour({ on: false })).toEqual({ ok: true, value: { on: false } });
    expect(validateHappyHour({ on: true, days: [], from: "17:00", to: "19:00", pct: 30 })).toEqual({ ok: false, error: "Tick at least one day." });
    expect(validateHappyHour({ on: true, days: [8], from: "17:00", to: "19:00", pct: 30 })).toEqual({ ok: false, error: "A day is Monday (1) to Sunday (7)." });
    expect(validateHappyHour({ on: true, days: [1], from: "5pm", to: "19:00", pct: 30 })).toEqual({ ok: false, error: "A time is HH:MM, 00:00 to 23:59." });
    expect(validateHappyHour({ on: true, days: [1], from: "17:00", to: "17:00", pct: 30 })).toEqual({ ok: false, error: "The happy hour starts and ends at different times." });
    expect(validateHappyHour({ on: true, days: [1], from: "17:00", to: "19:00", pct: 91 })).toEqual({ ok: false, error: "The happy hour takes 1 to 90 % off." });
    expect(validateHappyHour({ on: true, days: [1], from: "17:00", to: "19:00", pct: "" })).toEqual({ ok: false, error: "The happy hour takes 1 to 90 % off." });
    expect(validateHappyHour({ on: true, days: [3, 1, 3], from: "17:00", to: "19:00", pct: "30.456" })).toEqual({ ok: true, value: { on: true, days: [1, 3], from: "17:00", to: "19:00", pct: 30.46 } });
  });
  it("labels the window and says where it stands", () => {
    expect(happyHourLabel({ on: true, days: [1, 2, 3, 4, 5], from: "17:00", to: "19:00", pct: 30 })).toBe("Mon–Fri · 17:00–19:00 · 30 % off liquor");
    expect(happyHourLabel({ on: true, days: [5, 6], from: "22:00", to: "01:00", pct: 20 })).toBe("Fri, Sat · 22:00–01:00 · 20 % off liquor");
    expect(happyHourStatus(late, at("11", "23:00"))).toBe("On now — 20 % off liquor until 01:00");
    expect(happyHourStatus(late, at("11", "12:00"))).toBe("Next: Fri 22:00");
    expect(happyHourStatus(late, at("11", "23:59")).startsWith("On now")).toBe(true);
    expect(happyHourStatus({ ...late, on: false }, at("11", "23:00"))).toBe("Off");
    expect(happyHourStatus(null, at("11", "23:00"))).toBe("Off");
  });
});
