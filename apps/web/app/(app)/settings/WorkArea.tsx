"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { ChevronRight, Lock, MapPin, Monitor, Trash2, UserCheck } from "lucide-react";
import { Button, Card, Segmented, Switch, ask, cn } from "@/components/ui";
import { fmtDate, fmtTime } from "@/lib/format";
import { reach } from "@/lib/reach";
import { far } from "@/lib/workLock";
import { RangeRing } from "@/components/work/RangeRing";
import { PlacePicker } from "@/components/work/PlacePicker";
import { markComputer, removeComputer, saveWorkArea, workList, type WorkList } from "./workActions";

type Mode = "off" | "watch" | "on";
const RADII = [200, 300, 500, 1000, 2000];
const SAYS: Record<Mode, string> = {
  off: "Staff can work from anywhere.",
  watch: "Nobody is stopped. You see here who opened the app outside. Use it for the first week.",
  on: "Orders, bookings, bills and the office open only inside the area. You always can.",
};

/**
 * Settings → Attendance → Work area (0256): where the property is, how far around it staff may work, and — the owner's own
 * choice, off to start — whether they must be punched in. Every change is checked and written by the database for the owner.
 */
export function WorkArea({ owner, initial }: { owner: boolean; initial: { lock: Mode; radius: number; punch: boolean; place: { lat: number; lng: number } | null; ways: number } }) {
  const [v, setV] = useState({ lock: initial.lock, radius: initial.radius, punch: initial.punch });
  const [place, setPlace] = useState(initial.place), [moving, setMoving] = useState(false);
  const [list, setList] = useState<WorkList | null>(null), [msg, setMsg] = useState<string | null>(null), [pending, start] = useTransition();
  const [desktop, setDesktop] = useState(false), [label, setLabel] = useState("");
  const load = () => void reach(() => workList()).then((r) => { if ("list" in r && r.list) setList(r.list); }).catch(() => {});
  useEffect(() => {
    // a phone or a tablet goes home with somebody: only a computer can be the property's own
    setDesktop(!/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent)));
    if (owner) load();
  }, [owner]);
  // a question is asked before the transition starts: inside one, the box is not drawn until the transition ends — which waits for the answer
  const put = async (next: Partial<typeof v>) => {
    const want = { ...v, ...next }, was = v; setMsg(null);
    if (next.lock === "on" && !(await ask({ title: "Turn the work area on?", body: `Staff outside ${far(want.radius)} will not be able to work. Computers have no GPS: mark each one below first.`, ok: "Turn on", tone: "go" }))) return;
    setV(want);
    start(async () => { const r = await reach(() => saveWorkArea(want.lock, want.radius, want.punch)); if (r.error) { setV(was); setMsg(r.error); } });
  };
  const drop = async (id: string, name: string) => { if (await ask({ title: `Remove ${name}?`, body: "Staff on it will need to be found by location.", ok: "Remove", tone: "danger" })) act(() => removeComputer(id)); };
  const act = (f: () => Promise<{ error: string | null }>) => start(async () => { setMsg(null); const r = await reach(f); if (r.error) setMsg(r.error); else { setLabel(""); load(); } });
  const head = (Icon: typeof MapPin, title: string, sub: string) => (
    <div className="mb-4 flex items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--color-fill)] text-steel"><Icon size={16} aria-hidden /></span>
      <div className="min-w-0"><h3 className="text-base font-semibold">{title}</h3><p className="mt-0.5 text-[12.5px] text-[var(--color-label-2)]">{sub}</p></div>
    </div>);

  if (!owner) return (
    <Card>{head(Lock, "Work area", "Only the owner can change this")}
      <p className="text-[14px]">{v.lock === "on" ? `Staff work within ${far(v.radius)} of the property.` : SAYS.off}{v.punch && " Staff punch in before they work."}</p>
    </Card>);
  return (
    <div className="mt-6 space-y-6" data-work-area>
      <Card>
        {head(MapPin, "Work area", "Where staff can use the app for work")}
        {place && !moving
          ? <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-[var(--color-fill)] px-4 py-2.5 text-[13px]" data-work-place>
              <MapPin size={15} className="shrink-0 text-[var(--color-green)]" aria-hidden /><span className="num min-w-0 flex-1 truncate">{place.lat}, {place.lng}</span>
              <a href={`https://www.google.com/maps?q=${place.lat},${place.lng}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-[var(--color-tint)]">Map</a>
              <button type="button" className="min-h-11 font-semibold text-[var(--color-tint)]" onClick={() => setMoving(true)} data-work-move>Change</button>
            </div>
          : <PlacePicker was={place} onSaved={(p) => { setPlace(p); setMoving(false); }} />}
        <div className={cn("mt-5", !place && "pointer-events-none opacity-50")} inert={!place || undefined}>
          <Segmented value={v.lock} onChange={(m) => m !== v.lock && !pending && void put({ lock: m })} options={[{ value: "off", label: "Off" }, { value: "watch", label: "List only" }, { value: "on", label: "On" }]} />
          <p className="mt-2.5 text-[13px] text-[var(--color-label-2)]" data-work-says>{place ? SAYS[v.lock] : "Set the location first."}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3"><RangeRing radius={v.radius} size={112} />
          <div className="min-w-0 flex-1 basis-56"><div className="mb-2 text-[13px] font-semibold">How far from the property</div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="How far from the property">
            {RADII.map((r) => <button key={r} type="button" role="radio" aria-checked={v.radius === r} disabled={pending} onClick={() => void put({ radius: r })} className={cn("chip num", v.radius === r && "on")}>{far(r).replace(".0 ", " ")}</button>)}
          </div></div></div>
        </div>
        <div className="mt-5 flex min-w-0 items-center gap-3 border-t border-[var(--color-separator)] pt-4" data-work-punch-row>
          <div className="min-w-0 flex-1"><div className="text-[15px] font-semibold">Staff must punch in to work</div>
            <div className="mt-0.5 text-[12.5px] text-[var(--color-label-2)]">{initial.ways ? "Off: punching is not needed. Never asked of you or a manager." : "Turn on a way to mark attendance first."}</div></div>
          <Switch on={v.punch} onChange={(on) => { if (on && !initial.ways) return setMsg("Turn on a way to mark attendance first."); void put({ punch: on }); }} name="Staff must punch in to work" />
        </div>
        {msg && <p role="alert" className="mt-3 text-[13.5px] font-semibold text-[var(--color-red)]" data-work-msg>{msg}</p>}
      </Card>

      <Card>
        {head(Monitor, "The property's computers", "A computer has no GPS. Mark each one once, sitting at it")}
        <div className="divide-y divide-[var(--color-separator)]">
          {(list?.devices ?? []).map((d) => <div key={d.id} className="flex min-w-0 items-center gap-3 py-2" data-work-computer>
            <div className="min-w-0 flex-1"><div className="truncate text-[14.5px] font-semibold">{d.label}</div><div className="text-[12.5px] text-[var(--color-label-2)]">{d.last_at ? `Last used ${fmtDate(d.last_at)}, ${fmtTime(d.last_at)}` : "Not used yet"}</div></div>
            <button type="button" aria-label={`Remove ${d.label}`} disabled={pending} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--color-red)] hover:bg-[var(--color-fill)]" onClick={() => void drop(d.id, d.label)}><Trash2 size={17} aria-hidden /></button>
          </div>)}
        </div>
        {desktop
          ? <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); act(() => markComputer(label)); }}>
              <label className="min-w-0 flex-1"><span className="sr-only">Name of this computer</span><input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="Bill counter" data-work-label /></label>
              <Button variant="outline" disabled={pending || !label.trim()} data-work-mark>Mark this computer</Button>
            </form>
          : <p className="mt-2 text-[13px] text-[var(--color-label-2)]">Open this page on the computer itself to mark it. Phones and tablets use their location.</p>}
      </Card>

      <Card>
        {head(UserCheck, "Allowed outside", "Only you can give this, to a manager or a general manager")}
        {(list?.away ?? []).map((a) => <div key={a.id} className="flex items-center justify-between gap-3 py-2 text-[14.5px]"><span className="min-w-0 truncate font-semibold">{a.name}</span><span className="shrink-0 text-[13px] text-[var(--color-label-2)]">{a.access === "all" ? "All work" : "Look only"}{a.until && ` until ${fmtDate(a.until)}`}</span></div>)}
        {list && !list.away.length && <p className="text-[13.5px] text-[var(--color-label-2)]">Nobody.</p>}
        <Link href="/staff" className="mt-2 inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold text-[var(--color-tint)]">Staff → a manager → Access <ChevronRight size={15} aria-hidden /></Link>
      </Card>

      {v.lock !== "off" && <Card>
        {head(Lock, "Opened outside", "The last 14 days")}
        {(list?.outside ?? []).map((o, i) => <div key={i} className="flex items-center justify-between gap-3 border-t border-[var(--color-separator)] py-2.5 first:border-0" data-work-outside>
          <div className="min-w-0"><div className="truncate text-[14.5px] font-semibold">{o.name}</div><div className="text-[12.5px] text-[var(--color-label-2)]">{fmtDate(o.first_at)}, {fmtTime(o.first_at)}</div></div><span className="num shrink-0 text-[13.5px]">{far(o.distance_m)}</span></div>)}
        {list && !list.outside.length && <p className="text-[13.5px] text-[var(--color-label-2)]">Nobody yet.</p>}
      </Card>}
    </div>
  );
}
