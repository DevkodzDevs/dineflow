/**
 * Staff corner (0233, the add-on `corner`): the team's scoreboard, short break games and the staff music.
 *
 * Pure — no React, no server, no database. The types are the answers of the 0233 functions (`corner_board`, `corner_settings_save`,
 * `corner_session_start`, …); `validateSettings` says first, in the browser and in the action, what `corner_settings_save` says
 * again; `inBreak` / `nextBreakStart` mirror the happy hour's `_happy_hour_pct` (0224) — India time, ISO weekdays 1 Mon … 7 Sun,
 * a window may pass midnight (the evening belongs to the ticked day, the small hours to the day before) and from = to is no window.
 * `gateOf` is what the Games tab says: open, off, in a break window, out of minutes, or busy with a new piece of work.
 */

/* ───────── the games ───────── */

export const GAME_KEYS = ["menu_master", "super_over", "kitchen_rush", "carrom"] as const;
export type GameKey = (typeof GAME_KEYS)[number];
export const isGameKey = (k: unknown): k is GameKey => typeof k === "string" && (GAME_KEYS as readonly string[]).includes(k);

/**
 * Games that were once offered and are not any more (retired 2026-12-17, decisions.md). The database still knows these keys on purpose — its check
 * constraint, `_corner_game`, `corner_settings_save` and the saved defaults are untouched and old rounds stay in `corner_sessions` — so a
 * saved settings list may still name one. The code strips them where it reads (`asSettings`, `asBoard`, `asScores`); it never shows them.
 */
export const RETIRED_GAMES: readonly string[] = ["tray_runner"];
const isRetired = (k: unknown): boolean => typeof k === "string" && RETIRED_GAMES.includes(k);

export const GAMES: { key: GameKey; label: string; hint: string }[] = [
  { key: "menu_master", label: "Menu Master", hint: "Match dishes to prices" },
  { key: "super_over", label: "Super Over", hint: "Chase today's target" },
  { key: "kitchen_rush", label: "Kitchen Rush", hint: "Plate the tickets fast" },
  { key: "carrom", label: "Carrom", hint: "Pocket your coins first" },
];
export const gameLabel = (k: string): string => GAMES.find((g) => g.key === k)?.label ?? k;

/**
 * What a session of each game may last and score — the server's bounds (a score above `maxScore`, above `perSecond` × the seconds
 * played, or from a session shorter than `minS` is refused). `null` = no bound of that kind (Carrom is scored by the server's replay).
 */
export const BOUNDS: Record<GameKey, { capS: number; maxScore: number | null; perSecond: number | null; minS: number }> = {
  menu_master: { capS: 180, maxScore: 1500, perSecond: null, minS: 10 },
  super_over: { capS: 240, maxScore: 150, perSecond: 2, minS: 20 },
  kitchen_rush: { capS: 180, maxScore: 9000, perSecond: 50, minS: 20 },
  carrom: { capS: 300, maxScore: null, perSecond: null, minS: 20 },
};

/* ───────── settings ───────── */

/** One break window: the ticked weekdays (1 Mon … 7 Sun), from and to as HH:MM, India time. `to` before `from` runs past midnight. */
export type BreakWindow = { days: number[]; from: string; to: string };
export type BreakMode = "windows" | "any";
export type Settings = {
  games_on: boolean;
  board_on: boolean;
  games: GameKey[];
  break_mode: BreakMode;
  breaks: BreakWindow[];
  daily_minutes: number;
  lock_minutes: number;
  offline_play: boolean;
  show_amounts: boolean;
  music_on: boolean;
  music_break_only: boolean;
  music_loops: string[];
  prize: string | null;
};

export const MAX_BREAKS = 6;
export const PRIZE_MAX = 80;
export const DAILY_MINUTES = { min: 5, max: 120 } as const;
export const LOCK_MINUTES = { min: 1, max: 30 } as const;
export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export const DEFAULT_SETTINGS: Settings = {
  games_on: true,
  board_on: true,
  games: [...GAME_KEYS],
  break_mode: "windows",
  breaks: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "15:00", to: "17:00" }],
  daily_minutes: 15,
  lock_minutes: 5,
  offline_play: true,
  show_amounts: false,
  music_on: false,
  music_break_only: false,
  music_loops: [],
  prize: null,
};

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const cloneWindow = (b: BreakWindow): BreakWindow => ({ days: [...b.days], from: b.from, to: b.to });
const cloneDefaults = (): Settings => ({ ...DEFAULT_SETTINGS, games: [...DEFAULT_SETTINGS.games], breaks: DEFAULT_SETTINGS.breaks.map(cloneWindow), music_loops: [] });

/**
 * The settings a person typed, checked with the words `corner_settings_save` answers in — and normalised the way it saves them
 * (days sorted and unique, games in the usual order, a blank prize is none). A key left out takes its default; a key of the wrong
 * kind is refused. Break windows are not required in "windows" mode (the server allows none); the screen says that no game opens then.
 */
export function validateSettings(input: unknown): Checked<Settings> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail("The settings did not read.");
  const o = input as Record<string, unknown>;
  const d = cloneDefaults();
  const bool = (k: keyof Settings, label: string): boolean | string => {
    const v = o[k];
    if (v === undefined) return d[k] as boolean;
    return typeof v === "boolean" ? v : `${label} is on or off.`;
  };
  const flags = { games_on: "Games", board_on: "The scoreboard", offline_play: "Playing offline", show_amounts: "Showing amounts", music_on: "Music", music_break_only: "Music in breaks only" } as const;
  const out: Record<string, boolean> = {};
  for (const [k, label] of Object.entries(flags)) {
    const r = bool(k as keyof Settings, label);
    if (typeof r === "string") return fail(r);
    out[k] = r;
  }

  // which games: a subset of the four, at least one
  let games: GameKey[] = d.games;
  if (o.games !== undefined) {
    if (!Array.isArray(o.games) || o.games.some((g) => !isGameKey(g))) return fail("A game is one of Menu Master, Super Over, Kitchen Rush or Carrom.");
    const set = new Set(o.games as string[]);
    games = GAME_KEYS.filter((k) => set.has(k));
    if (!games.length) return fail("Keep at least one game.");
  }

  const mode = o.break_mode === undefined ? d.break_mode : o.break_mode;
  if (mode !== "windows" && mode !== "any") return fail("Break time is a set of windows, or any time.");

  let breaks: BreakWindow[] = d.breaks;
  if (o.breaks !== undefined) {
    if (!Array.isArray(o.breaks)) return fail("The break windows did not read.");
    if (o.breaks.length > MAX_BREAKS) return fail(`At most ${MAX_BREAKS} break windows.`);
    breaks = [];
    for (const raw of o.breaks) {
      const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const days = Array.isArray(b.days) ? b.days : [];
      if (!days.length) return fail("Tick at least one day for each break window.");
      if (days.some((x) => !/^[1-7]$/.test(String(x)))) return fail("A day is Monday (1) to Sunday (7).");
      const from = String(b.from ?? ""), to = String(b.to ?? "");
      if (!HHMM.test(from) || !HHMM.test(to)) return fail("A time is HH:MM, 00:00 to 23:59.");
      if (from === to) return fail("A break window starts and ends at different times.");
      breaks.push({ days: [...new Set(days.map(Number))].sort((a, c) => a - c), from, to });
    }
  }

  if (mode === "windows" && !breaks.length) return fail("Add a break window, or set break time to any time.");

  const whole = (v: unknown, dflt: number, lo: number, hi: number, words: string): number | string => {
    if (v === undefined) return dflt;
    const n = typeof v === "string" ? (v.trim() === "" ? NaN : Number(v)) : v;
    return typeof n === "number" && Number.isInteger(n) && n >= lo && n <= hi ? n : words;
  };
  const daily = whole(o.daily_minutes, d.daily_minutes, DAILY_MINUTES.min, DAILY_MINUTES.max, `Minutes a day is a whole number, ${DAILY_MINUTES.min} to ${DAILY_MINUTES.max}.`);
  if (typeof daily === "string") return fail(daily);
  const lock = whole(o.lock_minutes, d.lock_minutes, LOCK_MINUTES.min, LOCK_MINUTES.max, `Minutes to lock the games is a whole number, ${LOCK_MINUTES.min} to ${LOCK_MINUTES.max}.`);
  if (typeof lock === "string") return fail(lock);

  let loops: string[] = d.music_loops;
  if (o.music_loops !== undefined) {
    if (!Array.isArray(o.music_loops) || o.music_loops.some((x) => typeof x !== "string" || !UUID.test(x))) return fail("A music loop did not read.");
    loops = [...new Set(o.music_loops as string[])];
  }

  let prize: string | null = d.prize;
  if (o.prize !== undefined && o.prize !== null) {
    if (typeof o.prize !== "string") return fail("The prize line is words.");
    const t = o.prize.trim();
    if (t.length > PRIZE_MAX) return fail(`The prize line is at most ${PRIZE_MAX} characters.`);
    prize = t === "" ? null : t;
  }

  return {
    ok: true,
    value: {
      games_on: out.games_on, board_on: out.board_on, games, break_mode: mode, breaks, daily_minutes: daily, lock_minutes: lock,
      offline_play: out.offline_play, show_amounts: out.show_amounts, music_on: out.music_on, music_break_only: out.music_break_only,
      music_loops: loops, prize,
    },
  };
}

/**
 * The settings as the database answered, read defensively: anything that does not read falls back to the defaults.
 * A retired game (`RETIRED_GAMES`) in the saved list is dropped first, on this read path only — otherwise the whole list would fail
 * to read and an owner who had ticked a subset would silently get every game. If the list held nothing else it stays `[]`
 * (no game is on; the Games tab says so) rather than falling back to all of them. `validateSettings`, the save path, still refuses it.
 */
export function asSettings(v: unknown): Settings {
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  let src: unknown = v;
  let emptied = false;
  if (Array.isArray(o.games) && o.games.some(isRetired)) {
    const kept = o.games.filter((g) => !isRetired(g));
    if (kept.length) src = { ...o, games: kept };
    else { const rest = { ...o }; delete rest.games; src = rest; emptied = true; }
  }
  const s = readSettings(src);
  return emptied ? { ...s, games: [] } : s;
}

function readSettings(v: unknown): Settings {
  const r = validateSettings(v);
  if (r.ok) return r.value;
  // one bad key must not hide the rest: keep each key that reads on its own
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const out = cloneDefaults() as Record<string, unknown>;
  for (const k of Object.keys(out)) {
    const one = validateSettings({ [k]: o[k] });
    if (o[k] !== undefined && one.ok) out[k] = (one.value as unknown as Record<string, unknown>)[k];
  }
  return out as unknown as Settings;
}

/* ───────── the answers of the 0233 functions ───────── */

export type LockKind = "kot" | "ready" | "call" | "online";
export type Me = { id: string; name: string; role: string; can_setup: boolean; can_void: boolean };
export type Best = { game: string; best: number; today: number | null };
/** `corner_board()` */
export type Board = {
  me: Me;
  settings: Settings;
  in_break: boolean;
  next_break: string | null;
  used_s: number;
  remaining_s: number;
  lock_until: string | null;
  lock_kind: LockKind | null;
  bests: Best[];
  now: string;
};
/** `corner_session_start({p_game, p_client_id})` — refused with a `why` when the games are not open. */
export type SessionStart =
  | { ok: true; session: string; seed: number | string; allow_s: number; now: string }
  | { ok: false; why: "off" | "game" | "break" | "limit" | "busy"; lock_until: string | null; next_break: string | null; now: string };
export type SessionStatus = "done" | "locked" | "over" | "refused" | "left" | "expired";
/** `corner_session_end({p_session, p_score, p_stats, p_reason})` */
export type SessionEnd = { ok: boolean; status: SessionStatus; score: number; best: number; used_s: number; remaining_s: number; why: string | null };
/** `corner_menu()` — one row per dish. */
export type CornerDish = { id: string; name: string; price: number; veg: boolean; category: string | null; photo: string | null };
/** `corner_busy()` — a piece of new work that locks the games. */
export type Busy = { lock_until: string | null; kind: LockKind | null };

const LOCK_KINDS: readonly string[] = ["kot", "ready", "call", "online"];
const int0 = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0; };
const isoOrNull = (v: unknown): string | null => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);

/** `corner_board()` read defensively. Null when the answer is not a board at all. */
export function asBoard(v: unknown): Board | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const me = (o.me && typeof o.me === "object" ? o.me : null) as Record<string, unknown> | null;
  if (!me || typeof o.now !== "string" || !Number.isFinite(Date.parse(o.now))) return null;
  const bests: Best[] = (Array.isArray(o.bests) ? o.bests : [])
    .map((b) => (b && typeof b === "object" ? (b as Record<string, unknown>) : null))
    .filter((b): b is Record<string, unknown> => !!b && isGameKey(b.game))   // a retired game's best (the database still returns it) is not shown
    .map((b) => ({ game: String(b.game), best: int0(b.best), today: b.today === null || b.today === undefined ? null : int0(b.today) }));
  return {
    me: { id: String(me.id ?? ""), name: String(me.name ?? ""), role: String(me.role ?? ""), can_setup: me.can_setup === true, can_void: me.can_void === true },
    settings: asSettings(o.settings),
    in_break: o.in_break === true,
    next_break: isoOrNull(o.next_break),
    used_s: int0(o.used_s),
    remaining_s: int0(o.remaining_s),
    lock_until: isoOrNull(o.lock_until),
    lock_kind: typeof o.lock_kind === "string" && LOCK_KINDS.includes(o.lock_kind) ? (o.lock_kind as LockKind) : null,
    bests,
    now: o.now,
  };
}

/* ───────── India's clock ───────── */

const IST_MS = 5.5 * 3600 * 1000;
const DAY_MS = 86400000;
/** ISO weekday (1 Mon … 7 Sun) and minutes since midnight, India time. IST has no daylight saving, so a fixed offset is exact. */
function istClock(at: Date): { dow: number; min: number } {
  const d = new Date(at.getTime() + IST_MS);
  return { dow: d.getUTCDay() === 0 ? 7 : d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
const readable = (b: BreakWindow) => HHMM.test(String(b.from)) && HHMM.test(String(b.to)) && b.from !== b.to && Array.isArray(b.days);

/**
 * Is this moment inside a break window? Mirrors `_happy_hour_pct` (0224): `from` inclusive, `to` exclusive; when `to` is before
 * `from` the window passes midnight — the evening belongs to the ticked day, the small hours (before `to`) to the day before it.
 * A window that does not read, or with from = to, is no window.
 */
export function inBreak(breaks: readonly BreakWindow[] | null | undefined, at: Date): boolean {
  if (!Array.isArray(breaks) || Number.isNaN(at.getTime())) return false;
  const { dow, min } = istClock(at);
  const prev = dow === 1 ? 7 : dow - 1;
  return breaks.some((b) => {
    if (!b || !readable(b)) return false;
    const days = b.days.map(Number);
    const f = toMin(b.from), e = toMin(b.to);
    if (f < e) return days.includes(dow) && min >= f && min < e;
    return (days.includes(dow) && min >= f) || (days.includes(prev) && min < e);
  });
}

/**
 * When the break that holds `at` ends — the "games close at 5:00 pm" line — or null when `at` is in no window. Same rules as `inBreak`
 * (India time, `from` inclusive, `to` exclusive, a window may pass midnight, from = to or an unreadable window is no window). When several
 * windows hold `at` the latest end wins, and when another window is running at that moment the break goes on to its end (back-to-back
 * 3–5 and 5–7 close at 7). A chain that never stops (windows that cover the whole week) has no closing time: null after seven days.
 */
export function breakEndsAt(breaks: readonly BreakWindow[] | null | undefined, at: Date): Date | null {
  if (!Array.isArray(breaks) || Number.isNaN(at.getTime())) return null;
  /** The end, as an instant, of the latest-ending window that holds `t` — or null. */
  const endHolding = (t: number): number | null => {
    const { dow, min } = istClock(new Date(t));
    const prev = dow === 1 ? 7 : dow - 1;
    const midnight = Math.floor((t + IST_MS) / DAY_MS) * DAY_MS - IST_MS;   // India's midnight today, as a real instant
    let best: number | null = null;
    for (const b of breaks) {
      if (!b || !readable(b)) continue;
      const days = b.days.map(Number);
      const f = toMin(b.from), e = toMin(b.to);
      let end: number | null = null;
      if (f < e) { if (days.includes(dow) && min >= f && min < e) end = midnight + e * 60000; }
      else if (days.includes(dow) && min >= f) end = midnight + DAY_MS + e * 60000;   // the evening part: it ends tomorrow
      else if (days.includes(prev) && min < e) end = midnight + e * 60000;            // the small hours: it ends today
      if (end !== null && (best === null || end > best)) best = end;
    }
    return best;
  };
  const t0 = at.getTime();
  let end = endHolding(t0);
  if (end === null) return null;
  for (let guard = 0; guard < 64; guard++) {
    if (end - t0 > 7 * DAY_MS) return null;
    const more = endHolding(end);
    if (more === null || more <= end) return new Date(end);
    end = more;
  }
  return null;
}

/** When the next break window starts after `at`, within seven days — or null. (A window already running does not count.) */
export function nextBreakStart(breaks: readonly BreakWindow[] | null | undefined, at: Date): Date | null {
  if (!Array.isArray(breaks) || Number.isNaN(at.getTime())) return null;
  const t0 = at.getTime();
  const { dow } = istClock(at);
  const midnight = Math.floor((t0 + IST_MS) / DAY_MS) * DAY_MS - IST_MS;   // India's midnight today, as a real instant
  let best: number | null = null;
  for (let k = 0; k <= 7; k++) {
    const day = ((dow - 1 + k) % 7) + 1;
    for (const b of breaks) {
      if (!b || !readable(b) || !b.days.map(Number).includes(day)) continue;
      const start = midnight + k * DAY_MS + toMin(b.from) * 60000;
      if (start > t0 && start <= t0 + 7 * DAY_MS && (best === null || start < best)) best = start;
    }
  }
  return best === null ? null : new Date(best);
}

/* ───────── what the Games tab says ───────── */

export type GateState = "off" | "open" | "break" | "limit" | "busy";
export type Gate = { state: GateState; until?: string };
/** Under this many seconds left a game cannot start (the shortest game needs 10). */
export const MIN_START_S = 30;

/**
 * The state of the games for this person, now: **off** (the owner switched games off), **busy** (new work came in — `until` is when
 * the lock ends), **limit** (today's minutes are used), **break** (outside the break windows — `until` is the next start, when there
 * is one) or **open**. The order is that order. `now` is the server's clock from the answer unless the screen passes its own.
 */
export function gateOf(board: Pick<Board, "settings" | "in_break" | "next_break" | "remaining_s" | "lock_until" | "now">, now?: Date): Gate {
  const at = now ?? new Date(board.now);
  if (!board.settings.games_on) return { state: "off" };
  if (board.lock_until && Date.parse(board.lock_until) > at.getTime()) return { state: "busy", until: board.lock_until };
  if (board.remaining_s < MIN_START_S) return { state: "limit" };
  if (board.settings.break_mode === "windows" && !board.in_break) {
    const next = board.next_break ?? nextBreakStart(board.settings.breaks, at)?.toISOString();
    return next ? { state: "break", until: next } : { state: "break" };
  }
  return { state: "open" };
}

/* ───────── words ───────── */

/** "15:00" → "3:00 pm". */
export const clock12 = (hhmm: string): string => {
  if (!HHMM.test(hhmm)) return hhmm;
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 === 0 ? 12 : h % 12}:${hhmm.slice(3)} ${h < 12 ? "am" : "pm"}`;
};

/** "Mon–Fri", "Mon, Wed, Sat", "Every day" — consecutive days of three or more run together. */
export function daysLabel(days: readonly number[]): string {
  const ds = [...new Set(days.map(Number))].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  if (ds.length === 7) return "Every day";
  const parts: string[] = [];
  for (let i = 0; i < ds.length; ) {
    let j = i;
    while (j + 1 < ds.length && ds[j + 1] === ds[j] + 1) j++;
    parts.push(j - i >= 2 ? `${DAY_NAMES[ds[i] - 1]}–${DAY_NAMES[ds[j] - 1]}` : ds.slice(i, j + 1).map((d) => DAY_NAMES[d - 1]).join(", "));
    i = j + 1;
  }
  return parts.join(", ") || "No days";
}

/** "Mon–Fri · 3:00 pm–5:00 pm". */
export const windowLabel = (b: BreakWindow): string => `${daysLabel(b.days)} · ${clock12(b.from)}–${clock12(b.to)}`;

/** Whole minutes left for the status line: 14 min 20 s is "15" (never says 0 while a game can still be started). */
export const minutesLeft = (remaining_s: number): number => Math.max(0, Math.ceil(remaining_s / 60));

/** Do two instants fall on the same India calendar day? (For "3:00 pm" against "Thu 3:00 pm".) */
export const sameISTDay = (a: string | Date, b: string | Date): boolean =>
  Math.floor((new Date(a).getTime() + IST_MS) / DAY_MS) === Math.floor((new Date(b).getTime() + IST_MS) / DAY_MS);

/* ───────── before 0233 is applied ───────── */

/** The Staff corner's functions are not on the database yet (the code ships first, the migration after). */
export const CORNER_NEEDS_DB = "The Staff corner needs a database update that has not been applied yet.";
/** Is this the "function does not exist" answer (PostgREST 404 / Postgres 42883), not a real refusal? */
export const cornerMissing = (e: { code?: string; message?: string } | null | undefined): boolean =>
  !!e && (e.code === "PGRST202" || e.code === "42883" || /could not find the function|schema cache|does not exist/i.test(e.message ?? ""));
/** What to show for a database error: the update line when the function is missing, else the database's own plain words. */
export const cornerSaid = (e: { code?: string; message?: string }, fallback = "Could not save."): string => (cornerMissing(e) ? CORNER_NEEDS_DB : e.message || fallback);

/** What locked the games, in a few words for the Games tab ("New work came in — a new order"). */
export const LOCK_KIND_WORDS: Record<LockKind, string> = {
  kot: "a new order reached the kitchen",
  ready: "an order is ready to serve",
  call: "a guest or a colleague is calling",
  online: "an online order came in",
};
