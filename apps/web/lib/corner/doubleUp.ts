/**
 * Double Up — the rules of the corner's slide-and-merge puzzle (pure: no React, no DOM, no clock).
 *
 * A 4 × 4 tray of plates. A move slides every plate as far as it will go; two equal plates that meet join into one worth their sum, once per
 * move (so a row of 4 4 8 slides to 8 8, never to 16). A move that changes nothing is not a move: nothing spawns. After a real move one
 * new plate appears on an empty cell — a 2 nine times in ten, a 4 one time in ten — picked by the corner's seeded generator, so the same
 * seed and the same moves always give the same game (replay, fairness).
 *
 * Score = the sum of the plates made by joins (4 + 4 → +8). The round ends when no move is possible, or when the three minutes are
 * spent (the screen's clock, `GameProps.timeUp`). The biggest plate is tracked for the result card.
 *
 * Cells are numbered row by row, 0..15 (row = i >> 2, column = i & 3). Every plate also carries an id, so the screen can slide the
 * same element: `move()` returns where each plate went (`steps`), which plates joined, and the plate that spawned.
 */
import { seeded, type Seeded } from "./kit";

export const SIZE = 4;
export const CELLS = SIZE * SIZE;
/** The round's length in seconds (the frame's `allowS` may be shorter; the frame's clock decides). */
export const ROUND_S = 180;
/** A 4 spawns this often instead of a 2. */
export const FOUR_CHANCE = 0.1;

export type Dir = "up" | "down" | "left" | "right";
export const DIRS: readonly Dir[] = ["up", "right", "down", "left"];

/** One plate's journey in a move, by cell number. `join` = it landed on a plate and the two became one. */
export type Step = { from: number; to: number; join: boolean };

/** The lines of cells for a direction, each listed from the edge the plates slide towards. */
const LINES: Record<Dir, number[][]> = (() => {
  const mk = (cell: (line: number, k: number) => number) => Array.from({ length: SIZE }, (_, l) => Array.from({ length: SIZE }, (_, k) => cell(l, k)));
  return {
    left: mk((r, k) => r * SIZE + k),
    right: mk((r, k) => r * SIZE + (SIZE - 1 - k)),
    up: mk((c, k) => k * SIZE + c),
    down: mk((c, k) => (SIZE - 1 - k) * SIZE + c),
  };
})();

/** What a slide would do to a board of values: the new values, the points, whether anything changed, and each plate's journey. Does not spawn. */
export function slide(cells: readonly number[], dir: Dir): { cells: number[]; gained: number; moved: boolean; steps: Step[] } {
  const out = new Array<number>(CELLS).fill(0);
  const steps: Step[] = [];
  let gained = 0, moved = false;
  for (const line of LINES[dir]) {
    let n = 0;                 // slots filled in this line
    let lastJoined = false;    // the last slot is already a join: it cannot join again
    for (let k = 0; k < SIZE; k++) {
      const from = line[k], v = cells[from];
      if (!v) continue;
      if (n > 0 && !lastJoined && out[line[n - 1]] === v) {
        out[line[n - 1]] = v * 2;
        gained += v * 2;
        lastJoined = true;
        steps.push({ from, to: line[n - 1], join: true });
        moved = true;
      } else {
        out[line[n]] = v;
        lastJoined = false;
        steps.push({ from, to: line[n], join: false });
        if (line[n] !== from) moved = true;
        n++;
      }
    }
  }
  return { cells: out, gained, moved, steps };
}

/** Can any move change the board? (A free cell, or two equal plates side by side.) */
export function canMove(cells: readonly number[]): boolean {
  for (let i = 0; i < CELLS; i++) {
    if (!cells[i]) return true;
    const c = i & (SIZE - 1), r = i >> 2;
    if (c < SIZE - 1 && cells[i + 1] === cells[i]) return true;
    if (r < SIZE - 1 && cells[i + SIZE] === cells[i]) return true;
  }
  return false;
}

export type Game = {
  /** The value in each cell, 0 = empty. */
  cells: number[];
  /** The id of the plate in each cell, 0 = empty (parallel to `cells`). */
  ids: number[];
  score: number;
  /** The biggest plate on the tray now or ever (a plate never gets smaller, so it is the same thing). */
  biggest: number;
  /** Real moves made. */
  moves: number;
  over: boolean;
  nextId: number;
  rnd: Seeded;
};

export type Spawn = { cell: number; value: number; id: number };

/** What `move` did, for the screen. `joined` lists the new plates made by joins (id, cell, value); the two plates that made each one
 *  are the `join` steps and the one it landed on. */
export type MoveResult = {
  moved: boolean;
  gained: number;
  steps: (Step & { id: number })[];
  joined: { id: number; cell: number; value: number }[];
  spawn: Spawn | null;
  over: boolean;
};

function spawn(g: Game): Spawn | null {
  const free: number[] = [];
  for (let i = 0; i < CELLS; i++) if (!g.cells[i]) free.push(i);
  if (free.length === 0) return null;
  const cell = free[Math.floor(g.rnd.next() * free.length)];
  const value = g.rnd.next() < FOUR_CHANCE ? 4 : 2;
  const id = g.nextId++;
  g.cells[cell] = value; g.ids[cell] = id;
  if (value > g.biggest) g.biggest = value;
  return { cell, value, id };
}

/** A new round: an empty tray with two plates, from the seed. */
export function newGame(seed: number): Game {
  const g: Game = { cells: new Array(CELLS).fill(0), ids: new Array(CELLS).fill(0), score: 0, biggest: 0, moves: 0, over: false, nextId: 1, rnd: seeded(seed) };
  spawn(g); spawn(g);
  return g;
}

/** Make a move. A move that changes nothing returns `moved: false` and leaves the game as it was (nothing spawns, the generator is not touched). */
export function move(g: Game, dir: Dir): MoveResult {
  if (g.over) return { moved: false, gained: 0, steps: [], joined: [], spawn: null, over: true };
  const s = slide(g.cells, dir);
  if (!s.moved) return { moved: false, gained: 0, steps: [], joined: [], spawn: null, over: false };
  const steps = s.steps.map((st) => ({ ...st, id: g.ids[st.from] }));
  const ids = new Array<number>(CELLS).fill(0);
  const joined: MoveResult["joined"] = [];
  for (const st of steps) {
    if (!st.join) ids[st.to] = st.id;
  }
  for (const st of steps) {
    if (st.join) {
      const id = g.nextId++;
      ids[st.to] = id;
      joined.push({ id, cell: st.to, value: s.cells[st.to] });
      if (s.cells[st.to] > g.biggest) g.biggest = s.cells[st.to];
    }
  }
  g.cells = s.cells; g.ids = ids;
  g.score += s.gained;
  g.moves++;
  const sp = spawn(g);
  g.over = !canMove(g.cells);
  return { moved: true, gained: s.gained, steps, joined, spawn: sp, over: g.over };
}

/** The stats stored with the round. */
export const endStats = (g: Game): Record<string, unknown> => ({ biggest: g.biggest, moves: g.moves });

/** The score, as the server reads it. */
export const finalScore = (g: Game): number => g.score;
