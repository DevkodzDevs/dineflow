"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Eye, Fingerprint, MapPin, RotateCcw, Sun } from "lucide-react";
import { Button, cn } from "@/components/ui";
import { onReturn } from "@/lib/resume";
import { RangeRing } from "./RangeRing";
import { far, isLockedLevel, judge, metres, openWhenLocked, type Place, type WorkLevel, type WorkState } from "@/lib/workLock";

type Why = "denied" | "nofix" | "rough" | null;
const EVERY = 5 * 60_000, SECOND_LOOK = 60_000;

const fix = (): Promise<GeolocationPosition | Exclude<Why, null>> => new Promise((ok) => {
  if (!navigator.geolocation) return ok("nofix");
  navigator.geolocation.getCurrentPosition(ok, (e) => ok(e.code === 1 ? "denied" : "nofix"), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
});

/**
 * The work area on the screen (0256). Mounted only where the property's lock is on or listing, or a punch is asked, and never
 * for the owner. It tells the database where the device is — on opening, on coming back to the app, every five minutes in
 * view, never with the app closed — and draws what the answer means: the page, "Look only", or why work is locked. The lock
 * itself is the database's: a page left open or an old tab gets nothing either.
 *
 * When the answer changes what the server drew, the page is loaded again: the menu, the bell and the outbox all follow the
 * layout. With no internet the device has only its own GPS: the same two readings, and a cover over the page.
 */
export function WorkGuard({ lock, level: drawn, place, property, phonePunch, computer, children }: {
  lock: "off" | "watch" | "on"; level: WorkLevel; place: Place | null; property: string; phonePunch: boolean; computer: boolean; children: ReactNode;
}) {
  const path = usePathname() ?? "";
  const [st, setSt] = useState<{ level: WorkLevel; distance: number | null; why: Why }>({ level: drawn, distance: null, why: null });
  const [away, setAway] = useState(false);      // no internet, and the device itself says outside
  const [busy, setBusy] = useState(false);
  const firstOut = useRef(0), again = useRef<ReturnType<typeof setTimeout> | null>(null), running = useRef(false);
  const looks = lock !== "off" && !!place;

  useEffect(() => { setSt((s) => ({ ...s, level: drawn })); }, [drawn]);

  const look = useCallback(async (seen?: GeolocationPosition) => {
    if (!looks || running.current || document.visibilityState !== "visible") return;
    running.current = true; setBusy(true);
    try {
      const send = (body: object) => fetch("/api/work/here", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
      const ask = async (body: object) => { try { const r = await send(body); return r.ok ? ((await r.json()) as WorkState & { gps?: boolean }) : null; } catch { return null; } };
      let v = computer ? await ask({}) : null, why: Why = null;
      if (!v || v.gps) {                          // not the property's computer (or taken off the list): the location
        const p = seen ?? await fix();
        if (typeof p === "string") { why = p; v = await ask({}); }
        else {
          const c = p.coords, here = judge(place!, c.latitude, c.longitude, c.accuracy);
          if (here === "unsure") why = "rough";
          v = await ask({ lat: c.latitude, lng: c.longitude, accuracy: c.accuracy });
          if (!v && lock === "on") {              // no answer: the device judges for itself, by the same two readings
            if (here === "in") { firstOut.current = 0; setAway(false); }
            else if (here === "out") {
              if (firstOut.current && Date.now() - firstOut.current > 45_000) setAway(true);
              else { firstOut.current ||= Date.now(); if (again.current) clearTimeout(again.current); again.current = setTimeout(() => void look(), SECOND_LOOK); }
            }
            return;
          }
        }
      }
      if (!v) return;
      firstOut.current = 0; setAway(false);
      if (v.again) { if (again.current) clearTimeout(again.current); again.current = setTimeout(() => void look(), SECOND_LOOK); }
      setSt({ level: v.level, distance: v.distance, why });
      const was = drawn === "view" ? "view" : isLockedLevel(drawn) ? "locked" : "all", now = v.level === "view" ? "view" : isLockedLevel(v.level) ? "locked" : "all";
      if (was !== now) window.location.reload();
    } finally { running.current = false; setBusy(false); }
  }, [looks, computer, place, lock, drawn]);
  const latest = useRef(look); useEffect(() => { latest.current = look; }, [look]);

  useEffect(() => {
    if (!looks) return;
    const go = () => void latest.current();
    // a locked page is waiting for the answer; an open one lets the screen settle first
    const t0 = setTimeout(go, isLockedLevel(drawn) ? 0 : 1200), iv = setInterval(go, EVERY), off = onReturn(go, "screen");
    window.addEventListener("online", go);
    return () => { clearTimeout(t0); clearInterval(iv); off(); window.removeEventListener("online", go); if (again.current) clearTimeout(again.current); };
  }, [looks]); // eslint-disable-line react-hooks/exhaustive-deps -- `latest` carries the newest look

  /* Shut out and looking at the screen: the distance follows the person as they walk, and the page opens by itself when they are
     back inside — one question to the server then, none on the way. Only on this page and in view: My day read at home keeps the GPS off. */
  const outside = looks && !computer && !openWhenLocked(path) && (away || (isLockedLevel(drawn) && st.level === "outside"));
  useEffect(() => {
    if (!outside || !place || !navigator.geolocation) return;
    let id: number | null = null, asked = 0;
    const seen = (p: GeolocationPosition) => {
      const c = p.coords; if (c.accuracy > 500) return;
      setSt((s) => ({ ...s, why: null, distance: metres(place.lat, place.lng, c.latitude, c.longitude) }));
      if (judge(place, c.latitude, c.longitude, c.accuracy) === "in" && Date.now() - asked > 10_000) { asked = Date.now(); void latest.current(p); }
    };
    const run = () => { const on = document.visibilityState === "visible";
      if (on && id == null) id = navigator.geolocation.watchPosition(seen, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
      else if (!on && id != null) { navigator.geolocation.clearWatch(id); id = null; } };
    run(); document.addEventListener("visibilitychange", run);
    return () => { document.removeEventListener("visibilitychange", run); if (id != null) navigator.geolocation.clearWatch(id); };
  }, [outside, place?.lat, place?.lng, place?.radius]); // eslint-disable-line react-hooks/exhaustive-deps -- the place by its values: the layout hands a new object each time

  if (!isLockedLevel(drawn)) return (
    <>
      {drawn === "view" && <p role="status" className="mb-4 flex items-center gap-2.5 rounded-2xl bg-[var(--color-orange-2)] px-4 py-3 text-[13.5px] font-semibold" data-work-view><Eye size={17} className="shrink-0" aria-hidden /> You are outside. You can look, but not change anything.</p>}
      {children}
      {away && !openWhenLocked(path) && <div className="fixed inset-0 z-[120] grid place-items-center overflow-y-auto bg-[var(--color-bg)] p-4" data-work-away><Panel level="outside" distance={st.distance} why={null} radius={place!.radius} property={property} phonePunch={phonePunch} busy={busy} onCheck={() => void look()} offline /></div>}
    </>
  );
  if (openWhenLocked(path)) return (
    <>
      <p role="status" className="mb-4 flex items-start gap-2.5 rounded-2xl bg-[var(--color-fill)] px-4 py-3 text-[13.5px] font-semibold" data-work-note={st.level}><MapPin size={17} className="mt-px shrink-0" aria-hidden /> <span className="min-w-0">{NOTE[st.level as keyof typeof NOTE] ?? NOTE.check}</span></p>
      {children}
    </>
  );
  return <Panel level={st.level === "all" || st.level === "view" ? drawn : st.level} distance={st.distance} why={st.why} radius={place?.radius ?? 500} property={property} phonePunch={phonePunch} busy={busy} onCheck={() => (looks ? void look() : window.location.reload())} />;
}

const NOTE = {
  check: "Work opens when this device's location is found.",
  outside: "You are outside the work area. Your own pages stay open here.",
  punch: "Punch in to start work.",
} as const;

function Panel({ level, distance, why, radius, property, phonePunch, busy, onCheck, offline = false }: { level: WorkLevel; distance: number | null; why: Why; radius: number; property: string; phonePunch: boolean; busy: boolean; onCheck: () => void; offline?: boolean }) {
  const punch = level === "punch", out = level === "outside", looking = level === "check" && !why;
  const title = punch ? "Punch in to start work" : out ? "You are outside the work area" : why === "denied" ? "Location is turned off" : why ? "Can't tell where you are" : "Checking where you are";
  const text = punch ? (phonePunch ? "Work opens as soon as you punch in." : "Scan your badge, or ask your manager to mark you in. Then check again.")
    : out ? <>Work opens within {far(radius)} of {property}.{distance != null && <> You are <b className="num">{far(distance)}</b> away.</>} <span className="block">It opens by itself when you are back.</span></>
    : why === "denied" ? "Allow location for this site in your browser or phone settings. Then check again."
    : why ? "Go near a window or outside and check again. On a computer, ask the owner to mark it as the property's computer."
    : "This takes a few seconds. If your phone asks, allow location.";
  const Icon = punch ? Fingerprint : MapPin;
  return (
    /* as tall as the frame from 768px: the card's foot (.deck-foot) sits where the page ends, and a short page would leave it halfway up */
    <div className={cn("grid items-start", !offline && "md:min-h-[calc(100dvh-174px)]")}>
    <section className="feather mx-auto my-6 w-full max-w-[460px] p-6 text-center sm:my-14 sm:p-8" data-work-locked={level} data-why={why ?? undefined}>
      {out && distance != null ? <RangeRing radius={radius} distance={distance} className="mx-auto" /> : <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[var(--color-orange-2)] text-[color-mix(in_srgb,var(--color-orange)_75%,var(--color-label))]"><Icon size={26} aria-hidden /></span>}
      <h1 className="mt-4 text-[21px] font-semibold leading-tight" role="status">{title}</h1>
      <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--color-label-2)]">{text}</p>
      <div className="mt-6 grid gap-2.5">
        {punch && phonePunch && <Link href="/attendance" className="btn bg-[var(--color-tint)] text-[var(--color-on-tint)] inline-flex min-h-12 w-full items-center justify-center gap-2 text-[15px] font-semibold" data-work-punch><Fingerprint size={18} aria-hidden /> Punch in</Link>}
        <Button size="lg" variant={punch && phonePunch ? "outline" : "primary"} className="w-full" loading={busy || looking} onClick={onCheck} data-work-check><RotateCcw size={18} aria-hidden /> Check again</Button>
        {!offline && <Link href="/home" className="btn btn-gray inline-flex min-h-12 w-full items-center justify-center gap-2 text-[15px] font-semibold" data-work-home><Sun size={18} aria-hidden /> My day</Link>}
      </div>
    </section>
    </div>
  );
}
