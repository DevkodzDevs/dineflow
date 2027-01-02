import { describe, it, expect } from "vitest";
import { READY_PARTS, SECTIONS, STEP, sectionsFor } from "./steps";
import { fixedProblems, markOf, openProblems, sectionMark, summarise, type Result } from "./score";

const r = (step: string, status: Result["status"], more: Partial<Result> = {}): Result =>
  ({ tester_id: "t", step, status, severity: null, note: null, shots: [], was_problem: false, device: null, updated_at: "2027-01-02T00:00:00Z", ...more });

describe("the steps", () => {
  const steps = SECTIONS.flatMap((s) => s.steps.map((x) => ({ ...x, part: s.part })));
  it("have ids the database takes, once each, in their own part", () => {
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
    steps.forEach((s) => { expect(s.id).toMatch(/^[1-4]-\d{2}$/); expect(s.id[0]).toBe(String(s.part)); });
    expect(STEP.size).toBe(steps.length);
  });
  it("say the same in both languages: as many lines, the same names on the screen", () => {
    const names = (t: string[]) => t.join(" ").match(/\*[^*]+\*/g)?.sort() ?? [];
    steps.forEach((s) => { expect(s.en.length, s.id).toBe(s.tl.length); expect(names(s.en), s.id).toEqual(names(s.tl)); [...s.tl, ...s.en, s.want.tl, s.want.en].forEach((t) => expect((t.match(/\*/g)?.length ?? 0) % 2, s.id).toBe(0)); });
  });
});

describe("the score", () => {
  it("one person's problem outweighs another's pass", () => {
    expect(markOf([])).toBe("left"); expect(markOf([{ status: "pass" }, { status: "problem" }])).toBe("problem");
    expect(markOf([{ status: "pass" }, { status: "retest" }])).toBe("retest"); expect(markOf([{ status: "pass" }])).toBe("pass");
  });
  it("a section passes only when every step has", () => {
    expect(sectionMark(["pass", "pass"])).toBe("pass"); expect(sectionMark(["pass", "left"])).toBe("left"); expect(sectionMark(["left", "problem"])).toBe("problem"); expect(sectionMark([])).toBe("left");
  });
  it("a round counts each step once and passes when all of it has", () => {
    const part = READY_PARTS[0], ids = sectionsFor(part).flatMap((s) => s.steps.map((x) => x.id));
    const done = summarise([{ part }], ids.map((i) => r(i, "pass"))); expect(done.mark).toBe("pass"); expect(done.count.pass).toBe(ids.length); expect(done.total).toBe(ids.length);
    const s = summarise([{ part }, { part }], [...ids.slice(0, 3).map((i) => r(i, "pass")), r(ids[0], "problem", { tester_id: "u" })]);
    expect(s.count).toEqual({ pass: 2, problem: 1, retest: 0, left: ids.length - 3 }); expect(s.mark).toBe("problem");
  });
  it("lists the worst problem first, retests after, and keeps what was fixed apart", () => {
    const rs = [r("1-01", "problem", { severity: "small" }), r("1-02", "retest", { severity: "stop" }), r("1-03", "problem", { severity: "stop" }), r("1-04", "pass", { was_problem: true }), r("1-05", "pass")];
    expect(openProblems(rs).map((x) => x.step)).toEqual(["1-03", "1-01", "1-02"]); expect(fixedProblems(rs).map((x) => x.step)).toEqual(["1-04"]);
  });
});
