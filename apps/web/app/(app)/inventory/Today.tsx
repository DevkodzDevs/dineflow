"use client";
/**
 * The one card on top of the Pantry (2026-12-27, Smart Pantry): only what there is to do now — goods due today, tomorrow's order
 * in the afternoon, tonight's few questions — and one line of what the pantry noticed. Nothing to do: no card. What is due comes
 * with the page; the rest is asked for once the page has painted, straight from the browser, and kept on the device so the
 * night's questions and "same as last time" are there with no line.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Truck, ClipboardList, MoonStar, Sparkles, ChevronRight, PackageCheck, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui";
import { formatINR } from "@/lib/format";
import { getClient } from "@/lib/supabase/lazy";
import { cacheGet, cacheSet } from "@/lib/offline/db";

export type DueLine = { id: string; ingredient_id: string; name: string; unit: string; qty: number; unit_cost: number; offer_qty: number | null; offer_cost: number | null };
export type Due = { id: string; po_no: number; supplier: string | null; expected_on: string | null; lines: DueLine[] };
export type TodayInfo = { hour: number; arriving: Due[]; to_order: number; items: number; night: string; checked: boolean } | null;
export type Usual = { qty: number; cost: number; n: number };
export type Again = { supplier_id: string | null; supplier: string; on: string; lines: { ingredient_id: string; qty: number; unit_cost: number }[] };
export type PlanLine = { ingredient_id: string; name: string; unit: string; qty: number; unit_cost: number; have: number; need: number; why: string };
export type Plan = { date: string; covers: number | null; groups: { supplier_id: string | null; supplier: string | null; phone: string | null; lines: PlanLine[] }[] };
export type Question = { id: string; name: string; unit: string; category: string | null; stock: number; below: boolean; today: number };
type Thing = { id: string; name: string; unit: string };
export type Smart = {
  run_out: (Thing & { stock: number; days: number; dish: string | null; plates: number | null })[];
  use_first: (Thing & { qty: number; age: number; keeps: number })[];
  prices: (Thing & { was: number; now: number; supplier: string | null; dish: string | null; plate: number | null })[];
  cheaper: (Thing & { supplier: string; price: number; now_from: string; now_price: number; saves: number })[];
  short: (Thing & { counts: number; pct: number; lost: number; value: number; why: "recipe" | "loss"; dish: string | null; dish_id: string | null; per: number | null; better: number | null })[];
  by_hand: number; learned: (Thing & { was: number; now: number })[];
};
export type Batch = { id: string; kind: "have" | "came" | "order"; purchase_id: string | null; created_at: string };
export type Extras = { smart: Smart | null; again: Again[]; usual: Record<string, Usual>; questions: Question[]; plan: Plan | null; batches: Batch[] };
export const NONE: Extras = { smart: null, again: [], usual: {}, questions: [], plan: null, batches: [] };
const KEEP = "pantry:extras";
/** afternoon to midnight: tomorrow's order; eight at night to four in the morning: the night's questions */
export const orderTime = (h: number) => h >= 15, checkTime = (h: number) => h >= 20 || h < 4;

/** Asked for after the page has painted; `stamp` changes when stock or an order does. */
export function useExtras(rid: string, hour: number | null, stamp: string): [Extras, () => void] {
  const [x, setX] = useState<Extras>(NONE); const [again, setAgain] = useState(0);
  useEffect(() => {
    if (hour === null) return;
    let on = true;
    const go = async () => {
      try {
        const s = await getClient(), day = new Date(Date.now() - 864e5).toISOString();
        const [a, g, q, p, b] = await Promise.all([s.rpc("pantry_smart"), s.rpc("pantry_goods"), s.rpc("pantry_questions"), orderTime(hour) ? s.rpc("pantry_plan") : null,
          s.from("pantry_batches").select("id, kind, purchase_id, created_at").eq("restaurant_id", rid).is("undone_at", null).gt("created_at", day).order("created_at", { ascending: false }).limit(20)]);
        if (a.error || g.error || q.error) throw a.error ?? g.error ?? q.error;
        const v: Extras = { smart: a.data as Smart, again: g.data?.again ?? [], usual: g.data?.usual ?? {}, questions: (q.data ?? []) as Question[], plan: (p?.data ?? null) as Plan | null, batches: (b.data ?? []) as Batch[] };
        if (on) setX(v); void cacheSet(`${KEEP}:${rid}`, v);
      } catch { const c = await cacheGet<Extras>(`${KEEP}:${rid}`); if (on) setX(c ? { ...c.v, plan: null } : { ...NONE }); }
    };
    const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number };
    const t = w.requestIdleCallback ? w.requestIdleCallback(() => void go(), { timeout: 1500 }) : window.setTimeout(() => void go(), 400);
    return () => { on = false; if (!w.requestIdleCallback) window.clearTimeout(t as number); };
  }, [rid, hour, stamp, again]);
  return [x, useCallback(() => setAgain((n) => n + 1), [])];
}

const f = (n: number) => String(Math.round(Number(n) * 100) / 100);
export type Note = { key: string; tone: "red" | "orange" | "tint"; text: string; kind: "run_out" | "use_first" | "price" | "cheaper" | "short" | "learned" | "ask"; at: number };
/** what the pantry noticed, as sentences, the most pressing first */
export function notesOf(s: Smart | null): Note[] {
  if (!s) return [];
  return [
    ...s.run_out.map((r, at): Note => ({ key: `o${r.id}`, kind: "run_out", at, tone: "red", text: r.dish && r.plates !== null ? `${r.name} is enough for ${r.plates} more ${r.dish}` : `${r.name}: ${f(r.stock)} ${r.unit} left, about ${r.days < 1 ? "half a day" : "a day"}` })),
    ...s.use_first.map((r, at): Note => ({ key: `u${r.id}`, kind: "use_first", at, tone: "orange", text: `${r.name}: ${f(r.qty)} ${r.unit} came ${r.age} day${r.age === 1 ? "" : "s"} ago. Check it, use it first` })),
    ...s.prices.map((r, at): Note => { const d = r.now - r.was, p = Number(r.plate) || 0; return { key: `p${r.id}`, kind: "price", at, tone: d > 0 ? "orange" : "tint", text: `${r.name} is ${formatINR(Math.abs(d), { whole: Math.abs(d) >= 10 })} ${d > 0 ? "more" : "less"} ${r.unit === "pcs" ? "each" : `a ${r.unit}`}${r.dish && Math.abs(p) >= 0.5 ? `. ${r.dish} costs ${formatINR(Math.abs(p))} ${d > 0 ? "more" : "less"} to make` : ""}` }; }),
    ...s.short.map((r, at): Note => ({ key: `s${r.id}`, kind: "short", at, tone: "orange", text: r.why === "recipe" ? `${r.name} is ${r.pct}% short at every count. ${r.dish ? `The recipe of ${r.dish} may be too small` : "A recipe may be too small"}` : `${r.name}: ${f(r.lost)} ${r.unit} missing (${formatINR(r.value, { whole: true })}), different each time. Look for waste or loss` })),
    ...s.cheaper.map((r, at): Note => ({ key: `c${r.id}`, kind: "cheaper", at, tone: "tint", text: `${r.name}: ${r.supplier} gave it at ${formatINR(r.price)}, ${r.now_from} at ${formatINR(r.now_price)}` })),
    ...(s.by_hand > 0 ? [{ key: "ask", kind: "ask" as const, at: 0, tone: "tint" as const, text: `Let the pantry set the low levels of ${s.by_hand} item${s.by_hand === 1 ? "" : "s"} by itself?` }] : []),
    ...(s.learned.length ? [{ key: "learned", kind: "learned" as const, at: 0, tone: "tint" as const, text: `Low levels follow your use now: ${s.learned.slice(0, 3).map((l) => `${l.name} ${f(l.now)} ${l.unit}`).join(", ")}${s.learned.length > 3 ? ` and ${s.learned.length - 3} more` : ""}` }] : []),
  ];
}

export function TodayCard({ was = 0, today, extras, busy, onAll, onFix, onOrder, onCheck, onNotes }: { was?: number; today: TodayInfo; extras: Extras; busy: string | null; onAll: (d: Due) => void; onFix: (d: Due) => void; onOrder: () => void; onCheck: () => void; onNotes: () => void }) {
  /* the card's lines come after the paint: until then its place is kept as tall as it was last time (a cookie, read by page.tsx) */
  const box = useRef<HTMLElement>(null), waiting = extras === NONE;
  useEffect(() => { if (waiting || !today) return; const h = Math.round(box.current?.offsetHeight ?? 0); if (h !== was) document.cookie = `df-pantry-card=${h}; path=/inventory; max-age=31536000; samesite=lax`; }, [extras, today, waiting, was]);
  if (!today) return null;
  const notes = notesOf(extras.smart), items = extras.plan?.groups.reduce((t, g) => t + g.lines.length, 0) ?? 0;
  const order = orderTime(today.hour) && items > 0, check = checkTime(today.hour) && !today.checked && extras.questions.length > 0;
  if (!today.arriving.length && !order && !check && !notes.length) return waiting && was ? <div className="feather !rounded-[22px]" style={{ height: was }} aria-hidden data-pantry-place /> : null;
  const row = "flex items-center gap-3 px-3.5 py-3 min-w-0 max-[430px]:flex-wrap";
  const pic = (I: LucideIcon, hue: string) => <span className="h-11 w-11 shrink-0 rounded-[14px] grid place-items-center" style={{ background: `color-mix(in srgb, var(${hue}) 16%, transparent)`, color: `var(${hue})` }} aria-hidden><I size={21} /></span>;
  const say = (a: string, b: string) => <span className="flex-1 min-w-[9rem]"><span className="block text-[15px] font-bold leading-tight">{a}</span><span className="block mt-0.5 text-[12.5px] text-[var(--color-label-2)]">{b}</span></span>;
  return (
    <section ref={box} style={waiting && was ? { minHeight: was } : undefined} className="feather !rounded-[22px] overflow-hidden divide-y divide-[var(--color-separator)]" aria-label="To do now" data-pantry-today>
      {today.arriving.map((d) => { const said = d.lines.filter((l) => l.offer_qty !== null && Number(l.offer_qty) !== Number(l.qty)).length; return (
        <div key={d.id} className={row} data-arriving={d.po_no}>{pic(Truck, "--color-orange")}
          {say(`${d.supplier ?? `Order ${d.po_no}`} is due`, `${d.lines.length} item${d.lines.length === 1 ? "" : "s"} · ${d.lines.slice(0, 3).map((l) => l.name).join(", ")}${said ? ` · supplier changed ${said}` : ""}`)}
          <span className="flex gap-2 max-[430px]:w-full"><button type="button" onClick={() => onFix(d)} disabled={!!busy} className="svc-btn quiet sm flex-1 !whitespace-nowrap" data-fix>Something&apos;s short</button>
            <button type="button" onClick={() => onAll(d)} disabled={!!busy} className="svc-btn go sm flex-1" data-all-came><PackageCheck size={17} aria-hidden /><span>{busy === d.id ? "Saving…" : "All came"}</span></button></span></div>); })}
      {order && <div className={row} data-order-ready>{pic(ClipboardList, "--color-tint")}{say("Tomorrow's order is ready", `${items} item${items === 1 ? "" : "s"} · ${extras.plan!.groups.length} supplier${extras.plan!.groups.length === 1 ? "" : "s"}`)}
        <button type="button" onClick={onOrder} className="svc-btn go sm max-[430px]:w-full" data-see-order>See order</button></div>}
      {check && <div className={row} data-night-check>{pic(MoonStar, "--color-violet")}{say(`${extras.questions.length} quick question${extras.questions.length === 1 ? "" : "s"}`, "Tonight's stock check, about a minute")}
        <button type="button" onClick={onCheck} className="svc-btn go sm max-[430px]:w-full" data-start-check>Start</button></div>}
      {notes.length > 0 && <button type="button" onClick={onNotes} className="w-full text-left flex items-center gap-3 px-3.5 py-2.5 !min-h-[3.25rem] hover:bg-[var(--color-fill)]" data-noticed={notes.length}>
        <Sparkles size={18} className="shrink-0 mx-3" style={{ color: `var(--color-${notes[0].tone})` }} aria-hidden />
        <span className={cn("flex-1 min-w-0 text-[13.5px] font-semibold line-clamp-2")}>{notes[0].text}</span>
        {notes.length > 1 && <span className="num shrink-0 text-[12.5px] font-bold text-steel">+{notes.length - 1}</span>}<ChevronRight size={17} className="shrink-0 text-steel" aria-hidden /></button>}
    </section>
  );
}
