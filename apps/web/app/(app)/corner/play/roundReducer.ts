/**
 * The life of one round of a break game (Staff corner, T4) — pure, no React, no network.
 *
 *   idle → starting → playing ⇄ paused → ending → result
 *                  ↘ refused                ↘ (a LOCK from playing or paused) locked
 *   any phase after idle → error (FAIL); CLOSE → idle
 *
 * `useRound` feeds it events and carries out what `pending` asks for (the one call to `corner_session_end`).
 * A practice round (offline, or a game that only scores in a live match) has no session unless the server was reached;
 * with no session it never talks to the server. The score of a locked round is never sent as 'done'.
 */
import type { LockKind, SessionEnd, SessionStatus } from "@/lib/corner";

export type EndReason = "done" | "lock" | "left" | "practice";
export type RoundPhase = "idle" | "starting" | "playing" | "paused" | "ending" | "result" | "refused" | "locked" | "error";
export type RefusalWhy = "off" | "game" | "break" | "limit" | "busy";

export type RoundResult = {
  /** The server's word, or "practice" for a round that is never counted. */
  status: SessionStatus | "practice";
  score: number;
  best: number;
  /** The best was just beaten (or set). */
  newBest: boolean;
  why: string | null;
  /** Minutes left today, in seconds, when the server said. */
  remainingS: number | null;
};

export type Pending = { reason: EndReason; score: number; stats: Record<string, unknown> };

export type RoundState = {
  phase: RoundPhase;
  /** Never counted: offline, or Carrom on one device. */
  practice: boolean;
  /** The server's round, when there is one. */
  session: string | null;
  seed: number;
  allowS: number;
  /** When the round began, in this device's clock (ms). */
  startedAt: number;
  score: number;
  /** The seconds are spent: the game is told to end at once. */
  timeUp: boolean;
  /** This device's best for a practice round (before this round). */
  localBest: number;
  refusal: { why: RefusalWhy; lockUntil: string | null; nextBreak: string | null } | null;
  lock: { kind: LockKind | null; at: number } | null;
  result: RoundResult | null;
  message: string | null;
  /** What the hook still has to send to the server. */
  pending: Pending | null;
};

export type RoundEvent =
  | { type: "START"; practice: boolean; localBest: number }
  | { type: "STARTED"; session: string | null; seed: number; allowS: number; at: number; practice?: boolean }
  | { type: "REFUSED"; why: RefusalWhy; lockUntil?: string | null; nextBreak?: string | null }
  | { type: "PAUSE" }
  | { type: "RESUME" }
  | { type: "SCORE"; score: number }
  | { type: "LOCK"; kind: LockKind | null; at: number }
  | { type: "TIME_UP" }
  /** A live Carrom match began: a round with a server session is no longer practice, and its end is the server's word. */
  | { type: "LIVE" }
  | { type: "END"; score: number; stats?: Record<string, unknown> }
  | { type: "ENDED"; answer: SessionEnd }
  | { type: "FAIL"; message: string }
  | { type: "CLOSE" };

export const initialRound = (): RoundState => ({
  phase: "idle", practice: false, session: null, seed: 0, allowS: 0, startedAt: 0, score: 0, timeUp: false, localBest: 0,
  refusal: null, lock: null, result: null, message: null, pending: null,
});

/** A phase from which a new round may begin. */
export const canStart = (p: RoundPhase): boolean => p === "idle" || p === "result" || p === "refused" || p === "locked" || p === "error";
/** A phase in which the round is alive on screen. */
export const isLive = (p: RoundPhase): boolean => p === "playing" || p === "paused";

const cleanScore = (n: unknown): number => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v > 0 ? v : 0;
};

export function roundReducer(s: RoundState, e: RoundEvent): RoundState {
  switch (e.type) {
    case "START":
      if (!canStart(s.phase)) return s;
      return { ...initialRound(), phase: "starting", practice: e.practice, localBest: cleanScore(e.localBest) };

    case "STARTED":
      if (s.phase !== "starting") return s;
      return {
        ...s, phase: "playing", session: e.session, seed: e.seed, allowS: Math.max(1, Math.round(e.allowS)), startedAt: e.at,
        practice: (e.practice ?? s.practice) || e.session === null,
      };

    case "REFUSED":
      if (s.phase !== "starting") return s;
      return { ...s, phase: "refused", refusal: { why: e.why, lockUntil: e.lockUntil ?? null, nextBreak: e.nextBreak ?? null } };

    case "PAUSE":
      return s.phase === "playing" ? { ...s, phase: "paused" } : s;

    case "RESUME":
      return s.phase === "paused" ? { ...s, phase: "playing" } : s;

    case "SCORE":
      return isLive(s.phase) ? { ...s, score: cleanScore(e.score) } : s;

    case "LOCK": {
      if (!isLive(s.phase)) return s;
      if (e.at < s.startedAt) return s;   // work that came before this round began does not count against it
      return {
        ...s, phase: "locked", lock: { kind: e.kind, at: e.at },
        // a locked round is told to the server as 'lock', never as 'done'; one with no session has nothing to tell
        pending: s.session ? { reason: "lock", score: 0, stats: {} } : null,
      };
    }

    case "TIME_UP":
      return isLive(s.phase) && !s.timeUp ? { ...s, timeUp: true } : s;

    case "LIVE":
      return isLive(s.phase) && s.session ? { ...s, practice: false } : s;

    case "END": {
      if (!isLive(s.phase)) return s;   // a second END, or one after a lock, is ignored
      const score = cleanScore(e.score);
      if (!s.session) {
        const best = Math.max(s.localBest, score);
        return {
          ...s, phase: "result", score,
          result: { status: "practice", score, best, newBest: score > s.localBest, why: null, remainingS: null },
        };
      }
      return { ...s, phase: "ending", score, pending: { reason: s.practice ? "practice" : "done", score, stats: e.stats ?? {} } };
    }

    case "ENDED": {
      const a = e.answer;
      if (s.phase === "locked") return { ...s, pending: null };   // the server has been told; the lock stays on screen
      if (s.phase !== "ending") return s;
      const remainingS = Number.isFinite(Number(a.remaining_s)) ? Number(a.remaining_s) : null;
      if (s.practice) {
        const best = Math.max(s.localBest, s.score);
        return {
          ...s, phase: "result", pending: null,
          result: { status: "practice", score: s.score, best, newBest: s.score > s.localBest, why: null, remainingS },
        };
      }
      if (a.status === "locked") {
        return { ...s, phase: "locked", pending: null, lock: s.lock ?? { kind: null, at: s.startedAt }, result: { status: "locked", score: 0, best: cleanScore(a.best), newBest: false, why: a.why, remainingS } };
      }
      const score = a.status === "done" ? cleanScore(a.score) : 0;
      const best = cleanScore(a.best);
      return {
        ...s, phase: "result", pending: null,
        result: { status: a.status, score: a.status === "done" ? score : s.score, best, newBest: a.status === "done" && score > 0 && best === score, why: a.why, remainingS },
      };
    }

    case "FAIL":
      if (s.phase === "idle") return s;
      // a lock keeps its screen when the report of it fails: the person still has to go back to work
      if (s.phase === "locked") return { ...s, pending: null };
      if (s.phase === "result") return s;
      return { ...s, phase: "error", message: e.message, pending: null };

    case "CLOSE":
      return initialRound();
  }
}

/** Seconds of the round left, by the wall clock — never negative. */
export const secondsLeft = (s: Pick<RoundState, "allowS" | "startedAt">, nowMs: number): number =>
  Math.max(0, s.allowS - Math.floor((nowMs - s.startedAt) / 1000));
