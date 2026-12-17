import { describe, expect, it } from "vitest";
import { BOUNDS } from "@/lib/corner";
import {
  MAX_DROPS, MAX_SCORE, PICKUP_GAP, SPEED_MAX, createSpawner, maxScorePerSecond, newRun, rawScore, reportScore, speedAt, step,
} from "./trayRunner";

const DT = 1 / 60;

describe("tray runner — the floor", () => {
  it("the same seed lays the same floor, whatever the call pattern", () => {
    const a = createSpawner(1234), b = createSpawner(1234), c = createSpawner(999);
    const la = a.upTo(2000).map((o) => ({ ...o }));
    for (let m = 0; m <= 2000; m += 37) b.upTo(m);
    expect(b.upTo(2000)).toEqual(la);
    expect(c.upTo(2000)).not.toEqual(la);
    expect(la.length).toBeGreaterThan(40);
  });

  it("never walls the player in, and keeps raised hands at least 45 m apart", () => {
    for (const seed of [1, 7, 42, 31337, 99999]) {
      const list = createSpawner(seed).upTo(3000);
      const byAt = new Map<number, typeof list[number][]>();
      for (const o of list) byAt.set(o.at, [...(byAt.get(o.at) ?? []), o]);
      for (const row of byAt.values()) {
        const blockers = new Set(row.filter((o) => o.kind === "chair" || o.kind === "colleague").map((o) => o.lane));
        expect(blockers.size).toBeLessThan(3);
        expect(row.length).toBeLessThanOrEqual(2);
      }
      const hands = list.filter((o) => o.kind === "hand");
      expect(hands.length).toBeGreaterThan(3);
      for (let i = 1; i < hands.length; i++) expect(hands[i].at - hands[i - 1].at).toBeGreaterThanOrEqual(PICKUP_GAP);
    }
  });
});

describe("tray runner — balance", () => {
  it("stays in range, and a bot that steadies when the tray leans never drops over 180 s", () => {
    const sp = createSpawner(5), s = newRun(5);
    let worst = 0;
    for (let i = 0; i < 180 * 60; i++) {
      step(s, { hold: Math.abs(s.balance) > 0.35 }, DT, sp.upTo(s.metres + 80));
      worst = Math.max(worst, Math.abs(s.balance));
      expect(Math.abs(s.balance)).toBeLessThanOrEqual(1.0001);
    }
    expect(worst).toBeLessThan(1);
  });

  it("holding steadies a leaning tray; not holding lets it run away", () => {
    const run = (hold: boolean) => {
      const s = newRun(11); s.balance = 0.6; s.bvel = 0.8;
      for (let i = 0; i < 90; i++) step(s, { hold }, DT, []);
      return Math.abs(s.balance);
    };
    expect(run(true)).toBeLessThan(0.1);
    // unheld it is either dropped (reset to 0 with a drop) or further out — never calmer than the steadied one by luck
    const s = newRun(11); s.balance = 0.6; s.bvel = 0.8;
    for (let i = 0; i < 90; i++) step(s, { hold: false }, DT, []);
    expect(s.drops > 0 || Math.abs(s.balance) > 0.1).toBe(true);
  });

  it("a sharp lane change tips the tray against the turn", () => {
    const s = newRun(3);
    step(s, { move: 1 }, DT, []);
    expect(s.lane).toBe(2);
    expect(s.bvel).toBeLessThan(-0.3);
  });

  it("three drops end the run, and it stops moving", () => {
    const s = newRun(8);
    const drops: number[] = [];
    for (let i = 0; i < 60 * 60 && !s.over; i++) {
      s.balance = 0.99; s.bvel = 3; // shoved over the edge every tick
      for (const e of step(s, {}, DT, [])) if (e.type === "drop") drops.push(e.drops);
    }
    expect(drops).toEqual([1, 2, 3]);
    expect(s.drops).toBe(MAX_DROPS);
    expect(s.over).toBe(true);
    const m = s.metres;
    step(s, {}, DT, []);
    expect(s.metres).toBe(m);
  });

  it("a spill is stepped over, a chair is not", () => {
    const spill = [{ id: 0, kind: "spill" as const, lane: 1 as const, at: 2, len: 1.8 }];
    const chair = [{ id: 0, kind: "chair" as const, lane: 1 as const, at: 2, len: 1.2 }];
    const a = newRun(1), b = newRun(1), c = newRun(1);
    for (let i = 0; i < 120; i++) {
      step(a, { jump: a.metres > 0.8 && a.metres < 1.2 }, DT, spill);
      step(b, {}, DT, spill);
      step(c, { jump: true }, DT, chair);
    }
    expect(a.bumps).toBe(0);
    expect(b.bumps).toBe(1);
    expect(c.bumps).toBe(1);
  });

  it("a raised hand in your lane is worth 25", () => {
    const hand = [{ id: 0, kind: "hand" as const, lane: 1 as const, at: 3, len: 1.4 }];
    const s = newRun(2);
    for (let i = 0; i < 120; i++) step(s, {}, DT, hand);
    expect(s.pickups).toBe(1);
    expect(rawScore(s)).toBe(Math.floor(s.metres) + 25);
  });
});

describe("tray runner — score bounds", () => {
  it("a perfect run stays under 30 points a second at every speed", () => {
    expect(BOUNDS.tray_runner.perSecond).toBe(30);
    for (let t = 0; t <= 200; t += 1) expect(maxScorePerSecond(speedAt(t))).toBeLessThanOrEqual(30);
    expect(speedAt(1000)).toBe(SPEED_MAX);
    expect(maxScorePerSecond(SPEED_MAX)).toBeLessThan(25);
  });

  it("the reported score never passes 5400, 30 a second, or what was earned", () => {
    const s = newRun(1);
    s.t = 100; s.metres = 99999; s.pickups = 999;
    expect(reportScore(s)).toBe(2800); // 28 per second played
    s.t = 180;
    expect(reportScore(s)).toBeLessThanOrEqual(MAX_SCORE);
    const q = newRun(1); q.t = 50; q.metres = 100; q.pickups = 2;
    expect(reportScore(q)).toBe(150);
    expect(reportScore(q) / q.t).toBeLessThanOrEqual(BOUNDS.tray_runner.perSecond!);
  });

  it("a collect-everything run on a real floor scores under the server's per-second bound", () => {
    const sp = createSpawner(77), s = newRun(77);
    for (let i = 0; i < 180 * 60 && !s.over; i++) {
      const obs = sp.upTo(s.metres + 80);
      // an ideal player: keeps the tray calm, steers for every hand, never bumps (obstacles are not offered to step)
      const hands = obs.filter((o) => o.kind === "hand");
      const next = hands.find((o) => o.at + o.len >= s.metres && o.at - s.metres < 25);
      const move = next && next.lane > s.lane ? 1 : next && next.lane < s.lane ? -1 : 0;
      step(s, { move: move as -1 | 0 | 1, hold: Math.abs(s.balance) > 0.4 }, DT, hands);
      if (s.over) { s.over = false; s.drops = 0; }
      if (s.t > 10) expect(rawScore(s) / s.t).toBeLessThanOrEqual(30);
    }
    expect(s.pickups).toBeGreaterThan(5);
    expect(reportScore(s)).toBeLessThanOrEqual(MAX_SCORE);
    expect(reportScore(s) / s.t).toBeLessThanOrEqual(30);
  });
});
