/**
 * Super Over (Staff corner) — the pure rules: the balls a seed bowls, the timing table, the daily target and the score.
 * The component (`app/(app)/corner/games/SuperOver.tsx`) only draws and listens; every number that decides a result is here.
 *
 * Pacing is a server matter: `BOUNDS.super_over` allows at most 2 points a second and a score of 150. A perfect innings is
 * 18 sixes + 30 bonus = 138, so 18 balls must take at least 69 s — `ballCycleMs` is built so they take ≥ 70 s.
 */
import { seeded } from "./kit";

export const BALLS = 18;
export const WICKETS = 3;
export const MAX_SCORE = 150;

/** Bowler's run-up before the ball is released (ms). */
export const RUNUP_MS = 900;
/** After the perfect moment a swing is still allowed this long (ms); past it the ball has gone by — a dot. */
export const WINDOW_MS = 330;
/** A tap earlier than this before the perfect moment is ignored (the ball is still far away). */
export const EARLY_MS = 480;
/** How long the result stays up before the next bowler starts (ms). */
export const RESULT_MS = 1700;
/** The calm before the first ball (ms). */
export const LEAD_MS = 1000;

export type Side = "off" | "leg";
export type Length = "full" | "good" | "short";
/** What one ball scored: runs as text, "W" for out. */
export type Token = "6" | "4" | "2" | "1" | "0" | "W";

export type Ball = {
  /** Release → arrival at the crease (ms). */
  paceMs: number;
  length: Length;
  /** The side the fielder stands on. */
  fielder: Side;
  /** The perfect moment, in ball time (ms from the start of the run-up). */
  perfectMs: number;
};

/** The same seed always bowls the same 18 balls. */
export function ballStream(seed: number, n = BALLS): Ball[] {
  const r = seeded(seed);
  const out: Ball[] = [];
  for (let i = 0; i < n; i++) {
    const paceMs = r.int(1000, 1500);
    out.push({
      paceMs,
      length: r.pick<Length>(["full", "good", "good", "short"]),
      fielder: r.next() < 0.5 ? "off" : "leg",
      perfectMs: RUNUP_MS + paceMs,
    });
  }
  return out;
}

/** The whole time one ball takes, whatever the player does (ms). */
export const ballCycleMs = (b: Ball) => b.perfectMs + WINDOW_MS + RESULT_MS;

/** Timing error (ms, absolute) → result. 6 inside 45 ms, then 4 / 2 / 1 / dot, and past 330 ms it is out. */
const TABLE: { within: number; token: Token }[] = [
  { within: 45, token: "6" },
  { within: 100, token: "4" },
  { within: 160, token: "2" },
  { within: 230, token: "1" },
  { within: WINDOW_MS, token: "0" },
];

/**
 * The result of a swing. A fielder on the side the shot went turns a 4 or a 2 into a single (a six clears him).
 * Never worse for a smaller error: 6 ≥ everything, then 4/2 (or 1 with the fielder), 1, dot, out.
 */
export function outcome(errorMs: number, side: Side | null, fielderSide: Side): Token {
  const e = Math.abs(errorMs);
  let tok: Token = "W";
  for (const row of TABLE) { if (e <= row.within) { tok = row.token; break; } }
  if ((tok === "4" || tok === "2") && side === fielderSide) tok = "1";
  return tok;
}

export const runsOf = (t: Token) => (t === "W" ? 0 : Number(t));

/** A stable number from a string (FNV-1a). */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** Today's chase for everyone at the property: from the India date (YYYY-MM-DD), 24 … 42. */
export function dailyTarget(isoDate: string): number {
  return 24 + (hash(`super-over|${isoDate}`) % 19);
}

/** Runs, plus 10 for every wicket in hand once the target is reached; never above the server's 150. */
export function scoreOf(runs: number, wickets: number, target: number): number {
  const inHand = Math.max(0, WICKETS - wickets);
  const raw = Math.max(0, runs) + (runs >= target ? inHand * 10 : 0);
  return Math.min(MAX_SCORE, raw);
}
