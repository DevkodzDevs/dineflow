"use client";
import { useState, useTransition } from "react";
import { BellRing, ChevronDown } from "lucide-react";
import { Switch, cn, useToast } from "@/components/ui";
import { needsLine } from "@/lib/offline/sync";
import { LIMIT_DEFAULTS, type Limits } from "@/lib/alertLimits";
import { saveAlertLimits } from "@/app/(app)/security/actions";

const ROWS: { k: keyof Limits; label: string; pct?: boolean; min: number }[] = [
  { k: "bill_void", label: "Bill cancelled", min: 0 }, { k: "order_cancel", label: "Order or dish cancelled", min: 0 }, { k: "discount_pct", label: "Discount", pct: true, min: 1 },
  { k: "refund", label: "Refund", min: 0 }, { k: "cash_short", label: "Drawer short", min: 1 }, { k: "cash_out", label: "Cash taken out", min: 0 },
];

/** Owner alert (0258): what the owner wants to hear about, and from how much. One slim line until it is opened. A manager reads it; only the owner changes it. */
export function AlertLimits({ limits, may, goes }: { limits: Limits; may: boolean; goes: string }) {
  const [v, setV] = useState(limits); const [open, setOpen] = useState(false); const [, start] = useTransition(); const toast = useToast();
  const save = (k: keyof Limits, n: number | null) => { const was = v[k]; if (n === was) return; setV((x) => ({ ...x, [k]: n })); start(async () => { const r = await needsLine(() => saveAlertLimits({ [k]: n })); if ("error" in r && r.error) { setV((x) => ({ ...x, [k]: was })); toast(r.error, "err"); } else toast("Saved"); }); };
  return (
    <section className="card p-0 mb-4 overflow-hidden" data-alert-limits>
      <button type="button" className="w-full min-h-[60px] px-4 py-3 flex items-center gap-3 text-left min-w-0" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <BellRing size={20} aria-hidden className="shrink-0 text-[var(--color-tint)]" />
        <span className="min-w-0 flex-1"><span className="block font-semibold">Owner alert</span><span className="block text-[13px] text-[var(--color-label-2)] break-words" data-alert-goes>{goes}</span></span>
        <ChevronDown size={18} aria-hidden className={cn("shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="px-4 pb-3 divide-y divide-[var(--color-separator)] border-t border-[var(--color-separator)]">
        {ROWS.map(({ k, label, pct, min }) => (
          <div key={k} className="flex items-center gap-2 min-[400px]:gap-3 min-h-[60px] py-2 min-w-0" data-alert-row={k}>
            <span className="min-w-0 flex-1 text-[15px] leading-snug">{label}</span>
            {v[k] != null && <label className="flex items-center gap-1.5 min-[400px]:gap-2 text-[13px] text-[var(--color-label-2)] shrink-0">{pct ? "from %" : "from ₹"}
              <input key={String(v[k])} type="number" inputMode="numeric" min={min} disabled={!may} defaultValue={v[k] as number} aria-label={`${label} from`} className="!w-[68px] min-[400px]:!w-[92px] !min-h-[44px] text-center num"
                onBlur={(e) => { const n = Number(e.target.value); if (e.target.value === "" || !Number.isFinite(n) || n < min || n > (pct ? 100 : 1e7)) { e.target.value = String(v[k]); return; } save(k, n); }} /></label>}
            <span className="shrink-0 min-h-[44px] grid place-items-center"><Switch on={v[k] != null} name={label} onChange={(on) => { if (may) save(k, on ? LIMIT_DEFAULTS[k] : null); }} /></span>
          </div>))}
        {!may && <p className="py-3 text-[13px] text-[var(--color-label-2)]">Only the owner changes this</p>}
      </div>}
    </section>
  );
}
