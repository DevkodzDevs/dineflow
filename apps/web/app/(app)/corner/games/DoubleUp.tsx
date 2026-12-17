"use client";

/**
 * Double Up — a three-minute slide-and-join puzzle on a tray of plates (rules, scoring and the server's bounds: `lib/corner/doubleUp.ts`).
 * Swipe, the arrow keys or WASD slide every plate; two the same join into one. Plates are DOM cards moved by transform (the colours
 * and the dish pictures: `lib/corner/art/doubleUp.ts`); every number is real text. Same seed and same moves, same game.
 *
 * The frame hands over `timeUp` when the three minutes are spent (end at once) — and the game ends itself when no move is left,
 * after a short "No moves left" beat, and never before ten seconds of wall time (the server's floor).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { RotateCcw } from "lucide-react";
import { buzz, localSeed, sfx, type GameProps } from "@/lib/corner/kit";
import { CELLS, SIZE, endStats, move, newGame, type Dir, type Game } from "@/lib/corner/doubleUp";
import { TRAY_VARS, faceVars, iconOf } from "@/lib/corner/art/doubleUp";
import { Art } from "../play/Art";
import { BigWord, Chip, GameButton } from "../play/hud";
import s from "./DoubleUp.module.css";

const SWIPE_PX = 24;
const MIN_WALL_MS = 10_000;
const OVER_BEAT_MS = 1100;
const GHOST_MS = 150;
const BEST_KEY = "df-corner-best-double_up";

type TileView = { id: number; v: number; cell: number; kind: "" | "first" | "new" | "join"; ghost?: boolean };

const KEYS: Record<string, Dir> = {
  ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
  w: "up", s: "down", a: "left", d: "right", W: "up", S: "down", A: "left", D: "right",
};

function firstView(g: Game): TileView[] {
  const out: TileView[] = [];
  for (let i = 0; i < CELLS; i++) if (g.ids[i]) out.push({ id: g.ids[i], v: g.cells[i], cell: i, kind: "first" });
  return out;
}

const readBest = (): number => { try { const n = Number(localStorage.getItem(BEST_KEY)); return Number.isFinite(n) && n > 0 ? n : 0; } catch { return 0; } };
const digits = (v: number) => String(v).length;
const fmt = (n: number) => n.toLocaleString("en-IN");

export default function DoubleUp(props: GameProps) {
  const latest = useRef(props);
  latest.current = props;
  const board = useRef<Game | null>(null);
  const deals = useRef(0);
  if (!board.current) board.current = newGame(props.seed);
  const started = useRef(0);
  const ended = useRef(false);
  const ghostTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [view, setView] = useState<TileView[]>(() => firstView(board.current!));
  const [score, setScore] = useState(0);
  const [biggest, setBiggest] = useState(() => board.current!.biggest);
  const [over, setOver] = useState(false);
  const [sure, setSure] = useState(false);
  const [best, setBest] = useState(0);
  useEffect(() => { setBest(readBest()); started.current = Date.now(); }, []);
  useEffect(() => () => {
    for (const t of [ghostTimer, endTimer, sureTimer]) if (t.current) clearTimeout(t.current);
  }, []);

  const finish = useCallback((delayMs = 0) => {
    if (ended.current) return;
    ended.current = true;
    const g = board.current!;
    const send = () => latest.current.onEnd({ score: g.score, stats: endStats(g) });
    if (delayMs > 0) endTimer.current = setTimeout(send, delayMs);
    else send();
  }, []);

  const doMove = useCallback((dir: Dir) => {
    const g = board.current;
    const p = latest.current;
    if (!g || g.over || ended.current || p.paused || p.timeUp) return;
    const before = g.cells.slice();
    const r = move(g, dir);
    if (!r.moved) return;
    // plates that joined fade into the new plate: the one that moved in, and the one it landed on
    const joinedAt = new Set(r.steps.filter((x) => x.join).map((x) => x.to));
    const ghosts: TileView[] = [];
    for (const st of r.steps) {
      if (st.join || joinedAt.has(st.to)) ghosts.push({ id: st.id, v: before[st.from], cell: st.to, kind: "", ghost: true });
    }
    const live: TileView[] = [];
    const joinIds = new Set(r.joined.map((j) => j.id));
    for (let i = 0; i < CELLS; i++) {
      const id = g.ids[i];
      if (!id) continue;
      live.push({ id, v: g.cells[i], cell: i, kind: joinIds.has(id) ? "join" : r.spawn && r.spawn.id === id ? "new" : "" });
    }
    setView([...live, ...ghosts]);
    if (ghostTimer.current) clearTimeout(ghostTimer.current);
    ghostTimer.current = setTimeout(() => setView((v) => v.filter((t) => !t.ghost)), GHOST_MS);
    setScore(g.score);
    setBiggest(g.biggest);
    p.onScore(g.score);
    if (r.joined.length) sfx(r.joined.some((j) => j.value >= 128) ? "great" : "good"); else sfx("click");
    buzz(8);
    if (r.over) {
      setOver(true);
      sfx("end");
      finish(Math.max(OVER_BEAT_MS, MIN_WALL_MS - (Date.now() - started.current)));
    }
  }, [finish]);

  /* the clock ran out: end at once, with the score as it stands */
  useEffect(() => { if (props.timeUp) finish(); }, [props.timeUp, finish]);

  /* keys */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const dir = KEYS[e.key];
      if (!dir) return;
      e.preventDefault();
      doMove(dir);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [doMove]);

  /* swipe: a drag past 24 px on the play area slides once; a new touch is needed for the next move */
  const drag = useRef<{ x: number; y: number; id: number; done: boolean } | null>(null);
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("button")) return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, done: false };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* an old browser */ }
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.done || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    d.done = true;
    doMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => { if (drag.current?.id === e.pointerId) drag.current = null; };

  /* a new board: two taps (the first asks), the clock keeps running; the score starts again */
  const deal = useCallback(() => {
    if (ended.current) return;
    if (!sure) {
      setSure(true);
      if (sureTimer.current) clearTimeout(sureTimer.current);
      sureTimer.current = setTimeout(() => setSure(false), 2600);
      return;
    }
    if (sureTimer.current) clearTimeout(sureTimer.current);
    setSure(false);
    deals.current++;
    const g = newGame((latest.current.seed + deals.current * 7919) >>> 0 || localSeed());
    board.current = g;
    setView(firstView(g));
    setScore(0);
    setBiggest(g.biggest);
    latest.current.onScore(0);
  }, [sure]);

  const label = useMemo(() => {
    const g = board.current!;
    const rows: string[] = [];
    for (let r = 0; r < SIZE; r++) rows.push(Array.from({ length: SIZE }, (_, c) => g.cells[r * SIZE + c] || "empty").join(", "));
    return `Tray, four rows: ${rows.join("; ")}.`;
    // the label follows the moves
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const topValue = biggest;
  return (
    <div className={s.root} style={TRAY_VARS as CSSProperties} data-game-root="double_up" data-paused={props.paused ? "true" : undefined}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div className={s.layout}>
        <div className={s.board} role="group" aria-label={label} data-du-board>
          <div className={s.field}>
            <div className={s.wells} aria-hidden>
              {Array.from({ length: CELLS }, (_, i) => <div key={i} className={s.well} />)}
            </div>
            {view.map((t) => {
              const icon = iconOf(t.v);
              const n = digits(t.v);
              return (
                <div key={t.id} aria-hidden data-du-tile={t.ghost ? undefined : t.v}
                  className={[s.tile, t.ghost ? s.ghost : "", t.kind === "join" ? s.popJoin : t.kind === "new" ? s.popNew : t.kind === "first" ? s.popFirst : "", t.v >= 2048 ? s.top : ""].filter(Boolean).join(" ")}
                  style={{ ["--tc" as string]: t.cell & (SIZE - 1), ["--tr" as string]: t.cell >> 2, zIndex: t.ghost ? 0 : 1 }}>
                  <div className={[s.face, icon ? s.withIcon : ""].filter(Boolean).join(" ")} style={faceVars(t.v) as CSSProperties}>
                    {icon && <span className={s.icon}><Art piece={icon} w="100%" h="100%" /></span>}
                    <span className={[s.num, n === 3 ? s.n3 : n === 4 ? s.n4 : n >= 5 ? s.n5 : ""].filter(Boolean).join(" ")} translate="no">{t.v}</span>
                  </div>
                </div>
              );
            })}
          </div>
          {over && <div className={s.over} data-du-over><BigWord style={{ fontSize: "calc(var(--bs) * .105)", textAlign: "center", padding: "0 6%" }}>No moves left</BigWord></div>}
        </div>
        <div className={s.side}>
          <div className={s.panel}>
            <Chip label="Best" value={fmt(Math.max(best, score))} valueAttrs={{ "data-du-best": true }} />
            <Chip label="Biggest" value={topValue} tone="gold" valueAttrs={{ "data-du-biggest": true }} />
            <GameButton tone="white" className={s.again} onClick={deal} disabled={over} data-du-new aria-live="polite">
              <RotateCcw size={18} aria-hidden />{sure ? "Sure?" : "New board"}
            </GameButton>
          </div>
          <p className={s.hint}>Swipe, or use the arrow keys, to slide the plates. Two the same join into one.</p>
        </div>
      </div>
    </div>
  );
}
