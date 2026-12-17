import { taxLabels, COMPOSITION_NOTE } from "@dineflow/shared";
import { fold } from "./rasterCore";
import { vatPrint } from "./vatPrint";
/** ESC/POS builder — produces the raw bytes a thermal printer understands (58 mm = 32 chars, 48 on 80 mm).
 *  This is the TEXT path: code page 0, so only ASCII prints as written — a Tamil or Hindi name needs the
 *  raster path (`raster.ts`), which `script.ts` picks when the content asks for it. */
const enc = new TextEncoder();
export class Escpos {
  private parts: number[] = [];
  constructor(public width: 58 | 80 = 80) { this.raw(0x1b, 0x40); this.raw(0x1b, 0x74, 0x00); }   // init + codepage
  get cols() { return this.width === 58 ? 32 : 48; }
  raw(...b: number[]) { this.parts.push(...b); return this; }
  /* an em dash, a curly quote or "₹" is folded to ASCII — on code page 0 the UTF-8 bytes printed as three symbols */
  text(s: string) { this.parts.push(...enc.encode(fold(s))); return this; }
  line(s = "") { return this.text(s + "\n"); }
  align(a: "l" | "c" | "r") { return this.raw(0x1b, 0x61, a === "c" ? 1 : a === "r" ? 2 : 0); }
  bold(on: boolean) { return this.raw(0x1b, 0x45, on ? 1 : 0); }
  size(w: 1 | 2 | 3, h: 1 | 2 | 3 = w) { return this.raw(0x1d, 0x21, ((w - 1) << 4) | (h - 1)); }
  underline(on: boolean) { return this.raw(0x1b, 0x2d, on ? 1 : 0); }
  rule(ch = "-") { return this.line(ch.repeat(this.cols)); }
  /** left/right justified row, e.g. "Chicken biryani        2 × 280   560.00" */
  row(left: string, right: string) {
    const r = right.slice(0, this.cols); const l = left.slice(0, Math.max(0, this.cols - r.length - 1));
    return this.line(l + " ".repeat(Math.max(1, this.cols - l.length - r.length)) + r);
  }
  cols3(a: string, b: string, c: string, wa = 0.55, wb = 0.2) {
    const A = Math.floor(this.cols * wa), B = Math.floor(this.cols * wb), C = this.cols - A - B;
    return this.line(a.slice(0, A - 1).padEnd(A) + b.slice(0, B - 1).padStart(B) + c.slice(0, C).padStart(C));
  }
  wrap(s: string, indent = 0) { const w = this.cols - indent; for (let i = 0; i < s.length; i += w) this.line(" ".repeat(indent) + s.slice(i, i + w)); return this; }
  qr(data: string, size = 6) {
    const d = enc.encode(data), n = d.length + 3;
    this.raw(0x1d, 0x28, 0x6b, 4, 0, 49, 65, 50, 0).raw(0x1d, 0x28, 0x6b, 3, 0, 49, 67, size).raw(0x1d, 0x28, 0x6b, 3, 0, 49, 69, 48)
      .raw(0x1d, 0x28, 0x6b, n & 0xff, (n >> 8) & 0xff, 49, 80, 48); this.parts.push(...d);
    return this.raw(0x1d, 0x28, 0x6b, 3, 0, 49, 81, 48);
  }
  feed(n = 4) { return this.raw(0x1b, 0x64, n); }
  cut() { return this.feed(4).raw(0x1d, 0x56, 0x42, 0x00); }
  drawer() { return this.raw(0x1b, 0x70, 0x00, 0x19, 0xfa); }
  bytes() { return new Uint8Array(this.parts); }
}

const money = (n: number) => Number(n).toFixed(2);
export type BillData = { restaurant: { name: string; address?: string | null; phone?: string | null; gstin?: string | null; legalName?: string | null; gstScheme?: string | null; stateCode?: string | null }; billNo: string; when: string; tableOrType: string; cashier?: string; items: { name: string; qty: number; price: number; note?: string | null; extras?: string[]; liquor?: boolean }[]; subtotal: number; discount: number; cgst: number; sgst: number; service?: number; promiseFee?: number; promiseWaived?: number; roundOff: number; total: number; payments?: { method: string; amount: number }[]; balance?: number; footer?: string; upiQr?: string; qrPng?: string; offline?: boolean; gstRate?: number; sac?: string; loyalty?: string; charges?: number; taxLines?: { rate: number; base: number; cgst: number; sgst: number }[]; operatorNote?: string; title?: string; vatBase?: number; vat?: number; vatLines?: { rate: number; base: number; vat: number }[]; vatTin?: string | null };   // 0221: the liquor on the bill — its value, its VAT per rate, the bar's VAT TIN (vatPrint.ts)   // 0146: packing & delivery; the tax per rate; the 9(5) line   // upiQr: the pay link, drawn by the printer itself; qrPng: the same code pre-drawn, for the browser fallback   // title: "Tax invoice" / "Bill of supply" / "Bill" — billTitle() in @dineflow/shared, the same words as the screen receipt

export function buildBill(d: BillData, width: 58 | 80 = 80) {
  const p = new Escpos(width), bar = vatPrint(d, d.items);
  p.align("c").size(2).bold(true).line(d.restaurant.name).size(1).bold(false);
  if (d.restaurant.address) p.wrap(d.restaurant.address);
  if (d.restaurant.phone) p.line(d.restaurant.phone);
  if (d.restaurant.legalName && d.restaurant.legalName !== d.restaurant.name) p.line(d.restaurant.legalName);
  if (d.restaurant.gstin) p.line("GSTIN " + d.restaurant.gstin);
  if (bar && d.vatTin) p.line("VAT TIN " + d.vatTin);   // 0221: the bar's VAT registration, on a bill with liquor
  if (d.title) p.bold(true).line(d.title.toUpperCase()).bold(false);   // the legal name of the document, as the screen receipt shows it
  p.rule("=").align("l").row(d.billNo, d.tableOrType).row(d.when, d.cashier ? "by " + d.cashier : "");
  if (d.offline) p.align("c").bold(true).line("** OFFLINE COPY **").bold(false).align("l");
  p.rule();
  const item = (i: BillData["items"][number]) => { p.cols3(i.name, `${i.qty} x ${money(i.price)}`, money(i.qty * i.price)); i.extras?.forEach((x) => p.wrap("  " + x, 2)); if (i.note) p.wrap("  " + i.note, 2); };
  // 0221: a bill with liquor lists the food and the liquor under their own headings
  if (bar) bar.sections.forEach((s) => { p.bold(true).line(s.title.toUpperCase()).bold(false); s.items.forEach(item); }); else d.items.forEach(item);
  p.rule().row("Subtotal", money(d.subtotal));
  if (d.discount > 0) p.row("Discount", "-" + money(d.discount));
  if (d.promiseWaived) p.row("Promise missed - meal free", "-" + money(d.promiseWaived));
  if (d.promiseFee) p.row("On-time promise", money(d.promiseFee));
  if (d.service) p.row("Service charge", money(d.service));
  if (d.charges) p.row("Packing & delivery", money(d.charges));
  const lab = taxLabels(d.restaurant.stateCode), half = d.gstRate ? d.gstRate / 2 : null, comp = d.restaurant.gstScheme === "composition";
  const tn = (k: "central" | "state") => lab[k] + (half !== null ? " @" + half + "%" : "");
  // 0221: with liquor, GST is on the food's share and VAT on the liquor's; a bill that is all liquor has no GST rows
  const gst = !bar || bar.foodBase !== 0 || d.cgst > 0 || d.sgst > 0;
  if (bar && bar.foodBase !== 0) p.row("Food taxable value", money(bar.foodBase));
  if (gst && (!comp || d.cgst > 0)) p.row(tn("central"), money(d.cgst));
  if (gst && (!comp || d.sgst > 0)) p.row(tn("state"), money(d.sgst));
  if (bar) { p.row("Liquor value for VAT", money(bar.vatBase)); bar.rows.forEach((r) => p.row(r.label, money(r.amount))); }
  if (d.roundOff) p.row("Round off", money(d.roundOff));
  p.rule().size(2).bold(true).row("TOTAL", money(d.total)).size(1).bold(false);
  d.payments?.forEach((x) => p.row(x.method.toUpperCase(), money(x.amount)));
  if ((d.balance ?? 0) > 0.01) p.bold(true).row("BALANCE DUE", money(d.balance!)).bold(false);   // 0238: a part-paid bill — what is still to pay
  p.align("l").wrap((d.sac ? "SAC " + d.sac + " | " : "") + (lab.stateName ? "Place of supply: " + lab.stateName + " (" + d.restaurant.stateCode + ") | " : "") + "Reverse charge: No");
  if (comp) p.bold(true).wrap(COMPOSITION_NOTE).bold(false);
  // several rates on one bill: what each was charged on, and its tax (0146)
  if ((d.taxLines?.length ?? 0) > 1) d.taxLines!.forEach((t) => p.row(`GST ${t.rate}% on ${money(t.base)}`, money(t.cgst + t.sgst)));
  if (d.operatorNote) p.bold(true).wrap(d.operatorNote).bold(false);
  p.rule();
  if (d.upiQr) p.align("c").line("Scan to pay (UPI / card)").qr(d.upiQr).feed(1);
  if (d.loyalty) p.align("c").bold(true).line(d.loyalty).bold(false);
  p.align("c").line(d.footer ?? "Thank you, visit again").line("").cut();
  return p.bytes();
}

/* localName: the dish as the kitchen reads it, printed under the name. No menu column carries one yet (2026-11-09), so
   nothing sets it — the ticket prints the name exactly as the till sent it, which may already be Tamil or Hindi. */
export type KotData = { kotNo: string; when: string; tableOrType: string; waiter?: string; station?: string | null; items: { name: string; qty: number; note?: string | null; extras?: string[]; station?: string | null; localName?: string | null }[]; reprint?: boolean; heading?: string };
export function buildKot(d: KotData, width: 58 | 80 = 80) {
  const p = new Escpos(width);
  p.align("c").size(2).bold(true).line(d.reprint ? "KOT (REPRINT)" : "KOT").size(1).line(d.station ?? "").bold(false).rule("=").align("l");
  p.size(2).bold(true).line(d.tableOrType).size(1).bold(false).row(d.kotNo, d.when);
  if (d.heading) p.bold(true).line(d.heading).bold(false);
  if (d.waiter) p.line("Waiter: " + d.waiter);
  p.rule();
  d.items.forEach((i) => { p.size(2).bold(true).line(`${i.qty}  ${i.name}`.slice(0, p.cols)).size(1).bold(false); if (i.localName && i.localName !== i.name) p.bold(true).wrap("   " + i.localName, 3).bold(false); i.extras?.forEach((x) => p.wrap("   " + x.toUpperCase(), 3)); if (i.note) p.wrap("   > " + i.note.toUpperCase(), 3); });
  p.rule().feed(1).cut();
  return p.bytes();
}
/** ESC p — the pulse that pops a cash drawer wired to the bill printer. Sent on its own, after the bill. */
export function drawerBytes() { return new Escpos(80).drawer().bytes(); }
