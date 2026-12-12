"use client";
import { useMemo, useState } from "react";
import { Wine, Settings2, Plus, ClipboardCheck, BookOpen, Beer } from "lucide-react";
import { Button, Card, Empty, cn } from "@/components/ui";
import { formatINR, LIQUOR_LABEL, bottlesLabel, isLiquorKind, measureCost } from "@dineflow/shared";
import { BarSetup, type SetupProps } from "./BarSetup";
import { BarCount } from "./BarCount";
import { BarRegister } from "./BarRegister";
import { BarTabs, type TabRow } from "./BarTabs";

/** One liquor bottle of the property: a pantry line in ml with a kind (0220). `current_stock` is ml, kept by the stock ledger. */
export type Bottle = { id: string; name: string; brand: string | null; unit: string; pack_qty: number | string | null; pack_cost: number | string | null; cost_per_unit: number | string | null; current_stock: number | string; liquor_kind: string };
type Tab = "stock" | "tabs" | "count" | "register" | "setup";

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const kindWord = (k: string) => (isLiquorKind(k) ? LIQUOR_LABEL[k] : k);
/** What the shelf's stock is worth at cost: the bottle's price over its ml, else the pantry's own cost per unit. Null when the bar has no cost for it. */
const valueOf = (b: Bottle): number | null => {
  const stock = Math.max(0, num(b.current_stock));
  const a = measureCost(b.pack_cost, b.pack_qty, stock);
  if (a !== null) return a;
  const c = num(b.cost_per_unit);
  return c > 0 ? Math.round(stock * c * 100) / 100 : null;
};
const bottleSize = (b: Bottle) => (num(b.pack_qty) > 0 ? `${num(b.pack_qty)} ml` : "—");
const litres = (ml: number) => `${(Math.round(ml) / 1000).toLocaleString("en-IN", { maximumFractionDigits: 2 })} L`;

export function BarClient({ bottles, needsDb, canSetup, owner, showCost, seesGap, initialTab, setup, tabs: openTabs, canBill, tabsFailed }: {
  bottles: Bottle[]; needsDb: boolean; canSetup: boolean; owner: boolean; showCost: boolean; seesGap: boolean; initialTab: Tab; setup: SetupProps | null;
  tabs: TabRow[]; canBill: boolean; tabsFailed: boolean;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const tabs: { key: Tab; label: string; Icon: typeof Wine }[] = [
    { key: "stock", label: "Stock", Icon: Wine }, { key: "tabs", label: "Tabs", Icon: Beer }, { key: "count", label: "Count", Icon: ClipboardCheck },
    ...(seesGap ? [{ key: "register" as const, label: "Register", Icon: BookOpen }] : []),
    ...(canSetup ? [{ key: "setup" as const, label: "Setup", Icon: Settings2 }] : []),
  ];
  return (
    <div className="space-y-6" data-bar>
      {/* a single tab is no choice: the bar's other people see the stock only */}
      {tabs.length > 1 && (
        <div role="tablist" aria-label="Bar" className="flex gap-1 p-1 bg-[var(--color-fill)] rounded-2xl w-fit max-w-full overflow-x-auto">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} data-tab={t.key} onClick={() => setTab(t.key)}
              className={cn("shrink-0 h-11 px-5 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors",
                tab === t.key ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "text-[var(--color-label-2)] hover:text-[var(--color-label)]")}>
              <t.Icon size={15} /> {t.label}
            </button>
          ))}
        </div>
      )}
      {tab === "stock" && <Stock bottles={bottles} needsDb={needsDb} canSetup={canSetup} showCost={showCost} seesGap={seesGap} toSetup={() => setTab("setup")} />}
      {tab === "tabs" && <BarTabs tabs={openTabs} canBill={canBill} failed={tabsFailed} />}
      {tab === "count" && <BarCount bottles={bottles} needsDb={needsDb} seesGap={seesGap} />}
      {tab === "register" && seesGap && <BarRegister />}
      {tab === "setup" && canSetup && setup && <BarSetup {...setup} owner={owner} />}
    </div>
  );
}

function Stock({ bottles, needsDb, canSetup, showCost, seesGap, toSetup }: { bottles: Bottle[]; needsDb: boolean; canSetup: boolean; showCost: boolean; seesGap: boolean; toSetup: () => void }) {
  const [kind, setKind] = useState<string | null>(null);
  const kinds = useMemo(() => [...new Set(bottles.map((b) => b.liquor_kind))].sort((a, b) => kindWord(a).localeCompare(kindWord(b))), [bottles]);
  const shown = useMemo(() => bottles.filter((b) => !kind || b.liquor_kind === kind)
    .sort((a, b) => kindWord(a.liquor_kind).localeCompare(kindWord(b.liquor_kind)) || a.name.localeCompare(b.name)), [bottles, kind]);

  if (needsDb) return <Empty icon="pantry" title="The Bar needs a database update" hint="The Bar needs a database update that has not been applied yet. The stock appears here once it is." />;
  if (!bottles.length) return (
    <Empty icon="pantry" title="No bottles yet"
      hint={canSetup ? "Add a brand in Setup: its bottle, its sizes and its prices, and the opening stock." : "The owner or a manager adds the bar's brands in Setup."}
      action={canSetup ? <Button type="button" onClick={toSetup} data-bar-to-setup><Plus size={16} /> Add a brand</Button> : undefined} />
  );

  const totalMl = shown.reduce((a, b) => a + Math.max(0, num(b.current_stock)), 0);
  const values = shown.map(valueOf);
  const totalValue = values.reduce<number>((a, v) => a + (v ?? 0), 0);
  const unpriced = values.filter((v) => v === null).length;
  // blind: without the right to see the gap there is no quantity column (and the page never sent the quantities)
  const cols = !seesGap
    ? "md:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1fr)]"
    : showCost
      ? "md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)]"
      : "md:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)]";

  return (
    <div className="space-y-5">
      <div className={cn("grid gap-3 grid-cols-2", showCost ? "md:grid-cols-3" : seesGap ? "md:grid-cols-2" : "md:grid-cols-1")}>
        <Fact label="Brands on the shelf" value={String(shown.length)} />
        {seesGap && <Fact label="In stock" value={litres(totalMl)} />}
        {showCost && <Fact label="Value at cost" value={unpriced === shown.length ? "—" : formatINR(totalValue, { whole: true })} note={unpriced && unpriced < shown.length ? `${unpriced} without a bottle cost` : undefined} wide />}
      </div>

      {kinds.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Kind">
          <button type="button" aria-pressed={!kind} onClick={() => setKind(null)} className={cn("chip !min-h-[44px]", !kind && "on")}>All</button>
          {kinds.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("chip !min-h-[44px]", kind === k && "on")} data-kind={k}>{kindWord(k)}</button>)}
        </div>
      )}

      <Card className="!p-0 overflow-hidden" data-bar-stock>
        {/* wide: a table's columns */}
        <div className={cn("hidden md:grid gap-x-4 px-5 py-3 text-[12.5px] font-semibold text-[var(--color-label-2)] border-b border-[var(--color-separator)]", cols)} role="row">
          <div>Brand</div><div>Kind</div><div>Bottle</div>{seesGap && <div>In stock</div>}{showCost && <div className="text-right">Value at cost</div>}
        </div>
        <ul className="divide-y divide-[var(--color-separator)]">
          {shown.map((b, i) => {
            const stock = num(b.current_stock); const v = values[i]; const empty = stock <= 0;
            return (
              <li key={b.id} data-bottle={b.id}>
                {/* wide */}
                <div className={cn("hidden md:grid items-center gap-x-4 px-5 min-h-[56px] py-2", cols)}>
                  <div className="min-w-0 font-semibold truncate" title={b.name}>{b.name}</div>
                  <div className="text-[14px] text-[var(--color-label-2)] truncate">{kindWord(b.liquor_kind)}</div>
                  <div className="num text-[14px] text-[var(--color-label-2)]">{bottleSize(b)}</div>
                  {seesGap && <div className={cn("num font-semibold min-w-0", empty && "text-[var(--color-red)]")} data-stock>{bottlesLabel(stock, b.pack_qty)}</div>}
                  {showCost && <div className="num text-right font-semibold">{v === null ? "—" : formatINR(v, { whole: true })}</div>}
                </div>
                {/* a phone: the name and the stock on one line, the rest under it */}
                <div className="md:hidden grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-4 py-3">
                  <div className="min-w-0 font-semibold truncate" title={b.name}>{b.name}</div>
                  {seesGap ? <div className={cn("num font-semibold text-right", empty && "text-[var(--color-red)]")} data-stock>{bottlesLabel(stock, b.pack_qty)}</div> : <div />}
                  <div className="min-w-0 text-[13px] text-[var(--color-label-2)] truncate">{kindWord(b.liquor_kind)} · {bottleSize(b)}</div>
                  {showCost && <div className="num text-[13px] text-[var(--color-label-2)] text-right">{v === null ? "no bottle cost" : formatINR(v, { whole: true })}</div>}
                </div>
              </li>
            );
          })}
        </ul>
        {/* the total */}
        <div className={cn("hidden md:grid items-center gap-x-4 px-5 min-h-[56px] py-2 border-t border-[var(--color-separator)] bg-[var(--color-fill)] font-semibold", cols)} data-bar-total>
          <div>Total · {shown.length} {shown.length === 1 ? "brand" : "brands"}</div><div /><div />
          {seesGap && <div className="num">{litres(totalMl)}</div>}{showCost && <div className="num text-right">{unpriced === shown.length ? "—" : formatINR(totalValue, { whole: true })}</div>}
        </div>
        <div className="md:hidden flex items-center justify-between gap-3 px-4 py-3 border-t border-[var(--color-separator)] bg-[var(--color-fill)] font-semibold" data-bar-total>
          <span>Total · {shown.length}</span>
          <span className="num text-right">{seesGap && litres(totalMl)}{showCost && unpriced < shown.length ? ` · ${formatINR(totalValue, { whole: true })}` : ""}</span>
        </div>
      </Card>
      {showCost && unpriced > 0 && unpriced < shown.length && <p className="footnote">{unpriced} {unpriced === 1 ? "brand has" : "brands have"} no bottle cost, so its stock is not in the value. Add the cost when you add the brand.</p>}
    </div>
  );
}

function Fact({ label, value, note, wide }: { label: string; value: string; note?: string; wide?: boolean }) {
  return (
    <div className={cn("card p-4 min-w-0", wide && "col-span-2 md:col-span-1")}>
      <div className="text-[13px] font-semibold text-[var(--color-label-2)]">{label}</div>
      <div className="num text-[26px] font-semibold leading-tight mt-1 truncate">{value}</div>
      {note && <div className="footnote mt-0.5">{note}</div>}
    </div>
  );
}
