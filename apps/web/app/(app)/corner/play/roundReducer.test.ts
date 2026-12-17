import { describe, expect, it } from "vitest";
import type { SessionEnd } from "@/lib/corner";
import { canStart, initialRound, roundReducer, secondsLeft, type RoundEvent, type RoundState } from "./roundReducer";

const run = (events: RoundEvent[], from: RoundState = initialRound()) => events.reduce(roundReducer, from);
const ans = (o: Partial<SessionEnd> = {}): SessionEnd => ({ ok: true, status: "done", score: 120, best: 120, used_s: 60, remaining_s: 840, why: null, ...o });
const live = (at = 1000): RoundEvent[] => [
  { type: "START", practice: false, localBest: 0 },
  { type: "STARTED", session: "s1", seed: 7, allowS: 180, at },
];
const practiceRound = (localBest = 0): RoundEvent[] => [
  { type: "START", practice: true, localBest },
  { type: "STARTED", session: null, seed: 9, allowS: 120, at: 1000 },
];

describe("roundReducer — starting", () => {
  it("idle → starting → playing, with the server's round", () => {
    const s = run(live());
    expect(s.phase).toBe("playing");
    expect(s.session).toBe("s1");
    expect(s.seed).toBe(7);
    expect(s.allowS).toBe(180);
    expect(s.startedAt).toBe(1000);
    expect(s.practice).toBe(false);
  });

  it("a refusal ends the start in 'refused' with its reason", () => {
    const s = run([{ type: "START", practice: false, localBest: 0 }, { type: "REFUSED", why: "busy", lockUntil: "2026-12-17T10:00:00Z" }]);
    expect(s.phase).toBe("refused");
    expect(s.refusal).toEqual({ why: "busy", lockUntil: "2026-12-17T10:00:00Z", nextBreak: null });
    expect(canStart(s.phase)).toBe(true);
  });

  it("a practice round has no session and never reaches the server", () => {
    const s = run(practiceRound());
    expect(s.phase).toBe("playing");
    expect(s.session).toBeNull();
    expect(s.practice).toBe(true);
    const e = run([{ type: "END", score: 40 }], s);
    expect(e.phase).toBe("result");
    expect(e.pending).toBeNull();
    expect(e.result?.status).toBe("practice");
  });

  it("ignores a second START while a round is on", () => {
    const s = run(live());
    expect(roundReducer(s, { type: "START", practice: false, localBest: 0 })).toBe(s);
  });

  it("STARTED out of turn is ignored", () => {
    const s = initialRound();
    expect(roundReducer(s, { type: "STARTED", session: "x", seed: 1, allowS: 10, at: 1 })).toBe(s);
  });
});

describe("roundReducer — pause", () => {
  it("playing ⇄ paused", () => {
    const p = run([{ type: "PAUSE" }], run(live()));
    expect(p.phase).toBe("paused");
    expect(run([{ type: "RESUME" }], p).phase).toBe("playing");
  });
  it("RESUME when not paused does nothing", () => {
    const s = run(live());
    expect(roundReducer(s, { type: "RESUME" })).toBe(s);
  });
});

describe("roundReducer — the lock", () => {
  it("a LOCK during playing → locked, reason 'lock', never 'done'", () => {
    const s = run([{ type: "SCORE", score: 90 }, { type: "LOCK", kind: "kot", at: 5000 }], run(live()));
    expect(s.phase).toBe("locked");
    expect(s.lock).toEqual({ kind: "kot", at: 5000 });
    expect(s.pending).toEqual({ reason: "lock", score: 0, stats: {} });
  });

  it("a LOCK while paused locks too", () => {
    const s = run([{ type: "PAUSE" }, { type: "LOCK", kind: "online", at: 5000 }], run(live()));
    expect(s.phase).toBe("locked");
  });

  it("after a lock the game's END is ignored — the score is never sent as done", () => {
    const s = run([{ type: "LOCK", kind: "call", at: 5000 }, { type: "END", score: 500 }], run(live()));
    expect(s.phase).toBe("locked");
    expect(s.pending?.reason).toBe("lock");
  });

  it("work from before the round began does not lock it", () => {
    const s = run(live(10_000));
    expect(roundReducer(s, { type: "LOCK", kind: "kot", at: 9_000 })).toBe(s);
  });

  it("a locked practice round has nothing to tell the server", () => {
    const s = run([{ type: "LOCK", kind: "ready", at: 5000 }], run(practiceRound()));
    expect(s.phase).toBe("locked");
    expect(s.pending).toBeNull();
  });

  it("the server's answer to the lock report keeps the lock screen", () => {
    const s = run([{ type: "LOCK", kind: "kot", at: 5000 }, { type: "ENDED", answer: ans({ status: "locked", score: 0 }) }], run(live()));
    expect(s.phase).toBe("locked");
    expect(s.pending).toBeNull();
  });

  it("a failed lock report keeps the lock screen", () => {
    const s = run([{ type: "LOCK", kind: "kot", at: 5000 }, { type: "FAIL", message: "offline" }], run(live()));
    expect(s.phase).toBe("locked");
    expect(s.pending).toBeNull();
  });

  it("a finished round cannot be locked afterwards", () => {
    const done = run([{ type: "END", score: 50 }, { type: "ENDED", answer: ans() }], run(live()));
    expect(roundReducer(done, { type: "LOCK", kind: "kot", at: 9000 })).toBe(done);
  });

  it("the server finding work in the round (status locked) lands on the lock screen", () => {
    const s = run([{ type: "END", score: 80 }, { type: "ENDED", answer: ans({ status: "locked", score: 0, why: "new work came in during the round (kot)" }) }], run(live()));
    expect(s.phase).toBe("locked");
    expect(s.result?.status).toBe("locked");
  });
});

describe("roundReducer — time up and end", () => {
  it("TIME_UP tells the game once, and the round stays in play until the game ends it", () => {
    const a = run([{ type: "TIME_UP" }], run(live()));
    expect(a.timeUp).toBe(true);
    expect(a.phase).toBe("playing");
    expect(roundReducer(a, { type: "TIME_UP" })).toBe(a);
  });

  it("TIME_UP while paused still reaches the game", () => {
    const a = run([{ type: "PAUSE" }, { type: "TIME_UP" }], run(live()));
    expect(a.timeUp).toBe(true);
  });

  it("END → ending with the score to send as 'done'", () => {
    const s = run([{ type: "END", score: 120, stats: { answers: [] } }], run(live()));
    expect(s.phase).toBe("ending");
    expect(s.pending).toEqual({ reason: "done", score: 120, stats: { answers: [] } });
  });

  it("END twice is ignored", () => {
    const first = run([{ type: "END", score: 120 }], run(live()));
    const second = roundReducer(first, { type: "END", score: 999 });
    expect(second).toBe(first);
    expect(second.pending?.score).toBe(120);
  });

  it("END after the result is ignored", () => {
    const done = run([{ type: "END", score: 50 }, { type: "ENDED", answer: ans({ score: 50, best: 50 }) }], run(live()));
    expect(roundReducer(done, { type: "END", score: 999 })).toBe(done);
  });

  it("a bad score reads as 0, a fraction is rounded", () => {
    expect(run([{ type: "END", score: -5 }], run(live())).pending?.score).toBe(0);
    expect(run([{ type: "END", score: Number.NaN }], run(live())).pending?.score).toBe(0);
    expect(run([{ type: "END", score: 10.6 }], run(live())).pending?.score).toBe(11);
  });

  it("a practice round with a server session (Carrom) ends with reason 'practice' and shows Practice", () => {
    const s = run([
      { type: "START", practice: true, localBest: 30 },
      { type: "STARTED", session: "c1", seed: 3, allowS: 300, at: 1000 },
      { type: "END", score: 50 },
    ]);
    expect(s.phase).toBe("ending");
    expect(s.pending?.reason).toBe("practice");
    const r = roundReducer(s, { type: "ENDED", answer: ans({ status: "left", score: 0, best: 0 }) });
    expect(r.phase).toBe("result");
    expect(r.result).toMatchObject({ status: "practice", score: 50, best: 50, newBest: true });
  });
});

describe("roundReducer — the result", () => {
  it("done: the server's score and best; 'new best' when they match", () => {
    const s = run([{ type: "END", score: 120 }, { type: "ENDED", answer: ans({ score: 120, best: 120 }) }], run(live()));
    expect(s.phase).toBe("result");
    expect(s.result).toMatchObject({ status: "done", score: 120, best: 120, newBest: true, remainingS: 840 });
  });

  it("done but below the best is not a new best", () => {
    const s = run([{ type: "END", score: 80 }, { type: "ENDED", answer: ans({ score: 80, best: 200 }) }], run(live()));
    expect(s.result?.newBest).toBe(false);
  });

  it("over and refused land on the result with the server's words", () => {
    const over = run([{ type: "END", score: 80 }, { type: "ENDED", answer: ans({ status: "over", score: 0, why: "the round ran past its time" }) }], run(live()));
    expect(over.phase).toBe("result");
    expect(over.result).toMatchObject({ status: "over", newBest: false, why: "the round ran past its time" });
    const refused = run([{ type: "END", score: 80 }, { type: "ENDED", answer: ans({ status: "refused", score: 0, why: "too short a round" }) }], run(live()));
    expect(refused.result?.status).toBe("refused");
  });

  it("a practice score beats the stored best only when higher; ties are not new", () => {
    const r1 = run([{ type: "END", score: 50 }], run(practiceRound(30)));
    expect(r1.result).toMatchObject({ status: "practice", best: 50, newBest: true });
    const r2 = run([{ type: "END", score: 30 }], run(practiceRound(30)));
    expect(r2.result).toMatchObject({ best: 30, newBest: false });
    const r3 = run([{ type: "END", score: 10 }], run(practiceRound(30)));
    expect(r3.result).toMatchObject({ best: 30, newBest: false });
  });

  it("ENDED when no END was asked for is ignored", () => {
    const s = run(live());
    expect(roundReducer(s, { type: "ENDED", answer: ans() })).toBe(s);
  });
});

describe("roundReducer — failure and close", () => {
  it("a failed start → error with the message, and a new start is allowed", () => {
    const s = run([{ type: "START", practice: false, localBest: 0 }, { type: "FAIL", message: "no network" }]);
    expect(s.phase).toBe("error");
    expect(s.message).toBe("no network");
    expect(canStart(s.phase)).toBe(true);
  });

  it("a failed score send → error, nothing pending", () => {
    const s = run([{ type: "END", score: 10 }, { type: "FAIL", message: "x" }], run(live()));
    expect(s.phase).toBe("error");
    expect(s.pending).toBeNull();
  });

  it("FAIL on an idle or finished round does nothing", () => {
    const idle = initialRound();
    expect(roundReducer(idle, { type: "FAIL", message: "x" })).toBe(idle);
    const done = run([{ type: "END", score: 1 }, { type: "ENDED", answer: ans({ score: 1, best: 1 }) }], run(live()));
    expect(roundReducer(done, { type: "FAIL", message: "x" })).toBe(done);
  });

  it("LIVE: Carrom practice with a session becomes counted, and its end is the server's word", () => {
    const carrom: RoundEvent[] = [
      { type: "START", practice: true, localBest: 0 },
      { type: "STARTED", session: "s9", seed: 1, allowS: 300, at: 1000 },
    ];
    const before = run(carrom);
    expect(before.practice).toBe(true);
    const liveNow = run([{ type: "LIVE" }], before);
    expect(liveNow.practice).toBe(false);
    const ending = run([{ type: "END", score: 0, stats: { mode: "live" } }], liveNow);
    expect(ending.pending?.reason).toBe("done");
    const done = run([{ type: "ENDED", answer: ans({ score: 15, best: 15 }) }], ending);
    expect(done.result?.status).toBe("done");
    expect(done.result?.score).toBe(15);
    // without a session (offline) there is no live match: LIVE changes nothing
    const off = run(practiceRound());
    expect(run([{ type: "LIVE" }], off)).toBe(off);
  });

  it("CLOSE returns to idle from anywhere", () => {
    for (const evs of [live(), practiceRound(), [] as RoundEvent[]]) {
      expect(run([{ type: "CLOSE" }], run(evs)).phase).toBe("idle");
    }
  });

  it("starts again after a result with a clean slate", () => {
    const done = run([{ type: "LOCK", kind: "kot", at: 5000 }], run(live()));
    const again = run([{ type: "START", practice: false, localBest: 0 }], done);
    expect(again.phase).toBe("starting");
    expect(again.lock).toBeNull();
    expect(again.pending).toBeNull();
    expect(again.score).toBe(0);
  });
});

describe("secondsLeft", () => {
  it("counts the wall clock down and stops at 0", () => {
    const s = { allowS: 180, startedAt: 1000 };
    expect(secondsLeft(s, 1000)).toBe(180);
    expect(secondsLeft(s, 1000 + 59_900)).toBe(121);
    expect(secondsLeft(s, 1000 + 180_000)).toBe(0);
    expect(secondsLeft(s, 1000 + 999_000)).toBe(0);
  });
});
