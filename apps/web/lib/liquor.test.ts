import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { costPerUnit, ingredientSchema, isLiquorKind, LIQUOR_KINDS, LIQUOR_LABEL, measureCost, parseRecipeMult } from "@dineflow/shared";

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
