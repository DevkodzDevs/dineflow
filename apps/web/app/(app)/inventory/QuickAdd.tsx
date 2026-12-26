"use client";
/**
 * Add items (2026-12-27, Smart Pantry): one box to type, paste or tell — "rice 25 kg, onion 10 kg, 2 bags basmati" — and a wall of
 * things to tap, English and Tamil, what this menu cooks with first. Everything lands in one list; Add all saves it in one go.
 * An item the pantry has already is never added twice: its line says what it will read now. Loaded only when it is opened.
 */
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { X, Plus, Check, ListPlus, CornerDownLeft, UtensilsCrossed } from "lucide-react";
import { Button, cn, useToast } from "@/components/ui";
import { INGREDIENT_CATEGORIES, UNITS } from "@dineflow/shared";
import { KNOWN, type Known } from "@/lib/pantry/words";
import { asSaid, bare, find, inUnit, oddOne, pickWhich, readPantry, starter, knownFor, type Have, type Line } from "@/lib/pantry/read";
import { menuNeeds, type AddLine } from "./pantry";
import { pantryAddAnywhere } from "@/lib/offline/pantry";
import type { Ing } from "./Purchasing";
import type { Usual } from "./Today";

export type Row = Line & { key: string; level: boolean;
  /** an item that has stock: this much more, not this much in all */
  plus?: boolean; ratio: number | null; each: string };
let n = 0;
const rowOf = (l: Line, have: Have[], tracks: Record<string, string | undefined>): Row => ({ ...l, key: `r${++n}`, level: l.id ? tracks[l.id] === "level" : l.qty === null && !l.packs && starter(l).track === "level", ratio: null, each: l.packs?.each ? String(l.packs.each) : "" });

/** Which one, and what one bag holds: the two things a line can still need. Shared with Goods arrived. */
export function Asks({ l, have, onPick, onEach }: { l: Pick<Line, "which" | "packs" | "unit" | "said"> & { each: string }; have: Have[]; onPick: (w: Line["which"][number]) => void; onEach: (v: string) => void }) {
  void have;
  return (<>
    {l.which.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1.5" data-which>
      <span className="text-[12.5px] font-bold text-[var(--color-orange)] mr-0.5">Which one?</span>
      {l.which.map((w) => <button key={w.id ?? w.name} type="button" onClick={() => onPick(w)} className="!min-h-10 pointer-coarse:!min-h-11 px-3 rounded-full bg-[color-mix(in_srgb,var(--color-orange)_14%,transparent)] text-[13px] font-semibold">{w.name}</button>)}</div>}
    {l.packs && !l.which.length && l.packs.each === null && <label className="mt-2 flex items-center gap-2 text-[13px] font-bold text-[var(--color-orange)]" data-each>
      1 {l.packs.word} = <input type="number" inputMode="decimal" min="0" step="0.001" autoComplete="off" className="num !w-24 !h-11" value={l.each} onChange={(e) => onEach(e.target.value)} aria-label={`What one ${l.packs.word} holds`} /> {l.unit}</label>}
  </>);
}
export const withEach = <T extends Line & { each: string }>(l: T, v: string): T => { const e = Number(v); return { ...l, each: v, qty: e > 0 && l.packs ? Math.round(l.packs.n * e * 1000) / 1000 : null }; };

const RATIO = [["Full", 1], ["Half", 0.5], ["Empty", 0]] as const;

export default function QuickAdd({ ingredients, usual, seed, onDone }: { ingredients: (Ing & { category?: string | null; track?: string })[]; usual: Record<string, Usual>; seed?: string; onDone: (r: { id: string; n: number; queued: boolean } | null) => void }) {
  const have = useMemo<Have[]>(() => ingredients.map((i) => ({ id: i.id, name: i.name, unit: i.unit, pack_qty: i.pack_qty, cost_per_unit: i.cost_per_unit, category: i.category })), [ingredients]);
  const byId = useMemo(() => Object.fromEntries(ingredients.map((i) => [i.id, i])), [ingredients]);
  const tracks = useMemo(() => Object.fromEntries(ingredients.map((i) => [i.id, i.track])), [ingredients]);
  const [rows, setRows] = useState<Row[]>(() => (seed ? readPantry(seed, have).map((l) => ({ ...rowOf(l, have, tracks), plus: true })) : []));
  const [text, setText] = useState(""); const [cat, setCat] = useState<string | null>(null);
  const [needs, setNeeds] = useState<string[] | null>(null);
  const [pending, start] = useTransition(); const toast = useToast(); const box = useRef<HTMLTextAreaElement>(null); const id = useRef(crypto.randomUUID());
  useEffect(() => { let on = true; menuNeeds().then((r) => { if (on) setNeeds(r); }, () => { if (on) setNeeds([]); }); return () => { on = false; }; }, []);

  const put = (said: string) => {
    const got = readPantry(said, have); if (!got.length) { toast("Type an item and its amount", "err"); return; }
    setRows((was) => { const out = [...was]; for (const l of got) { const r = rowOf(l, have, tracks), at = out.findIndex((o) => o.name === r.name && !o.which.length && !r.which.length); if (at >= 0) out[at] = { ...r, key: out[at].key }; else out.push(r); } return out; });
    setText(""); box.current?.focus();
  };
  const set = (key: string, p: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const inPantry = useMemo(() => { const s = new Set<string>(); for (const h of have) { const k = knownFor(h.name); if (k) s.add(k.name); s.add(h.name); } return s; }, [have]);
  const chosen = new Set(rows.map((r) => r.known?.name ?? r.name));
  const tap = (k: Known) => { const at = rows.find((r) => (r.known?.name ?? r.name) === k.name); if (at) setRows(rows.filter((r) => r !== at)); else setRows([...rows, rowOf({ said: k.name, qty: null, cost: null, packs: null, ...find(k.name, have), which: [] }, have, tracks)]); };

  /* a word typed with no number looks in the list as well */
  const look = /\d|\n/.test(text) ? "" : bare(text);
  const menuSet = needs ?? [];
  const tiles = look.length >= 2 ? KNOWN.filter((k) => [k.name, k.ta, ...k.also].some((w) => bare(w).includes(look)))
    : cat ? KNOWN.filter((k) => k.category === cat)
    : menuSet.length ? menuSet.map((m) => KNOWN.find((k) => k.name === m)).filter((k): k is Known => !!k && !inPantry.has(k.name)) : KNOWN.filter((k) => !inPantry.has(k.name));
  const wait = rows.filter((r) => r.which.length || (r.packs && r.packs.each === null && r.qty === null)).length;

  const save = () => start(async () => {
    const lines: AddLine[] = rows.map((r) => {
      const s = starter(r), full = r.id ? Number((byId[r.id] as { full_qty?: number | null } | undefined)?.full_qty) || s.full : s.full;
      const qty = r.level && r.ratio !== null ? full * r.ratio : r.level ? null : r.qty, pack = Number(r.each) > 0 && r.packs ? Number(r.each) : null;
      return r.id ? { ingredient_id: r.id, qty, cost: r.cost, pack_qty: pack, plus: !r.level && !!r.plus } : { name: r.name, unit: r.unit, category: r.category, qty, cost: r.cost, low: s.low, full: s.full, track: r.level ? "level" as const : "exact" as const, shelf: s.shelf, pack_qty: pack };
    });
    const r = await pantryAddAnywhere({ id: id.current, mode: "have", lines });
    if ("error" in r) { toast(r.error!, "err"); return; }
    onDone({ id: id.current, n: rows.length, queued: "queued" in r });
  });

  return (
    <div className="space-y-4" data-quick-add>
      <div className="rounded-[20px] border border-[var(--color-separator)] bg-[var(--color-fill)] p-2.5">
        <textarea ref={box} rows={2} value={text} autoFocus onChange={(e) => setText(e.target.value)} aria-label="Type or paste your items" data-pantry-box
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (text.trim()) put(text); } }}
          onPaste={(e) => { const t = e.clipboardData.getData("text"); if (/\n|,/.test(t.trim())) { e.preventDefault(); put(`${text} ${t}`); } }}
          placeholder={"rice 25 kg, onion 10 kg, 2 bags basmati\nஅரிசி 25 கிலோ, பால் 5 லிட்டர்"} className="!border-0 !bg-transparent !shadow-none !min-h-[4rem] !text-[16px] resize-none" />
        <div className="flex items-center gap-2 px-1"><span className="flex-1 min-w-0 text-[12px] text-steel">Type, paste a list, or tell Madz</span>
          <Button size="sm" disabled={!text.trim()} onClick={() => put(text)} className="!min-h-11" data-put><CornerDownLeft size={15} aria-hidden /> Put in list</Button></div>
      </div>

      {rows.length > 0 && <ul className="space-y-2" data-quick-rows aria-label="Your list">
        {rows.map((r) => { const mine = r.id ? byId[r.id] : null, now = mine ? Number(mine.current_stock) : null, odd = r.level ? null : oddOne(r, r.id ? { cost: usual[r.id]?.cost } : null), adds = !!r.plus && now! > 0; return (
          <li key={r.key} className="feather !rounded-[18px] p-3" data-row={r.name}>
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex-1 min-w-0">
                <div className="font-bold text-[15px] leading-tight truncate">{r.which.length ? r.said : r.name}</div>
                <div className="text-[12.5px] text-[var(--color-label-2)] truncate">{r.which.length ? "tap the right one" : <>{r.known?.ta ? `${r.known.ta} · ` : ""}{mine ? (r.level ? "in the pantry" : `now ${Math.round(now! * 100) / 100} ${r.unit}${r.qty !== null && r.qty !== now ? ` → ${adds ? Math.round((now! + r.qty) * 100) / 100 : r.qty}` : ""}`) : "new"}{r.level ? "" : asSaid(adds && r.qty !== null ? now! + r.qty : r.qty, r.unit)}</>}</div>
              </div>
              {r.level ? (
                <div className="flex gap-1 shrink-0" role="group" aria-label={`${r.name}: how much`}>{RATIO.map(([w, v]) => (
                  <button key={w} type="button" aria-pressed={r.ratio === v} onClick={() => set(r.key, { ratio: v })} className={cn("!min-h-11 px-2.5 rounded-xl text-[13px] font-bold", r.ratio === v ? "bg-[var(--color-tint)] text-[var(--color-on-tint)]" : "bg-[var(--color-fill)]")}>{w}</button>))}</div>
              ) : (<>
                <input type="number" inputMode="decimal" min="0" step="0.001" className="num !w-[5.5rem] !h-11 shrink-0 text-right" value={r.qty ?? ""} placeholder="0" aria-label={`${r.name}: amount`} onChange={(e) => set(r.key, { qty: e.target.value === "" ? null : Math.max(0, Number(e.target.value)), packs: r.packs?.each === null ? null : r.packs })} />
                {r.id ? <span className="w-9 shrink-0 text-[13px] font-bold text-steel">{r.unit}</span>
                  : <select value={r.unit} aria-label={`${r.name}: unit`} onChange={(e) => set(r.key, inUnit(r, e.target.value))} className="!w-[4.5rem] !h-11 !px-2 shrink-0">{UNITS.map((u) => <option key={u}>{u}</option>)}</select>}
              </>)}
              <button type="button" onClick={() => setRows(rows.filter((x) => x !== r))} aria-label={`Take ${r.name} off the list`} className="h-11 w-9 shrink-0 grid place-items-center text-steel hover:text-[var(--color-red)]"><X size={17} aria-hidden /></button>
            </div>
            <Asks l={r} have={have} onPick={(w) => { const p = pickWhich(r, w, have); set(r.key, { ...p, level: p.id ? tracks[p.id] === "level" : false }); }} onEach={(v) => setRows(rows.map((x) => (x === r ? withEach(r, v) : x)))} />
            {odd && <p className="mt-1.5 text-[12.5px] font-bold text-[var(--color-orange)]" data-odd>{odd}</p>}
            {!!r.id && !r.level && !r.which.length && now! > 0 && r.qty !== null && <div className="mt-2 flex gap-1.5" role="group" aria-label={`${r.name}: this is`} data-plus={adds}>{([[false, "In all now"], [true, "Add to it"]] as const).map(([v, w]) => <button key={w} type="button" aria-pressed={adds === v} onClick={() => set(r.key, { plus: v })} className={cn("!min-h-9 pointer-coarse:!min-h-11 px-3 rounded-full text-[12.5px] font-bold", adds === v ? "bg-[color-mix(in_srgb,var(--color-tint)_18%,transparent)] text-[var(--color-tint)]" : "bg-[var(--color-fill)] text-[var(--color-label-2)]")}>{w}</button>)}</div>}
            {!r.id && !r.which.length && <button type="button" onClick={() => set(r.key, { level: !r.level, ratio: null })} className="!min-h-9 pointer-coarse:!min-h-11 mt-0.5 text-[12.5px] font-semibold text-[var(--color-tint)]">{r.level ? "Count it exactly instead" : "Only Full / Half / Empty"}</button>}
          </li>); })}
      </ul>}

      <div className="space-y-2.5">
        <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1 [scrollbar-width:none]" role="group" aria-label="Kinds">
          {[null, ...INGREDIENT_CATEGORIES].map((c) => <button key={c ?? "menu"} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} data-kind={c ?? "menu"}
            className={cn("!min-h-11 px-3.5 rounded-full text-[13px] font-bold whitespace-nowrap capitalize shrink-0 inline-flex items-center gap-1.5", cat === c ? "bg-[var(--color-tint)] text-[var(--color-on-tint)]" : "bg-[var(--color-fill)] text-[var(--color-label-2)]")}>{c ?? <><UtensilsCrossed size={14} aria-hidden /> For your menu</>}</button>)}
        </div>
        {needs === null && !cat && !look ? <div className="shimmer h-40 rounded-2xl" /> : (
          <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))]" data-tiles={tiles.length}>
            {tiles.map((k) => { const on = chosen.has(k.name), got = inPantry.has(k.name); return (
              <button key={k.name} type="button" onClick={() => tap(k)} aria-pressed={on} data-tile={k.name}
                className={cn("!min-h-[3.75rem] min-w-0 rounded-2xl px-3 py-2 text-left border flex items-center gap-2 transition-colors", on ? "border-[var(--color-tint)] bg-[color-mix(in_srgb,var(--color-tint)_14%,var(--color-bg-2))]" : "border-[var(--color-separator)] bg-[var(--color-bg-2)] hover:bg-[var(--color-fill)]")}>
                <span className="flex-1 min-w-0"><span className="block text-[13.5px] font-bold leading-tight line-clamp-2">{k.name}</span><span className="block text-[12px] text-[var(--color-label-2)] truncate">{k.ta}</span></span>
                {on ? <Check size={16} className="shrink-0 text-[var(--color-tint)]" aria-hidden /> : got ? <span className="shrink-0 text-[10.5px] font-bold text-steel">have</span> : <Plus size={15} className="shrink-0 text-steel" aria-hidden />}
              </button>); })}
            {!tiles.length && <p className="col-span-full py-3 text-[13.5px] text-steel">{look ? "Not in the list. Put it in with its amount." : "Your menu's items are all here."}</p>}
          </div>)}
      </div>

      {rows.length > 0 && <div className="sticky bottom-0 -mx-1 px-1 pt-2 pb-1 bg-[linear-gradient(to_top,var(--color-bg-2)_70%,transparent)] z-10">
        <Button size="lg" className="w-full" disabled={pending || wait > 0} loading={pending} onClick={save} data-add-all><ListPlus size={18} aria-hidden /> {wait > 0 ? `${wait} still ${wait === 1 ? "needs" : "need"} an answer` : `Add all ${rows.length}`}</Button></div>}
    </div>
  );
}
