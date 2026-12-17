/**
 * Staff corner scoreboard (0234): the `scores` part of `corner_board()`, read defensively, and the few pure helpers the Board needs.
 *
 * Pure — no React, no server. `asScores` never throws: a row that does not read is dropped, a number is coerced, a missing block
 * is an empty one. `amount` stays absent unless the database sent it (it only does for an owner, a manager, or when the owner
 * ticked "show amounts") — the screen shows rupees only when the key is there.
 */

export type Person = { id: string; name: string; tone: string | null };
export type Seller = Person & { n: number; amount?: number };
export type Turner = Person & { n: number; minutes: number };
export type Reviewed = Person & { n: number; avg: number };
export type BestReview = Person & { rating: number; comment: string | null; at: string | null };
export type GameRow = Person & { session: string; score: number };
export type ScoreBlock = {
  from: string | null;
  to: string | null;
  sellers: Seller[];
  turns: Turner[];
  reviews: Reviewed[];
  best_review: BestReview | null;
  resets: Turner[];
  games: Record<string, GameRow[]>;
};
export type Scores = { today: ScoreBlock; week: ScoreBlock; last_week: ScoreBlock };
export type Period = keyof Scores;

export const PERIODS: { key: Period; label: string; word: string }[] = [
  { key: "today", label: "Today", word: "today" },
  { key: "week", label: "This week", word: "this week" },
  { key: "last_week", label: "Last week", word: "last week" },
];

/** The most rows a list shows: five for the people lists, three for a game. */
export const TOP = 5;
export const TOP_GAME = 3;
/** A week's "Top seller" badge needs at least this many paid bills. */
export const SELLER_BADGE_MIN_BILLS = 5;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

function person(r: Record<string, unknown>): Person | null {
  const id = str(r.id);
  const name = str(r.name);
  if (!id || !name) return null;
  return { id, name: name.trim(), tone: str(r.tone) };
}

function rows<T>(v: unknown, read: (r: Record<string, unknown>) => T | null, max: number): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const x of v) {
    if (!isObj(x)) continue;
    const row = read(x);
    if (row) out.push(row);
    if (out.length >= max) break;
  }
  return out;
}

const sellerRow = (r: Record<string, unknown>): Seller | null => {
  const p = person(r);
  const n = num(r.n);
  if (!p || n === null) return null;
  const amount = num(r.amount);
  return amount === null ? { ...p, n: Math.max(0, Math.round(n)) } : { ...p, n: Math.max(0, Math.round(n)), amount };
};
const turnRow = (r: Record<string, unknown>): Turner | null => {
  const p = person(r);
  const n = num(r.n);
  const minutes = num(r.minutes);
  return p && n !== null && minutes !== null ? { ...p, n: Math.max(0, Math.round(n)), minutes: Math.max(0, minutes) } : null;
};
const reviewRow = (r: Record<string, unknown>): Reviewed | null => {
  const p = person(r);
  const n = num(r.n);
  const avg = num(r.avg);
  return p && n !== null && avg !== null ? { ...p, n: Math.max(0, Math.round(n)), avg } : null;
};
const gameRow = (r: Record<string, unknown>): GameRow | null => {
  const p = person(r);
  const session = str(r.session);
  const score = num(r.score);
  return p && session && score !== null ? { ...p, session, score: Math.max(0, Math.round(score)) } : null;
};

function bestReview(v: unknown): BestReview | null {
  if (!isObj(v)) return null;
  const p = person(v);
  const rating = num(v.rating);
  if (!p || rating === null) return null;
  const at = str(v.at);
  return { ...p, rating, comment: str(v.comment), at: at && Number.isFinite(Date.parse(at)) ? at : null };
}

function block(v: unknown, known?: readonly string[]): ScoreBlock {
  const o = isObj(v) ? v : {};
  const games: Record<string, GameRow[]> = {};
  if (isObj(o.games)) {
    for (const [k, list] of Object.entries(o.games)) {
      if (known && !known.includes(k)) continue;   // a retired game's ranks: still in the database, never shown
      const g = rows(list, gameRow, TOP_GAME);
      if (g.length) games[k] = g;
    }
  }
  return {
    from: str(o.from),
    to: str(o.to),
    sellers: rows(o.sellers, sellerRow, TOP),
    turns: rows(o.turns, turnRow, TOP),
    reviews: rows(o.reviews, reviewRow, TOP),
    best_review: bestReview(o.best_review),
    resets: rows(o.resets, turnRow, TOP),
    games,
  };
}

/**
 * `corner_board().scores` — null when the owner switched the scoreboard off (or when the answer is not scores at all).
 * `known` is the list of games that are offered now (`GAME_KEYS`): ranks of any other game are dropped, so a retired game
 * has no row and no champion badge. Left out, every game the database sent is kept.
 */
export function asScores(v: unknown, known?: readonly string[]): Scores | null {
  if (!isObj(v)) return null;
  return { today: block(v.today, known), week: block(v.week, known), last_week: block(v.last_week, known) };
}

/* ───────── badges ───────── */

export type Badge = { key: string; label: string; id: string; name: string; detail: string };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "7.5 min" — whole minutes without the ".0". */
export const minutesWord = (m: number): string => `${Number.isInteger(m) ? m : Number(m.toFixed(1))} min`;
/** "4.5" — one decimal at most, no trailing zero. */
export const ratingWord = (r: number): string => String(Number(r.toFixed(1)));

/**
 * The week's leaders as badges: Top seller (at least five paid bills), Fastest turns, Guest favourite, Quickest reset, and one
 * champion for each game that has a score. The lists arrive ordered, so a leader is the first row. `gameLabel` names a game.
 */
export function badgesOf(week: ScoreBlock, gameLabel: (key: string) => string = (k) => k, order: readonly string[] = []): Badge[] {
  const out: Badge[] = [];
  const s = week.sellers[0];
  if (s && s.n >= SELLER_BADGE_MIN_BILLS) out.push({ key: "seller", label: "Top seller", id: s.id, name: s.name, detail: plural(s.n, "bill") });
  const t = week.turns[0];
  if (t) out.push({ key: "turns", label: "Fastest turns", id: t.id, name: t.name, detail: `${minutesWord(t.minutes)} a table` });
  const r = week.reviews[0];
  if (r) out.push({ key: "reviews", label: "Guest favourite", id: r.id, name: r.name, detail: `${ratingWord(r.avg)} stars over ${plural(r.n, "review")}` });
  const q = week.resets[0];
  if (q) out.push({ key: "resets", label: "Quickest reset", id: q.id, name: q.name, detail: `${minutesWord(q.minutes)} a table` });
  const keys = [...order.filter((k) => week.games[k]), ...Object.keys(week.games).filter((k) => !order.includes(k))];
  for (const k of keys) {
    const top = week.games[k]?.[0];
    if (top) out.push({ key: `game:${k}`, label: `${gameLabel(k)} champion`, id: top.id, name: top.name, detail: top.score.toLocaleString("en-IN") });
  }
  return out;
}
