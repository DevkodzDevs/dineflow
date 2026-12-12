"use client";
import { useState, useTransition } from "react";
import { ClipboardCheck } from "lucide-react";
import { Button, Card, Empty, cn } from "@/components/ui";
import { formatINR, LIQUOR_LABEL, isLiquorKind, countedMl, validateCount, COUNT_NOTE_MAX, type CountResult } from "@dineflow/shared";
import { barCount } from "./actions";
import type { Bottle } from "./BarClient";

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const kindWord = (k: string) => (isLiquorKind(k) ? LIQUOR_LABEL[k] : k);
const mlWord = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString("en-IN")} ml`;
type Row = { b: string; ml: string };

/**
 * The blind closing count (0223): every active bottle with two boxes, full bottles and ml in the open one. The screen never
 * shows what the shelf should hold — not here, not after saving (unless the person is the owner, a manager or the bar manager).
 * A row left blank is not counted; the bottles that are filled become that bottle's stock.
 */
export function BarCount({ bottles, needsDb, seesGap }: { bottles: Bottle[]; needsDb: boolean; seesGap: boolean }) {
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<CountResult | null>(null);
  const [pending, start] = useTransition();
  const list = [...bottles].sort((a, b) => kindWord(a.liquor_kind).localeCompare(kindWord(b.liquor_kind)) || a.name.localeCompare(b.name));

  if (needsDb) return <Empty icon="pantry" title="The Bar needs a database update" hint="The Bar needs a database update that has not been applied yet. The count opens once it is." />;
  if (!list.length) return <Empty icon="pantry" title="No bottles to count" hint="The owner or a manager adds the bar's brands in Setup." />;

  const edit = (id: string, patch: Partial<Row>) => { setDone(null); setErr(null); setRows((r) => ({ ...r, [id]: { ...(r[id] ?? { b: "", ml: "" }), ...patch } })); };
  const blank = (r: Row | undefined) => !r || (r.b.trim() === "" && r.ml.trim() === "");
  const filled = list.filter((b) => !blank(rows[b.id])).length;

  const submit = () => start(async () => {
    setErr(null); setDone(null);
    const counts: { ingredient_id: string; counted_ml: number }[] = [];
    for (const b of list) {
      const r = rows[b.id]; if (blank(r)) continue;
      const ml = countedMl(r!.b, r!.ml, b.pack_qty);
      if (ml === null) return setErr(`Check the count for ${b.name}.`);
      counts.push({ ingredient_id: b.id, counted_ml: ml });
    }
    const v = validateCount(counts, note); if (!v.ok) return setErr(v.error);
    const res = await barCount(v.value.counts, v.value.note);
    if ("error" in res) return setErr(res.error ?? "Could not save the count.");
    setDone(res.result); setRows({}); setNote("");
  });

  return (
    <div className="space-y-5" data-bar-count>
      <p className="footnote">Count what is on the shelf now: full bottles, and the ml left in the open one. Leave a bottle blank to skip it. Saving sets each counted bottle's stock to your count.</p>
      <Card className="!p-0 overflow-hidden">
        <ul className="divide-y divide-[var(--color-separator)]">
          {list.map((b) => {
            const r = rows[b.id] ?? { b: "", ml: "" };
            const size = num(b.pack_qty);
            const ml = blank(rows[b.id]) ? null : countedMl(r.b, r.ml, b.pack_qty);
            return (
              <li key={b.id} data-count-row={b.id} className="px-4 md:px-5 py-3 grid gap-x-4 gap-y-2 grid-cols-1 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center">
                <div className="min-w-0">
                  <div className="font-semibold truncate" title={b.name}>{b.name}</div>
                  <div className="text-[13px] text-[var(--color-label-2)] truncate">{kindWord(b.liquor_kind)} · {size > 0 ? `${size} ml bottle` : "no bottle size"}</div>
                </div>
                {size > 0 ? (
                  <label className="min-w-0 text-[12.5px] font-semibold text-[var(--color-label-2)]">Full bottles
                    <input type="number" min="0" step="1" inputMode="numeric" className="num mt-1" value={r.b} onChange={(e) => edit(b.id, { b: e.target.value })} data-count-bottles={b.id} />
                  </label>
                ) : <div className="hidden md:block" />}
                <label className="min-w-0 text-[12.5px] font-semibold text-[var(--color-label-2)]">ml in the open bottle
                  <input type="number" min="0" step="any" inputMode="decimal" className="num mt-1" value={r.ml} onChange={(e) => edit(b.id, { ml: e.target.value })} data-count-ml={b.id} />
                </label>
                <div className="num text-[13px] text-[var(--color-label-2)] md:text-right" aria-live="polite">{ml === null ? (blank(rows[b.id]) ? "" : "Check the numbers") : `= ${mlWord(ml)}`}</div>
              </li>
            );
          })}
        </ul>
      </Card>

      <label className="block text-[12.5px] font-semibold text-[var(--color-label-2)]">Note (optional)
        <input maxLength={COUNT_NOTE_MAX} className="mt-1" value={note} onChange={(e) => { setNote(e.target.value); setDone(null); }} placeholder="End of night, Saturday" data-count-note />
      </label>

      {err && <div role="alert" data-note="error" className="rounded-xl px-4 py-2.5 text-sm bg-[var(--color-red-2)] text-[var(--color-red)]">{err}</div>}
      {done && (
        <div role="status" data-note="ok" className="rounded-xl px-4 py-3 text-sm bg-[var(--color-green-2)] text-[var(--color-green)] space-y-1">
          <div className="font-semibold">Count saved — {done.counted} {done.counted === 1 ? "bottle" : "bottles"} counted.</div>
          {seesGap && done.gap_ml !== undefined && done.gap_value !== undefined && (
            <div data-count-gap className={cn("num", (done.short_lines ?? 0) > 0 && "text-[var(--color-red)]")}>
              {(done.short_lines ?? 0) === 0 ? "No bottle is short." : `${done.short_lines} ${done.short_lines === 1 ? "bottle is" : "bottles are"} short.`}{" "}
              Gap {done.gap_ml > 0 ? "+" : ""}{mlWord(done.gap_ml)} · {done.gap_value < 0 ? "-" : done.gap_value > 0 ? "+" : ""}{formatINR(Math.abs(done.gap_value))}
              <span className="text-[var(--color-label-2)]"> (negative is missing)</span>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={submit} loading={pending} disabled={filled === 0} data-count-save><ClipboardCheck size={16} /> Save count</Button>
        <span className="footnote">{filled === 0 ? "Fill at least one bottle." : `${filled} of ${list.length} counted`}</span>
      </div>
    </div>
  );
}
