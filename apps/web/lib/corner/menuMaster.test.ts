import { describe, expect, it } from "vitest";
import type { CornerDish } from "../corner";
import { buildQuestions, pointsFor, scoreOf, speedBonus, tooFewDishes, wrongPrices } from "./menuMaster";
import { seeded } from "./kit";

const dish = (i: number, price: number): CornerDish => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `Dish ${i}`, price, veg: i % 2 === 0, category: "Main", photo: null,
});
const MENU = [120, 140, 160, 180, 200, 220, 250, 280, 300, 320, 350, 400].map((p, i) => dish(i + 1, p));

describe("menu master questions", () => {
  it("the same seed gives the same questions, another seed another", () => {
    const a = buildQuestions(MENU, 42), b = buildQuestions(MENU, 42), c = buildQuestions(MENU, 43);
    expect(a).toEqual(b);
    expect(a.map((q) => q.dish.id)).not.toEqual(c.map((q) => q.dish.id));
    expect(buildQuestions([...MENU].reverse(), 42)).toEqual(a);
  });
  it("ten questions of distinct dishes, four distinct options including the right price", () => {
    const qs = buildQuestions(MENU, 7);
    expect(qs).toHaveLength(10);
    expect(new Set(qs.map((q) => q.dish.id)).size).toBe(10);
    for (const q of qs) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.options).toContain(q.dish.price);
      expect(q.options.every((p) => p > 0)).toBe(true);
    }
  });
  it("wrong prices are never the right one, even on a menu of one price", () => {
    const same = Array.from({ length: 9 }, (_, i) => dish(i + 1, 100));
    for (const q of buildQuestions(same, 3)) {
      expect(new Set(q.options).size).toBe(4);
      expect(q.options.filter((p) => p === 100)).toHaveLength(1);
    }
    expect(wrongPrices(dish(1, 5), same, seeded(1))).toHaveLength(3);
  });
  it("under eight priced dishes there is no game", () => {
    expect(tooFewDishes(MENU.slice(0, 7))).toBe(true);
    expect(buildQuestions(MENU.slice(0, 7), 1)).toEqual([]);
    expect(tooFewDishes([...MENU.slice(0, 7), dish(99, 0)])).toBe(true);
    expect(tooFewDishes(MENU.slice(0, 8))).toBe(false);
    expect(buildQuestions(MENU.slice(0, 8), 1)).toHaveLength(8);
  });
});

describe("menu master score mirrors corner_session_end", () => {
  const a = MENU[0], b = MENU[1], c = MENU[2];
  it("right in 500 ms = 150, right in 3000 ms = 140, wrong = 0", () => {
    expect(pointsFor(true, 500)).toBe(150);
    expect(pointsFor(true, 1000)).toBe(150);
    expect(pointsFor(true, 3000)).toBe(140);
    expect(pointsFor(true, 10000)).toBe(105);
    expect(pointsFor(true, 60000)).toBe(100);
    expect(pointsFor(false, 100)).toBe(0);
    expect(speedBonus(1200)).toBe(49);
  });
  it("marks by the dish's own price and ignores repeats", () => {
    expect(scoreOf([{ item: a.id, price: a.price, ms: 500 }, { item: b.id, price: b.price + 5, ms: 500 }, { item: c.id, price: c.price, ms: 3000 }], MENU)).toBe(290);
    expect(scoreOf([{ item: a.id, price: a.price, ms: 500 }, { item: a.id, price: a.price, ms: 500 }], MENU)).toBe(150);
    expect(scoreOf([{ item: "not-a-dish", price: 1, ms: 1 }], MENU)).toBe(0);
  });
  it("counts only the first ten distinct dishes, at most 1500", () => {
    const all = MENU.map((d) => ({ item: d.id, price: d.price, ms: 100 }));
    expect(scoreOf(all, MENU)).toBe(1500);
  });
});
