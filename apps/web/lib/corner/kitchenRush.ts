/**
 * Kitchen Rush — the rules, with no screen in them (the game is `app/(app)/corner/games/KitchenRush.tsx`).
 *
 * A three-minute service. Tickets drop onto a rail (at most 4), each asking for 2–4 of this property's dishes against a
 * draining timer. The pass shows 6 dishes: what the rail needs, plus decoys. A finished ticket scores by its size and the
 * time it had left, times a multiplier that clean tickets in a row build (×1 → ×1.5 → ×2 → ×3). A wrong dish or an expired
 * ticket costs one of three lives and drops the multiplier to ×1.
 *
 * The ticket schedule is a pure function of the seed and the menu (same seed → same tickets, on every device); only the
 * pass's decoys depend on how you play. The engine is mutable on purpose — the screen keeps one in a ref and ticks it.
 *
 * Server bounds (`BOUNDS.kitchen_rush`): ≤ 9000 and ≤ 50 points a second. A perfect player lands near 7000 (≈ 40/s) — the
 * tests play one — and `finalScore` clamps anyway, so a slip in the numbers can never be a rejected round.
 */
import { seeded } from "./kit";

export const MIN_DISHES = 6;
export const SERVICE_S = 180;
export const MAX_RAIL = 4;
export const PASS_SIZE = 6;
export const LIVES = 3;
/** Points per dish on a ticket, and up to this much more per dish for the time left on it. */
export const POINTS_PER_DISH = 20;
export const SPEED_PER_DISH = 15;
export const MULTS = [1, 1.5, 2, 3] as const;
export const SCORE_CAP = 9000;
/** A little under the server's 50 a second, so the clock difference between the phone and the server cannot tip it. */
export const RATE_CAP = 45;
/** No new ticket in the last seconds: it could not be finished anyway. */
const LAST_CALL_S = 8;

/** One planned ticket: when it drops, what it asks for, how long the cook has. */
export type Planned = { id: number; at: number; dishes: string[]; ttl: number };
export type Item = { d: string; done: boolean };
export type Ticket = { id: number; items: Item[]; n: number; ttl: number; left: number; dirty: boolean };
export type Stats = { tickets: number; dishes: number; mistakes: number; expired: number };

export type Ev =
  | { k: "spawn"; ticket: number }
  | { k: "expire"; ticket: number }
  | { k: "wrong"; ticket: number; dish: string }
  | { k: "dish"; ticket: number; dish: string }
  | { k: "done"; ticket: number; points: number; level: number }
  | { k: "over"; why: "time" | "lives" };

export type Service = {
  menu: string[];
  schedule: Planned[];
  nextAt: number;
  t: number;
  duration: number;
  rail: Ticket[];
  lives: number;
  score: number;
  streak: number;
  best: number;
  stats: Stats;
  over: boolean;
  pass: string[];
  prevWanted: string[];
  rng: () => number;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The multiplier step for a run of clean tickets: 0–1 → ×1, 2–3 → ×1.5, 4–5 → ×2, 6+ → ×3. */
export const multLevel = (streak: number) => (streak >= 6 ? 3 : streak >= 4 ? 2 : streak >= 2 ? 1 : 0);

function dishCount(x: number, p: number): number {
  if (p < 0.25) return x < 0.65 ? 2 : 3;
  if (p < 0.6) return x < 0.25 ? 2 : x < 0.75 ? 3 : 4;
  return x < 0.15 ? 2 : x < 0.6 ? 3 : 4;
}

/** Every ticket of a service, in drop order. Pure: the seed and the menu decide it. They come faster as the service goes on. */
export function planSchedule(seed: number, menu: readonly string[], durationS = SERVICE_S): Planned[] {
  const r = seeded(seed);
  const out: Planned[] = [];
  let t = 1.5, id = 1;
  while (t < durationS - LAST_CALL_S && menu.length > 0) {
    const p = t / durationS;
    const n = dishCount(r.next(), p);
    const dishes: string[] = [];
    for (let i = 0; i < n; i++) dishes.push(r.pick(menu));
    out.push({ id: id++, at: round1(t), dishes, ttl: Math.round((10 + 5 * n) * (1 - 0.25 * p)) });
    t += (8 - 2.5 * p) * (0.85 + 0.3 * r.next());          // a gap of ~8 s, down to ~5.5 s, never the same twice
  }
  return out;
}

/**
 * Hold the rail to what the pass can show: at most 5 different dishes asked for at once (so there is always a decoy tile).
 * A dish that would be a sixth different one is swapped, without any dice, for one the rail already wants.
 */
export function fitToPass(dishes: readonly string[], railWants: readonly string[]): string[] {
  const set = new Set(railWants);
  const out: string[] = [];
  for (const d of dishes) {
    if (set.has(d) || set.size < PASS_SIZE - 1) { set.add(d); out.push(d); continue; }
    const have = Array.from(set);
    out.push(have[out.length % have.length]);
  }
  return out;
}

/** The distinct dishes the rail still needs, oldest ticket first. */
export const wantedOf = (rail: readonly Ticket[]): string[] => {
  const seen = new Set<string>();
  for (const t of rail) for (const it of t.items) if (!it.done) seen.add(it.d);
  return Array.from(seen);
};

/**
 * The six tiles. Tiles keep their place; a dish the rail needs is always on the pass; a tile whose dish was just used up
 * is swapped for a fresh decoy; empty places take decoys that are not already there.
 */
export function buildPass(prev: readonly string[], wanted: readonly string[], prevWanted: readonly string[], menu: readonly string[], rnd: () => number): string[] {
  const slots: (string | null)[] = Array.from({ length: PASS_SIZE }, (_, i) => prev[i] ?? null);
  const want = new Set(wanted);
  const removed = new Set<string>();
  for (let i = 0; i < slots.length; i++) {
    const d = slots[i];
    if (d && !want.has(d) && prevWanted.includes(d)) { removed.add(d); slots[i] = null; }
  }
  for (const w of wanted) {
    if (slots.includes(w)) continue;
    let i = slots.indexOf(null);
    if (i < 0) i = slots.findIndex((d) => d !== null && !want.has(d));
    if (i < 0) break;
    slots[i] = w;
  }
  for (let i = 0; i < slots.length; i++) {
    if (slots[i] !== null) continue;
    let pool = menu.filter((m) => !slots.includes(m) && !removed.has(m));
    if (!pool.length) pool = menu.filter((m) => !slots.includes(m));
    if (!pool.length) pool = menu.slice();
    slots[i] = pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))];
  }
  return slots as string[];
}

function refreshPass(s: Service) {
  const wanted = wantedOf(s.rail);
  s.pass = buildPass(s.pass, wanted, s.prevWanted, s.menu, s.rng);
  s.prevWanted = wanted;
}

export function createService(seed: number, menu: readonly string[], durationS = SERVICE_S): Service {
  const ids = Array.from(new Set(menu));
  const s: Service = {
    menu: ids, schedule: planSchedule(seed, ids, durationS), nextAt: 0, t: 0, duration: durationS, rail: [],
    lives: LIVES, score: 0, streak: 0, best: 0, stats: { tickets: 0, dishes: 0, mistakes: 0, expired: 0 },
    over: false, pass: [], prevWanted: [], rng: seeded((seed ^ 0x5bd1e995) >>> 0).next,
  };
  refreshPass(s);
  return s;
}

function finish(s: Service, ev: Ev[], why: "time" | "lives") {
  if (s.over) return;
  s.over = true;
  ev.push({ k: "over", why });
}

function loseLife(s: Service, ev: Ev[]) {
  s.lives = Math.max(0, s.lives - 1);
  s.streak = 0;
  if (s.lives <= 0) finish(s, ev, "lives");
}

/** Move the service on by `dt` seconds of play: timers drain, tickets expire, the next ticket drops if the rail has room. */
export function advance(s: Service, dt: number): Ev[] {
  const ev: Ev[] = [];
  if (s.over || dt <= 0) return ev;
  s.t += dt;
  let changed = false;
  for (const t of s.rail.slice()) {
    t.left -= dt;
    if (t.left <= 0) {
      s.rail.splice(s.rail.indexOf(t), 1);
      s.stats.expired++;
      ev.push({ k: "expire", ticket: t.id });
      loseLife(s, ev);
      changed = true;
    }
  }
  while (!s.over && s.nextAt < s.schedule.length && s.schedule[s.nextAt].at <= s.t && s.rail.length < MAX_RAIL) {
    const p = s.schedule[s.nextAt++];
    const dishes = fitToPass(p.dishes, wantedOf(s.rail));
    s.rail.push({ id: p.id, items: dishes.map((d) => ({ d, done: false })), n: dishes.length, ttl: p.ttl, left: p.ttl, dirty: false });
    ev.push({ k: "spawn", ticket: p.id });
    changed = true;
  }
  if (changed) refreshPass(s);
  if (!s.over && s.t >= s.duration) finish(s, ev, "time");
  return ev;
}

/** Hand `dish` to `ticketId`. Right: it is ticked off, and a full ticket scores. Wrong: a life, and the multiplier is gone. */
export function serve(s: Service, ticketId: number, dish: string): Ev[] {
  const ev: Ev[] = [];
  if (s.over) return ev;
  const t = s.rail.find((x) => x.id === ticketId);
  if (!t) return ev;
  const it = t.items.find((x) => !x.done && x.d === dish);
  if (!it) {
    t.dirty = true;
    s.stats.mistakes++;
    ev.push({ k: "wrong", ticket: t.id, dish });
    loseLife(s, ev);
    return ev;
  }
  it.done = true;
  s.stats.dishes++;
  ev.push({ k: "dish", ticket: t.id, dish });
  if (t.items.every((x) => x.done)) {
    const level = multLevel(s.streak);
    const points = Math.round((POINTS_PER_DISH * t.n + SPEED_PER_DISH * t.n * Math.max(0, t.left) / t.ttl) * MULTS[level]);
    s.score += points;
    s.stats.tickets++;
    if (!t.dirty) { s.streak++; s.best = Math.max(s.best, s.streak); }
    s.rail.splice(s.rail.indexOf(t), 1);
    ev.push({ k: "done", ticket: t.id, points, level });
  }
  refreshPass(s);
  return ev;
}

/** The score to report: never above the server's cap, never faster than its points-a-second rule for the time played. */
export function finalScore(score: number, playedS: number): number {
  const rate = Math.floor(Math.max(0, playedS) * RATE_CAP);
  return Math.max(0, Math.min(Math.floor(score), SCORE_CAP, rate));
}

export function endStats(s: Service) {
  return { tickets: s.stats.tickets, dishes: s.stats.dishes, mistakes: s.stats.mistakes, expired: s.stats.expired, bestStreak: s.best };
}
