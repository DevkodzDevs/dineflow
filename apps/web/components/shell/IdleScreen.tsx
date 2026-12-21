"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { IDLE_DEFAULT, IDLE_EVENT, IDLE_SHOW, IDLE_WAKE, idleAllowedOn, idleMs, isPainting, readIdle, type IdlePrefs } from "@/lib/idleScreen";
import { drawIdle, idleBackground } from "@/lib/idleScenes";
import { PAINTING_BG, drawPainting, newPaintState, preloadPainting } from "@/lib/idlePaintings";

/** Anything a person does on this device restarts the count (capture: a screen that stops an event still counts). */
const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll", "input"] as const;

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
  const painting = isPainting(prefs.picture) ? prefs.picture : null;
  useEffect(() => { if (painting && prefs.after !== "off") preloadPainting(painting); }, [painting, prefs.after]);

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
  useEffect(() => {
    if (!on) return;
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
  }, [on, painting, prefs.style]);

  if (!on) return null;
  return (
    <div role="button" tabIndex={-1} aria-label="Idle screen — tap to go back" data-idle-screen={prefs.picture}
      onClick={wake} onWheel={wake} onPointerMove={(e) => { if (e.pointerType === "mouse" && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) wake(); }}
      onContextMenu={(e) => { e.preventDefault(); wake(); }}
      className="fixed inset-0 h-[100dvh] w-screen cursor-none select-none touch-none" style={{ zIndex: 9995, background: painting ? PAINTING_BG[painting] : idleBackground("kitchen") }}>
      <canvas ref={canvas} className="block h-full w-full" aria-hidden />
      <span className="idle-hint pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-4 py-2 text-[13px] font-semibold text-white/80 whitespace-nowrap"
        style={{ bottom: "calc(18px + env(safe-area-inset-bottom, 0px))" }}>Tap to go back</span>
    </div>
  );
}
