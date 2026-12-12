import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bottlesLabel, validateBrand, validateMeasures, DEFAULT_BAR_MEASURES, costPerUnit, ingredientSchema, isLiquorKind, LIQUOR_KINDS, LIQUOR_LABEL, measureCost, parseRecipeMult } from "@dineflow/shared";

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
