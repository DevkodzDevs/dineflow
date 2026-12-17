"use client";
/**
 * The Carrom table (T9) — the board, the coins, a shot's animation and the aiming. Reusable: one-device play (`Carrom.tsx`)
 * and the live mode (T10) both drive it with a `Match` and, for a shot being played, its frames from `simulate`.
 *
 * - The board is square and fills the largest square in its box. The static board (frame, surface, pockets, lines) is drawn
 *   once to an off-screen canvas and again only on resize or a theme change; each frame copies it and draws the coins.
 * - Colours come from the theme's tokens only: the coins' "white" and "black" are the lighter and darker of `--color-label`
 *   and `--color-bg`, so they read the same way in every theme.
 * - The loop runs only while a shot animates or the person aims; it stops on pause and unmount. Reduced motion jumps to the end.
 * - Input (mouse and touch, pointer events): press on your base line (not on the striker) and drag to move the striker; press
 *   on the striker and pull back to aim — the line shows where it goes, the ring how hard — and let go to shoot.
 * - No words on the canvas: every label is the parent's DOM.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BASE_X0, BASE_X1, BASE_Y, CENTER, COIN_R, MAX_SPEED, POCKETS, POCKET_R, SIZE, STRIKER, STRIKER_R,
  placeStriker, type Frame, type Shot,
} from "@/lib/corner/carromPhysics";
import type { Match } from "@/lib/corner/carromRules";
import { buzz, fitCanvas, onThemeChange, sfx, startLoop, themeColors } from "@/lib/corner/kit";

/** The wooden frame round the playing surface, in board units. */
const FRAME = 44;
const SPAN = SIZE + FRAME * 2;
/** A pull this long (board units) is a full-power shot. */
const PULL_MAX = 230;
const MIN_POWER = 0.06;

export type TableAnim = { key: number; frames: Frame[] };

export type CarromTableProps = {
  match: Match;
  /** The striker's x on the shooter's base line (controlled). */
  strikerX: number;
  onStrikerX?: (x: number) => void;
  /** The person on this device may place and shoot now. */
  interactive: boolean;
  /** Draw the board turned round (the top player's base line at the bottom). */
  flipped: boolean;
  paused?: boolean;
  /** A shot being played: its frames animate, then `onAnimDone(key)` is called once. */
  anim: TableAnim | null;
  onAnimDone?: (key: number) => void;
  onShot?: (shot: Shot) => void;
  className?: string;
};

/* ───────── colours ───────── */

type Pal = { light: string; dark: string; orange: string; red: string; blue: string; tint: string };

function luminance(c: string): number | null {
  const s = c.trim().toLowerCase();
  let r: number, g: number, b: number;
  if (s.startsWith("#")) {
    const h = s.slice(1);
    const full = h.length === 3 || h.length === 4 ? h.slice(0, 3).split("").map((d) => d + d).join("") : h.slice(0, 6);
    if (full.length !== 6) return null;
    r = parseInt(full.slice(0, 2), 16); g = parseInt(full.slice(2, 4), 16); b = parseInt(full.slice(4, 6), 16);
  } else {
    const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    if (!m) return null;
    r = Number(m[1]); g = Number(m[2]); b = Number(m[3]);
  }
  if (![r, g, b].every(Number.isFinite)) return null;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Which of the two tokens is the lighter: the white coins wear it, the black coins the other. */
function labelIsLight(label: string, bg: string): boolean {
  const a = luminance(label), b = luminance(bg);
  return a === null || b === null ? true : a >= b;
}

function readPalette(): Pal {
  const t = themeColors();
  const light = labelIsLight(t.label, t.bg);
  return { light: light ? t.label : t.bg, dark: light ? t.bg : t.label, orange: t.orange, red: t.red, blue: t.blue, tint: t.tint };
}

/** The CSS variables the white and black coins wear in the current theme — for the parent's DOM swatches. */
export function useCoinVars(): { white: string; black: string } {
  const [light, setLight] = useState(true);
  useEffect(() => {
    const read = () => { const t = themeColors(); setLight(labelIsLight(t.label, t.bg)); };
    read();
    return onThemeChange(read);
  }, []);
  return light
    ? { white: "var(--color-label)", black: "var(--color-bg)" }
    : { white: "var(--color-bg)", black: "var(--color-label)" };
}

/* ───────── drawing (board units: the transform maps them to the canvas) ───────── */

const TAU = Math.PI * 2;

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
}

function drawStatic(ctx: CanvasRenderingContext2D, p: Pal) {
  // the frame: the dark token warmed with orange
  ctx.fillStyle = p.dark; ctx.fillRect(-FRAME, -FRAME, SPAN, SPAN);
  ctx.globalAlpha = 0.32; ctx.fillStyle = p.orange; ctx.fillRect(-FRAME, -FRAME, SPAN, SPAN);
  // the surface: the light token warmed with orange
  ctx.globalAlpha = 1; ctx.fillStyle = p.light; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.globalAlpha = 0.2; ctx.fillStyle = p.orange; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.globalAlpha = 0.5; ctx.strokeStyle = p.dark; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, SIZE - 3, SIZE - 3);

  // pockets
  ctx.globalAlpha = 1; ctx.fillStyle = p.dark;
  for (const [x, y] of POCKETS) { circle(ctx, x, y, POCKET_R + 2); ctx.fill(); }
  ctx.globalAlpha = 0.35; ctx.strokeStyle = p.orange; ctx.lineWidth = 3;
  for (const [x, y] of POCKETS) { circle(ctx, x, y, POCKET_R + 2); ctx.stroke(); }

  // base lines: the two players' strong, the two sides' faint (the classic board's four)
  const line = (horizontal: boolean, at: number, alpha: number) => {
    ctx.globalAlpha = alpha; ctx.strokeStyle = p.dark; ctx.lineWidth = 2.5;
    const half = STRIKER_R + 3;
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(BASE_X0, at - half); ctx.lineTo(BASE_X1, at - half);
      ctx.moveTo(BASE_X0, at + half); ctx.lineTo(BASE_X1, at + half);
    } else {
      ctx.moveTo(at - half, BASE_X0); ctx.lineTo(at - half, BASE_X1);
      ctx.moveTo(at + half, BASE_X0); ctx.lineTo(at + half, BASE_X1);
    }
    ctx.stroke();
    for (const e of [BASE_X0, BASE_X1]) {
      const [cx, cy] = horizontal ? [e, at] : [at, e];
      circle(ctx, cx, cy, half); ctx.stroke();
      ctx.globalAlpha = alpha * 0.85; ctx.fillStyle = p.red; circle(ctx, cx, cy, half - 7); ctx.fill();
      ctx.globalAlpha = alpha;
    }
  };
  line(true, BASE_Y[0], 0.6); line(true, BASE_Y[1], 0.6);
  line(false, BASE_Y[1], 0.22); line(false, BASE_Y[0], 0.22);

  // the diagonal arrows towards each pocket (axis-aligned heads: the diagonals are at 45°)
  ctx.globalAlpha = 0.4; ctx.strokeStyle = p.dark; ctx.lineWidth = 2.5;
  for (const [px, py] of POCKETS) {
    const sx = px < CENTER ? 1 : -1, sy = py < CENTER ? 1 : -1;
    const ax = px + sx * 95, ay = py + sy * 95, bx = px + sx * 290, by = py + sy * 290;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
    ctx.moveTo(ax, ay); ctx.lineTo(ax + sx * 22, ay); ctx.moveTo(ax, ay); ctx.lineTo(ax, ay + sy * 22);
    ctx.stroke();
    circle(ctx, bx, by, 9); ctx.stroke();
  }

  // the centre: two rings and the queen's spot
  ctx.globalAlpha = 0.45; ctx.lineWidth = 2.5; circle(ctx, CENTER, CENTER, 96); ctx.stroke();
  ctx.globalAlpha = 0.25; ctx.lineWidth = 1.5; circle(ctx, CENTER, CENTER, 106); ctx.stroke();
  ctx.globalAlpha = 0.6; ctx.strokeStyle = p.red; ctx.lineWidth = 2; circle(ctx, CENTER, CENTER, COIN_R + 4); ctx.stroke();
  ctx.globalAlpha = 1;
}

type BodyKind = "white" | "black" | "queen" | "striker";

function drawBody(ctx: CanvasRenderingContext2D, p: Pal, kind: BodyKind, x: number, y: number) {
  const r = kind === "striker" ? STRIKER_R : COIN_R;
  const fill = kind === "white" ? p.light : kind === "black" ? p.dark : kind === "queen" ? p.red : p.blue;
  const rim = kind === "white" ? p.dark : p.light;
  ctx.globalAlpha = 1; ctx.fillStyle = fill; circle(ctx, x, y, r); ctx.fill();
  ctx.globalAlpha = kind === "white" ? 0.6 : 0.4; ctx.strokeStyle = kind === "queen" ? p.dark : rim; ctx.lineWidth = 2.5;
  circle(ctx, x, y, r - 1.25); ctx.stroke();
  ctx.globalAlpha = 0.3; ctx.lineWidth = 1.5; circle(ctx, x, y, r * 0.55); ctx.stroke();
  ctx.globalAlpha = 1;
}

const KINDS = (m: Match): BodyKind[] => [...m.board.coins.map((c) => c.kind), "striker"];

/* ───────── the component ───────── */

type Aim = { mode: "aim" | "place"; id: number; px: number; py: number };

export function CarromTable(props: CarromTableProps) {
  const { match, strikerX, interactive, flipped, paused = false, anim, className } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const staticRef = useRef<HTMLCanvasElement | null>(null);
  const palRef = useRef<Pal | null>(null);
  const [side, setSide] = useState(0);

  // the latest props, for the loop and the handlers (which outlive a render)
  const live = useRef(props);
  useEffect(() => { live.current = props; });

  const animRef = useRef<{ key: number; frames: Frame[]; idx: number } | null>(null);
  const doneKeys = useRef(new Set<number>());
  const aimRef = useRef<Aim | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const scale = side / SPAN;

  /* the static board, at the current size and colours */
  const renderStatic = useCallback(() => {
    if (!side || typeof document === "undefined") return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = staticRef.current ?? document.createElement("canvas");
    staticRef.current = c;
    c.width = Math.round(side * dpr); c.height = Math.round(side * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const pal = palRef.current ?? readPalette();
    palRef.current = pal;
    const k = (side / SPAN) * dpr;
    ctx.setTransform(k, 0, 0, k, FRAME * k, FRAME * k);
    drawStatic(ctx, pal);
  }, [side]);

  /* one frame: the static board, the bodies, the aim */
  const draw = useCallback(() => {
    const canvas = canvasRef.current, bg = staticRef.current, pal = palRef.current;
    if (!canvas || !bg || !pal || !side) return;
    const { ctx } = fitCanvas(canvas);
    if (!ctx) return;
    const P = live.current;
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(bg, 0, 0, side, side);
    ctx.save();
    const k = side / SPAN;
    ctx.translate(FRAME * k, FRAME * k); ctx.scale(k, k);
    if (P.flipped) { ctx.translate(SIZE, SIZE); ctx.scale(-1, -1); }

    const kinds = KINDS(P.match);
    const a = animRef.current;
    let sx = P.strikerX, sy = BASE_Y[P.match.turn], strikerOn = P.match.winner === null;
    if (a) {
      const f = a.frames[Math.min(a.idx, a.frames.length - 1)];
      for (let i = 0; i < STRIKER; i++) if (f[i * 3 + 2]) drawBody(ctx, pal, kinds[i], f[i * 3], f[i * 3 + 1]);
      sx = f[STRIKER * 3]; sy = f[STRIKER * 3 + 1]; strikerOn = f[STRIKER * 3 + 2] === 1;
    } else {
      P.match.board.coins.forEach((c) => { if (!c.in) drawBody(ctx, pal, c.kind, c.x, c.y); });
    }
    if (strikerOn) {
      if (!a && P.interactive) {
        ctx.globalAlpha = 0.55; ctx.strokeStyle = pal.tint; ctx.lineWidth = 3; ctx.setLineDash([8, 7]);
        circle(ctx, sx, sy, STRIKER_R + 7); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
      drawBody(ctx, pal, "striker", sx, sy);
    }

    const aim = aimRef.current;
    if (!a && aim?.mode === "aim") {
      const dx = sx - aim.px, dy = sy - aim.py, d = Math.sqrt(dx * dx + dy * dy);
      const power = Math.min(1, d / PULL_MAX);
      // the pull, back to the finger
      ctx.globalAlpha = 0.35; ctx.strokeStyle = pal.dark; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(aim.px, aim.py); ctx.stroke();
      if (d > 1) {
        const ux = dx / d, uy = dy / d, len = STRIKER_R + 70 + 430 * power;
        ctx.globalAlpha = power >= MIN_POWER ? 0.85 : 0.3; ctx.strokeStyle = pal.dark; ctx.lineWidth = 3.5; ctx.setLineDash([14, 10]);
        ctx.beginPath(); ctx.moveTo(sx + ux * (STRIKER_R + 6), sy + uy * (STRIKER_R + 6)); ctx.lineTo(sx + ux * len, sy + uy * len); ctx.stroke();
        ctx.setLineDash([]);
      }
      // the power ring
      ctx.globalAlpha = 0.18; ctx.strokeStyle = pal.dark; ctx.lineWidth = 7; circle(ctx, sx, sy, STRIKER_R + 15); ctx.stroke();
      ctx.globalAlpha = 1; ctx.strokeStyle = power > 0.85 ? pal.red : pal.orange;
      ctx.beginPath(); ctx.arc(sx, sy, STRIKER_R + 15, -Math.PI / 2, -Math.PI / 2 + TAU * power); ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }, [side]);

  const stopLoop = useCallback(() => { stopRef.current?.(); stopRef.current = null; }, []);

  const finishAnim = useCallback(() => {
    const a = animRef.current;
    if (!a) return;
    animRef.current = null;
    if (!aimRef.current) stopLoop();
    draw();
    if (!doneKeys.current.has(a.key)) { doneKeys.current.add(a.key); live.current.onAnimDone?.(a.key); }
  }, [draw, stopLoop]);

  const step = useCallback(() => {
    const a = animRef.current;
    if (!a || live.current.paused) return;
    const prev = a.frames[a.idx];
    a.idx++;
    const f = a.frames[a.idx];
    if (prev && f) {
      for (let i = 0; i <= STRIKER; i++) {
        if (prev[i * 3 + 2] === 1 && f[i * 3 + 2] === 0) { sfx(i === STRIKER ? "bad" : "good"); buzz(i === STRIKER ? 30 : 12); }
      }
    }
    if (a.idx >= a.frames.length - 1) finishAnim();
  }, [finishAnim]);

  // the running loop calls through these, so a resize mid-shot draws at the new size
  const stepRef = useRef(step);
  const drawRef = useRef(draw);
  useEffect(() => { stepRef.current = step; drawRef.current = draw; }, [step, draw]);

  const ensureLoop = useCallback(() => {
    if (stopRef.current || live.current.paused) return;
    if (!animRef.current && !aimRef.current) return;
    stopRef.current = startLoop(() => stepRef.current(), () => drawRef.current(), 60);
  }, []);

  /* size: the largest square in the box */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSide(Math.max(0, Math.floor(Math.min(r.width, r.height))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* the static board on resize; colours again on a theme change */
  useEffect(() => { renderStatic(); draw(); }, [renderStatic, draw]);
  useEffect(() => onThemeChange(() => { palRef.current = readPalette(); renderStatic(); draw(); }), [renderStatic, draw]);

  /* a redraw whenever what is shown changes */
  useEffect(() => { draw(); }, [draw, match, strikerX, interactive, flipped]);

  /* a new shot to play */
  const animKey = anim?.key ?? null;
  useEffect(() => {
    if (!anim || doneKeys.current.has(anim.key)) return;
    const fresh = animRef.current?.key !== anim.key;
    if (fresh) { aimRef.current = null; animRef.current = { key: anim.key, frames: anim.frames, idx: 0 }; }
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || anim.frames.length < 2) {
      // no motion: show where everything came to rest, a beat later
      const last = anim.frames[anim.frames.length - 1], first = anim.frames[0];
      if (fresh && last && first && [...Array(STRIKER + 1).keys()].some((i) => first[i * 3 + 2] === 1 && last[i * 3 + 2] === 0)) sfx("good");
      if (animRef.current) animRef.current.idx = anim.frames.length - 1;
      draw();
      const t = setTimeout(finishAnim, 250);
      return () => clearTimeout(t);
    }
    ensureLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new shot is a new key; the frames come with it
  }, [animKey]);

  /* pause: stop the loop and drop an aim; resume: carry on with the shot */
  useEffect(() => {
    if (paused) { aimRef.current = null; stopLoop(); draw(); }
    else ensureLoop();
  }, [paused, stopLoop, ensureLoop, draw]);

  /* not ours to shoot any more: drop the aim */
  useEffect(() => { if (!interactive) { aimRef.current = null; if (!animRef.current) stopLoop(); draw(); } }, [interactive, stopLoop, draw]);

  useEffect(() => () => { stopRef.current?.(); stopRef.current = null; }, []);

  /* ───────── input ───────── */

  const toBoard = (e: React.PointerEvent): [number, number] => {
    const r = canvasRef.current!.getBoundingClientRect();
    const k = r.width / SPAN || 1;
    let x = (e.clientX - r.left) / k - FRAME, y = (e.clientY - r.top) / k - FRAME;
    if (live.current.flipped) { x = SIZE - x; y = SIZE - y; }
    return [x, y];
  };

  const canPlay = () => { const P = live.current; return P.interactive && !P.paused && !animRef.current && P.match.winner === null; };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canPlay() || aimRef.current) return;
    const P = live.current;
    const [x, y] = toBoard(e);
    const by = BASE_Y[P.match.turn];
    const k = scale || 1;
    const hitR = Math.max(STRIKER_R * 2.4, 26 / k);   // a ≥ 44 px target round the striker
    const dx = x - P.strikerX, dy = y - by;
    if (dx * dx + dy * dy <= hitR * hitR) {
      aimRef.current = { mode: "aim", id: e.pointerId, px: x, py: y };
    } else if (Math.abs(y - by) <= Math.max(48, 26 / k) && x >= BASE_X0 - 60 && x <= BASE_X1 + 60) {
      aimRef.current = { mode: "place", id: e.pointerId, px: x, py: y };
      P.onStrikerX?.(placeStriker(P.match.board, P.match.turn, x));
      sfx("tap");
    } else return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    ensureLoop();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const a = aimRef.current;
    if (!a || a.id !== e.pointerId) return;
    const [x, y] = toBoard(e);
    a.px = x; a.py = y;
    if (a.mode === "place") {
      const P = live.current;
      const nx = placeStriker(P.match.board, P.match.turn, x);
      if (nx !== P.strikerX) P.onStrikerX?.(nx);
    }
  };

  const endPointer = (e: React.PointerEvent<HTMLCanvasElement>, cancel: boolean) => {
    const a = aimRef.current;
    if (!a || a.id !== e.pointerId) return;
    aimRef.current = null;
    if (!animRef.current) stopLoop();
    const P = live.current;
    if (a.mode === "aim" && !cancel && canPlay()) {
      const by = BASE_Y[P.match.turn];
      const dx = P.strikerX - a.px, dy = by - a.py, d = Math.sqrt(dx * dx + dy * dy);
      const power = Math.min(1, d / PULL_MAX);
      if (d > 1 && power >= MIN_POWER) {
        const sp = power * MAX_SPEED;
        sfx("click"); buzz(15);
        P.onShot?.({ p: P.match.turn, x: P.strikerX, vx: Math.round((dx / d) * sp), vy: Math.round((dy / d) * sp) });
      }
    }
    draw();
  };

  return (
    <div ref={wrapRef} className={`relative w-full h-full min-w-0 min-h-0 grid place-items-center ${className ?? ""}`} data-carrom-table>
      <canvas
        ref={canvasRef}
        style={{ width: side, height: side, touchAction: "none" }}
        className="block select-none"
        role="img"
        aria-label="Carrom board. Drag along your base line to move the striker; press on the striker, pull back to aim and let go to shoot."
        data-flipped={flipped ? "1" : "0"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, false)}
        onPointerCancel={(e) => endPointer(e, true)}
        onLostPointerCapture={(e) => endPointer(e, true)}
      />
    </div>
  );
}

export default CarromTable;
