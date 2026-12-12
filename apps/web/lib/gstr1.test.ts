import { describe, it, expect } from "vitest";
import { buildGstr1, spread, istDate, monthWindow, ddmmyyyy, fp, gstr1FileName, r2, type Gstr1Input, type Gstr1Bill, type Gstr1Invoice, type Gstr1CreditNote } from "./gstr1";

const GSTIN = "33ABCDE1234F1Z5", BUYER = "33PQRSX5678K1ZA", BUYER2 = "29LMNOP1234Q1Z7";
const bill = (o: Partial<Gstr1Bill> & { no: number }): Gstr1Bill => ({
  id: `b${o.no}`, date: "2026-10-05", total: 1050, byOperator: false,
  parts: [{ rate: 5, taxable: 1000, cgst: 25, sgst: 25 }],
  items: [{ hsn: null, name: "Thali", qty: 2, value: 600, rate: 5 }, { hsn: null, name: "Dosa", qty: 4, value: 400, rate: 5 }],
  ...o,
});
const base = (): Gstr1Input => ({
  gstin: GSTIN, stateCode: "33", month: "2026-10", defaultRate: 5,
  bills: [], invoices: [], creditNotes: [], documents: { bills: [], invoices: [], creditNotes: [] },
});
const two = (n: number) => Math.round(n * 100) === n * 100 || Math.abs(Math.round(n * 100) - n * 100) < 1e-6;
const everyAmount = (v: unknown): number[] => (typeof v === "number" ? [v] : Array.isArray(v) ? v.flatMap(everyAmount) : v && typeof v === "object" ? Object.values(v).flatMap(everyAmount) : []);

describe("GSTR-1 JSON — helpers", () => {
  it("spread: proportional, two decimals, the paise on the largest, sums exactly", () => {
    expect(spread(100, [1, 1, 1])).toEqual([33.34, 33.33, 33.33]);   // equal weights: the first is "largest"
    expect(spread(100, [1, 1, 2])).toEqual([25, 25, 50]);
    const eq = spread(50.01, [0, 0]); expect(eq.sort()).toEqual([25, 25.01]);   // all-zero weights share equally
    expect(spread(0, [3])).toEqual([0]); expect(spread(10, [])).toEqual([]);
    const s = spread(1234.57, [7, 3, 11]); expect(r2(s.reduce((a, b) => a + b, 0))).toBe(1234.57);
  });
  it("IST month boundaries: a bill paid at 01:00 IST on 1 November is November, 23:59 IST on 31 October is October", () => {
    expect(istDate("2026-10-31T19:30:00Z")).toBe("2026-11-01");
    expect(istDate("2026-10-31T18:29:59Z")).toBe("2026-10-31");
    expect(istDate("2026-09-30T18:30:00Z")).toBe("2026-10-01");
    const w = monthWindow("2026-10");
    expect(w).toEqual({ from: "2026-10-01", to: "2026-11-01", fromTs: "2026-10-01T00:00:00+05:30", toTs: "2026-11-01T00:00:00+05:30" });
    expect(monthWindow("2026-12").toTs).toBe("2027-01-01T00:00:00+05:30");
    expect(new Date(w.fromTs).toISOString()).toBe("2026-09-30T18:30:00.000Z");
  });
  it("dates and names the portal's way", () => {
    expect(ddmmyyyy("2026-10-05")).toBe("05-10-2026"); expect(fp("2026-10")).toBe("102026");
    expect(gstr1FileName(GSTIN, "2026-03")).toBe("GSTR1-33ABCDE1234F1Z5-032026.json");
  });
});

describe("GSTR-1 JSON — the file", () => {
  it("header, and a bill outside the month is left out", () => {
    const { json, summary } = buildGstr1({ ...base(), bills: [bill({ no: 1 }), bill({ no: 2, date: "2026-11-01" })] });
    expect(json.gstin).toBe(GSTIN); expect(json.fp).toBe("102026"); expect(json.hash).toBe("hash"); expect(json.version).toMatch(/^GST/);
    expect(summary.b2cs.count).toBe(1); expect(json.b2cs).toEqual([{ sply_ty: "INTRA", rt: 5, typ: "OE", pos: "33", txval: 1000, iamt: 0, camt: 25, samt: 25, csamt: 0 }]);
  });
  it("b2cs sums per rate; a bill with two rates lands in both rows; totals reconcile to the paisa", () => {
    const bills = [
      bill({ no: 1, total: 1050 }),
      bill({ no: 2, total: 1413, parts: [{ rate: 5, taxable: 700.33, cgst: 17.51, sgst: 17.51 }, { rate: 18, taxable: 600.1, cgst: 54.01, sgst: 54.01 }], items: [{ hsn: "2202", name: "Cola", qty: 3, value: 600.1, rate: 18 }, { hsn: null, name: "Meal", qty: 1, value: 700.33, rate: 5 }] }),
    ];
    const { json, summary } = buildGstr1({ ...base(), bills });
    expect(json.b2cs.map((r) => [r.rt, r.txval, r.camt, r.samt])).toEqual([[5, 1700.33, 42.51, 42.51], [18, 600.1, 54.01, 54.01]]);
    expect(summary.totals).toEqual({ taxable: 2300.43, cgst: 96.52, sgst: 96.52 });
    const hsnTx = r2(json.hsn.data.reduce((a, r) => a + r.txval, 0)); expect(hsnTx).toBe(2300.43);
    expect(json.hsn.data.find((r) => r.hsn_sc === "2202")).toMatchObject({ uqc: "NOS", qty: 3, txval: 600.1, rt: 18, camt: 54.01, desc: "Cola" });
    expect(json.hsn.data.find((r) => r.hsn_sc === "996331" && r.rt === 5)).toMatchObject({ uqc: "OTH", qty: 7, txval: 1700.33, camt: 42.51 });
    expect(everyAmount(json).every(two)).toBe(true);
  });
  it("b2b: grouped by buyer GSTIN, one inv per invoice with items per rate, dated DD-MM-YYYY; its bill is not in b2cs again", () => {
    const inv: Gstr1Invoice = { id: "i1", no: 7, kind: "dining", date: "2026-10-09", billId: "b1", buyerGstin: ` ${BUYER.toLowerCase()} `, buyerName: "Acme", total: 1050, taxable: 1000, cgst: 25, sgst: 25,
      lines: [{ sac: "996331", description: "Thali", qty: 2, taxable: 600, rate: 5, gst: 30 }, { sac: "996331", description: "Dosa", qty: 4, taxable: 400, rate: 5, gst: 20 }] };
    const inv2: Gstr1Invoice = { ...inv, id: "i2", no: 8, billId: null, kind: "stay", date: "2026-10-12", total: 3420, taxable: 3000, cgst: 210, sgst: 210,
      lines: [{ sac: "996311", description: "Room", qty: 2, taxable: 2000, rate: 12, gst: 240 }, { sac: "999721", description: "Spa", qty: 1, taxable: 1000, rate: 18, gst: 180 }] };
    const inv3: Gstr1Invoice = { ...inv, id: "i3", no: 9, billId: "b2", buyerGstin: BUYER2, date: "2026-10-20" };
    const { json, summary } = buildGstr1({ ...base(), bills: [bill({ no: 1 }), bill({ no: 2 }), bill({ no: 3 })], invoices: [inv, inv2, inv3] });
    expect(json.b2b.map((g) => g.ctin)).toEqual([BUYER2, BUYER]);
    const acme = json.b2b.find((g) => g.ctin === BUYER)!;
    expect(acme.inv.map((i) => i.inum)).toEqual(["INV-00007", "INV-00008"]);
    expect(acme.inv[0]).toMatchObject({ idt: "09-10-2026", val: 1050, pos: "33", rchrg: "N", inv_typ: "R", itms: [{ num: 1, itm_det: { txval: 1000, rt: 5, iamt: 0, camt: 25, samt: 25, csamt: 0 } }] });
    expect(acme.inv[1].itms.map((x) => x.itm_det)).toEqual([{ txval: 2000, rt: 12, iamt: 0, camt: 120, samt: 120, csamt: 0 }, { txval: 1000, rt: 18, iamt: 0, camt: 90, samt: 90, csamt: 0 }]);
    expect(json.b2b.find((g) => g.ctin === BUYER2)!.inv[0].pos).toBe("29");
    // three bills, two have B2B invoices: one bill left in b2cs
    expect(summary.b2cs.count).toBe(1); expect(json.b2cs[0].txval).toBe(1000);
    expect(summary.b2b).toEqual({ count: 3, taxable: 5000, cgst: 260, sgst: 260 });
    expect(summary.totals).toEqual({ taxable: 6000, cgst: 285, sgst: 285 });
    expect(r2(json.hsn.data.reduce((a, r) => a + r.txval, 0))).toBe(6000);
    expect(json.hsn.data.find((r) => r.hsn_sc === "996311")).toMatchObject({ desc: "Accommodation", qty: 2, txval: 2000, rt: 12 });
  });
  it("a stay invoice with a header-only discount: the items are held to the header, to the paisa", () => {
    const inv: Gstr1Invoice = { id: "s1", no: 20, kind: "stay", date: "2026-10-03", billId: null, buyerGstin: null, buyerName: null, total: 9496, taxable: 9000, cgst: 243, sgst: 243,
      lines: [{ sac: "996311", description: "Room", qty: 3, taxable: 8400, rate: 5, gst: 420 }, { sac: "999721", description: "Laundry", qty: 1, taxable: 350, rate: 18, gst: 63 }, { sac: "996331", description: "Dinner", qty: 1, taxable: 860, rate: 5, gst: 43 }] };
    const { json, summary } = buildGstr1({ ...base(), invoices: [inv] });
    expect(r2(json.b2cs.reduce((a, r) => a + r.txval, 0))).toBe(9000);
    expect(r2(json.b2cs.reduce((a, r) => a + r.camt + r.samt, 0))).toBe(486);
    expect(summary.b2cs).toEqual({ count: 1, taxable: 9000, cgst: 243, sgst: 243 });
    expect(everyAmount(json).every(two)).toBe(true);
  });
  it("9(5): Swiggy / Zomato bills are out of b2cs and hsn, reported in the summary; table 14(b) only with the operator's GSTIN", () => {
    const eco = bill({ no: 5, byOperator: true, operator: "Zomato", total: 420, parts: [{ rate: 0, taxable: 420, cgst: 0, sgst: 0 }] });
    const a = buildGstr1({ ...base(), bills: [bill({ no: 1 }), eco] });
    expect(a.json.b2cs).toHaveLength(1); expect(a.json.b2cs[0].txval).toBe(1000); expect(a.json.nil).toBeUndefined(); expect(a.json.supeco).toBeUndefined();
    expect(a.summary.eco).toEqual({ count: 1, value: 420, operators: ["Zomato"] });
    expect(r2(a.json.hsn.data.reduce((s, r) => s + r.txval, 0))).toBe(1000);
    const b = buildGstr1({ ...base(), bills: [eco], operatorGstins: { Zomato: BUYER2 } });
    expect(b.json.supeco).toEqual({ paytx: [{ etin: BUYER2, suppval: 420, igst: 0, cgst: 0, sgst: 0, cess: 0 }] });
  });
  it("credit notes: to a registered buyer → cdnr (ntty C); to a walk-in → netted in b2cs; both in the totals", () => {
    const inv: Gstr1Invoice = { id: "i1", no: 7, kind: "dining", date: "2026-10-09", billId: "b1", buyerGstin: BUYER, buyerName: "Acme", total: 1050, taxable: 1000, cgst: 25, sgst: 25, lines: [] };
    const cn1: Gstr1CreditNote = { id: "c1", no: 3, date: "2026-10-10", amount: 210, taxable: 200, cgst: 5, sgst: 5, parts: [{ rate: 5, taxable: 200, cgst: 5, sgst: 5 }], buyerGstin: BUYER };
    const cn2: Gstr1CreditNote = { id: "c2", no: 4, date: "2026-10-11", amount: 105, taxable: 100, cgst: 2.5, sgst: 2.5, parts: null, buyerGstin: null };
    const cn3: Gstr1CreditNote = { ...cn2, id: "c3", no: 5, date: "2026-11-02" };
    const { json, summary } = buildGstr1({ ...base(), bills: [bill({ no: 1 }), bill({ no: 2 })], invoices: [inv], creditNotes: [cn1, cn2, cn3] });
    expect(json.cdnr).toEqual([{ ctin: BUYER, nt: [{ ntty: "C", nt_num: "CN-0003", nt_dt: "10-10-2026", val: 210, pos: "33", rchrg: "N", inv_typ: "R", itms: [{ num: 1, itm_det: { txval: 200, rt: 5, iamt: 0, camt: 5, samt: 5, csamt: 0 } }] }] }]);
    expect(json.b2cs).toEqual([{ sply_ty: "INTRA", rt: 5, typ: "OE", pos: "33", txval: 900, iamt: 0, camt: 22.5, samt: 22.5, csamt: 0 }]);
    expect(summary.cdnr).toEqual({ count: 1, taxable: 200, cgst: 5, sgst: 5 }); expect(summary.netted).toEqual({ count: 1, taxable: 100, cgst: 2.5, sgst: 2.5 });
    expect(summary.totals).toEqual({ taxable: 1700, cgst: 42.5, sgst: 42.5 });
  });
  it("0% value goes to nil, not to a 0% b2cs row", () => {
    const { json, summary } = buildGstr1({ ...base(), bills: [bill({ no: 1, total: 300, parts: [{ rate: 0, taxable: 300, cgst: 0, sgst: 0 }], items: [] })] });
    expect(json.b2cs).toEqual([]); expect(json.nil).toEqual({ inv: [{ sply_ty: "INTRAB2C", expt_amt: 0, nil_amt: 300, ngsup_amt: 0 }] }); expect(summary.nil).toBe(300);
  });
  /* 0221: the dry run's bills — a thali with a whisky (10% off, 10% service charge: food 495 at 5%, liquor 990 at 14.5% VAT)
     and a whisky alone (liquor 1000, no GST part). Liquor is a non-GST supply: table 8 ngsup_amt, never b2cs or hsn. */
  it("liquor is a non-GST supply: its value in nil.ngsup_amt, none of it in b2cs or hsn", () => {
    const mixed = bill({ no: 1, total: 1653, parts: [{ rate: 5, taxable: 495, cgst: 12.38, sgst: 12.38 }], vatBase: 990, vat: 143.55,
      items: [{ hsn: null, name: "Thali", qty: 1, value: 500, rate: 5 }, { hsn: "2208", name: "Whisky 60 ml", qty: 1, value: 1000, rate: 0, liquor: true }] });
    const whisky = bill({ no: 2, total: 1145, parts: [], vatBase: 1000, vat: 145, items: [{ hsn: "2208", name: "Whisky 60 ml", qty: 1, value: 1000, rate: 0, liquor: true }] });
    const { json, summary } = buildGstr1({ ...base(), bills: [mixed, whisky, bill({ no: 3 })] });
    expect(json.b2cs).toEqual([{ sply_ty: "INTRA", rt: 5, typ: "OE", pos: "33", txval: 1495, iamt: 0, camt: 37.38, samt: 37.38, csamt: 0 }]);
    expect(json.nil).toEqual({ inv: [{ sply_ty: "INTRAB2C", expt_amt: 0, nil_amt: 0, ngsup_amt: 1990 }] });
    expect(json.hsn.data.map((r) => r.hsn_sc)).toEqual(["996331"]);   // no 2208 row: liquor is not in table 12
    expect(r2(json.hsn.data.reduce((a, r) => a + r.txval, 0))).toBe(1495);
    expect(summary.nonGst).toEqual({ count: 2, value: 1990, vat: 288.55 });
    expect(summary.nil).toBe(0); expect(summary.totals).toEqual({ taxable: 1495, cgst: 37.38, sgst: 37.38 });
  });
  it("a liquor line beside a 0% dish (composition) is not that dish's HSN row; 0% food stays nil_amt", () => {
    const b = bill({ no: 1, total: 1500, parts: [{ rate: 0, taxable: 500, cgst: 0, sgst: 0 }], vatBase: 1000, vat: 145,
      items: [{ hsn: "1006", name: "Rice", qty: 1, value: 500, rate: 0 }, { hsn: "2208", name: "Whisky", qty: 1, value: 1000, rate: 0, liquor: true }] });
    const { json } = buildGstr1({ ...base(), bills: [b] });
    expect(json.nil).toEqual({ inv: [{ sply_ty: "INTRAB2C", expt_amt: 0, nil_amt: 500, ngsup_amt: 1000 }] });
    expect(json.hsn.data).toEqual([{ num: 1, hsn_sc: "1006", desc: "Rice", uqc: "NOS", qty: 1, txval: 500, rt: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 }]);
  });
  it("a month with no liquor writes no ngsup and reports nonGst as nothing", () => {
    const { json, summary } = buildGstr1({ ...base(), bills: [bill({ no: 1 })] });
    expect(json.nil).toBeUndefined(); expect(summary.nonGst).toEqual({ count: 0, value: 0, vat: 0 });
  });
  it("an older bill (no items, no tax lines) still reaches hsn under 996331", () => {
    const { json } = buildGstr1({ ...base(), bills: [bill({ no: 1, items: [], parts: [{ rate: 5, taxable: 1000, cgst: 25, sgst: 25 }] })] });
    expect(json.hsn.data).toEqual([{ num: 1, hsn_sc: "996331", desc: "Restaurant service", uqc: "OTH", qty: 0, txval: 1000, rt: 5, iamt: 0, camt: 25, samt: 25, csamt: 0 }]);
  });
  it("doc_issue: from, to, how many, cancelled (voided and gaps), net — bills and invoices under 1, credit notes under 5", () => {
    const { json } = buildGstr1({ ...base(), documents: { bills: [{ no: 101, cancelled: false }, { no: 102, cancelled: true }, { no: 104, cancelled: false }], invoices: [12, 13], creditNotes: [3] } });
    expect(json.doc_issue.doc_det).toEqual([
      { doc_num: 1, docs: [{ num: 1, from: "BILL-0101", to: "BILL-0104", totnum: 4, cancel: 2, net_issue: 2 }, { num: 2, from: "INV-00012", to: "INV-00013", totnum: 2, cancel: 0, net_issue: 2 }] },
      { doc_num: 5, docs: [{ num: 1, from: "CN-0003", to: "CN-0003", totnum: 1, cancel: 0, net_issue: 1 }] },
    ]);
    expect(buildGstr1(base()).json.doc_issue.doc_det).toEqual([]);
  });
  it("an empty month is a valid, empty file", () => {
    const { json, summary, fileName } = buildGstr1(base());
    expect(json.b2b).toEqual([]); expect(json.b2cs).toEqual([]); expect(json.cdnr).toEqual([]); expect(json.hsn.data).toEqual([]);
    expect(summary.totals).toEqual({ taxable: 0, cgst: 0, sgst: 0 }); expect(fileName).toBe("GSTR1-33ABCDE1234F1Z5-102026.json");
    expect(() => JSON.stringify(json)).not.toThrow();
  });
});

/* 0225: liquor charged to a room — a stay invoice's liquor line (liquor: true, GST 0) and its vatBase / vat. The 0225 dry
   run's shape: the room at 12 %, ₹700 of liquor at 10 % VAT. */
describe("GSTR-1 JSON — liquor charged to a room (0225)", () => {
  const stay = (o: Partial<Gstr1Invoice> = {}): Gstr1Invoice => ({ id: "s9", no: 30, kind: "stay", date: "2026-10-12", billId: null, buyerGstin: null, buyerName: null,
    total: 3010, taxable: 2000, cgst: 120, sgst: 120, vatBase: 700, vat: 70,
    lines: [{ sac: "996311", description: "Room 101 · 2 nights", qty: 2, taxable: 2000, rate: 12, gst: 240 },
            { sac: null, description: "Liquor · order #4 (VAT 10%)", qty: 1, taxable: 700, rate: 0, gst: 0, liquor: true }], ...o });
  it("B2C: the room in b2cs at its rate, the liquor in ngsup_amt — not a 0 % row, not nil, not HSN", () => {
    const { json, summary } = buildGstr1({ ...base(), invoices: [stay()] });
    expect(json.b2cs).toEqual([{ sply_ty: "INTRA", rt: 12, typ: "OE", pos: "33", txval: 2000, iamt: 0, camt: 120, samt: 120, csamt: 0 }]);
    expect(json.nil).toEqual({ inv: [{ sply_ty: "INTRAB2C", expt_amt: 0, nil_amt: 0, ngsup_amt: 700 }] });
    expect(json.hsn.data.map((r) => [r.hsn_sc, r.txval])).toEqual([["996311", 2000]]);
    expect(summary.nonGst).toEqual({ count: 1, value: 700, vat: 70 }); expect(summary.nil).toBe(0);
    expect(summary.totals).toEqual({ taxable: 2000, cgst: 120, sgst: 120 });
  });
  it("B2B: the buyer's invoice carries the room only as items; the liquor is INTRAB2B ngsup", () => {
    const { json, summary } = buildGstr1({ ...base(), invoices: [stay({ buyerGstin: BUYER, buyerName: "Acme" })] });
    expect(json.b2b[0].inv[0].itms).toEqual([{ num: 1, itm_det: { txval: 2000, rt: 12, iamt: 0, camt: 120, samt: 120, csamt: 0 } }]);
    expect(json.b2b[0].inv[0].val).toBe(3010);
    expect(json.nil).toEqual({ inv: [{ sply_ty: "INTRAB2B", expt_amt: 0, nil_amt: 0, ngsup_amt: 700 }] });
    expect(json.b2cs).toEqual([]); expect(summary.nonGst).toEqual({ count: 1, value: 700, vat: 70 });
  });
});

/* 0226: a credit note on a bill with liquor takes its share of the liquor back out of table 8; the note's GST part is netted
   in b2cs as before. The dry run's mixed bill: food ₹720 at 5 %, rum ₹700 at 10 % VAT; a 30 % note took ₹210 + VAT ₹21. */
describe("GSTR-1 JSON — a credit note on a bill with liquor (0226)", () => {
  const mixed = bill({ no: 1, total: 1526, parts: [{ rate: 5, taxable: 720, cgst: 18, sgst: 18 }], vatBase: 700, vat: 70,
    items: [{ hsn: null, name: "Thali", qty: 2, value: 720, rate: 5 }, { hsn: "2208", name: "Rum 60 ml", qty: 2, value: 700, rate: 0, liquor: true }] });
  const cn: Gstr1CreditNote = { id: "c1", no: 4, date: "2026-10-12", amount: 457.8, taxable: 216, cgst: 5.4, sgst: 5.4, parts: [{ rate: 5, taxable: 216, cgst: 5.4, sgst: 5.4 }], buyerGstin: null, vatBase: 210, vat: 21 };
  it("ngsup is the bills' liquor less the note's; the GST part is netted in b2cs as before", () => {
    const { json, summary } = buildGstr1({ ...base(), bills: [mixed], creditNotes: [cn] });
    expect(json.nil).toEqual({ inv: [{ sply_ty: "INTRAB2C", expt_amt: 0, nil_amt: 0, ngsup_amt: 490 }] });
    expect(json.b2cs).toEqual([{ sply_ty: "INTRA", rt: 5, typ: "OE", pos: "33", txval: 504, iamt: 0, camt: 12.6, samt: 12.6, csamt: 0 }]);
    expect(summary.nonGst).toEqual({ count: 1, value: 490, vat: 49 });
  });
  it("a note with no liquor leaves table 8 alone", () => {
    const { json } = buildGstr1({ ...base(), bills: [mixed], creditNotes: [{ ...cn, vatBase: undefined, vat: undefined, amount: 226.8 }] });
    expect(json.nil).toEqual({ inv: [{ sply_ty: "INTRAB2C", expt_amt: 0, nil_amt: 0, ngsup_amt: 700 }] });
  });
});
