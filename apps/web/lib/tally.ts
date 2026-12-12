/**
 * Tally Prime / ERP 9 import files (Gateway of Tally → Import → Vouchers / Masters), built from `tally_days`
 * (0105). One Sales voucher a business day for the paid dining bills — debit each way they were paid, credit sales
 * (taxable value, with the day's packing & delivery charges — they are part of the taxable supply, 0146), service charge,
 * CGST, SGST, round-off — one Payment voucher for each expense, and (2026-11-09) one Credit Note voucher for each credit
 * note (0146): sales, CGST and SGST debited, the money that went back credited to cash, UPI, card or Other. Every voucher
 * balances to the paisa; anything that does not fit a named ledger (a promise fee, an over-payment) goes to
 * "Other income" so the voucher still balances rather than being refused.
 *
 * 0221 (bar): liquor is outside GST. A day with liquor credits its liquor to "Liquor Sales" (the liquor after the discount,
 * without its share of the service charge, which stays in Service charge) and the state VAT on it to "Output VAT" (Duties &
 * Taxes); the food keeps "Food Sales". A day without liquor is exactly as before, and the two ledgers are in the masters
 * file only when the period has liquor. Their names are fixed for now (tally_settings_save keeps only the older names).
 *
 * Tally's sign rule: a debit line has ISDEEMEDPOSITIVE Yes and a negative AMOUNT; a credit line No and positive.
 */
export type Ledgers = { sales: string; service: string; cgst: string; sgst: string; round_off: string; other_income: string; cash: string; upi: string; card: string; other: string; bank: string; expense_prefix: string; input_gst: string; room_sales: string; guest_services: string; discount: string; debtors: string;
  /** 0221: the bar's two — fixed names for now (not saved by tally_settings_save) */
  liquor_sales: string; vat: string };
/** 0221: the ledgers only a period with liquor uses, and that the screen does not offer to rename yet */
export const BAR_LEDGERS = ["liquor_sales", "vat"] as const;
export const DEFAULT_LEDGERS: Ledgers = {
  sales: "Food Sales", service: "Service Charge", cgst: "Output CGST", sgst: "Output SGST", round_off: "Round Off",
  other_income: "Other Income", cash: "Cash", upi: "UPI Collections", card: "Card Collections", other: "Other Collections",
  bank: "Bank Account", expense_prefix: "", input_gst: "Input GST",
  room_sales: "Room Revenue", guest_services: "Guest Services", discount: "Discount Allowed", debtors: "Sundry Debtors",
  liquor_sales: "Liquor Sales", vat: "Output VAT",
};
/** Which Tally group each default ledger belongs in, for the masters file. */
const GROUP: Record<keyof Omit<Ledgers, "expense_prefix">, string> = {
  sales: "Sales Accounts", service: "Indirect Incomes", cgst: "Duties & Taxes", sgst: "Duties & Taxes", round_off: "Indirect Expenses",
  other_income: "Indirect Incomes", cash: "Cash-in-Hand", upi: "Bank Accounts", card: "Bank Accounts", other: "Bank Accounts", bank: "Bank Accounts", input_gst: "Duties & Taxes",
  room_sales: "Sales Accounts", guest_services: "Sales Accounts", discount: "Indirect Expenses", debtors: "Sundry Debtors",
  liquor_sales: "Sales Accounts", vat: "Duties & Taxes",
};

export type SaleDay = { day: string; bills: number; first: number; last: number; taxable: number; service: number; cgst: number; sgst: number; round_off: number; total: number; paid: Record<string, number>;
  /** the day's packing & delivery charges (bills.charges, 0146) — read beside tally_days by the action; part of sales */
  charges?: number;
  /** 0221: the day's liquor after the discount, without its share of the service charge, and the state VAT on it — read
   *  beside tally_days by the action (bills.vat_base / vat); absent or 0 on a day without liquor */
  liquor?: number; vat?: number };
/** A credit note (0146): the refund, its taxable part and tax, and how the money went back. */
export type CreditVoucher = { id: string; no: number; day: string; amount: number; taxable: number; cgst: number; sgst: number; method: string; bill_no: number | null;
  /** 0226: the liquor taken back and its VAT — debited to Liquor Sales and Output VAT */
  vat_base?: number; vat?: number };
export type Expense = { id: string; day: string; category: string; payee: string | null; amount: number; gst: number; method: string; ref: string | null };
type Line = { ledger: string; amount: number };   // + credit, − debit

const r2 = (n: number) => Math.round(Number(n) * 100) / 100;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
const ymd = (d: string) => d.slice(0, 10).replace(/-/g, "");
export const withDefaults = (l: Partial<Ledgers> | null | undefined): Ledgers => ({ ...DEFAULT_LEDGERS, ...Object.fromEntries(Object.entries(l ?? {}).filter(([, v]) => typeof v === "string" && v.trim())) });

/** A day's Sales voucher lines, balanced. */
export function saleLines(d: SaleDay, L: Ledgers): Line[] {
  const lines: Line[] = [];
  const pay: Record<string, string> = { cash: L.cash, upi: L.upi, card: L.card, other: L.other };
  for (const [m, a] of Object.entries(d.paid ?? {})) if (r2(a)) lines.push({ ledger: pay[m] ?? L.other, amount: -r2(a) });
  const credit = (ledger: string, a: number) => { if (r2(a)) lines.push({ ledger, amount: r2(a) }); };
  const charges = r2(d.charges ?? 0);   // packing & delivery: a taxable part of the sale, not other income
  const liquor = r2(d.liquor ?? 0), vat = r2(d.vat ?? 0);   // 0221: the bar's sale and its VAT, out of GST
  credit(L.sales, r2(r2(d.taxable) + charges - liquor)); credit(L.liquor_sales, liquor); credit(L.service, d.service); credit(L.cgst, d.cgst); credit(L.sgst, d.sgst); credit(L.vat, vat); credit(L.round_off, d.round_off);
  credit(L.other_income, r2(d.total) - r2(d.taxable) - charges - r2(d.service) - r2(d.cgst) - r2(d.sgst) - vat - r2(d.round_off));
  const off = r2(lines.reduce((a, l) => a + l.amount, 0));
  if (off) lines.push({ ledger: L.other_income, amount: -off });   // paid ≠ billed: the gap, so it balances
  return merge(lines);
}

/** A stay or facility invoice (tally_days.stays, 0109). Lines carry their SAC: rooms (9963 11) go to Room revenue, food
 *  served to a room (9963 3x) to Food sales, everything else to Guest services. Payments are a list of {amount,
 *  description}; the way it was paid is read from the words ("UPI", "card", "cash"), anything else is Other.
 *  0225: liquor charged to the room is a line marked `liquor` with its own `vat` — credited to Liquor Sales, its VAT to
 *  Output VAT, as a counter bill's liquor is (0221). */
export type StayInvoice = { id: string; no: number; kind: string; day: string; guest: string | null; gstin: string | null;
  lines: { sac?: string | null; taxable?: number; amount?: number; description?: string; liquor?: boolean; vat?: number }[];
  subtotal: number; discount: number; cgst: number; sgst: number; round_off: number; total: number; paid: number;
  payments: { amount: number; description?: string | null; at?: string }[] };
export const payMethodOf = (desc: string | null | undefined): "cash" | "upi" | "card" | "other" => {
  const d = (desc ?? "").toLowerCase();
  return /\bupi\b|gpay|phonepe|paytm/.test(d) ? "upi" : /\bcard\b|credit|debit/.test(d) ? "card" : /\bcash\b/.test(d) ? "cash" : "other";
};
const stayLedger = (sac: string | null | undefined, L: Ledgers) => { const c = String(sac ?? "").replace(/\D/g, ""); return c === "996311" ? L.room_sales : /^99633/.test(c) ? L.sales : L.guest_services; };

/** A stay invoice's Sales voucher lines, balanced: each way it was paid debited, what is still owed to Sundry
 *  debtors, a discount debited; room, food and services credited at their taxable value, CGST, SGST, round-off. */
export function stayLines(v: StayInvoice, L: Ledgers): Line[] {
  const lines: Line[] = [];
  const pay: Record<string, string> = { cash: L.cash, upi: L.upi, card: L.card, other: L.other };
  let paid = 0;
  for (const p of v.payments ?? []) { const a = r2(p.amount); if (!a) continue; paid = r2(paid + a); lines.push({ ledger: pay[payMethodOf(p.description)], amount: -a }); }
  const owed = r2(r2(v.total) - paid); if (owed > 0) lines.push({ ledger: L.debtors, amount: -owed });
  if (r2(v.discount)) lines.push({ ledger: L.discount, amount: -r2(v.discount) });
  let credited = 0, vat = 0;
  for (const l of v.lines ?? []) {
    if (l.liquor) vat = r2(vat + (Number(l.vat) || 0));   // 0225: the liquor's VAT, out of GST
    const a = r2(l.taxable ?? l.amount ?? 0); if (!a) continue; credited = r2(credited + a);
    lines.push({ ledger: l.liquor ? L.liquor_sales : stayLedger(l.sac, L), amount: a });
  }
  // lines that do not add up to the subtotal (an old invoice): the difference is Guest services, so the voucher balances
  if (r2(v.subtotal) !== credited) lines.push({ ledger: L.guest_services, amount: r2(r2(v.subtotal) - credited) });
  if (r2(v.cgst)) lines.push({ ledger: L.cgst, amount: r2(v.cgst) });
  if (r2(v.sgst)) lines.push({ ledger: L.sgst, amount: r2(v.sgst) });
  if (vat) lines.push({ ledger: L.vat, amount: vat });
  if (r2(v.round_off)) lines.push({ ledger: L.round_off, amount: r2(v.round_off) });
  const off = r2(lines.reduce((a, l) => a + l.amount, 0));
  if (off) lines.push({ ledger: off > 0 ? L.debtors : L.other_income, amount: -off });   // over-paid or a rounding gap
  return merge(lines);
}

/** An expense's Payment voucher lines: the expense (and input GST) debited, cash or bank credited. */
export function expenseLines(e: Expense, L: Ledgers): Line[] {
  const net = r2(e.amount - e.gst);
  const lines: Line[] = [{ ledger: `${L.expense_prefix}${e.category}`.trim(), amount: -net }];
  if (r2(e.gst)) lines.push({ ledger: L.input_gst, amount: -r2(e.gst) });
  lines.push({ ledger: e.method === "cash" ? L.cash : L.bank, amount: r2(e.amount) });
  return lines;
}

/** A credit note's Credit Note voucher lines: sales (the taxable part), CGST and SGST debited — the sale is reversed by
 *  that much — and the money given back credited to the ledger it left (cash, UPI, card, else Other). taxable + CGST +
 *  SGST is the amount by construction (0146 issue_credit_note); any paise between go to Round off so it balances. */
export function creditLines(c: CreditVoucher, L: Ledgers): Line[] {
  const pay: Record<string, string> = { cash: L.cash, upi: L.upi, card: L.card, other: L.other, bank: L.bank };
  const lines: Line[] = [];
  if (r2(c.taxable)) lines.push({ ledger: L.sales, amount: -r2(c.taxable) });
  if (r2(c.cgst)) lines.push({ ledger: L.cgst, amount: -r2(c.cgst) });
  if (r2(c.sgst)) lines.push({ ledger: L.sgst, amount: -r2(c.sgst) });
  if (r2(c.vat_base ?? 0)) lines.push({ ledger: L.liquor_sales, amount: -r2(c.vat_base ?? 0) });
  if (r2(c.vat ?? 0)) lines.push({ ledger: L.vat, amount: -r2(c.vat ?? 0) });
  lines.push({ ledger: pay[c.method] ?? L.other, amount: r2(c.amount) });
  const off = r2(lines.reduce((a, l) => a + l.amount, 0));
  if (off) lines.push({ ledger: L.round_off, amount: -off });
  return merge(lines);
}

/** Two lines to the same ledger become one (Tally accepts both, but one reads better). */
function merge(lines: Line[]) {
  const m = new Map<string, number>(); for (const l of lines) m.set(l.ledger, r2((m.get(l.ledger) ?? 0) + l.amount));
  return [...m].filter(([, a]) => a !== 0).map(([ledger, amount]) => ({ ledger, amount }));
}

const entry = (l: Line) => `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${esc(l.ledger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${l.amount < 0 ? "Yes" : "No"}</ISDEEMEDPOSITIVE><AMOUNT>${l.amount.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
const voucher = (type: string, no: string, date: string, narration: string, lines: Line[]) =>
  `<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER REMOTEID="dineflow-${esc(no)}" VCHTYPE="${type}" ACTION="Create"><DATE>${ymd(date)}</DATE><VOUCHERTYPENAME>${type}</VOUCHERTYPENAME><VOUCHERNUMBER>${esc(no)}</VOUCHERNUMBER><NARRATION>${esc(narration)}</NARRATION>${lines.map(entry).join("")}</VOUCHER></TALLYMESSAGE>`;
const envelope = (company: string, report: "Vouchers" | "All Masters", body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>${report}</REPORTNAME>${company ? `<STATICVARIABLES><SVCURRENTCOMPANY>${esc(company)}</SVCURRENTCOMPANY></STATICVARIABLES>` : ""}</REQUESTDESC><REQUESTDATA>${body}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>\n`;

/** The vouchers file. */
export function tallyVouchers(company: string, days: SaleDay[], expenses: Expense[], L: Ledgers, stays: StayInvoice[] = [], credits: CreditVoucher[] = []) {
  const v = [
    ...days.filter((d) => r2(d.total)).map((d) => voucher("Sales", `DF-S-${ymd(d.day)}`, d.day, `DineFlow: ${d.bills} dining bill${d.bills === 1 ? "" : "s"}, #${d.first}–#${d.last}`, saleLines(d, L))),
    ...stays.filter((x) => r2(x.total)).map((x) => voucher("Sales", `DF-${x.kind === "facility" ? "F" : "R"}-${x.no}`, x.day, `DineFlow ${x.kind === "facility" ? "facility" : "stay"} invoice #${x.no}${x.guest ? ` · ${x.guest}` : ""}${x.gstin ? ` · GSTIN ${x.gstin}` : ""}`, stayLines(x, L))),
    ...credits.filter((c) => r2(c.amount)).map((c) => voucher("Credit Note", `DF-CN-${c.no}`, c.day, `DineFlow credit note CN-${String(c.no).padStart(4, "0")}${c.bill_no ? ` · bill #${c.bill_no}` : ""} · refund by ${c.method}`, creditLines(c, L))),
    ...expenses.map((e) => voucher("Payment", `DF-E-${e.id.slice(0, 8)}`, e.day, `DineFlow expense: ${e.category}${e.payee ? ` · ${e.payee}` : ""}${e.ref ? ` · ref ${e.ref}` : ""}`, expenseLines(e, L))),
  ];
  return { xml: envelope(company, "Vouchers", v.join("")), count: v.length };
}

/** The masters file: every ledger the vouchers use, under its usual group (import once, before the vouchers). The bar's two
 *  only when the period has liquor (`bar`), so a file for a place without a bar is as it was. */
export function tallyLedgers(company: string, expenses: Expense[], L: Ledgers, bar = false) {
  const want = new Map<string, string>();
  for (const k of Object.keys(GROUP) as (keyof typeof GROUP)[]) if (bar || !(BAR_LEDGERS as readonly string[]).includes(k)) want.set(L[k], GROUP[k]);
  for (const e of expenses) want.set(`${L.expense_prefix}${e.category}`.trim(), "Indirect Expenses");
  const body = [...want].map(([name, group]) => `<TALLYMESSAGE xmlns:UDF="TallyUDF"><LEDGER NAME="${esc(name)}" ACTION="Create"><NAME.LIST><NAME>${esc(name)}</NAME></NAME.LIST><PARENT>${esc(group)}</PARENT></LEDGER></TALLYMESSAGE>`).join("");
  return envelope(company, "All Masters", body);
}

/** For tests and the screen: does every voucher balance? */
export const balances = (lines: Line[]) => Math.abs(lines.reduce((a, l) => a + l.amount, 0)) < 0.005;
