import { describe, expect, it } from "vitest";
import { hashBoard } from "./carromPhysics";
import { newMatch } from "./carromRules";
import {
  asLiveRow, asTables, asWireShot, clockShot, packBoard, playShot, pointsOf, replayShot, roleOf, shotArgs, sideOf, winnerOf,
  type WireShot,
} from "./carromLive";

/** What the shooter's device sends, as the other device receives it. */
const wire = (seq: number, args: ReturnType<typeof shotArgs>, by: "host" | "guest"): WireShot => ({
  seq, by, x: args.p_shot.x, vx: args.p_shot.vx, vy: args.p_shot.vy, hash: args.p_hash, next: args.p_next as "host" | "guest", points: args.p_points,
});

describe("carromLive", () => {
  it("maps roles to sides: the host is White (0), the guest Black (1)", () => {
    expect(sideOf("host")).toBe(0);
    expect(sideOf("guest")).toBe(1);
    expect(roleOf(0)).toBe("host");
    expect(roleOf(1)).toBe("guest");
  });

  it("a shot played on one device replays to the same board, points and turn on the other", () => {
    let a = newMatch(), b = newMatch();
    const shots = [
      { x: 500, vx: 0, vy: -1800 }, { x: 420, vx: 120, vy: 1500 }, { x: 610, vx: -300, vy: -1600 },
      { x: 300, vx: 400, vy: 1400 }, { x: 700, vx: -500, vy: -1200 }, { x: 480, vx: 60, vy: 1900 },
    ];
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      const { sim, next } = playShot(a, { p: a.turn, ...s }, false);
      const args = shotArgs("m1", i + 1, sim, next);
      const r = replayShot(b, wire(i + 1, args, roleOf(a.turn)));
      expect(r.ok).toBe(true);
      expect(hashBoard(r.next.board)).toBe(args.p_hash);
      expect(r.next.scores).toEqual(next.scores);
      expect(r.next.turn).toBe(next.turn);
      a = next; b = r.next;
      if (a.winner !== null) break;
    }
  });

  it("a tampered shot, hash, points or shooter does not replay", () => {
    const m = newMatch();
    const { sim, next } = playShot(m, { p: 0, x: 500, vx: 0, vy: -1800 }, false);
    const w = wire(1, shotArgs("m1", 1, sim, next), "host");
    expect(replayShot(m, w).ok).toBe(true);
    expect(replayShot(m, { ...w, vx: w.vx + 1 }).ok).toBe(false);
    expect(replayShot(m, { ...w, hash: "00000000" }).ok).toBe(false);
    expect(replayShot(m, { ...w, points: { host: 9, guest: 0 } }).ok).toBe(false);
    expect(replayShot(m, { ...w, by: "guest" }).ok).toBe(false);
  });

  it("shotArgs: integers, points 0–9, the next turn, and the board packed small", () => {
    const m = newMatch();
    const { sim, next } = playShot(m, { p: 0, x: 500.6, vx: 10.4, vy: -1799.7 }, false);
    const a = shotArgs("m1", 1, sim, next);
    expect(Number.isInteger(a.p_shot.x) && Number.isInteger(a.p_shot.vx) && Number.isInteger(a.p_shot.vy)).toBe(true);
    expect(a.p_points.host).toBeGreaterThanOrEqual(0);
    expect(a.p_points.host).toBeLessThanOrEqual(9);
    expect(["host", "guest"]).toContain(a.p_next);
    expect(a.p_over).toBe(false);
    expect(a.p_winner).toBeNull();
    expect(JSON.stringify(a.p_state).length).toBeLessThan(8000);
    expect(packBoard(next.board)).toHaveLength(next.board.coins.length);
  });

  it("a clock shot moves nothing and ends the match: the leader wins, level is a draw", () => {
    const m = newMatch();
    const { sim, next } = clockShot(m);
    expect(hashBoard(next.board)).toBe(hashBoard(m.board));
    expect(next.winner).toBe("draw");
    const a = shotArgs("m1", 1, sim, next);
    expect(a.p_over).toBe(true);
    expect(a.p_winner).toBe("draw");
    // the other device replays it to the same board
    const r = replayShot(m, wire(1, a, "host"));
    expect(r.ok).toBe(true);
    const led = { ...m, scores: [0, 2] as [number, number] };
    expect(winnerOf(clockShot(led).next)).not.toBeNull();
  });

  it("points are clamped to what the server takes", () => {
    const m = { ...newMatch(), scores: [12, -1] as [number, number] };
    expect(pointsOf(m)).toEqual({ host: 9, guest: 0 });
  });

  it("reads the server's answers defensively", () => {
    expect(asWireShot(null)).toBeNull();
    expect(asWireShot({ seq: 0, by: "host", x: 1, vx: 1, vy: 1, hash: "a", next: "guest" })).toBeNull();
    expect(asWireShot({ seq: "2", by: "guest", x: 300, vx: "5", vy: -9, hash: "abc", next: "host", points: { host: 1 } }))
      .toEqual({ seq: 2, by: "guest", x: 300, vx: 5, vy: -9, hash: "abc", next: "host", points: { host: 1, guest: 0 } });
    expect(asLiveRow({ match: "m", topic: "crn:x", status: "nope", host: { id: "h" } })).toBeNull();
    const row = asLiveRow({
      match: "m", topic: "crn:x", status: "playing", seq: 2, turn: "guest", host: { id: "h", name: " Asha " }, guest: { id: "g", name: "" },
      points: { host: 1, guest: 0 }, winner: null, why: null,
      shots: [{ seq: 2, by: "host", x: 1, vx: 1, vy: 1, hash: "b", next: "guest" }, { seq: 1, by: "host", x: 1, vx: 1, vy: 1, hash: "a", next: "host" }, { bad: 1 }],
    });
    expect(row?.host.name).toBe("Asha");
    expect(row?.guest?.name).toBe("A colleague");
    expect(row?.shots.map((s) => s.seq)).toEqual([1, 2]);
    expect(asTables([{ match: "t1", name: "Ravi", created_at: "x", mine: false }, { nope: 1 }, "x"]))
      .toEqual([{ match: "t1", name: "Ravi", createdAt: "x", mine: false }]);
    expect(asTables(null)).toEqual([]);
  });
});
