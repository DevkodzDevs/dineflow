import { r2, type VatLine } from "@dineflow/shared";

/**
 * 0221 — the bar on a printed bill. Liquor is outside GST and carries the state's VAT, so a bill with liquor on it prints
 * in two sections: the food with its GST and the liquor with its VAT. The screen receipt (Receipt.tsx), the thermal text
 * (escpos.ts), the picture (raster.ts) and the browser print (html.ts) all read this one helper, so the four say the same.
 * A bill with no liquor gets null and prints exactly as it did before.
 *
 * The money is the bill's own: vatBase / vat / vatLines are bills.vat_base / vat / vat_lines (or the preview's), and the
 * food's taxable value is what is left of the base — the dishes after the discount, plus the service charge, the on-time
 * fee and packing — once the liquor's share is taken out.
 */
export type VatMoney = {
  subtotal: number; discount?: number; promiseWaived?: number; service?: number; promiseFee?: number; charges?: number;
  vatBase?: number | null; vat?: number | null; vatLines?: VatLine[] | null;
};

export function vatPrint<T extends { liquor?: boolean }>(d: VatMoney, items: T[]) {
  const liquor = items.filter((i) => i.liquor);
  const vatBase = Number(d.vatBase ?? 0), vat = Number(d.vat ?? 0);
  if (!liquor.length && !vatBase && !vat) return null;
  const food = items.filter((i) => !i.liquor);
  const base = d.subtotal - (d.discount ?? 0) - (d.promiseWaived ?? 0) + (d.service ?? 0) + (d.promiseFee ?? 0) + (d.charges ?? 0);
  const lines = (d.vatLines ?? []).map((l) => ({ rate: Number(l.rate), base: Number(l.base), vat: Number(l.vat) }));
  return {
    /** the items under two headings: the food first, then the liquor */
    sections: [{ title: "Food", items: food }, { title: "Liquor (VAT)", items: liquor }].filter((s) => s.items.length > 0),
    /** what the GST was charged on; 0 on a bill that is all liquor, whose GST rows are then left off */
    foodBase: r2(base - vatBase),
    vatBase, vat, lines,
    /** one rate: "VAT @14.5%"; several: one row each, with what it was charged on */
    rows: lines.length > 1
      ? lines.map((l) => ({ label: `VAT @${l.rate}% on ${l.base.toFixed(2)}`, amount: l.vat }))
      : [{ label: lines.length ? `VAT @${lines[0].rate}%` : "VAT", amount: vat }],
  };
}
