"use client";
import { forwardRef } from "react";
import { formatINR } from "@/lib/format";
import { QR } from "@/components/QR";
import { taxLabels, COMPOSITION_NOTE } from "@dineflow/shared";
import { useFeature } from "@/components/shell/Features";
import { vatPrint } from "@/lib/print/vatPrint";

export type ReceiptLine = { name: string; qty: number; price: number; note?: string | null; gstRate?: number; extras?: string[]; liquor?: boolean };
export type ReceiptData = {
  restaurant: { name: string; address?: string | null; phone?: string | null; gstin?: string | null; fssai?: string | null; legalName?: string | null; gstScheme?: string | null; stateCode?: string | null };
  title?: string; no: string; when: string; where: string; cashier?: string; guest?: string | null;
  lines: ReceiptLine[];
  subtotal: number; discount?: number; service?: number; cgst: number; sgst: number; roundOff?: number; total: number;
  promiseFee?: number; promiseWaived?: number; promiseMinutes?: number;   // the on-time promise, when the order took one
  payments?: { method: string; amount: number; ref?: string | null }[];
  balance?: number; footer?: string; offline?: boolean; width?: 58 | 80;
  qr?: string | null;            // the pay link: /pay/<token>, with UPI and card options on the guest phone
  copyLabel?: string;            // "Customer copy" / "Merchant copy"
  loyalty?: string;              // "You earned 50 points on this visit"
  sac?: string;                  // Services Accounting Code: 996331 restaurant, 996311 accommodation
  gstRate?: number;              // the rate the bill was raised at; each half is printed by name
  charges?: number;              // 0146: packing & delivery an online order brought
  taxLines?: { rate: number; base: number; cgst: number; sgst: number }[];   // 0146: the bill's tax per rate, as raised
  operatorNote?: string;         // 0146: "GST paid by the e-commerce operator (section 9(5))"
  vatBase?: number; vat?: number;                              // 0221: the liquor's share of the bill, and its VAT
  vatLines?: { rate: number; base: number; vat: number }[];    // 0221: the VAT per rate, as raised
  vatTin?: string | null;                                      // 0221: the bar's VAT registration, printed on a bill with liquor
};

export const PAPER_PX = { 58: 264, 80: 328 } as const;
const m = (n: number) => Number(n).toFixed(2);
const words = (n: number) => {                       // amount in words, the way Indian bills print it
  const a = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const b = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  const two = (x: number): string => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]}${x % 10 ? " " + a[x % 10] : ""}`);
  const three = (x: number): string => (x >= 100 ? `${a[Math.floor(x / 100)]} hundred${x % 100 ? " " + two(x % 100) : ""}` : two(x));
  let x = Math.round(n); if (!x) return "zero";
  const cr = Math.floor(x / 1e7); x %= 1e7; const lk = Math.floor(x / 1e5); x %= 1e5; const th = Math.floor(x / 1e3); x %= 1e3;
  return [cr && `${three(cr)} crore`, lk && `${three(lk)} lakh`, th && `${three(th)} thousand`, x && three(x)].filter(Boolean).join(" ");
};

/**
 * A receipt that reads as real thermal paper.
 * The sheet is a wrapper holding the printed area plus a torn strip at each end,
 * so both edges are part of the measured height and never get clipped by the printer.
 */
export const Receipt = forwardRef<HTMLDivElement, { data: ReceiptData; className?: string; noTopEdge?: boolean }>(function Receipt({ data: d, className = "", noTopEdge }, ref) {
  const w = d.width ?? 80;
  const small = w === 58;
  const qtyTotal = d.lines.reduce((t, l) => t + l.qty, 0);
  /* 0175 add-ons: the amount in words, the barcode and the "goods once sold" line are Receipt extras; "Powered by DineFlow"
     leaves on White label. Outside the app (a legal page's sample) nothing is switched off. */
  const extras = useFeature("receipt-extras"), whiteLabel = useFeature("white-label");
  // Indian GST prints as two named halves. A composition dealer may not collect tax and must say so.
  const lab = taxLabels(d.restaurant.stateCode);
  const composition = d.restaurant.gstScheme === "composition";
  const half = d.gstRate ? d.gstRate / 2 : null;
  const taxName = (which: "central" | "state") => lab[which] + (half !== null ? " @ " + half + "%" : "");
  // GST summary grouped by rate, the way a compliant Indian tax invoice prints it. A bill has one rate: its
  // taxable value is what the tax was charged on — the dishes after the discount, plus the service charge and
  // the on-time fee — and the amounts are the bill's own. (It summed the dishes at full price and worked the
  // rate out from that: a bill with a service charge printed a 19.8% "rate".)
  const base = d.subtotal - (d.discount ?? 0) - (d.promiseWaived ?? 0) + (d.service ?? 0) + (d.promiseFee ?? 0) + (d.charges ?? 0);
  const rates = [...new Set(d.lines.map((l) => l.gstRate).filter((x): x is number => x != null))];
  /* 0221: liquor is outside GST — a bill with liquor prints the food with its GST and the liquor with its VAT, and its GST
     summary is the food's alone (a bill that is all liquor has none). A bill with no liquor is exactly as it was. */
  const bar = vatPrint(d, d.lines);
  const gstRows = !bar || bar.foodBase !== 0 || d.cgst > 0 || d.sgst > 0;
  const vatSummary: { rate: number | null; base: number; vat: number }[] = !bar ? [] : bar.lines.length ? bar.lines : [{ rate: null, base: bar.vatBase, vat: bar.vat }];
  // 0146: a bill that records its tax per rate prints exactly that
  const groups: { rate: number; taxable: number; cgst?: number; sgst?: number }[] = bar
    ? (d.taxLines ?? []).map((t) => ({ rate: t.rate, taxable: t.base, cgst: t.cgst, sgst: t.sgst }))
    : d.taxLines?.length
    ? d.taxLines.map((t) => ({ rate: t.rate, taxable: t.base, cgst: t.cgst, sgst: t.sgst }))
    : rates.length <= 1
    ? [{ rate: d.gstRate ?? rates[0] ?? (base > 0 ? Math.round(((d.cgst + d.sgst) / base) * 1000) / 10 : 0), taxable: base, cgst: d.cgst, sgst: d.sgst }]
    : Object.values(d.lines.reduce((acc, l) => {
        const r = l.gstRate ?? 0;
        (acc[r] ??= { rate: r, taxable: 0 }); acc[r].taxable += l.qty * l.price; return acc;
      }, {} as Record<string, { rate: number; taxable: number }>));

  return (
    <div ref={ref} className={`relative ${className}`} style={{ width: PAPER_PX[w] }}>
      {!noTopEdge && <div className="tear-strip tear-top" aria-hidden />}
      <div className="paper thermal" style={{ padding: noTopEdge ? (small ? "22px 12px 12px" : "26px 16px 14px") : (small ? "14px 12px 12px" : "16px 16px 14px"), fontSize: small ? "10.5px" : "12.5px", lineHeight: 1.5 }}>
        {/* ── head ── */}
        <div className="text-center">
          <div className="font-display font-bold leading-tight tracking-tight" style={{ fontSize: small ? 16 : 19 }}>{d.restaurant.name}</div>
          {d.restaurant.legalName && d.restaurant.legalName !== d.restaurant.name && <div className="text-[10px] opacity-70">{d.restaurant.legalName}</div>}
          {d.restaurant.address && <div className="text-[10.5px] leading-snug opacity-80">{d.restaurant.address}</div>}
          {d.restaurant.phone && <div className="text-[10.5px] opacity-80">{d.restaurant.phone}</div>}
          {d.restaurant.gstin && <div className="text-[10.5px] mt-0.5">GSTIN {d.restaurant.gstin}</div>}
          {bar && d.vatTin && <div className="text-[10.5px]" data-vat-tin>VAT TIN {d.vatTin}</div>}
          {d.title && <div className="mt-2 text-[11px] font-bold tracking-[0.28em] uppercase">{d.title}</div>}
        </div>
        <hr className="paper-rule" />
        <div className="paper-row text-[11px]"><span>{d.no}</span><span>{d.where}</span></div>
        <div className="paper-row text-[11px] opacity-80"><span>{d.when}</span><span>{d.cashier ? `by ${d.cashier}` : ""}</span></div>
        {d.guest && <div className="text-[11px] opacity-80">Guest: {d.guest}</div>}
        {d.offline && <div className="text-center text-[11px] font-bold mt-1.5 tracking-[0.2em]">** OFFLINE COPY **</div>}

        {/* ── items ── */}
        <hr className="paper-rule" />
        <div className="paper-row text-[10.5px] uppercase tracking-wider opacity-70"><span>Item</span><span>Qty × Rate</span><span>Amount</span></div>
        {(bar ? bar.sections : [{ title: "", items: d.lines }]).map((s) => (
          <div key={s.title || "all"} className="mt-1 space-y-0.5" data-receipt-section={s.title || undefined}>
            {s.title && <div className="text-[10.5px] font-bold uppercase tracking-wider pt-0.5">{s.title}</div>}
            {s.items.map((l, i) => (
              <div key={i}>
                <div className="paper-row"><span className="truncate" style={{ maxWidth: "46%" }}>{l.name}</span><span className="opacity-80">{l.qty} × {m(l.price)}</span><span>{m(l.qty * l.price)}</span></div>
                {l.extras?.map((x, j) => <div key={j} className="pl-2 text-[10.5px] opacity-70">{x}</div>)}
                {l.note && <div className="pl-2 text-[10.5px] opacity-70">{l.note}</div>}
              </div>
            ))}
          </div>
        ))}

        {/* ── totals ── */}
        <hr className="paper-rule" />
        <div className="paper-row"><span className="opacity-80">Subtotal ({qtyTotal} item{qtyTotal === 1 ? "" : "s"})</span><span>{m(d.subtotal)}</span></div>
        {!!d.discount && d.discount > 0 && <div className="paper-row"><span className="opacity-80">Discount</span><span>-{m(d.discount)}</span></div>}
        {!!d.promiseWaived && d.promiseWaived > 0 && <div className="paper-row"><span className="opacity-80">On-time promise not met — food free</span><span>-{m(d.promiseWaived)}</span></div>}
        {!!d.promiseFee && d.promiseFee > 0 && <div className="paper-row"><span className="opacity-80">On-time promise{d.promiseMinutes ? ` (${d.promiseMinutes} min)` : ""}</span><span>{m(d.promiseFee)}</span></div>}
        {!!d.service && <div className="paper-row"><span className="opacity-80">Service charge</span><span>{m(d.service)}</span></div>}
        {!!d.charges && <div className="paper-row"><span className="opacity-80">Packing &amp; delivery</span><span>{m(d.charges)}</span></div>}
        {bar && bar.foodBase !== 0 && <div className="paper-row"><span className="opacity-80">Food taxable value</span><span>{m(bar.foodBase)}</span></div>}
        {gstRows && (!composition || d.cgst > 0) && <div className="paper-row"><span className="opacity-80">{taxName("central")}</span><span>{m(d.cgst)}</span></div>}
        {gstRows && (!composition || d.sgst > 0) && <div className="paper-row"><span className="opacity-80">{taxName("state")}</span><span>{m(d.sgst)}</span></div>}
        {bar && (<>
          <div className="paper-row"><span className="opacity-80">Liquor value for VAT</span><span>{m(bar.vatBase)}</span></div>
          {bar.rows.map((r) => <div key={r.label} className="paper-row" data-vat-row><span className="opacity-80">{r.label}</span><span>{m(r.amount)}</span></div>)}
        </>)}
        {!!d.roundOff && <div className="paper-row"><span className="opacity-80">Round off</span><span>{m(d.roundOff)}</span></div>}
        <div className="paper-hr-solid" />
        <div className="paper-row paper-total" style={{ fontSize: small ? 15 : 17 }}><span>TOTAL</span><span>{formatINR(d.total)}</span></div>
        {extras && <div className="text-[10px] italic opacity-75 leading-snug mt-0.5">Rupees {words(d.total)} only</div>}

        {/* ── payment ── */}
        {!!d.payments?.length && (<>
          <hr className="paper-rule" />
          {d.payments.map((p, i) => <div key={i} className="paper-row text-[11px]"><span className="opacity-85">{p.method.toUpperCase()}{p.ref ? ` · ${p.ref}` : ""}</span><span>{m(p.amount)}</span></div>)}
        </>)}
        {d.balance !== undefined && d.balance > 0.01 && <div className="paper-row font-bold mt-1"><span>BALANCE DUE</span><span>{m(d.balance)}</span></div>}
        {!!d.discount && d.discount > 0 && <div className="text-center text-[10.5px] font-bold mt-1.5">You saved {formatINR(d.discount)}</div>}
        {d.loyalty && <div className="text-center text-[10.5px] font-bold mt-1">{d.loyalty}</div>}
        {!!d.promiseWaived && d.promiseWaived > 0 && <div className="text-center text-[10.5px] font-bold mt-1.5">We were late. This meal is on us.</div>}

        {/* ── GST summary, as a compliant tax invoice must show ── */}
        <hr className="paper-rule" />
        {groups.length > 0 && (<>
          <div className="text-[10px] uppercase tracking-wider opacity-70">{bar ? "GST summary · food" : "Tax summary"}</div>
          <div className="paper-row text-[10px] opacity-70 mt-0.5"><span>Rate</span><span>Taxable</span><span>{lab.central}</span><span>{lab.state}</span></div>
          {groups.map((g) => (
            <div key={g.rate} className="paper-row text-[10.5px]">
              <span>{g.rate}%</span><span>{m(g.taxable)}</span><span>{m(g.cgst ?? (g.taxable * g.rate) / 200)}</span><span>{m(g.sgst ?? (g.taxable * g.rate) / 200)}</span>
            </div>
          ))}
        </>)}
        {/* 0221: the liquor's VAT, per rate — outside GST */}
        {bar && (
          <div className={groups.length > 0 ? "mt-1.5" : ""} data-vat-summary>
            <div className="text-[10px] uppercase tracking-wider opacity-70">VAT summary · liquor</div>
            <div className="paper-row text-[10px] opacity-70 mt-0.5"><span>Rate</span><span>Value</span><span>VAT</span></div>
            {vatSummary.map((l) => (
              <div key={String(l.rate)} className="paper-row text-[10.5px]"><span>{l.rate === null ? "—" : `${l.rate}%`}</span><span>{m(l.base)}</span><span>{m(l.vat)}</span></div>
            ))}
          </div>
        )}

        <div className="text-[9.5px] opacity-75 mt-1.5 leading-snug">
          {d.sac && <>SAC {d.sac} · </>}{lab.stateName && <>Place of supply: {lab.stateName} ({d.restaurant.stateCode}) · </>}Reverse charge: No
        </div>
        {composition && <div className="text-[9.5px] font-bold mt-1 leading-snug">{COMPOSITION_NOTE}</div>}
        {d.operatorNote && <div className="text-[9.5px] font-bold mt-1 leading-snug" data-operator-note>{d.operatorNote}</div>}

        {/* ── foot ── */}
        <hr className="paper-rule" />
        <div className="text-center leading-snug">
          <div className="text-[11px] font-bold tracking-[0.12em]">{d.footer ?? "THANK YOU · VISIT AGAIN"}</div>
          {d.restaurant.fssai && <div className="text-[9.5px] opacity-75 mt-0.5">FSSAI Lic. {d.restaurant.fssai}</div>}
          <div className="text-[9.5px] opacity-75">{d.copyLabel ?? "Customer copy"}{extras && " · goods once sold are not returnable"}</div>
        </div>
        {d.qr && (
          <div className="flex items-center justify-center gap-3 mt-2.5">
            <QR value={d.qr} size={small ? 64 : 76} />
            <div className="text-[9.5px] leading-tight opacity-80 text-left">Scan to pay<br />UPI · card<br />& your e-bill</div>
          </div>
        )}
        {extras && <div className="mt-3"><div className="barcode" aria-hidden /><div className="text-center text-[9.5px] tracking-[0.3em] mt-1 opacity-80">{d.no.replace(/\D/g, "").padStart(10, "0").slice(-10)}</div></div>}
        {!whiteLabel && <div className="text-center text-[9px] tracking-[0.22em] uppercase opacity-55 mt-2">Powered by DineFlow</div>}
      </div>
      <div className="tear-strip tear-bottom" aria-hidden />
    </div>
  );
});
