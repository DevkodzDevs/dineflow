"use client";
/**
 * Carrom (T9) — DineFlow's short format on one device: against the computer (Easy / Normal / Hard) or pass and play.
 * Both are practice: the round always ends with `score: 0` (the server takes Carrom scores only from a live match, T10);
 * the result, the points and the shots go in `stats`.
 *
 * The match is `lib/corner/carromRules` over `lib/corner/carromPhysics`; the board and the aiming are `CarromTable`, which the
 * live mode reuses. Every word is DOM; the canvas draws only the board.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, Users, Wifi } from "lucide-react";
import { cn } from "@/components/ui";
import { sfx, type GameProps } from "@/lib/corner/kit";
import { BASE_X0, BASE_X1, placeStriker, simulate, type Shot, type SimResult } from "@/lib/corner/carromPhysics";
import {
  applyShot, endOnClock, newMatch, resultFor, sideName, WIN_POINTS,
  type Match, type Player, type ShotNote,
} from "@/lib/corner/carromRules";
import { createPlanner, type Level } from "@/lib/corner/carromAI";
import { CarromTable, useCoinVars, type TableAnim } from "./CarromTable";
import CarromLive from "./CarromLive";

type Mode = { kind: "computer"; level: Level } | { kind: "pass" } | { kind: "live" };

const LEVELS: { level: Level; label: string; hint: string }[] = [
  { level: "easy", label: "Easy", hint: "A shaky hand" },
  { level: "normal", label: "Normal", hint: "Takes the open shots" },
  { level: "hard", label: "Hard", hint: "Rarely misses" },
];

/** What the last shot did, in a sentence. */
function noteText(n: ShotNote | null, mode: Mode | null): string {
  if (!n) return "";
  const who = mode?.kind === "computer" ? (n.by === 0 ? "You" : "The computer") : sideName(n.by);
  const other = sideName(n.by === 0 ? 1 : 0);
  if (n.foul) {
    return `Foul: the striker went in.${n.returned ? ` A ${sideName(n.by).toLowerCase()} coin is back in the centre.` : ""}${n.queen === "returned" ? " The queen is back in the centre." : ""}`;
  }
  const bits: string[] = [];
  if (n.queen === "covered") bits.push(`${who} covered the queen: +3`);
  else if (n.queen === "pocketed") bits.push(`${who} pocketed the queen. Cover her with your next coin`);
  else if (n.queen === "returned") bits.push("No cover: the queen is back in the centre");
  if (n.own > 0 && n.queen !== "covered") bits.push(`${who} pocketed ${n.own === 1 ? "a coin" : `${n.own} coins`}`);
  if (n.theirs > 0) bits.push(`${n.theirs === 1 ? `a ${other.toLowerCase()} coin` : `${n.theirs} ${other.toLowerCase()} coins`} went in: ${other}'s point${n.theirs > 1 ? "s" : ""}`);
  if (!bits.length) bits.push(`${who} pocketed nothing`);
  return bits.join(". ") + (n.again ? ". Shoot again." : ".");
}

function queenText(m: Match): string {
  const q = m.queen;
  if (q.at === "board") return "Queen on the board";
  if (q.at === "pending") return `${sideName(q.by)} must cover the queen`;
  return `Queen covered by ${sideName(q.by)} (+3)`;
}

export default function Carrom(props: GameProps) {
  const { seed, paused, timeUp, onScore, onEnd } = props;

  const [mode, setMode] = useState<Mode | null>(null);
  const [match, setMatch] = useState<Match>(() => newMatch());
  const [strikerX, setStrikerX] = useState(500);
  const [anim, setAnim] = useState<TableAnim | null>(null);
  const [thinking, setThinking] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const coin = useCoinVars();

  const rootRef = useRef<HTMLDivElement>(null);
  const matchRef = useRef(match);
  const modeRef = useRef(mode);
  const simRef = useRef<SimResult | null>(null);
  const keyRef = useRef(0);
  const ended = useRef(false);
  const onEndRef = useRef(onEnd);
  useEffect(() => { matchRef.current = match; modeRef.current = mode; onEndRef.current = onEnd; });

  /* one-device Carrom never scores on the board: the header's score stays 0 */
  useEffect(() => { onScore(0); }, [onScore]);

  /* landscape: the HUD beside the board; portrait: above and below it (re-bound when the picker gives way to the game) */
  const picking = mode === null;
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); setLandscape(r.width >= 560 && r.width > r.height * 1.12); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [picking]);

  const finish = useCallback((m: Match, m0: Mode | null) => {
    if (ended.current) return;
    ended.current = true;
    const result = resultFor(m, 0) ?? "draw";
    onEndRef.current({
      score: 0,
      stats: {
        mode: m0?.kind ?? "none",
        level: m0?.kind === "computer" ? m0.level : null,
        result,
        winner: m.winner === null || m.winner === "draw" ? "draw" : m.winner === 0 ? "white" : "black",
        you: m.scores[0],
        them: m.scores[1],
        shots: m.shots,
      },
    });
  }, []);

  /* the clock: end at once, the leader wins */
  useEffect(() => {
    if (!timeUp || ended.current || modeRef.current?.kind === "live") return;
    const m = endOnClock(matchRef.current);
    setAnim(null); setThinking(false); setMatch(m);
    finish(m, modeRef.current);
  }, [timeUp, finish]);

  /* a win: a beat to see the board, then the end */
  useEffect(() => {
    if (match.winner === null || ended.current || modeRef.current?.kind === "live") return;
    sfx("end");
    const t = setTimeout(() => finish(matchRef.current, modeRef.current), 1400);
    return () => clearTimeout(t);
  }, [match.winner, finish]);

  /* a shot: simulate it now, animate it, apply it when the animation is done */
  const shoot = useCallback((s: Shot) => {
    const m = matchRef.current;
    if (ended.current || m.winner !== null || simRef.current) return;
    const sim = simulate(m.board, s, { frames: true });
    simRef.current = sim;
    keyRef.current += 1;
    setStrikerX(sim.shot.x);
    setAnim({ key: keyRef.current, frames: sim.frames ?? [] });
  }, []);

  const onAnimDone = useCallback((key: number) => {
    const sim = simRef.current;
    if (!sim || key !== keyRef.current) return;
    simRef.current = null;
    const next = applyShot(matchRef.current, sim);
    matchRef.current = next;
    setMatch(next);
    setAnim(null);
    setStrikerX(placeStriker(next.board, next.turn, 500));
    if (next.last?.foul) sfx("bad");
  }, []);

  /* the computer's turn: plan a few simulations a frame, show the striker's spot, then shoot */
  const computerTurn = mode?.kind === "computer" && match.turn === 1 && match.winner === null && !anim && !paused && !timeUp;
  useEffect(() => {
    if (!computerTurn || mode?.kind !== "computer") return;
    const m = matchRef.current;
    const planner = createPlanner(m, mode.level, ((seed >>> 0) ^ Math.imul(m.shots + 1, 0x9e3779b1)) >>> 0);
    let raf = 0, t: ReturnType<typeof setTimeout> | undefined, live = true;
    setThinking(true);
    const tick = () => {
      if (!live) return;
      const s = planner.step(8);
      if (!s) { raf = requestAnimationFrame(tick); return; }
      setStrikerX(s.x);
      t = setTimeout(() => { if (!live) return; setThinking(false); shoot(s); }, 550);
    };
    raf = requestAnimationFrame(tick);
    return () => { live = false; cancelAnimationFrame(raf); if (t) clearTimeout(t); setThinking(false); };
  }, [computerTurn, mode, seed, shoot]);

  const start = (m: Mode) => {
    if (ended.current) return;
    sfx("tap");
    if (m.kind === "live") { modeRef.current = m; setMode(m); return; }
    const fresh = newMatch();
    matchRef.current = fresh;
    setMatch(fresh); setMode(m); setAnim(null); simRef.current = null;
    setStrikerX(placeStriker(fresh.board, 0, 500));
  };

  const flipped = mode?.kind === "pass" && match.turn === 1;
  const humanTurn = mode?.kind === "pass" || match.turn === 0;
  const interactive = !!mode && humanTurn && !anim && !paused && !timeUp && match.winner === null;

  const banner = useMemo(() => {
    if (match.winner !== null) {
      if (match.winner === "draw") return "A draw";
      if (mode?.kind === "computer") return match.winner === 0 ? "You win" : "The computer wins";
      return `${sideName(match.winner)} wins`;
    }
    if (mode?.kind === "computer") return match.turn === 0 ? "Your shot" : thinking ? "The computer is thinking…" : "The computer's shot";
    return `${sideName(match.turn)} to play`;
  }, [match.winner, match.turn, mode, thinking]);

  const rootData = {
    "data-game-root": "carrom",
    "data-mode": mode?.kind ?? "pick",
    "data-turn": match.turn === 0 ? "white" : "black",
    "data-score-white": match.scores[0],
    "data-score-black": match.scores[1],
  };

  /* ───────── a colleague on their own device (T10) ───────── */
  if (mode?.kind === "live") {
    return <CarromLive {...props} onBack={() => { modeRef.current = null; setMode(null); }} />;
  }

  /* ───────── the mode picker ───────── */
  if (!mode) {
    return (
      <div ref={rootRef} {...rootData} className="h-full w-full min-h-0 overflow-y-auto grid place-items-center p-4">
        <div className="w-full max-w-[440px] space-y-4">
          <div>
            <h2 className="text-xl font-semibold">Carrom</h2>
            <p className="text-sm text-[var(--color-label-2)]">Play a colleague on their own phone and the match counts. On this device it is practice.</p>
          </div>
          <button type="button" onClick={() => start({ kind: "live" })} data-carrom-pick="live"
            className="w-full min-h-[56px] rounded-2xl bg-[var(--color-tint)] text-[var(--color-on-tint)] p-4 text-left hover:opacity-90 transition-opacity">
            <div className="flex items-center gap-2 font-semibold"><Wifi size={18} /> Play a colleague</div>
            <div className="text-sm opacity-90">Each on your own phone. Counts on the board.</div>
          </button>
          <section className="rounded-2xl bg-[var(--color-fill)] p-4 space-y-3" data-carrom-pick="computer">
            <div className="flex items-center gap-2 font-semibold"><Bot size={18} /> Against the computer</div>
            <div className="grid grid-cols-3 gap-2">
              {LEVELS.map((l) => (
                <button key={l.level} type="button" onClick={() => start({ kind: "computer", level: l.level })} data-level={l.level}
                  className="min-h-[56px] min-w-0 rounded-xl bg-[var(--color-card)] px-2 py-2 text-center hover:bg-[var(--color-fill-2)] transition-colors">
                  <div className="font-semibold">{l.label}</div>
                  <div className="text-[11px] leading-tight text-[var(--color-label-2)]">{l.hint}</div>
                </button>
              ))}
            </div>
          </section>
          <button type="button" onClick={() => start({ kind: "pass" })} data-carrom-pick="pass"
            className="w-full min-h-[56px] rounded-2xl bg-[var(--color-fill)] p-4 text-left hover:bg-[var(--color-fill-2)] transition-colors">
            <div className="flex items-center gap-2 font-semibold"><Users size={18} /> Pass and play</div>
            <div className="text-sm text-[var(--color-label-2)]">Two people, one device. The board turns round for Black.</div>
          </button>
          <ul className="text-[13px] text-[var(--color-label-2)] space-y-1 list-disc pl-5">
            <li>White shoots from the bottom line, Black from the top.</li>
            <li>Your own coin: 1 point, and you shoot again.</li>
            <li>The queen: 3 points, if you pocket one of your coins on the same shot or the next.</li>
            <li>The striker in a pocket: one of your coins goes back to the centre.</li>
            <li>The other side&apos;s coin in a pocket is their point. First to {WIN_POINTS} wins.</li>
          </ul>
        </div>
      </div>
    );
  }

  /* ───────── the game ───────── */
  const sliderValue = flipped ? BASE_X0 + BASE_X1 - strikerX : strikerX;
  const sideLabel = (p: Player) => (mode.kind === "computer" ? (p === 0 ? "You" : "Computer") : sideName(p));

  const scores = (
    <div className={cn("grid gap-2", landscape ? "grid-cols-1" : "grid-cols-2")}>
      {([0, 1] as Player[]).map((p) => (
        <div key={p} data-carrom-score={p === 0 ? "white" : "black"}
          className={cn("min-w-0 rounded-xl px-3 py-2 flex items-center gap-2 border-2 transition-colors",
            match.turn === p && match.winner === null ? "border-[var(--color-tint)] bg-[var(--color-fill)]" : "border-transparent bg-[var(--color-fill)]")}>
          <span aria-hidden className="size-5 shrink-0 rounded-full border-2 border-[var(--color-label-3)]" style={{ background: p === 0 ? coin.white : coin.black }} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold truncate">{sideLabel(p)}</div>
            <div className="text-[11px] text-[var(--color-label-2)] truncate">{p === 0 ? "White" : "Black"}</div>
          </div>
          <div className="num text-2xl font-semibold" translate="no">{match.scores[p]}</div>
        </div>
      ))}
    </div>
  );

  const status = (
    <div className="space-y-1 min-w-0" aria-live="polite">
      <div className={cn("text-lg font-semibold", match.winner !== null && "text-[var(--color-tint)]")} data-carrom-banner>{banner}</div>
      {flipped && match.winner === null && <div className="text-[13px] text-[var(--color-label-2)]">The board has turned round for Black.</div>}
      <div className="text-[13px] text-[var(--color-label-2)] min-h-[1.25rem]" data-carrom-note>{noteText(match.last, mode)}</div>
      <div className="text-[12px] text-[var(--color-label-3)]" data-carrom-queen>{queenText(match)} · <span translate="no">{match.shots}</span> shots</div>
    </div>
  );

  const controls = (
    <div className="space-y-1 min-w-0">
      <label className="flex items-center gap-3 min-w-0">
        <span className="text-[13px] font-semibold shrink-0">Striker</span>
        <input type="range" min={BASE_X0} max={BASE_X1} step={1} value={sliderValue} disabled={!interactive}
          aria-label="Striker position on your base line"
          onChange={(e) => {
            const v = Number(e.target.value);
            setStrikerX(placeStriker(match.board, match.turn, flipped ? BASE_X0 + BASE_X1 - v : v));
          }}
          className="flex-1 min-w-0 h-11 accent-[var(--color-tint)] disabled:opacity-40" data-carrom-slider />
      </label>
      <p className="text-[12px] text-[var(--color-label-3)]">Drag along your line to move the striker. Press on it, pull back to aim, let go to shoot.</p>
    </div>
  );

  return (
    <div ref={rootRef} {...rootData} className={cn("h-full w-full min-h-0 min-w-0 flex gap-3 p-2", landscape ? "flex-row" : "flex-col")}>
      {landscape ? (
        <>
          <div className="flex-1 min-w-0 min-h-0">
            <CarromTable match={match} strikerX={strikerX} onStrikerX={setStrikerX} interactive={interactive} flipped={flipped}
              paused={paused} anim={anim} onAnimDone={onAnimDone} onShot={shoot} />
          </div>
          <div className="w-[240px] shrink-0 min-h-0 overflow-y-auto flex flex-col gap-4 py-2">
            {scores}{status}{controls}
          </div>
        </>
      ) : (
        <>
          <div className="shrink-0 space-y-2">{scores}{status}</div>
          <div className="flex-1 min-h-0 min-w-0">
            <CarromTable match={match} strikerX={strikerX} onStrikerX={setStrikerX} interactive={interactive} flipped={flipped}
              paused={paused} anim={anim} onAnimDone={onAnimDone} onShot={shoot} />
          </div>
          <div className="shrink-0">{controls}</div>
        </>
      )}
    </div>
  );
}
