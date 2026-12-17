/**
 * Carrom's computer opponent (T9). It tries candidate shots (seeded) in the same simulation the board uses, scores each with the
 * same rules, and picks one. The work is spread over animation frames by the caller (`planner.step(8)` = at most 8 simulations),
 * so the main thread never blocks for long. Deterministic for a seed: the same match, level and seed give the same shot.
 *
 * Candidates: aimed cuts (the striker sent at the "ghost" spot behind a coin, in line with a pocket) from several striker spots
 * and at a few speeds, then seeded random shots to fill up. Score: the change in points (own coin, a covered queen), a foul,
 * the opponent's coins, keeping the turn, a win — and, when the turn passes, how many of the opponent's coins are left
 * sitting near a pocket (an easy shot for them).
 */
import { seeded } from "./kit";
import {
  BASE_X0, BASE_X1, BASE_Y, COIN_R, FRICTION, MAX_SPEED, POCKETS, STRIKER_R,
  normShot, placeStriker, simulate, type Shot,
} from "./carromPhysics";
import { applyShot, colourOf, QUEEN, type Match, type Player } from "./carromRules";

export type Level = "easy" | "normal" | "hard";

const LEVEL: Record<Level, { candidates: number; noise: number; topPick: number }> = {
  easy: { candidates: 48, noise: 0.10, topPick: 5 },
  normal: { candidates: 120, noise: 0.06, topPick: 3 },
  hard: { candidates: 160, noise: 0.015, topPick: 1 },
};

const dist = (ax: number, ay: number, bx: number, by: number) => Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
const nearPocket = (x: number, y: number) => Math.min(...POCKETS.map(([px, py]) => dist(x, y, px, py)));

/** The speed that carries the striker `d1` units and then the coin `d2` more, with a margin. */
function speedFor(d1: number, d2: number): number {
  const need = Math.sqrt(2 * FRICTION * (d1 + d2 * 1.9)) * 1.15;
  return Math.max(450, Math.min(MAX_SPEED, need));
}

function candidates(m: Match, level: Level, rnd: ReturnType<typeof seeded>): Shot[] {
  const p = m.turn, y = BASE_Y[p], mine = colourOf(p);
  const want = LEVEL[level].candidates;
  const out: Shot[] = [];
  const seen = new Set<string>();
  const push = (s: Shot) => {
    const key = `${s.x}|${s.vx}|${s.vy}`;
    if (seen.has(key) || (s.vx === 0 && s.vy === 0)) return;
    seen.add(key); out.push(s);
  };
  // the coins worth aiming at: our own, and the queen (worth it while we still have a coin to cover her with)
  const ownLeft = m.board.coins.some((c) => !c.in && c.kind === mine);
  const targets = m.board.coins
    .map((c, i) => ({ c, i }))
    .filter(({ c, i }) => !c.in && (c.kind === mine || (i === QUEEN && ownLeft && m.queen.at === "board")));
  const xs = [BASE_X0 + 10, 330, 420, 500, 580, 670, BASE_X1 - 10].map((x) => placeStriker(m.board, p, x + rnd.int(-12, 12)));
  const aimed: Shot[] = [];
  for (const { c } of targets) {
    for (const [px, py] of POCKETS) {
      const toP = dist(c.x, c.y, px, py);
      if (toP < 1) continue;
      // the ghost spot: where the striker's centre must be when it touches the coin to send it at the pocket
      const gx = c.x - ((px - c.x) / toP) * (COIN_R + STRIKER_R), gy = c.y - ((py - c.y) / toP) * (COIN_R + STRIKER_R);
      for (const sx of xs) {
        const d1 = dist(sx, y, gx, gy);
        if (d1 < 1) continue;
        const ux = (gx - sx) / d1, uy = (gy - y) / d1;
        // a cut thinner than ~70° rarely goes in
        const cut = ux * ((px - c.x) / toP) + uy * ((py - c.y) / toP);
        if (cut < 0.35) continue;
        const v = speedFor(d1, toP) / Math.max(0.55, cut);
        const sp = Math.min(MAX_SPEED, v);
        aimed.push({ p, x: sx, vx: Math.round(ux * sp), vy: Math.round(uy * sp) });
      }
    }
  }
  // the straightest first, then a seeded mix; each also a touch softer and harder
  const order = rnd.shuffle(aimed);
  for (const s of order) {
    if (out.length >= want * 0.75) break;
    push(s);
    const sc = rnd.pick([0.85, 1.2]);
    push({ ...s, vx: Math.round(s.vx * sc), vy: Math.round(s.vy * sc) });
  }
  // random fill: aim somewhere on the far side of the base line at a random speed
  let guard = 0;
  while (out.length < want && guard++ < want * 4) {
    const x = placeStriker(m.board, p, rnd.int(BASE_X0, BASE_X1));
    const tx = rnd.int(60, 940), ty = p === 0 ? rnd.int(60, y - 60) : rnd.int(y + 60, 940);
    const d = dist(x, y, tx, ty) || 1;
    const sp = rnd.int(500, MAX_SPEED);
    push({ p, x, vx: Math.round(((tx - x) / d) * sp), vy: Math.round(((ty - y) / d) * sp) });
  }
  return out.slice(0, want);
}

/** How good a shot's outcome is for the shooter. */
function judge(m: Match, s: Shot): number {
  const p: Player = m.turn, o: Player = p === 0 ? 1 : 0;
  const sim = simulate(m.board, s);
  const after = applyShot(m, sim);
  if (after.winner === p) return 10_000;
  if (after.winner === o) return -10_000;
  let v = (after.scores[p] - m.scores[p]) * 10 - (after.scores[o] - m.scores[o]) * 8;
  const last = after.last;
  if (last?.foul) v -= 12;
  if (last?.queen === "pocketed") v += 4;
  if (last?.queen === "returned") v -= 6;
  if (last?.again) v += 3;
  const mine = colourOf(p), theirs = colourOf(o);
  for (const c of after.board.coins) {
    if (c.in) continue;
    const d = nearPocket(c.x, c.y);
    if (c.kind === mine) v += Math.max(0, 160 - d) * 0.008;                 // own coins left near a pocket: a little good
    else if (c.kind === theirs && !last?.again && d < 140) v -= 1.5;     // an easy shot handed over
  }
  return v;
}

export type Planner = {
  /** Run up to `budget` simulations. Returns the chosen shot once every candidate is tried, else null. */
  step: (budget?: number) => Shot | null;
  readonly total: number;
  readonly tried: number;
};

/** Plan the computer's shot for `m.turn`, a few simulations at a time. */
export function createPlanner(m: Match, level: Level, seed: number): Planner {
  const rnd = seeded(seed);
  const list = candidates(m, level, rnd);
  const scores: number[] = [];
  let done: Shot | null = null;
  const finish = (): Shot => {
    const ranked = list.map((s, i) => ({ s, v: scores[i] })).sort((a, b) => b.v - a.v);
    const k = Math.min(LEVEL[level].topPick, ranked.length);
    const pick = ranked[k > 1 ? rnd.int(0, k - 1) : 0]?.s ?? { p: m.turn, x: 500, vx: 0, vy: m.turn === 0 ? -900 : 900 };
    const noise = LEVEL[level].noise;
    if (!noise) return normShot(m.board, pick);
    // a shaky hand: nudge the direction and the speed (seeded)
    const sp = Math.sqrt(pick.vx * pick.vx + pick.vy * pick.vy) || 1;
    const nx = (rnd.next() * 2 - 1) * noise * sp, ny = (rnd.next() * 2 - 1) * noise * sp;
    const k2 = 1 + (rnd.next() * 2 - 1) * noise;
    return normShot(m.board, { p: pick.p, x: pick.x, vx: Math.round((pick.vx + nx) * k2), vy: Math.round((pick.vy + ny) * k2) });
  };
  return {
    get total() { return list.length; },
    get tried() { return scores.length; },
    step(budget = 8) {
      if (done) return done;
      for (let n = 0; n < budget && scores.length < list.length; n++) scores.push(judge(m, list[scores.length]));
      if (scores.length >= list.length) done = finish();
      return done;
    },
  };
}

/** The whole plan at once (tests, and a slow fallback). */
export function planShot(m: Match, level: Level, seed: number): Shot {
  const pl = createPlanner(m, level, seed);
  let s: Shot | null = null;
  while (!s) s = pl.step(64);
  return s;
}
