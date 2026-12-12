"use client";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Percent, Ruler, Wine, Plus, Trash2, Check, GlassWater } from "lucide-react";
import { Button, Card, Field, cn, useToast } from "@/components/ui";
import { formatINR, LIQUOR_KINDS, LIQUOR_LABEL, BOTTLE_SIZES_ML, BAR_MEASURES_MAX, BAR_MEASURE_NAME_MAX, BAR_SIZES_MAX, measureCost, validateBrand, validateMeasures, validateHappyHour, happyHourLabel, happyHourStatus, HAPPY_DAYS, type BarMeasure, type HappyHour, type LiquorKind } from "@dineflow/shared";
import { addBrand, saveBarMeasures, saveBarVat, saveHappyHour } from "./actions";

export type SetupProps = {
  /** the pour sizes — the property's own, else the two defaults (30 and 60 ml) */
  measures: BarMeasure[];
  /** the property has saved its own list (restaurants.bar_measures, 0222) */
  measuresSaved: boolean;
  /** restaurants.bar_measures could be read — false until 0222 is applied */
  measuresReady: boolean;
  /** restaurants.bar_vat_rate exists (0221) */
  vatReady: boolean;
  vat: number;
  /** restaurants.bar_happy_hour (0224); null until one is saved */
  happy: HappyHour | null;
  /** the column exists — false until 0224 is applied */
  happyReady: boolean;
  /** the owner's VAT TIN; null for anyone else (the column is the owner's alone) or when it could not be read */
  tin: string | null;
};
type Msg = { err: boolean; text: string } | null;
type MeasureRow = { id: number; name: string; ml: string };

/** A line under a card: green when it worked, red when it did not. The database's words are plain English and shown as they come. */
function Note({ m }: { m: Msg }) {
  if (!m) return null;
  return (
    <div role={m.err ? "alert" : "status"} data-note={m.err ? "error" : "ok"}
      className={cn("rounded-xl px-4 py-2.5 text-sm", m.err ? "bg-[var(--color-red-2)] text-[var(--color-red)]" : "bg-[var(--color-green-2)] text-[var(--color-green)]")}>{m.text}</div>
  );
}
function Head({ icon, title, hint }: { icon: ReactNode; title: string; hint?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="h-9 w-9 rounded-xl bg-[var(--color-fill)] grid place-items-center shrink-0 text-[var(--color-label-2)]">{icon}</span>
      <div className="min-w-0 pt-1"><h3 className="text-base font-semibold">{title}</h3>{hint && <p className="text-xs text-[var(--color-label-2)] mt-0.5">{hint}</p>}</div>
    </div>
  );
}

export function BarSetup({ measures, measuresSaved, measuresReady, vatReady, vat, happy, happyReady, tin, owner }: SetupProps & { owner: boolean }) {
  // the sizes the next brand is priced in follow what was last saved
  const [saved, setSaved] = useState<BarMeasure[]>(measures);
  return (
    <div className="grid gap-6 min-w-0 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] xl:items-start" data-bar-setup>
      <div className="space-y-6 min-w-0">
        <VatCard owner={owner} vatReady={vatReady} vat={vat} tin={tin} />
        <MeasuresCard measures={saved} saved={measuresSaved} ready={measuresReady} onSaved={setSaved} />
        <HappyCard happy={happy} ready={happyReady} />
      </div>
      <BrandCard measures={saved} vat={vat} vatReady={vatReady} />
    </div>
  );
}

/* ───────── (a) VAT ───────── */
function VatCard({ owner, vatReady, vat, tin }: { owner: boolean; vatReady: boolean; vat: number; tin: string | null }) {
  const [rate, setRate] = useState(String(vat));
  const [tinText, setTinText] = useState(tin ?? "");
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    setMsg(null);
    const r = Number(rate);
    if (rate.trim() === "" || !Number.isFinite(r) || r < 0 || r > 100) return setMsg({ err: true, text: "VAT is between 0 and 100 %." });
    // the TIN goes only when it was changed (null leaves it as it is; an empty string clears it)
    const was = (tin ?? "").trim().toUpperCase(), now = tinText.trim().toUpperCase();
    const res = await saveBarVat({ rate: r, tin: tin === null && now === "" ? null : now === was ? null : now });
    if ("error" in res) return setMsg({ err: true, text: res.error ?? "Could not save." });
    setMsg({ err: false, text: `Saved. Liquor carries ${res.result.bar_vat_rate ?? r} % VAT on top of its price.` });
  });
  return (
    <Card className="space-y-4" data-bar-vat-card>
      <Head icon={<Percent size={16} />} title="VAT on liquor" hint="Added on top of the menu price, on the same bill as the food" />
      {!vatReady && <p className="footnote">The VAT setting needs the database update that has not been applied yet.</p>}
      {owner ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Bar VAT %" hint="0 until you set it"><input type="number" min="0" max="100" step="0.01" inputMode="decimal" className="num" value={rate} onChange={(e) => setRate(e.target.value)} disabled={!vatReady} /></Field>
          <Field label="VAT TIN" hint="Printed on liquor bills"><input maxLength={30} className="num uppercase" value={tinText} onChange={(e) => setTinText(e.target.value)} disabled={!vatReady} /></Field>
        </div>
      ) : (
        <p className="text-sm" data-bar-vat-readonly>Bar VAT is <b className="num">{vat} %</b>. The owner sets the rate and the VAT number.</p>
      )}
      {owner && <div className="flex justify-end"><Button type="button" loading={pending} disabled={!vatReady} onClick={save} data-save="vat">Save VAT</Button></div>}
      <Note m={msg} />
    </Card>
  );
}

/* ───────── (b) the pour sizes ───────── */
function MeasuresCard({ measures, saved, ready, onSaved }: { measures: BarMeasure[]; saved: boolean; ready: boolean; onSaved: (m: BarMeasure[]) => void }) {
  const seq = useRef(0);
  const toRows = (m: BarMeasure[]): MeasureRow[] => m.map((x) => ({ id: ++seq.current, name: x.name, ml: String(x.ml) }));
  const [rows, setRows] = useState<MeasureRow[]>(() => toRows(measures));
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const edit = (id: number, patch: Partial<MeasureRow>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const save = () => start(async () => {
    setMsg(null);
    const v = validateMeasures(rows.map((r) => ({ name: r.name, ml: r.ml })));
    if (!v.ok) return setMsg({ err: true, text: v.error });
    const res = await saveBarMeasures(v.value);
    if ("error" in res) return setMsg({ err: true, text: res.error ?? "Could not save." });
    const next = res.result.bar_measures ?? v.value;
    onSaved(next); setRows(toRows(next));
    setMsg({ err: false, text: `Saved: ${next.map((m) => m.name).join(", ")}.` });
  });
  return (
    <Card className="space-y-4" data-bar-measures-card>
      <Head icon={<Ruler size={16} />} title="Measures" hint="The pour sizes a drink is sold in. A new brand is priced in each of them" />
      {!ready ? <p className="footnote" data-bar-measures-note>Showing the usual 30 ml and 60 ml. Saving your own sizes needs the database update that has not been applied yet.</p>
        : !saved && <p className="footnote">These are the usual sizes. Save to keep them, or change them first.</p>}
      <div className="space-y-2" role="group" aria-label="Measures">
        <div className="grid grid-cols-[minmax(0,1fr)_96px_44px] gap-2 text-[12.5px] font-semibold text-[var(--color-label-2)] px-0.5"><span>Name</span><span>Millilitres</span><span /></div>
        {rows.map((r) => (
          <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_96px_44px] gap-2 items-center" data-measure>
            <input aria-label="Measure name" maxLength={BAR_MEASURE_NAME_MAX} value={r.name} onChange={(e) => edit(r.id, { name: e.target.value })} placeholder="30 ml" />
            <input aria-label="Millilitres" type="number" min="1" max="3000" step="any" inputMode="decimal" className="num" value={r.ml} onChange={(e) => edit(r.id, { ml: e.target.value })} placeholder="30" />
            <button type="button" aria-label={`Remove ${r.name || "measure"}`} disabled={rows.length <= 1} onClick={() => setRows((x) => x.filter((y) => y.id !== r.id))}
              className="h-11 w-11 rounded-xl grid place-items-center text-[var(--color-label-2)] hover:bg-[var(--color-fill)] hover:text-[var(--color-red)] disabled:opacity-40"><Trash2 size={16} /></button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="gray" disabled={rows.length >= BAR_MEASURES_MAX} onClick={() => setRows((x) => [...x, { id: ++seq.current, name: "", ml: "" }])} data-add-measure><Plus size={16} /> Add a measure</Button>
        <Button type="button" loading={pending} onClick={save} data-save="measures">Save measures</Button>
      </div>
      <Note m={msg} />
    </Card>
  );
}

/* ───────── (c) add a brand ───────── */
const FULL = "__full";
const KIND_DEFAULT: LiquorKind = "whisky";

function BrandCard({ measures, vat, vatReady }: { measures: BarMeasure[]; vat: number; vatReady: boolean }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<LiquorKind>(KIND_DEFAULT);
  const [bottle, setBottle] = useState("750");
  const [cost, setCost] = useState("");
  const [vatOver, setVatOver] = useState("");
  const [opening, setOpening] = useState("");
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<Msg>(null);
  const [done, setDone] = useState<{ name: string; id: string | null } | null>(null);
  const [pending, start] = useTransition();

  const bottleMl = Number(bottle);
  const costN = cost.trim() === "" ? null : Number(cost);
  // a size for each measure, and the whole bottle (its ml follows the bottle's size) — unless a measure is already called that
  const sizes = [
    ...measures.map((m) => ({ key: m.name, name: m.name, ml: m.ml })),
    ...(measures.some((m) => m.name.trim().toLowerCase() === "full bottle") ? [] : [{ key: FULL, name: "Full bottle", ml: Number.isFinite(bottleMl) && bottleMl > 0 ? bottleMl : 0 }]),
  ];
  const tooBig = (ml: number) => !(bottleMl > 0) || ml > bottleMl || ml <= 0;
  const vatPct = vatOver.trim() !== "" && Number.isFinite(Number(vatOver)) ? Number(vatOver) : vat;

  const save = () => start(async () => {
    setMsg(null); setDone(null);
    const chosen = sizes.filter((z) => (prices[z.key] ?? "").trim() !== "" && !tooBig(z.ml)).map((z) => ({ name: z.name, ml: z.ml, price: prices[z.key] }));
    const v = validateBrand({ name, kind, bottle_ml: bottle, bottle_cost: cost, vat_rate: vatOver, opening_bottles: opening, sizes: chosen });
    if (!v.ok) return setMsg({ err: true, text: v.error });
    const res = await addBrand(v.value);
    if ("error" in res) return setMsg({ err: true, text: res.error ?? "Could not save." });
    setDone({ name: v.value.name, id: res.id });
    toast(`${v.value.name} added to the bar`);
    // the next brand is usually the same kind of bottle: keep those, clear the rest
    setName(""); setCost(""); setVatOver(""); setOpening(""); setPrices({});
  });

  return (
    <Card className="space-y-5 min-w-0" data-bar-brand-card>
      <Head icon={<Wine size={16} />} title="Add a brand" hint="One bottle, sold by the measure. It becomes a pantry line in ml and a dish in the Bar category" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Brand"><input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Black Dog" autoComplete="off" /></Field></div>
        <Field label="Kind">
          <select value={kind} onChange={(e) => setKind(e.target.value as LiquorKind)}>{LIQUOR_KINDS.map((k) => <option key={k} value={k}>{LIQUOR_LABEL[k]}</option>)}</select>
        </Field>
        <Field label="Bottle cost ₹" hint="Optional · what one bottle costs you"><input type="number" min="0" step="0.01" inputMode="decimal" className="num" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
        <div className="sm:col-span-2 space-y-1.5">
          <label htmlFor="bar-bottle-ml">Bottle size</label>
          <div className="flex flex-wrap items-center gap-2" data-bottle-sizes>
            {BOTTLE_SIZES_ML.map((n) => <button key={n} type="button" aria-pressed={Number(bottle) === n} onClick={() => setBottle(String(n))} className={cn("chip !min-h-[44px] num", Number(bottle) === n && "on")}>{n} ml</button>)}
            <input id="bar-bottle-ml" aria-label="Bottle size in ml" type="number" min="1" max="5000" step="any" inputMode="decimal" className="num !w-32" value={bottle} onChange={(e) => setBottle(e.target.value)} placeholder="ml" />
            <span className="text-sm text-[var(--color-label-2)]">ml</span>
          </div>
        </div>
        <Field label="Opening bottles" hint="Optional · full bottles on the shelf now"><input type="number" min="0" step="any" inputMode="decimal" className="num" value={opening} onChange={(e) => setOpening(e.target.value)} /></Field>
        <Field label="VAT % for this brand" hint={vatReady ? `Optional · blank is the bar's ${vat} %` : "Optional · blank is the bar's rate"}><input type="number" min="0" max="100" step="0.01" inputMode="decimal" className="num" value={vatOver} onChange={(e) => setVatOver(e.target.value)} /></Field>
      </div>

      <div className="space-y-2" role="group" aria-label="Prices">
        <div className="flex items-baseline justify-between gap-3"><h4 className="text-sm font-semibold">Price of each size</h4><span className="footnote">Menu price, before VAT. Leave a size blank to skip it</span></div>
        <div className="divide-y divide-[var(--color-separator)] rounded-2xl border border-[var(--color-separator)]">
          {sizes.map((z) => {
            const big = tooBig(z.ml);
            const p = Number(prices[z.key] ?? ""); const has = (prices[z.key] ?? "").trim() !== "" && Number.isFinite(p);
            const pour = costN !== null && Number.isFinite(costN) && costN >= 0 ? measureCost(costN, bottleMl, z.ml) : null;
            return (
              <div key={z.key} data-size={z.key} className={cn("grid grid-cols-[minmax(0,1fr)_minmax(0,128px)] gap-3 items-center px-3 py-2.5", big && "opacity-50")}>
                <div className="min-w-0">
                  <div className="font-semibold truncate">{z.name} <span className="num text-[13px] font-normal text-[var(--color-label-2)]">· {z.ml > 0 ? `${z.ml} ml` : "—"}</span></div>
                  <div className="footnote">
                    {big ? (z.ml > 0 ? "Bigger than the bottle" : "Enter the bottle size first") : <>
                      {pour !== null ? <span data-pour>Pour cost {formatINR(pour)}</span> : "No pour cost yet"}
                      {has && vatPct > 0 && p > 0 ? <> · with VAT {formatINR(Math.round(p * (1 + vatPct / 100) * 100) / 100)}</> : null}
                    </>}
                  </div>
                </div>
                <input aria-label={`Price of ${z.name}, before VAT`} type="number" min="0" step="0.01" inputMode="decimal" className="num" disabled={big} placeholder="₹" value={prices[z.key] ?? ""} onChange={(e) => setPrices((x) => ({ ...x, [z.key]: e.target.value }))} />
              </div>
            );
          })}
        </div>
        {sizes.length > BAR_SIZES_MAX && <p className="footnote">A dish has at most {BAR_SIZES_MAX} sizes: leave one blank.</p>}
      </div>

      <Note m={msg} />
      {done && (
        <div role="status" data-brand-done className="rounded-xl px-4 py-3 text-sm bg-[var(--color-green-2)] text-[var(--color-green)] flex flex-wrap items-center gap-x-3 gap-y-2">
          <Check size={16} className="shrink-0" /><span className="min-w-0 flex-1"><b>{done.name}</b> is on the bar: the Stock tab lists it.</span>
          <Link href="/menu" className="tap underline font-semibold inline-flex items-center min-h-[44px]">Open it in Menu</Link>
        </div>
      )}
      <div className="flex justify-end"><Button type="button" loading={pending} onClick={save} data-save="brand"><Plus size={16} /> Add brand</Button></div>
    </Card>
  );
}

/* ───────── (d) the happy hour (0224) ───────── */
function HappyCard({ happy, ready }: { happy: HappyHour | null; ready: boolean }) {
  // the window as last saved; a property that never set one starts from a Mon–Fri evening, off
  const [cur, setCur] = useState<HappyHour | null>(happy);
  const [on, setOn] = useState(happy?.on === true);
  const [days, setDays] = useState<number[]>(happy?.days?.length ? happy.days : [1, 2, 3, 4, 5]);
  const [from, setFrom] = useState(happy?.from || "17:00");
  const [to, setTo] = useState(happy?.to || "19:00");
  const [pct, setPct] = useState(happy?.pct ? String(happy.pct) : "20");
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  // the status line follows the clock: read after mount (the server's minute is not the browser's) and each minute after
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  const toggle = (d: number) => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d].sort((a, b) => a - b)));
  const save = () => start(async () => {
    setMsg(null);
    const v = validateHappyHour({ on, days, from, to, pct });
    if (!v.ok) return setMsg({ err: true, text: v.error });
    const res = await saveHappyHour(v.value);
    if ("error" in res) return setMsg({ err: true, text: res.error ?? "Could not save." });
    setCur(res.result);
    setMsg({ err: false, text: on && res.result ? `Saved. ${happyHourLabel(res.result)}.` : "Saved. The happy hour is off." });
  });
  return (
    <Card className="space-y-4" data-bar-happy-card>
      <Head icon={<GlassWater size={16} />} title="Happy hour" hint="One weekly window, India time. Liquor only — food keeps its price" />
      {!ready && <p className="footnote" data-bar-happy-note>The happy hour needs the database update that has not been applied yet.</p>}
      <label className="flex items-center gap-3 min-h-[44px] cursor-pointer">
        <input type="checkbox" role="switch" className="h-5 w-5" checked={on} disabled={!ready} onChange={(e) => setOn(e.target.checked)} data-happy-on />
        <span className="text-sm font-semibold">Happy hour is {on ? "on" : "off"}</span>
      </label>
      <div className="space-y-1.5" role="group" aria-label="Days">
        <span className="text-sm font-semibold">Days</span>
        <div className="flex flex-wrap gap-2" data-happy-days>
          {HAPPY_DAYS.map((n, i) => (
            <button key={n} type="button" aria-pressed={days.includes(i + 1)} disabled={!ready} onClick={() => toggle(i + 1)}
              className={cn("chip !min-h-[44px] !min-w-[44px] justify-center", days.includes(i + 1) && "on")}>{n}</button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(0,1fr))] sm:grid-cols-3">
        <Field label="From"><input type="time" value={from} onChange={(e) => setFrom(e.target.value)} disabled={!ready} className="num min-w-0" data-happy-from /></Field>
        <Field label="To" hint="Before From runs past midnight"><input type="time" value={to} onChange={(e) => setTo(e.target.value)} disabled={!ready} className="num min-w-0" data-happy-to /></Field>
        <Field label="% off liquor"><input type="number" min="1" max="90" step="0.01" inputMode="decimal" className="num min-w-0" value={pct} onChange={(e) => setPct(e.target.value)} disabled={!ready} data-happy-pct /></Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm min-w-0" data-happy-status>{now ? happyHourStatus(cur, now) : "\u00a0"}</p>
        <Button type="button" loading={pending} disabled={!ready} onClick={save} data-save="happy">Save happy hour</Button>
      </div>
      <Note m={msg} />
      <p className="footnote">The lower price is the real price on the bill and VAT is worked on it. The menu price stays on the line as the list price. A typed (manual) line keeps the price typed.</p>
    </Card>
  );
}
