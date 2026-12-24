"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { IDLE_DEFAULT, IDLE_EVENT, IDLE_SHOW, IDLE_STATE, IDLE_WAKE, idleAllowedOn, idleMs, isPainting, readIdle, type IdlePrefs } from "@/lib/idleScreen";
import { drawIdle, idleBackground } from "@/lib/idleScenes";
import type { drawMadz } from "@/lib/idleMadz";
import { PAINTING_BG, drawPainting, newPaintState, preloadPainting } from "@/lib/idlePaintings";

/** Anything a person does on this device restarts the count (capture: a screen that stops an event still counts). */
const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll", "input"] as const;

/** Madz's screen has a clock, as the robot's idle screen had in the approved preview: the time in India, big, and the day under it. */
function MadzClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 5000); return () => window.clearInterval(id); }, []);
  const time = now.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s*[ap]m/i, "");
  return (
    <div className="madz-clock pointer-events-none absolute" data-madz-clock>
      <span className="num block">{time}</span>
      <span className="block">{now.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" })}</span>
    </div>
  );
}

/**
 * The idle screen (2026-12-21 — lib/idleScreen.ts). Mounted once in the app's frame, not on a view-locked device. After
 * this device's chosen time with no touch it draws the chosen picture over everything; the first tap, key, wheel or mouse
 * move only closes it — the tap lands on the picture, never on a button under it, and the key is swallowed so it cannot
 * fire a shortcut (F1–F10). A new alert closes it (`wakeIdle`). It waits while a dialog is open, on the pages
 * `idleAllowedOn` refuses, and in a hidden tab; the drawing stops when the tab is hidden and is one still frame when the
 * device asks for less motion.
 */
export function IdleScreen() {
  const [prefs, setPrefs] = useState<IdlePrefs>(IDLE_DEFAULT);
  const [on, setOn] = useState(false);
  const path = usePathname();
  const last = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const treeCanvas = useRef<HTMLCanvasElement>(null);
  const madzCanvas = useRef<HTMLCanvasElement>(null);
  /* this device could not draw the Autumn tree (no WebGL fit to use, no worker): Calm night instead, until a reload */
  const [treeFailed, setTreeFailed] = useState(false);

  const wake = useCallback(() => { last.current = Date.now(); setOn(false); }, []);

  useEffect(() => {
    const sync = () => setPrefs(readIdle());
    const store = (e: StorageEvent) => { if (e.key === "df-idle") sync(); };
    const show = () => { setPrefs(readIdle()); setOn(true); };
    sync();
    window.addEventListener(IDLE_EVENT, sync); window.addEventListener("storage", store);
    window.addEventListener(IDLE_WAKE, wake); window.addEventListener(IDLE_SHOW, show);
    return () => { window.removeEventListener(IDLE_EVENT, sync); window.removeEventListener("storage", store); window.removeEventListener(IDLE_WAKE, wake); window.removeEventListener(IDLE_SHOW, show); };
  }, [wake]);

  useEffect(() => {
    const bump = () => { last.current = Date.now(); };
    bump();
    for (const e of ACTIVITY) window.addEventListener(e, bump, { capture: true, passive: true });
    return () => { for (const e of ACTIVITY) window.removeEventListener(e, bump, { capture: true }); };
  }, []);

  /* a painting is fetched as soon as it is chosen, so it is on the device (and kept for offline) before it is needed */
  const tree = prefs.picture === "tree" && !treeFailed;
  const painting = isPainting(prefs.picture) ? prefs.picture : prefs.picture === "tree" && treeFailed ? "calm" : null;
  useEffect(() => { if (painting && prefs.after !== "off") preloadPainting(painting); }, [painting, prefs.after]);
  const madz = prefs.picture === "madz";
  useEffect(() => { if (madz && prefs.after !== "off") import("@/lib/idleMadz").then((m) => m.preloadMadz()).catch(() => { /* offline: tried again when it comes on */ }); }, [madz, prefs.after]);

  /* the count: checked once a second, so 10 seconds means 10 seconds; a refused page or an open dialog starts it again */
  const ms = idleMs(prefs.after);
  useEffect(() => {
    if (!ms || on) return;
    last.current = Date.now();
    const id = window.setInterval(() => {
      if (Date.now() - last.current < ms || document.hidden) return;
      if (!idleAllowedOn(window.location.pathname) || document.querySelector('[aria-modal="true"], dialog[open]')) { last.current = Date.now(); return; }
      setOn(true);
    }, 1000);
    return () => window.clearInterval(id);
  }, [ms, on]);

  /* tell anyone listening (the pet robot) when it comes on and goes off */
  const told = useRef(false);
  useEffect(() => {
    if (on === told.current) return;
    told.current = on;
    window.dispatchEvent(new CustomEvent(IDLE_STATE, { detail: on }));
  }, [on]);

  /* a page it may not cover closes it (a link opened by code, a lock) */
  useEffect(() => { if (on && !idleAllowedOn(path)) wake(); }, [on, path, wake]);

  /* while it shows, a key only wakes the screen */
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); wake(); };
    window.addEventListener("keydown", key, { capture: true });
    return () => window.removeEventListener("keydown", key, { capture: true });
  }, [on, wake]);

  /* the drawing: about 24 frames a second, sized to the screen and its pixels (a painting up to 3 device pixels per CSS
     pixel, so its letters stay crisp on a phone; the drawn picture 2). Less motion: one still frame, once it has loaded. */
  /* the Autumn tree (lib/idle-tree/): its code is fetched only now, its points are built off the page's thread, and
     closing the screen ends the build or frees the drawing and its GPU memory at once */
  useEffect(() => {
    if (!on || !tree) return;
    const c = treeCanvas.current;
    if (!c) return;
    let stop: (() => void) | null = null, gone = false;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    import("@/lib/idle-tree/run")
      .then((m) => { if (!gone) stop = m.runTree(c, { still, failed: () => setTreeFailed(true) }); })
      .catch(() => { if (!gone) setTreeFailed(true); });   // offline before it was ever fetched
    return () => { gone = true; stop?.(); };
  }, [on, tree]);

  useEffect(() => {
    if (!on || tree || madz) return;
    const c = canvas.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const st = newPaintState(), style = prefs.style;
    let raf = 0, prev = 0, w = 0, h = 0, dpr = 1;
    const t0 = performance.now() - 26_000;   // start where the picture is settled (the steam up, the clouds out)
    const frame = (now: number) => {
      raf = still ? 0 : requestAnimationFrame(frame);
      if (!still && now - prev < 41) return;
      prev = now;
      const r = c.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, painting ? 3 : 2);
      if (r.width !== w || r.height !== h || d !== dpr) { w = r.width; h = r.height; dpr = d; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      if (w <= 4 || h <= 4) return;
      const t = (now - t0) / 1000;
      if (!painting) { drawIdle(ctx, "kitchen", w, h, dpr, t); return; }
      if (!drawPainting(ctx, st, painting, style, w, h, c.width / w, t) && still) raf = requestAnimationFrame(frame);   // still loading
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [on, tree, madz, painting, prefs.style]);

  /* Madz's own screen (lib/idleMadz.ts): the same 24 frames a second, at most 2 device pixels per CSS pixel; it fades in over
     the dusk colour once the picture is here. Less motion: one still frame. */
  useEffect(() => {
    if (!on || !madz) return;
    const c = madzCanvas.current, ctx = c?.getContext("2d", { alpha: false });
    if (!c || !ctx) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let raf = 0, prev = 0, w = 0, h = 0, dpr = 1, gone = false;
    import("@/lib/idleMadz").then((m: { drawMadz: typeof drawMadz; newMadzState: typeof import("@/lib/idleMadz").newMadzState }) => {
      if (gone) return;
      const st = m.newMadzState(), t0 = performance.now() - 26_000;
      const frame = (now: number) => {
        raf = still ? 0 : requestAnimationFrame(frame);
        if (!still && now - prev < 41) return;
        prev = now;
        const r = c.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
        if (r.width <= 4 || r.height <= 4) return;
        if (r.width !== w || r.height !== h || d !== dpr) { w = r.width; h = r.height; dpr = d; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
        if (m.drawMadz(ctx, st, w, h, c.width / w, (now - t0) / 1000)) c.dataset.drawn = "true";
        else if (still) raf = requestAnimationFrame(frame);   // still loading
      };
      raf = requestAnimationFrame(frame);
    }).catch(() => { /* offline before it was ever fetched: the dusk colour, the clock and the robot */ });
    return () => { gone = true; cancelAnimationFrame(raf); };
  }, [on, madz]);

  if (!on) return null;
  return (
    <div role="button" tabIndex={-1} aria-label="Idle screen — tap to go back" data-idle-screen={prefs.picture}
      onClick={wake} onWheel={wake} onPointerMove={(e) => { if (e.pointerType === "mouse" && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) wake(); }}
      onContextMenu={(e) => { e.preventDefault(); wake(); }}
      className="fixed inset-0 h-[100dvh] w-screen cursor-none select-none touch-none" style={{ zIndex: 9995, background: madz ? "var(--madz-dusk)" : tree ? "#000" : painting ? PAINTING_BG[painting] : idleBackground("kitchen") }}>
      {madz ? <><canvas key="madz" ref={madzCanvas} className="madz-idle block h-full w-full" aria-hidden /><MadzClock /></>
        : tree ? <canvas key="tree" ref={treeCanvas} className="block h-full w-full" aria-hidden />
        : <canvas key="flat" ref={canvas} className="block h-full w-full" aria-hidden />}
      <span className="idle-hint pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-4 py-2 text-[13px] font-semibold text-white/80 whitespace-nowrap"
        style={{ bottom: "calc(18px + env(safe-area-inset-bottom, 0px))" }}>Tap to go back</span>
    </div>
  );
}
