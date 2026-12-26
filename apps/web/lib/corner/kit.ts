/**
 * The Staff corner's game kit (T4) — what every break game is built on, and nothing else.
 *
 * - `GameProps`: the one contract between a game and the frame (`app/(app)/corner/play/GameFrame.tsx`). A game is a client
 *   component, default-exported, loaded with `next/dynamic` (`ssr: false`), so the Corner page carries no game code.
 * - `seeded`: the server's seed → the same run of numbers on every device (mulberry32, shared with the TV loop).
 * - `startLoop`: a fixed-step loop on requestAnimationFrame that runs only while asked; the game stops it on pause and unmount.
 * - `fitCanvas`: a sharp canvas (device pixel ratio capped at 2, or lower: `maxDpr`, which `perf.ts` perfGuard cuts on a slow phone).
 * - `topInset`: the HUD band a game keeps clear — the frame floats its HUD over the scene and gives a new-look game's root
 *   `padding-top: var(--hud-top)`; canvas code reads the resolved number from that padding (look, T3).
 * - `themeColors`: the app theme's colours, for the old games only. The new look does not follow the theme: its colours are
 *   `lib/corner/art/palette.ts` (docs/decisions.md, 2026-12-17), and `themeColors` goes when the last game has moved (T8).
 * - `sfx`: a few short WebAudio blips of our own (no audio files), silent until a tap has unlocked sound (`lib/notify.ts`).
 *
 * Words are never drawn on a canvas: every label is a DOM overlay, so whole-app Tamil and Hindi keep working; a number that
 * changes every frame carries `translate="no"`.
 */
import { mulberry32 } from "@/lib/signage";
import type { CornerDish } from "@/lib/corner";

/** What a game hands back once, at its end. `stats` is stored with the round (Menu Master's `answers` are re-marked by the server). */
export type GameEnd = { score: number; stats: Record<string, unknown> };

export type GameProps = {
  /** The round's seed: from the server, or a local one for a practice round. */
  seed: number;
  /** The seconds this round may run. The frame flips `timeUp` when they are spent. */
  allowS: number;
  /** A practice round (offline): it is never sent to the board. */
  practice: boolean;
  /** True while the round must stand still — new work locked it, or the tab is hidden. Stop the loop and ignore input. */
  paused: boolean;
  /** The time is up: call `onEnd` at once with the score as it stands. */
  timeUp: boolean;
  /** This property's dishes (`corner_menu()`), for the games that use the menu; empty for the rest. */
  menu: CornerDish[];
  /** The live score for the frame's header — call it when the score changes, not every frame. */
  onScore: (score: number) => void;
  /** The game's own number for the frame's third place (tickets served, the question, the biggest dish) — call it when it changes. */
  onStat?: (text: string) => void;
  /** Exactly once: the game is over, or the time is up. */
  onEnd: (end: GameEnd) => void;
  /** The server's round (null for a round with no server: offline). */
  session?: string | null;
  /** True while new work has locked the round (the lock screen is up over the game). */
  locked?: boolean;
};

/** A seeded generator in [0, 1) plus the helpers every game wants. */
export function seeded(seed: number) {
  const next = mulberry32(seed >>> 0);
  return {
    next,
    /** An integer in [lo, hi]. */
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)],
    /** A shuffled copy (Fisher–Yates). */
    shuffle: <T,>(xs: readonly T[]): T[] => {
      const a = xs.slice();
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      return a;
    },
  };
}
export type Seeded = ReturnType<typeof seeded>;

/** A local seed for a practice round. */
export const localSeed = () => (Math.random() * 0x7fffffff) >>> 0;

/**
 * A fixed-step loop: `step(dt)` runs at `hz` (default 60) whatever the screen's rate, `draw()` once per frame. Returns stop().
 * A frame that comes after a long gap (a hidden tab, a slow phone) runs at most 5 steps, so nothing jumps.
 */
export function startLoop(step: (dt: number) => void, draw: () => void, hz = 60): () => void {
  if (typeof window === "undefined") return () => {};
  const dt = 1 / hz;
  let acc = 0, last = performance.now(), raf = 0, live = true;
  const frame = (t: number) => {
    if (!live) return;
    acc += Math.min(0.25, (t - last) / 1000); last = t;
    let n = 0;
    while (acc >= dt && n < 5) { step(dt); acc -= dt; n++; }
    if (n === 5) acc = 0;
    draw();
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { live = false; cancelAnimationFrame(raf); };
}

/**
 * Size a canvas to its box at the device's pixel ratio (capped at `maxDpr`, default 2) and return the context, scaled so drawing is in CSS pixels.
 * Call it on mount and when the box changes (a ResizeObserver). A game passes a lower `maxDpr` once perfGuard has stepped quality down.
 */
export function fitCanvas(canvas: HTMLCanvasElement, maxDpr = 2): { ctx: CanvasRenderingContext2D | null; w: number; h: number } {
  const dpr = Math.min(Math.max(1, maxDpr), typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);
  const r = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

/**
 * The pixels the frame's HUD takes from the top of a game's root: its resolved `padding-top` (`var(--hud-top)`, the HUD's height plus the
 * safe area). A game that draws on a canvas calls this on mount and on resize and keeps its play field below it. 0 for no element.
 */
export function topInset(el: Element | null): number {
  if (!el || typeof getComputedStyle === "undefined") return 0;
  const v = parseFloat(getComputedStyle(el).paddingTop);
  return Number.isFinite(v) ? v : 0;
}

/** The theme's colours, read from the CSS tokens — read at round start and again when the theme changes (`onThemeChange`). */
export type ThemeColors = {
  bg: string; card: string; fill: string; label: string; label2: string; separator: string;
  tint: string; green: string; orange: string; red: string; blue: string; violet: string; cyan: string; label3: string; fill2: string; onTint: string;
};
export function themeColors(el: Element | null = typeof document === "undefined" ? null : document.documentElement): ThemeColors {
  const cs = el ? getComputedStyle(el) : null;
  const v = (name: string, fallback: string) => (cs?.getPropertyValue(name).trim() || fallback);
  return {
    bg: v("--color-bg", "#000"), card: v("--color-card", "#1c1c1e"), fill: v("--color-fill", "#2c2c2e"),
    label: v("--color-label", "#fff"), label2: v("--color-label-2", "#aaa"), separator: v("--color-separator", "#333"),
    tint: v("--color-tint", "#30d158"), green: v("--color-green", "#30d158"), orange: v("--color-orange", "#ff9f0a"),
    red: v("--color-red", "#ff453a"), blue: v("--color-blue", "#0a84ff"), violet: v("--color-violet", "#bf5af2"),
    cyan: v("--color-cyan", "#64d2ff"), label3: v("--color-label-3", "#777"), fill2: v("--color-fill-2", "#3a3a3c"), onTint: v("--color-on-tint", "#000"),
  };
}
/** Calls back when the theme attributes on <html> change. Returns the unsubscribe. */
export function onThemeChange(cb: () => void): () => void {
  if (typeof MutationObserver === "undefined" || typeof document === "undefined") return () => {};
  const mo = new MutationObserver(() => cb());
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-palette", "class", "style"] });
  return () => mo.disconnect();
}

/* ───────── sound: a few blips of our own ───────── */

let actx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (actx) return actx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try { actx = new AC(); } catch { actx = null; }
  return actx;
}
let muted = false;
export const setSfxMuted = (m: boolean) => { muted = m; try { localStorage.setItem("df-corner-mute", m ? "1" : "0"); } catch { /* private mode */ } };
export const sfxMuted = () => { try { muted = localStorage.getItem("df-corner-mute") === "1"; } catch { /* ignore */ } return muted; };

/** One tone: `at` seconds after the tap, sliding to `to` when given. */
type Blip = { f: number; to?: number; ms: number; at?: number; type?: OscillatorType; gain?: number };
/** A china clink, two bells, a soft knock: struck notes with a quick attack and a long fall. */
const SOUNDS = {
  tap: [{ f: 2350, ms: 90, gain: 0.035 }, { f: 3710, ms: 60, gain: 0.018 }],
  good: [{ f: 1568, ms: 260, gain: 0.05 }, { f: 2637, ms: 200, gain: 0.022 }],
  great: [{ f: 1319, ms: 420, gain: 0.05 }, { f: 1568, ms: 420, gain: 0.05, at: 0.085 }, { f: 2093, ms: 420, gain: 0.05, at: 0.17 }],
  bad: [{ f: 190, to: 95, ms: 260, type: "triangle", gain: 0.11 }],
  click: [{ f: 240, to: 170, ms: 70, type: "triangle", gain: 0.05 }],
  end: [{ f: 1568, ms: 300, gain: 0.045 }, { f: 1319, ms: 300, gain: 0.045, at: 0.12 }, { f: 1047, ms: 480, gain: 0.05, at: 0.24 }],
} satisfies Record<string, Blip[]>;
export type SoundName = keyof typeof SOUNDS;

/** Play one of the sounds. Silent when muted, when sound is locked (no tap yet) or in a browser without WebAudio. */
export function sfx(name: SoundName) {
  if (muted) return;
  const c = audio();
  if (!c || c.state !== "running") { if (c && c.state === "suspended") void c.resume().catch(() => {}); return; }
  for (const b of SOUNDS[name] as Blip[]) {
    const t = c.currentTime + (b.at ?? 0), end = t + b.ms / 1000;
    const o = c.createOscillator(), g = c.createGain();
    o.type = b.type ?? "sine";
    o.frequency.setValueAtTime(b.f, t);
    if (b.to) o.frequency.exponentialRampToValueAtTime(b.to, end);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(b.gain ?? 0.05, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(end + 0.03);
  }
}

/** A short buzz on a phone (the kit's own `tap()` rule: coarse pointers only). */
export const buzz = (ms = 12) => {
  try { if (typeof navigator !== "undefined" && "vibrate" in navigator && matchMedia("(pointer: coarse)").matches) navigator.vibrate(ms); } catch { /* ignore */ }
};
