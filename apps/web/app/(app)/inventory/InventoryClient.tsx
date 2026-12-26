"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Boxes, Receipt, ClipboardList, Store, BookOpen, Plus, Trash2, Pencil, ListPlus, Undo2, X, AlertTriangle, History, Droplets, Truck, Search, ScanBarcode, Milk, Drumstick, Fish, Carrot, Apple, Wheat, CupSoda, Package, SprayCan, CircleCheck, CircleAlert, ArrowUp, ArrowDown, ArrowUpDown, ChevronRight, LayoutGrid, Rows3, type LucideIcon } from "lucide-react";
import { Button, Card, Field, Sheet, Empty, Pill, cn, FlapShuffle, useToast } from "@/components/ui";
import { Say } from "@/components/ui/Say";
import { SvcHead } from "@/components/ui/Service";
import type { Word } from "@/lib/say";
import { formatINR, fmtTime, fmtDate } from "@/lib/format";
import { UNITS, INGREDIENT_CATEGORIES, WASTE_REASONS, LIQUOR_KINDS, LIQUOR_LABEL, costPerUnit, measureCost } from "@dineflow/shared";
import { saveIngredient, archiveIngredient, moveStock, ingredientPrices, type PriceHistory } from "./actions";
import { pantryUndo } from "./pantry";
import { pantryReceiveAnywhere, countAnywhere } from "@/lib/offline/pantry";
import { PANTRY_EVENT, takePantry } from "@/lib/pantry/open";
import { NONE, TodayCard, useExtras, type Due, type TodayInfo } from "./Today";
import { PurchaseOrders, Suppliers, WastageView, type Ing, type Supplier, type Po, type Wastage } from "./Purchasing";
import { ViewSwitch, ViewSide, useViewPref } from "@/components/ui/ViewSwitch";

/* the quick sheets: fetched once the page has painted, so the Pantry opens no slower and they are there with no line */
const wait = () => <div className="shimmer h-64 rounded-2xl" />;
const loadAdd = () => import("./QuickAdd"), loadGoods = () => import("./GoodsArrived"), loadDaily = () => import("./Daily");
const QuickAdd = dynamic(loadAdd, { ssr: false, loading: wait }), GoodsArrived = dynamic(loadGoods, { ssr: false, loading: wait });
const CameSheet = dynamic(() => loadDaily().then((m) => m.CameSheet), { ssr: false, loading: wait }), OrderNow = dynamic(() => loadDaily().then((m) => m.OrderNow), { ssr: false, loading: wait });
const CheckSheet = dynamic(() => loadDaily().then((m) => m.CheckSheet), { ssr: false, loading: wait }), NotesSheet = dynamic(() => loadDaily().then((m) => m.NotesSheet), { ssr: false, loading: wait });

type Led = { id: string; ingredient_id: string; qty: number; reason: string; sub_reason?: string | null; note: string | null; created_at: string };
type Pur = { id: string; supplier: string | null; invoice_no: string | null; total: number; purchased_at: string; po_id?: string | null };
type IngRow = Ing & { barcode?: string | null; category?: string | null; brand?: string | null; liquor_kind?: string | null; pack_cost?: number | null; track?: string; full_qty?: number | null; shelf_days?: number | null };
type Tab = "stock" | "purchases" | "orders" | "suppliers" | "wastage" | "ledger";
const TAB_ICON: Record<Tab, LucideIcon> = { stock: Boxes, purchases: Receipt, orders: ClipboardList, suppliers: Store, wastage: Trash2, ledger: BookOpen };
type Lvl = "out" | "low" | "ok";
/* the pantry's three colours (globals.css SIMPLE SERVICE): finished red, running low amber, enough green */
const LVL: Record<Lvl, { w: Word; cls: string; Icon: LucideIcon; order: number }> = {
  out: { w: "finished", cls: "st-late", Icon: AlertTriangle, order: 0 }, low: { w: "running_low", cls: "st-cook", Icon: CircleAlert, order: 1 }, ok: { w: "enough", cls: "st-ready", Icon: CircleCheck, order: 2 },
};
/** an ingredient's picture by its category */
const ING_ICON: Record<string, LucideIcon> = { vegetable: Carrot, fruit: Apple, grocery: Wheat, dairy: Milk, meat: Drumstick, seafood: Fish, beverage: CupSoda, packaged: Package, cleaning: SprayCan, other: Package };
/** …and its colour, by the same category (a colour token's name) */
const ING_HUE: Record<string, string> = { vegetable: "green", fruit: "orange", grocery: "orange", dairy: "blue", meat: "red", seafood: "cyan", beverage: "violet", packaged: "violet", cleaning: "cyan", other: "blue" };

/** An ingredient's picture in its kind's own colour (2026-10-20 — the owner could barely see the old one: the state's
    green drawn on the state's green wash, the same on every healthy item). A wash of the hue over the card, a hairline
    of it, and the drawing in the hue mixed a fifth toward the ink — lifted in the dark themes, deepened in the light
    ones, so it reads on all five. A finished or low item also carries a dot in its state's colour on the corner. */
function IngIcon({ cat, level }: { cat: string | null | undefined; level: Lvl }) {
  const I = ING_ICON[cat ?? "other"] ?? Package; const hue = `var(--color-${ING_HUE[cat ?? "other"] ?? "blue"})`;
  return (
    <span className="relative h-12 w-12 shrink-0 rounded-[15px] grid place-items-center" data-ing-icon
      style={{ background: `color-mix(in srgb, ${hue} 17%, var(--color-bg-2))`, color: `color-mix(in srgb, ${hue} 80%, var(--color-label))`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${hue} 36%, transparent)` }}>
      <I size={23} strokeWidth={2.1} aria-hidden />
      {level !== "ok" && <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full" style={{ background: "var(--st)", boxShadow: "0 0 0 2.5px var(--color-bg-2)" }} aria-hidden />}
    </span>
  );
}

export function InventoryClient({ ingredients, ledger, purchases, suppliers = [], orders = [], wastage = null, restaurant = "", today = null, rid = "", boss = false, cardH = 0 }: { ingredients: IngRow[]; ledger: Led[]; purchases: Pur[]; suppliers?: Supplier[]; orders?: Po[]; wastage?: Wastage; restaurant?: string; today?: TodayInfo; rid?: string; boss?: boolean; cardH?: number }) {
  const [tab, setTab] = useState<Tab>("stock");
  const [editing, setEditing] = useState<Partial<IngRow> | null>(null);
  /* 0220: a bottle's fields show when the unit is ml, and its cost line follows what is typed. The form stays uncontrolled;
     its changes are noted against the ingredient being edited, so opening another starts from that one's own values. */
  const [typed, setTyped] = useState<{ for: Partial<IngRow> | null; v: Record<string, string> }>({ for: null, v: {} });
  const typedOr = (k: "unit" | "pack_qty" | "pack_cost", was: unknown) => (typed.for === editing && k in typed.v ? typed.v[k] : String(was ?? ""));
  const bottle = { unit: typedOr("unit", editing?.unit ?? "kg"), qty: typedOr("pack_qty", editing?.pack_qty), cost: typedOr("pack_cost", editing?.pack_cost) };
  const perMl = costPerUnit(bottle.cost, bottle.qty), peg = measureCost(bottle.cost, bottle.qty, 30);
  const [move, setMove] = useState<IngRow | null>(null);
  const [reason, setReason] = useState("adjustment");
  const [purchase, setPurchase] = useState(false);
  /* Smart Pantry (2026-12-27): the quick list, the sheets of the card on top, and one Undo for what was just saved */
  const [quick, setQuick] = useState(false); const [seed, setSeed] = useState(""); const [fix, setFix] = useState<Due | null>(null); const [sheet, setSheet] = useState<"order" | "check" | "notes" | null>(null);
  const [undo, setUndo] = useState<{ id: string | null; text: string } | null>(null); const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  /* Stock as cards or a grid (2026-10-23): until a default is set on this device, CSS shows the grid from md (every iPad)
     and the cards below it; the pin keeps the shown one as this device's default (df-view:pantry). A grid row opens the item. */
  const lay = useViewPref("pantry", ["cards", "table"] as const); const toast = useToast();
  const shownAs = lay.chosen ?? (lay.wide === null ? null : lay.wide ? "table" : "cards");
  const [detail, setDetail] = useState<IngRow | null>(null);
  const byId = useMemo(() => Object.fromEntries(ingredients.map((i) => [i.id, i])), [ingredients]);
  const low = ingredients.filter((i) => Number(i.current_stock) <= Number(i.reorder_level));
  const value = ingredients.reduce((t, i) => t + Number(i.current_stock) * Number(i.cost_per_unit), 0);
  const onOrder = orders.filter((o) => o.status === "draft" || o.status === "sent").length;
  const TABS: { key: Tab; label: string; badge?: number }[] = [
    { key: "stock", label: "Stock" }, { key: "purchases", label: "Purchases" }, { key: "orders", label: "Orders", badge: onOrder || undefined },
    { key: "suppliers", label: "Suppliers" }, { key: "wastage", label: "Wastage" }, { key: "ledger", label: "Ledger" },
  ];

  const [extras, again] = useExtras(rid, today?.hour ?? null, `${ledger[0]?.id ?? ""}${orders[0]?.id ?? ""}${onOrder}`);
  useEffect(() => { const t = window.setTimeout(() => { void loadAdd().catch(() => {}); void loadGoods().catch(() => {}); void loadDaily().catch(() => {}); }, 1800); return () => window.clearTimeout(t); }, []);
  /* Madz heard "rice 25 kg came" or "tomorrow's order": it opens the sheet, filled; saving stays a tap */
  useEffect(() => { const take = () => { const w = takePantry(); if (!w) return; setSeed(w.text ?? ""); setQuick(w.what === "add"); setPurchase(w.what === "came"); setSheet(w.what === "order" || w.what === "check" || w.what === "notes" ? w.what : null); if (w.what === "arrived") document.querySelector("[data-pantry-today]")?.scrollIntoView({ behavior: "smooth", block: "center" }); };
    take(); window.addEventListener(PANTRY_EVENT, take); return () => window.removeEventListener(PANTRY_EVENT, take); }, []);
  useEffect(() => { if (!undo) return; const t = window.setTimeout(() => setUndo(null), 15000); return () => window.clearTimeout(t); }, [undo]);
  /* saved with no line: the card stops asking at once; the server's own answer takes over after the next load */
  const [kept, setKept] = useState<string[]>([]);
  const saved = useCallback((r: { id?: string; text: string; queued?: boolean }) => { if (r.queued) toast("Kept on this device, sent when you are online"); else if (r.text) setUndo({ id: r.id ?? null, text: r.text }); }, [toast]);
  const takeBack = (id: string) => start(async () => { const r = await pantryUndo(id); if ("error" in r) toast(r.error!, "err"); else { toast("Undone"); again(); } setUndo(null); });
  const allCame = async (d: Due) => { setBusy(d.id); const id = crypto.randomUUID(); try { const r = await pantryReceiveAnywhere(id, d.id, null, d.supplier ?? `Order ${d.po_no}`); if ("error" in r) toast(r.error!, "err"); else { if ("queued" in r) setKept((k) => [...k, d.id]); saved({ id, text: `${d.supplier ?? "The order"}: all ${d.lines.length} in the pantry`, queued: "queued" in r }); } } finally { setBusy(null); } };
  /* Full / Half / Empty: a tap says how it stands; the number under it is only what that is of a full one */
  const isLevel = (i: IngRow) => i.track === "level";
  const wordOf = (i: IngRow) => { const r = Number(i.current_stock) / (Number(i.full_qty) || Number(i.reorder_level) * 4 || 1); return r >= 0.75 ? "Full" : r >= 0.25 ? "Half" : "Empty"; };
  const setLevel = (i: IngRow, part: number) => start(async () => { const r = await countAnywhere([{ ingredient_id: i.id, counted: Math.round((Number(i.full_qty) || Number(i.reorder_level) * 4 || 1) * part * 1000) / 1000 }]); if ("error" in r) toast(r.error!, "err"); else toast("queued" in r ? "Kept on this device" : `${i.name}: ${part === 1 ? "full" : part ? "half" : "empty"}`); });
  const undoable = new Map(extras.batches.filter((b) => b.purchase_id).map((b) => [b.purchase_id!, b.id]));

  /* finished (nothing left), running low (at or under its reorder level), enough — the three colours */
  const levelOf = (i: IngRow): Lvl => (isLevel(i) ? (wordOf(i) === "Empty" ? "out" : "ok") : Number(i.current_stock) <= 0 ? "out" : Number(i.current_stock) <= Number(i.reorder_level) ? "low" : "ok");
  const [only, setOnly] = useState<Lvl | null>(null); const [q, setQ] = useState("");
  const shownIngs = ingredients.filter((i) => (!only || levelOf(i) === only) && (!q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()) || (i.barcode ?? "").includes(q.trim())))
    .sort((a, b) => LVL[levelOf(a)].order - LVL[levelOf(b)].order || a.name.localeCompare(b.name));
  const n = (l: Lvl) => ingredients.filter((i) => levelOf(i) === l).length;
  /** the bar: the stock against three times its reorder level (full when no level is set and some is in) */
  const barOf = (i: IngRow, l: Lvl) => Math.max(l === "out" ? 3 : 6, Math.min(100, isLevel(i) ? (wordOf(i) === "Full" ? 100 : wordOf(i) === "Half" ? 50 : 3) : Number(i.reorder_level) > 0 ? (Number(i.current_stock) / (Number(i.reorder_level) * 3)) * 100 : Number(i.current_stock) > 0 ? 100 : 0));
  const unitOf = (i: IngRow) => (isLevel(i) ? "" : i.unit);
  const fmtStock = (i: IngRow) => { if (isLevel(i)) return wordOf(i); const v = Number(i.current_stock); return i.unit === "pcs" ? String(Math.round(v)) : Number.isInteger(v) ? String(v) : v.toFixed(v < 10 ? 2 : 1).replace(/0$/, ""); };

  return (
    <div className="space-y-5">
      <SvcHead icon="pantry" title="Pantry" sub="Buy red and orange"
        actions={<>
          <Link href="/inventory/leaks" className="svc-btn quiet sm"><Droplets size={17} aria-hidden /> Leak finder</Link>
          <button type="button" className="svc-btn go sm !px-5" onClick={() => setPurchase(true)} data-goods-arrived><Truck size={19} aria-hidden /><Say w="goods_arrived" /></button>
        </>} />
      <TodayCard was={cardH} today={today && kept.length ? { ...today, arriving: today.arriving.filter((d) => !kept.includes(d.id)), checked: today.checked || kept.includes("check") } : today} extras={extras} busy={busy} onAll={(d) => void allCame(d)} onFix={setFix} onOrder={() => setSheet("order")} onCheck={() => setSheet("check")} onNotes={() => setSheet("notes")} />
      {/* the six parts as one switch: a 3 × 2 grid of icon tiles on a phone, one row from sm — they were six pills
          in a row that ran off the screen (2026-10-21). + Ingredient belongs to Stock, so it shows there only. */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 rounded-2xl bg-[var(--color-fill)]" role="tablist" aria-label="Pantry" data-pantry-tabs>
        {TABS.map((t) => { const I = TAB_ICON[t.key]; const on = tab === t.key; return (
          <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => setTab(t.key)} data-pantry-tab={t.key}
            className={cn("relative min-w-0 !min-h-[3.5rem] sm:!min-h-11 rounded-xl px-1.5 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-[12.5px] sm:text-[13.5px] font-bold transition-colors",
              on ? "bg-[var(--color-bg-2)] text-[var(--color-label)] shadow-feather" : "text-[var(--color-label-2)] hover:bg-[var(--color-fill)]")}>
            <I size={17} className={cn("shrink-0", on && "text-[var(--color-tint)]")} aria-hidden /><span className="truncate max-w-full">{t.label}</span>
            {t.badge ? <span className="num absolute top-1 right-1.5 sm:static min-w-[1.25rem] h-5 px-1 rounded-full grid place-items-center text-[11px] bg-[color-mix(in_srgb,var(--color-orange)_20%,transparent)] text-[var(--color-orange)]">{t.badge}</span> : null}
          </button>); })}
      </div>
      {tab === "stock" && <div className="flex flex-wrap items-center justify-end gap-2">
        {ingredients.length > 0 && <ViewSwitch label="Show stock as" data="pantry" shown={shownAs} onPick={lay.pick} saved={lay.saved} onKeep={(v) => { lay.keep(v); toast(v === "table" ? "Table set as default" : "Cards set as default"); }}
          options={[{ v: "cards", label: "Cards", icon: LayoutGrid, word: "Cards" }, { v: "table", label: "Table", icon: Rows3, word: "Table" }]} />}
        <Button variant="outline" className="[@media(pointer:coarse)]:!min-h-11 max-sm:w-full" onClick={() => setEditing({ unit: "kg", reorder_level: 0, cost_per_unit: 0 })}><Plus size={16} /> Ingredient</Button>
        <Button className="[@media(pointer:coarse)]:!min-h-11 max-sm:w-full" onClick={() => { setSeed(""); setQuick(true); }} data-quick-open><ListPlus size={17} /> Add many</Button>
      </div>}

      {tab === "stock" && (ingredients.length === 0 ? (
        <Empty title="Pantry is empty" hint="Tap what you use, or paste your list" action={<Button onClick={() => { setSeed(""); setQuick(true); }} data-quick-empty><ListPlus size={17} /> Start the list</Button>} />
      ) : (<>
        {/* three big tiles: how many are finished, running low, enough — tap one to see only those */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3" data-levels>
          {(["out", "low", "ok"] as Lvl[]).map((l) => { const m = LVL[l]; return (
            <button key={l} type="button" onClick={() => setOnly((x) => (x === l ? null : l))} aria-pressed={only === l} className={cn("!min-h-[84px] sm:!min-h-[88px] rounded-[20px] px-3 sm:px-5 flex flex-col sm:flex-row items-start sm:items-center justify-center sm:justify-between gap-1 text-left transition", m.cls, only === l && "ring-2 ring-[var(--st)]")} style={{ background: "var(--st-2)" }} data-level={l}>
              <span className="flex items-center gap-2 text-[14px] sm:text-[16px] font-extrabold min-w-0" style={{ color: "var(--st-ink)" }}><m.Icon size={18} aria-hidden className="shrink-0 max-sm:hidden" /><Say w={m.w} start /></span>
              {/* 2026-10-20: each count shuffles when stock moves it from one level to another (Flap.tsx) */}
              <span className="leading-none" data-level-n={n(l)}><FlapShuffle value={n(l)} pad={0} size="xs" tile="clamp(34px, 8vw, 48px)" bare tone={l === "out" && n(l) > 0 ? "alert" : l === "low" && n(l) > 0 ? "warn" : l === "ok" ? "live" : undefined} say={`${n(l)}`} /></span>
            </button>); })}
        </div>
        {/* what has slipped to its reorder level is already on Tomorrow's buy list (0092); say so here,
            where the store keeper is looking, and offer the purchase order a press away */}
        {low.length > 0 && (() => {
          const listed = low.filter((i) => Number(i.reorder_level) > 0), unset = low.filter((i) => !(Number(i.reorder_level) > 0));
          return (
          <div className="rounded-2xl border border-[var(--color-orange)]/35 bg-[color-mix(in_srgb,var(--color-orange)_8%,var(--color-bg-2))] px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2" data-low-strip data-listed={listed.length} data-unset={unset.length}>
            <div className="flex-1 min-w-[12rem] text-[13px] text-[var(--color-label-2)]">
              {listed.length > 0 && <b className="text-[var(--color-label)]">{listed.length} on Tomorrow&apos;s buy list</b>}
              {unset.length > 0 && <>{listed.length > 0 ? " · " : ""}{unset.length} {unset.length === 1 ? "needs" : "need"} a reorder level</>}
            </div>
            <div className="flex gap-2 shrink-0">
              <Link href="/tomorrow" className="btn btn-gray !h-10 !px-3.5 !text-[13px]">Tomorrow&apos;s list</Link>
              <button type="button" onClick={() => setTab("orders")} className="btn btn-filled !h-10 !px-3.5 !text-[13px]" data-draft-po>Draft a purchase order</button>
            </div>
          </div>
        ); })()}
        <div className="relative" data-pantry-search><Search size={19} className="absolute left-4 top-1/2 -translate-y-1/2 text-steel pointer-events-none" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Item or barcode" aria-label="Find an item" className="!h-14 !rounded-[18px] !pl-12 !pr-14 !text-[16px]" />
          <Link href="/scan" aria-label="Scan a barcode" title="Scan a barcode" className="absolute right-2 top-1/2 -translate-y-1/2 h-10 w-10 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:right-1.5 rounded-xl grid place-items-center text-steel hover:text-[var(--color-label)] hover:bg-[var(--color-fill)]"><ScanBarcode size={19} /></Link>
        </div>
        <div className="text-[12.5px] text-steel -mt-2">Stock value <b className="num text-[var(--color-label)]">{formatINR(value)}</b> · {ingredients.length} items</div>
        <ViewSide of={lay} as="cards" data-pantry-cards>
        {/* A phone: a list, one row per item — its picture in its state's colour, the name, the amount big with
            how it stands, a thin bar against three times the reorder level, and two square buttons: + (Add
            stock) and the bin (Waste). A tap on the name opens the item. Low ones first. */}
        <div className="sm:hidden space-y-2" data-pantry-list>
          {shownIngs.map((i) => {
            const l = levelOf(i); const m = LVL[l]; const pct = barOf(i, l);
            return (
              <div key={i.id} className={cn("feather !rounded-[18px] p-3 flex items-center gap-3 min-w-0", m.cls, l !== "ok" && "!border-[color-mix(in_srgb,var(--st)_55%,transparent)]")} data-ing={i.id} data-level={l}>
                <IngIcon cat={i.category} level={l} />
                <button type="button" onClick={() => setEditing(i)} aria-label="Edit" title={`Edit ${i.name}`} className="flex-1 min-w-0 text-left !min-h-0">
                  <span className="block font-bold text-[15px] leading-tight truncate">{i.name}</span>
                  <span className="mt-1 flex items-baseline gap-1 min-w-0">
                    <span className="font-display num text-[22px] leading-none">{fmtStock(i)}</span><span className="text-[13px] font-bold text-steel">{unitOf(i)}</span>
                    <span className="ml-2 text-[12px] font-bold truncate" style={{ color: "var(--st-ink)" }}><Say w={m.w} start /></span>
                  </span>
                  <span className="mt-2 block h-1.5 rounded-full bg-[var(--color-fill-2)] overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: "var(--st)" }} /></span>
                </button>
                {isLevel(i) ? <LevelKeys name={i.name} now={wordOf(i)} onSet={(p) => setLevel(i, p)} disabled={pending} slim /> : <><button type="button" onClick={() => { setReason("adjustment"); setMove(i); }} aria-label={`Add stock — ${i.name}`} title="Add stock" data-add-stock
                  className="h-12 w-12 shrink-0 rounded-[14px] grid place-items-center bg-[var(--color-tint)] text-[var(--color-on-tint)] active:scale-95 transition-transform"><Plus size={22} /></button>
                <button type="button" onClick={() => { setReason("wastage"); setMove(i); }} aria-label={`Waste — ${i.name}`} title="Waste" data-waste
                  className="h-12 w-12 shrink-0 rounded-[14px] grid place-items-center bg-[var(--color-fill)] text-[var(--color-label-2)] hover:text-[var(--color-label)] active:scale-95 transition-transform"><Trash2 size={19} /></button></>}
              </div>
            );
          })}
          {shownIngs.length === 0 && <p className="text-[15px] text-steel py-6">{q ? `Nothing matches “${q}”.` : "Nothing in this group."}</p>}
        </div>

        {/* A tablet and up: one calm card per item — the picture in a tinted square, the name, how it stands as
            a pill, the amount big with its reorder level, a bar, then Add stock and Waste. Add stock is solid
            green only on an item that needs buying; on the rest it is a soft green, so a full shelf is not a
            wall of bright buttons. */}
        <div className="hidden sm:grid gap-4 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]" data-pantry-grid>
          {shownIngs.map((i) => {
            const l = levelOf(i); const m = LVL[l]; const pct = barOf(i, l);
            return (
              <div key={i.id} className={cn("feather !rounded-[22px] p-4 flex flex-col gap-3.5 min-w-0 transition-shadow hover:shadow-[var(--shadow-pop)]", m.cls, l !== "ok" && "!border-[color-mix(in_srgb,var(--st)_55%,transparent)]")} data-ing={i.id} data-level={l}>
                <div className="flex items-start gap-3 min-w-0">
                  <IngIcon cat={i.category} level={l} />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-[16px] leading-snug truncate" title={i.name}>{i.name}</div>
                    <span className="mt-1 inline-flex items-center gap-1 h-6 px-2 rounded-full text-[12px] font-bold" style={{ background: "var(--st-2)", color: "var(--st-ink)" }}><m.Icon size={12} aria-hidden /><Say w={m.w} start /></span>
                  </div>
                  <button type="button" onClick={() => setEditing(i)} aria-label="Edit" title={`Edit ${i.name}`} className="h-10 w-10 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 -mr-1.5 -mt-1 shrink-0 rounded-xl grid place-items-center text-steel hover:text-[var(--color-label)] hover:bg-[var(--color-fill)]"><Pencil size={16} /></button>
                </div>
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <span className="font-display num text-[34px] leading-none">{fmtStock(i)}</span><span className="text-[14px] font-bold text-steel">{unitOf(i)}</span>
                  {!isLevel(i) && <span className="ml-auto text-[12px] text-steel num truncate">reorder at {Number(i.reorder_level)} {i.unit}</span>}
                </div>
                <div className="h-2 rounded-full bg-[var(--color-fill-2)] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--st)" }} /></div>
                {isLevel(i) ? <div className="mt-auto"><LevelKeys name={i.name} now={wordOf(i)} onSet={(p) => setLevel(i, p)} disabled={pending} /></div> : <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 mt-auto">
                  <button type="button" className={cn("svc-btn sm !gap-1.5 !px-3", l === "ok" ? "st-ready" : "go")} style={l === "ok" ? { background: "var(--st-2)", color: "var(--st-ink)" } : undefined} onClick={() => { setReason("adjustment"); setMove(i); }} data-add-stock><Plus size={17} aria-hidden /><Say w="add_stock" /></button>
                  <button type="button" className="svc-btn quiet sm !px-3.5 !gap-1.5" onClick={() => { setReason("wastage"); setMove(i); }} aria-label={`Waste — ${i.name}`} data-waste><Trash2 size={16} aria-hidden /><Say w="waste" /></button>
                </div>}
              </div>
            );
          })}
          {shownIngs.length === 0 && <p className="col-span-full text-[15px] text-steel py-6">{q ? `Nothing matches “${q}”.` : "Nothing in this group."}</p>}
        </div>
        </ViewSide>
        <ViewSide of={lay} as="table">
          {shownIngs.length === 0 ? <p className="text-[15px] text-steel py-6">{q ? `Nothing matches “${q}”.` : "Nothing in this group."}</p>
            : <PantryGrid rows={shownIngs} levelOf={levelOf} fmtStock={fmtStock} barOf={barOf} onOpen={setDetail} onMove={(i, why) => { setReason(why); setMove(i); }} />}
        </ViewSide>
      </>))}

      {tab === "purchases" && (purchases.length === 0 ? <Empty title="No purchases recorded" hint="Bills add stock" /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {purchases.map((p) => (
            <Card key={p.id}><div className="flex justify-between"><div><div className="font-semibold">{p.supplier || "Supplier"}</div><div className="text-xs text-steel">{p.invoice_no ? `Inv ${p.invoice_no} · ` : ""}{fmtDate(p.purchased_at)}{p.po_id ? " · against an order" : ""}</div></div><div className="num font-semibold">{formatINR(Number(p.total))}</div></div>{undoable.has(p.id) && <button type="button" disabled={pending} onClick={() => takeBack(undoable.get(p.id)!)} className="mt-2 -mb-1 !min-h-11 inline-flex items-center gap-1.5 text-[13px] font-bold text-[var(--color-tint)]" data-undo-purchase><Undo2 size={15} aria-hidden /> Undo</button>}</Card>
          ))}
        </div>
      ))}

      {tab === "orders" && <PurchaseOrders orders={orders} suppliers={suppliers} ingredients={ingredients} restaurant={restaurant} />}
      {tab === "suppliers" && <Suppliers suppliers={suppliers} />}
      {tab === "wastage" && <WastageView w={wastage} />}

      {tab === "ledger" && (
        <div className="feather divide-y divide-line">
          {extras.batches.filter((b) => b.kind === "have").map((b) => <div key={b.id} className="flex items-center gap-3 px-4 py-2 text-sm"><span className="flex-1">A list was added at {fmtTime(b.created_at)}</span><button type="button" disabled={pending} onClick={() => takeBack(b.id)} className="!min-h-11 inline-flex items-center gap-1.5 text-[13px] font-bold text-[var(--color-tint)]" data-undo-list><Undo2 size={15} aria-hidden /> Undo</button></div>)}
          {ledger.length === 0 && <p className="p-6 text-sm text-steel">No stock changes yet</p>}
          {ledger.map((l) => (
            <div key={l.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className={cn("num font-semibold w-24 text-right", Number(l.qty) < 0 ? "text-chili" : "text-ink")}>{Number(l.qty) > 0 ? "+" : ""}{Number(l.qty).toFixed(3)} {byId[l.ingredient_id]?.unit}</span>
              <span className="font-medium flex-1 truncate">{byId[l.ingredient_id]?.name ?? "—"}{l.note && <span className="text-steel font-normal"> · {l.note}</span>}</span>
              <Pill tone={l.reason === "wastage" ? "alert" : l.reason === "sale" ? "served" : "ready"}>{l.reason}{l.reason === "wastage" && l.sub_reason ? ` · ${l.sub_reason}` : ""}</Pill>
              <span className="text-xs text-steel num hidden sm:block">{fmtDate(l.created_at)} {fmtTime(l.created_at)}</span>
            </div>
          ))}
        </div>
      )}

      <Sheet open={!!detail} onClose={() => setDetail(null)} title={detail?.name ?? ""}>
        {detail && (() => { const i = ingredients.find((x) => x.id === detail.id) ?? detail; const l = levelOf(i); return (
          <ItemDetail i={i} l={l} stock={fmtStock(i)} pct={barOf(i, l)} onLevel={(p) => setLevel(i, p)} moves={ledger.filter((v) => v.ingredient_id === i.id)}
            onMove={(why) => { setDetail(null); setReason(why); setMove(i); }} onEdit={() => { setDetail(null); setEditing(i); }} />); })()}
      </Sheet>
      <Sheet open={!!editing} onClose={() => { setEditing(null); setTyped({ for: null, v: {} }); }} title={editing?.id ? "Edit ingredient" : "New ingredient"}>
        <form className="space-y-4" action={(fd) => start(async () => { setErr(null); const r = await saveIngredient(fd); if (r && "error" in r) setErr(r.error!); else { setEditing(null); setTyped({ for: null, v: {} }); } })}
          onChange={(e) => { const t = e.target as unknown as HTMLInputElement; if (t.name === "unit" || t.name === "pack_qty" || t.name === "pack_cost") setTyped((p) => ({ for: editing, v: { ...(p.for === editing ? p.v : {}), [t.name]: t.value } })); }}>
          {editing?.id && <input type="hidden" name="id" value={editing.id} />}
          {(editing?.liquor_kind || editing?.pack_cost != null) && <input type="hidden" name="had_bottle" value="1" />}
          <Field label="Name"><input name="name" defaultValue={editing?.name} required autoFocus placeholder="Basmati rice" /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Unit"><select name="unit" defaultValue={editing?.unit ?? "kg"}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></Field>
            <Field label="Reorder at"><input name="reorder_level" type="number" step="0.001" min="0" defaultValue={editing?.reorder_level ?? 0} /></Field>
            <Field label="Cost / unit"><input name="cost_per_unit" type="number" step="0.01" min="0" defaultValue={editing?.cost_per_unit ?? 0} /></Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Category"><select name="category" defaultValue={editing?.category ?? "grocery"}>{INGREDIENT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Brand"><input name="brand" defaultValue={editing?.brand ?? ""} /></Field>
            <Field label="Pack qty" hint="Per pack or scan"><input name="pack_qty" type="number" step="0.001" className="num" defaultValue={editing?.pack_qty ?? ""} /></Field>
          </div>
          {/* 0220: a bottle — liquor is kept in ml; its kind, and the price of one full pack (Pack qty ml) */}
          {bottle.unit === "ml" && (
            <div className="space-y-1.5" data-bottle>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Liquor type"><select name="liquor_kind" defaultValue={editing?.liquor_kind ?? ""}><option value="">Not liquor</option>{LIQUOR_KINDS.map((k) => <option key={k} value={k}>{LIQUOR_LABEL[k]}</option>)}</select></Field>
                <Field label="Bottle price"><input name="pack_cost" type="number" step="0.01" min="0" inputMode="decimal" className="num" placeholder="₹" defaultValue={editing?.pack_cost ?? ""} /></Field>
              </div>
              <p className="footnote" data-bottle-cost>{perMl !== null && peg !== null ? `${formatINR(perMl)} a ml · ${formatINR(peg, { whole: true })} a 30 ml peg` : "Bottle price is for one full pack of Pack qty ml"}</p>
            </div>
          )}
          {/* 2026-12-27: small things are looked at, not weighed; and how long a thing keeps, for "use first" */}
          {bottle.unit !== "ml" || !editing?.liquor_kind ? <div className="grid grid-cols-3 gap-3" data-track>
            <Field label="Counted as"><select name="track" defaultValue={editing?.track ?? "exact"}><option value="exact">Exact</option><option value="level">Full / Half / Empty</option></select></Field>
            <Field label="Full is" hint="For Full / Half"><input name="full_qty" type="number" step="0.001" min="0" className="num" defaultValue={editing?.full_qty ?? ""} /></Field>
            <Field label="Keeps (days)"><input name="shelf_days" type="number" step="1" min="0" className="num" defaultValue={editing?.shelf_days ?? ""} /></Field>
          </div> : null}
          <input type="hidden" name="was_reorder" value={editing?.reorder_level ?? 0} />
          <Field label="Barcode" hint="From Scan page"><input name="barcode" className="num" defaultValue={editing?.barcode ?? ""} /></Field>
          {editing?.id && <PriceHistoryPanel id={editing.id} unit={editing.unit ?? ""} />}
          {err && <p className="text-sm text-chili">{err}</p>}
          <div className="flex gap-2"><Button className="flex-1" disabled={pending}>Save</Button>
            {editing?.id && <Button type="button" variant="danger" onClick={() => start(async () => { const r = await archiveIngredient(editing.id!); if ("error" in r) return void setErr(r.error!); setEditing(null); })}><Trash2 size={16} /></Button>}</div>
        </form>
      </Sheet>

      <Sheet open={!!move} onClose={() => setMove(null)} title={`${reason === "wastage" ? "Waste" : "Add or correct stock"} · ${move?.name ?? ""}`}>
        <form className="space-y-4" action={(fd) => start(async () => { setErr(null); const r = await moveStock(fd); if (r && "error" in r) setErr(r.error!); else setMove(null); })}>
          <input type="hidden" name="ingredient_id" value={move?.id} />
          <p className="text-sm text-steel">Currently <b className="num">{Number(move?.current_stock).toFixed(2)} {move?.unit}</b></p>
          <Field label="Reason"><select name="reason" value={reason} onChange={(e) => setReason(e.target.value)}><option value="opening">Opening balance</option><option value="adjustment">Adjustment (count correction)</option><option value="wastage">Wastage / spoilage</option></select></Field>
          {reason === "wastage"
            ? <Field label="Why was it wasted"><select name="sub_reason" defaultValue="spoilage">{WASTE_REASONS.map((w) => <option key={w} value={w}>{w}</option>)}</select></Field>
            : <Field label="Direction (for adjustment)"><select name="direction" defaultValue="in"><option value="in">Add to stock</option><option value="out">Remove from stock</option></select></Field>}
          <Field label={`Quantity (${move?.unit})`}><input name="qty" type="number" step="0.001" min="0" required className="num" /></Field>
          <Field label="Note"><input name="note" placeholder={reason === "wastage" ? "Fridge off overnight" : "Recounted after delivery"} /></Field>
          {err && <p className="text-sm text-chili">{err}</p>}
          <Button className="w-full" disabled={pending}>Apply</Button>
        </form>
      </Sheet>

      <Sheet open={purchase} onClose={() => { setPurchase(false); setSeed(""); }} title="Goods arrived" wide>
        {purchase && <GoodsArrived key={seed} ingredients={ingredients} suppliers={suppliers} again={extras.again} usual={extras.usual} seed={seed} onDone={(r) => { setPurchase(false); setSeed(""); saved({ id: r.id, text: `${r.n} item${r.n === 1 ? "" : "s"} came in`, queued: r.queued }); }} />}
      </Sheet>
      <Sheet open={quick} onClose={() => { setQuick(false); setSeed(""); }} title="Add items" wide>
        {quick && <QuickAdd key={seed} ingredients={ingredients} usual={extras.usual} seed={seed} onDone={(r) => { setQuick(false); setSeed(""); if (r) saved({ id: r.id, text: `${r.n} item${r.n === 1 ? "" : "s"} saved`, queued: r.queued }); }} />}
      </Sheet>
      <Sheet open={!!fix} onClose={() => setFix(null)} title={fix ? `What came from ${fix.supplier ?? `order ${fix.po_no}`}` : ""} wide>{fix && <CameSheet key={fix.id} due={fix} onDone={(r) => { if (r.queued) setKept((k) => [...k, fix.id]); setFix(null); saved(r); }} />}</Sheet>
      <Sheet open={sheet === "order"} onClose={() => { setSheet(null); again(); }} title="Tomorrow's order" wide>{sheet === "order" && <OrderNow first={extras.plan} suppliers={suppliers} restaurant={restaurant} />}</Sheet>
      <Sheet open={sheet === "check"} onClose={() => setSheet(null)} title="Tonight's stock check">{sheet === "check" && (extras.questions.length ? <CheckSheet questions={extras.questions} onDone={(r) => { if (r.queued) setKept((k) => [...k, "check"]); setSheet(null); saved(r); }} /> : extras === NONE ? wait() : <p className="py-6 text-center text-[15px] text-steel">Nothing to check now.</p>)}</Sheet>
      <Sheet open={sheet === "notes"} onClose={() => setSheet(null)} title="What the pantry noticed">{sheet === "notes" && (extras.smart ? <NotesSheet smart={extras.smart} boss={boss} onChanged={again} /> : wait())}</Sheet>
      {undo && <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-[55] flex justify-center px-4 pointer-events-none" role="status" data-undo-bar>
        <div className="material-thick pointer-events-auto rounded-full pl-5 pr-1.5 py-1.5 flex items-center gap-3 shadow-[var(--shadow-pop)] max-w-full"><span className="text-[14px] font-semibold truncate">{undo.text}</span>
          {undo.id && <button type="button" disabled={pending} onClick={() => takeBack(undo.id!)} className="svc-btn go sm shrink-0" data-undo><Undo2 size={16} aria-hidden /><span>Undo</span></button>}
          <button type="button" onClick={() => setUndo(null)} aria-label="Close" className="h-11 w-9 grid place-items-center text-steel shrink-0"><X size={16} aria-hidden /></button></div></div>}
    </div>
  );
}

/** Full / Half / Empty: three keys, the one that stands is lit */
function LevelKeys({ name, now, onSet, disabled, slim }: { name: string; now: string; onSet: (part: number) => void; disabled?: boolean; slim?: boolean }) {
  return (
    <div className={cn("grid grid-cols-3 gap-1 p-1 rounded-[14px] bg-[var(--color-fill)]", slim && "w-[9.75rem] shrink-0")} role="group" aria-label={`${name}: how much is left`} data-level-keys={now}>
      {([["Full", 1], ["Half", 0.5], ["Empty", 0]] as const).map(([w, p]) => <button key={w} type="button" disabled={disabled} aria-pressed={now === w} onClick={(e) => { e.stopPropagation(); onSet(p); }}
        className={cn("!min-h-11 rounded-[11px] text-[13px] font-bold", now === w ? "bg-[var(--st)] text-[var(--st-on)]" : "text-[var(--color-label-2)]")}>{w}</button>)}
    </div>);
}

/** What this ingredient has cost lately, and from whom — loaded when the sheet opens. */
function PriceHistoryPanel({ id, unit }: { id: string; unit: string }) {
  const [p, setP] = useState<PriceHistory | null | undefined>(undefined);
  useEffect(() => { let on = true; ingredientPrices(id).then((r) => { if (on) setP("error" in r ? null : r.prices); }); return () => { on = false; }; }, [id]);
  if (p === undefined) return <div className="shimmer h-10" />;
  if (!p || p.history.length === 0) return null;
  return (
    <div className="rounded-xl bg-[var(--color-fill)] p-3 text-xs">
      <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wide text-steel mb-1.5"><History size={12} /> Recent prices <span className="ml-auto normal-case tracking-normal font-normal num">low {formatINR(Number(p.low))} · high {formatINR(Number(p.high))} / {unit}</span></div>
      {p.by_supplier.length > 1 && <div className="mb-1.5 flex flex-wrap gap-1.5">{p.by_supplier.map((s, i) => <span key={i} className="rounded-full bg-card border border-line px-2 py-0.5">{s.supplier ?? "—"}: <b className="num">{formatINR(Number(s.unit_cost))}</b></span>)}</div>}
      <div className="space-y-0.5">{p.history.slice(0, 5).map((h, i) => <div key={i} className="flex justify-between gap-2"><span className="truncate text-steel">{fmtDate(h.on)} · {h.supplier ?? "—"}{h.invoice ? ` · ${h.invoice}` : ""}</span><span className="num shrink-0">{Number(h.qty)} {unit} @ {formatINR(Number(h.unit_cost))}</span></div>)}</div>
    </div>
  );
}

type GridKey = "name" | "state" | "stock" | "reorder" | "cost" | "value" | "category" | "barcode";
/**
 * Pantry as a data grid (2026-10-23, the owner: "a grid, a row opens the product in a dialog, the cards untouched; the grid
 * from an iPad up, cards on a phone, and a default I can set"). Every column but the last sorts; the low ones come first
 * until a column is chosen. Add stock (+) and Waste (bin) are round keys at the row's end that do not open it. Columns come
 * with the grid's own room (container queries): Item, In stock and the keys always; State from 36rem; Reorder at from 44;
 * Cost and Value from 54; Category and Barcode from 70.
 */
function PantryGrid({ rows, levelOf, fmtStock, barOf, onOpen, onMove }: {
  rows: IngRow[]; levelOf: (i: IngRow) => Lvl; fmtStock: (i: IngRow) => string; barOf: (i: IngRow, l: Lvl) => number;
  onOpen: (i: IngRow) => void; onMove: (i: IngRow, why: "adjustment" | "wastage") => void;
}) {
  const [sort, setSort] = useState<{ key: GridKey; dir: 1 | -1 } | null>(null);
  const AT: Partial<Record<GridKey, string>> = { state: "hidden @[36rem]:table-cell", reorder: "hidden @[44rem]:table-cell", cost: "hidden @[54rem]:table-cell", value: "hidden @[54rem]:table-cell", category: "hidden @[70rem]:table-cell", barcode: "hidden @[70rem]:table-cell" };
  const COLS: { key: GridKey; label: string }[] = [{ key: "name", label: "Item" }, { key: "state", label: "State" }, { key: "stock", label: "In stock" }, { key: "reorder", label: "Reorder at" }, { key: "cost", label: "Cost / unit" }, { key: "value", label: "Value" }, { key: "category", label: "Category" }, { key: "barcode", label: "Barcode" }];
  const num = (x: unknown) => Number(x ?? 0);
  const by: Record<GridKey, (a: IngRow, b: IngRow) => number> = {
    name: (a, b) => a.name.localeCompare(b.name), state: (a, b) => LVL[levelOf(a)].order - LVL[levelOf(b)].order,
    stock: (a, b) => num(a.current_stock) - num(b.current_stock), reorder: (a, b) => num(a.reorder_level) - num(b.reorder_level),
    cost: (a, b) => num(a.cost_per_unit) - num(b.cost_per_unit), value: (a, b) => num(a.current_stock) * num(a.cost_per_unit) - num(b.current_stock) * num(b.cost_per_unit),
    category: (a, b) => (a.category ?? "~").localeCompare(b.category ?? "~"), barcode: (a, b) => (a.barcode ?? "~").localeCompare(b.barcode ?? "~"),
  };
  const list = sort ? [...rows].sort((a, b) => by[sort.key](a, b) * sort.dir || a.name.localeCompare(b.name)) : rows;
  const flip = (k: GridKey) => setSort((s) => (!s || s.key !== k ? { key: k, dir: 1 } : s.dir === 1 ? { key: k, dir: -1 } : null));
  const cell = (k: GridKey | "keys", extra?: string) => cn("px-3.5 py-2.5 align-middle border-b border-[var(--color-separator)]", k !== "keys" && AT[k], extra);
  const key = "h-9 w-9 !min-h-9 pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:!min-h-11 rounded-full grid place-items-center transition-colors";
  return (
    <div className="rounded-[24px] border border-[var(--color-separator)] bg-[var(--color-bg-2)] overflow-hidden" data-pantry-table>
      <div className="@container overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-left" aria-label="Pantry">
          <thead><tr>
            {COLS.map((c) => (
              <th key={c.key} scope="col" className={cn("px-3.5 h-11 bg-[color-mix(in_srgb,var(--color-bg-2)_92%,var(--color-bg-3))] border-b border-[var(--color-separator)] whitespace-nowrap", AT[c.key])} aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                <button type="button" onClick={() => flip(c.key)} className="!min-h-0 h-11 inline-flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-[.08em] text-[var(--color-label-2)] hover:text-[var(--color-label)]" data-sort={c.key}>
                  {c.label}{sort?.key === c.key ? (sort.dir === 1 ? <ArrowUp size={13} aria-hidden /> : <ArrowDown size={13} aria-hidden />) : <ArrowUpDown size={13} className="opacity-40" aria-hidden />}</button>
              </th>))}
            <th className="w-[1%] bg-[color-mix(in_srgb,var(--color-bg-2)_92%,var(--color-bg-3))] border-b border-[var(--color-separator)]" aria-hidden />
          </tr></thead>
          <tbody>
            {list.map((i) => { const l = levelOf(i); const m = LVL[l]; const pct = barOf(i, l); return (
              <tr key={i.id} tabIndex={0} data-pantry-row={i.id} data-level={l} aria-label={`${i.name} — open`} className={cn("cursor-pointer transition-colors hover:bg-[var(--color-fill)] focus-visible:outline-2 focus-visible:outline-[var(--color-tint)] focus-visible:-outline-offset-2", m.cls)}
                onClick={() => onOpen(i)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onOpen(i); } }}>
                <td className={cell("name", "min-w-[13rem] max-w-[20rem]")}>
                  <div className="flex items-center gap-3 min-w-0"><span className="scale-[.8] -m-1.5 shrink-0"><IngIcon cat={i.category} level={l} /></span>
                    <div className="min-w-0"><div className="text-[14.5px] font-extrabold truncate">{i.name}</div>{i.brand && <div className="text-[11.5px] text-[var(--color-label-2)] truncate mt-0.5">{i.brand}</div>}</div></div></td>
                <td className={cell("state")}><span className="inline-flex items-center gap-1 h-6 px-2 rounded-full text-[12px] font-bold whitespace-nowrap" style={{ background: "var(--st-2)", color: "var(--st-ink)" }}><m.Icon size={12} aria-hidden /><Say w={m.w} start /></span></td>
                <td className={cell("stock", "min-w-[8rem]")}>
                  <div className="flex items-baseline gap-1"><span className="font-display num text-[19px] leading-none">{fmtStock(i)}</span><span className="text-[12px] font-bold text-steel">{i.track === "level" ? "" : i.unit}</span></div>
                  <div className="mt-1.5 h-1.5 w-24 rounded-full bg-[var(--color-fill-2)] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--st)" }} /></div></td>
                <td className={cell("reorder")}><span className="num text-[13px] whitespace-nowrap">{num(i.reorder_level)} {i.unit}</span></td>
                <td className={cell("cost")}><span className="num text-[13px] whitespace-nowrap">{formatINR(num(i.cost_per_unit))}</span></td>
                <td className={cell("value")}><span className="num text-[13px] font-semibold whitespace-nowrap">{formatINR(num(i.current_stock) * num(i.cost_per_unit), { whole: true })}</span></td>
                <td className={cell("category")}><span className="text-[13px] capitalize">{i.category ?? "—"}</span></td>
                <td className={cell("barcode")}><span className="num text-[12.5px] text-[var(--color-label-2)]">{i.barcode || "—"}</span></td>
                <td className={cell("keys", "pr-3")}>
                  <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button type="button" onClick={() => onMove(i, "adjustment")} className={cn(key, l === "ok" ? "bg-[var(--st-2)] text-[var(--st-ink)]" : "bg-[var(--color-tint)] text-[var(--color-on-tint)]")} aria-label={`Add stock — ${i.name}`} title="Add stock" data-add-stock><Plus size={16} aria-hidden /></button>
                    <button type="button" onClick={() => onMove(i, "wastage")} className={cn(key, "bg-[var(--color-fill)] text-[var(--color-label-2)] hover:text-[var(--color-label)]")} aria-label={`Waste — ${i.name}`} title="Waste" data-waste><Trash2 size={15} aria-hidden /></button>
                    <ChevronRight size={16} className="text-[var(--color-label-3)] ml-0.5" aria-hidden />
                  </div></td>
              </tr>); })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** One product, opened from a grid row (2026-10-23): how it stands, the numbers that matter, its last stock moves and prices,
 *  and the three moves — Add stock, Waste, Edit — each closing this first and opening its own sheet. */
function ItemDetail({ i, l, stock, pct, moves, onMove, onEdit, onLevel }: { i: IngRow; l: Lvl; stock: string; pct: number; onLevel: (part: number) => void; moves: Led[]; onMove: (why: "adjustment" | "wastage") => void; onEdit: () => void }) {
  const m = LVL[l]; const num = (x: unknown) => Number(x ?? 0);
  const fact = (label: string, value: string, data?: string) => (
    <div className="rounded-2xl bg-[var(--color-fill)] px-3.5 py-3 min-w-0" data-fact={data}><div className="text-[11px] font-bold uppercase tracking-[.06em] text-[var(--color-label-2)]">{label}</div><div className="mt-1 font-display num text-[20px] leading-tight truncate">{value}</div></div>);
  return (
    <div className={cn("space-y-4", m.cls)} data-item-detail={i.id}>
      <div className="flex items-center gap-3 min-w-0">
        <IngIcon cat={i.category} level={l} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] text-[var(--color-label-2)] truncate capitalize">{[i.category, i.brand].filter(Boolean).join(" · ") || "Ingredient"}</div>
          <span className="mt-1 inline-flex items-center gap-1 h-6 px-2 rounded-full text-[12px] font-bold" style={{ background: "var(--st-2)", color: "var(--st-ink)" }}><m.Icon size={12} aria-hidden /><Say w={m.w} start /></span>
        </div>
      </div>
      <div className="rounded-[20px] border border-[color-mix(in_srgb,var(--st)_40%,transparent)] p-4" style={{ background: "color-mix(in srgb, var(--st) 7%, var(--color-bg-2))" }}>
        <div className="flex items-baseline gap-1.5"><span className="font-display num text-[40px] leading-none">{stock}</span>{i.track !== "level" && <><span className="text-[15px] font-bold text-steel">{i.unit}</span><span className="ml-auto text-[12.5px] text-steel num">reorder at {num(i.reorder_level)} {i.unit}</span></>}</div>
        <div className="mt-3 h-2 rounded-full bg-[var(--color-fill-2)] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--st)" }} /></div>
      </div>
      {i.track === "level" && <LevelKeys name={i.name} now={stock} onSet={onLevel} />}
      <div className="grid grid-cols-2 gap-2.5">
        {fact("Cost / unit", formatINR(num(i.cost_per_unit)), "cost")}{fact("Stock value", formatINR(num(i.current_stock) * num(i.cost_per_unit), { whole: true }), "value")}
        {fact("Pack", i.pack_qty ? `${num(i.pack_qty)} ${i.unit}` : "—", "pack")}{fact("Barcode", i.barcode || "—", "barcode")}
      </div>
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[.06em] text-[var(--color-label-2)] mb-1.5">Last moves</div>
        {moves.length === 0 ? <p className="text-[13px] text-steel">No stock moves yet.</p> : (
          <div className="rounded-2xl border border-[var(--color-separator)] divide-y divide-[var(--color-separator)]">
            {moves.slice(0, 6).map((v) => <div key={v.id} className="flex items-center gap-3 px-3.5 py-2.5 text-[13px]">
              <span className={cn("num font-bold w-20 shrink-0", num(v.qty) < 0 ? "text-[var(--color-red)]" : "text-[var(--color-green)]")}>{num(v.qty) > 0 ? "+" : ""}{num(v.qty).toFixed(num(v.qty) % 1 ? 2 : 0)}</span>
              <span className="flex-1 min-w-0 truncate capitalize">{v.reason}{v.sub_reason ? ` · ${v.sub_reason}` : ""}{v.note ? <span className="text-steel normal-case"> · {v.note}</span> : null}</span>
              <span className="text-[12px] text-steel num shrink-0">{fmtDate(v.created_at)}</span></div>)}
          </div>)}
      </div>
      <PriceHistoryPanel id={i.id} unit={i.unit} />
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
        <button type="button" className={cn("svc-btn sm !gap-1.5", l === "ok" ? "st-ready" : "go")} style={l === "ok" ? { background: "var(--st-2)", color: "var(--st-ink)" } : undefined} onClick={() => onMove("adjustment")} data-detail-add><Plus size={17} aria-hidden /><Say w="add_stock" /></button>
        <button type="button" className="svc-btn quiet sm !px-3.5 !gap-1.5" onClick={() => onMove("wastage")} data-detail-waste><Trash2 size={16} aria-hidden /><Say w="waste" /></button>
        <button type="button" className="svc-btn quiet sm !px-3.5 !gap-1.5" onClick={onEdit} data-detail-edit><Pencil size={15} aria-hidden />Edit</button>
      </div>
    </div>
  );
}
