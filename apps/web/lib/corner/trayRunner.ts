/**
 * Tray Runner — the pure rules (no DOM, no canvas): what is on the floor, how the tray balances, who bumps what, what a run scores.
 *
 * - The floor is a stream of obstacles laid out by distance from the round's seed (`createSpawner`): the same seed gives the same
 *   floor on every phone. Spills are stepped over, chairs and colleagues are steered around, raised hands are picked up (+25).
 * - `step(state, input, dt, obstacles)` moves one run forward. The balance meter tips with sharp lane changes and bumps and is
 *   pulled back while the player steadies; past ±1 the tray drops, three drops end the run.
 * - Score = metres + 25 per pickup, clamped for the server (`BOUNDS.tray_runner`: ≤ 5400, ≤ 30 per second of wall time).
 *   The speed curve and the pickup spacing are chosen so that even a perfect run stays under 30/s (see the test).
 */
import { seeded } from "@/lib/corner/kit";

export const LANES = 3;
export const SPEED_START = 6;          // m/s
export const SPEED_STEP = 1;           // m/s added every STEP_EVERY_S
export const STEP_EVERY_S = 20;
export const SPEED_MAX = 14;           // m/s — top speed
export const PICKUP_SCORE = 25;
export const PICKUP_GAP = 45;          // metres: no two raised hands closer than this
export const ROW_GAP_MIN = 18;
export const ROW_GAP_MAX = 30;
export const FIRST_AT = 30;
export const MAX_DROPS = 3;
export const RUN_CAP_S = 180;
export const MAX_SCORE = 5400;
export const SCORE_PER_S_CLAMP = 28;   // reported score never exceeds this × seconds played (server allows 30)
export const JUMP_S = 0.6;
export const RECOVER_S = 1.5;
export const HOLD_SPEED = 0.85;

export type Kind = "spill" | "chair" | "colleague" | "hand";
export type Lane = 0 | 1 | 2;
export type Obstacle = { id: number; kind: Kind; lane: Lane; at: number; len: number };

const LEN: Record<Kind, number> = { spill: 1.8, chair: 1.2, colleague: 2.4, hand: 1.4 };

/** Speed the floor asks for at `t` seconds into the run: +1 m/s every 20 s, capped at SPEED_MAX. */
export function speedAt(t: number): number {
  return Math.min(SPEED_MAX, SPEED_START + SPEED_STEP * Math.floor(Math.max(0, t) / STEP_EVERY_S));
}

/** The most one second can score at a speed, with a raised hand picked up as often as the spacing allows. */
export function maxScorePerSecond(speed: number): number {
  return speed + (PICKUP_SCORE * speed) / PICKUP_GAP;
}

/** A lazy, seeded stream of rows. `upTo(m)` returns every obstacle that starts at or before metre m (a growing, sorted list). */
export function createSpawner(seed: number) {
  const r = seeded(seed);
  const list: Obstacle[] = [];
  let cursor = FIRST_AT, id = 0, lastHand = -Infinity;
  const push = (kind: Kind, lane: Lane, at: number) => list.push({ id: id++, kind, lane, at, len: LEN[kind] });
  function row() {
    const at = cursor;
    cursor += ROW_GAP_MIN + r.next() * (ROW_GAP_MAX - ROW_GAP_MIN);
    if (at - lastHand >= PICKUP_GAP && r.next() < 0.55) {
      push("hand", r.int(0, 2) as Lane, at);
      lastHand = at;
      return;
    }
    const roll = r.next();
    const kind: Kind = roll < 0.4 ? "spill" : roll < 0.72 ? "chair" : "colleague";
    const lane = r.int(0, 2) as Lane;
    push(kind, lane, at);
    // Now and then a second thing in another lane — never a wall: two lanes at most, so one is always open (a spill can be stepped over).
    if (kind !== "spill" && at > 150 && r.next() < 0.3) {
      const other = ((lane + 1 + r.int(0, 1)) % LANES) as Lane;
      push(r.next() < 0.5 ? "spill" : "chair", other, at);
    }
  }
  return {
    upTo(m: number): readonly Obstacle[] { while (cursor <= m) row(); return list; },
    all: list as readonly Obstacle[],
  };
}
export type Spawner = ReturnType<typeof createSpawner>;

export type RunState = {
  t: number;            // seconds played
  metres: number;
  speed: number;        // m/s right now
  lane: Lane;           // the lane the player is heading for
  laneF: number;        // the lane as it eases there (0..2)
  air: number;          // seconds left in a step-over
  balance: number;      // -1 … 1, the tray's lean
  bvel: number;
  holding: boolean;
  drops: number;
  pickups: number;
  bumps: number;
  slow: number;         // seconds left of "a colleague is in your way"
  recover: number;      // seconds left after a drop (no bumps count)
  topSpeed: number;
  over: boolean;
  scan: number;
  done: Set<number>;    // obstacle ids already hit or picked up
  rnd: () => number;
};

export function newRun(seed: number): RunState {
  return {
    t: 0, metres: 0, speed: SPEED_START, lane: 1, laneF: 1, air: 0, balance: 0, bvel: 0, holding: false,
    drops: 0, pickups: 0, bumps: 0, slow: 0, recover: 0, topSpeed: SPEED_START, over: false, scan: 0, done: new Set(),
    rnd: seeded((seed ^ 0x9e3779b9) >>> 0).next,
  };
}

/** One tick of input: `move` and `jump` are one-shot taps, `hold` is held down. */
export type StepInput = { move?: -1 | 0 | 1; jump?: boolean; hold?: boolean };
export type StepEvent =
  | { type: "lane"; dir: -1 | 1 }
  | { type: "jump" }
  | { type: "pickup"; id: number; n: number }
  | { type: "bump"; kind: Kind; id: number }
  | { type: "drop"; drops: number }
  | { type: "over" };

// Balance model: the tray is an inverted pendulum — a small lean grows (UNSTABLE), noise keeps nudging it (WOBBLE), air drag calms
// it (DAMP). Holding adds a spring to the middle and heavy damping, at the price of 15 % of the speed.
const UNSTABLE = 0.5, DAMP = 1.1, WOBBLE = 2.2, STEADY_K = 10, STEADY_DAMP = 5;
const KICK = { lane: 0.55, jump: 0.3, spill: 1.1, chair: 2.4, colleague: 1.0 } as const;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export function step(s: RunState, input: StepInput, dt: number, obs: readonly Obstacle[]): StepEvent[] {
  const ev: StepEvent[] = [];
  if (s.over) return ev;
  s.t += dt;
  s.holding = !!input.hold;

  // speed: the floor's pace, slower while steadying, slowed by a colleague, gentler right after a drop
  const mult = (s.holding ? HOLD_SPEED : 1) * (s.slow > 0 ? 0.55 : 1) * (s.recover > 0 ? 0.8 : 1);
  s.speed += (speedAt(s.t) * mult - s.speed) * Math.min(1, dt * 3);
  if (s.speed > s.topSpeed) s.topSpeed = s.speed;
  s.metres += s.speed * dt;
  s.slow = Math.max(0, s.slow - dt);
  s.recover = Math.max(0, s.recover - dt);

  // lane + jump
  const calm = s.holding ? 0.5 : 1;
  if (input.move) {
    const to = clamp(s.lane + input.move, 0, LANES - 1) as Lane;
    if (to !== s.lane) {
      s.lane = to;
      s.bvel += -input.move * KICK.lane * calm * (0.7 + s.speed / SPEED_MAX);
      ev.push({ type: "lane", dir: input.move });
    }
  }
  s.laneF += (s.lane - s.laneF) * Math.min(1, dt * 12);
  if (input.jump && s.air <= 0) {
    s.air = JUMP_S;
    s.bvel += (s.rnd() < 0.5 ? -1 : 1) * KICK.jump * calm;
    ev.push({ type: "jump" });
  }
  s.air = Math.max(0, s.air - dt);

  // balance
  s.bvel += (s.rnd() - 0.5) * 2 * WOBBLE * dt * (0.5 + s.speed / SPEED_MAX);
  s.bvel += s.balance * UNSTABLE * dt;
  if (s.holding) { s.bvel -= s.balance * STEADY_K * dt; s.bvel *= Math.exp(-STEADY_DAMP * dt); }
  else s.bvel *= Math.exp(-DAMP * dt);
  s.balance += s.bvel * dt;

  // the floor
  while (s.scan < obs.length && obs[s.scan].at + obs[s.scan].len < s.metres - 1) s.scan++;
  for (let j = s.scan; j < obs.length && obs[j].at <= s.metres + 0.4; j++) {
    const o = obs[j];
    if (s.done.has(o.id) || o.at + o.len < s.metres - 0.4) continue;
    if (Math.abs(s.laneF - o.lane) > (o.kind === "hand" ? 0.7 : 0.6)) continue;
    if (o.kind === "hand") {
      s.done.add(o.id); s.pickups++;
      ev.push({ type: "pickup", id: o.id, n: s.pickups });
      continue;
    }
    if (s.recover > 0) continue;
    if (o.kind === "spill" && s.air > 0) continue; // stepped over it
    s.done.add(o.id); s.bumps++;
    const dir = s.rnd() < 0.5 ? -1 : 1;
    s.bvel += dir * KICK[o.kind] * calm;
    if (o.kind === "chair") s.speed *= 0.5;
    if (o.kind === "colleague") s.slow = 1.2;
    ev.push({ type: "bump", kind: o.kind, id: o.id });
  }

  // past the edge: the tray drops
  s.balance = clamp(s.balance, -1.0001, 1.0001);
  if (Math.abs(s.balance) >= 1) {
    s.drops++; s.balance = 0; s.bvel = 0; s.recover = RECOVER_S; s.speed *= 0.5;
    ev.push({ type: "drop", drops: s.drops });
    if (s.drops >= MAX_DROPS) { s.over = true; ev.push({ type: "over" }); }
  }
  return ev;
}

/** Metres run plus 25 a hand (whole numbers). */
export function rawScore(s: RunState): number { return Math.floor(s.metres) + PICKUP_SCORE * s.pickups; }

/** What is sent to the server: never above the server's cap, nor above 28 per second actually played. */
export function reportScore(s: RunState): number {
  return Math.max(0, Math.min(MAX_SCORE, Math.floor(SCORE_PER_S_CLAMP * s.t), rawScore(s)));
}

export function runStats(s: RunState) {
  return { metres: Math.floor(s.metres), pickups: s.pickups, drops: s.drops, topSpeed: Math.round(s.topSpeed * 10) / 10 };
}
