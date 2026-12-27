"use client";
import { useEffect, useState, useTransition } from "react";
import { Segmented, Switch } from "@/components/ui";
import { reach } from "@/lib/reach";
import { todayIST } from "@/lib/format";
import { setAway, workList } from "@/app/(app)/settings/workActions";

type Access = "none" | "view" | "all";
const SAYS: Record<Access, string> = { none: "Works only inside the work area", view: "Can look from outside, not change anything", all: "Can do all their work from outside" };

/** Staff → a manager → Access, the owner only: may this manager use the app outside the work area (0256)? Saved at once. */
export function OutsideRight({ id }: { id: string }) {
  const [v, setV] = useState<{ access: Access; until: string } | null>(null);
  const [err, setErr] = useState<string | null>(null), [pending, start] = useTransition();
  useEffect(() => { let on = true; setV(null); setErr(null);
    void reach(() => workList()).then((r) => { if (!on) return; if (r.error || !("list" in r) || !r.list) return setErr(r.error ?? "Could not read it. Try again.");
      const a = r.list.away.find((x) => x.id === id); setV({ access: a?.access ?? "none", until: a?.until ? new Date(Date.parse(a.until) + 330 * 60000).toISOString().slice(0, 10) : "" }); });
    return () => { on = false; }; }, [id]);
  const put = (next: { access: Access; until: string }) => { const was = v; setV(next); setErr(null);
    start(async () => { const r = await reach(() => setAway(id, next.access === "none" ? null : next.access, next.until || null)); if (r.error) { setV(was); setErr(r.error); } }); };
  return (
    <div className="space-y-2.5" data-outside-right={v?.access ?? ""}>
      <div className="eyebrow">Outside the work area</div>
      {v && <>
        <Segmented value={v.access} onChange={(a) => !pending && a !== v.access && put({ access: a, until: a === "none" ? "" : v.until })} options={[{ value: "none", label: "No" }, { value: "view", label: "Look only" }, { value: "all", label: "All work" }]} />
        <p className="text-[13px] text-steel">{SAYS[v.access]}</p>
        {v.access !== "none" && <div className="flex flex-wrap items-center gap-3">
          <Switch on={!!v.until} onChange={(on) => put({ ...v, until: on ? todayIST() : "" })} name="Only until a day" /><span className="text-[14px]">Only until a day</span>
          {v.until && <input type="date" className="num !w-auto" aria-label="Until" min={todayIST()} value={v.until} disabled={pending} onChange={(e) => e.target.value && put({ ...v, until: e.target.value })} data-outside-until />}
        </div>}
      </>}
      {err && <p role="alert" className="text-sm text-chili">{err}</p>}
    </div>
  );
}
