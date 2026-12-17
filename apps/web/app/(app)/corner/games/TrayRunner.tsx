"use client";

/**
 * Tray Runner (Staff corner) — a waiter carries a loaded tray across a busy floor. Canvas 2D for the floor, DOM for every word.
 * Rules live in `lib/corner/trayRunner.ts`; this file is the picture, the input and the loop.
 *
 * Swipe or tap the left/right third to change lane · tap the middle (or swipe up) to step over a spill · press and hold to steady.
 * Keys: ←/→ lanes, Space/↑ step over, hold Shift/↓ to steady.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { buzz, fitCanvas, onThemeChange, sfx, startLoop, themeColors, type GameProps, type ThemeColors } from "@/lib/corner/kit";
import {
  JUMP_S, MAX_DROPS, RUN_CAP_S, createSpawner, newRun, reportScore, runStats, step,
  type Obstacle, type RunState, type StepEvent,
} from "@/lib/corner/trayRunner";

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; c: "cyan" | "tint" | "orange" | "label2" };
type Queue = { moves: (-1 | 1)[]; jumps: number; ptr: boolean; key: boolean; btn: boolean };

const D0 = 9;                 // perspective: metres for the floor to shrink to half size
const AHEAD = 70;             // metres of floor drawn
const laneWidth = (w: number) => Math.min(w * 0.27, 170);

export default function TrayRunner(props: GameProps) {
  const propsRef = useRef(props);
  useEffect(() => { propsRef.current = props; });

  const [game] = useState(() => ({ run: newRun(props.seed), sp: createSpawner(props.seed) }));
  const run: RunState = game.run;

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const metresEl = useRef<HTMLSpanElement>(null);
  const pickupsEl = useRef<HTMLSpanElement>(null);
  const meterEl = useRef<HTMLDivElement>(null);
  const colorsRef = useRef<ThemeColors | null>(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const reduceRef = useRef(false);
  const parts = useRef<Particle[]>([]);
  const shake = useRef(0);
  const q = useRef<Queue>({ moves: [], jumps: 0, ptr: false, key: false, btn: false });
  const endedRef = useRef(false);
  const lastScore = useRef({ v: -1, at: 0 });
  const hudAt = useRef(0);
  const blockedRef = useRef(false);

  const [drops, setDrops] = useState(0);
  const [lane, setLane] = useState<number>(1);
  const [ended, setEnded] = useState(false);
  const [hint, setHint] = useState(true);
  const [toast, setToast] = useState<{ n: number; text: string } | null>(null);
  const [say, setSay] = useState("");

  blockedRef.current = props.paused || props.timeUp || ended;

  const finish = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    setEnded(true);
    q.current.ptr = false; q.current.key = false; q.current.btn = false;
    sfx("end");
    propsRef.current.onEnd({ score: reportScore(run), stats: runStats(run) });
  }, [run]);

  /* ───────── drawing ───────── */

  const draw = useCallback(() => {
    const ctx = ctxRef.current, c = colorsRef.current;
    const { w, h } = sizeRef.current;
    if (!ctx || !c || w < 2) return;
    const rm = reduceRef.current;
    const LW = laneWidth(w), horizon = h * 0.14, near = h * 0.8;
    const P = (lf: number, d: number) => {
      const s = 1 / (1 + Math.max(d, -5) / D0);
      return { x: w / 2 + lf * LW * s, y: horizon + (near - horizon) * s, s };
    };
    const quad = (lf0: number, lf1: number, d0: number, d1: number) => {
      const a = P(lf0, d0), b = P(lf1, d0), cc = P(lf1, d1), dd = P(lf0, d1);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(cc.x, cc.y); ctx.lineTo(dd.x, dd.y); ctx.closePath();
    };
    const col = (k: Particle["c"]) => (k === "cyan" ? c.cyan : k === "tint" ? c.tint : k === "orange" ? c.orange : c.label2);
    const sh = rm ? 0 : shake.current;

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, h);
    if (sh > 0) ctx.translate((Math.sin(run.t * 90) * sh) * 6, (Math.cos(run.t * 70) * sh) * 4);

    // floor: scrolling bands of tile, lane lines
    const band = 4, k0 = Math.floor(run.metres / band);
    for (let i = 0; i < Math.ceil((AHEAD + 6) / band); i++) {
      const d0 = (k0 + i) * band - run.metres, d1 = d0 + band;
      ctx.fillStyle = (k0 + i) % 2 ? c.card : c.fill;
      quad(-1.55, 1.55, Math.max(d0, -5), Math.min(d1, AHEAD)); ctx.fill();
    }
    ctx.strokeStyle = c.separator;
    for (const lf of [-1.55, -0.5, 0.5, 1.55]) {
      const a = P(lf, -5), b = P(lf, AHEAD);
      ctx.lineWidth = lf === -0.5 || lf === 0.5 ? 1.5 : 3;
      ctx.globalAlpha = lf === -0.5 || lf === 0.5 ? 0.7 : 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // things on the floor, far to near
    const list = game.sp.all.filter((o) => !run.done.has(o.id) && o.at + o.len - run.metres > -3 && o.at - run.metres < AHEAD);
    list.sort((a, b) => b.at - a.at);
    const drawObj = (o: Obstacle) => {
      const d = o.at - run.metres;
      const sway = o.kind === "colleague" ? Math.sin(run.t * 2.4 + o.id) * 0.18 : 0;
      const p = P(o.lane - 1 + sway, d);
      const u = LW * p.s * 0.5;
      ctx.save();
      if (o.kind === "spill") {
        ctx.globalAlpha = 0.65; ctx.fillStyle = c.cyan;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, u * 0.85, u * 0.3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.5; ctx.strokeStyle = c.label; ctx.lineWidth = Math.max(1, u * 0.05);
        ctx.beginPath(); ctx.ellipse(p.x - u * 0.2, p.y - u * 0.04, u * 0.35, u * 0.1, 0, 0, Math.PI * 2); ctx.stroke();
      } else if (o.kind === "chair") {
        ctx.translate(p.x, p.y); ctx.rotate(0.22);
        ctx.fillStyle = c.violet; ctx.strokeStyle = c.separator; ctx.lineWidth = Math.max(1, u * 0.06);
        ctx.fillRect(-u * 0.5, -u * 1.15, u, u * 0.7); ctx.strokeRect(-u * 0.5, -u * 1.15, u, u * 0.7); // back
        ctx.fillRect(-u * 0.5, -u * 0.5, u, u * 0.3); ctx.strokeRect(-u * 0.5, -u * 0.5, u, u * 0.3);   // seat
        ctx.strokeStyle = c.violet; ctx.lineWidth = Math.max(2, u * 0.1);
        for (const sx of [-0.4, 0.4]) { ctx.beginPath(); ctx.moveTo(sx * u, -u * 0.2); ctx.lineTo(sx * u, 0); ctx.stroke(); }
      } else if (o.kind === "colleague") {
        const stride = Math.sin(run.t * 9 + o.id) * u * 0.12;
        ctx.fillStyle = c.label2;
        ctx.fillRect(p.x - u * 0.3 + stride, p.y - u * 0.5, u * 0.22, u * 0.5);
        ctx.fillRect(p.x + u * 0.08 - stride, p.y - u * 0.5, u * 0.22, u * 0.5);
        ctx.fillStyle = c.blue; ctx.beginPath(); ctx.roundRect(p.x - u * 0.4, p.y - u * 1.5, u * 0.8, u * 1.05, u * 0.2); ctx.fill();
        ctx.fillStyle = c.label2; ctx.beginPath(); ctx.arc(p.x, p.y - u * 1.75, u * 0.28, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c.label3; ctx.beginPath(); ctx.ellipse(p.x + u * 0.55, p.y - u * 1.05, u * 0.32, u * 0.1, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        const pulse = rm ? 0.5 : 0.5 + 0.5 * Math.sin(run.t * 6 + o.id);
        ctx.fillStyle = c.green; ctx.beginPath(); ctx.roundRect(p.x - u * 0.38, p.y - u * 1.25, u * 0.76, u * 0.95, u * 0.2); ctx.fill();
        ctx.fillStyle = c.label2; ctx.beginPath(); ctx.arc(p.x, p.y - u * 1.5, u * 0.26, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = c.green; ctx.lineWidth = Math.max(2, u * 0.14); ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(p.x + u * 0.3, p.y - u * 1.1); ctx.lineTo(p.x + u * 0.55, p.y - u * 2.1); ctx.stroke();
        ctx.fillStyle = c.orange; ctx.beginPath(); ctx.arc(p.x + u * 0.57, p.y - u * 2.2, u * 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.35 + 0.5 * pulse; ctx.strokeStyle = c.tint; ctx.lineWidth = Math.max(1.5, u * 0.07);
        ctx.beginPath(); ctx.arc(p.x + u * 0.57, p.y - u * 2.2, u * (0.38 + 0.12 * pulse), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    };
    for (const o of list) if (o.at - run.metres >= 0) drawObj(o);

    // the waiter, from behind
    {
      const p = P(run.laneF - 1, 0);
      const u = LW * 0.5;
      const lift = run.air > 0 ? Math.sin((Math.PI * (JUMP_S - run.air)) / JUMP_S) * u * 0.9 : 0;
      const blink = run.recover > 0 && !rm && Math.floor(run.t * 12) % 2 === 0;
      ctx.save();
      ctx.globalAlpha = blink ? 0.45 : 1;
      ctx.fillStyle = c.separator; // shadow stays on the floor
      ctx.globalAlpha *= 0.8;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, u * 0.55, u * 0.16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = blink ? 0.45 : 1;
      const stride = Math.sin(run.metres * 1.6) * u * 0.14 * (run.air > 0 ? 0 : 1);
      const y = p.y - lift;
      ctx.fillStyle = c.label2;
      ctx.fillRect(p.x - u * 0.3 + stride, y - u * 0.55, u * 0.24, u * 0.55);
      ctx.fillRect(p.x + u * 0.06 - stride, y - u * 0.55, u * 0.24, u * 0.55);
      ctx.fillStyle = c.tint; ctx.beginPath(); ctx.roundRect(p.x - u * 0.42, y - u * 1.6, u * 0.84, u * 1.12, u * 0.22); ctx.fill();
      ctx.fillStyle = c.label; ctx.beginPath(); ctx.arc(p.x, y - u * 1.88, u * 0.3, 0, Math.PI * 2); ctx.fill();
      // arms to the tray
      const lean = run.balance * (rm ? 0.25 : 0.5);
      const ty = y - u * 1.75 - u * 0.5;
      ctx.strokeStyle = c.tint; ctx.lineWidth = Math.max(3, u * 0.16); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(p.x - u * 0.4, y - u * 1.4); ctx.lineTo(p.x - u * 0.7, ty + u * 0.1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x + u * 0.4, y - u * 1.4); ctx.lineTo(p.x + u * 0.7, ty + u * 0.1); ctx.stroke();
      // the tray tilts with the balance
      ctx.translate(p.x, ty); ctx.rotate(lean);
      ctx.fillStyle = c.label3; ctx.beginPath(); ctx.ellipse(0, 0, u * 0.95, u * 0.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = c.label2; ctx.lineWidth = Math.max(1, u * 0.05); ctx.stroke();
      const glasses = Math.max(0, MAX_DROPS - run.drops);
      for (let g = 0; g < glasses; g++) {
        const gx = (g - (glasses - 1) / 2) * u * 0.55 + run.balance * u * 0.12;
        ctx.fillStyle = g % 2 ? c.cyan : c.orange;
        ctx.fillRect(gx - u * 0.13, -u * 0.62, u * 0.26, u * 0.6);
        ctx.fillStyle = c.label; ctx.globalAlpha = 0.5;
        ctx.fillRect(gx - u * 0.13, -u * 0.62, u * 0.26, u * 0.08);
        ctx.globalAlpha = blink ? 0.45 : 1;
      }
      ctx.restore();
      if (run.holding) {
        ctx.save(); ctx.strokeStyle = c.tint; ctx.globalAlpha = 0.8; ctx.lineWidth = Math.max(2, u * 0.08);
        ctx.setLineDash([u * 0.2, u * 0.16]);
        ctx.beginPath(); ctx.ellipse(p.x, y - u * 1.1, u * 1.15, u * 1.55, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
    }

    for (const o of list) if (o.at - run.metres < 0) drawObj(o);

    // splashes
    for (const pt of parts.current) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.max);
      ctx.fillStyle = col(pt.c);
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // DOM readouts (no React render per frame)
    const m = meterEl.current;
    if (m) {
      m.style.transform = `translateX(${(run.balance * 50).toFixed(1)}%)`;
      m.dataset.warn = Math.abs(run.balance) > 0.7 ? "1" : "0";
    }
    if (run.t - hudAt.current > 0.1 || run.t < hudAt.current) {
      hudAt.current = run.t;
      if (metresEl.current) metresEl.current.textContent = String(Math.floor(run.metres));
      if (pickupsEl.current) pickupsEl.current.textContent = String(run.pickups);
      rootRef.current?.setAttribute("data-metres", String(Math.floor(run.metres)));
    }
  }, [game, run]);

  /* ───────── the step ───────── */

  const spawnSplash = useCallback((kind: "drop" | "pickup" | "bump") => {
    if (reduceRef.current) return;
    const { w, h } = sizeRef.current;
    const u = laneWidth(w) * 0.5;
    const p = { x: w / 2 + (run.laneF - 1) * laneWidth(w), y: h * 0.8 - u * 2.2 };
    const n = kind === "drop" ? 18 : 8;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (run.rnd() - 0.5) * 2.4, sp = (kind === "drop" ? 120 : 80) + run.rnd() * 160;
      parts.current.push({
        x: p.x + (run.rnd() - 0.5) * u, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.7, max: 0.7, r: 2 + run.rnd() * 3,
        c: kind === "drop" ? (i % 3 === 0 ? "orange" : "cyan") : kind === "pickup" ? "tint" : "label2",
      });
    }
  }, [run]);

  const onEvents = useCallback((evs: StepEvent[]) => {
    for (const e of evs) {
      if (e.type === "lane") { sfx("click"); setLane(run.lane); }
      else if (e.type === "jump") sfx("tap");
      else if (e.type === "pickup") {
        sfx("good"); buzz(10); spawnSplash("pickup");
        setToast({ n: e.n, text: `Table ${((e.id * 7 + e.n) % 14) + 1} wants water` });
        setSay(`Pickup, ${e.n} so far`);
      } else if (e.type === "bump") { sfx("hit"); buzz(15); shake.current = 1; spawnSplash("bump"); }
      else if (e.type === "drop") { sfx("bad"); buzz(40); shake.current = 1; spawnSplash("drop"); setDrops(e.drops); setSay(`Tray dropped, ${e.drops} of ${MAX_DROPS}`); }
    }
  }, [run, spawnSplash]);

  const tick = useCallback((dt: number) => {
    if (endedRef.current) return;
    const k = q.current;
    const move = k.moves.shift() ?? 0;
    const jump = k.jumps > 0;
    if (jump) k.jumps--;
    const evs = step(run, { move, jump, hold: k.ptr || k.key || k.btn }, dt, game.sp.upTo(run.metres + AHEAD + 10));
    if (evs.length) onEvents(evs);
    // splashes + shake
    shake.current = Math.max(0, shake.current - dt * 4);
    const ps = parts.current;
    for (let i = ps.length - 1; i >= 0; i--) {
      const pt = ps[i];
      pt.life -= dt; pt.vy += 520 * dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      if (pt.life <= 0) ps.splice(i, 1);
    }
    // score for the frame's header: when it changes, at most four times a second (at once on a pickup)
    const sc = reportScore(run), ls = lastScore.current;
    if (sc !== ls.v && (evs.some((e) => e.type === "pickup") || run.t - ls.at > 0.25)) {
      ls.v = sc; ls.at = run.t; propsRef.current.onScore(sc);
    }
    if (run.over || run.t >= Math.min(propsRef.current.allowS, RUN_CAP_S)) { propsRef.current.onScore(sc); finish(); }
  }, [run, game, onEvents, finish]);

  /* ───────── mount: size, theme, motion preference ───────── */

  useEffect(() => {
    const canvas = canvasRef.current, root = rootRef.current;
    if (!canvas || !root) return;
    colorsRef.current = themeColors();
    reduceRef.current = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fit = () => {
      const f = fitCanvas(canvas);
      ctxRef.current = f.ctx; sizeRef.current = { w: f.w, h: f.h };
      draw();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(root);
    const off = onThemeChange(() => { colorsRef.current = themeColors(); draw(); });
    const mq = typeof matchMedia !== "undefined" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    const onMq = () => { reduceRef.current = !!mq?.matches; };
    mq?.addEventListener?.("change", onMq);
    return () => { ro.disconnect(); off(); mq?.removeEventListener?.("change", onMq); };
  }, [draw]);

  /* ───────── the loop: only while playing ───────── */

  useEffect(() => {
    if (props.paused || props.timeUp || ended) { draw(); return; }
    const stop = startLoop(tick, draw);
    return stop;
  }, [props.paused, props.timeUp, ended, tick, draw]);

  // paused → let go of any held steady so it does not stick
  useEffect(() => {
    if (props.paused) { q.current.ptr = false; q.current.key = false; q.current.btn = false; q.current.moves.length = 0; q.current.jumps = 0; }
  }, [props.paused]);

  useEffect(() => {
    if (props.timeUp) {
      propsRef.current.onScore(reportScore(run));
      finish();
    }
  }, [props.timeUp, run, finish]);

  useEffect(() => { const t = window.setTimeout(() => setHint(false), 6000); return () => window.clearTimeout(t); }, []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 1100);
    return () => window.clearTimeout(t);
  }, [toast]);

  /* ───────── input: keys ───────── */

  useEffect(() => {
    const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable); };
    const down = (e: KeyboardEvent) => {
      if (blockedRef.current || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k === "ArrowLeft" || k === "a" || k === "A") { if (!e.repeat) q.current.moves.push(-1); e.preventDefault(); }
      else if (k === "ArrowRight" || k === "d" || k === "D") { if (!e.repeat) q.current.moves.push(1); e.preventDefault(); }
      else if (k === "ArrowUp" || k === " " || k === "w" || k === "W") { if (!e.repeat) q.current.jumps = 1; setHint(false); e.preventDefault(); }
      else if (k === "Shift" || k === "ArrowDown" || k === "s" || k === "S") { q.current.key = true; e.preventDefault(); }
      if (q.current.moves.length > 3) q.current.moves.length = 3;
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === "Shift" || k === "ArrowDown" || k === "s" || k === "S") q.current.key = false;
    };
    const blur = () => { q.current.key = false; q.current.ptr = false; q.current.btn = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  /* ───────── input: pointer ───────── */

  const gesture = useRef<{ id: number; x0: number; y0: number; swiped: boolean; held: boolean; timer: number } | null>(null);
  const SWIPE = 30;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (blockedRef.current || gesture.current) return;
    const g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, swiped: false, held: false, timer: 0 };
    g.timer = window.setTimeout(() => { if (gesture.current === g && !g.swiped) { g.held = true; q.current.ptr = true; setHint(false); } }, 250);
    gesture.current = g;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId || blockedRef.current) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (Math.abs(dx) >= SWIPE && Math.abs(dx) > Math.abs(dy)) {
      q.current.moves.push(dx < 0 ? -1 : 1); if (q.current.moves.length > 3) q.current.moves.length = 3;
      g.swiped = true; window.clearTimeout(g.timer); g.x0 = e.clientX; g.y0 = e.clientY; setHint(false);
    } else if (dy <= -SWIPE * 1.2 && Math.abs(dy) > Math.abs(dx)) {
      q.current.jumps = 1; g.swiped = true; window.clearTimeout(g.timer); g.x0 = e.clientX; g.y0 = e.clientY; setHint(false);
    }
  };
  const endGesture = (e: React.PointerEvent<HTMLDivElement>, tap: boolean) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    window.clearTimeout(g.timer);
    gesture.current = null;
    if (g.held) q.current.ptr = false;
    else if (tap && !g.swiped && !blockedRef.current) {
      const r = e.currentTarget.getBoundingClientRect();
      const f = (e.clientX - r.left) / Math.max(1, r.width);
      if (f < 1 / 3) q.current.moves.push(-1);
      else if (f > 2 / 3) q.current.moves.push(1);
      else q.current.jumps = 1;
      setHint(false);
    }
  };

  const holdBtn = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (blockedRef.current) return;
      q.current.btn = true; setHint(false);
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => { e.stopPropagation(); q.current.btn = false; },
    onPointerCancel: () => { q.current.btn = false; },
    onLostPointerCapture: () => { q.current.btn = false; },
  };

  return (
    <div
      ref={rootRef}
      data-game-root="tray_runner"
      data-metres="0"
      data-drops={drops}
      data-lane={lane}
      tabIndex={0}
      role="application"
      aria-label="Tray Runner. Left and right arrows change lane, space steps over a spill, hold shift to steady the tray."
      className="relative h-full min-h-[320px] w-full touch-none select-none overflow-hidden rounded-[inherit] bg-[var(--color-bg)] outline-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endGesture(e, true)}
      onPointerCancel={(e) => endGesture(e, false)}
    >
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />

      {/* score strip */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 text-[var(--color-label)]">
        <div className="flex items-baseline gap-4" translate="no">
          <span className="text-2xl font-bold tabular-nums"><span ref={metresEl}>0</span><span className="ml-1 text-sm font-medium text-[var(--color-label-2)]">m</span></span>
          <span className="text-sm font-semibold tabular-nums text-[var(--color-label-2)]">
            <span aria-hidden className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-[var(--color-orange)]" /><span ref={pickupsEl}>0</span>
          </span>
        </div>
        <div className="flex items-center gap-1.5" role="img" aria-label={`${MAX_DROPS - drops} of ${MAX_DROPS} glasses left`}>
          {Array.from({ length: MAX_DROPS }, (_, i) => (
            <span
              key={i}
              className="inline-block h-5 w-3 rounded-[3px] border"
              style={{
                background: i < MAX_DROPS - drops ? "var(--color-cyan)" : "transparent",
                borderColor: i < MAX_DROPS - drops ? "var(--color-cyan)" : "var(--color-label-3)",
                opacity: i < MAX_DROPS - drops ? 1 : 0.5,
              }}
            />
          ))}
        </div>
      </div>

      {toast && (
        <div key={toast.n} className="pointer-events-none absolute inset-x-0 top-14 flex justify-center" aria-hidden>
          <span className="rounded-full bg-[var(--color-card)] px-3 py-1.5 text-sm font-semibold text-[var(--color-label)] shadow-sm ring-1 ring-[var(--color-separator)]">
            <span translate="no" className="text-[var(--color-tint)]">+25</span> · {toast.text}
          </span>
        </div>
      )}

      {hint && !ended && (
        <div className="pointer-events-none absolute inset-x-4 top-1/3 flex justify-center">
          <p className="max-w-xs rounded-2xl bg-[var(--color-card)] px-4 py-3 text-center text-sm leading-snug text-[var(--color-label)] ring-1 ring-[var(--color-separator)]">
            Swipe or tap the sides to change lane. Tap the middle to step over a spill. Hold to steady the tray.
          </p>
        </div>
      )}

      {/* balance meter + steady */}
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3">
        <div className="pointer-events-none min-w-0 flex-1" aria-hidden>
          <div className="relative mx-auto h-3 w-full max-w-[320px] overflow-hidden rounded-full bg-[var(--color-fill-2)]">
            <div className="absolute inset-y-0 left-1/2 w-px bg-[var(--color-label-3)]" />
            <div className="absolute inset-y-0 left-1/2 w-0">
              <div
                ref={meterEl}
                data-warn="0"
                className="absolute -left-2 top-0 h-3 w-4 rounded-full bg-[var(--color-tint)] data-[warn='1']:bg-[var(--color-red)]"
                style={{ transform: "translateX(0%)" }}
              />
            </div>
          </div>
        </div>
        <button
          type="button"
          {...holdBtn}
          disabled={props.paused || props.timeUp || ended}
          className="flex h-14 min-w-[88px] touch-none items-center justify-center rounded-full bg-[var(--color-tint)] px-5 text-sm font-bold text-[var(--color-on-tint)] active:scale-95 disabled:opacity-50"
        >
          Steady
        </button>
      </div>

      <div className="sr-only" aria-live="polite">{say}</div>
    </div>
  );
}
