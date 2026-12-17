import { describe, expect, it } from "vitest";
import { asScores, badgesOf, minutesWord, ratingWord, type ScoreBlock } from "./scores";

const P = (n: number) => ({ id: `p${n}`, name: `Person ${n}`, tone: n % 2 ? "ocean" : null });
const emptyBlock = (): ScoreBlock => ({ from: null, to: null, sellers: [], turns: [], reviews: [], best_review: null, resets: [], games: {} });
const raw = {
  from: "2026-12-17", to: "2026-12-17",
  sellers: [{ ...P(1), n: 6, amount: "1234.50" }, { ...P(2), n: "3", amount: 800 }],
  turns: [{ ...P(3), n: 4, minutes: "38.5" }],
  reviews: [{ ...P(4), n: 2, avg: 4.5 }],
  best_review: { ...P(5), rating: 5, comment: "Lovely service", at: "2026-12-17T10:00:00Z" },
  resets: [{ ...P(6), n: 3, minutes: 6 }],
  games: { carrom: [{ session: "s1", ...P(7), score: 90 }], super_over: [{ session: "s2", ...P(8), score: 42 }] },
};

describe("asScores", () => {
  it("is null for off, junk and missing", () => {
    expect(asScores(null)).toBeNull();
    expect(asScores(undefined)).toBeNull();
    expect(asScores("x")).toBeNull();
    expect(asScores([])).toBeNull();
    expect(asScores(5)).toBeNull();
  });

  it("reads a good answer and coerces numbers", () => {
    const s = asScores({ today: raw, week: raw, last_week: raw });
    expect(s).not.toBeNull();
    const t = s!.today;
    expect(t.from).toBe("2026-12-17");
    expect(t.sellers).toHaveLength(2);
    expect(t.sellers[0]).toMatchObject({ id: "p1", n: 6, amount: 1234.5 });
    expect(t.sellers[1].n).toBe(3);
    expect(t.turns[0].minutes).toBe(38.5);
    expect(t.reviews[0].avg).toBe(4.5);
    expect(t.best_review).toMatchObject({ rating: 5, comment: "Lovely service", name: "Person 5" });
    expect(t.resets[0].minutes).toBe(6);
    expect(t.games.carrom[0]).toMatchObject({ session: "s1", score: 90 });
  });

  it("keeps amounts only when present", () => {
    const noAmt = { ...raw, sellers: [{ ...P(1), n: 6 }] };
    const s = asScores({ today: noAmt, week: noAmt, last_week: noAmt })!;
    expect("amount" in s.today.sellers[0]).toBe(false);
    const withAmt = asScores({ today: raw, week: raw, last_week: raw })!;
    expect(withAmt.today.sellers[0].amount).toBe(1234.5);
    const nullAmt = { ...raw, sellers: [{ ...P(1), n: 6, amount: null }] };
    expect("amount" in asScores({ today: nullAmt })!.today.sellers[0]).toBe(false);
  });

  it("drops bad rows and never throws", () => {
    const bad = {
      sellers: [null, 4, "x", { name: "No id", n: 2 }, { id: "a", name: "", n: 2 }, { id: "a", name: "A", n: "many" }, { ...P(1), n: 2 }],
      turns: [{ ...P(1), n: 3 }, { ...P(2), n: 3, minutes: "soon" }, { ...P(3), n: 3, minutes: 9 }],
      reviews: "nope",
      best_review: { id: "x", name: "X", rating: "abc" },
      games: { carrom: [{ ...P(1), score: 5 }, { session: "s", ...P(2), score: "7" }], menu_master: [], bad: "x" },
    };
    const s = asScores({ today: bad, week: null, last_week: 3 })!;
    expect(s.today.sellers.map((r) => r.id)).toEqual(["p1"]);
    expect(s.today.turns.map((r) => r.id)).toEqual(["p3"]);
    expect(s.today.reviews).toEqual([]);
    expect(s.today.best_review).toBeNull();
    expect(Object.keys(s.today.games)).toEqual(["carrom"]);
    expect(s.today.games.carrom[0].score).toBe(7);
    expect(s.week).toEqual(emptyBlock());
    expect(s.last_week).toEqual(emptyBlock());
  });

  it("caps lists at five and games at three", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ ...P(i + 1), n: 1 }));
    const g = Array.from({ length: 6 }, (_, i) => ({ session: `s${i}`, ...P(i + 1), score: 10 - i }));
    const s = asScores({ today: { sellers: many, games: { carrom: g } } })!;
    expect(s.today.sellers).toHaveLength(5);
    expect(s.today.games.carrom).toHaveLength(3);
  });

  it("treats an empty comment as none and a bad date as none", () => {
    const s = asScores({ today: { best_review: { ...P(1), rating: 4, comment: "  ", at: "never" } } })!;
    expect(s.today.best_review).toMatchObject({ comment: null, at: null });
  });
});

describe("badgesOf", () => {
  const week = asScores({ today: raw, week: raw, last_week: raw })!.week;
  const label = (k: string) => (k === "carrom" ? "Carrom" : k === "super_over" ? "Super Over" : k);

  it("lists every leader, then a champion per game", () => {
    const b = badgesOf(week, label, ["super_over", "carrom"]);
    expect(b.map((x) => x.key)).toEqual(["seller", "turns", "reviews", "resets", "game:super_over", "game:carrom"]);
    expect(b[0]).toMatchObject({ label: "Top seller", name: "Person 1", detail: "6 bills" });
    expect(b[1].detail).toBe("38.5 min a table");
    expect(b[2].detail).toBe("4.5 stars over 2 reviews");
    expect(b[4]).toMatchObject({ label: "Super Over champion", detail: "42" });
  });

  it("needs five bills for Top seller", () => {
    const w = { ...week, sellers: [{ ...week.sellers[0], n: 4 }] };
    expect(badgesOf(w, label).some((x) => x.key === "seller")).toBe(false);
    const w5 = { ...week, sellers: [{ ...week.sellers[0], n: 5 }] };
    expect(badgesOf(w5, label).find((x) => x.key === "seller")?.detail).toBe("5 bills");
  });

  it("is empty for an empty week and says '1 review' in the singular", () => {
    expect(badgesOf(emptyBlock())).toEqual([]);
    const w = { ...emptyBlock(), reviews: [{ ...P(1), n: 1, avg: 5 }] };
    expect(badgesOf(w)[0].detail).toBe("5 stars over 1 review");
  });
});

describe("words", () => {
  it("formats minutes and ratings", () => {
    expect(minutesWord(6)).toBe("6 min");
    expect(minutesWord(6.04)).toBe("6 min");
    expect(minutesWord(7.5)).toBe("7.5 min");
    expect(ratingWord(4.5)).toBe("4.5");
    expect(ratingWord(5)).toBe("5");
    expect(ratingWord(4.667)).toBe("4.7");
  });
});
