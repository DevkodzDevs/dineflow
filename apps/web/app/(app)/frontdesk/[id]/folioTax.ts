import { roomGstFor, gstCollectable } from "@dineflow/shared";

type C = { kind: string; amount: number; vat_rate?: number | null };
type T = { taxable: number; gst: number };
type R = { gstin: string | null; gst_scheme?: string | null; gst_rate?: number; room_gst_rate?: number; room_gst_rate_high?: number; room_gst_threshold?: number; facility_gst_rate?: number };

/* The folio's tax, the way the stay invoice (generate_stay_invoice) prints it (2026-12-17). The slip printed one blended row —
   room 5% + laundry 18% read "5.5%" — and listed "GST on order #2" as an item, so its items did not add up to its subtotal.
   folio_totals returns the room-and-extras gst as one number; it is split the way it was made: extras and facilities at the
   facility rate, each line rounded on its own, and the room (with its late fee) takes the rest at its slab. A restaurant order's
   GST is the tax row posted with it (ref_id), at the property's dining rate — in CGST/SGST, not an item. A property that does
   not collect GST has none of it (folio_totals ignores old tax rows there). The liquor's VAT rows are left as they were. */
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const isGstRow = (c: C) => c.kind === "tax" && c.vat_rate == null;
export function folioTax(t: T | undefined, charges: C[], nightly: number, r: R) {
  const collects = gstCollectable(r.gst_scheme, r.gstin), gst = Number(t?.gst ?? 0);
  const food = collects ? charges.filter((c) => c.kind === "restaurant" && c.vat_rate == null) : [];
  const foodGst = collects ? r2(charges.filter(isGstRow).reduce((s, c) => s + Number(c.amount), 0)) : 0;
  const all = r2(gst + foodGst);
  if (!t || !(all > 0)) return { cgst: all / 2, sgst: all / 2, lines: undefined };
  const fr = Number(r.facility_gst_rate ?? 18), rr = roomGstFor(nightly, Number(r.room_gst_rate ?? 5), Number(r.room_gst_rate_high ?? 18), Number(r.room_gst_threshold ?? 7500));
  const ex = charges.filter((c) => c.kind === "extra" || c.kind === "facility");
  const exBase = r2(ex.reduce((s, c) => s + Number(c.amount), 0)), exGst = r2(ex.reduce((s, c) => s + Math.round(Number(c.amount) * fr) / 100, 0));
  const rows: { rate: number; base: number; gst: number }[] = [];
  const add = (rate: number, base: number, g: number) => { if (base === 0 && g === 0) return; const x = rows.find((y) => y.rate === rate); if (x) { x.base = r2(x.base + base); x.gst = r2(x.gst + g); } else rows.push({ rate, base: r2(base), gst: r2(g) }); };
  add(rr, Number(t.taxable), r2(gst - exGst));
  add(fr, exBase, exGst);
  add(Number(r.gst_rate ?? 5), food.reduce((s, c) => s + Number(c.amount), 0), foodGst);
  const lines = rows.map((x) => { const c = r2(x.gst / 2); return { rate: x.rate, base: x.base, cgst: c, sgst: r2(x.gst - c) }; });
  return { cgst: r2(lines.reduce((s, l) => s + l.cgst, 0)), sgst: r2(lines.reduce((s, l) => s + l.sgst, 0)), lines };
}
