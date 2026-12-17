/**
 * Carrom physics (T9) — DineFlow's short format, on a 1000 × 1000 board in board units.
 *
 * Deterministic by design, so a live match on two devices (T10) computes bit-identical boards from the same shots:
 * - a fixed step of 1/120 s; the step uses only + − × ÷ and Math.sqrt (IEEE-754 exact on every engine) — no trig, no
 *   Math.pow, no Math.hypot, no random, no time;
 * - a fixed pair order (i < j, the striker last), a fixed order of work inside a step (move → pairs → cushions → pockets → friction);
 * - a shot is integers only (`x` on the base line, `vx`, `vy` in units per second, clamped to `MAX_SPEED`);
 * - after a shot settles every position is rounded to 1/100 and `hashBoard` (FNV-1a over a fixed-decimal string) names the result.
 *
 * Friction is linear (each step takes a constant off the speed, never below zero), so every shot settles; `MAX_STEPS`
 * (20 simulated seconds) is the backstop. Restitution < 1 for coin–coin and coin–cushion, so the energy never rises.
 * The opening positions are literals (worked out once, rounded to 1/100) so nothing here needs a cosine.
 */

/* ───────── the board ───────── */

export const SIZE = 1000;
export const COIN_R = 16;
export const STRIKER_R = 21;
export const POCKET_R = 30;
/** A pocket's centre sits this far in from both edges of its corner. */
export const POCKET_INSET = 32;
export const POCKETS: readonly (readonly [number, number])[] = [
  [POCKET_INSET, POCKET_INSET], [SIZE - POCKET_INSET, POCKET_INSET],
  [POCKET_INSET, SIZE - POCKET_INSET], [SIZE - POCKET_INSET, SIZE - POCKET_INSET],
];
export const CENTER = 500;
/** The base lines: player 0 (white) shoots from the bottom, player 1 (black) from the top; the striker's x stays in [BASE_X0, BASE_X1]. */
export const BASE_Y: readonly [number, number] = [830, 170];
export const BASE_X0 = 230;
export const BASE_X1 = 770;

export const DT = 1 / 120;
/** Units per second, the fastest a shot may leave the base line. */
export const MAX_SPEED = 2000;
/** Linear friction, units per second²: each step takes FRICTION × DT off a body's speed. */
export const FRICTION = 650;
export const E_COIN = 0.9;
export const E_CUSHION = 0.75;
export const COIN_MASS = 1;
export const STRIKER_MASS = 2;
/** 20 simulated seconds — the backstop; linear friction settles every real shot long before. */
export const MAX_STEPS = 2400;
/** The striker's index in a world's bodies (after the 11 coins). */
export const STRIKER = 11;

export type CoinKind = "white" | "black" | "queen";
export type Coin = { kind: CoinKind; x: number; y: number; vx: number; vy: number; in: boolean };
/** Eleven coins in a fixed order — index 0 the queen, then white and black alternating round her. `in` = pocketed. */
export type Board = { coins: Coin[] };
/** 0 = white (player 1, bottom), 1 = black (player 2, top). */
export type Side = 0 | 1;
/** One shot: the shooter, the striker's x on their base line, and its velocity — all integers. */
export type Shot = { p: Side; x: number; vx: number; vy: number };
/** A body that went into a pocket: its index (`STRIKER` for the striker), its kind, and the step it fell on. */
export type Pocketed = { id: number; kind: CoinKind | "striker"; step: number };
/** One animation frame: x, y and on-board (1/0) for each of the 12 bodies (the striker last), every second step (60 per second). */
export type Frame = Float32Array;
export type SimResult = { board: Board; events: Pocketed[]; frames?: Frame[]; steps: number; shot: Shot };

const RING: readonly (readonly [number, number])[] = [
  [482.7, 446.74], [454.7, 467.08], [444, 500], [454.7, 532.92], [482.7, 553.26],
  [517.3, 553.26], [545.3, 532.92], [556, 500], [545.3, 467.08], [517.3, 446.74],
];

/** The opening: the queen in the centre, five white and five black round her (alternating, 56 units out). */
export function initialBoard(): Board {
  const coins: Coin[] = [{ kind: "queen", x: CENTER, y: CENTER, vx: 0, vy: 0, in: false }];
  RING.forEach(([x, y], k) => coins.push({ kind: k % 2 ? "black" : "white", x, y, vx: 0, vy: 0, in: false }));
  return { coins };
}

export const cloneBoard = (b: Board): Board => ({ coins: b.coins.map((c) => ({ ...c })) });

/** True when nothing on the board moves. */
export function settled(b: Board): boolean {
  return b.coins.every((c) => c.in || (c.vx === 0 && c.vy === 0));
}

/* ───────── the hash ───────── */

const r2 = (v: number) => Math.round(v * 100) / 100;

/** FNV-1a (32-bit) over a fixed-decimal string of every coin's pocketed flag and position. Hex, 8 characters. */
export function hashBoard(b: Board): string {
  let s = "";
  for (const c of b.coins) s += `${c.in ? 1 : 0}${r2(c.x).toFixed(2)},${r2(c.y).toFixed(2)};`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/* ───────── placing ───────── */

const clampInt = (v: number, lo: number, hi: number) => {
  const n = Number.isFinite(v) ? Math.round(v) : lo;
  return n < lo ? lo : n > hi ? hi : n;
};

function spotFree(b: Board, x: number, y: number, r: number, skip = -1): boolean {
  for (let i = 0; i < b.coins.length; i++) {
    const c = b.coins[i];
    if (i === skip || c.in) continue;
    const dx = c.x - x, dy = c.y - y, rr = COIN_R + r + 0.5;
    if (dx * dx + dy * dy < rr * rr) return false;
  }
  return true;
}

/** The nearest legal striker x (an integer on the base line, not over a coin) to the one asked for. */
export function placeStriker(b: Board, p: Side, x: number): number {
  const want = clampInt(x, BASE_X0, BASE_X1), y = BASE_Y[p];
  for (let d = 0; d <= BASE_X1 - BASE_X0; d++) {
    for (const cand of d === 0 ? [want] : [want + d, want - d]) {
      if (cand >= BASE_X0 && cand <= BASE_X1 && spotFree(b, cand, y, STRIKER_R)) return cand;
    }
  }
  return want;
}

/** Offsets round a spot, nearest first (fixed order: distance, then y, then x) — where a returned coin goes. */
const SPIRAL: readonly (readonly [number, number])[] = (() => {
  const out: [number, number][] = [];
  for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) out.push([i * 17, j * 17]);
  return out.sort((a, b) => (a[0] * a[0] + a[1] * a[1]) - (b[0] * b[0] + b[1] * b[1]) || a[1] - b[1] || a[0] - b[0]);
})();

/** The free spot nearest the centre for coin `id` (the queen or a coin coming back). */
export function centreSpot(b: Board, id: number): [number, number] {
  for (const [dx, dy] of SPIRAL) {
    const x = CENTER + dx, y = CENTER + dy;
    if (spotFree(b, x, y, COIN_R, id)) return [x, y];
  }
  return [CENTER, CENTER];
}

/** Put a pocketed coin back on the board, at the free spot nearest the centre. Returns a new board. */
export function returnToCentre(b: Board, id: number): Board {
  const nb = cloneBoard(b);
  const c = nb.coins[id];
  if (!c || !c.in) return nb;
  const [x, y] = centreSpot(nb, id); // `spotFree` skips `id` itself
  c.in = false; c.x = x; c.y = y; c.vx = 0; c.vy = 0;
  return nb;
}

/** A shot made legal: integers, the striker on its line and off the coins, the speed at most `MAX_SPEED`. */
export function normShot(b: Board, s: Shot): Shot {
  const p: Side = s.p === 1 ? 1 : 0;
  const x = placeStriker(b, p, s.x);
  let vx = Number.isFinite(s.vx) ? Math.round(s.vx) : 0, vy = Number.isFinite(s.vy) ? Math.round(s.vy) : 0;
  const s2 = vx * vx + vy * vy;
  if (s2 > MAX_SPEED * MAX_SPEED) {
    const k = MAX_SPEED / Math.sqrt(s2);
    vx = Math.trunc(vx * k); vy = Math.trunc(vy * k);
  }
  return { p, x, vx: vx + 0, vy: vy + 0 };
}

/* ───────── the world: the coins plus the striker, while a shot runs ───────── */

export type World = {
  n: number; x: Float64Array; y: Float64Array; vx: Float64Array; vy: Float64Array;
  r: Float64Array; m: Float64Array; on: Uint8Array; kinds: (CoinKind | "striker")[];
  events: Pocketed[]; step: number;
};

export function createWorld(b: Board, shot: Shot): World {
  const s = normShot(b, shot);
  const n = b.coins.length + 1;
  const w: World = {
    n, x: new Float64Array(n), y: new Float64Array(n), vx: new Float64Array(n), vy: new Float64Array(n),
    r: new Float64Array(n), m: new Float64Array(n), on: new Uint8Array(n), kinds: [], events: [], step: 0,
  };
  b.coins.forEach((c, i) => {
    w.x[i] = c.x; w.y[i] = c.y; w.vx[i] = 0; w.vy[i] = 0;
    w.r[i] = COIN_R; w.m[i] = COIN_MASS; w.on[i] = c.in ? 0 : 1; w.kinds.push(c.kind);
  });
  const k = n - 1;
  w.x[k] = s.x; w.y[k] = BASE_Y[s.p]; w.vx[k] = s.vx; w.vy[k] = s.vy;
  w.r[k] = STRIKER_R; w.m[k] = STRIKER_MASS; w.on[k] = 1; w.kinds.push("striker");
  return w;
}

const STEP_LOSS = FRICTION * DT;

/** One fixed step. Returns true while anything still moves. */
export function stepWorld(w: World): boolean {
  const { n, x, y, vx, vy, r, m, on } = w;
  // 1. move
  for (let i = 0; i < n; i++) if (on[i]) { x[i] += vx[i] * DT; y[i] += vy[i] * DT; }
  // 2. pairs, i < j, in a fixed order
  for (let i = 0; i < n; i++) {
    if (!on[i]) continue;
    for (let j = i + 1; j < n; j++) {
      if (!on[j]) continue;
      let dx = x[j] - x[i], dy = y[j] - y[i];
      const rr = r[i] + r[j];
      let d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      if (d2 === 0) { dx = 1; dy = 0; d2 = 1; } // exactly on top of each other: part them along x
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      const im = 1 / m[i], jm = 1 / m[j], sum = im + jm;
      // velocity: an impulse along the normal, only when they close
      const rvn = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny;
      if (rvn < 0) {
        const imp = -(1 + E_COIN) * rvn / sum;
        vx[i] -= imp * im * nx; vy[i] -= imp * im * ny;
        vx[j] += imp * jm * nx; vy[j] += imp * jm * ny;
      }
      // position: part the overlap, the lighter body moving more (no change of speed)
      const pen = rr - d;
      const ci = pen * im / sum, cj = pen * jm / sum;
      x[i] -= nx * ci; y[i] -= ny * ci; x[j] += nx * cj; y[j] += ny * cj;
    }
  }
  // 3. cushions
  for (let i = 0; i < n; i++) {
    if (!on[i]) continue;
    const ri = r[i], hi = SIZE - ri;
    if (x[i] < ri) { x[i] = ri; if (vx[i] < 0) vx[i] = -vx[i] * E_CUSHION; }
    else if (x[i] > hi) { x[i] = hi; if (vx[i] > 0) vx[i] = -vx[i] * E_CUSHION; }
    if (y[i] < ri) { y[i] = ri; if (vy[i] < 0) vy[i] = -vy[i] * E_CUSHION; }
    else if (y[i] > hi) { y[i] = hi; if (vy[i] > 0) vy[i] = -vy[i] * E_CUSHION; }
  }
  // 4. pockets: a body whose centre is inside a pocket falls in
  const pr2 = POCKET_R * POCKET_R;
  for (let i = 0; i < n; i++) {
    if (!on[i]) continue;
    for (let k = 0; k < 4; k++) {
      const dx = x[i] - POCKETS[k][0], dy = y[i] - POCKETS[k][1];
      if (dx * dx + dy * dy < pr2) {
        on[i] = 0; vx[i] = 0; vy[i] = 0; x[i] = POCKETS[k][0]; y[i] = POCKETS[k][1];
        w.events.push({ id: i, kind: w.kinds[i], step: w.step });
        break;
      }
    }
  }
  // 5. friction: linear, never below zero
  let moving = false;
  for (let i = 0; i < n; i++) {
    if (!on[i]) continue;
    const s2 = vx[i] * vx[i] + vy[i] * vy[i];
    if (s2 === 0) continue;
    const s = Math.sqrt(s2), ns = s - STEP_LOSS;
    if (ns <= 0) { vx[i] = 0; vy[i] = 0; }
    else { const k = ns / s; vx[i] *= k; vy[i] *= k; moving = true; }
  }
  w.step++;
  return moving;
}

/** The world's total kinetic energy (½ m v²) — the tests' check that it never rises. */
export function kineticEnergy(w: World): number {
  let e = 0;
  for (let i = 0; i < w.n; i++) if (w.on[i]) e += 0.5 * w.m[i] * (w.vx[i] * w.vx[i] + w.vy[i] * w.vy[i]);
  return e;
}

function snapFrame(w: World): Frame {
  const f = new Float32Array(w.n * 3);
  for (let i = 0; i < w.n; i++) { f[i * 3] = w.x[i]; f[i * 3 + 1] = w.y[i]; f[i * 3 + 2] = w.on[i]; }
  return f;
}

/**
 * Play one shot to rest. `frames: true` records a frame every second step (60 a second) for the screen; the AI leaves it off.
 * The returned board is at rest, rounded to 1/100, the striker not on it (`events` says whether it went in).
 */
export function simulate(b: Board, shot: Shot, opts: { frames?: boolean } = {}): SimResult {
  const s = normShot(b, shot);
  const w = createWorld(b, s);
  const frames: Frame[] | undefined = opts.frames ? [snapFrame(w)] : undefined;
  let moving = true;
  while (moving && w.step < MAX_STEPS) {
    moving = stepWorld(w);
    if (frames && (w.step % 2 === 0 || !moving)) frames.push(snapFrame(w));
  }
  const coins: Coin[] = b.coins.map((c, i) => ({
    kind: c.kind, x: r2(w.x[i]), y: r2(w.y[i]), vx: 0, vy: 0, in: w.on[i] === 0,
  }));
  return { board: { coins }, events: w.events, frames, steps: w.step, shot: s };
}
