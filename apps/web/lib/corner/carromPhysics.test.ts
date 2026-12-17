import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/signage";
import {
  BASE_X0, BASE_X1, BASE_Y, COIN_R, MAX_SPEED, MAX_STEPS, POCKETS, SIZE, STRIKER, STRIKER_R,
  cloneBoard, createWorld, hashBoard, initialBoard, kineticEnergy, normShot, placeStriker, returnToCentre,
  settled, simulate, stepWorld, type Board, type Shot,
} from "./carromPhysics";

/** A seeded run of shots: alternate sides, any x on the line, any velocity up to (and past) the cap. */
function shotsFor(seed: number, n: number): Shot[] {
  const r = mulberry32(seed);
  const out: Shot[] = [];
  for (let i = 0; i < n; i++) {
    const p = (i % 2) as 0 | 1;
    out.push({ p, x: BASE_X0 + Math.floor(r() * (BASE_X1 - BASE_X0 + 1)), vx: Math.round((r() * 2 - 1) * 2400), vy: Math.round((r() * 2 - 1) * 2400) });
  }
  return out;
}

/** Play the shots one after another (a fresh board once 9 coins are down); every settled board's hash, in order. */
function play(shots: Shot[], check?: (b: Board, steps: number) => void): string[] {
  let b = initialBoard();
  const hashes: string[] = [];
  for (const s of shots) {
    const res = simulate(b, s);
    check?.(res.board, res.steps);
    b = res.board.coins.filter((c) => c.in).length >= 9 ? initialBoard() : res.board;
    hashes.push(hashBoard(res.board));
  }
  return hashes;
}

const onBoard = (x: number, y: number, r: number) => x >= r - 0.01 && x <= SIZE - r + 0.01 && y >= r - 0.01 && y <= SIZE - r + 0.01;

/** A board with one coin (white, index 1) at (x, y) and every other coin already pocketed. */
function lone(x: number, y: number): Board {
  const b = initialBoard();
  b.coins.forEach((c, i) => { if (i === 1) { c.x = x; c.y = y; } else { c.in = true; c.x = POCKETS[0][0]; c.y = POCKETS[0][1]; } });
  return b;
}

// the 1,000-shot runs take ~0.2 s alone, but seconds on a busy machine: a generous timeout, so load is not a failure
describe("carrom physics — determinism", { timeout: 30000 }, () => {
  it("1,000 seeded shots give the same hashes when run twice", () => {
    const shots = shotsFor(20261217, 1000);
    const a = play(shots), b = play(shots);
    expect(a).toHaveLength(1000);
    expect(b).toEqual(a);
    // the run actually moved things: many different boards
    expect(new Set(a).size).toBeGreaterThan(250);
    // and the whole run is pinned: one FNV-1a over all 1,000 hashes
    let h = 0x811c9dc5;
    const all = a.join("");
    for (let i = 0; i < all.length; i++) { h ^= all.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    expect(h.toString(16)).toBe("6e05926b");
  });

  it("the hash is FNV-1a over fixed decimals: pinned, so a physics change that would split a live match fails here", () => {
    expect(hashBoard(initialBoard())).toBe("ce11c4ec");
    expect(hashBoard(initialBoard())).toBe(hashBoard(cloneBoard(initialBoard())));
    const moved = cloneBoard(initialBoard()); moved.coins[3].x += 0.01;
    expect(hashBoard(moved)).not.toBe(hashBoard(initialBoard()));
    const r1 = simulate(initialBoard(), { p: 0, x: 500, vx: 0, vy: -1800 });
    const r2 = simulate(initialBoard(), { p: 0, x: 500, vx: 0, vy: -1800 });
    expect(hashBoard(r1.board)).toBe("39f702ac");
    expect(hashBoard(r2.board)).toBe("39f702ac");
    expect(r1.steps).toBe(r2.steps);
    expect(r1.events).toEqual(r2.events);
  });

  it("a settled board is rounded to 1/100", () => {
    const r = simulate(initialBoard(), { p: 0, x: 420, vx: 300, vy: -1700 });
    for (const c of r.board.coins) {
      expect(Math.round(c.x * 100) / 100).toBe(c.x);
      expect(Math.round(c.y * 100) / 100).toBe(c.y);
    }
  });
});

describe("carrom physics — the board holds", { timeout: 30000 }, () => {
  it("coins never leave the board unless pocketed, and every shot settles (1,000 shots)", () => {
    let maxSteps = 0, pocketed = 0;
    play(shotsFor(77, 1000), (b, steps) => {
      maxSteps = Math.max(maxSteps, steps);
      expect(settled(b)).toBe(true);
      for (const c of b.coins) {
        if (c.in) continue;
        expect(onBoard(c.x, c.y, COIN_R)).toBe(true);
      }
      pocketed += b.coins.filter((c) => c.in).length;
    });
    expect(maxSteps).toBeLessThan(MAX_STEPS); // linear friction settles every shot: the 20 s backstop is never reached
    expect(pocketed).toBeGreaterThan(0);
  });

  it("every frame keeps the bodies on the board", () => {
    const r = mulberry32(5);
    let b = initialBoard();
    for (let i = 0; i < 60; i++) {
      const res = simulate(b, { p: (i % 2) as 0 | 1, x: 230 + Math.floor(r() * 541), vx: Math.round((r() * 2 - 1) * 2000), vy: Math.round((r() * 2 - 1) * 2000) }, { frames: true });
      expect(res.frames!.length).toBeGreaterThan(1);
      for (const f of res.frames!) {
        for (let k = 0; k <= STRIKER; k++) {
          if (!f[k * 3 + 2]) continue;
          expect(onBoard(f[k * 3], f[k * 3 + 1], k === STRIKER ? STRIKER_R : COIN_R)).toBe(true);
        }
      }
      b = res.board.coins.filter((c) => c.in).length >= 9 ? initialBoard() : res.board;
    }
  });

  it("the total kinetic energy never rises during a shot", () => {
    const r = mulberry32(99);
    let b = initialBoard();
    for (let i = 0; i < 200; i++) {
      const shot: Shot = { p: (i % 2) as 0 | 1, x: 230 + Math.floor(r() * 541), vx: Math.round((r() * 2 - 1) * 2000), vy: Math.round((r() * 2 - 1) * 2000) };
      const w = createWorld(b, shot);
      let e = kineticEnergy(w), moving = true;
      while (moving && w.step < MAX_STEPS) {
        moving = stepWorld(w);
        const e2 = kineticEnergy(w);
        expect(e2).toBeLessThanOrEqual(e * (1 + 1e-12) + 1e-9);
        e = e2;
      }
      expect(moving).toBe(false);
      const next = simulate(b, shot).board;
      b = next.coins.filter((c) => c.in).length >= 9 ? initialBoard() : next;
    }
  });

  it("settling always ends within 20 simulated seconds, even at full power into a corner", () => {
    for (const s of [
      { p: 0 as const, x: BASE_X0, vx: -MAX_SPEED, vy: -MAX_SPEED },
      { p: 1 as const, x: BASE_X1, vx: 3000, vy: 3000 },
      { p: 0 as const, x: 500, vx: 0, vy: -99999 },
    ]) {
      const res = simulate(initialBoard(), s);
      expect(res.steps).toBeLessThan(MAX_STEPS);
      expect(settled(res.board)).toBe(true);
    }
  });
});

describe("carrom physics — shots", () => {
  it("a straight shot at a coin sends it into the corner pocket (and the striker stays out)", () => {
    // coin half-way on the line from the striker at (500, 830) to the top-left pocket
    const [px, py] = POCKETS[0];
    const dx = px - 500, dy = py - BASE_Y[0], d = Math.sqrt(dx * dx + dy * dy);
    const b = lone(500 + dx * 0.5, BASE_Y[0] + dy * 0.5);
    const res = simulate(b, { p: 0, x: 500, vx: Math.round((dx / d) * 1400), vy: Math.round((dy / d) * 1400) });
    expect(res.events.map((e) => e.id)).toEqual([1]);
    expect(res.board.coins[1].in).toBe(true);
  });

  it("a soft shot does not reach; a miss leaves the coin where it was", () => {
    const b = lone(800, 300);
    const res = simulate(b, { p: 0, x: 300, vx: 0, vy: -300 });
    expect(res.events).toEqual([]);
    expect(res.board.coins[1]).toMatchObject({ x: 800, y: 300, in: false });
  });

  it("the striker can be pocketed (a foul is the rules' business, the event is reported)", () => {
    const [px, py] = POCKETS[2]; // bottom-left
    const dx = px - BASE_X0, dy = py - BASE_Y[0], d = Math.sqrt(dx * dx + dy * dy);
    const res = simulate(lone(900, 100), { p: 0, x: BASE_X0, vx: Math.round((dx / d) * 1200), vy: Math.round((dy / d) * 1200) });
    expect(res.events.some((e) => e.id === STRIKER && e.kind === "striker")).toBe(true);
  });

  it("normShot: integers, the line's ends, the speed cap", () => {
    const b = lone(100, 100);
    expect(normShot(b, { p: 0, x: 10, vx: 1.4, vy: -2.6 })).toEqual({ p: 0, x: BASE_X0, vx: 1, vy: -3 });
    expect(normShot(b, { p: 1, x: 9999, vx: 0, vy: 0 })).toEqual({ p: 1, x: BASE_X1, vx: 0, vy: 0 });
    const s = normShot(b, { p: 0, x: 500, vx: 5000, vy: -5000 });
    expect(s.vx * s.vx + s.vy * s.vy).toBeLessThanOrEqual(MAX_SPEED * MAX_SPEED);
    expect(Number.isInteger(s.vx) && Number.isInteger(s.vy)).toBe(true);
    expect(normShot(b, { p: 0, x: Number.NaN, vx: Number.POSITIVE_INFINITY, vy: 3 })).toEqual({ p: 0, x: BASE_X0, vx: 0, vy: 3 });
  });

  it("placeStriker keeps the striker off a coin on the base line", () => {
    const b = lone(500, BASE_Y[0]);
    const x = placeStriker(b, 0, 500);
    expect(Math.abs(x - 500)).toBeGreaterThanOrEqual(COIN_R + STRIKER_R);
    expect(placeStriker(b, 1, 500)).toBe(500);
  });

  it("returnToCentre puts a pocketed coin on the free spot nearest the centre", () => {
    const b = initialBoard();
    b.coins[0].in = true; // the queen out: the centre is free
    const back = returnToCentre(b, 0);
    expect(back.coins[0]).toMatchObject({ in: false, x: 500, y: 500 });
    // the centre taken: the coin goes beside it, not on top
    const b2 = initialBoard(); b2.coins[3].in = true;
    const back2 = returnToCentre(b2, 3);
    const c = back2.coins[3];
    for (const [i, o] of back2.coins.entries()) {
      if (i === 3 || o.in) continue;
      expect(Math.sqrt((o.x - c.x) ** 2 + (o.y - c.y) ** 2)).toBeGreaterThanOrEqual(COIN_R * 2);
    }
  });
});
