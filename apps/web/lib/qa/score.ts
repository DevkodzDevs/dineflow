import { sectionsFor, type Section, type Step } from "./steps";

/** Team tests (0267): what the answers add up to. Pure, so the page, the PDF and the Excel file always say the same. */
export type Severity = "stop" | "wrong" | "small";
export type Status = "pass" | "problem" | "retest";
export type Tester = { id: string; name: string; part: number | null; token: string; is_active: boolean; last_seen_at: string | null };
export type Result = { tester_id: string; step: string; status: Status; severity: Severity | null; note: string | null; shots: string[]; was_problem: boolean; device: string | null; updated_at: string };
export type Round = { id: string; name: string; place: string | null; is_open: boolean; created_at: string };
export type Mark = Status | "left";

export const SEVERITY: Record<Severity, { en: string; tl: string; rank: number }> = {
  stop: { en: "Blocks work", tl: "Velai nikkudhu", rank: 0 },
  wrong: { en: "Wrong result", tl: "Thappaa varudhu", rank: 1 },
  small: { en: "Small thing", tl: "Chinna vishayam", rank: 2 },
};

/** One step over everyone who answered it: a problem anybody has is a problem; a fix waiting for its retest is not a pass yet. */
export function markOf(rs: Pick<Result, "status">[]): Mark {
  if (rs.some((r) => r.status === "problem")) return "problem";
  if (rs.some((r) => r.status === "retest")) return "retest";
  return rs.length ? "pass" : "left";
}
/** A section is a pass only when every step in it is. */
export function sectionMark(marks: Mark[]): Mark {
  if (marks.includes("problem")) return "problem";
  if (marks.includes("retest")) return "retest";
  return marks.length && marks.every((m) => m === "pass") ? "pass" : "left";
}

export type Summary = { total: number; count: Record<Mark, number>; mark: Mark; sections: { section: Section; mark: Mark; steps: { step: Step; mark: Mark }[] }[] };
/** The round: the parts somebody was given (none yet: every part that has steps). */
export function summarise(testers: Pick<Tester, "part">[], results: Result[]): Summary {
  const all = !testers.length || testers.some((t) => t.part === null);
  const by = new Map<string, Result[]>();
  for (const r of results) by.set(r.step, [...(by.get(r.step) ?? []), r]);
  const sections = sectionsFor(null).filter((s) => all || testers.some((t) => t.part === s.part)).map((section) => {
    const steps = section.steps.map((step) => ({ step, mark: markOf(by.get(step.id) ?? []) }));
    return { section, steps, mark: sectionMark(steps.map((x) => x.mark)) };
  });
  const count: Record<Mark, number> = { pass: 0, problem: 0, retest: 0, left: 0 };
  sections.forEach((s) => s.steps.forEach((x) => { count[x.mark]++; }));
  return { sections, count, total: sections.reduce((n, s) => n + s.steps.length, 0), mark: sectionMark(sections.map((s) => s.mark)) };
}

/** Open problems, the worst first, then the oldest; fixes waiting for a retest after them. */
export const openProblems = (rs: Result[]) => rs.filter((r) => r.status !== "pass").sort((a, b) =>
  Number(a.status === "retest") - Number(b.status === "retest")
  || SEVERITY[a.severity ?? "wrong"].rank - SEVERITY[b.severity ?? "wrong"].rank
  || a.updated_at.localeCompare(b.updated_at));
export const fixedProblems = (rs: Result[]) => rs.filter((r) => r.status === "pass" && r.was_problem).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
