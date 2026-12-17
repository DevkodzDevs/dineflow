"use client";

/**
 * Super Over — one batter, 18 balls, three wickets, a daily target. Original design; every shape is a procedural drawing in
 * the theme's own colours (never a hex). The play field is a Canvas 2D; every word and number is a DOM overlay.
 * Rules and the timing table live in `lib/corner/superOver.ts` (tested); this file draws, listens and reports.
 *
 * How to play: a ring closes on the crease while the ball comes down — tap (or Space) as it closes. A swipe, a tap on the left
 * or right half, or the arrow keys choose the side: left is "off", right is "leg". A fielder stands on one side each ball and
 * holds a four or a two to a single there.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { buzz, fitCanvas, onThemeChange, sfx, startLoop, themeColors, type GameProps } from "@/lib/corner/kit";
import {
  BALLS, EARLY_MS, LEAD_MS, RUNUP_MS, WICKETS, WINDOW_MS, ballCycleMs, ballStream, dailyTarget, outcome, runsOf, scoreOf,
  type Side, type Token,
} from "@/lib/corner/superOver";
import { todayIST } from "@/lib/format";

type Fx = { x: number; y: number; vx: number; vy: number; life: number; max: number; c: number; r: number };
type Ui = {
  runs: number; wk: number; i: number; strip: Token[]; word: string; wordKey: number; wordTone: "good" | "bad" | "plain";
  fielder: Side; over: null | { won: boolean }; hint: string;
};

const WORD: Record<Token, string> = { "6": "SIX!", "4": "FOUR", "2": "Two", "1": "One", "0": "Dot", W: "Out!" };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);

export default function SuperOver(props: GameProps) {
  const target = useMemo(() => dailyTarget(todayIST()), []);
  const balls = useMemo(() => ballStream(props.seed), [props.seed]);
  const propsRef = useRef(props);
  propsRef.current = props;

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const syncRef = useRef<() => void>(() => {});
  const [ui, setUi] = useState<Ui>({
    runs: 0, wk: 0, i: 0, strip: [], word: "", wordKey: 0, wordTone: "plain", fielder: balls[0]?.fielder ?? "off", over: null,
    hint: "get ready",
  });

  // Re-evaluate running / time-up whenever the frame changes them.
  useEffect(() => { syncRef.current(); }, [props.paused, props.timeUp]);

  useEffect(() => {
    const root = rootRef.current, canvas = canvasRef.current;
    if (!root || !canvas) return;
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    let colors = themeColors();
    let W = 1, H = 1, u = 1, cx = 0, topY = 0, creaseY = 0, stumpY = 0;

    const S = {
      phase: "lead" as "lead" | "ball" | "done",
      t: 0, i: 0, resolved: false, swung: false, tok: null as Token | null, tokT: 0, side: null as Side | null, err: 0,
      runs: 0, wk: 0, strip: [] as Token[], ended: false, shake: 0, wordKey: 0,
      fly: { x0: 0, y0: 0 }, parts: [] as Fx[], keySide: "leg" as Side,
      pending: null as null | { t: number; x0: number; x: number; age: number },
      swingAt: -1, rnd: (props.seed >>> 0) || 1,
    };
    let stop: (() => void) | null = null;

    // Cosmetic randomness (particles only) — never the result.
    const rnd = () => { S.rnd = (Math.imul(S.rnd, 1664525) + 1013904223) >>> 0; return S.rnd / 2 ** 32; };

    const score = () => scoreOf(S.runs, S.wk, target);
    const push = (patch: Partial<Ui>) => setUi((p) => ({ ...p, ...patch }));
    const cur = () => balls[Math.min(S.i, balls.length - 1)];

    /* ───────── rules ───────── */

    function finish() {
      if (S.ended) return;
      S.ended = true; S.phase = "done";
      stop?.(); stop = null;
      const sc = Math.min(150, score());
      sfx("end");
      push({ over: { won: S.runs >= target }, hint: "" });
      propsRef.current.onEnd({
        score: sc,
        stats: { balls: S.strip.slice(), runs: S.runs, wickets: S.wk, target, won: S.runs >= target },
      });
      draw();
    }

    function burst(n: number, power: number) {
      for (let k = 0; k < n; k++) {
        const a = rnd() * Math.PI * 2, sp = (0.4 + rnd()) * power;
        S.parts.push({ x: cx, y: creaseY - 20 * u, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - power * 0.4, life: 0, max: 0.7 + rnd() * 0.5, c: k % 4, r: (2 + rnd() * 3) * u });
      }
    }

    function resolve(tok: Token, side: Side | null, swung: boolean, err: number) {
      if (S.resolved || S.phase !== "ball") return;
      S.resolved = true; S.swung = swung; S.tok = tok; S.tokT = S.t; S.side = side; S.err = err;
      if (swung) S.swingAt = S.t;
      S.runs += runsOf(tok);
      if (tok === "W") S.wk++;
      S.strip.push(tok);
      const pos = ballXY(S.t, false);
      S.fly = { x0: pos?.x ?? cx, y0: pos?.y ?? creaseY };
      if (tok === "6") { sfx("great"); burst(30, 260 * u); S.shake = 0.7; }
      else if (tok === "4") { sfx("great"); burst(12, 170 * u); S.shake = 0.35; }
      else if (tok === "W") { sfx("bad"); buzz(40); S.shake = 1; }
      else if (tok === "0") sfx("hit");
      else sfx("good");
      const word = swung || tok === "W" ? WORD[tok] : "Missed";
      S.wordKey++;
      push({
        runs: S.runs, wk: S.wk, strip: S.strip.slice(), word, wordKey: S.wordKey,
        wordTone: tok === "6" || tok === "4" ? "good" : tok === "W" ? "bad" : "plain", hint: "",
      });
      propsRef.current.onScore(score());
    }

    function nextBall() {
      if (S.wk >= WICKETS || S.i + 1 >= BALLS) { finish(); return; }
      S.i++; S.t = 0; S.resolved = false; S.swung = false; S.tok = null; S.side = null; S.swingAt = -1; S.pending = null;
      push({ i: S.i, fielder: cur().fielder, word: "", hint: "tap as the ring closes" });
    }

    function shoot(tAt: number, side: Side) {
      if (S.phase !== "ball" || S.resolved) return;
      const b = cur(), err = tAt - b.perfectMs;
      if (err < -EARLY_MS || err > WINDOW_MS) return; // too early: the ball is still far away
      S.keySide = side;
      resolve(outcome(err, side, b.fielder), side, true, err);
    }

    function finalisePending() {
      const p = S.pending; if (!p) return;
      S.pending = null;
      const side: Side = Math.abs(p.x - p.x0) > 24 ? (p.x < p.x0 ? "off" : "leg") : (p.x0 < W / 2 ? "off" : "leg");
      shoot(p.t, side);
    }

    function step(dt: number) {
      const ms = dt * 1000;
      S.t += ms;
      if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2.4);
      for (const p of S.parts) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * u * dt; }
      S.parts = S.parts.filter((p) => p.life < p.max);
      if (S.pending) { S.pending.age += dt; if (S.pending.age >= 0.14) finalisePending(); }
      if (S.phase === "lead") {
        if (S.t >= LEAD_MS) { S.phase = "ball"; S.t = 0; push({ hint: "tap as the ring closes", fielder: cur().fielder }); }
        return;
      }
      if (S.phase !== "ball") return;
      const b = cur();
      if (!S.resolved && !S.pending && S.t > b.perfectMs + WINDOW_MS) resolve("0", null, false, 0); // never swung: a dot
      if (S.t >= ballCycleMs(b)) nextBall();
    }

    /* ───────── geometry and drawing ───────── */

    function layout() {
      const r = fitCanvas(canvas!);
      W = r.w; H = r.h;
      u = clamp(Math.min(W / 380, H / 560), 0.7, 1.7);
      cx = W / 2; topY = H * 0.22; creaseY = H * 0.68; stumpY = creaseY + 56 * u;
      return r.ctx;
    }
    const half = (y: number) => lerp(16 * u, 56 * u, clamp((y - (topY - 20 * u)) / (stumpY + 20 * u - (topY - 20 * u)), 0, 1));

    /** The ball in flight before it is hit (or past a miss). */
    function ballXY(t: number, allowFly: boolean): { x: number; y: number; r: number; a: number } | null {
      const b = cur();
      const bowlerY = topY - 14 * u + (10 * u) * easeOut(clamp(t / RUNUP_MS, 0, 1));
      if (t < RUNUP_MS) return { x: cx + 9 * u, y: bowlerY - 4 * u, r: 3.5 * u, a: 1 };
      const p = (t - RUNUP_MS) / b.paceMs;
      if (allowFly && S.tok && S.swung && S.tok !== "W") {
        const q = clamp((t - S.tokT) / 950, 0, 1), e = easeOut(q);
        const dir = S.side === "off" ? -1 : 1;
        const reach = { "6": 1, "4": 0.78, "2": 0.5, "1": 0.3, "0": 0.07 }[S.tok];
        const ex = cx + dir * W * 0.47 * reach, ey = S.tok === "6" ? -H * 0.12 : creaseY - H * (0.08 + 0.3 * reach);
        const arc = S.tok === "6" ? Math.sin(Math.PI * q) * H * 0.12 : 0;
        const grow = S.tok === "6" ? 1 + 1.4 * q : 1;
        return { x: lerp(S.fly.x0, ex, e), y: lerp(S.fly.y0, ey, e) - arc, r: 8 * u * grow, a: S.tok === "6" || q < 0.8 ? 1 : clamp(1 - (q - 0.8) * 5, 0, 1) };
      }
      if (p > 1.45) return null;
      const pe = Math.pow(clamp(p, 0, 1.45), 1.3);
      const pb = b.length === "full" ? 0.82 : b.length === "good" ? 0.66 : 0.5; // where it pitches
      const lift = 30 * u;
      const air = p < pb ? lift * (1 - (p / pb) ** 2) : lift * 0.4 * Math.sin(Math.PI * clamp((p - pb) / (1 - pb), 0, 1.3));
      const y0 = bowlerY - 4 * u, yEnd = creaseY;
      const y = lerp(y0, yEnd, pe) - air * (p < 1 ? 1 : 0.4);
      return { x: cx + 9 * u * (1 - clamp(p, 0, 1)), y, r: lerp(3.5, 9, clamp(p, 0, 1.2)) * u, a: p > 1.1 ? clamp(1 - (p - 1.1) * 3, 0, 1) : 1 };
    }

    function draw() {
      const ctx = canvas!.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      const c = colors, b = cur();
      ctx.fillStyle = c.bg; ctx.fillRect(0, 0, W, H);
      ctx.save();
      if (!reduce && S.shake > 0) ctx.translate((rnd() - 0.5) * 9 * u * S.shake, (rnd() - 0.5) * 9 * u * S.shake);

      // outfield and boundary
      ctx.globalAlpha = 0.55; ctx.fillStyle = c.fill;
      ctx.beginPath(); ctx.ellipse(cx, H * 0.56, W * 0.66, H * 0.62, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = c.separator; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, H * 0.56, W * 0.66, H * 0.62, 0, 0, Math.PI * 2); ctx.stroke();

      // pitch
      const pTop = topY - 20 * u, pBot = stumpY + 20 * u;
      ctx.fillStyle = c.card; ctx.strokeStyle = c.separator; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx - half(pTop), pTop); ctx.lineTo(cx + half(pTop), pTop); ctx.lineTo(cx + half(pBot), pBot); ctx.lineTo(cx - half(pBot), pBot); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = c.label3; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - half(creaseY) * 0.9, creaseY); ctx.lineTo(cx + half(creaseY) * 0.9, creaseY); ctx.stroke();

      // fielder (one per ball, on his side)
      if (S.phase !== "done" || S.tok) {
        const dir = b.fielder === "off" ? -1 : 1;
        const fx = cx + dir * Math.min(W * 0.34, 150 * u), fy = creaseY - H * 0.2;
        const near = S.tok && S.swung && S.side === b.fielder;
        ctx.globalAlpha = 0.35; ctx.strokeStyle = c.violet; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(fx, fy, (near ? 24 : 20) * u, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1; ctx.fillStyle = c.violet;
        ctx.beginPath(); ctx.arc(fx, fy + 6 * u, 10 * u, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c.label; ctx.beginPath(); ctx.arc(fx, fy - 7 * u, 5 * u, 0, Math.PI * 2); ctx.fill();
      }

      // stumps (fall when the batter is out)
      const fell = S.tok === "W" && S.t - S.tokT > 0 && S.t >= b.perfectMs ? clamp((S.t - Math.max(S.tokT, b.perfectMs)) / 260, 0, 1) : 0;
      ctx.fillStyle = c.label;
      for (let k = -1; k <= 1; k++) {
        ctx.save();
        ctx.translate(cx + k * 7 * u + fell * k * 18 * u, stumpY);
        ctx.rotate(fell * k * 1.1);
        ctx.fillRect(-1.5 * u, -26 * u * (1 - fell * 0.4), 3 * u, 26 * u * (1 - fell * 0.4));
        ctx.restore();
      }

      // bowler
      if (S.phase !== "done") {
        const run = clamp(S.phase === "lead" ? 0 : S.t / RUNUP_MS, 0, 1);
        const by = topY - 14 * u + 10 * u * easeOut(run);
        ctx.fillStyle = c.label2; ctx.beginPath(); ctx.arc(cx, by + 2 * u, 8 * u, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c.label; ctx.beginPath(); ctx.arc(cx, by - 9 * u, 4.5 * u, 0, Math.PI * 2); ctx.fill();
      }

      // the closing ring
      if (S.phase === "ball" && !S.resolved) {
        const lead = clamp((S.t - (RUNUP_MS - 250)) / 250, 0, 1);
        if (lead > 0) {
          const p = clamp((S.t - RUNUP_MS) / b.paceMs, 0, 1);
          const rT = clamp(Math.min(W, H) * 0.075, 22, 44);
          const rr = rT * (1 + 2.4 * (1 - p) ** 1.4);
          const near = Math.abs(S.t - b.perfectMs) < 70;
          ctx.globalAlpha = lead; ctx.strokeStyle = c.tint; ctx.lineWidth = near ? 5 : 3;
          ctx.beginPath(); ctx.arc(cx, creaseY, rr, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = lead * 0.5; ctx.strokeStyle = c.label2; ctx.lineWidth = 2; ctx.setLineDash([4 * u, 5 * u]);
          ctx.beginPath(); ctx.arc(cx, creaseY, rT, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }
      }

      // the ball
      if (S.phase !== "lead" || S.t >= 0) {
        const bp = S.phase === "lead" ? null : ballXY(S.t, true);
        const hidden = S.tok === "W" && S.t - S.tokT > 0 && S.t >= b.perfectMs + 80;
        if (bp && !hidden) {
          ctx.globalAlpha = bp.a; ctx.fillStyle = c.label;
          ctx.beginPath(); ctx.arc(bp.x, bp.y, bp.r, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 0.25 * bp.a; ctx.fillStyle = c.orange;
          ctx.beginPath(); ctx.arc(bp.x, bp.y, bp.r * 1.7, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      // the batter and the bat
      const by = creaseY + 26 * u;
      ctx.fillStyle = c.tint; ctx.beginPath(); ctx.arc(cx - 8 * u, by, 11 * u, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c.label; ctx.beginPath(); ctx.arc(cx - 8 * u, by - 15 * u, 6 * u, 0, Math.PI * 2); ctx.fill();
      const sw = S.swingAt >= 0 ? easeOut(clamp((S.t - S.swingAt) / 170, 0, 1)) : 0;
      const dir = S.side === "off" ? -1 : 1;
      const ang = S.swingAt >= 0 ? lerp(-0.9, 0.7, sw) * (S.side ? dir : 1) : -0.5;
      ctx.save(); ctx.translate(cx + 4 * u, by - 2 * u); ctx.rotate(ang);
      ctx.fillStyle = c.orange; ctx.fillRect(-3.5 * u, -34 * u, 7 * u, 34 * u);
      ctx.restore();

      // particles
      for (const p of S.parts) {
        ctx.globalAlpha = clamp(1 - p.life / p.max, 0, 1);
        ctx.fillStyle = [c.tint, c.orange, c.violet, c.cyan][p.c];
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    /* ───────── input ───────── */

    const live = () => !propsRef.current.paused && !propsRef.current.timeUp && !S.ended;
    const onDown = (e: PointerEvent) => {
      if (!live() || S.phase !== "ball" || S.resolved || S.pending) return;
      if ((e.target as HTMLElement | null)?.closest("[data-no-hit]")) return;
      e.preventDefault();
      try { root.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      const r = root.getBoundingClientRect();
      const x = e.clientX - r.left;
      S.pending = { t: S.t, x0: x, x, age: 0 };
      sfx("tap");
    };
    const onMove = (e: PointerEvent) => {
      if (!S.pending) return;
      S.pending.x = e.clientX - root.getBoundingClientRect().left;
    };
    const onUp = () => { if (S.pending) finalisePending(); };
    const onKey = (e: KeyboardEvent) => {
      if (!live()) return;
      if (e.key === "ArrowLeft") { S.keySide = "off"; e.preventDefault(); }
      else if (e.key === "ArrowRight") { S.keySide = "leg"; e.preventDefault(); }
      else if (e.code === "Space" && !e.repeat) { e.preventDefault(); shoot(S.t, S.keySide); }
    };

    /* ───────── lifecycle ───────── */

    syncRef.current = () => {
      if (propsRef.current.timeUp) { finish(); return; }
      const running = !propsRef.current.paused && !S.ended;
      if (!running) { S.pending = null; stop?.(); stop = null; draw(); return; }
      if (!stop) stop = startLoop(step, draw);
    };

    layout(); draw();
    const ro = new ResizeObserver(() => { layout(); draw(); });
    ro.observe(canvas);
    const offTheme = onThemeChange(() => { colors = themeColors(); draw(); });
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    syncRef.current();

    return () => {
      stop?.(); stop = null; ro.disconnect(); offTheme();
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
      syncRef.current = () => {};
    };
    // The round is built once per mount: seed and target do not change while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const left = Math.max(0, BALLS - ui.i - (ui.word ? 1 : 0));
  const chipBg = (t: Token) => (t === "6" || t === "4" ? "var(--color-tint)" : t === "W" ? "var(--color-red)" : "var(--color-fill-2)");
  const chipFg = (t: Token) => (t === "6" || t === "4" ? "var(--color-on-tint)" : t === "W" ? "var(--color-on-tint)" : "var(--color-label)");
  const wordColor = ui.wordTone === "good" ? "var(--color-tint)" : ui.wordTone === "bad" ? "var(--color-red)" : "var(--color-label)";

  return (
    <div
      ref={rootRef}
      data-game-root="super_over"
      data-runs={ui.runs}
      data-wickets={ui.wk}
      data-ball={ui.i}
      tabIndex={0}
      aria-label="Super Over"
      className="relative h-full w-full select-none overflow-hidden bg-[var(--color-bg)] outline-none"
      style={{ touchAction: "none", minHeight: 280 }}
    >
      <style>{`@keyframes so-pop{0%{transform:translate(-50%,-50%) scale(.5);opacity:0}25%{transform:translate(-50%,-50%) scale(1.15);opacity:1}100%{transform:translate(-50%,-62%) scale(1);opacity:0}}
@media (prefers-reduced-motion: reduce){.so-word{animation-duration:1.4s!important;animation-name:so-fade!important}@keyframes so-fade{0%{opacity:0}20%{opacity:1}100%{opacity:0}}}`}</style>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-1.5 p-2.5">
        <div className="flex items-center justify-between gap-2 text-[13px] font-semibold text-[var(--color-label)]">
          <span translate="no" className="rounded-full bg-[var(--color-card)] px-3 py-1">
            Target <b>{target}</b> off <b>{BALLS}</b>
          </span>
          <span translate="no" className="rounded-full bg-[var(--color-card)] px-3 py-1">
            <b>{ui.runs}</b>/<b>{ui.wk}</b>
          </span>
          <span translate="no" className="rounded-full bg-[var(--color-card)] px-3 py-1">
            Balls left <b>{left}</b>
          </span>
        </div>
        <div className="flex items-center gap-1.5" aria-label="Last six balls">
          {ui.strip.slice(-6).map((t, k, a) => (
            <span
              key={`${ui.strip.length - a.length + k}`}
              translate="no"
              className="grid h-7 min-w-7 place-items-center rounded-full px-1 text-[13px] font-bold"
              style={{ background: chipBg(t), color: chipFg(t) }}
            >
              {t === "0" ? "•" : t}
            </span>
          ))}
          {!ui.over && (
            <span className="ml-auto rounded-full bg-[var(--color-card)] px-2.5 py-1 text-[12px] text-[var(--color-label-2)]">
              Fielder: <b className="text-[var(--color-violet)]">{ui.fielder === "off" ? "left (off)" : "right (leg)"}</b>
            </span>
          )}
        </div>
      </div>

      {ui.word && !ui.over && (
        <div
          key={ui.wordKey}
          className="so-word pointer-events-none absolute left-1/2 top-[44%] text-center text-4xl font-black tracking-tight sm:text-5xl"
          style={{ color: wordColor, animation: "so-pop 1.5s ease-out forwards", textShadow: "0 1px 0 var(--color-bg)" }}
        >
          {ui.word}
        </div>
      )}

      {ui.over && (
        <div className="pointer-events-none absolute left-1/2 top-[44%] w-[80%] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-[var(--color-card)] p-4 text-center shadow-lg">
          <div className="text-2xl font-black" style={{ color: ui.over.won ? "var(--color-tint)" : "var(--color-label)" }}>
            {ui.over.won ? "Target chased!" : "Innings over"}
          </div>
          <div className="mt-1 text-sm text-[var(--color-label-2)]" translate="no">
            {ui.runs}/{ui.wk} — target {target}
          </div>
        </div>
      )}

      {!ui.over && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2.5 text-[12px] text-[var(--color-label-2)]">
          <span className="rounded-full bg-[var(--color-card)] px-3 py-2">Left half or swipe left: off</span>
          <span className="rounded-full bg-[var(--color-card)] px-3 py-2">Right half or swipe right: leg</span>
        </div>
      )}
      {!ui.over && ui.hint && (
        <div className="pointer-events-none absolute inset-x-0 bottom-14 text-center text-[13px] font-medium text-[var(--color-label)]">
          <span className="rounded-full bg-[var(--color-card)] px-3 py-1.5">{ui.hint}</span>
        </div>
      )}
    </div>
  );
}
