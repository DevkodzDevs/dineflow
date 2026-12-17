/**
 * Bill maths shared by web + mobile. All money is in rupees as JS numbers,
 * rounded to 2dp at each step so both apps print the same totals.
 *
 * The database raises the bill (generate_bill, 0146) and these functions are its preview, so they make the same sum the
 * same way: `billTax` is the database's bill_tax line for line, and `r2` rounds as Postgres does (half away from zero —
 * the plain Math.round(n * 100) / 100 turned 2.475 into 2.47 because 2.475 * 100 is 247.49999… in a float).
 *
 * 0221 (bar): liquor is outside GST. A line with a `vatRate` is liquor — the bill's base is shared between food and liquor
 * by their value (the larger part takes the paise), GST on the food part only, and state VAT (`billVat`, the database's
 * bill_vat) on the liquor part whatever the GST scheme. A bill with no liquor line is exactly what it was before.
 */
export interface BillLine {
  price: number; qty: number;
  gstRate?: number | null;   // the dish's own; null = the bill's
  vatRate?: number | null;   // 0221: set = a liquor line at this VAT % (outside GST); null = a GST line
}
export interface BillInput {
  lines: BillLine[];
  discountPct?: number;      // 0-100
  discountAmount?: number;   // flat, applied after pct
  serviceChargePct?: number; // 0-100 on post-discount subtotal
  gstRate: number;           // e.g. 5 → 2.5% CGST + 2.5% SGST — the property's rate, for a dish without its own
  /** The on-time promise, when the order took one. undefined/null = no promise was made, and every
   *  number below behaves exactly as it did before the promise existed. */
  promiseKept?: boolean | null;
  promisePct?: number;       // the rate the ORDER snapshotted, not the property's rate today
  /** 0146: packing & delivery an online order brought with it — taxed with the food */
  charges?: number;
  /** 0146: the cashier's service-charge switch (default on) */
  serviceCharge?: boolean;
  /** 0146: false when no GST may be charged — no GSTIN, composition, or an operator paying it under section 9(5) */
  collectGst?: boolean;
}
export type TaxLine = { rate: number; base: number; cgst: number; sgst: number };
/** 0221: the VAT on a bill's liquor, per VAT rate — bills.vat_lines. */
export type VatLine = { rate: number; base: number; vat: number };
export interface BillResult {
  subtotal: number; discount: number; taxable: number; serviceCharge: number;
  cgst: number; sgst: number; roundOff: number; total: number;
  promiseFee: number;        // charged when the promise was kept
  promiseWaived: number;     // the food value given away when it was missed
  charges: number;           // packing & delivery
  taxLines: TaxLine[];       // the GST per rate, as the bill records it (the food part only)
  vatBase: number;           // 0221: the liquor part of the base — VAT is on this; 0 with no liquor
  vat: number;               // 0221: the VAT on it
  vatLines: VatLine[];       // 0221: the VAT per rate
}
/** Rounds to paise the way Postgres's round(n, 2) does: half away from zero. The tiny nudge undoes a float's
 *  representation error (2.475 is stored as 2.47499999…) without moving any real value. */
export const r2 = (n: number) => { const a = Math.abs(n); const v = Math.round(a * 100 + 1e-6) / 100; return n < 0 ? -v : v; };

/** The database's bill_tax (0146): the base shared out over the rates in proportion to each rate's value — the largest
 *  takes the paise — and each part taxed at its own rate, half CGST and half SGST. collect false: no tax, every rate 0. */
export function billTax(groups: { rate: number; amount: number }[], base: number, collect: boolean): { lines: TaxLine[]; cgst: number; sgst: number } {
  const by = new Map<number, number>();
  for (const g of groups) by.set(Number(g.rate), (by.get(Number(g.rate)) ?? 0) + Number(g.amount || 0));
  let rates = [...by.keys()].sort((a, b) => a - b); let amts = rates.map((r) => by.get(r)!);
  if (!rates.length) { rates = [0]; amts = [0]; }
  const tot = amts.reduce((a, b) => a + b, 0);
  let big = 0; amts.forEach((a, i) => { if (a > amts[big]) big = i; });
  let given = 0; amts.forEach((a, i) => { if (i !== big) given += tot > 0 ? r2((base * a) / tot) : 0; });
  const lines: TaxLine[] = []; let cg = 0;
  rates.forEach((rate, i) => {
    const b = i === big ? r2(base - given) : tot > 0 ? r2((base * amts[i]) / tot) : 0;
    const rt = collect ? rate : 0;
    const c = r2((b * rt) / 2 / 100);
    if (b !== 0 || amts[i] !== 0) lines.push({ rate: rt, base: b, cgst: c, sgst: c });
    cg += c;
  });
  cg = r2(cg);
  return { lines, cgst: cg, sgst: cg };
}

/** The database's bill_vat (0221): bill_tax's twin for one tax — the liquor base shared over the VAT rates by each rate's
 *  value, the largest taking the paise, each part's VAT its base × rate to the paisa. No groups: no VAT. */
export function billVat(groups: { rate: number; amount: number }[], base: number): { lines: VatLine[]; vat: number } {
  const by = new Map<number, number>();
  for (const g of groups) by.set(Number(g.rate), (by.get(Number(g.rate)) ?? 0) + Number(g.amount || 0));
  const rates = [...by.keys()].sort((a, b) => a - b); const amts = rates.map((r) => by.get(r)!);
  if (!rates.length) return { lines: [], vat: 0 };
  const tot = amts.reduce((a, b) => a + b, 0);
  let big = 0; amts.forEach((a, i) => { if (a > amts[big]) big = i; });
  let given = 0; amts.forEach((a, i) => { if (i !== big) given += tot > 0 ? r2((base * a) / tot) : 0; });
  const lines: VatLine[] = []; let v = 0;
  rates.forEach((rate, i) => {
    const b = i === big ? r2(base - given) : tot > 0 ? r2((base * amts[i]) / tot) : 0;
    const x = r2((b * rate) / 100);
    if (b !== 0 || amts[i] !== 0) lines.push({ rate, base: b, vat: x });
    v += x;
  });
  return { lines, vat: r2(v) };
}

/** 0221: the liquor part of a bill's base, as generate_bill shares it — by value, the larger of food and liquor taking the
 *  paise (food's share rounded first when the liquor is the larger). */
export function liquorBase(base: number, subtotal: number, liquor: number): number {
  if (liquor <= 0 || subtotal <= 0) return 0;
  if (liquor >= subtotal - liquor) return r2(base - r2((base * (subtotal - liquor)) / subtotal));
  return r2((base * liquor) / subtotal);
}

export function computeBill(i: BillInput): BillResult {
  const subtotal = r2(i.lines.reduce((s, l) => s + l.price * l.qty, 0));
  const pctDisc = r2(subtotal * ((i.discountPct ?? 0) / 100));
  const discount = r2(Math.min(subtotal, pctDisc + (i.discountAmount ?? 0)));
  const afterDiscount = r2(subtotal - discount);
  /* Missing the promise makes the food free: taxable falls to zero, which takes the service charge
     and the GST with it, and no fee is charged for a promise that was not kept. */
  const missed = i.promiseKept === false;
  const taxable = missed ? 0 : afterDiscount;
  const promiseWaived = missed ? afterDiscount : 0;
  const promiseFee = i.promiseKept === true ? r2(afterDiscount * ((i.promisePct ?? 0) / 100)) : 0;
  const serviceCharge = i.serviceCharge === false ? 0 : r2(taxable * ((i.serviceChargePct ?? 0) / 100));
  const charges = r2(i.charges ?? 0);
  const base = r2(taxable + serviceCharge + promiseFee + charges);
  // 0221: liquor lines (a VAT rate) are outside GST — the base is shared between food and liquor by value
  const isLiquor = (l: BillLine) => l.vatRate != null;
  const food = i.lines.filter((l) => !isLiquor(l)); const drinks = i.lines.filter(isLiquor);
  const vatBase = liquorBase(base, subtotal, r2(drinks.reduce((s, l) => s + l.price * l.qty, 0)));
  // the dishes' value per rate — a dish without its own rate is at the bill's
  const groups = food.map((l) => ({ rate: l.gstRate ?? i.gstRate, amount: l.price * l.qty }));
  const tax = billTax(groups.length ? groups : [{ rate: i.gstRate, amount: 0 }], r2(base - vatBase), (i.collectGst ?? true) && (i.gstRate > 0 || food.some((l) => (l.gstRate ?? 0) > 0)));
  const vat = billVat(drinks.map((l) => ({ rate: Number(l.vatRate), amount: l.price * l.qty })), vatBase);
  const raw = base + tax.cgst + tax.sgst + vat.vat;
  const total = Math.round(raw);
  const roundOff = r2(total - raw);
  return { subtotal, discount, taxable, serviceCharge, cgst: tax.cgst, sgst: tax.sgst, roundOff, total, promiseFee, promiseWaived, charges, taxLines: tax.lines,
    vatBase, vat: vat.vat, vatLines: vat.lines };
}

/** `whole` drops the paise from a price that has none — a menu says ₹280, not ₹280.00. A price
 *  that does carry paise keeps them whatever the flag says; a bill total always keeps them. */
export const formatINR = (n: number, opts?: { whole?: boolean }) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, ...(opts?.whole && Number.isInteger(n) ? { minimumFractionDigits: 0 } : {}) }).format(n);

/* 2026-12-17 (0238): a bill can be part-paid. These are the database's own sums (take_part_payment, settle_bill,
   pay_link_settle), so the bill page, the billing board, the guest's pay page and the print agree with it to the paisa.
   A bill is short while what is on it plus a paisa is under its total — settle_bill's `paid + 0.01 < total`. */
type Paid = { amount: number | string | null | undefined };
const SHORT = 0.01;

/** Money already taken on a bill: the sum of its payments. */
export const paidSoFar = (payments: readonly Paid[] | null | undefined): number =>
  r2((payments ?? []).reduce((t, p) => t + (Number(p.amount) || 0), 0));

/** What is still to pay on a bill: its total less the payments so far, never below zero. */
export const balanceDue = (total: number | string, payments: readonly Paid[] | null | undefined): number =>
  Math.max(0, r2(Number(total) - paidSoFar(payments)));

/** Money is on the bill and some of it is still due — "Part paid ₹X · Balance ₹Y". */
export const isPartPaid = (total: number | string, payments: readonly Paid[] | null | undefined): boolean =>
  paidSoFar(payments) > 0 && r2(Number(total) - paidSoFar(payments)) > SHORT;

/**
 * The rows the till sends against what is due (the whole bill, or its balance once part of it is paid).
 * Cash given over what is due is change: it is taken off the cash rows, last first, and goes back to the guest — never
 * recorded as takings. A card or UPI row typed over stays as typed (what the server is told was taken; the old rule).
 * `short` > 0: the rows do not cover what is due — only a part payment may send that.
 */
export function payAgainst<P extends { method: string; amount: number }>(rows: readonly P[], due: number): { send: P[]; received: number; change: number; short: number } {
  const send = rows.map((p) => ({ ...p, amount: r2(Number(p.amount) || 0) }));
  const received = r2(send.reduce((t, p) => t + p.amount, 0));
  const short = r2(due - received) > SHORT ? r2(due - received) : 0;
  let over = short ? 0 : r2(received - due), change = 0;
  for (let i = send.length - 1; i >= 0 && over > 0; i--) {
    if (send[i].method !== "cash") continue;
    const cut = r2(Math.min(over, send[i].amount));
    send[i].amount = r2(send[i].amount - cut); over = r2(over - cut); change = r2(change + cut);
  }
  return { send: send.filter((p) => p.amount > 0), received, change, short };
}

/** Who may take a part payment: take_part_payment (0238) refuses settle_bill's list and the waiter too — a waiter can still
 *  take the whole bill (Mark paid), but leaving a balance open on a table is a cashier's or a manager's call. */
export const PART_PAY_REFUSED: readonly string[] = ["chef", "store", "housekeeping", "employee", "waiter"];
export const partPayAllowed = (role: string | null | undefined): boolean => !!role && !PART_PAY_REFUSED.includes(role);
