import { describe, it, expect } from "vitest";
import { buildEinvoices, parseAddress, shareP, einvNo, einvFileName, EINV_VERSION, type EinvInvoice, type EinvLine, type EinvSeller, type EinvDoc } from "./einvoice";

const SELLER_GSTIN = "33ABCDE1234F1Z5";   // Tamil Nadu
const BUYER_TN = "33PQRSX5678K1ZA";        // same state
const BUYER_KA = "29LMNOP1234Q1Z7";        // Karnataka
const seller = (o: Partial<EinvSeller> = {}): EinvSeller => ({
  gstin: SELLER_GSTIN, legalName: "Sea Breeze Hospitality Pvt Ltd", name: "Sea Breeze Resort", address: "Sunset Point Road, Kovalam, Kanyakumari 629702",
  pincode: "629702", district: "Kanyakumari", stateCode: "33", scheme: "regular", ...o,
});
const GOOD_ADDR = "12 Anna Salai, Teynampet, Chennai 600018";

const p = (n: number) => Math.round(n * 100);                       // paise
const line = (o: Partial<EinvLine> & { description: string; amount: number; gstRate: number }): EinvLine => {
  const taxable = o.taxable === undefined ? o.amount : o.taxable;
  return { qty: 1, rate: o.amount, sac: "996331", gst: Math.round((taxable ?? o.amount) * o.gstRate) / 100, ...o, taxable };
};
/** an invoice the way generate_stay_invoice / generate_dining_invoice write its header from its lines */
function inv(o: Partial<EinvInvoice> & { lines: EinvLine[] }): EinvInvoice {
  const sub = o.lines.reduce((a, l) => a + p(l.amount), 0), gst = o.lines.reduce((a, l) => a + p(l.gst), 0), disc = p(o.discount ?? 0);
  const cg = Math.round(gst / 2), sg = gst - cg; const raw = sub - disc + gst; const total = Math.round(raw / 100) * 100;
  return { id: `i${o.no ?? 1}`, no: 1, kind: "stay", date: "2026-12-10", status: "paid", buyerGstin: BUYER_TN, buyerName: "Kaveri Textiles Pvt Ltd", buyerAddressText: GOOD_ADDR,
    subtotal: sub / 100, discount: disc / 100, cgst: cg / 100, sgst: sg / 100, roundOff: (total - raw) / 100, total: total / 100, ...o };
}
const stay = (): EinvInvoice => inv({ no: 12, kind: "stay", discount: 500, lines: [
  line({ description: "Room 204 · Deluxe · 2 nights", qty: 2, rate: 4000, amount: 8000, taxable: 7500, gstRate: 5, sac: "996311" }),
  line({ description: "Dinner — room service", amount: 333.33, gstRate: 5, sac: "996331" }),
  line({ description: "Spa — 60 minutes", amount: 1000, gstRate: 18, sac: "999721" }),
] });

const one = (i: EinvInvoice, o: Partial<Parameters<typeof buildEinvoices>[0]> = {}) => buildEinvoices({ seller: seller(), invoices: [i], ...o });
const docOf = (i: EinvInvoice, o: Partial<Parameters<typeof buildEinvoices>[0]> = {}) => { const r = one(i, o); expect(r.skipped, JSON.stringify(r.skipped)).toEqual([]); expect(r.sellerProblems).toEqual([]); return r.docs[0]; };

/** what the portal's own checks come to, in whole paise */
function portalSums(d: EinvDoc) {
  const it = d.ItemList; const sum = (f: (x: (typeof it)[number]) => number) => it.reduce((a, x) => a + p(x.TotAmt && f(x)), 0);
  for (const x of it) expect(p(x.TotItemVal), `item ${x.SlNo}`).toBe(p(x.AssAmt) + p(x.CgstAmt) + p(x.SgstAmt) + p(x.IgstAmt));
  for (const x of it) expect(p(x.AssAmt), `ass ${x.SlNo}`).toBe(p(x.TotAmt) - p(x.Discount));
  const ass = it.reduce((a, x) => a + p(x.AssAmt), 0), cg = it.reduce((a, x) => a + p(x.CgstAmt), 0), sg = it.reduce((a, x) => a + p(x.SgstAmt), 0), ig = it.reduce((a, x) => a + p(x.IgstAmt), 0);
  const items = it.reduce((a, x) => a + p(x.TotItemVal), 0);
  const v = d.ValDtls;
  expect(p(v.AssVal)).toBe(ass); expect(p(v.CgstVal)).toBe(cg); expect(p(v.SgstVal)).toBe(sg); expect(p(v.IgstVal)).toBe(ig);
  // TotInvVal = AssVal + taxes − invoice discount + round-off, and = the sum of the items' totals − discount + round-off
  expect(p(v.TotInvVal)).toBe(p(v.AssVal) + p(v.CgstVal) + p(v.SgstVal) + p(v.IgstVal) - p(v.Discount) + p(v.RndOffAmt));
  expect(p(v.TotInvVal)).toBe(items - p(v.Discount) + p(v.RndOffAmt));
  expect(Math.abs(v.RndOffAmt)).toBeLessThanOrEqual(99.99);
  void sum;
}
/** the bulk JSON schema's field rules that the builder must keep */
function schemaOk(d: EinvDoc) {
  const walk = (v: unknown, path: string) => {
    expect(v, path).not.toBeNull(); expect(v, path).not.toBeUndefined();
    if (typeof v === "string") expect(v, path).not.toMatch(/["\\]/);
    if (typeof v === "number") { expect(Number.isFinite(v), path).toBe(true); expect(Math.abs(Math.round(v * 1000) - v * 1000), path).toBeLessThan(1e-6); }
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`)); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(d, "doc");
  expect(d.Version).toBe("1.1");
  expect(d.DocDtls.No).toMatch(/^[A-Z1-9][A-Z0-9/-]{0,15}$/); expect(d.DocDtls.Dt).toMatch(/^[0-3]\d\/[01]\d\/20[12]\d$/);
  for (const [who, x] of [["seller", d.SellerDtls], ["buyer", d.BuyerDtls]] as const) {
    expect(x.Gstin, who).toMatch(/^\d{2}[0-9A-Z]{13}$/); expect(x.Gstin.slice(0, 2), who).toBe(x.Stcd);
    expect(x.LglNm.length, who).toBeGreaterThanOrEqual(3); expect(x.LglNm.length).toBeLessThanOrEqual(100);
    expect(x.Addr1.length, who).toBeGreaterThanOrEqual(3); expect(x.Addr1.length).toBeLessThanOrEqual(100);
    expect(x.Loc.length, who).toBeGreaterThanOrEqual(3); expect(x.Loc.length).toBeLessThanOrEqual(who === "seller" ? 50 : 100);
    expect(typeof x.Pin).toBe("number"); expect(x.Pin).toBeGreaterThanOrEqual(100000); expect(x.Pin).toBeLessThanOrEqual(999999);
  }
  for (const it of d.ItemList) {
    expect(it.PrdDesc.length).toBeGreaterThanOrEqual(3); expect(it.HsnCd).toMatch(/^\d{4,8}$/); expect(["Y", "N"]).toContain(it.IsServc);
    for (const k of ["TotAmt", "Discount", "AssAmt", "IgstAmt", "CgstAmt", "SgstAmt", "TotItemVal"] as const) expect(Math.abs(Math.round(it[k] * 100) - it[k] * 100), k).toBeLessThan(1e-6);
    expect(it.GstRt).toBeGreaterThanOrEqual(0); expect(it.UnitPrice).toBeGreaterThanOrEqual(0);
  }
  expect(d.ItemList.length).toBeGreaterThanOrEqual(1);
  expect(new Set(d.ItemList.map((i) => i.SlNo)).size).toBe(d.ItemList.length);
}

describe("e-invoice JSON — intra-state stay with a discount", () => {
  const d = docOf(stay());
  it("header: version 1.1, B2B, no reverse charge, invoice number and IST date", () => {
    expect(d.Version).toBe(EINV_VERSION); expect(d.TranDtls).toEqual({ TaxSch: "GST", SupTyp: "B2B", RegRev: "N" });
    expect(d.DocDtls).toEqual({ Typ: "INV", No: "INV-00012", Dt: "10/12/2026" });
  });
  it("seller from the property, buyer with Pos = the property's state (place of supply), buyer Stcd = the buyer's own", () => {
    expect(d.SellerDtls).toEqual({ Gstin: SELLER_GSTIN, LglNm: "Sea Breeze Hospitality Pvt Ltd", TrdNm: "Sea Breeze Resort", Addr1: "Sunset Point Road, Kovalam", Loc: "Kanyakumari", Pin: 629702, Stcd: "33" });
    expect(d.BuyerDtls).toEqual({ Gstin: BUYER_TN, LglNm: "Kaveri Textiles Pvt Ltd", Pos: "33", Addr1: "12 Anna Salai, Teynampet", Loc: "Chennai", Pin: 600018, Stcd: "33" });
  });
  it("CGST + SGST only, GstRt is the sum, the room's discount sits on its item, the invoice has none of its own", () => {
    for (const it of d.ItemList) { expect(it.IgstAmt).toBe(0); expect(it.CgstAmt + it.SgstAmt).toBeGreaterThan(0); }
    expect(d.ItemList.map((i) => i.GstRt)).toEqual([5, 5, 18]);
    expect(d.ItemList[0]).toMatchObject({ SlNo: "1", HsnCd: "996311", IsServc: "Y", Qty: 2, Unit: "OTH", UnitPrice: 4000, TotAmt: 8000, Discount: 500, AssAmt: 7500, CgstAmt: 187.5, SgstAmt: 187.5, TotItemVal: 7875 });
    expect(d.ItemList.map((i) => i.HsnCd)).toEqual(["996311", "996331", "999721"]);
    expect(d.ValDtls.IgstVal).toBe(0); expect(d.ValDtls.Discount).toBe(0);
  });
  it("the portal's sums hold to the paisa, and the total is the printed invoice's", () => {
    portalSums(d); schemaOk(d);
    const src = stay();
    expect(d.ValDtls.TotInvVal).toBe(src.total); expect(d.ValDtls.RndOffAmt).toBe(src.roundOff);
    expect(d.ValDtls.AssVal).toBe(8833.33);   // 7500 + 333.33 + 1000
    expect(p(d.ValDtls.CgstVal) + p(d.ValDtls.SgstVal)).toBe(p(src.cgst) + p(src.sgst));
    expect(p(d.ValDtls.CgstVal)).toBe(p(src.cgst));   // the halves are the invoice's own
  });
});

describe("e-invoice JSON — inter-state, only on the buyer-state switch", () => {
  it("the property's place of supply: a Karnataka buyer is still billed CGST + SGST, Stcd their own, Pos the property's", () => {
    const d = docOf(inv({ no: 5, buyerGstin: BUYER_KA, lines: [line({ description: "Room 1 · 1 night", amount: 6000, gstRate: 5, sac: "996311" })] }));
    expect(d.BuyerDtls.Stcd).toBe("29"); expect(d.BuyerDtls.Pos).toBe("33");
    expect(d.ItemList[0].IgstAmt).toBe(0); expect(d.ItemList[0].CgstAmt).toBe(150); expect(d.ItemList[0].SgstAmt).toBe(150);
    portalSums(d); schemaOk(d);
  });
  it("pos: 'buyer' — Pos = the buyer's state, IGST instead of CGST + SGST, GstRt the IGST rate", () => {
    const src = inv({ no: 6, buyerGstin: BUYER_KA, discount: 100, lines: [
      line({ description: "Room 1 · 2 nights", qty: 2, rate: 3000, amount: 6000, taxable: 5900, gstRate: 5, sac: "996311" }), line({ description: "Spa", amount: 999.99, gstRate: 18, sac: "999721" })] });
    const d = docOf(src, { options: { pos: "buyer" } });
    expect(d.BuyerDtls.Pos).toBe("29"); expect(d.BuyerDtls.Stcd).toBe("29"); expect(d.SellerDtls.Stcd).toBe("33");
    for (const it of d.ItemList) { expect(it.CgstAmt).toBe(0); expect(it.SgstAmt).toBe(0); expect(it.IgstAmt).toBeGreaterThan(0); }
    expect(d.ItemList[0]).toMatchObject({ GstRt: 5, IgstAmt: 295, AssAmt: 5900, TotItemVal: 6195 });
    expect(d.ValDtls.CgstVal).toBe(0); expect(d.ValDtls.SgstVal).toBe(0);
    expect(p(d.ValDtls.IgstVal)).toBe(p(src.cgst) + p(src.sgst));
    expect(d.ValDtls.TotInvVal).toBe(src.total);
    portalSums(d); schemaOk(d);
  });
  it("a buyer in the property's own state is intra-state in either mode", () => {
    const src = inv({ no: 7, lines: [line({ description: "Lunch", amount: 1000, gstRate: 5 })] });
    const a = docOf(src), b = docOf(src, { options: { pos: "buyer" } });
    expect(a.ItemList[0].IgstAmt).toBe(0); expect(b.ItemList[0].IgstAmt).toBe(0); expect(b.BuyerDtls.Pos).toBe("33");
  });
});

describe("e-invoice JSON — dining: several rates, a discount, an odd round-off", () => {
  const src = inv({ no: 31, kind: "dining", discount: 123.45, buyerGstin: BUYER_TN, lines: [
    line({ description: "Thali ×3", qty: 3, rate: 180, amount: 540, taxable: 521.18, gstRate: 5 }),
    line({ description: "Cold coffee ×2", qty: 2, rate: 90, amount: 180, taxable: 173.73, gstRate: 5, sac: "996331" }),
    line({ description: "Banquet hall hire", amount: 2500, taxable: 2412.87, gstRate: 18, sac: "996334" }),
    line({ description: "Service charge", amount: 322.5, taxable: 311.27, gstRate: 5, sac: null }),
  ] });
  // the lines' own discount adds up to the header's
  it("the line discounts add to the invoice's, the rates stay apart, a missing SAC falls back to the restaurant's", () => {
    const d = docOf(src);
    expect(d.ItemList.map((i) => i.GstRt)).toEqual([5, 5, 18, 5]);
    expect(p(d.ItemList.reduce((a, i) => a + i.Discount, 0))).toBe(p(123.45));
    expect(d.ValDtls.Discount).toBe(0);
    expect(d.ItemList[3].HsnCd).toBe("996331"); expect(d.ItemList[2].HsnCd).toBe("996334");
    portalSums(d); schemaOk(d); expect(d.ValDtls.TotInvVal).toBe(src.total);
  });
  it("a negative round-off is carried as it is", () => {
    const s2 = inv({ no: 32, kind: "dining", lines: [line({ description: "Dosa", amount: 99.4, gstRate: 5 })] });
    const d = docOf(s2); portalSums(d);
    expect(d.ValDtls.RndOffAmt).toBe(s2.roundOff); expect(d.ValDtls.TotInvVal).toBe(s2.total);
    expect(p(d.ValDtls.RndOffAmt)).toBe(p(d.ValDtls.TotInvVal) - p(d.ValDtls.AssVal) - p(d.ValDtls.CgstVal) - p(d.ValDtls.SgstVal));
  });
  it("an invoice with no per-line discount (before 0100) carries the header's discount as the invoice discount", () => {
    const old = inv({ no: 33, kind: "stay", discount: 300, lines: [
      line({ description: "Room 3 · 3 nights", qty: 3, rate: 2000, amount: 6000, taxable: null, gstRate: 5, gst: 300, sac: "996311" })] });
    const d = docOf(old);
    expect(d.ItemList[0]).toMatchObject({ TotAmt: 6000, Discount: 0, AssAmt: 6000, TotItemVal: 6300 });
    expect(d.ValDtls).toMatchObject({ AssVal: 6000, Discount: 300, TotInvVal: 6000 });
    portalSums(d); schemaOk(d);
  });
});

describe("e-invoice JSON — shares and many items", () => {
  it("shareP always adds up to the paisa", () => {
    expect(shareP(100, [1, 1, 1])).toEqual([34, 33, 33]); expect(shareP(0, [3, 5])).toEqual([0, 0]); expect(shareP(7, [])).toEqual([]);
    for (const [t, w] of [[1234567, [7, 3, 11, 0, 2]], [1, [1, 1, 1]], [99999, [0, 0, 0]], [5, [10000, 1]]] as const) expect(shareP(t, [...w]).reduce((a, b) => a + b, 0)).toBe(t);
  });
  it("forty odd-priced lines at four rates still reconcile exactly", () => {
    const rates = [5, 12, 18, 28]; const lines: EinvLine[] = [];
    for (let i = 0; i < 40; i++) { const amount = 37.17 + i * 13.31; lines.push(line({ description: `Item ${i + 1}`, amount, gstRate: rates[i % 4], sac: i % 7 ? "996331" : "999721" })); }
    const src = inv({ no: 40, kind: "dining", discount: 17.77, lines: lines.map((l, i) => i === 0 ? { ...l, taxable: l.amount - 17.77, gst: Math.round((l.amount - 17.77) * 5) / 100 } : l) });
    const d = docOf(src); portalSums(d); schemaOk(d);
    expect(d.ItemList).toHaveLength(40); expect(d.ValDtls.TotInvVal).toBe(src.total);
    expect(p(d.ValDtls.CgstVal)).toBe(p(src.cgst));
  });
  it("a goods-style HSN (not 99…) is not marked a service; 4–8 digits kept", () => {
    const d = docOf(inv({ no: 41, kind: "dining", lines: [line({ description: "Packed sweets", amount: 200, gstRate: 5, sac: "19059020" }), line({ description: "Meal", amount: 100, gstRate: 5, sac: "9963" })] }));
    expect(d.ItemList.map((i) => [i.HsnCd, i.IsServc])).toEqual([["19059020", "N"], ["9963", "Y"]]);
  });
});

describe("e-invoice JSON — what is left out, and why", () => {
  it("no GST charged (section 9(5), nil-rated, composition) is not an e-invoice", () => {
    const nil = inv({ no: 50, kind: "dining", lines: [line({ description: "Biryani", amount: 500, gstRate: 0, gst: 0 })] });
    const r = one(nil); expect(r.docs).toEqual([]); expect(r.skipped[0].reasons.join(" ")).toMatch(/No GST charged/); expect(r.skipped[0].needsBuyer).toBe(false);
    const op = one({ ...stay(), no: 51, id: "op", byOperator: true }); expect(op.docs).toEqual([]); expect(op.skipped[0].reasons.join(" ")).toMatch(/section 9\(5\)/);
  });
  it("liquor is left out (outside GST, state VAT)", () => {
    const liq = inv({ no: 52, lines: [line({ description: "Room 1", amount: 3000, gstRate: 5, sac: "996311" }), line({ description: "Whisky", amount: 1000, gstRate: 0, gst: 0, liquor: true })] });
    const r = one({ ...liq, vatBase: 1000, vat: 145 }); expect(r.docs).toEqual([]); expect(r.skipped[0].reasons.join(" ")).toMatch(/liquor/i);
  });
  it("a voided invoice is dropped quietly; no GSTIN is said; a bad GSTIN is said", () => {
    expect(one({ ...stay(), status: "void" })).toMatchObject({ docs: [], skipped: [] });
    const n = one({ ...stay(), buyerGstin: null }); expect(n.skipped[0].reasons[0]).toMatch(/No buyer GSTIN/);
    const b = one({ ...stay(), buyerGstin: "33PQRSX5678K1" }); expect(b.skipped[0].reasons[0]).toMatch(/not a valid GSTIN/);
  });
  it("lines that do not add up to the invoice are listed, not exported", () => {
    const bad = stay(); const r = one({ ...bad, total: bad.total + 50 });
    expect(r.docs).toEqual([]); expect(r.skipped[0].reasons[0]).toMatch(/add up to/); expect(r.skipped[0].needsBuyer).toBe(false);
    const tax = one({ ...stay(), cgst: 10, sgst: 10 }); expect(tax.skipped[0].reasons[0]).toMatch(/tax on its lines/);
    const rate = one(inv({ no: 53, lines: [line({ description: "Room", amount: 1000, gstRate: 18, gst: 50, sac: "996311" })] })); expect(rate.skipped[0].reasons[0]).toMatch(/does not match its 18% rate/);
  });
  it("one bad invoice does not take the good ones with it", () => {
    const good = stay(); const nil = inv({ no: 60, lines: [line({ description: "x meal", amount: 100, gstRate: 0, gst: 0 })] });
    const r = buildEinvoices({ seller: seller(), invoices: [nil, good] });
    expect(r.docs.map((d) => d.DocDtls.No)).toEqual(["INV-00012"]); expect(r.ids).toEqual([good.id]); expect(r.skipped.map((s) => s.ref)).toEqual(["INV-00060"]);
    expect(r.summary).toMatchObject({ count: 1, total: good.total });
  });
});

describe("e-invoice JSON — missing details are listed, never a broken file", () => {
  it("a missing seller GSTIN / address / PIN stops the file and says what to add", () => {
    const r = buildEinvoices({ seller: seller({ gstin: null, address: "Beach Road", pincode: null, district: null }), invoices: [stay()] });
    expect(r.docs).toEqual([]); expect(r.sellerProblems.join("|")).toMatch(/GSTIN/); expect(r.sellerProblems.join("|")).toMatch(/city or town/); expect(r.sellerProblems.join("|")).toMatch(/PIN/);
    expect(r.fileName).toMatch(/^EINV-NOGSTIN-/);
    expect(buildEinvoices({ seller: seller({ scheme: "composition" }), invoices: [stay()] }).sellerProblems[0]).toMatch(/composition/i);
    expect(buildEinvoices({ seller: seller({ stateCode: "29" }), invoices: [stay()] }).sellerProblems.join()).toMatch(/does not match your GSTIN/);
  });
  it("a buyer without an address is listed with exactly what is missing, and goes in once it is given", () => {
    const dining = inv({ no: 70, kind: "dining", buyerAddressText: null, lines: [line({ description: "Banquet lunch", amount: 4000, gstRate: 5 })] });
    const r = one(dining);
    expect(r.docs).toEqual([]); expect(r.skipped).toHaveLength(1); expect(r.skipped[0]).toMatchObject({ ref: "INV-00070", needsBuyer: true });
    expect(r.skipped[0].reasons[0]).toBe("Needs the buyer's address, city or town, 6-digit PIN code.");
    const given = one(dining, { buyers: { [BUYER_TN]: { addr1: "5 Gandhi Road", loc: "Madurai", pin: 625001 } } });
    expect(given.skipped).toEqual([]); expect(given.docs[0].BuyerDtls).toMatchObject({ Addr1: "5 Gandhi Road", Loc: "Madurai", Pin: 625001 });
    portalSums(given.docs[0]); schemaOk(given.docs[0]);
  });
  it("a name that is too short is asked for too; what the person typed wins over the guest record", () => {
    const noName = one(inv({ no: 71, buyerName: "A", lines: [line({ description: "Stay", amount: 1000, gstRate: 5 })] }));
    expect(noName.skipped[0].reasons[0]).toBe("Needs the buyer's legal name.");
    const typed = docOf(inv({ no: 72, lines: [line({ description: "Stay", amount: 1000, gstRate: 5 })] }), { buyers: { [BUYER_TN]: { name: 'Kaveri "Tex" Pvt Ltd', addr1: "9 Mount Road", loc: "Chennai", pin: "600002" } } });
    expect(typed.BuyerDtls).toMatchObject({ LglNm: "Kaveri Tex Pvt Ltd", Addr1: "9 Mount Road", Loc: "Chennai", Pin: 600002 });
  });
  it("the guest record's one-line address is taken apart; a half address is half-missing", () => {
    const half = one(inv({ no: 73, buyerAddressText: "Plot 4, Guindy", lines: [line({ description: "Stay", amount: 1000, gstRate: 5 })] }));
    expect(half.skipped[0].reasons[0]).toBe("Needs the buyer's 6-digit PIN code.");
  });
});

describe("e-invoice JSON — addresses, names, file", () => {
  it("parseAddress: PIN, town, street; a state or India at the end is not the town", () => {
    expect(parseAddress("Sunset Point Road, Kovalam, Kanyakumari 629702")).toEqual({ addr1: "Sunset Point Road, Kovalam", addr2: null, loc: "Kanyakumari", pin: 629702 });
    expect(parseAddress("12 Anna Salai, Chennai, Tamil Nadu - 600002, India")).toMatchObject({ addr1: "12 Anna Salai", loc: "Chennai", pin: 600002 });
    expect(parseAddress("Rajpath, New Delhi 110001")).toMatchObject({ addr1: "Rajpath", loc: "New Delhi", pin: 110001 });
    expect(parseAddress("Beach Road")).toEqual({ addr1: "Beach Road", addr2: null, loc: null, pin: null });
    expect(parseAddress("Beach Road", { loc: "Goa", pin: " 403 001 " })).toMatchObject({ addr1: "Beach Road", loc: "Goa", pin: 403001 });
    expect(parseAddress(null)).toEqual({ addr1: null, addr2: null, loc: null, pin: null });
    expect(parseAddress("Phone 9876543210, Bldg 5, Pune")).toMatchObject({ pin: null });   // ten digits are not a PIN
  });
  it("a long address splits into Addr1 and Addr2, each ≤ 100", () => {
    const long = Array.from({ length: 12 }, (_, i) => `Block ${i + 1} Industrial Estate`).join(", ") + ", Coimbatore 641001";
    const a = parseAddress(long); expect(a.addr1!.length).toBeLessThanOrEqual(100); expect(a.addr2!.length).toBeLessThanOrEqual(100); expect(a.loc).toBe("Coimbatore");
  });
  it("document numbers fit the portal's pattern; the file name carries the GSTIN and the invoices", () => {
    expect(einvNo(7)).toBe("INV-00007"); expect(einvNo(123456)).toBe("INV-123456"); expect(einvNo(7)).toMatch(/^[A-Z1-9][A-Z0-9/-]{0,15}$/);
    const r = buildEinvoices({ seller: seller(), invoices: [stay(), inv({ no: 13, lines: [line({ description: "Dinner", amount: 100, gstRate: 5 })] })] });
    expect(r.fileName).toBe(`EINV-${SELLER_GSTIN}-INV-00012_INV-00013.json`); expect(einvFileName(null, "x y")).toBe("EINV-NOGSTIN-xy.json");
    expect(one(stay()).fileName).toBe(`EINV-${SELLER_GSTIN}-INV-00012.json`);
    expect(r.bytes).toBeGreaterThan(500); expect(r.tooBig).toBe(false);
  });
  it("the file is a JSON array a portal can read back unchanged, with no nulls", () => {
    const r = one(stay()); const text = JSON.stringify(r.docs); const back = JSON.parse(text);
    expect(Array.isArray(back)).toBe(true); expect(back).toEqual(r.docs); expect(text).not.toMatch(/null/);
  });
  it("a sample (printed in the report)", () => {
    const d = docOf(inv({ no: 12, kind: "stay", discount: 100, lines: [
      line({ description: "Room 204 · Deluxe · 2 nights", qty: 2, rate: 3000, amount: 6000, taxable: 5900, gstRate: 5, sac: "996311" }), line({ description: "Spa — 60 minutes", amount: 1000, gstRate: 18, sac: "999721" })] }));
    expect(d.ValDtls.TotInvVal).toBe(7375); portalSums(d);
    if (process.env.EINV_SAMPLE) console.log(JSON.stringify([d], null, 2));
  });
});
