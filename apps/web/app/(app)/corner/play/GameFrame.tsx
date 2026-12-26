"use client";
/**
 * The pane every break game plays in (T4; look 2026-12-26): the whole screen at every width — no popup, no card. It owns the round's life
 * (`useRound`) and nothing about the game itself — the game gets `GameProps` and calls `onScore` / `onStat` / `onEnd`.
 *
 * Layers: the world's photograph, the stage (the game, or a dark sheet — Ready, Not now, error, result, sending, the lock), and the bar over
 * both (close, score, the ring clock, the game's own number, sound). The frame sets `--hud-h` / `--hud-top` (Game.module.css): a game pads its
 * root by `var(--hud-top)`. The colours are the world's own (`worldVars`), so the frame looks the same in all four themes.
 *
 * Opened by `CornerGames` with `history.pushState({ cornerGame: key }, "", "?tab=games&game=" + key)`; the browser's Back
 * button, Escape and the close button all end up in `onClose`, and closing in the middle of a round tells the server 'left'.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes } from "react";
import { Loader2, Trophy, Volume2, VolumeX, X } from "lucide-react";
import { cn } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import { MIN_START_S, gameLabel, minutesLeft, type Board, type CornerDish, type GameKey, type LockKind } from "@/lib/corner";
import { setSfxMuted, sfxMuted, type GameEnd } from "@/lib/corner/kit";
import { worldVars } from "@/lib/corner/art/palette";
import type { Scene } from "@/lib/corner/art/pictures";
import { gameFont } from "./gameFont";
import { GAME_COMPONENTS } from "./registry";
import { LockOverlay } from "./LockOverlay";
import { WorldBackdrop } from "./WorldBackdrop";
import { GameButton, RingClock, Sheet, Stat } from "./hud";
import s from "./Game.module.css";
import { useRound } from "./useRound";
import type { RefusalWhy, RoundResult } from "./roundReducer";

/** What the Ready sheet says and shows, and the name of the game's own number on the bar. */
const ABOUT: Record<GameKey, { picture: Scene; how: string; stat: string }> = {
  kitchen_rush: { picture: "kitchen", stat: "Tickets", how: "Tap a plate, then the ticket that needs it. A wrong plate or a late ticket costs a heart. You have three." },
  menu_master: { picture: "menu", stat: "Dish", how: "Look at the dish and tap its price. Ten seconds each, and a quick answer scores more." },
  double_up: { picture: "double", stat: "Biggest", how: "Swipe, or use the arrow keys. Matching dishes join and double. Make the biggest one you can in three minutes." },
};

/** The result's three facts, from what the game handed back. */
function factsOf(game: GameKey, stats: Record<string, unknown>): { label: string; value: string }[] {
  const n = (k: string) => { const v = Number(stats[k]); return Number.isFinite(v) ? v.toLocaleString("en-IN") : "0"; };
  if (game === "kitchen_rush") return [{ label: "tickets served", value: n("tickets") }, { label: "plates sent", value: n("dishes") }, { label: "best run", value: n("bestStreak") }];
  if (game === "double_up") return [{ label: "biggest dish", value: n("biggest") }, { label: "moves", value: n("moves") }];
  const all = Array.isArray(stats.answers) ? stats.answers.length : 0;
  const missed = Array.isArray(stats.missed) ? stats.missed.length : 0;
  return [{ label: "right", value: `${all - missed}/${all}` }, { label: "to learn", value: String(missed) }];
}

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
  const vars = useMemo(() => worldVars(game) as CSSProperties, [game]);
  const about = ABOUT[game];

  /* the game's own number, and what it hands back for the result's facts */
  const [stat, setStat] = useState("");
  const [facts, setFacts] = useState<{ label: string; value: string }[]>([]);
  const { onEnd } = round;
  const end = useCallback((e: GameEnd) => { setFacts(factsOf(game, e.stats)); onEnd(e); }, [game, onEnd]);
  const begin = () => { setStat(""); setFacts([]); void round.start(); };

  const gameEl = Game && (
    <Game seed={state.seed} allowS={state.allowS} practice={state.practice} paused={phase !== "playing"} timeUp={state.timeUp}
      menu={menu} onScore={round.onScore} onStat={setStat} onEnd={end}
      session={state.session} locked={phase === "locked"} />
  );

  return (
    <div className={cn(gameFont.variable, s.scope)} style={vars}
      role="dialog" aria-modal="true" aria-label={label} data-no-gesture data-corner-frame={game} data-corner-world={game}>
      <WorldBackdrop world={game} />

      {/* the stage */}
      <div className={s.stage} style={{ touchAction: "none" }} data-no-gesture data-frame-stage>
        {playing && <div className={s.fill} key={state.startedAt}>{gameEl}</div>}
        {phase === "ending" && (
          <Panel role="status" data-frame-sending>
            <span className={s.sending}><Loader2 size={22} className={cn("animate-spin", s.spin)} aria-hidden /> Sending your score…</span>
          </Panel>
        )}
        {phase === "locked" && <LockOverlay kind={state.lock?.kind ?? null} onBack={requestClose} onLeave={() => finishRef.current()} />}

        {(phase === "idle" || phase === "starting") && (
          <Panel picture={about.picture}>
            <h2 className={s.title}>{label}</h2>
            <p className={s.text}>{about.how}</p>
            <p className={s.strong}>
              {offline ? "You are offline. This round is practice and is not counted."
                : `You have ${minutesLeft(board.remaining_s)} min left today.`}
            </p>
            <div className={s.acts}><GameButton loading={phase === "starting"} onClick={begin} data-frame-start>Start</GameButton></div>
          </Panel>
        )}

        {phase === "refused" && state.refusal && (
          <Panel>
            <h2 className={s.title}>Not now</h2>
            <p className={s.text} data-frame-refusal>{refusalWords(state.refusal.why, state.refusal.lockUntil, state.refusal.nextBreak)}</p>
            <div className={s.acts}><GameButton tone="quiet" onClick={requestClose}>Back to games</GameButton></div>
          </Panel>
        )}

        {phase === "error" && (
          <Panel>
            <h2 className={s.title}>Something went wrong</h2>
            <p className={s.text} data-frame-error>{state.message}</p>
            <div className={s.acts}>
              <GameButton tone="quiet" onClick={requestClose}>Back to games</GameButton>
              <GameButton onClick={begin}>Try again</GameButton>
            </div>
          </Panel>
        )}

        {phase === "result" && r && (
          <Panel>
            <h2 className={s.title}>Your score</h2>
            <div className={s.big} translate="no" data-frame-result-score>{score(r.score)}</div>
            {r.newBest && <div className={s.badge} data-frame-newbest><Trophy size={17} aria-hidden />New best!</div>}
            <p className={s.strong} data-frame-status={r.status}>{resultWords(r)}</p>
            {r.best > 0 && !r.newBest && <p className={s.text}>Your best: <span translate="no">{score(r.best)}</span></p>}
            {facts.length > 0 && (
              <dl className={s.facts} data-frame-facts>
                {facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd translate="no">{f.value}</dd></div>)}
              </dl>
            )}
            <div className={s.acts}>
              <GameButton tone="quiet" onClick={requestClose} data-frame-back>Back to games</GameButton>
              {again && <GameButton onClick={begin} data-frame-again>Play again</GameButton>}
            </div>
          </Panel>
        )}
      </div>

      {/* the bar: floats over the scene; it lets taps through, its controls do not */}
      <div className={s.hud} data-frame-hud>
        <GameButton tone="icon" onClick={requestClose} aria-label="Close the game" data-frame-close><X size={24} aria-hidden /></GameButton>
        {playing && (
          <>
            <Stat label={state.practice ? "Practice score" : "Score"} value={score(shownScore)} labelAttrs={state.practice ? { "data-practice-chip": true } : undefined} valueAttrs={{ "data-frame-score": true }} />
            <RingClock text={secs === null ? "–:––" : mmss(secs)} left={secs === null ? 1 : secs / Math.max(1, state.allowS)} low={secs !== null && secs <= 10 && phase === "playing"} />
            <Stat end label={about.stat} value={stat || "0"} valueAttrs={{ "data-frame-stat": true }} />
          </>
        )}
        <GameButton tone="icon" className={s.sound} onClick={() => { const m = !muted; setSfxMuted(m); setMuted(m); }} aria-pressed={muted} aria-label={muted ? "Sound is off. Turn it on" : "Sound is on. Turn it off"} data-frame-sound>
          {muted ? <VolumeX size={23} aria-hidden /> : <Volume2 size={23} aria-hidden />}
        </GameButton>
      </div>
    </div>
  );
}

/** A dark sheet over the dimmed scene; it scrolls when the screen is short. */
function Panel({ children, picture, ...rest }: HTMLAttributes<HTMLDivElement> & { picture?: Scene }) {
  return <div className={s.scrim} {...rest}><Sheet picture={picture}>{children}</Sheet></div>;
}
