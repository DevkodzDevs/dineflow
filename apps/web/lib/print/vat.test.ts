import { describe, expect, it } from "vitest";
import { buildBill, type BillData } from "./escpos";
import { billHtml } from "./html";
import { vatPrint } from "./vatPrint";

/* 0221 — liquor on the printed bill. The figures are the dry run's bills (generate_bill on a rolled-back copy of the live
   database): a thali and a whisky at 10% off with the 10% service charge; a whisky alone; and two VAT rates. */
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const restaurant = { name: "Anna Bar", gstin: "33AAAAA0000A1Z5", gstScheme: "regular", stateCode: "33" };
const head = { restaurant, title: "Tax invoice", billNo: "BILL-0021", when: "11/12/2026, 21:40", tableOrType: "T4", gstRate: 5, vatTin: "33VAT12345" };
const mixed: BillData = {
  ...head,
  items: [{ name: "Probe Thali", qty: 1, price: 500 }, { name: "Single malt 60 ml", qty: 1, price: 1000, liquor: true }],
  subtotal: 1500, discount: 150, service: 135, cgst: 12.38, sgst: 12.38, roundOff: -0.31, total: 1653,
  taxLines: [{ rate: 5, base: 495, cgst: 12.38, sgst: 12.38 }],
  vatBase: 990, vat: 143.55, vatLines: [{ rate: 14.5, base: 990, vat: 143.55 }],
};
const food: BillData = {
  ...head, vatTin: undefined,
  items: [{ name: "Masala dosa", qty: 2, price: 90 }], subtotal: 180, discount: 0, cgst: 4.5, sgst: 4.5, roundOff: 0, total: 189,
};
const row = (s: string, left: string, right: string) => new RegExp(`${left.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} +${right.replace(/[.\\-]/g, "\\$&")}\\n`).test(s);

describe("vatPrint", () => {
  it("a bill with no liquor gets nothing — it prints as it always did", () => {
    expect(vatPrint(food, food.items)).toBeNull();
    expect(vatPrint({ ...food, vatBase: 0, vat: 0, vatLines: [] }, food.items)).toBeNull();
  });
  it("food's taxable value is the base less the liquor's share; one rate prints without its base", () => {
    const v = vatPrint(mixed, mixed.items)!;
    expect(v.foodBase).toBe(495);
    expect(v.sections.map((s) => [s.title, s.items.length])).toEqual([["Food", 1], ["Liquor (VAT)", 1]]);
    expect(v.rows).toEqual([{ label: "VAT @14.5%", amount: 143.55 }]);
  });
  it("several VAT rates print one row each, with what each was charged on", () => {
    const v = vatPrint({ subtotal: 1600, vatBase: 1636.8, vat: 209.72, vatLines: [{ rate: 10, base: 613.8, vat: 61.38 }, { rate: 14.5, base: 1023, vat: 148.34 }] }, [{ liquor: true }])!;
    expect(v.rows).toEqual([{ label: "VAT @10% on 613.80", amount: 61.38 }, { label: "VAT @14.5% on 1023.00", amount: 148.34 }]);
  });
});

describe("the printed bill with liquor (ESC/POS text)", () => {
  it("prints the food with its GST and the liquor with its VAT, the VAT TIN under the GSTIN, and adds up", () => {
    const s = text(buildBill(mixed));
    expect(s).toContain("GSTIN 33AAAAA0000A1Z5\nVAT TIN 33VAT12345\n");
    expect(s.indexOf("FOOD\n")).toBeLessThan(s.indexOf("Probe Thali"));
    expect(s.indexOf("LIQUOR (VAT)\n")).toBeGreaterThan(s.indexOf("Probe Thali"));
    expect(s.indexOf("LIQUOR (VAT)\n")).toBeLessThan(s.indexOf("Single malt"));
    expect(row(s, "Food taxable value", "495.00")).toBe(true);
    expect(row(s, "CGST @2.5%", "12.38")).toBe(true);
    expect(row(s, "SGST @2.5%", "12.38")).toBe(true);
    expect(row(s, "Liquor value for VAT", "990.00")).toBe(true);
    expect(row(s, "VAT @14.5%", "143.55")).toBe(true);
    expect(row(s, "Round off", "-0.31")).toBe(true);
    // what the guest reads adds up: 495 + 12.38 + 12.38 + 990 + 143.55 − 0.31 = 1653
    expect(Math.round((495 + 12.38 + 12.38 + 990 + 143.55 - 0.31) * 100) / 100).toBe(1653);
  });
  it("a bill that is all liquor has no GST rows and no food heading", () => {
    const s = text(buildBill({ ...head, items: [{ name: "Single malt 60 ml", qty: 1, price: 1000, liquor: true }], subtotal: 1000, discount: 0, cgst: 0, sgst: 0, roundOff: 0, total: 1145, taxLines: [], vatBase: 1000, vat: 145, vatLines: [{ rate: 14.5, base: 1000, vat: 145 }] }));
    expect(s).not.toContain("CGST");
    expect(s).not.toContain("SGST");
    expect(s).not.toContain("FOOD\n");
    expect(s).not.toContain("Food taxable value");
    expect(s).toContain("LIQUOR (VAT)\n");
    expect(row(s, "VAT @14.5%", "145.00")).toBe(true);
  });
  it("two VAT rates print a row each", () => {
    const s = text(buildBill({ ...mixed, vatBase: 1636.8, vat: 209.72, vatLines: [{ rate: 10, base: 613.8, vat: 61.38 }, { rate: 14.5, base: 1023, vat: 148.34 }] }));
    expect(row(s, "VAT @10% on 613.80", "61.38")).toBe(true);
    expect(row(s, "VAT @14.5% on 1023.00", "148.34")).toBe(true);
  });
  it("a bill with no liquor prints byte for byte as before — VAT fields at zero and a VAT TIN change nothing", () => {
    const before = buildBill(food);
    expect(Array.from(buildBill({ ...food, vatBase: 0, vat: 0, vatLines: [], vatTin: "33VAT12345" }))).toEqual(Array.from(before));
    const s = text(before);
    expect(s).not.toMatch(/VAT|FOOD|LIQUOR|Food taxable/);
    expect(row(s, "CGST @2.5%", "4.50")).toBe(true);
  });
});

describe("the printed bill with liquor (browser print)", () => {
  it("shows the VAT row, the VAT TIN (escaped) and both headings", () => {
    const h = billHtml({ ...mixed, vatTin: "<b>33VAT</b>" });
    expect(h).toContain('<div class="c">VAT TIN &lt;b&gt;33VAT&lt;/b&gt;</div>');
    expect(h).toContain('<div class="b">FOOD</div>');
    expect(h).toContain('<div class="b">LIQUOR (VAT)</div>');
    expect(h).toContain("<span>Food taxable value</span><span>495.00</span>");
    expect(h).toContain("<span>Liquor value for VAT</span><span>990.00</span>");
    expect(h).toContain("<span>VAT @14.5%</span><span>143.55</span>");
  });
  it("a bill with no liquor is the same page as before", () => {
    expect(billHtml({ ...food, vatBase: 0, vat: 0, vatLines: [], vatTin: "33VAT12345" })).toBe(billHtml(food));
    expect(billHtml(food)).not.toMatch(/VAT|LIQUOR|Food taxable/);
  });
});

import { creditNoteHtml } from "./html";
/* 0226: the credit note — a note on a bill with liquor prints the liquor and its VAT taken back; a note without prints as before */
describe("credit note print (0226)", () => {
  const cnHead = { restaurant, cnNo: "CN-0004", when: "12/12/2026, 22:10", billNo: "BILL-0021", billWhen: "12/12/2026", reason: "Spilt drink", amount: 457.8, taxable: 216, cgst: 5.4, sgst: 5.4, method: "cash" };
  it("with liquor: the liquor (outside GST), the VAT and the VAT TIN", () => {
    const h = creditNoteHtml({ ...cnHead, vatBase: 210, vat: 21, vatTin: "33VAT12345" });
    expect(h).toContain("Liquor (outside GST)</span><span>210.00"); expect(h).toContain("VAT on liquor</span><span>21.00"); expect(h).toContain("VAT TIN 33VAT12345");
  });
  it("without liquor: byte for byte what it printed before", () => {
    expect(creditNoteHtml({ ...cnHead, vatBase: 0, vat: 0, vatTin: "33VAT12345" })).toBe(creditNoteHtml(cnHead));
    expect(creditNoteHtml(cnHead)).not.toContain("Liquor");
  });
});
