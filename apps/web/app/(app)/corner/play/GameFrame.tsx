"use client";
/**
 * The pane every break game plays in (T4): a full screen on a phone, a centred card from 834 px up. It owns the round's
 * life (`useRound`) and nothing about the game itself — the game gets `GameProps` and calls `onScore` / `onEnd`.
 *
 * Opened by `CornerGames` with `history.pushState({ cornerGame: key }, "", "?tab=games&game=" + key)`; the browser's Back
 * button, Escape and the close button all end up in `onClose`, and closing in the middle of a round tells the server 'left'.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, Volume2, VolumeX, X } from "lucide-react";
import { Button, cn } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import { MIN_START_S, gameLabel, minutesLeft, type Board, type CornerDish, type GameKey, type LockKind } from "@/lib/corner";
import { setSfxMuted, sfxMuted } from "@/lib/corner/kit";
import { GAME_COMPONENTS } from "./registry";
import { LockOverlay } from "./LockOverlay";
import { useRound } from "./useRound";
import type { RefusalWhy, RoundResult } from "./roundReducer";

const score = (n: number) => n.toLocaleString("en-IN");
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const RESULT_WORDS: Record<RoundResult["status"], string> = {
  done: "Counted on the board",
  locked: "New work came in — not counted",
  over: "Took too long — not counted",
  refused: "Not counted",
  left: "The round ended — not counted",
  expired: "The round ended — not counted",
  practice: "Practice — not counted",
};
const resultWords = (r: RoundResult) => (r.status === "refused" && r.why ? `Not counted: ${r.why}` : RESULT_WORDS[r.status]);

function refusalWords(why: RefusalWhy, lockUntil: string | null, nextBreak: string | null): string {
  switch (why) {
    case "off": return "Games are switched off.";
    case "game": return "That game is not on today.";
    case "break": return nextBreak ? `It is not break time. Games open at ${fmtTime(nextBreak)}.` : "It is not break time.";
    case "limit": return "Today's minutes are used. The games are back tomorrow.";
    case "busy": return lockUntil ? `New work came in. Games open at ${fmtTime(lockUntil)}.` : "New work came in. Try again in a few minutes.";
  }
}

export function GameFrame({ game, board, menu, watches, onClose, onDone }: {
  game: GameKey;
  board: Board;
  menu: CornerDish[];
  watches: LockKind[];
  onClose: () => void;
  /** A round has ended: `counted` is true when the server put its score on the board. */
  onDone?: (counted: boolean) => void;
}) {
  const round = useRound({ game, board, watches });
  const { state } = round;
  const Game = GAME_COMPONENTS[game];
  const label = gameLabel(game);

  /* sound: read after mount (the saved choice is the browser's) */
  const [muted, setMuted] = useState(false);
  useEffect(() => { setMuted(sfxMuted()); }, []);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const sync = () => setOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    sync();
    window.addEventListener("online", sync); window.addEventListener("offline", sync);
    return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", sync); };
  }, []);

  /* closing: Back, Escape and the × all end here; the round in play is told 'left' */
  const closed = useRef(false);
  const finish = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    round.close();
    onClose();
  }, [round, onClose]);
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const requestClose = useCallback(() => {
    // the frame was opened with a history entry: go back through it, and popstate closes. Opened some other way: just close.
    if (typeof history !== "undefined" && (history.state as { cornerGame?: string } | null)?.cornerGame === game) history.back();
    else finishRef.current();
  }, [game]);
  useEffect(() => {
    const pop = () => finishRef.current();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); requestClose(); } };
    window.addEventListener("popstate", pop);
    window.addEventListener("keydown", key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("popstate", pop); window.removeEventListener("keydown", key); document.body.style.overflow = prev; };
  }, [requestClose]);

  /* tell the screen behind when a round has ended */
  const told = useRef<RoundResult | null>(null);
  useEffect(() => {
    if (state.phase === "result" && state.result && told.current !== state.result) {
      told.current = state.result;
      onDone?.(state.result.status === "done");
    }
  }, [state.phase, state.result, onDone]);

  const phase = state.phase;
  const playing = phase === "playing" || phase === "paused" || phase === "ending" || phase === "locked";
  const r = state.result;
  const shownScore = phase === "result" && r ? r.score : state.score;
  const secs = round.secondsLeft;
  const again = !!r && r.status !== "locked" && (r.remainingS === null || r.remainingS >= MIN_START_S) && board.remaining_s >= MIN_START_S;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col md:items-center md:justify-center bg-[var(--color-bg)] md:bg-[color-mix(in_srgb,var(--color-bg)_72%,transparent)] md:backdrop-blur-sm pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:p-6"
      role="dialog" aria-modal="true" aria-label={label} data-no-gesture data-corner-frame={game}>
      <div className="flex flex-col flex-1 min-h-0 w-full md:flex-none md:max-w-[960px] md:h-[min(640px,calc(100dvh-48px))] md:rounded-3xl md:border md:border-[var(--color-separator)] md:shadow-[var(--shadow-pop)] bg-[var(--color-card)] overflow-hidden">
        {/* header */}
        <div className="flex items-center gap-2 px-2 sm:px-3 min-h-[56px] border-b border-[var(--color-separator)] shrink-0">
          <button type="button" onClick={requestClose} aria-label="Close the game" className="h-11 w-11 shrink-0 grid place-items-center rounded-full hover:bg-[var(--color-fill)]" data-frame-close><X size={20} aria-hidden /></button>
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <h2 className="text-base font-semibold truncate">{label}</h2>
            {state.practice && phase !== "idle" && <span className="shrink-0 rounded-full bg-[var(--color-fill)] text-[var(--color-label-2)] text-[11px] font-bold px-2 py-0.5" data-practice-chip>Practice</span>}
          </div>
          {playing && (
            <div className="shrink-0 flex items-center gap-3">
              <div className="text-right leading-tight">
                <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--color-label-3)]">Score</div>
                <div className="num text-lg font-semibold" translate="no" data-frame-score>{score(shownScore)}</div>
              </div>
              <div className="text-right leading-tight min-w-[3.25rem]">
                <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--color-label-3)]">Time</div>
                <div className={cn("num text-lg font-semibold", secs !== null && secs <= 10 && phase === "playing" ? "text-[var(--color-red)]" : "")} translate="no" data-frame-time>{secs === null ? "–:––" : mmss(secs)}</div>
              </div>
            </div>
          )}
          <button type="button" onClick={() => { const m = !muted; setSfxMuted(m); setMuted(m); }} aria-pressed={muted} aria-label={muted ? "Sound is off. Turn it on" : "Sound is on. Turn it off"}
            className="h-11 w-11 shrink-0 grid place-items-center rounded-full hover:bg-[var(--color-fill)] text-[var(--color-label-2)]" data-frame-sound>
            {muted ? <VolumeX size={18} aria-hidden /> : <Volume2 size={18} aria-hidden />}
          </button>
        </div>

        {/* the stage */}
        <div className="relative flex-1 min-h-0" style={{ touchAction: "none" }} data-no-gesture data-frame-stage>
          {playing && (
            <div className="absolute inset-0" key={state.startedAt}>
              <Game seed={state.seed} allowS={state.allowS} practice={state.practice} paused={phase !== "playing"} timeUp={state.timeUp}
                menu={menu} onScore={round.onScore} onEnd={round.onEnd}
                session={state.session} locked={phase === "locked"} onLive={round.goLive} />
            </div>
          )}
          {phase === "ending" && (
            <div className="absolute inset-0 z-10 grid place-items-center bg-[color-mix(in_srgb,var(--color-bg)_70%,transparent)]" role="status" data-frame-sending>
              <span className="flex items-center gap-2 text-sm font-semibold"><Loader2 size={18} className="animate-spin" aria-hidden /> Sending your score…</span>
            </div>
          )}
          {phase === "locked" && <LockOverlay kind={state.lock?.kind ?? null} onBack={requestClose} onLeave={() => finishRef.current()} />}

          {(phase === "idle" || phase === "starting") && (
            <Panel>
              <h3 className="text-xl font-semibold">Ready?</h3>
              <p className="text-sm text-[var(--color-label-2)]">
                {game === "carrom"
                  ? "Play a colleague on their own phone and the match counts. Against the computer, or two on one device, is practice."
                  : offline ? "You are offline. This round is practice and is not counted."
                    : `You have ${minutesLeft(board.remaining_s)} min left today.`}
              </p>
              <Button type="button" size="lg" className="w-full" loading={phase === "starting"} onClick={() => void round.start()} data-frame-start>Start</Button>
            </Panel>
          )}

          {phase === "refused" && state.refusal && (
            <Panel>
              <h3 className="text-xl font-semibold">Not now</h3>
              <p className="text-sm text-[var(--color-label-2)] break-words" data-frame-refusal>{refusalWords(state.refusal.why, state.refusal.lockUntil, state.refusal.nextBreak)}</p>
              <Button type="button" variant="gray" size="lg" className="w-full" onClick={requestClose}>Back to games</Button>
            </Panel>
          )}

          {phase === "error" && (
            <Panel>
              <h3 className="text-xl font-semibold">Something went wrong</h3>
              <p className="text-sm text-[var(--color-label-2)] break-words" data-frame-error>{state.message}</p>
              <Button type="button" size="lg" className="w-full" onClick={() => void round.start()}>Try again</Button>
              <Button type="button" variant="gray" size="lg" className="w-full" onClick={requestClose}>Back to games</Button>
            </Panel>
          )}

          {phase === "result" && r && (
            <Panel>
              <div className="text-[13px] font-semibold text-[var(--color-label-2)]">Your score</div>
              <div className="num text-5xl font-semibold" translate="no" data-frame-result-score>{score(r.score)}</div>
              {r.newBest && <div className="inline-flex rounded-full bg-[var(--color-green-2)] text-[var(--color-green)] text-sm font-bold px-3 py-1" data-frame-newbest>New best!</div>}
              <p className="text-sm font-semibold break-words" data-frame-status={r.status}>{resultWords(r)}</p>
              {r.best > 0 && !r.newBest && <p className="text-xs text-[var(--color-label-2)]">Your best: <span className="num" translate="no">{score(r.best)}</span></p>}
              <div className="flex flex-col gap-2 pt-1">
                {again && <Button type="button" size="lg" className="w-full" onClick={() => void round.start()} data-frame-again>Play again</Button>}
                <Button type="button" variant="gray" size="lg" className="w-full" onClick={requestClose} data-frame-back>Back to games</Button>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

/** A centred card of words and buttons on the stage. */
function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 overflow-y-auto grid place-items-center p-5">
      <div className="w-full max-w-[22rem] min-w-0 text-center space-y-3">{children}</div>
    </div>
  );
}
