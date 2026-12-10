import { describe, it, expect } from "vitest";
import { computeBill, billTax, billVat, liquorBase, r2 } from "@dineflow/shared";

/* The bill's preview against the bill the database raised (0146 dry run, 2026-10-29): the same lines, the same totals. */
describe("computeBill = generate_bill", () => {
  it("rounds as Postgres does", () => {
    expect(r2(2.475)).toBe(2.48);
    expect(r2(-2.475)).toBe(-2.48);
    expect(r2(1.005)).toBe(1.01);
    expect(r2(0.1 + 0.2)).toBe(0.3);
  });

  it("one rate: exactly the old sum", () => {
    for (let i = 1; i <= 400; i++) for (const rate of [5, 12, 18, 28]) {
      const base = r2(i * 7.37);
      expect(billTax([{ rate, amount: 100 }], base, true).cgst).toBe(r2((base * (rate / 2)) / 100));
    }
  });

  it("two rates share the base by value, the largest takes the paise", () => {
    expect(billTax([{ rate: 5, amount: 1000 }, { rate: 18, amount: 200 }], 1080, true)).toEqual({
      cgst: 38.7, sgst: 38.7, lines: [{ rate: 5, base: 900, cgst: 22.5, sgst: 22.5 }, { rate: 18, base: 180, cgst: 16.2, sgst: 16.2 }] });
    expect(billTax([{ rate: 5, amount: 1000 }, { rate: 18, amount: 200 }], 1080, false).cgst).toBe(0);
  });

  it("a till bill: naan at the property's 5%, a dish at 18%, 10% service charge", () => {
    const b = computeBill({ lines: [{ price: 45, qty: 2 }, { price: 220, qty: 2, gstRate: 18 }], serviceChargePct: 10, gstRate: 5 });
    expect(b).toMatchObject({ subtotal: 530, serviceCharge: 53, cgst: 46.04, sgst: 46.04, roundOff: -0.08, total: 675 });
    expect(b.taxLines).toEqual([{ rate: 5, base: 99, cgst: 2.48, sgst: 2.48 }, { rate: 18, base: 484, cgst: 43.56, sgst: 43.56 }]);
  });

  it("a QR order: the offer's money off, no service charge — the guest's ₹276", () => {
    const b = computeBill({ lines: [{ price: 45, qty: 1 }, { price: 220, qty: 1, gstRate: 18 }], discountAmount: 26.5, serviceChargePct: 10, serviceCharge: false, gstRate: 5 });
    expect(b).toMatchObject({ discount: 26.5, serviceCharge: 0, cgst: 18.83, total: 276 });
  });

  it("an aggregator order (section 9(5)): no GST", () => {
    const b = computeBill({ lines: [{ price: 45, qty: 1 }, { price: 220, qty: 1, gstRate: 18 }], gstRate: 5, serviceCharge: false, collectGst: false });
    expect(b).toMatchObject({ cgst: 0, sgst: 0, total: 265 });
  });

  it("packing & delivery is taxed with the food", () => {
    const b = computeBill({ lines: [{ price: 200, qty: 1 }], gstRate: 5, charges: 40 });
    expect(b).toMatchObject({ charges: 40, cgst: 6, sgst: 6, total: 252 });
  });

  it("a caller that zeroes the rate (no GSTIN) still gets no tax", () => {
    expect(computeBill({ lines: [{ price: 100, qty: 1 }], gstRate: 0 }).total).toBe(100);
  });
});

/* 0221 (bar): liquor is outside GST, VAT on top. Every figure below is what generate_bill raised in the 0221 dry run
   (2026-12-11, rolled back): the same lines, the same discount and service charge, the same paise. */
describe("computeBill with liquor = generate_bill (0221)", () => {
  const thali = { price: 500, qty: 1 };                         // food at the property's 5%
  const mocktail = { price: 120, qty: 1, gstRate: 18 };         // food at its own 18%
  const whisky = { price: 1000, qty: 1, gstRate: 0, vatRate: 14.5 };
  const beer = { price: 300, qty: 2, gstRate: 0, vatRate: 10 };

  it("a food-only bill is unchanged: Rs 500 + 2 × Rs 120 at 18%, 10% off, service charge → 800", () => {
    const b = computeBill({ lines: [thali, { price: 120, qty: 2, gstRate: 18 }], discountPct: 10, serviceChargePct: 10, gstRate: 5 });
    expect(b).toMatchObject({ subtotal: 740, discount: 74, serviceCharge: 66.6, cgst: 33.76, sgst: 33.76, roundOff: -0.12, total: 800, vatBase: 0, vat: 0, vatLines: [] });
    expect(b.taxLines).toEqual([{ rate: 5, base: 495, cgst: 12.38, sgst: 12.38 }, { rate: 18, base: 237.6, cgst: 21.38, sgst: 21.38 }]);
  });

  it("Rs 1,000 of whisky at 14.5%: VAT 145, no GST, 1,145", () => {
    const b = computeBill({ lines: [whisky], serviceChargePct: 10, serviceCharge: false, gstRate: 5 });
    expect(b).toMatchObject({ subtotal: 1000, cgst: 0, sgst: 0, vatBase: 1000, vat: 145, roundOff: 0, total: 1145, taxLines: [] });
    expect(b.vatLines).toEqual([{ rate: 14.5, base: 1000, vat: 145 }]);
  });

  it("food Rs 500 at 5% + whisky Rs 1,000 at 14.5%, 10% off, service 10%: 495 + 24.76 + 990 + 143.55 = 1,653.31 → 1,653", () => {
    const b = computeBill({ lines: [thali, whisky], discountPct: 10, serviceChargePct: 10, gstRate: 5 });
    expect(b).toMatchObject({ subtotal: 1500, discount: 150, serviceCharge: 135, cgst: 12.38, sgst: 12.38, vatBase: 990, vat: 143.55, roundOff: -0.31, total: 1653 });
    expect(b.taxLines).toEqual([{ rate: 5, base: 495, cgst: 12.38, sgst: 12.38 }]);
    expect(b.vatLines).toEqual([{ rate: 14.5, base: 990, vat: 143.55 }]);
    // the sections add up: food + its GST + liquor + its VAT + round-off = the total
    expect(r2(495 + b.cgst + b.sgst + b.vatBase + b.vat + b.roundOff)).toBe(b.total);
  });

  it("two GST rates and two VAT rates, 7% off, service on: 2,528 with every section adding up", () => {
    const b = computeBill({ lines: [thali, mocktail, whisky, beer], discountPct: 7, serviceChargePct: 10, gstRate: 5 });
    expect(b).toMatchObject({ subtotal: 2220, discount: 155.4, serviceCharge: 206.46, cgst: 23.84, sgst: 23.84, vatBase: 1636.8, vat: 209.72, roundOff: -0.46, total: 2528 });
    expect(b.taxLines).toEqual([{ rate: 5, base: 511.5, cgst: 12.79, sgst: 12.79 }, { rate: 18, base: 122.76, cgst: 11.05, sgst: 11.05 }]);
    expect(b.vatLines).toEqual([{ rate: 10, base: 613.8, vat: 61.38 }, { rate: 14.5, base: 1023, vat: 148.34 }]);
    const foodBase = b.taxLines.reduce((s, l) => s + l.base, 0);
    expect(r2(foodBase + b.vatBase)).toBe(r2(b.subtotal - b.discount + b.serviceCharge));
    expect(r2(foodBase + b.cgst + b.sgst + b.vatBase + b.vat + b.roundOff)).toBe(b.total);
  });

  it("a composition property collects no GST but still adds VAT: Rs 500 + Rs 1,000 → 1,645", () => {
    const b = computeBill({ lines: [thali, whisky], serviceCharge: false, gstRate: 5, collectGst: false });
    expect(b).toMatchObject({ cgst: 0, sgst: 0, vat: 145, total: 1645 });
    expect(b.taxLines).toEqual([{ rate: 0, base: 500, cgst: 0, sgst: 0 }]);
  });

  it("Bar VAT not set yet (0%): the liquor is its own section at 0%, nothing added", () => {
    const b = computeBill({ lines: [{ ...whisky, vatRate: 0 }], gstRate: 5 });
    expect(b).toMatchObject({ vatBase: 1000, vat: 0, total: 1000, cgst: 0 });
    expect(b.vatLines).toEqual([{ rate: 0, base: 1000, vat: 0 }]);
  });

  it("billVat with no liquor is nothing", () => {
    expect(billVat([], 0)).toEqual({ lines: [], vat: 0 });
    expect(liquorBase(1485, 1500, 0)).toBe(0);
    expect(liquorBase(1485, 1500, 1000)).toBe(990);   // liquor the larger: food's share (495) rounded first
    expect(liquorBase(100, 300, 100)).toBe(33.33);     // liquor the smaller: its own share rounded
  });
});
