import { describe, expect, it } from "vitest";
import { BOUNDS } from "../corner";
import {
  BALLS, MAX_SCORE, WICKETS, WINDOW_MS, ballCycleMs, ballStream, dailyTarget, outcome, runsOf, scoreOf,
  type Side, type Token,
} from "./superOver";

const rank = (t: Token) => (t === "W" ? -1 : Number(t));

describe("ballStream", () => {
  it("is the same for the same seed and differs between seeds", () => {
    expect(ballStream(1234)).toEqual(ballStream(1234));
    expect(ballStream(1234)).not.toEqual(ballStream(1235));
    expect(ballStream(7)).toHaveLength(BALLS);
  });
  it("keeps every ball inside its design limits", () => {
    for (const seed of [1, 99, 123456, 0x7fffffff]) {
      for (const b of ballStream(seed)) {
        expect(b.paceMs).toBeGreaterThanOrEqual(1000);
        expect(b.paceMs).toBeLessThanOrEqual(1500);
        expect(["off", "leg"]).toContain(b.fielder);
      }
    }
  });
  it("takes at least 70 s for 18 balls, so a perfect innings (138) is within 2 points a second", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const total = ballStream(seed).reduce((a, b) => a + ballCycleMs(b), 0) / 1000;
      expect(total).toBeGreaterThanOrEqual(60);
      expect(total).toBeGreaterThanOrEqual(70);
      expect(total * BOUNDS.super_over.perSecond!).toBeGreaterThanOrEqual(6 * BALLS + 10 * WICKETS);
    }
  });
});

describe("outcome", () => {
  it("is monotonic: a smaller error is never worse", () => {
    for (const fielder of ["off", "leg"] as Side[]) {
      for (const side of ["off", "leg", null] as (Side | null)[]) {
        let prev = Infinity;
        for (let e = 0; e <= 600; e += 1) {
          const r = rank(outcome(e, side, fielder));
          expect(r).toBeLessThanOrEqual(prev);
          prev = r;
        }
      }
    }
  });
  it("gives 6 for a perfect shot, out for a wild one, and ignores early or late alike", () => {
    expect(outcome(0, "off", "leg")).toBe("6");
    expect(outcome(WINDOW_MS + 1, "off", "leg")).toBe("W");
    expect(outcome(-80, "leg", "off")).toBe(outcome(80, "leg", "off"));
  });
  it("turns a 4 into a single when the fielder is on the shot's side, and not otherwise", () => {
    expect(outcome(70, "off", "off")).toBe("1");
    expect(outcome(70, "off", "leg")).toBe("4");
    expect(outcome(70, null, "leg")).toBe("4");
    expect(outcome(10, "off", "off")).toBe("6");
  });
  it("gives about 15% sixes to a good player (timing error ~ N(0, 120 ms))", () => {
    let s = 0xdecaf;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
    let sixes = 0; const N = 20000;
    for (let i = 0; i < N; i++) if (outcome(gauss() * 120, "off", "leg") === "6") sixes++;
    expect(sixes / N).toBeGreaterThan(0.1);
    expect(sixes / N).toBeLessThan(0.3);
  });
  it("counts runs", () => {
    expect(runsOf("6")).toBe(6);
    expect(runsOf("W")).toBe(0);
  });
});

describe("dailyTarget", () => {
  it("is stable per date and always 24 … 42", () => {
    expect(dailyTarget("2026-12-17")).toBe(dailyTarget("2026-12-17"));
    const seen = new Set<number>();
    for (let d = 1; d <= 366; d++) {
      const t = dailyTarget(`2026-${String(1 + Math.floor((d - 1) / 31)).padStart(2, "0")}-${String(1 + ((d - 1) % 31)).padStart(2, "0")}`);
      expect(t).toBeGreaterThanOrEqual(24);
      expect(t).toBeLessThanOrEqual(42);
      seen.add(t);
    }
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe("scoreOf", () => {
  it("is just runs below the target and adds 10 per wicket in hand once it is reached", () => {
    expect(scoreOf(20, 0, 31)).toBe(20);
    expect(scoreOf(31, 0, 31)).toBe(61);
    expect(scoreOf(35, 2, 31)).toBe(45);
    expect(scoreOf(35, 3, 31)).toBe(35);
  });
  it("never exceeds 150 or goes below 0", () => {
    expect(scoreOf(108, 0, 24)).toBe(138);
    expect(scoreOf(500, 0, 24)).toBe(MAX_SCORE);
    expect(scoreOf(-5, 0, 30)).toBe(0);
    expect(scoreOf(138, 0, 24)).toBeLessThanOrEqual(BOUNDS.super_over.maxScore!);
  });
});
