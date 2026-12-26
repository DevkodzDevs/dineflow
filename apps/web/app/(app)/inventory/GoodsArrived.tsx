"use client";
/** Goods arrived: the bill that came with no order. The form as it was, in its own file since 2026-12-27 (it loads when it is opened),
 *  with three quick ways to fill it — the same as last time, one box to type or paste into, and the photo, which now brings a
 *  thing the pantry does not have in as a new item. One id a sheet: sent twice, it lands once; kept on the device with no line. */
import { useMemo, useRef, useState, useTransition } from "react";
import { Plus, Trash2, PackagePlus, AlertTriangle, ScanText, Loader2, Camera, CheckCircle2 } from "lucide-react";
import { Button, Field, Pill, cn, useToast } from "@/components/ui";
import { UNITS } from "@dineflow/shared";
import { formatINR, fmtDate } from "@/lib/format";
import { photoToDataUrl } from "@/lib/photo";
import { asSaid, inUnit, find, oddOne, pickWhich, readPantry, starter, type Have, type Line } from "@/lib/pantry/read";
import { pantryAddAnywhere } from "@/lib/offline/pantry";
import { readSupplierBill, type BillLine } from "./actions";
import type { AddLine } from "./pantry";
import type { Ing, Supplier } from "./Purchasing";
import type { Again, Usual } from "./Today";
import { Asks, withEach } from "./QuickAdd";

type GoodsIng = Ing & { category?: string | null };
/** `q`: a line that is not simply an item of the pantry yet — a new one, or one still waiting for "which?" or "what is in a bag?" */
type GoodsLine = { ingredient_id: string; qty: number; unit_cost: number; packs: boolean; q?: (Line & { each: string }) | null };
const BLANK: GoodsLine = { ingredient_id: "", qty: 0, unit_cost: 0, packs: false };

export default function GoodsArrived({ ingredients, suppliers, again, usual, seed, onDone }: { ingredients: GoodsIng[]; suppliers: Supplier[]; again: Again[]; usual: Record<string, Usual>; seed?: string; onDone: (r: { id: string; n: number; queued: boolean }) => void }) {
  const [supplierId, setSupplierId] = useState(""); const [supplier, setSupplier] = useState(""); const [inv, setInv] = useState("");
  const have = useMemo<Have[]>(() => ingredients.map((i) => ({ id: i.id, name: i.name, unit: i.unit, pack_qty: i.pack_qty, cost_per_unit: i.cost_per_unit, category: i.category })), [ingredients]);
  /** a line read from the box or a photo: its price is what was said, else what it cost last time */
  const lineOf = (l: Line): GoodsLine => { const e = { ...l, each: l.packs?.each ? String(l.packs.each) : "" }, last = l.id ? Number(usual[l.id]?.cost ?? ingredients.find((i) => i.id === l.id)?.cost_per_unit ?? 0) : 0; return { ingredient_id: l.id ?? "", qty: l.qty ?? 0, unit_cost: l.cost ?? last, packs: false, q: !l.id || l.which.length || (l.packs && l.packs.each === null) ? e : null }; };
  const [lines, setLines] = useState<GoodsLine[]>(() => (seed ? readPantry(seed, have).map(lineOf) : [BLANK]));
  const [text, setText] = useState(""); const toast = useToast(); const id = useRef(crypto.randomUUID());
  const join = (more: GoodsLine[]) => setLines((was) => { const out = was.filter((l) => l.ingredient_id || l.q); for (const m of more) { const at = m.ingredient_id && !m.q ? out.findIndex((o) => o.ingredient_id === m.ingredient_id) : -1; if (at >= 0) out[at] = m; else out.push(m); } return out.length ? out : [BLANK]; });
  const put = (said: string) => { const got = readPantry(said, have); if (!got.length) { toast("Type an item and its amount", "err"); return; } join(got.map(lineOf)); setText(""); };
  const same = (g: Again) => { setSupplierId(suppliers.some((s) => s.id === g.supplier_id) ? g.supplier_id! : ""); setSupplier(g.supplier); setLines(g.lines.map((l) => ({ ingredient_id: l.ingredient_id, qty: Number(l.qty), unit_cost: Number(l.unit_cost), packs: false }))); };
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const byId = Object.fromEntries(ingredients.map((i) => [i.id, i]));
  /* A photographed supplier bill fills the form. Lines it could match land as rows to check;
     lines for things the pantry does not stock are listed apart, to add as ingredients first.
     Nothing is saved until "Add to pantry", exactly as when the form is typed. */
  const [reading, setReading] = useState(false);
  const [readNote, setReadNote] = useState<{ sample?: boolean; read: number; unmatched: BillLine[] } | null>(null);
  const scanBill = async (file: File) => {
    setErr(null); setReading(true);
    try {
      const r = await readSupplierBill(await photoToDataUrl(file));
      if ("error" in r) { setErr(r.error); return; }
      const known = r.lines.filter((l) => l.ingredient_id);
      if (r.supplier) { const sup = suppliers.find((x) => x.name.trim().toLowerCase() === r.supplier.trim().toLowerCase()); setSupplierId(sup?.id ?? ""); setSupplier(sup?.name ?? r.supplier); }
      if (r.invoice_no) setInv(r.invoice_no);
      /* a thing the pantry does not have yet comes in as a new item, by the name the list knows for it */
      const fresh = r.sample ? [] : r.lines.filter((l) => !l.ingredient_id).map((l) => { const w = { ...find(l.name, have), which: [] }; return lineOf({ said: l.name, ...w, qty: l.qty, cost: l.unit_cost || null, packs: null }); });
      if (known.length || fresh.length) setLines([...known.map((l) => ({ ingredient_id: l.ingredient_id!, qty: l.qty, unit_cost: l.unit_cost, packs: false })), ...fresh]);
      setReadNote({ sample: r.sample, read: known.length + fresh.length, unmatched: r.sample ? r.lines.filter((l) => !l.ingredient_id) : [] });
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not read that photo."); }
    finally { setReading(false); }
  };
  /* A line bought in packs lands in the ingredient's own unit: 2 packs of a 5 kg bag is 10 kg, at a fifth of the pack price. */
  const toUnits = (l: typeof lines[number]) => { const p = Number(byId[l.ingredient_id]?.pack_qty ?? 0); return l.packs && p > 0 ? { ingredient_id: l.ingredient_id, qty: l.qty * p, unit_cost: l.unit_cost / p } : { ingredient_id: l.ingredient_id, qty: l.qty, unit_cost: l.unit_cost }; };
  const total = lines.map(toUnits).reduce((t, l) => t + l.qty * l.unit_cost, 0);
  const set = (i: number, k: string, v: string | boolean) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: k === "ingredient_id" || k === "packs" ? v : Number(v) } : l)));
  const put1 = (i: number, l: GoodsLine) => setLines(lines.map((x, j) => (j === i ? l : x)));
  const wait = lines.filter((l) => l.q && (l.q.which.length || (l.q.packs && l.q.packs.each === null && !l.qty))).length;
  const count = lines.filter((l) => l.ingredient_id || l.q).length;
  return (
    <div className="space-y-5" data-goods-form>
      {/* the same order as last time, by who brought it (2026-12-27) */}
      {again.length > 0 && <div data-again><div className="text-[11px] uppercase tracking-[0.12em] font-semibold text-steel mb-2">Same as last time</div>
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">{again.map((g) => <button key={`${g.supplier_id ?? ""}${g.supplier}`} type="button" onClick={() => same(g)} data-same={g.supplier} className={cn("!min-h-[3.25rem] px-4 rounded-2xl text-left shrink-0 border", supplier === g.supplier ? "border-[var(--color-tint)] bg-[color-mix(in_srgb,var(--color-tint)_12%,var(--color-bg-2))]" : "border-[var(--color-separator)] bg-[var(--color-fill)]")}><span className="block text-[14px] font-bold leading-tight">{g.supplier}</span><span className="block text-[12px] text-[var(--color-label-2)]">{g.lines.length} item{g.lines.length === 1 ? "" : "s"} · {fmtDate(g.on)}</span></button>)}</div></div>}
      <div className="flex items-end gap-2 rounded-2xl border border-[var(--color-separator)] bg-[var(--color-fill)] p-2">
        <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} aria-label="Type or paste what came" data-goods-box placeholder="rice 25 kg 1500, onion 10 kg @ 40" className="flex-1 min-w-0 !border-0 !bg-transparent !shadow-none !min-h-11 !text-[16px] resize-none"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (text.trim()) put(text); } }} onPaste={(e) => { const t = e.clipboardData.getData("text"); if (/\n|,/.test(t.trim())) { e.preventDefault(); put(`${text} ${t}`); } }} />
        <Button size="sm" className="!min-h-11" disabled={!text.trim()} onClick={() => put(text)} data-goods-put>Put in list</Button>
      </div>
      {/* Scan: a real card with one obvious action, not a faint dashed box. */}
      <label className={cn("flex items-center gap-4 rounded-2xl border p-4 cursor-pointer transition-colors", reading ? "border-[var(--color-tint)] bg-[var(--color-green-2)]" : "border-[var(--color-separator)] hover:border-[var(--color-tint)]")}>
        <span className="h-12 w-12 rounded-2xl grid place-items-center shrink-0 bg-[var(--color-green-2)] text-[var(--color-green)]">{reading ? <Loader2 size={22} className="animate-spin" /> : <ScanText size={22} />}</span>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-semibold">{reading ? "Reading the bill…" : readNote ? "Scan another bill" : "Scan the supplier bill"}</span>
          <span className="block text-xs text-[var(--color-label-2)] mt-0.5">Photo, then check</span>
        </span>
        <span className="hidden sm:inline-flex shrink-0 items-center gap-1.5 h-10 px-4 rounded-full bg-[var(--color-tint)] text-[var(--color-on-tint)] text-sm font-semibold"><Camera size={15} /> Take photo</span>
        <input type="file" accept="image/*" capture="environment" className="sr-only !w-px !h-px !min-w-0 !p-0 !border-0" disabled={reading}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void scanBill(f); }} />
      </label>

      {readNote && (
        <div className="rounded-2xl border border-[var(--color-separator)] overflow-hidden">
          <div className="flex items-center gap-2.5 px-4 py-3 bg-[var(--color-green-2)]">
            <CheckCircle2 size={16} className="text-[var(--color-green)] shrink-0" />
            <span className="flex-1 min-w-0 text-[13.5px] font-semibold truncate">{readNote.read} item{readNote.read === 1 ? "" : "s"} read{supplier ? ` · ${supplier}` : ""}</span>
            {readNote.sample && <Pill tone="gold">sample</Pill>}
          </div>
          <div className="px-4 py-3 space-y-3 text-xs">
            <p className="text-[var(--color-label-2)]">Check before adding.{readNote.sample ? " Sample only — ask support." : ""}</p>
            {readNote.unmatched.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-[var(--color-orange)]"><AlertTriangle size={13} className="shrink-0" /> Not in pantry</div>
                <div className="flex flex-wrap gap-1.5 mt-2">{readNote.unmatched.map((l, k) => (
                  <span key={k} className="inline-flex items-center h-7 px-2.5 rounded-full bg-[color-mix(in_srgb,var(--color-orange)_14%,transparent)] text-[var(--color-orange)] font-semibold">{l.name} · {l.qty} × ₹{l.unit_cost}</span>))}</div>
                <p className="text-[var(--color-label-2)] mt-2">A real bill adds these as new items</p>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
        <Field label="Supplier">{suppliers.length ? <select aria-label="Supplier" value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setSupplier(suppliers.find((s) => s.id === e.target.value)?.name ?? ""); }}><option value="">— type a name —</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select> : null}{!supplierId && <input className={suppliers.length ? "mt-2" : ""} value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Murugan Traders" aria-label={suppliers.length ? "Supplier name" : "Supplier"} />}</Field>
        <Field label="Invoice no."><input value={inv} onChange={(e) => setInv(e.target.value)} /></Field>
      </div>

      {/* Items: one card per line. The ingredient across the top; quantity, cost, packs and the
          line's own total underneath, each labelled where it sits. */}
      <div>
        <div className="flex items-center mb-2.5"><span className="text-[11px] uppercase tracking-[0.12em] font-semibold text-steel">Items</span><span className="num ml-2 h-5 min-w-5 px-1.5 rounded-full bg-[var(--color-fill)] text-[11px] font-bold grid place-items-center">{lines.length}</span></div>
        <div className="space-y-2.5">
          {lines.map((l, i) => {
            const ing = byId[l.ingredient_id]; const pack = Number(ing?.pack_qty ?? 0); const u = toUnits(l); const unit = ing?.unit ?? l.q?.unit;
            const odd = l.ingredient_id && u.qty > 0 ? oddOne({ qty: u.qty, cost: u.unit_cost, unit: ing?.unit ?? "" }, usual[l.ingredient_id]) : null;
            return (
              <div key={i} className="rounded-2xl border border-[var(--color-separator)] p-3" data-goods-line={ing?.name ?? l.q?.name ?? ""}>
                <div className="flex items-center gap-2">
                  {l.q && (!l.ingredient_id || l.q.which.length > 0) ? <span className="flex-1 min-w-0 flex items-center gap-2 min-h-11"><b className="truncate text-[15px]">{l.q.which.length ? l.q.said : l.q.name}</b>{!l.q.which.length && <Pill tone="ready">new</Pill>}
                    {!l.ingredient_id && !l.q.which.length && <select value={l.q.unit} aria-label="Unit" onChange={(e) => { const x = inUnit({ qty: l.qty, cost: l.unit_cost, unit: l.q!.unit }, e.target.value); put1(i, { ...l, qty: x.qty ?? l.qty, unit_cost: x.cost ?? l.unit_cost, q: { ...l.q!, unit: x.unit } }); }} className="!w-[4.75rem] !h-11 !px-2 ml-auto shrink-0">{UNITS.map((x) => <option key={x}>{x}</option>)}</select>}</span> : <select className="flex-1 min-w-0" value={l.ingredient_id} onChange={(e) => set(i, "ingredient_id", e.target.value)} aria-label="Ingredient"><option value="">Choose an ingredient</option>{ingredients.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.unit})</option>)}</select>}
                  <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="icon-btn !rounded-full shrink-0 text-steel hover:text-chili hover:bg-[var(--color-fill)]" aria-label="Remove this item"><Trash2 size={16} /></button>
                </div>
                <div className="mt-2.5 grid gap-2.5 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_14.5rem] items-end">
                  <Field label={l.packs ? "Packs" : `Qty${unit ? ` (${unit})` : ""}${asSaid(l.qty, unit ?? "")}`}><input type="number" step="0.001" min="0" inputMode="decimal" className="num" value={l.qty || ""} onChange={(e) => set(i, "qty", e.target.value)} placeholder="0" /></Field>
                  <Field label={l.packs ? "Price per pack ₹" : "Cost per unit ₹"}><input type="number" step="0.01" min="0" inputMode="decimal" className="num" value={l.unit_cost || ""} onChange={(e) => set(i, "unit_cost", e.target.value)} placeholder="0.00" /></Field>
                  <div className="col-span-2 sm:col-span-1 flex items-center gap-3 sm:pb-0.5">
                    {pack > 0 && (
                      <button type="button" aria-pressed={l.packs} onClick={() => set(i, "packs", !l.packs)} title={`One pack is ${pack} ${ing!.unit}`}
                        className={cn("min-h-10 px-3 rounded-full text-xs font-semibold transition-colors whitespace-nowrap", l.packs ? "bg-[var(--color-tint)] text-[var(--color-on-tint)]" : "bg-[var(--color-fill)] text-[var(--color-label-2)]")}>In packs of {pack}</button>
                    )}
                    <span className="ml-auto text-right"><span className="block text-[11px] text-steel">Line total</span><span className="num font-semibold text-[15px] whitespace-nowrap">{formatINR(u.qty * u.unit_cost)}</span></span>
                  </div>
                </div>
                {l.q && <Asks l={l.q} have={have} onPick={(w) => put1(i, lineOf({ ...pickWhich(l.q!, w, have), cost: l.q!.cost }))} onEach={(v) => { const q = withEach(l.q!, v); put1(i, { ...l, qty: q.qty ?? 0, q }); }} />}
                {odd && <p className="mt-2 text-[12.5px] font-bold text-[var(--color-orange)]" data-odd>{odd}</p>}
              </div>
            );
          })}
        </div>
        <Button variant="outline" size="sm" className="mt-2.5" onClick={() => setLines([...lines, BLANK])}><Plus size={14} /> Add item</Button>
      </div>

      <div className="flex items-end justify-between gap-3 border-t border-[var(--color-separator)] pt-4">
        <span><span className="block text-sm text-steel">Total</span><span className="block text-xs text-[var(--color-label-2)]">{count} item{count === 1 ? "" : "s"} · at these costs</span></span>
        <span className="num font-display text-[26px] leading-none">{formatINR(total)}</span>
      </div>
      {err && <p className="text-sm text-chili">{err}</p>}
      <Button size="lg" className="w-full" disabled={pending || wait > 0} loading={pending} data-goods-save onClick={() => start(async () => {
        setErr(null);
        const out: AddLine[] = lines.filter((l) => (l.ingredient_id || l.q) && l.qty > 0).map((l) => { const u = toUnits(l), each = l.q?.packs && Number(l.q.each) > 0 ? Number(l.q.each) : null;
          if (l.ingredient_id) return { ingredient_id: l.ingredient_id, qty: u.qty, cost: u.unit_cost, pack_qty: each };
          const s = starter(l.q!); return { name: l.q!.name, unit: l.q!.unit, category: l.q!.category, qty: l.qty, cost: l.unit_cost, low: s.low, full: s.full, track: s.track, shelf: s.shelf, pack_qty: each }; });
        if (!out.length) { setErr("Add at least one item and how much came."); return; }
        const r = await pantryAddAnywhere({ id: id.current, mode: "came", lines: out, supplier, supplierId: supplierId || null, invoice: inv });
        if ("error" in r) setErr(r.error!); else onDone({ id: id.current, n: out.length, queued: "queued" in r });
      })}><PackagePlus size={17} /> {wait > 0 ? `${wait} still ${wait === 1 ? "needs" : "need"} an answer` : "Add to pantry"}</Button>
    </div>
  );
}
