import { describe, expect, it } from "vitest";
import { BOUNDS } from "../corner";
import { CELLS, DIRS, ROUND_S, canMove, endStats, move, newGame, slide, type Dir, type Game } from "./doubleUp";

const row = (a: number[]) => [...a, ...new Array(CELLS - a.length).fill(0)];
const board = (rows: number[][]) => rows.flat();
/** Slide one row to the left and read it back. */
const left = (r: number[]) => slide(row(r), "left").cells.slice(0, 4);

describe("Double Up: sliding and joining", () => {
  it("joins pairs once per move: [2,2,2,2] -> [4,4]", () => {
    const s = slide(row([2, 2, 2, 2]), "left");
    expect(s.cells.slice(0, 4)).toEqual([4, 4, 0, 0]);
    expect(s.gained).toBe(8);
  });
  it("never joins twice in one move: [4,4,8,0] -> [8,8,0,0]", () => {
    expect(left([4, 4, 8])).toEqual([8, 8, 0, 0]);
    expect(slide(row([4, 4, 8]), "left").gained).toBe(8);
  });
  it("joins the pair nearest the edge first: [2,2,2,0] -> [4,2,0,0]", () => {
    expect(left([2, 2, 2])).toEqual([4, 2, 0, 0]);
  });
  it("closes gaps and joins across them: [2,0,0,2] -> [4,0,0,0]", () => {
    expect(left([2, 0, 0, 2])).toEqual([4, 0, 0, 0]);
  });
  it("does not join unequal plates: [2,4,2,4] stays", () => {
    const s = slide(row([2, 4, 2, 4]), "left");
    expect(s.cells.slice(0, 4)).toEqual([2, 4, 2, 4]);
    expect(s.moved).toBe(false);
  });
  it("a plate made by a join does not join again: [2,2,4,0] -> [4,4,0,0]", () => {
    expect(left([2, 2, 4])).toEqual([4, 4, 0, 0]);
  });
  it("slides the other three ways too", () => {
    const b = board([[0, 0, 0, 2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 2]]);
    expect(slide(b, "left").cells.slice(0, 4)).toEqual([2, 0, 0, 0]);
    const up = slide(b, "up").cells;
    expect(up[3]).toBe(4);                       // both plates in column 3 join at the top
    expect(up[15]).toBe(0);
    const down = slide(b, "down").cells;
    expect(down[15]).toBe(4);
    expect(slide(b, "right").moved).toBe(false);  // already against the right edge
  });
  it("reports every plate's journey, and which plates joined", () => {
    const s = slide(row([2, 2, 4]), "left");
    expect(s.steps).toEqual([
      { from: 0, to: 0, join: false },
      { from: 1, to: 0, join: true },
      { from: 2, to: 1, join: false },
    ]);
  });
  it("a no-op move changes nothing", () => {
    const b = board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 0]]);
    for (const d of ["left", "up"] as Dir[]) expect(slide(b, d).moved).toBe(false);
    expect(slide(b, "right").moved).toBe(true);
  });
});

describe("Double Up: a round", () => {
  it("starts with two plates, each a 2 or a 4, score 0", () => {
    const g = newGame(7);
    expect(g.cells.filter(Boolean)).toHaveLength(2);
    for (const v of g.cells) expect([0, 2, 4]).toContain(v);
    expect(g.score).toBe(0);
    expect(g.moves).toBe(0);
    expect(g.over).toBe(false);
    expect(g.biggest).toBeGreaterThanOrEqual(2);
  });

  it("a move that changes nothing does not spawn, count or score — and does not touch the generator", () => {
    const g = newGame(11);
    g.cells = board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 0]]);
    g.ids = g.cells.map((v, i) => (v ? i + 1 : 0));
    const before = JSON.stringify([g.cells, g.ids, g.score, g.moves]);
    const r = move(g, "left");
    expect(r.moved).toBe(false);
    expect(r.spawn).toBeNull();
    expect(JSON.stringify([g.cells, g.ids, g.score, g.moves])).toBe(before);
    // the generator did not advance: a real move afterwards spawns exactly what a fresh game would
    const h = newGame(11);
    h.cells = g.cells.slice(); h.ids = g.ids.slice();
    expect(move(g, "right").spawn).toEqual(move(h, "right").spawn);
  });

  it("a real move spawns one plate (2 or 4) on an empty cell and counts a move", () => {
    const g = newGame(3);
    let moved = 0;
    for (let i = 0; i < 40 && !g.over; i++) {
      const before = g.cells.filter(Boolean).length;
      const r = move(g, DIRS[i % 4]);
      if (!r.moved) continue;
      moved++;
      expect(r.spawn).not.toBeNull();
      expect([2, 4]).toContain(r.spawn!.value);
      expect(g.cells[r.spawn!.cell]).toBe(r.spawn!.value);
      const joins = r.steps.filter((s) => s.join).length;
      expect(g.cells.filter(Boolean).length).toBe(before - joins + 1);
    }
    expect(g.moves).toBe(moved);
  });

  it("the same seed and the same moves give the same game; another seed does not", () => {
    const run = (seed: number) => {
      const g = newGame(seed);
      for (let i = 0; i < 300 && !g.over; i++) move(g, DIRS[(i * 7 + (i >> 2)) % 4]);
      return JSON.stringify([g.cells, g.ids, g.score, g.biggest, g.moves, g.over]);
    };
    expect(run(42)).toBe(run(42));
    expect(run(42)).not.toBe(run(43));
  });

  it("spawns 2 about nine times in ten", () => {
    let twos = 0, n = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const g = newGame(seed);
      for (let i = 0; i < 20 && !g.over; i++) { const r = move(g, DIRS[i % 4]); if (r.spawn) { n++; if (r.spawn.value === 2) twos++; } }
    }
    expect(twos / n).toBeGreaterThan(0.86);
    expect(twos / n).toBeLessThan(0.94);
  });

  it("scores the plates made by joins and tracks the biggest", () => {
    const g = newGame(5);
    g.cells = board([[4, 4, 8, 8], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    g.ids = g.cells.map((v, i) => (v ? i + 1 : 0));
    g.biggest = 8;
    const r = move(g, "left");
    expect(r.gained).toBe(8 + 16);
    expect(g.score).toBe(24);
    expect(g.biggest).toBe(16);
    expect(r.joined.map((j) => j.value)).toEqual([8, 16]);
    expect(endStats(g)).toEqual({ biggest: 16, moves: 1 });
  });

  it("gives joined plates new ids and keeps the others' ids", () => {
    const g = newGame(5);
    g.cells = board([[2, 2, 4, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    g.ids = g.cells.map((v, i) => (v ? i + 10 : 0));
    g.nextId = 100;
    const r = move(g, "left");
    expect(g.ids[0]).toBe(100);       // the joined plate
    expect(g.ids[1]).toBe(12);        // the 4 slid, same plate
    expect(r.joined[0]).toEqual({ id: 100, cell: 0, value: 4 });
  });

  it("detects game over: a full tray with no equal neighbours", () => {
    const full = board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]);
    expect(canMove(full)).toBe(false);
    const g = newGame(1);
    g.cells = board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 0]]);
    g.ids = g.cells.map((v, i) => (v ? i + 1 : 0));
    const r = move(g, "right");        // slides the last row right and spawns into the gap: a full tray
    expect(r.moved).toBe(true);
    if (!canMove(g.cells)) { expect(g.over).toBe(true); expect(r.over).toBe(true); }
    expect(g.over).toBe(!canMove(g.cells));
  });
  it("a tray with a free cell, or equal neighbours, can still move", () => {
    expect(canMove(board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 0]]))).toBe(true);
    expect(canMove(board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 2, 4]]))).toBe(true);
    expect(canMove(board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 4]]))).toBe(true);
    expect(canMove(board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [2, 2, 4, 2]]))).toBe(true);  // vertical pair (2 over 2 in col 0)
  });
  it("a finished game takes no more moves", () => {
    const g = newGame(1);
    g.over = true;
    expect(move(g, "left").moved).toBe(false);
  });
});

/* ───────── the server's bounds, proved by a bot (migration 0244 reads these) ───────── */

/** The bounds in `lib/corner.ts` BOUNDS.double_up (0244 holds the same), and the bot's pace. */
const BOUND = { maxScore: BOUNDS.double_up.maxScore ?? 0, perSecond: BOUNDS.double_up.perSecond ?? 0, minS: BOUNDS.double_up.minS, moveHz: 6 };

/** A fast greedy bot: the move that scores most now, then leaves the most free cells; ties go down, left, right, up. */
function greedy(g: Game): Dir | null {
  let best: Dir | null = null, bs = -1;
  for (const d of ["down", "left", "right", "up"] as Dir[]) {
    const s = slide(g.cells, d);
    if (!s.moved) continue;
    const empties = s.cells.filter((v) => !v).length;
    const sc = s.gained * 100 + empties;
    if (sc > bs) { bs = sc; best = d; }
  }
  return best;
}

describe("Double Up: the bounds hold against a bot doing 6 moves a second for 180 s, over 200 seeds", () => {
  const results: { score: number; s: number; pps: number; biggest: number }[] = [];
  for (let seed = 1; seed <= 200; seed++) {
    const g = newGame(seed * 7919);
    const maxMoves = BOUND.moveHz * ROUND_S;
    while (!g.over && g.moves < maxMoves) {
      const d = greedy(g);
      if (!d) break;
      move(g, d);
    }
    const s = Math.max(g.moves / BOUND.moveHz, 1);
    results.push({ score: g.score, s, pps: g.score / s, biggest: g.biggest });
  }
  const maxScore = Math.max(...results.map((r) => r.score));
  const maxPps = Math.max(...results.map((r) => r.pps));
  it("never scores above the cap or the per-second rate", () => {
    console.log(`double up bot: max score ${maxScore} (${((maxScore / BOUND.maxScore) * 100).toFixed(0)}% of cap), max points/s ${maxPps.toFixed(1)} (${((maxPps / BOUND.perSecond) * 100).toFixed(0)}% of rate), biggest plate ${Math.max(...results.map((r) => r.biggest))}`);
    expect(maxScore).toBeLessThan(BOUND.maxScore);
    expect(maxPps).toBeLessThan(BOUND.perSecond);
  });
});
