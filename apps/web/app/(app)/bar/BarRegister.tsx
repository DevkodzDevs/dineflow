"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { Button, Card, cn } from "@/components/ui";
import { formatINR, todayIST, fmtDate, fmtTime } from "@/lib/format";
import { bottlesLabel, LIQUOR_LABEL, isLiquorKind, spanDays, validateRegisterRange, REGISTER_SPAN_MAX_DAYS, type RegisterData } from "@dineflow/shared";
import { barRegister } from "./actions";

const trim = (n: number) => Math.round(n * 10) / 10;
const ml = (n: number) => `${trim(n).toLocaleString("en-IN")} ml`;
/** an amount of a bottle in the bar's words; zero is a dash, and a negative stays in ml */
const q = (n: number, size: number | null) => (n === 0 ? "0" : n < 0 ? ml(n) : bottlesLabel(n, size));
/** a signed movement in ml: + when it adds, − when it takes away */
const signed = (n: number) => (n === 0 ? "0" : `${n > 0 ? "+" : "-"}${trim(Math.abs(n)).toLocaleString("en-IN")} ml`);
const rupees = (n: number) => `${n < 0 ? "-" : ""}${formatINR(Math.abs(n))}`;
const kindWord = (k: string | null) => (k && isLiquorKind(k) ? LIQUOR_LABEL[k] : k ?? "");
const gapTone = (n: number) => (n < 0 ? "text-[var(--color-red)]" : "");

const BCOLS = ["Opening", "Received", "Sold", "Wasted", "Count gap", "Other", "Closing"] as const;
const BGRID = "lg:grid-cols-[minmax(0,2fr)_repeat(7,minmax(0,1fr))]";
const MGRID = "md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]";
const CGRID = "md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,0.7fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1fr)_2.75rem]";

/** The bar's register (0223, bar_register): where each bottle's ml went over a span of business days, what was sold by measure, and every count's gap. */
export function BarRegister() {
  const [from, setFrom] = useState(todayIST());
  const [to, setTo] = useState(todayIST());
  const [data, setData] = useState<RegisterData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const first = useRef(true);

  const load = () => start(async () => {
    setErr(null);
    const v = validateRegisterRange(from, to); if (!v.ok) return setErr(v.error);
    const r = await barRegister(v.value.from, v.value.to);
    if ("error" in r) return setErr(r.error ?? "Could not load the register.");
    setData(r.data);
  });
  useEffect(() => { if (first.current) { first.current = false; load(); } });

  const days = spanDays(from, to);
  const tooLong = days !== null && days > REGISTER_SPAN_MAX_DAYS;

  return (
    <div className="space-y-6" data-bar-register>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 text-[12.5px] font-semibold text-[var(--color-label-2)]">From
            <input type="date" className="num mt-1" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} data-reg-from />
          </label>
          <label className="min-w-0 text-[12.5px] font-semibold text-[var(--color-label-2)]">To
            <input type="date" className="num mt-1" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} data-reg-to />
          </label>
          <Button type="button" onClick={load} loading={pending} disabled={tooLong} data-reg-show><RefreshCw size={16} /> Show</Button>
        </div>
        <p className="footnote">Business days, India time. At most {REGISTER_SPAN_MAX_DAYS} days at a time.</p>
        {(err || tooLong) && <div role="alert" data-note="error" className="rounded-xl px-4 py-2.5 text-sm bg-[var(--color-red-2)] text-[var(--color-red)]">{err ?? `The register covers at most ${REGISTER_SPAN_MAX_DAYS} days.`}</div>}
      </Card>

      {!data ? (pending ? <p className="footnote">Loading the register…</p> : null) : (
        <>
          <Bottles data={data} />
          <Measures data={data} />
          <Counts data={data} />
        </>
      )}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <section className="space-y-2"><div><h3 className="text-base font-semibold">{title}</h3>{hint && <p className="footnote">{hint}</p>}</div>{children}</section>;
}

function Bottles({ data }: { data: RegisterData }) {
  const rows = data.bottles;
  const t = rows.reduce((a, b) => ({ opening: a.opening + b.opening, received: a.received + b.received, sold: a.sold + b.sold, wasted: a.wasted + b.wasted, count_gap: a.count_gap + b.count_gap, other_adj: a.other_adj + b.other_adj, closing: a.closing + b.closing }),
    { opening: 0, received: 0, sold: 0, wasted: 0, count_gap: 0, other_adj: 0, closing: 0 });
  const cells = (b: { opening: number; received: number; sold: number; wasted: number; count_gap: number; other_adj: number; closing: number }, size: number | null) =>
    [q(b.opening, size), q(b.received, size), q(b.sold, size), q(b.wasted, size), signed(b.count_gap), signed(b.other_adj), q(b.closing, size)];
  return (
    <Section title="Bottles" hint="Where each bottle's stock went in these days. Count gap: negative is missing.">
      {!rows.length ? <p className="footnote" data-reg-empty="bottles">No bottles were on the bar's books in these days.</p> : (
        <Card className="!p-0 overflow-hidden" data-reg-bottles>
          <div className={cn("hidden lg:grid gap-x-3 px-5 py-3 text-[12.5px] font-semibold text-[var(--color-label-2)] border-b border-[var(--color-separator)]", BGRID)}>
            <div>Brand</div>{BCOLS.map((c) => <div key={c} className="text-right">{c}</div>)}
          </div>
          <ul className="divide-y divide-[var(--color-separator)]">
            {rows.map((b) => {
              const c = cells(b, b.bottle_ml);
              return (
                <li key={b.ingredient_id} data-reg-bottle={b.ingredient_id}>
                  <div className={cn("hidden lg:grid items-center gap-x-3 px-5 min-h-[52px] py-2", BGRID)}>
                    <div className="min-w-0"><div className="font-semibold truncate" title={b.name}>{b.name}</div><div className="text-[12.5px] text-[var(--color-label-2)] truncate">{kindWord(b.kind)}{b.bottle_ml ? ` · ${b.bottle_ml} ml` : ""}{b.active ? "" : " · retired"}</div></div>
                    {c.map((v, i) => <div key={i} className={cn("num text-right text-[13.5px] min-w-0", i === 4 && gapTone(b.count_gap), i === 6 && "font-semibold")}>{v}</div>)}
                  </div>
                  <div className="lg:hidden px-4 py-3 space-y-2">
                    <div className="font-semibold truncate" title={b.name}>{b.name} <span className="font-normal text-[13px] text-[var(--color-label-2)]">{kindWord(b.kind)}{b.bottle_ml ? ` · ${b.bottle_ml} ml` : ""}{b.active ? "" : " · retired"}</span></div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
                      {BCOLS.map((n, i) => <div key={n} className="flex justify-between gap-2 min-w-0"><dt className="text-[var(--color-label-2)]">{n}</dt><dd className={cn("num text-right font-medium", i === 4 && gapTone(b.count_gap))}>{c[i]}</dd></div>)}
                    </dl>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className={cn("hidden lg:grid items-center gap-x-3 px-5 min-h-[52px] py-2 border-t border-[var(--color-separator)] bg-[var(--color-fill)] font-semibold", BGRID)} data-reg-bottles-total>
            <div>Total · ml</div>
            {[t.opening, t.received, t.sold, t.wasted].map((v, i) => <div key={i} className="num text-right text-[13.5px]">{ml(v)}</div>)}
            <div className={cn("num text-right text-[13.5px]", gapTone(t.count_gap))}>{signed(t.count_gap)}</div>
            <div className="num text-right text-[13.5px]">{signed(t.other_adj)}</div>
            <div className="num text-right text-[13.5px]">{ml(t.closing)}</div>
          </div>
          <div className="lg:hidden px-4 py-3 border-t border-[var(--color-separator)] bg-[var(--color-fill)] space-y-1 text-[13px]" data-reg-bottles-total>
            <div className="font-semibold">Total · ml</div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
              {BCOLS.map((n, i) => { const v = [t.opening, t.received, t.sold, t.wasted, t.count_gap, t.other_adj, t.closing][i]; return <div key={n} className="flex justify-between gap-2 min-w-0"><dt className="text-[var(--color-label-2)]">{n}</dt><dd className={cn("num font-semibold", i === 4 && gapTone(v))}>{i === 4 || i === 5 ? signed(v) : ml(v)}</dd></div>; })}
            </dl>
          </div>
        </Card>
      )}
    </Section>
  );
}

function Measures({ data }: { data: RegisterData }) {
  const rows = data.measures;
  const t = rows.reduce((a, m) => ({ qty: a.qty + m.qty, ml: a.ml + m.ml, amount: a.amount + m.amount, vat: a.vat + m.vat }), { qty: 0, ml: 0, amount: 0, vat: 0 });
  return (
    <Section title="Sold by measure" hint="What the bar poured and sold, before and with its VAT.">
      {!rows.length ? <p className="footnote" data-reg-empty="measures">Nothing was sold by measure in these days.</p> : (
        <Card className="!p-0 overflow-hidden" data-reg-measures>
          <div className={cn("hidden md:grid gap-x-3 px-5 py-3 text-[12.5px] font-semibold text-[var(--color-label-2)] border-b border-[var(--color-separator)]", MGRID)}>
            <div>Drink</div><div>Size</div><div className="text-right">Qty</div><div className="text-right">ml</div><div className="text-right">Amount</div><div className="text-right">VAT</div>
          </div>
          <ul className="divide-y divide-[var(--color-separator)]">
            {rows.map((m, i) => (
              <li key={`${m.dish}|${m.size}|${i}`}>
                <div className={cn("hidden md:grid items-center gap-x-3 px-5 min-h-[48px] py-2", MGRID)}>
                  <div className="min-w-0 font-semibold truncate" title={m.dish}>{m.dish}</div><div className="truncate text-[var(--color-label-2)]">{m.size}</div>
                  <div className="num text-right">{m.qty}</div><div className="num text-right">{ml(m.ml)}</div><div className="num text-right">{formatINR(m.amount)}</div><div className="num text-right">{formatINR(m.vat)}</div>
                </div>
                <div className="md:hidden grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-4 py-3">
                  <div className="min-w-0 font-semibold truncate" title={m.dish}>{m.dish}</div><div className="num font-semibold text-right">{formatINR(m.amount)}</div>
                  <div className="min-w-0 text-[13px] text-[var(--color-label-2)] truncate">{m.size} × {m.qty} · {ml(m.ml)}</div><div className="num text-[13px] text-[var(--color-label-2)] text-right">VAT {formatINR(m.vat)}</div>
                </div>
              </li>
            ))}
          </ul>
          <div className={cn("hidden md:grid items-center gap-x-3 px-5 min-h-[48px] py-2 border-t border-[var(--color-separator)] bg-[var(--color-fill)] font-semibold", MGRID)} data-reg-measures-total>
            <div>Total</div><div /><div className="num text-right">{t.qty}</div><div className="num text-right">{ml(t.ml)}</div><div className="num text-right">{formatINR(t.amount)}</div><div className="num text-right">{formatINR(t.vat)}</div>
          </div>
          <div className="md:hidden flex items-center justify-between gap-3 px-4 py-3 border-t border-[var(--color-separator)] bg-[var(--color-fill)] font-semibold text-[13.5px]" data-reg-measures-total>
            <span className="num">{t.qty} · {ml(t.ml)}</span><span className="num text-right">{formatINR(t.amount)} + VAT {formatINR(t.vat)}</span>
          </div>
        </Card>
      )}
    </Section>
  );
}

function Counts({ data }: { data: RegisterData }) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = data.counts;
  return (
    <Section title="Counts" hint="Each closing count and what it found. Open one to see its bottles.">
      {!rows.length ? <p className="footnote" data-reg-empty="counts">No count was taken in these days.</p> : (
        <Card className="!p-0 overflow-hidden" data-reg-counts>
          <div className={cn("hidden md:grid gap-x-3 px-5 py-3 text-[12.5px] font-semibold text-[var(--color-label-2)] border-b border-[var(--color-separator)]", CGRID)}>
            <div>When</div><div>By</div><div className="text-right">Lines</div><div className="text-right">Short</div><div className="text-right">Gap ml</div><div className="text-right">Gap ₹</div><div />
          </div>
          <ul className="divide-y divide-[var(--color-separator)]">
            {rows.map((c) => {
              const on = open === c.id;
              return (
                <li key={c.id} data-reg-count={c.id}>
                  <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : c.id)} className="w-full text-left min-h-[48px] hover:bg-[var(--color-fill)]">
                    <div className={cn("hidden md:grid items-center gap-x-3 px-5 py-2", CGRID)}>
                      <div className="num">{fmtDate(c.counted_at)}, {fmtTime(c.counted_at)}</div><div className="truncate min-w-0">{c.by ?? "—"}</div>
                      <div className="num text-right">{c.lines}</div><div className="num text-right">{c.short_lines}</div>
                      <div className={cn("num text-right", gapTone(c.gap_ml))}>{signed(c.gap_ml)}</div><div className={cn("num text-right", gapTone(c.gap_value))}>{rupees(c.gap_value)}</div>
                      <ChevronDown size={16} className={cn("justify-self-end transition-transform", on && "rotate-180")} />
                    </div>
                    <div className="md:hidden grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-4 py-3">
                      <div className="num font-semibold">{fmtDate(c.counted_at)}, {fmtTime(c.counted_at)}</div>
                      <div className={cn("num font-semibold text-right", gapTone(c.gap_value))}>{rupees(c.gap_value)}</div>
                      <div className="min-w-0 text-[13px] text-[var(--color-label-2)] truncate">{c.by ?? "—"} · {c.lines} lines · {c.short_lines} short</div>
                      <div className={cn("num text-[13px] text-right", gapTone(c.gap_ml))}>{signed(c.gap_ml)}</div>
                    </div>
                  </button>
                  {on && (
                    <div className="px-4 md:px-5 pb-3 bg-[var(--color-fill)]" data-reg-count-detail>
                      {c.note && <p className="text-[13px] py-2">Note: {c.note}</p>}
                      {!c.detail.length ? <p className="footnote py-2">This count has no lines.</p> : (
                        <ul className="divide-y divide-[var(--color-separator)]">
                          <li className="hidden md:grid grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))] gap-x-3 py-2 text-[12.5px] font-semibold text-[var(--color-label-2)]">
                            <div>Brand</div><div className="text-right">Expected</div><div className="text-right">Counted</div><div className="text-right">Gap ml</div><div className="text-right">Gap ₹</div>
                          </li>
                          {c.detail.map((d) => (
                            <li key={d.ingredient_id} className="py-2 grid gap-x-3 gap-y-0.5 grid-cols-2 md:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
                              <div className="min-w-0 font-semibold truncate col-span-2 md:col-span-1" title={d.name}>{d.name}</div>
                              <div className="num text-[13px] md:text-right"><span className="md:hidden text-[var(--color-label-2)]">Expected </span>{ml(d.expected_ml)}</div>
                              <div className="num text-[13px] text-right md:text-right"><span className="md:hidden text-[var(--color-label-2)]">Counted </span>{ml(d.counted_ml)}</div>
                              <div className={cn("num text-[13px] md:text-right", gapTone(d.gap_ml))}>{signed(d.gap_ml)}</div>
                              <div className={cn("num text-[13px] text-right", gapTone(d.gap_value))}>{rupees(d.gap_value)}</div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </Section>
  );
}
