"use client";
/**
 * The hook that wires a round (roundReducer) to the server (T4): start, the lock, the tab going away, the clock, the end.
 *
 *  - start    `corner_session_start({p_game, p_client_id})` with a fresh UUID (a retry of the same call replays the same round).
 *             Offline, or a network failure, and the owner allows it (`settings.offline_play`) → a practice round with a local
 *             seed and `allowS = min(the game's cap, the seconds left today)`; Carrom on one device is always practice.
 *  - lock     `onWork` (the Notifier's signal) for a kind this person `watches` → the round locks; the server is told 'lock'.
 *  - hidden   the tab hides → pause; it shows again → `corner_busy()`: new work since the round began locks it, else it resumes.
 *  - leaving  `pagehide`, a close, or this screen unmounting during a round → `corner_session_end(..., 'left')`, fired and forgotten.
 *  - clock    wall-clock seconds since the round started against `allowS`; at zero the game is told `timeUp`.
 *  - end      the game's `onEnd` → `corner_session_end(..., 'done')` ('practice' for a practice round that has a session).
 *
 * Which kinds a person watches is the caller's: `watches` is passed in, nothing is derived here from roles.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getClient } from "@/lib/supabase/lazy";
import { BOUNDS, CORNER_NEEDS_DB, cornerMissing, cornerSaid, type Board, type Busy, type GameKey, type LockKind, type SessionEnd, type SessionStart, type SessionStatus } from "@/lib/corner";
import { localSeed, type GameEnd } from "@/lib/corner/kit";
import { onWork } from "@/lib/workSignal";
import { canStart, initialRound, isLive, roundReducer, secondsLeft, type EndReason, type RoundState } from "./roundReducer";

const bestKey = (game: GameKey) => `df-corner-best-${game}`;
const readBest = (game: GameKey): number => {
  try { const n = Number(localStorage.getItem(bestKey(game))); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; } catch { return 0; }
};
const writeBest = (game: GameKey, n: number) => { try { localStorage.setItem(bestKey(game), String(Math.round(n))); } catch { /* private mode */ } };

const STATUSES: readonly string[] = ["done", "locked", "over", "refused", "left", "expired"];
const asEnd = (v: unknown): SessionEnd | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.status !== "string" || !STATUSES.includes(o.status)) return null;
  const n = (x: unknown) => { const k = Number(x); return Number.isFinite(k) ? k : 0; };
  return { ok: o.ok !== false, status: o.status as SessionStatus, score: n(o.score), best: n(o.best), used_s: n(o.used_s), remaining_s: n(o.remaining_s), why: typeof o.why === "string" ? o.why : null };
};

/** Is this the browser failing to reach the server, rather than the server saying no? */
export const isNetworkError = (e: unknown): boolean => {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e ?? "");
  return e instanceof TypeError || /failed to fetch|network|load failed|fetch failed|timed? ?out|offline/i.test(msg);
};

const errWords = (e: unknown, fallback: string): string => {
  if (e && typeof e === "object") {
    const o = e as { code?: string; message?: string };
    if (cornerMissing(o)) return CORNER_NEEDS_DB;
    if (o.message && !isNetworkError(e)) return cornerSaid(o, fallback);
  }
  return isNetworkError(e) ? "Could not reach the server. Check the connection and try again." : fallback;
};

export type UseRound = {
  state: RoundState;
  /** Seconds of the round left by the wall clock; null until a round has started. */
  secondsLeft: number | null;
  /** Begin a round (from idle, a result, a refusal, a lock or an error). */
  start: () => Promise<void>;
  /** For the game: the live score. */
  onScore: (score: number) => void;
  /** For the game: the round is over. Exactly once counts; later calls are ignored. */
  onEnd: (end: GameEnd) => void;
  /** Leave: a round in play is told to the server as 'left'; the state returns to idle. */
  close: () => void;
  /** A live Carrom match began: the round is counted from here (T10). */
  goLive: () => void;
};

export function useRound({ game, board, watches }: { game: GameKey; board: Board; watches: LockKind[] }): UseRound {
  const [state, dispatch] = useReducer(roundReducer, undefined, initialRound);
  const [left, setLeft] = useState<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const clientRef = useRef<SupabaseClient | null>(null);
  const live = useRef({ board, watches, game });
  live.current = { board, watches, game };
  const sentRef = useRef<unknown>(null);
  const leftSent = useRef<string | null>(null);

  /** Tell the server a round was left. Fired and forgotten: the page may be going away, and nothing waits for the answer. */
  const sendLeft = useCallback((session: string, score: number) => {
    if (leftSent.current === session) return;
    leftSent.current = session;
    try {
      const c = clientRef.current;
      if (!c) return;
      void c.rpc("corner_session_end", { p_session: session, p_score: score, p_stats: {}, p_reason: "left" satisfies EndReason }).then(() => {}, () => {});
    } catch { /* the page is going away */ }
  }, []);

  const start = useCallback(async () => {
    if (!canStart(stateRef.current.phase)) return;
    const { board: b, game: g } = live.current;
    const forced = g === "carrom";   // one device, one board: only a live match scores (T10)
    dispatch({ type: "START", practice: forced, localBest: readBest(g) });
    const localStart = () => dispatch({
      type: "STARTED", session: null, seed: localSeed(), practice: true, at: Date.now(),
      allowS: Math.max(10, Math.min(BOUNDS[g].capS, Math.floor(b.remaining_s))),
    });
    const offlineNow = typeof navigator !== "undefined" && navigator.onLine === false;
    if (offlineNow) {
      if (b.settings.offline_play) localStart();
      else dispatch({ type: "FAIL", message: "You are offline. The owner has not switched offline play on." });
      return;
    }
    const clientId = crypto.randomUUID();
    const call = async (): Promise<SessionStart> => {
      const c = clientRef.current ?? await getClient();
      clientRef.current = c;
      const { data, error } = await c.rpc("corner_session_start", { p_game: g, p_client_id: clientId });
      if (error) throw error;
      return data as SessionStart;
    };
    try {
      let a: SessionStart;
      try { a = await call(); }
      catch (e) {
        if (!isNetworkError(e) || navigator.onLine === false) throw e;
        a = await call();   // the same client id: if the first call did reach the server, this replays its round
      }
      if (a && a.ok === true && typeof a.session === "string") {
        const seed = Number(a.seed);
        dispatch({ type: "STARTED", session: a.session, seed: Number.isFinite(seed) ? seed >>> 0 : localSeed(), allowS: Number(a.allow_s) || BOUNDS[g].capS, at: Date.now() });
      } else if (a && a.ok === false && ["off", "game", "break", "limit", "busy"].includes(a.why)) {
        dispatch({ type: "REFUSED", why: a.why, lockUntil: a.lock_until ?? null, nextBreak: a.next_break ?? null });
      } else {
        dispatch({ type: "FAIL", message: "That round has already ended. Start a new one." });
      }
    } catch (e) {
      if (isNetworkError(e) && b.settings.offline_play) localStart();
      else dispatch({ type: "FAIL", message: errWords(e, "Could not start the round.") });
    }
  }, []);

  /* The one call that ends a round, asked for by the reducer (`pending`): 'done', 'practice' or 'lock'. */
  useEffect(() => {
    const p = state.pending, session = state.session;
    if (!p || !session || sentRef.current === p) return;
    sentRef.current = p;
    void (async () => {
      const send = async () => {
        const c = clientRef.current ?? await getClient();
        clientRef.current = c;
        const { data, error } = await c.rpc("corner_session_end", { p_session: session, p_score: p.score, p_stats: p.stats, p_reason: p.reason });
        if (error) throw error;
        const a = asEnd(data);
        if (!a) throw new Error("The score did not come back.");
        return a;
      };
      try {
        let a: SessionEnd;
        try { a = await send(); }
        catch (e) {
          if (!isNetworkError(e) || navigator.onLine === false) throw e;
          await new Promise((r) => setTimeout(r, 1500));
          a = await send();
        }
        dispatch({ type: "ENDED", answer: a });
      } catch (e) {
        dispatch({ type: "FAIL", message: errWords(e, "The score could not be sent.") });
      }
    })();
  }, [state.pending, state.session]);

  /* New work that this person watches locks the round (the Notifier's signal, from this tab or another). */
  useEffect(() => onWork((w) => {
    if (live.current.watches.includes(w.kind)) dispatch({ type: "LOCK", kind: w.kind, at: w.at });
  }), []);

  /* The wall clock: seconds left, and the game told when they are spent. */
  useEffect(() => {
    if (!isLive(state.phase)) return;
    const tick = () => {
      const s = secondsLeft(stateRef.current, Date.now());
      setLeft(s);
      if (s <= 0) dispatch({ type: "TIME_UP" });
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [state.phase, state.startedAt]);

  /* A hidden tab pauses; a shown one asks whether work came in meanwhile. */
  useEffect(() => {
    let alive = true;
    const onVis = () => {
      const s = stateRef.current;
      if (!isLive(s.phase)) return;
      if (document.visibilityState === "hidden") { dispatch({ type: "PAUSE" }); return; }
      void (async () => {
        try {
          const c = clientRef.current ?? await getClient();
          clientRef.current = c;
          const { data, error } = await c.rpc("corner_busy");
          const b = (error ? null : data) as (Busy & { now?: string }) | null;
          if (!alive) return;
          if (b?.lock_until) {
            const until = Date.parse(b.lock_until), serverNow = b.now ? Date.parse(b.now) : Date.now();
            if (until > serverNow) {
              const skew = serverNow - Date.now();
              const at = until - live.current.board.settings.lock_minutes * 60000 - skew;   // when the work came in, on this device's clock
              if (at >= stateRef.current.startedAt) { dispatch({ type: "LOCK", kind: b.kind, at }); return; }
            }
          }
        } catch { /* offline: nothing to ask — carry on */ }
        if (alive) dispatch({ type: "RESUME" });
      })();
    };
    const onHide = () => {
      const s = stateRef.current;
      if (s.session && isLive(s.phase)) sendLeft(s.session, s.score);
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
      onHide();   // this screen is going away in the middle of a round
    };
  }, [sendLeft]);

  /* A practice round keeps its best on this device. */
  useEffect(() => {
    const r = state.result;
    if (state.phase === "result" && state.practice && r?.newBest) writeBest(live.current.game, r.best);
  }, [state.phase, state.practice, state.result]);

  const onScore = useCallback((score: number) => dispatch({ type: "SCORE", score }), []);
  const onEnd = useCallback((end: GameEnd) => dispatch({ type: "END", score: end.score, stats: end.stats }), []);
  const goLive = useCallback(() => dispatch({ type: "LIVE" }), []);
  const close = useCallback(() => {
    const s = stateRef.current;
    if (s.session && isLive(s.phase)) sendLeft(s.session, s.score);
    dispatch({ type: "CLOSE" });
  }, [sendLeft]);

  return { state, secondsLeft: state.phase === "idle" || state.phase === "starting" ? null : left, start, onScore, onEnd, close, goLive };
}
