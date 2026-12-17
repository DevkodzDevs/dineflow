import { describe, it, expect } from "vitest";
import { perfGuard, qualityFor } from "./perf";

const feed = (g: ReturnType<typeof perfGuard>, n: number, ms: number) => { for (let i = 0; i < n; i++) g.frame(ms); };

describe("perfGuard (look, T2)", () => {
  it("stays at level 0 on a phone that keeps up", () => {
    const g = perfGuard();
    feed(g, 400, 16.7);
    expect(g.level()).toBe(0);
  });
  it("steps down one level when more than a quarter of the first 120 frames are slow", () => {
    const g = perfGuard();
    for (let i = 0; i < 120; i++) g.frame(i < 31 ? 40 : 16);   // 31 of 120 = 25.8 %
    expect(g.level()).toBe(1);
  });
  it("does not step down at exactly a quarter, nor on a few hiccups", () => {
    const a = perfGuard();
    for (let i = 0; i < 120; i++) a.frame(i < 30 ? 40 : 16);   // 30 of 120 = 25 %, not more
    expect(a.level()).toBe(0);
    const b = perfGuard();
    for (let i = 0; i < 120; i++) b.frame(i % 20 === 0 ? 60 : 16);
    expect(b.level()).toBe(0);
  });
  it("can drop to level 2 in the second window, and never goes back up", () => {
    const g = perfGuard();
    feed(g, 120, 40);
    expect(g.level()).toBe(1);
    feed(g, 120, 40);
    expect(g.level()).toBe(2);
    feed(g, 2000, 8);
    expect(g.level()).toBe(2);
  });
  it("stops judging after two windows: a slow stretch later in the round changes nothing", () => {
    const g = perfGuard();
    feed(g, 240, 16);
    feed(g, 1000, 60);
    expect(g.level()).toBe(0);
  });
  it("judges one level per window, never two at once", () => {
    const g = perfGuard();
    feed(g, 119, 90);
    expect(g.level()).toBe(0);
    g.frame(90);
    expect(g.level()).toBe(1);
  });
  it("ignores a hidden-tab gap and nonsense frames", () => {
    const g = perfGuard();
    feed(g, 119, 16);
    g.frame(5000); g.frame(Number.NaN); g.frame(-3);
    expect(g.level()).toBe(0);
    g.frame(16);                                              // the 120th real frame: nothing was slow
    feed(g, 10, 16);
    expect(g.level()).toBe(0);
  });
  it("takes its numbers as options", () => {
    const g = perfGuard({ window: 10, slowMs: 30, share: 0.5, windows: 1 });
    for (let i = 0; i < 10; i++) g.frame(i < 6 ? 31 : 10);
    expect(g.level()).toBe(1);
    feed(g, 50, 100);
    expect(g.level()).toBe(1);                                 // one window judged, that is all
  });
  it("maps a level to the quality the plan names", () => {
    expect(qualityFor(0)).toEqual({ level: 0, particles: true, crowdLoop: true, shake: true, maxDpr: 2 });
    expect(qualityFor(1)).toEqual({ level: 1, particles: false, crowdLoop: false, shake: true, maxDpr: 1.5 });
    expect(qualityFor(2)).toEqual({ level: 2, particles: false, crowdLoop: false, shake: false, maxDpr: 1 });
  });
});
