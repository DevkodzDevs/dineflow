"use client";
/**
 * The Games tab (T4, look T4) — replaces CornerClient's `GamesTab`: the lobby. A rounded panel in the lobby world's own colours (the
 * same in all four themes) with the status of the games right now, the minutes ring, a card for each game the owner switched on, and
 * the frame a game is played in (a sibling of the panel, never inside it — see Lobby.module.css).
 *
 * The status is `gateOf` on the server's answer until the page is mounted; after that it is re-read every 15 s and whenever
 * new work comes in (`onWork`), so "Games open at 3:00 pm" moves by itself. Everything that reads the clock waits for mount.
 * The pictures are `LobbyArt`, a `next/dynamic` chunk: each card shows its gradient first. Only `art/palette` is imported here.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Clock, Gamepad2, Lock, Play } from "lucide-react";
import { cn } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import { getClient } from "@/lib/supabase/lazy";
import {
  GAMES, LOCK_KIND_WORDS, breakEndsAt, gateOf, inBreak, minutesLeft, sameISTDay, windowLabel,
  type Board, type CornerDish, type Gate, type GameKey, type LockKind,
} from "@/lib/corner";
import { worldVars } from "@/lib/corner/art/palette";
import { onWork } from "@/lib/workSignal";
import { GameFrame } from "./play/GameFrame";
import { baloo } from "./play/gameFont";
import { GameButton } from "./play/hud";
import { prefetchGames } from "./play/registry";
import { useWaitingTables } from "./useWaitingTables";
import s from "./Lobby.module.css";

/** The lobby's pictures: their own chunk, never in the Corner page's (look.test.ts). The cards' gradients show until it arrives. */
const LobbyArt = dynamic(() => import("./LobbyArt"), { ssr: false, loading: () => null });

/** The order the cards stand in — a display choice; `GAME_KEYS` (and what the owner saves) keeps its own order. */
const LOBBY_ORDER: readonly GameKey[] = ["super_over", "kitchen_rush", "menu_master", "carrom"];
/** How many dishes with a price a game that uses the menu needs. */
const DISHES_NEEDED: Partial<Record<GameKey, number>> = { menu_master: 8, kitchen_rush: 6 };
const MENU_KEY = "df-corner-menu";

/* ───────── words ───────── */

/** "3:00 pm", or "Thu 3:00 pm" when it is not today in India — the same clock the status was worked out on. */
function whenLabel(iso: string, nowIso: string): string {
  const t = fmtTime(iso);
  if (sameISTDay(iso, nowIso)) return t;
  return `${new Date(iso).toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" })} ${t}`;
}

const breakNote = (board: Board) => (board.settings.breaks.length ? `Break windows: ${board.settings.breaks.map(windowLabel).join(" · ")}` : undefined);

function statusOf(board: Board, gate: Gate, nowIso: string): { title: string; note?: string; tone: "ok" | "wait" | "off" } {
  const { settings } = board;
  switch (gate.state) {
    case "open":
      return { title: `Break time — ${minutesLeft(board.remaining_s)} min left today`, tone: "ok" };
    case "off":
      return { title: "Games are switched off", note: "The owner has switched the break games off for now.", tone: "off" };
    case "limit":
      return { title: `Today's ${settings.daily_minutes} minutes are used`, note: "The games are back tomorrow.", tone: "wait" };
    case "busy":
      return {
        title: gate.until ? `New work came in — games open at ${fmtTime(gate.until)}` : "New work came in",
        note: board.lock_kind ? `The games wait while ${LOCK_KIND_WORDS[board.lock_kind]}.` : undefined, tone: "wait",
      };
    case "break": {
      if (gate.until) return { title: `Games open at ${whenLabel(gate.until, nowIso)}`, note: breakNote(board), tone: "wait" };
      return { title: "No break window is set", note: "The games open in the owner's break windows; none is set yet.", tone: "wait" };
    }
  }
}

/* ───────── the menu, for the two games that use the property's own dishes ───────── */

function asDishes(v: unknown): CornerDish[] {
  if (!Array.isArray(v)) return [];
  const out: CornerDish[] = [];
  for (const r of v) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const price = Number(o.price);
    if (typeof o.id !== "string" || typeof o.name !== "string" || !Number.isFinite(price)) continue;
    out.push({ id: o.id, name: o.name, price, veg: o.veg === true, category: typeof o.category === "string" ? o.category : null, photo: typeof o.photo === "string" ? o.photo : null });
  }
  return out;
}
const priced = (m: readonly CornerDish[]) => m.filter((d) => d.price > 0).length;
const readMenuCache = (): CornerDish[] | null => {
  try { const j = JSON.parse(localStorage.getItem(MENU_KEY) ?? "null") as { dishes?: unknown } | null; const d = asDishes(j?.dishes); return d.length ? d : null; } catch { return null; }
};
const writeMenuCache = (dishes: CornerDish[]) => { try { localStorage.setItem(MENU_KEY, JSON.stringify({ at: Date.now(), dishes })); } catch { /* full or private mode */ } };

/* ───────── the tab ───────── */

export function CornerGames({ board, watches }: { board: Board; watches: LockKind[] }) {
  const router = useRouter();
  const { settings } = board;

  /* the clock, read only after mount (the server's `board.now` until then, so server and browser agree) */
  const skew = useRef(0);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [work, setWork] = useState<{ kind: LockKind; at: number } | null>(null);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    skew.current = Date.parse(board.now) - Date.now();   // this device's clock against the database's
    setNowMs(Date.now() + skew.current);
    const id = setInterval(() => setNowMs(Date.now() + skew.current), 15000);
    return () => clearInterval(id);
  }, [board.now]);
  useEffect(() => onWork((w) => {
    if (!watches.includes(w.kind)) return;
    setWork(w);
    setNowMs(Date.now() + skew.current);
  }), [watches]);
  useEffect(() => {
    const sync = () => setOnline(typeof navigator === "undefined" || navigator.onLine !== false);
    sync();
    window.addEventListener("online", sync); window.addEventListener("offline", sync);
    return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", sync); };
  }, []);

  /* the board as it stands now: break windows and a fresh piece of work move on their own */
  let live: Board = board;
  if (nowMs !== null) {
    let lock_until = board.lock_until, lock_kind = board.lock_kind;
    if (work) {
      const until = work.at + skew.current + settings.lock_minutes * 60000;
      if (!lock_until || Date.parse(lock_until) < until) { lock_until = new Date(until).toISOString(); lock_kind = work.kind; }
    }
    live = { ...board, in_break: inBreak(settings.breaks, new Date(nowMs)), next_break: null, lock_until, lock_kind };
  }
  const gate = gateOf(live, nowMs === null ? undefined : new Date(nowMs));
  const st = statusOf(live, gate, nowMs === null ? board.now : new Date(nowMs).toISOString());
  const offlinePractice = !online && settings.offline_play && settings.games_on;
  const shown = LOBBY_ORDER.filter((k) => settings.games.includes(k)).map((k) => GAMES.find((g) => g.key === k)!);
  const vars = useMemo(() => worldVars("lobby") as CSSProperties, []);

  /* the menu: read from the browser's copy at once (so a card can say it needs dishes), fetched when a menu game is opened */
  const menuRef = useRef<CornerDish[] | null>(null);
  const [cachedCount, setCachedCount] = useState<number | null>(null);
  useEffect(() => {
    const c = readMenuCache();
    if (c) { menuRef.current = menuRef.current ?? c; setCachedCount(priced(c)); }
  }, []);
  const loadMenu = useCallback(async (): Promise<CornerDish[] | null> => {
    if (typeof navigator !== "undefined" && navigator.onLine !== false) {
      try {
        const c = await getClient();
        // a slow line or a busy database must not leave Play spinning: after 6 s use the saved copy
        const timeout = new Promise<never>((_, no) => setTimeout(() => no(new Error("timed out")), 6000));
        const { data, error } = await Promise.race([c.rpc("corner_menu"), timeout]);
        if (!error) {
          const dishes = asDishes(data);
          menuRef.current = dishes; writeMenuCache(dishes); setCachedCount(priced(dishes));
          return dishes;
        }
      } catch { /* offline, or the function is not there: use the saved copy */ }
    }
    return menuRef.current ?? readMenuCache();
  }, []);

  /* opening a game */
  const [open, setOpen] = useState<GameKey | null>(null);
  const [frameMenu, setFrameMenu] = useState<CornerDish[]>([]);
  const [busyKey, setBusyKey] = useState<GameKey | null>(null);
  const [notes, setNotes] = useState<Partial<Record<GameKey, string>>>({});
  const counted = useRef(false);
  const play = useCallback(async (key: GameKey) => {
    setBusyKey(key);
    setNotes((n) => ({ ...n, [key]: undefined }));
    try {
      let dishes: CornerDish[] = [];
      const need = DISHES_NEEDED[key];
      if (need) {
        const got = await loadMenu();
        if (!got) { setNotes((n) => ({ ...n, [key]: "The menu could not be loaded. Open the games once while you are online." })); return; }
        if (priced(got) < need) { setNotes((n) => ({ ...n, [key]: `Needs at least ${need} dishes with prices on the menu.` })); return; }
        dishes = got;
      }
      counted.current = false;
      setFrameMenu(dishes);
      setOpen(key);
      try { window.history.pushState({ cornerGame: key }, "", `?tab=games&game=${key}`); } catch { /* the frame still opens */ }
    } finally { setBusyKey(null); }
  }, [loadMenu]);
  const closeFrame = useCallback(() => {
    setOpen(null);
    if (counted.current) { counted.current = false; router.refresh(); }   // the board's numbers moved; nothing here revalidated
  }, [router]);
  const onDone = useCallback((c: boolean) => { if (c) counted.current = true; }, []);

  /* the games' chunks, once the tab is quiet, so the service worker keeps them for offline play */
  useEffect(() => {
    const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    prefetchGames(settings.games);
  }, [settings.games]);

  /* the badge: the first colleague waiting for a Carrom match — only while the lobby could take you there (open, Carrom on, online, no frame) */
  const carromOn = shown.some((g) => g.key === "carrom");
  const waiting = useWaitingTables(gate.state === "open" && carromOn && online && open === null);

  /* the font is only fetched when text uses it: ask once, online, so the service worker has it before anyone goes offline */
  useEffect(() => {
    if (!online) return;
    try { void document.fonts?.load(`800 20px ${baloo.style.fontFamily}`); } catch { /* an old browser: the font loads when it is used */ }
  }, [online]);

  const nowIso = nowMs === null ? board.now : new Date(nowMs).toISOString();
  const closesAt = gate.state === "open" && settings.break_mode === "windows" && nowMs !== null ? breakEndsAt(settings.breaks, new Date(nowMs)) : null;
  const minsLeft = minutesLeft(live.remaining_s);
  const frac = Math.min(1, Math.max(0, live.remaining_s / (Math.max(1, settings.daily_minutes) * 60)));
  const subs = [gate.state === "open" ? "Pick a game" : st.note, offlinePractice ? "You are offline. Rounds are practice and are not counted." : undefined].filter((t): t is string => !!t);

  /** What a card says about the best score: today's when there is one, else the best ever, else nothing. */
  const bestOf = (key: GameKey): { label: string; n: number } | null => {
    const b = board.bests.find((x) => x.game === key);
    if (!b) return null;
    if (b.today !== null && b.today > 0) return { label: "Best today", n: b.today };
    return b.best > 0 ? { label: "Best", n: b.best } : null;
  };

  return (
    <div data-corner-games>
      <section className={cn(baloo.variable, s.panel)} style={vars} data-corner-world="lobby" data-gate={gate.state}>
        <div className={s.inner}>
          <header className={s.head}>
            <div className={s.headText}>
              <div className={s.titleRow}>
                <h2 className={s.title} data-gate-title>{st.title}</h2>
                {gate.state === "open"
                  ? <span className={s.mark} aria-hidden><LobbyArt name="popper" /></span>
                  : <span className={cn(s.mark, s.markIcon)} aria-hidden>{st.tone === "off" ? <Lock size={28} /> : <Clock size={28} />}</span>}
              </div>
              {subs.map((t) => <p key={t} className={s.sub}>{t}</p>)}
            </div>
            {settings.games_on && (
              <div className={s.time} data-lobby-time>
                <svg className={s.ring} viewBox="0 0 60 60" aria-hidden>
                  <circle className={s.ringTrack} cx="30" cy="30" r="24" />
                  <circle className={s.ringFill} cx="30" cy="30" r="24" strokeDasharray="150.8" strokeDashoffset={150.8 * (1 - frac)} transform="rotate(-90 30 30)" />
                </svg>
                <div className={s.timeText}>
                  <b translate="no">{minsLeft} min</b>
                  <small>left today{closesAt ? ` · games close at ${whenLabel(closesAt.toISOString(), nowIso)}` : ""}</small>
                </div>
              </div>
            )}
          </header>

          {shown.length === 0 && (
            <div className={s.empty} data-games-empty>
              <span className={s.emptyIcon} aria-hidden><Gamepad2 size={22} /></span>
              <div className="min-w-0">
                <h3 className={s.emptyTitle}>No game is on</h3>
                <p className={s.emptyText}>The owner picks the games in Setup.</p>
              </div>
            </div>
          )}

          <div className={s.cards}>
            {shown.map((g) => {
              const need = DISHES_NEEDED[g.key];
              const short = !!need && cachedCount !== null && cachedCount < need;
              const note = notes[g.key] ?? (short ? `Needs at least ${need} dishes with prices on the menu.` : undefined);
              const canPlay = (gate.state === "open" || offlinePractice) && !short;
              const best = bestOf(g.key);
              const wants = g.key === "carrom" ? waiting : null;
              const busy = busyKey === g.key;
              return (
                <article key={g.key} className={cn(s.card, s[`card_${g.key}`])} data-game={g.key}>
                  <LobbyArt name={g.key} />
                  {(best || wants) && (
                    <div className={s.tags}>
                      {wants && (
                        <button type="button" className={s.live} disabled={!canPlay} onClick={() => void play("carrom")} data-waiting-match>
                          <span className={s.liveDot} aria-hidden />
                          <span className={s.liveText}><span translate="no">{wants.name}</span> wants a match</span>
                        </button>
                      )}
                      {best && <span className={s.best} data-best={g.key}>{best.label} · <span translate="no">{best.n.toLocaleString("en-IN")}</span></span>}
                    </div>
                  )}
                  <div className={s.meta}>
                    <div className={s.words}>
                      <h3 className={s.name}>{g.label}</h3>
                      <p className={s.hint}>{g.hint}</p>
                      {note && <p className={s.note} data-game-note>{note}</p>}
                    </div>
                    <div className={s.playWrap}>
                      <GameButton tone="white" block disabled={!canPlay} loading={busy} onClick={() => void play(g.key)} data-play={g.key}>
                        {!busy && <Play size={18} fill="currentColor" aria-hidden />}
                        {offlinePractice || (!online && canPlay) ? "Practice" : "Play"}
                      </GameButton>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {open && <GameFrame key={open} game={open} board={board} menu={frameMenu} watches={watches} onClose={closeFrame} onDone={onDone} />}
    </div>
  );
}
