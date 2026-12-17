import { describe, expect, it } from "vitest";
import { BASE_X0, BASE_X1, BASE_Y, MAX_SPEED, POCKETS, initialBoard, simulate } from "./carromPhysics";
import { applyShot, newMatch } from "./carromRules";
import { createPlanner, planShot, type Level } from "./carromAI";

const legal = (s: { p: number; x: number; vx: number; vy: number }, p: number) => {
  expect(s.p).toBe(p);
  expect(Number.isInteger(s.x) && Number.isInteger(s.vx) && Number.isInteger(s.vy)).toBe(true);
  expect(s.x).toBeGreaterThanOrEqual(BASE_X0);
  expect(s.x).toBeLessThanOrEqual(BASE_X1);
  expect(s.vx * s.vx + s.vy * s.vy).toBeLessThanOrEqual(MAX_SPEED * MAX_SPEED);
  expect(s.vx !== 0 || s.vy !== 0).toBe(true);
};

describe("carrom AI", { timeout: 30000 }, () => {
  it("returns a legal shot for the side to play, at every level", () => {
    const m0 = newMatch();
    const m1 = { ...m0, turn: 1 as const };
    for (const level of ["easy", "normal", "hard"] as Level[]) {
      legal(planShot(m0, level, 11), 0);
      legal(planShot(m1, level, 11), 1);
    }
  });

  it("is deterministic for a seed", () => {
    const m = { ...newMatch(), turn: 1 as const };
    expect(planShot(m, "normal", 42)).toEqual(planShot(m, "normal", 42));
    expect(planShot(m, "easy", 7)).toEqual(planShot(m, "easy", 7));
  });

  it("spreads the work: a step runs at most its budget of simulations", () => {
    const pl = createPlanner({ ...newMatch(), turn: 1 }, "normal", 3);
    expect(pl.total).toBeGreaterThanOrEqual(100);
    let steps = 0, shot = null;
    while (!shot) { const before = pl.tried; shot = pl.step(8); expect(pl.tried - before).toBeLessThanOrEqual(8); steps++; }
    expect(steps).toBeGreaterThanOrEqual(Math.ceil(pl.total / 8));
    expect(pl.step(8)).toBe(shot); // done stays done
  });

  it("takes an open pot: Hard nearly always, Easy less often (20 seeds each)", () => {
    const b = initialBoard();
    // everything pocketed but the queen and one black coin, sitting open in black's half
    b.coins.forEach((c, i) => { if (i !== 2 && i !== 0) { c.in = true; c.x = POCKETS[0][0]; c.y = POCKETS[0][1]; } });
    b.coins[2].x = 300; b.coins[2].y = 400;
    const m = { ...newMatch(b), turn: 1 as const };
    const pots = (level: Level) => {
      let n = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const s = planShot(m, level, seed);
        legal(s, 1);
        expect(BASE_Y[s.p]).toBe(170);
        if (simulate(m.board, s).events.some((e) => e.id === 2)) n++;
      }
      return n;
    };
    const hard = pots("hard"), easy = pots("easy");
    expect(hard).toBeGreaterThanOrEqual(14);
    expect(hard).toBeGreaterThan(easy);
    // and the planner's own judge agrees with the rules: a pot is black's point
    const s = planShot(m, "hard", 1);
    const after = applyShot(m, simulate(m.board, s));
    expect(after.scores[1]).toBeGreaterThanOrEqual(m.scores[1]);
  });
});
