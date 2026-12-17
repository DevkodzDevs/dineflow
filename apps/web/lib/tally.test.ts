import { describe, it, expect } from "vitest";
import { saleLines, expenseLines, tallyVouchers, tallyLedgers, balances, withDefaults, DEFAULT_LEDGERS, type SaleDay, type Expense } from "./tally";

const L = DEFAULT_LEDGERS;
const day: SaleDay = { day: "2026-10-16", bills: 3, first: 101, last: 103, taxable: 1000, service: 50, cgst: 26.25, sgst: 26.25, round_off: -0.5, total: 1102, paid: { cash: 600, upi: 502 } };

describe("Tally export", () => {
  it("a day's sales voucher balances: payments debited, sales and tax credited", () => {
    const l = saleLines(day, L);
    expect(balances(l)).toBe(true);
    expect(l).toContainEqual({ ledger: "Cash", amount: -600 });
    expect(l).toContainEqual({ ledger: "UPI Collections", amount: -502 });
    expect(l).toContainEqual({ ledger: "Food Sales", amount: 1000 });
    expect(l).toContainEqual({ ledger: "Round Off", amount: -0.5 });
  });
  it("anything the named ledgers do not cover (a promise fee) is Other income, still balanced", () => {
    const l = saleLines({ ...day, total: 1132, paid: { card: 1132 } }, L);
    expect(balances(l)).toBe(true);
    expect(l).toContainEqual({ ledger: "Other Income", amount: 30 });
  });
  it("paid more than billed: the gap keeps the voucher balanced", () => {
    expect(balances(saleLines({ ...day, paid: { cash: 1200 } }, L))).toBe(true);
  });
  it("an expense: net and input GST debited, cash or bank credited", () => {
    const e: Expense = { id: "abcdef12-0000", day: "2026-10-16", category: "Gas cylinder", payee: "HP", amount: 1995, gst: 95, method: "upi", ref: "UPI9" };
    const l = expenseLines(e, L);
    expect(balances(l)).toBe(true);
    expect(l).toEqual([{ ledger: "Gas cylinder", amount: -1900 }, { ledger: "Input GST", amount: -95 }, { ledger: "Bank Account", amount: 1995 }]);
    expect(expenseLines({ ...e, gst: 0, method: "cash" }, L).at(-1)).toEqual({ ledger: "Cash", amount: 1995 });
  });
  it("the file: Tally's sign rule, dates, escaped names, a voucher a day and per expense", () => {
    const e: Expense = { id: "abcdef12-0000", day: "2026-10-16", category: "Tea & snacks", payee: null, amount: 120, gst: 0, method: "cash", ref: null };
    const { xml, count } = tallyVouchers("Sea View <Pvt>", [day, { ...day, day: "2026-10-17", total: 0, paid: {} }], [e], withDefaults({ sales: "Restaurant Sales" }));
    expect(count).toBe(2);   // the empty day is skipped
    expect(xml).toContain("<SVCURRENTCOMPANY>Sea View &lt;Pvt&gt;</SVCURRENTCOMPANY>");
    expect(xml).toContain('VCHTYPE="Sales"'); expect(xml).toContain("<DATE>20261016</DATE>");
    expect(xml).toContain("<LEDGERNAME>Restaurant Sales</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>1000.00</AMOUNT>");
    expect(xml).toContain("<LEDGERNAME>Cash</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-600.00</AMOUNT>");
    expect(xml).toContain("<LEDGERNAME>Tea &amp; snacks</LEDGERNAME>");
  });
  it("the masters file names every ledger once, under its group", () => {
    const xml = tallyLedgers("", [{ id: "x", day: "2026-10-16", category: "Rent", payee: null, amount: 1, gst: 0, method: "bank", ref: null }], L);
    expect(xml).toContain('<LEDGER NAME="Output CGST" ACTION="Create"><NAME.LIST><NAME>Output CGST</NAME></NAME.LIST><PARENT>Duties &amp; Taxes</PARENT>');
    expect(xml).toContain('<LEDGER NAME="Rent" ACTION="Create">');
    expect(xml.match(/<LEDGER NAME="Cash"/g)).toHaveLength(1);
  });
});

import { stayLines, payMethodOf, type StayInvoice } from "./tally";
describe("Tally export — stays (0109)", () => {
  const stay: StayInvoice = { id: "i1", no: 412, kind: "stay", day: "2026-10-14", guest: "Ravi", gstin: null,
    lines: [{ sac: "996311", taxable: 8400 }, { sac: "999721", taxable: 350 }, { sac: "996331", taxable: 860 }],
    subtotal: 9610, discount: 0, cgst: 263, sgst: 263, round_off: 0, total: 10136, paid: 10093,
    payments: [{ amount: 5000, description: "Advance received" }, { amount: 5093, description: "Payment · UPI " }] };
  it("a stay voucher balances; room, food and services each to their own ledger; what is owed to debtors", () => {
    const l = stayLines(stay, DEFAULT_LEDGERS);
    expect(balances(l)).toBe(true);
    expect(l).toContainEqual({ ledger: "Room Revenue", amount: 8400 });
    expect(l).toContainEqual({ ledger: "Food Sales", amount: 860 });
    expect(l).toContainEqual({ ledger: "Guest Services", amount: 350 });
    expect(l).toContainEqual({ ledger: "UPI Collections", amount: -5093 });
    expect(l).toContainEqual({ ledger: "Other Collections", amount: -5000 });
    expect(l).toContainEqual({ ledger: "Sundry Debtors", amount: -43 });
  });
  it("a discount is debited and it still balances", () => {
    const l = stayLines({ ...stay, discount: 610, total: 9496, paid: 9496, cgst: 243, sgst: 243, payments: [{ amount: 9496, description: "Cash" }] }, DEFAULT_LEDGERS);
    expect(balances(l)).toBe(true);
    expect(l).toContainEqual({ ledger: "Discount Allowed", amount: -610 });
    expect(l).toContainEqual({ ledger: "Cash", amount: -9496 });
  });
  it("how it was paid is read from the words", () => {
    expect(["Payment · UPI", "GPay", "card payment", "Cash at desk", "Advance received"].map(payMethodOf)).toEqual(["upi", "upi", "card", "cash", "other"]);
  });
  it("the file carries a voucher per stay, numbered DF-R-<invoice>", () => {
    const { xml, count } = tallyVouchers("", [], [], DEFAULT_LEDGERS, [stay]);
    expect(count).toBe(1); expect(xml).toContain("<VOUCHERNUMBER>DF-R-412</VOUCHERNUMBER>"); expect(xml).toContain("<LEDGERNAME>Room Revenue</LEDGERNAME>");
  });
});

import { creditLines, type CreditVoucher } from "./tally";
describe("Tally export — credit notes and charges (2026-11-09)", () => {
  const cn: CreditVoucher = { id: "c1", no: 7, day: "2026-10-20", amount: 210, taxable: 200, cgst: 5, sgst: 5, method: "cash", bill_no: 412 };
  it("a credit note voucher balances: sales, CGST and SGST debited, the refund credited to where the money left", () => {
    const l = creditLines(cn, DEFAULT_LEDGERS);
    expect(balances(l)).toBe(true);
    expect(l).toEqual([{ ledger: "Food Sales", amount: -200 }, { ledger: "Output CGST", amount: -5 }, { ledger: "Output SGST", amount: -5 }, { ledger: "Cash", amount: 210 }]);
    expect(creditLines({ ...cn, method: "upi" }, DEFAULT_LEDGERS).at(-1)).toEqual({ ledger: "UPI Collections", amount: 210 });
    expect(creditLines({ ...cn, method: "card" }, DEFAULT_LEDGERS).at(-1)).toEqual({ ledger: "Card Collections", amount: 210 });
  });
  it("a paisa between the parts and the amount goes to Round off, and it still balances", () => {
    const l = creditLines({ ...cn, amount: 210.01 }, DEFAULT_LEDGERS);
    expect(balances(l)).toBe(true); expect(l).toContainEqual({ ledger: "Round Off", amount: -0.01 });
  });
  it("the file carries a Credit Note voucher per note, numbered DF-CN-<n>, on its day", () => {
    const { xml, count } = tallyVouchers("", [], [], DEFAULT_LEDGERS, [], [cn, { ...cn, id: "c2", no: 8, amount: 0 }]);
    expect(count).toBe(1);   // a zero note is skipped
    expect(xml).toContain('VCHTYPE="Credit Note"'); expect(xml).toContain("<VOUCHERNUMBER>DF-CN-7</VOUCHERNUMBER>"); expect(xml).toContain("<DATE>20261020</DATE>");
    expect(xml).toContain("<LEDGERNAME>Food Sales</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-200.00</AMOUNT>");
    expect(xml).toContain("<NARRATION>DineFlow credit note CN-0007 · bill #412 · refund by cash</NARRATION>");
  });
  it("packing & delivery charges are sales, not Other income; the voucher still balances", () => {
    const d: SaleDay = { day: "2026-10-16", bills: 2, first: 1, last: 2, taxable: 1000, service: 0, cgst: 27, sgst: 27, round_off: 0, total: 1094, paid: { upi: 1094 }, charges: 40 };
    const l = saleLines(d, DEFAULT_LEDGERS);
    expect(balances(l)).toBe(true);
    expect(l).toContainEqual({ ledger: "Food Sales", amount: 1040 });
    expect(l.find((x) => x.ledger === "Other Income")).toBeUndefined();
  });
});

/* 0221 — the bar. The dry run's mixed bill: a thali 500 and a whisky 1000 at 10% off with the 10% service charge — food
   495 (450 + its 45 of the service charge) at 5% GST, liquor 990 (900 + 90) at 14.5% VAT, round off −0.31, total 1653. */
describe("Tally export with liquor (0221)", () => {
  const bar: SaleDay = { day: "2026-12-11", bills: 1, first: 21, last: 21, taxable: 1350, service: 135, cgst: 12.38, sgst: 12.38, round_off: -0.31, total: 1653, paid: { upi: 1653 }, liquor: 900, vat: 143.55 };
  it("liquor goes to Liquor Sales and its VAT to Output VAT; food keeps Food Sales; the voucher balances to the paisa", () => {
    const l = saleLines(bar, DEFAULT_LEDGERS);
    expect(balances(l)).toBe(true);
    expect(l).toEqual([
      { ledger: "UPI Collections", amount: -1653 }, { ledger: "Food Sales", amount: 450 }, { ledger: "Liquor Sales", amount: 900 }, { ledger: "Service Charge", amount: 135 },
      { ledger: "Output CGST", amount: 12.38 }, { ledger: "Output SGST", amount: 12.38 }, { ledger: "Output VAT", amount: 143.55 }, { ledger: "Round Off", amount: -0.31 },
    ]);
    expect(l.find((x) => x.ledger === "Other Income")).toBeUndefined();   // the VAT is not other income
  });
  it("a bill that is all liquor: no GST, no food sales, still balanced", () => {
    const l = saleLines({ ...bar, taxable: 1000, service: 0, cgst: 0, sgst: 0, round_off: 0, total: 1145, paid: { cash: 1145 }, liquor: 1000, vat: 145 }, DEFAULT_LEDGERS);
    expect(balances(l)).toBe(true);
    expect(l).toEqual([{ ledger: "Cash", amount: -1145 }, { ledger: "Liquor Sales", amount: 1000 }, { ledger: "Output VAT", amount: 145 }]);
  });
  it("a day without liquor is exactly as before, and the masters file only names the bar's ledgers when asked", () => {
    expect(saleLines({ ...day, liquor: 0, vat: 0 }, L)).toEqual(saleLines(day, L));
    expect(tallyLedgers("", [], L)).not.toMatch(/Liquor Sales|Output VAT/);
    const xml = tallyLedgers("", [], L, true);
    expect(xml).toContain('<LEDGER NAME="Liquor Sales" ACTION="Create"><NAME.LIST><NAME>Liquor Sales</NAME></NAME.LIST><PARENT>Sales Accounts</PARENT>');
    expect(xml).toContain('<LEDGER NAME="Output VAT" ACTION="Create"><NAME.LIST><NAME>Output VAT</NAME></NAME.LIST><PARENT>Duties &amp; Taxes</PARENT>');
    const { xml: v } = tallyVouchers("", [bar], [], L);
    expect(v).toContain("<LEDGERNAME>Output VAT</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>143.55</AMOUNT>");
  });
});

describe("Tally export — liquor charged to a room (0225)", () => {
  const stay: StayInvoice = { id: "s9", no: 30, kind: "stay", day: "2026-12-12", guest: "Ravi", gstin: null,
    lines: [{ sac: "996311", taxable: 2000 }, { sac: "996331", taxable: 720 }, { sac: null, taxable: 700, liquor: true, vat: 70 }],
    subtotal: 3420, discount: 0, cgst: 156, sgst: 156, round_off: 0, total: 3802, paid: 3802, payments: [{ amount: 3802, description: "Payment · Cash" }] };
  it("the liquor to Liquor Sales and its VAT to Output VAT; the voucher balances with nothing left to Other Income", () => {
    const l = stayLines(stay, DEFAULT_LEDGERS);
    expect(balances(l)).toBe(true);
    expect(l).toContainEqual({ ledger: "Liquor Sales", amount: 700 });
    expect(l).toContainEqual({ ledger: "Output VAT", amount: 70 });
    expect(l).toContainEqual({ ledger: "Food Sales", amount: 720 });
    expect(l).toContainEqual({ ledger: "Room Revenue", amount: 2000 });
    expect(l.find((x) => x.ledger === "Other Income" || x.ledger === "Sundry Debtors")).toBeUndefined();
  });
  it("a stay without liquor is exactly as before", () => {
    const plain: StayInvoice = { ...stay, lines: stay.lines.slice(0, 2), subtotal: 2720, total: 3032, paid: 3032, payments: [{ amount: 3032, description: "Cash" }] };
    expect(stayLines(plain, DEFAULT_LEDGERS).some((x) => x.ledger === "Liquor Sales" || x.ledger === "Output VAT")).toBe(false);
  });
});

describe("Tally export — a credit note on a bill with liquor (0226)", () => {
  const cn: CreditVoucher = { id: "c2", no: 8, day: "2026-12-12", amount: 457.8, taxable: 216, cgst: 5.4, sgst: 5.4, vat_base: 210, vat: 21, method: "cash", bill_no: 9 };
  it("the liquor is debited to Liquor Sales and its VAT to Output VAT; the voucher balances", () => {
    const l = creditLines(cn, DEFAULT_LEDGERS);
    expect(balances(l)).toBe(true);
    expect(l).toEqual([{ ledger: "Food Sales", amount: -216 }, { ledger: "Output CGST", amount: -5.4 }, { ledger: "Output SGST", amount: -5.4 },
      { ledger: "Liquor Sales", amount: -210 }, { ledger: "Output VAT", amount: -21 }, { ledger: "Cash", amount: 457.8 }]);
  });
  it("a note with no liquor is exactly as before", () => {
    expect(creditLines({ ...cn, vat_base: 0, vat: 0, amount: 226.8 }, DEFAULT_LEDGERS)).toEqual([{ ledger: "Food Sales", amount: -216 }, { ledger: "Output CGST", amount: -5.4 }, { ledger: "Output SGST", amount: -5.4 }, { ledger: "Cash", amount: 226.8 }]);
  });
});

/* 2026-12-17 — a refunded bill mirrors its sale. The 0237 dry run's bill A, as issue_credit_note split it: ₹1,000 of food
   at 5% GST paid in cash (₹1,050), then ₹100 back (95.24 + 2.38 + 2.38) and the ₹950 that was left (904.76 + 22.62 + 22.62). */
describe("Tally export — a bill refunded in two notes mirrors its sale (2026-12-17)", () => {
  const sale: SaleDay = { day: "2026-12-17", bills: 1, first: 2, last: 2, taxable: 1000, service: 0, cgst: 25, sgst: 25, round_off: 0, total: 1050, paid: { cash: 1050 } };
  const notes: CreditVoucher[] = [
    { id: "n1", no: 1, day: "2026-12-17", amount: 100, taxable: 95.24, cgst: 2.38, sgst: 2.38, method: "cash", bill_no: 2 },
    { id: "n2", no: 2, day: "2026-12-17", amount: 950, taxable: 904.76, cgst: 22.62, sgst: 22.62, method: "cash", bill_no: 2 },
  ];
  const net = (vouchers: { ledger: string; amount: number }[][]) => {
    const m = new Map<string, number>();
    for (const l of vouchers.flat()) m.set(l.ledger, Math.round(((m.get(l.ledger) ?? 0) + l.amount) * 100) / 100);
    return m;
  };
  it("each note balances, and the two undo the sale ledger by ledger: sales, CGST, SGST and cash all net to 0", () => {
    const lines = notes.map((c) => creditLines(c, DEFAULT_LEDGERS));
    expect(lines.every((l) => balances(l))).toBe(true);
    const m = net([saleLines(sale, DEFAULT_LEDGERS), ...lines]);
    expect([...m.keys()].sort()).toEqual(["Cash", "Food Sales", "Output CGST", "Output SGST"]);
    expect([...m.values()].every((a) => a === 0)).toBe(true);
  });
  it("the GST split mirrors the Sales voucher: the sale credits CGST and SGST (No, positive), each note debits its share (Yes, negative)", () => {
    const { xml, count } = tallyVouchers("", [sale], [], DEFAULT_LEDGERS, [], notes);
    expect(count).toBe(3);
    expect(xml.match(/VCHTYPE="Sales"/g)).toHaveLength(1); expect(xml.match(/VCHTYPE="Credit Note"/g)).toHaveLength(2);
    expect(xml).toContain("<LEDGERNAME>Output CGST</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>25.00</AMOUNT>");
    expect(xml).toContain("<LEDGERNAME>Output CGST</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-2.38</AMOUNT>");
    expect(xml).toContain("<LEDGERNAME>Output SGST</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-22.62</AMOUNT>");
    expect(xml).toContain("<LEDGERNAME>Food Sales</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-904.76</AMOUNT>");
    expect(xml).toContain("<VOUCHERNUMBER>DF-CN-2</VOUCHERNUMBER>");
  });
});
