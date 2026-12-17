/**
 * Menu Master's pure logic — questions from the property's own dishes, and the score exactly as `corner_session_end` (0233) marks it.
 *
 * The server ignores the claimed score and re-marks `stats.answers`: each of the first ten DISTINCT dishes answered with the dish's
 * own price scores 100, plus up to 50 for speed — `50 - floor(max(ms - 1000, 0) / 200)`, clamped to 0..50 (50 under a second, one
 * less for every 200 ms after). A repeat of a dish, or a dish that is not on the menu, scores nothing and does not use up a place.
 */
import { seeded } from "./kit";
import type { CornerDish } from "../corner";

export const QUESTIONS = 10;
export const MIN_DISHES = 8;
export const QUESTION_MS = 10000;

export type Question = {
  dish: CornerDish;
  /** Four distinct prices, one of them the dish's own, in the order they are shown. */
  options: number[];
};
export type Answer = { item: string; price: number; ms: number };

/** The dishes a question can be made of: a real price, each dish once. */
export function priced(menu: readonly CornerDish[]): CornerDish[] {
  const seen = new Set<string>();
  const out: CornerDish[] = [];
  for (const d of menu) {
    if (!d || seen.has(d.id) || !Number.isFinite(Number(d.price)) || Number(d.price) <= 0) continue;
    seen.add(d.id);
    out.push({ ...d, price: Number(d.price) });
  }
  return out;
}

/** Fewer than eight dishes with a price: there is no game to play. */
export const tooFewDishes = (menu: readonly CornerDish[]): boolean => priced(menu).length < MIN_DISHES;

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/**
 * Three wrong prices for a dish: real prices of other dishes within ±40% (distinct, never the right one) first; the right price
 * ±10–30% rounded to ₹5 when the menu has too few of those.
 */
export function wrongPrices(dish: CornerDish, all: readonly CornerDish[], rng: ReturnType<typeof seeded>, count = 3): number[] {
  const right = Number(dish.price);
  const near = [...new Set(all.filter((d) => d.id !== dish.id).map((d) => Number(d.price)))].filter(
    (p) => p > 0 && p !== right && p >= right * 0.6 && p <= right * 1.4,
  );
  near.sort((x, y) => x - y);
  const out: number[] = rng.shuffle(near).slice(0, count);
  let guard = 0;
  while (out.length < count && guard++ < 60) {
    const pct = (10 + rng.int(0, 20)) / 100;
    const p = round5(right * (1 + (rng.next() < 0.5 ? -pct : pct)));
    if (p !== right && !out.includes(p)) out.push(p);
  }
  // a very cheap dish can run out of rounded candidates: step up by ₹5 until there are enough
  for (let p = round5(right) + 5; out.length < count; p += 5) if (p !== right && !out.includes(p)) out.push(p);
  return out;
}

/** The round's questions — the same seed and menu give the same ten on every device. Empty when the menu is too small. */
export function buildQuestions(menu: readonly CornerDish[], seed: number, n = QUESTIONS): Question[] {
  const dishes = priced(menu);
  if (dishes.length < MIN_DISHES) return [];
  const rng = seeded(seed);
  // a stable order first (by id) so the shuffle does not depend on the order the database answered in
  const base = dishes.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const chosen = rng.shuffle(base).slice(0, Math.min(n, base.length));
  return chosen.map((dish) => ({
    dish,
    options: rng.shuffle([Number(dish.price), ...wrongPrices(dish, base, rng)]),
  }));
}

/** The speed bonus: 50 under a second, one less for every 200 ms after, never below 0. */
export const speedBonus = (ms: number): number => Math.max(0, Math.min(50, 50 - Math.floor(Math.max(ms - 1000, 0) / 200)));

/** Points for one answer: 0 when wrong, 100 + speed when right. */
export const pointsFor = (right: boolean, ms: number): number => (right ? 100 + speedBonus(Number.isFinite(ms) ? Math.max(0, ms) : 60000) : 0);

/** The score as the server marks it: first ten distinct dishes, right = the dish's own price. */
export function scoreOf(answers: readonly Answer[], menu: readonly CornerDish[]): number {
  const byId = new Map(menu.map((d) => [d.id, Number(d.price)]));
  const seen = new Set<string>();
  let score = 0;
  for (const a of answers) {
    if (seen.size >= 10) break;
    if (!a || typeof a.item !== "string" || seen.has(a.item)) continue;
    seen.add(a.item);
    score += pointsFor(byId.get(a.item) === Number(a.price), a.ms);
  }
  return score;
}
