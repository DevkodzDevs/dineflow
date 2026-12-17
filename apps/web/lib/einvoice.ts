/**
 * GST e-invoice JSON (INV-01, schema version 1.1) for B2B tax invoices — the file the e-invoice portal's bulk upload takes
 * (einvoice1.gst.gov.in → bulk upload / offline tool) and answers with an IRN for each invoice. Pure: the server action
 * (`invoices/actions.ts` einvoiceJson) gathers the rows and this file shapes them, so every figure can be tested without a
 * database. Nothing is sent anywhere — DineFlow holds no GSP / API account; the taxpayer uploads the file.
 *
 * Source: NIC's published schema (EINVOICE_SCHEMA.xlsx on einvoice1.gst.gov.in: attributes, bulk JSON schema, validations and
 * the sample) and its API sandbox validations (version "1.1"). What the portal checks and this file keeps to:
 *   · the file is a JSON **array** of invoices, each with `Version` "1.1";
 *   · `DocDtls.No` ≤ 16 characters, upper case, not starting with 0, / or -  (INV-00012);  `Dt` is DD/MM/YYYY;
 *   · seller and buyer: `Gstin`, `LglNm` (3–100), `Addr1` (3–100), `Loc` (3–50 seller / 100 buyer), `Pin` a number 100000–999999,
 *     `Stcd` = the first two digits of that party's GSTIN; the buyer also `Pos`;
 *   · intra-state (seller `Stcd` = `Pos`): CGST + SGST, and `GstRt` is the **sum** of the two; otherwise IGST;
 *   · item total = AssAmt + taxes; invoice total = Σ item totals − invoice discount + other charges + round-off (−99.99…+99.99);
 *     `ValDtls` sums equal the items'; the portal allows a rupee of tolerance, this file is exact to the paisa;
 *   · no `"` or `\`, no nulls (an absent optional field is left out, not written as null).
 *
 * Place of supply. NIC lets the sender choose `Pos`. For a restaurant's or a hotel's service the place of supply is where
 * the service is performed — the property itself (IGST Act s.12(3) accommodation, s.12(4) restaurant) — so a guest from
 * another state is still billed CGST + SGST, which is also what the printed invoice says (billing-and-invoices.md, "Not IGST").
 * The file must agree with the printed invoice, so `Pos` is the **property's** state by default (`pos: "property"`). The
 * inter-state path (IGST, `Pos` = the buyer's state) is built and tested behind `pos: "buyer"`; nothing in the app turns it on.
 *
 * What is left out, and said so plainly (never a broken file):
 *   · no GST charged (nil-rated, section 9(5) through Swiggy / Zomato / ONDC, composition) — nothing to register;
 *   · liquor — outside GST, carries the state's VAT, which the e-invoice has no field for (the CA's call);
 *   · a buyer detail the portal needs and DineFlow does not hold (the invoice stores only name, phone and GSTIN): the
 *     invoice is listed with exactly what is missing, so the person can add it and ask again;
 *   · an invoice whose lines do not add up to its own total.
 * A seller detail that is missing stops the whole file: the list says what to add under Tax → Profile & CA / Settings.
 */
import { GST_STATES, SAC } from "@dineflow/shared";
import { GSTIN_RE } from "./wrote";

export const EINV_VERSION = "1.1";
/** The portal refuses a payload over 2 MB (NIC validation 33). */
export const EINV_MAX_BYTES = 2 * 1024 * 1024;

export type EinvLine = {
  description: string; qty: number; rate: number; amount: number;
  /** the line's taxable value after its share of the discount (invoices since 0100); absent on an older invoice */
  taxable?: number | null;
  gstRate: number; gst: number; sac: string | null; liquor?: boolean;
};
export type EinvBuyerAddress = { name?: string | null; addr1?: string | null; loc?: string | null; pin?: string | number | null };
export type EinvInvoice = {
  id: string; no: number; kind: "stay" | "facility" | "dining";
  /** the issue day in Asia/Kolkata, yyyy-mm-dd */
  date: string; status?: string | null;
  buyerGstin: string | null; buyerName: string | null;
  /** what the property already holds about the buyer's address, as one line of text (a guest record's address) */
  buyerAddressText?: string | null;
  lines: EinvLine[]; subtotal: number; discount: number; cgst: number; sgst: number; roundOff: number; total: number;
  /** 0221/0225: liquor on the invoice (outside GST) */
  vatBase?: number | null; vat?: number | null;
  /** section 9(5): the platform paid the GST (the dining invoice's bill) */
  byOperator?: boolean;
};
export type EinvSeller = {
  gstin: string | null; legalName: string | null; name: string | null; address: string | null; pincode?: string | null; district?: string | null;
  stateCode?: string | null; scheme?: string | null;
};
export type EinvOptions = { pos?: "property" | "buyer" };

export type EinvItem = {
  SlNo: string; PrdDesc: string; IsServc: "Y" | "N"; HsnCd: string; Qty: number; Unit: "OTH"; UnitPrice: number; TotAmt: number; Discount: number;
  AssAmt: number; GstRt: number; IgstAmt: number; CgstAmt: number; SgstAmt: number; TotItemVal: number;
};
export type EinvParty = { Gstin: string; LglNm: string; TrdNm?: string; Addr1: string; Addr2?: string; Loc: string; Pin: number; Stcd: string };
export type EinvDoc = {
  Version: "1.1";
  TranDtls: { TaxSch: "GST"; SupTyp: "B2B"; RegRev: "N" };
  DocDtls: { Typ: "INV"; No: string; Dt: string };
  SellerDtls: EinvParty;
  BuyerDtls: EinvParty & { Pos: string };
  ItemList: EinvItem[];
  ValDtls: { AssVal: number; CgstVal: number; SgstVal: number; IgstVal: number; Discount: number; RndOffAmt: number; TotInvVal: number };
};
export type EinvSkip = {
  id: string; no: number; ref: string; reasons: string[];
  /** true when the invoice would go in once the buyer's details are given (the screen offers to take them) */
  needsBuyer: boolean;
  /** the buyer details the property does hold, to start the form the person completes */
  known?: { name: string; addr1: string; loc: string; pin: string };
};
export type EinvBuild = {
  docs: EinvDoc[]; ids: string[]; skipped: EinvSkip[];
  /** what the property's own profile lacks; while any is listed, no file is made */
  sellerProblems: string[];
  summary: { count: number; taxable: number; cgst: number; sgst: number; igst: number; total: number };
  fileName: string; bytes: number; tooBig: boolean;
};

/* ── small helpers ─────────────────────────────────────────────────────────── */
/** rupees → whole paise; all sums are done on these integers so nothing drifts */
const P = (n: unknown) => Math.round((Number(n) || 0) * 100);
/** paise → rupees with at most two decimals (an integer over 100 prints as its shortest two-decimal form) */
const R = (p: number) => p / 100;
const money = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** the portal refuses " and \ ; control characters and runs of spaces are tidied */
export const einvText = (s: unknown) => String(s ?? "").replace(/["\\]/g, "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim();
const slash = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;
export const einvNo = (n: number) => `INV-${String(n).padStart(5, "0")}`;
const validGstin = (g: string | null | undefined) => { const s = (g ?? "").trim().toUpperCase(); return GSTIN_RE.test(s) ? s : null; };
const validPin = (p: unknown) => { const s = String(p ?? "").replace(/\s+/g, ""); return /^[1-9]\d{5}$/.test(s) ? Number(s) : null; };
const STATE_NAMES = new Set([...Object.values(GST_STATES).map((s) => s.name.toLowerCase()), "india", "tamilnadu", "orissa", "pondicherry", "uttaranchal", "new delhi"]);

/** `total` shared across `weights` in whole paise, the leftover paise going to the largest remainders — the shares add up to
 *  `total` exactly. All-zero weights share equally. */
export function shareP(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const w = weights.map((x) => Math.max(0, Math.round(x) || 0)); const sum = w.reduce((a, b) => a + b, 0);
  const raw = w.map((x) => (sum > 0 ? (total * x) / sum : total / w.length));
  const out = raw.map((x) => Math.floor(x + 1e-9));
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => ({ i, f: x - Math.floor(x + 1e-9) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (let k = 0; left > 0 && order.length; k = (k + 1) % order.length, left--) out[order[k].i]++;
  return out;
}

/** An address kept as one line of text, taken apart for the portal: a 6-digit PIN, the town (the last part, a state or
 *  "India" ignored) and the rest as the street line. What cannot be found comes back null — the caller lists it as missing. */
export function parseAddress(text: string | null | undefined, hint?: { loc?: string | null; pin?: string | number | null }): { addr1: string | null; addr2: string | null; loc: string | null; pin: number | null } {
  let t = einvText(text).replace(/\s*[\r\n]+\s*/g, ", ");
  let pin = validPin(hint?.pin);
  const found = [...t.matchAll(/(?<!\d)[1-9]\d{5}(?!\d)/g)].pop();
  if (found) { if (pin === null) pin = Number(found[0]); t = (t.slice(0, found.index) + " " + t.slice((found.index ?? 0) + found[0].length)).trim(); }
  const segs = t.split(",").map((s) => s.replace(/^[\s.\-–]+|[\s.\-–]+$/g, "").trim()).filter(Boolean);
  // a trailing "India" or state is not the town — but Delhi, Goa or Puducherry as the last part of a two-part address is
  while (segs.length > 1 && (segs[segs.length - 1].toLowerCase() === "india" || (segs.length > 2 && STATE_NAMES.has(segs[segs.length - 1].toLowerCase())))) segs.pop();
  let loc = einvText(hint?.loc) || null;
  if (loc) { if (segs.length && segs[segs.length - 1].toLowerCase() === loc.toLowerCase()) segs.pop(); }
  else if (segs.length > 1) loc = segs.pop()!;
  let addr1: string | null = segs.join(", ") || null, addr2: string | null = null;
  if (addr1 && addr1.length > 100) { const cut = addr1.lastIndexOf(", ", 100); const at = cut > 2 ? cut : 100; addr2 = addr1.slice(at).replace(/^,\s*/, "").slice(0, 100) || null; addr1 = addr1.slice(0, at); }
  return { addr1, addr2, loc: loc ? loc.slice(0, 100) : null, pin };
}

const sacOf = (l: EinvLine, kind: EinvInvoice["kind"]) => {
  const code = String(l.sac ?? "").replace(/\D/g, "");
  if (/^\d{4,8}$/.test(code)) return code;
  return kind === "dining" ? SAC.restaurant : kind === "facility" ? SAC.facilities : SAC.accommodation;
};

/* ── the seller (the property) ─────────────────────────────────────────────── */
function sellerParty(s: EinvSeller): { party: EinvParty | null; problems: string[] } {
  const problems: string[] = [];
  const gstin = validGstin(s.gstin);
  if (s.scheme === "composition") problems.push("A composition-scheme business does not issue e-invoices.");
  if (s.scheme === "unregistered") problems.push("An unregistered business does not issue e-invoices.");
  if (!gstin) problems.push("Your GSTIN (Tax → Profile & CA).");
  const legal = einvText(s.legalName) || einvText(s.name);
  if (legal.length < 3) problems.push("Your legal name (Tax → Profile & CA).");
  const a = parseAddress(s.address, { loc: s.district, pin: s.pincode });
  if (!a.addr1 || a.addr1.length < 3) problems.push("Your address (Settings → property address).");
  if (!a.loc || a.loc.length < 3) problems.push("Your city or town — add it to the address (street, town, PIN) or as the district.");
  if (a.pin === null) problems.push("Your 6-digit PIN code — add it to the address or the PIN field.");
  if (gstin && s.stateCode && s.stateCode !== gstin.slice(0, 2)) problems.push(`Your state (${s.stateCode}) does not match your GSTIN (starts ${gstin.slice(0, 2)}).`);
  if (problems.length || !gstin) return { party: null, problems };
  const trade = einvText(s.name);
  const party: EinvParty = { Gstin: gstin, LglNm: legal.slice(0, 100), ...(trade.length >= 3 && trade.toLowerCase() !== legal.toLowerCase() ? { TrdNm: trade.slice(0, 100) } : {}),
    Addr1: a.addr1!, ...(a.addr2 && a.addr2.length >= 3 ? { Addr2: a.addr2 } : {}), Loc: a.loc!.slice(0, 50), Pin: a.pin!, Stcd: gstin.slice(0, 2) };
  return { party, problems };
}

/* ── one invoice ───────────────────────────────────────────────────────────── */
function oneInvoice(inv: EinvInvoice, seller: EinvParty, buyers: Record<string, EinvBuyerAddress>, opt: Required<EinvOptions>): { doc?: EinvDoc; skip?: EinvSkip } {
  const ref = einvNo(inv.no); const reasons: string[] = []; const missing: string[] = []; const seen: { known?: EinvSkip["known"] } = {};
  const skip = (): { skip: EinvSkip } => ({ skip: { id: inv.id, no: inv.no, ref, reasons: [...reasons, ...(missing.length ? [`Needs the buyer's ${missing.join(", ")}.`] : [])], needsBuyer: missing.length > 0 && reasons.length === 0, ...(seen.known ? { known: seen.known } : {}) } });

  const gstin = validGstin(inv.buyerGstin);
  if (!inv.buyerGstin?.trim()) { reasons.push("No buyer GSTIN — an e-invoice is only for a business buyer."); return skip(); }
  if (!gstin) { reasons.push("The buyer's GSTIN is not a valid GSTIN."); return skip(); }
  if (inv.byOperator) reasons.push("Through Swiggy / Zomato / ONDC (section 9(5)): the platform pays the GST, so there is nothing to register.");
  const lines = (inv.lines ?? []).filter((l) => !l.liquor);
  if ((inv.lines ?? []).some((l) => l.liquor) || P(inv.vatBase) !== 0) reasons.push("Has liquor (outside GST, state VAT) — the e-invoice has no place for the VAT; ask your CA.");
  if (!lines.some((l) => Number(l.gstRate) > 0 || P(l.gst) > 0) && !reasons.length) reasons.push("No GST charged (nil-rated, section 9(5) or composition) — nothing to register.");

  // the buyer: what the invoice and the guest record hold, with anything the person typed (kept for this GSTIN) over it
  const typed = buyers[gstin] ?? {};
  const name = einvText(typed.name) || einvText(inv.buyerName);
  const parsed = parseAddress(inv.buyerAddressText, {});
  const own = parseAddress(null, { loc: typed.loc, pin: typed.pin });
  const typedAddr1 = einvText(typed.addr1);
  const typedParsed = typedAddr1 ? parseAddress(typedAddr1, { loc: typed.loc, pin: typed.pin }) : null;
  const addr1 = typedParsed ? typedParsed.addr1 : parsed.addr1;
  const addr2 = typedParsed ? typedParsed.addr2 : parsed.addr2;
  const loc = (typedParsed?.loc ?? own.loc) ?? (typedAddr1 ? null : parsed.loc);
  const pin = (typedParsed?.pin ?? own.pin) ?? (typedAddr1 ? null : parsed.pin);
  seen.known = { name, addr1: [addr1, addr2].filter(Boolean).join(", "), loc: loc ?? "", pin: pin === null ? "" : String(pin) };
  if (name.length < 3) missing.push("legal name");
  if (!addr1 || addr1.length < 3) missing.push("address");
  if (!loc || loc.length < 3) missing.push("city or town");
  if (pin === null) missing.push("6-digit PIN code");
  if (reasons.length) return skip();
  if (lines.length === 0) { reasons.push("No lines on the invoice."); return skip(); }

  // items — every figure in whole paise
  const stcd = gstin.slice(0, 2); const pos = opt.pos === "buyer" ? stcd : seller.Stcd; const intra = seller.Stcd === pos;
  type It = { desc: string; qty: number; unit: number; gross: number; disc: number; ass: number; rate: number; gst: number; hsn: string };
  const its: It[] = [];
  for (const l of lines) {
    let gross = P(l.amount) || Math.round((Number(l.qty) || 0) * P(l.rate)); const ass = l.taxable == null ? gross : P(l.taxable);
    if (ass > gross) gross = ass;
    if (gross === 0 && ass === 0) continue;   // a complimentary line carries nothing to register
    const qty = Number(l.qty) > 0 ? Math.round(Number(l.qty) * 1000) / 1000 : 1;
    const unit = Math.abs(qty * P(l.rate) - gross) < 1 ? P(l.rate) / 100 : Math.round((gross / 100 / qty) * 1000) / 1000;
    its.push({ desc: einvText(l.description).slice(0, 300), qty, unit, gross, disc: gross - ass, ass, rate: Number(l.gstRate) || 0, gst: P(l.gst), hsn: sacOf(l, inv.kind) });
  }
  if (its.length === 0) { reasons.push("No lines with a value."); return skip(); }
  const gstSum = its.reduce((a, x) => a + x.gst, 0);
  const headTax = P(inv.cgst) + P(inv.sgst);
  if (Math.abs(gstSum - headTax) > 2) reasons.push(`The tax on its lines (${money(gstSum)}) is not the tax on the invoice (${money(headTax)}).`);
  for (const x of its) {
    if (Math.abs(x.gst - Math.round((x.ass * x.rate) / 100)) > 100) { reasons.push(`"${x.desc || "A line"}": GST ${money(x.gst)} does not match its ${x.rate}% rate.`); break; }
  }
  if (reasons.length) return skip();

  // CGST/SGST: the invoice's own CGST shared over the lines by their tax, the SGST the rest, so the halves are the invoice's
  const cg = intra ? shareP(Math.min(P(inv.cgst), gstSum), its.map((x) => x.gst)) : its.map(() => 0);
  const items: EinvItem[] = its.map((x, i) => {
    const c = intra ? cg[i] : 0, s = intra ? x.gst - cg[i] : 0, g = intra ? 0 : x.gst;
    return { SlNo: String(i + 1), PrdDesc: x.desc.length >= 3 ? x.desc : "Service", IsServc: x.hsn.startsWith("99") ? "Y" : "N", HsnCd: x.hsn, Qty: x.qty, Unit: "OTH", UnitPrice: x.unit,
      TotAmt: R(x.gross), Discount: R(x.disc), AssAmt: R(x.ass), GstRt: x.rate, IgstAmt: R(g), CgstAmt: R(c), SgstAmt: R(s), TotItemVal: R(x.ass + c + s + g) };
  });
  const ass = its.reduce((a, x) => a + x.ass, 0), cgst = intra ? cg.reduce((a, b) => a + b, 0) : 0, sgst = intra ? gstSum - cgst : 0, igst = intra ? 0 : gstSum;
  const lineDisc = its.reduce((a, x) => a + x.disc, 0);
  // an older invoice has no per-line discount: the header's discount is then the invoice-level one (NIC: total = items − discount + round-off)
  const invDisc = Math.max(0, P(inv.discount) - lineDisc);
  const itemsTotal = ass + cgst + sgst + igst;
  const total = P(inv.total); const rnd = total - (itemsTotal - invDisc);
  if (Math.abs(rnd) > 9999) reasons.push(`Its lines add up to ${money(itemsTotal - invDisc)} but the invoice total is ${money(total)}.`);
  else if (Math.abs(rnd - P(inv.roundOff)) > 5) reasons.push(`Its lines add up to ${money(itemsTotal - invDisc)}, which with its round-off ${money(P(inv.roundOff))} is not the invoice total ${money(total)}.`);
  if (reasons.length) return skip();
  if (missing.length) return skip();

  const doc: EinvDoc = {
    Version: EINV_VERSION,
    TranDtls: { TaxSch: "GST", SupTyp: "B2B", RegRev: "N" },
    DocDtls: { Typ: "INV", No: ref, Dt: slash(inv.date) },
    SellerDtls: seller,
    BuyerDtls: { Gstin: gstin, LglNm: name.slice(0, 100), Pos: pos, Addr1: addr1!, ...(addr2 && addr2.length >= 3 ? { Addr2: addr2 } : {}), Loc: loc!, Pin: pin!, Stcd: stcd },
    ItemList: items,
    ValDtls: { AssVal: R(ass), CgstVal: R(cgst), SgstVal: R(sgst), IgstVal: R(igst), Discount: R(invDisc), RndOffAmt: R(rnd), TotInvVal: R(total) },
  };
  return { doc };
}

/** The e-invoice file for these invoices, and beside it what was left out and why. */
export function buildEinvoices(input: { seller: EinvSeller; invoices: EinvInvoice[]; buyers?: Record<string, EinvBuyerAddress>; options?: EinvOptions; tag?: string }): EinvBuild {
  const opt: Required<EinvOptions> = { pos: input.options?.pos ?? "property" };
  const { party, problems } = sellerParty(input.seller);
  const docs: EinvDoc[] = []; const skipped: EinvSkip[] = []; const ids: string[] = [];
  const seller: EinvParty = party ?? { Gstin: "", LglNm: "", Addr1: "", Loc: "", Pin: 0, Stcd: validGstin(input.seller.gstin)?.slice(0, 2) ?? "" };
  for (const inv of [...input.invoices].filter((i) => String(i.status ?? "") !== "void").sort((a, b) => a.no - b.no)) {
    const r = oneInvoice(inv, seller, input.buyers ?? {}, opt);
    if (r.skip) skipped.push(r.skip); else if (r.doc) { if (party) { docs.push(r.doc); ids.push(inv.id); } }
  }
  const sum = docs.reduce((a, d) => ({ count: a.count + 1, taxable: a.taxable + P(d.ValDtls.AssVal), cgst: a.cgst + P(d.ValDtls.CgstVal), sgst: a.sgst + P(d.ValDtls.SgstVal), igst: a.igst + P(d.ValDtls.IgstVal), total: a.total + P(d.ValDtls.TotInvVal) }),
    { count: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 });
  const bytes = new TextEncoder().encode(JSON.stringify(docs)).length;
  const tag = input.tag ?? (docs.length === 1 ? docs[0].DocDtls.No : docs.length ? `${docs[0].DocDtls.No}_${docs[docs.length - 1].DocDtls.No}` : "none");
  return {
    docs, ids, skipped, sellerProblems: problems,
    summary: { count: sum.count, taxable: R(sum.taxable), cgst: R(sum.cgst), sgst: R(sum.sgst), igst: R(sum.igst), total: R(sum.total) },
    fileName: einvFileName(input.seller.gstin, tag), bytes, tooBig: bytes > EINV_MAX_BYTES,
  };
}
export const einvFileName = (gstin: string | null | undefined, tag: string) => `EINV-${(gstin || "NOGSTIN").replace(/\W+/g, "")}-${tag.replace(/[^\w-]+/g, "")}.json`;
