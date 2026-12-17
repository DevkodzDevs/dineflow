"use client";
/**
 * The pane every break game plays in (T4, look T3): the whole screen at every width — no popup, no card. It owns the round's life
 * (`useRound`) and nothing about the game itself — the game gets `GameProps` and calls `onScore` / `onEnd`.
 *
 * Layers: the world's backdrop, the stage (the game, or a paper card — Ready, Not now, error, result, sending, the lock), and the HUD
 * floating over both (close, title, score and time chips, sound). The frame sets `--hud-h` / `--hud-top` (Game.module.css): a new-look game
 * pads its root by `var(--hud-top)`; an old one (not in `NEW_LOOK`) plays in a rounded theme-coloured card below the HUD. The colours are
 * the world's own (`worldVars`), so the frame looks the same in all four themes.
 *
 * Opened by `CornerGames` with `history.pushState({ cornerGame: key }, "", "?tab=games&game=" + key)`; the browser's Back
 * button, Escape and the close button all end up in `onClose`, and closing in the middle of a round tells the server 'left'.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { CircleDot, Flame, Loader2, Target, Trophy, UtensilsCrossed, Volume2, VolumeX, X, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import { MIN_START_S, gameLabel, minutesLeft, type Board, type CornerDish, type GameKey, type LockKind } from "@/lib/corner";
import { setSfxMuted, sfxMuted } from "@/lib/corner/kit";
import { worldVars } from "@/lib/corner/art/palette";
import { baloo } from "./gameFont";
import { GAME_COMPONENTS, NEW_LOOK } from "./registry";
import { LockOverlay } from "./LockOverlay";
import { WorldBackdrop } from "./WorldBackdrop";
import { Chip, GameButton, PaperCard, Pill, Tag } from "./hud";
import s from "./Game.module.css";
import { useRound } from "./useRound";
import type { RefusalWhy, RoundResult } from "./roundReducer";

/** The mascot on the Ready and result cards: its own chunk, never part of the Corner page's (look.test.ts). A blank slot holds its place while it loads. */
const PanelArt = dynamic(() => import("./PanelArt"), { ssr: false, loading: () => <span className={s.mascotSlot} aria-hidden /> });

/** The title pill's picture and disc colour, from the world's own variables (the same icons the lobby cards use). */
const PILL: Record<GameKey, { icon: LucideIcon; disc: string }> = {
  menu_master: { icon: UtensilsCrossed, disc: "var(--g-pip-now)" },
  super_over: { icon: Target, disc: "var(--g-four)" },
  kitchen_rush: { icon: Flame, disc: "var(--g-combo-2)" },
  carrom: { icon: CircleDot, disc: "var(--g-turn)" },
};

const score = (n: number) => n.toLocaleString("en-IN");
const mmss = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;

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
  const fresh = NEW_LOOK.has(game);
  const vars = useMemo(() => worldVars(game) as CSSProperties, [game]);
  const pill = PILL[game];
  const PillIcon = pill.icon;
  /* the mascot's mood on the result card: cheering for a new best, sorry when the round did not count */
  const resultMood = !r ? "idle" : r.newBest ? "cheer" : r.status === "done" || r.status === "practice" ? "idle" : "oops";

  const gameEl = (
    <Game seed={state.seed} allowS={state.allowS} practice={state.practice} paused={phase !== "playing"} timeUp={state.timeUp}
      menu={menu} onScore={round.onScore} onEnd={round.onEnd}
      session={state.session} locked={phase === "locked"} onLive={round.goLive} />
  );

  return (
    <div className={cn(baloo.variable, s.scope)} style={vars}
      role="dialog" aria-modal="true" aria-label={label} data-no-gesture data-corner-frame={game} data-corner-world={game}>
      <WorldBackdrop world={game} />

      {/* the stage */}
      <div className={s.stage} style={{ touchAction: "none" }} data-no-gesture data-frame-stage>
        {playing && (fresh
          ? <div className={s.fill} key={state.startedAt}>{gameEl}</div>
          : <div className={s.legacy} key={state.startedAt}><div className={s.fill}>{gameEl}</div></div>)}
        {phase === "ending" && (
          <div className={s.scrim} role="status" data-frame-sending>
            <PaperCard>
              <span className={s.sending}><Loader2 size={22} className={cn("animate-spin", s.spin)} aria-hidden /> Sending your score…</span>
            </PaperCard>
          </div>
        )}
        {phase === "locked" && <LockOverlay kind={state.lock?.kind ?? null} onBack={requestClose} onLeave={() => finishRef.current()} />}

        {(phase === "idle" || phase === "starting") && (
          <Panel game={game} mood="idle">
            <h3 className={s.cardTitle}>Ready?</h3>
            <p className={s.cardText}>
              {game === "carrom"
                ? "Play a colleague on their own phone and the match counts. Against the computer, or two on one device, is practice."
                : offline ? "You are offline. This round is practice and is not counted."
                  : `You have ${minutesLeft(board.remaining_s)} min left today.`}
            </p>
            <GameButton size="lg" block loading={phase === "starting"} onClick={() => void round.start()} data-frame-start>Start</GameButton>
          </Panel>
        )}

        {phase === "refused" && state.refusal && (
          <Panel>
            <h3 className={s.cardTitle}>Not now</h3>
            <p className={s.cardText} data-frame-refusal>{refusalWords(state.refusal.why, state.refusal.lockUntil, state.refusal.nextBreak)}</p>
            <GameButton tone="soft" size="lg" block onClick={requestClose}>Back to games</GameButton>
          </Panel>
        )}

        {phase === "error" && (
          <Panel>
            <h3 className={s.cardTitle}>Something went wrong</h3>
            <p className={s.cardText} data-frame-error>{state.message}</p>
            <GameButton size="lg" block onClick={() => void round.start()}>Try again</GameButton>
            <GameButton tone="soft" size="lg" block onClick={requestClose}>Back to games</GameButton>
          </Panel>
        )}

        {phase === "result" && r && (
          <Panel game={game} mood={resultMood}>
            <div className={s.cardLabel}>Your score</div>
            <div className={s.cardScore} translate="no" data-frame-result-score>{score(r.score)}</div>
            {r.newBest && <div className={s.badge} data-frame-newbest><Trophy size={18} aria-hidden />New best!</div>}
            <p className={s.cardStatus} data-frame-status={r.status}>{resultWords(r)}</p>
            {r.best > 0 && !r.newBest && <p className={s.cardText}>Your best: <span translate="no">{score(r.best)}</span></p>}
            {again && <GameButton size="lg" block onClick={() => void round.start()} data-frame-again>Play again</GameButton>}
            <GameButton tone="soft" size="lg" block onClick={requestClose} data-frame-back>Back to games</GameButton>
          </Panel>
        )}
      </div>

      {/* the HUD: floats over the scene; the bar lets taps through, its controls do not */}
      <div className={s.hud} data-frame-hud>
        <GameButton tone="white" size="icon" onClick={requestClose} aria-label="Close the game" data-frame-close><X size={22} aria-hidden /></GameButton>
        <Pill icon={<PillIcon size={18} aria-hidden />} disc={pill.disc} compact={playing} heading>{label}</Pill>
        {state.practice && phase !== "idle" && <Tag data-practice-chip>Practice</Tag>}
        {game === "carrom" && playing && !state.practice && <Tag live data-frame-live>Live</Tag>}
        <div className={s.spacer} />
        {playing && game !== "carrom" && <Chip label="Score" value={score(shownScore)} valueAttrs={{ "data-frame-score": true }} />}
        {playing && <Chip label="Time" value={secs === null ? "–:––" : mmss(secs)} danger={secs !== null && secs <= 10 && phase === "playing"} valueAttrs={{ "data-frame-time": true }} />}
        <GameButton tone="dark" size="icon" onClick={() => { const m = !muted; setSfxMuted(m); setMuted(m); }} aria-pressed={muted} aria-label={muted ? "Sound is off. Turn it on" : "Sound is on. Turn it off"} data-frame-sound>
          {muted ? <VolumeX size={20} aria-hidden /> : <Volume2 size={20} aria-hidden />}
        </GameButton>
      </div>
    </div>
  );
}

/** A paper card of words and buttons on the stage; with a `game` and a `mood` the corner's mascot peeks over its top edge. */
function Panel({ children, game, mood }: { children: ReactNode; game?: GameKey; mood?: "idle" | "cheer" | "oops" }) {
  return (
    <div className={s.panel}>
      <PaperCard mascot={game ? <PanelArt game={game} mood={mood} /> : undefined}>{children}</PaperCard>
    </div>
  );
}
