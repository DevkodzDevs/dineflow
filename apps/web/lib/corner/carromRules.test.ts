import { describe, expect, it } from "vitest";
import { BASE_X0, BASE_X1, BASE_Y, POCKETS, STRIKER, cloneBoard, initialBoard, simulate, type Board, type Pocketed } from "./carromPhysics";
import { applyShot, endOnClock, legalBaseline, newMatch, resultFor, scoresOf, QUEEN, type Match } from "./carromRules";

/** Coin indices: 0 the queen; white 1, 3, 5, 7, 9; black 2, 4, 6, 8, 10. */
const W = [1, 3, 5, 7, 9], B = [2, 4, 6, 8, 10];

/** A settled shot that pocketed `ids` (and the striker when `foul`). */
function shot(m: Match, ids: number[], foul = false): { board: Board; events: Pocketed[] } {
  const board = cloneBoard(m.board);
  const events: Pocketed[] = [];
  ids.forEach((id, k) => {
    const c = board.coins[id];
    c.in = true; c.x = POCKETS[0][0]; c.y = POCKETS[0][1];
    events.push({ id, kind: c.kind, step: k });
  });
  if (foul) events.push({ id: STRIKER, kind: "striker", step: ids.length });
  return { board, events };
}
const play = (m: Match, ids: number[], foul = false) => applyShot(m, shot(m, ids, foul));

describe("carrom rules — points and turns", () => {
  it("a new match: white to play, 0–0, the queen on the board", () => {
    const m = newMatch();
    expect(m).toMatchObject({ turn: 0, scores: [0, 0], queen: { at: "board" }, winner: null, shots: 0 });
  });

  it("own coin: 1 point and shoot again", () => {
    const m = play(newMatch(), [W[0]]);
    expect(m.scores).toEqual([1, 0]);
    expect(m.turn).toBe(0);
    expect(m.last).toMatchObject({ by: 0, own: 1, again: true, foul: false });
    expect(m.shots).toBe(1);
  });

  it("nothing in: the turn passes", () => {
    const m = play(newMatch(), []);
    expect(m.turn).toBe(1);
    expect(m.last?.again).toBe(false);
  });

  it("the opponent's coin: their point, and the turn passes", () => {
    const m = play(newMatch(), [B[0]]);
    expect(m.scores).toEqual([0, 1]);
    expect(m.turn).toBe(1);
  });

  it("own and opponent's coin together: both points, and shoot again", () => {
    const m = play(newMatch(), [W[0], B[0], W[1]]);
    expect(m.scores).toEqual([2, 1]);
    expect(m.turn).toBe(0);
  });

  it("black's own coin keeps black's turn", () => {
    const m1 = play(newMatch(), []);
    const m2 = play(m1, [B[2]]);
    expect(m2.scores).toEqual([0, 1]);
    expect(m2.turn).toBe(1);
  });
});

describe("carrom rules — the queen", () => {
  it("queen with an own coin on the same shot: covered, 3 + 1", () => {
    const m = play(newMatch(), [QUEEN, W[0]]);
    expect(m.queen).toEqual({ at: "covered", by: 0 });
    expect(m.scores).toEqual([4, 0]);
    expect(m.last?.queen).toBe("covered");
    expect(m.turn).toBe(0);
  });

  it("queen alone: pending, shoot again; covered on the next shot", () => {
    const m1 = play(newMatch(), [QUEEN]);
    expect(m1.queen).toEqual({ at: "pending", by: 0 });
    expect(m1.scores).toEqual([0, 0]);
    expect(m1.turn).toBe(0);
    expect(m1.last?.queen).toBe("pocketed");
    const m2 = play(m1, [W[0]]);
    expect(m2.queen).toEqual({ at: "covered", by: 0 });
    expect(m2.scores).toEqual([4, 0]);
    expect(m2.turn).toBe(0);
  });

  it("queen alone, then no cover: she goes back to the centre and the turn passes", () => {
    const m1 = play(newMatch(), [QUEEN]);
    const m2 = play(m1, []);
    expect(m2.queen).toEqual({ at: "board" });
    expect(m2.board.coins[QUEEN].in).toBe(false);
    expect(m2.last?.queen).toBe("returned");
    expect(m2.turn).toBe(1);
    expect(m2.scores).toEqual([0, 0]);
  });

  it("queen alone, then only the opponent's coin: she goes back, their point, the turn passes", () => {
    const m2 = play(play(newMatch(), [QUEEN]), [B[0]]);
    expect(m2.queen).toEqual({ at: "board" });
    expect(m2.scores).toEqual([0, 1]);
    expect(m2.turn).toBe(1);
  });

  it("a covered queen stays covered", () => {
    const m = play(play(play(newMatch(), [QUEEN, W[0]]), []), [B[0]]);
    expect(m.queen).toEqual({ at: "covered", by: 0 });
    expect(m.scores).toEqual([4, 1]);
  });
});

describe("carrom rules — the striker in a pocket (a foul)", () => {
  it("one of your pocketed coins comes back to the centre, −1, and the turn passes", () => {
    const m1 = play(newMatch(), [W[0], W[1]]); // 2–0, white again
    const m2 = play(m1, [], true);
    expect(m2.scores).toEqual([1, 0]);
    expect(m2.turn).toBe(1);
    expect(m2.last).toMatchObject({ foul: true, returned: true, again: false });
    expect(m2.board.coins.filter((c) => c.kind === "white" && c.in)).toHaveLength(1);
  });

  it("a foul with nothing pocketed yet: nothing to give back, the turn passes", () => {
    const m = play(newMatch(), [], true);
    expect(m.scores).toEqual([0, 0]);
    expect(m.turn).toBe(1);
    expect(m.last).toMatchObject({ foul: true, returned: false });
  });

  it("a foul on the shot that pockets your coin: the coin counts, then one comes back", () => {
    const m = play(newMatch(), [W[0]], true);
    expect(m.scores).toEqual([0, 0]);
    expect(m.turn).toBe(1);
  });

  it("a foul with the queen: she goes back (pocketed on the foul, or waiting for her cover)", () => {
    const a = play(newMatch(), [QUEEN, W[0]], true);
    expect(a.queen).toEqual({ at: "board" });
    expect(a.board.coins[QUEEN].in).toBe(false);
    expect(a.scores).toEqual([0, 0]);
    const b = play(play(newMatch(), [QUEEN]), [], true);
    expect(b.queen).toEqual({ at: "board" });
    expect(b.turn).toBe(1);
  });

  it("a returned coin does not land on another coin", () => {
    const m = play(play(newMatch(), [W[0]]), [], true);
    const back = m.board.coins[W[0]];
    expect(back.in).toBe(false);
    for (const [i, c] of m.board.coins.entries()) {
      if (i === W[0] || c.in) continue;
      expect(Math.sqrt((c.x - back.x) ** 2 + (c.y - back.y) ** 2)).toBeGreaterThanOrEqual(32);
    }
  });
});

describe("carrom rules — the end", () => {
  it("first to 5 wins; the match then stands still", () => {
    let m = newMatch();
    for (const id of W) m = play(m, [id]);
    expect(m.scores).toEqual([5, 0]);
    expect(m.winner).toBe(0);
    expect(resultFor(m, 0)).toBe("won");
    expect(resultFor(m, 1)).toBe("lost");
    expect(applyShot(m, shot(m, [B[0]]))).toBe(m);
  });

  it("queen + 2 coins is also 5", () => {
    const m = play(play(newMatch(), [QUEEN, W[0]]), [W[1]]);
    expect(m.scores).toEqual([5, 0]);
    expect(m.winner).toBe(0);
  });

  it("black can win by white's own mistake", () => {
    let m = newMatch();
    m = play(m, B.slice(0, 4)); // white sends in 4 black coins: 0–4, black to play
    expect(m.turn).toBe(1);
    m = play(m, [B[4]]);
    expect(m.winner).toBe(1);
  });

  it("the clock: the leader wins; level is a draw", () => {
    const lead = endOnClock(play(newMatch(), [W[0]]));
    expect(lead.winner).toBe(0);
    const level = endOnClock(play(play(newMatch(), [W[0]]), [B[0]]));
    expect(level.winner).toBe("draw");
    expect(resultFor(level, 0)).toBe("draw");
    expect(endOnClock(lead)).toBe(lead);
    expect(resultFor(newMatch(), 0)).toBeNull();
  });

  it("scoresOf counts each side's coins in a pocket and a covered queen", () => {
    const b = initialBoard();
    b.coins[W[0]].in = true; b.coins[B[0]].in = true; b.coins[B[1]].in = true; b.coins[QUEEN].in = true;
    expect(scoresOf(b, { at: "covered", by: 1 })).toEqual([1, 5]);
    expect(scoresOf(b, { at: "pending", by: 1 })).toEqual([1, 2]);
  });
});

describe("carrom rules — the base line and a real shot", () => {
  it("legalBaseline: white at the bottom, black at the top, the same x range", () => {
    expect(legalBaseline(0)).toEqual({ y: BASE_Y[0], x0: BASE_X0, x1: BASE_X1 });
    expect(legalBaseline(1)).toEqual({ y: BASE_Y[1], x0: BASE_X0, x1: BASE_X1 });
    expect(legalBaseline(0).y).toBeGreaterThan(legalBaseline(1).y);
  });

  it("a simulated break shot goes through the reducer and the turn moves on", () => {
    const m = newMatch();
    const sim = simulate(m.board, { p: 0, x: 500, vx: 0, vy: -1800 });
    const next = applyShot(m, sim);
    expect(next.shots).toBe(1);
    expect(next.scores).toEqual(scoresOf(next.board, next.queen));
    if (!sim.events.length) expect(next.turn).toBe(1);
  });
});
