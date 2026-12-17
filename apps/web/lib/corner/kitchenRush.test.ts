import { describe, expect, it } from "vitest";
import {
  LIVES, MAX_RAIL, MIN_DISHES, MULTS, PASS_SIZE, SCORE_CAP, SERVICE_S,
  advance, buildPass, createService, finalScore, fitToPass, multLevel, planSchedule, serve, wantedOf,
  type Service,
} from "./kitchenRush";

const MENU = Array.from({ length: 10 }, (_, i) => `d${i + 1}`);

/** Play a service with a cook who serves every dish of the oldest ticket `tapS` seconds after the last tap. */
function play(seed: number, tapS: number, check?: (s: Service) => void) {
  const s = createService(seed, MENU);
  const dt = 0.05;
  let cool = 0;
  while (!s.over) {
    advance(s, dt);
    cool -= dt;
    while (cool <= 0 && !s.over && s.rail.length) {
      const t = s.rail[0];
      const it = t.items.find((x) => !x.done)!;
      serve(s, t.id, it.d);
      cool += tapS;
    }
    if (cool < 0) cool = 0;
    check?.(s);
  }
  return s;
}

describe("Kitchen Rush: the schedule", () => {
  it("is the same for the same seed and menu, and differs for another seed", () => {
    expect(planSchedule(1234, MENU)).toEqual(planSchedule(1234, MENU));
    expect(planSchedule(1234, MENU)).not.toEqual(planSchedule(4321, MENU));
  });
  it("asks for 2–4 dishes from the menu, in time order, and tickets come faster later", () => {
    const sch = planSchedule(77, MENU);
    expect(sch.length).toBeGreaterThan(18);
    for (const p of sch) {
      expect(p.dishes.length).toBeGreaterThanOrEqual(2);
      expect(p.dishes.length).toBeLessThanOrEqual(4);
      for (const d of p.dishes) expect(MENU).toContain(d);
      expect(p.ttl).toBeGreaterThan(10);
    }
    for (let i = 1; i < sch.length; i++) expect(sch[i].at).toBeGreaterThan(sch[i - 1].at);
    const half = sch.filter((p) => p.at < SERVICE_S / 2), rest = sch.filter((p) => p.at >= SERVICE_S / 2);
    expect(rest.length / (SERVICE_S / 2)).toBeGreaterThan(half.length / (SERVICE_S / 2));
  });
  it("two services with one seed drop the same tickets", () => {
    const a = createService(9, MENU), b = createService(9, MENU);
    for (let i = 0; i < 600; i++) { advance(a, 0.1); advance(b, 0.1); }
    expect(a.rail.map((t) => t.items.map((x) => x.d))).toEqual(b.rail.map((t) => t.items.map((x) => x.d)));
  });
  it("needs at least six dishes (the screen's rule)", () => { expect(MIN_DISHES).toBe(6); });
});

describe("Kitchen Rush: scoring and the multiplier", () => {
  it("steps ×1 → ×1.5 → ×2 → ×3 with clean tickets in a row", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 12].map((n) => MULTS[multLevel(n)])).toEqual([1, 1, 1.5, 1.5, 2, 2, 3, 3]);
  });
  it("a right dish ticks off, the last one scores by size and time left", () => {
    const s = createService(5, MENU);
    advance(s, 2);
    const t = s.rail[0];
    for (const it of t.items.slice()) serve(s, t.id, it.d);
    expect(s.rail.find((x) => x.id === t.id)).toBeUndefined();
    expect(s.score).toBeGreaterThanOrEqual(t.n * 20 + Math.round(t.n * 15 * 0.9));
    expect(s.streak).toBe(1);
  });
  it("a wrong dish costs a life, resets the multiplier and the ticket no longer counts as clean", () => {
    const s = createService(5, MENU);
    s.streak = 4; s.best = 4;
    advance(s, 2);
    const t = s.rail[0];
    const wrong = MENU.find((d) => !t.items.some((x) => x.d === d))!;
    const ev = serve(s, t.id, wrong);
    expect(ev[0].k).toBe("wrong");
    expect(s.lives).toBe(LIVES - 1);
    expect(s.streak).toBe(0);
    expect(s.stats.mistakes).toBe(1);
    for (const it of t.items.slice()) serve(s, t.id, it.d);
    expect(s.streak).toBe(0);              // finished, scored, but not a clean ticket
    expect(s.score).toBeGreaterThan(0);
    expect(s.best).toBe(4);
  });
  it("a high multiplier scales the points", () => {
    const a = createService(5, MENU), b = createService(5, MENU);
    b.streak = 6;
    for (const s of [a, b]) { advance(s, 2); for (const it of s.rail[0].items.slice()) serve(s, s.rail[0].id, it.d); }
    expect(b.score).toBe(a.score * 3);
  });
});

describe("Kitchen Rush: expiry and lives", () => {
  it("an expired ticket costs a life and the multiplier", () => {
    const s = createService(5, MENU);
    s.streak = 3;
    advance(s, 2);
    const ttl = s.rail[0].ttl;
    const ev = advance(s, ttl + 0.5);
    expect(ev.some((e) => e.k === "expire")).toBe(true);
    expect(s.lives).toBe(LIVES - 1);
    expect(s.streak).toBe(0);
    expect(s.stats.expired).toBeGreaterThanOrEqual(1);
  });
  it("the service ends when the lives run out, and nothing is served after that", () => {
    const s = createService(5, MENU);
    const evs = [];
    for (let i = 0; i < 2400 && !s.over; i++) evs.push(...advance(s, 0.1));
    expect(s.over).toBe(true);
    expect(s.lives).toBe(0);
    expect(evs.filter((e) => e.k === "over")).toHaveLength(1);
    expect(serve(s, 1, "d1")).toEqual([]);
  });
  it("the rail never holds more than four tickets", () => {
    const s = createService(11, MENU);
    for (let i = 0; i < 2400 && !s.over; i++) { advance(s, 0.1); expect(s.rail.length).toBeLessThanOrEqual(MAX_RAIL); }
  });
});

describe("Kitchen Rush: the pass", () => {
  it("always shows six different dishes, and everything the rail needs", () => {
    play(31, 0.6, (s) => {
      expect(s.pass).toHaveLength(PASS_SIZE);
      expect(new Set(s.pass).size).toBe(PASS_SIZE);
      for (const d of wantedOf(s.rail)) expect(s.pass).toContain(d);
      for (const d of s.pass) expect(MENU).toContain(d);
    });
  });
  it("keeps tiles in place and swaps a used-up tile for a decoy", () => {
    const menu = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const rnd = () => 0;
    const first = buildPass([], ["a", "b"], [], menu, rnd);
    expect(first).toHaveLength(6);
    expect(first.slice(0, 2)).toEqual(["a", "b"]);
    const next = buildPass(first, ["b"], ["a", "b"], menu, rnd);
    expect(next[1]).toBe("b");
    expect(next[0]).not.toBe("a");
    expect(next.slice(2)).toEqual(first.slice(2));
  });
  it("works with exactly six dishes", () => {
    const six = MENU.slice(0, 6);
    const s = createService(3, six);
    for (let i = 0; i < 300; i++) { advance(s, 0.1); expect(new Set(s.pass).size).toBe(6); }
  });
  it("never lets the rail want more than five different dishes", () => {
    expect(new Set(fitToPass(["a", "b", "c", "d"], ["e", "f", "g"])).size).toBeLessThanOrEqual(5);
    expect(fitToPass(["a", "b"], [])).toEqual(["a", "b"]);
  });
});

describe("Kitchen Rush: the server's bounds", () => {
  it("a perfect cook (instant taps) stays under 9000 and 50 points a second", () => {
    const s = play(2024, 0.05);
    expect(s.over).toBe(true);
    expect(s.lives).toBe(LIVES);
    expect(s.stats.mistakes + s.stats.expired).toBe(0);
    expect(s.score).toBeLessThan(SCORE_CAP);
    expect(s.score / s.t).toBeLessThan(50);
  });
  it("across many seeds, perfect play and fast play never break the bounds", () => {
    for (let seed = 1; seed <= 25; seed++) {
      for (const tap of [0.05, 0.5]) {
        const s = play(seed * 7919, tap);
        expect(s.score).toBeLessThan(SCORE_CAP);
        expect(s.score / Math.max(1, s.t)).toBeLessThan(50);
      }
    }
  });
  it("finalScore clamps to 9000 and to the points-a-second rule", () => {
    expect(finalScore(20000, 180)).toBeLessThanOrEqual(SCORE_CAP);
    expect(finalScore(20000, 180)).toBe(180 * 45);
    expect(finalScore(20000, 400)).toBe(SCORE_CAP);
    expect(finalScore(5000, 60)).toBeLessThanOrEqual(60 * 50);
    expect(finalScore(-5, 60)).toBe(0);
    expect(finalScore(1234.9, 180)).toBe(1234);
  });
});
