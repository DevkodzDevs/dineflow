import { describe, expect, it } from "vitest";
import { backupLabel, releasePlan, shortId, type Deployment } from "./plan";
import { isBeforeUpdate, toPrune, type BackupRow } from "@/lib/backup/plan";

const now = Date.UTC(2026, 10, 30, 12);
const DAY = 86400000;
const dep = (uid: string, daysAgo: number, sub: "STAGED" | "PROMOTED" | null = "PROMOTED", extra: Partial<Deployment> = {}): Deployment =>
  ({ uid, url: `${uid}.vercel.app`, createdAt: now - daysAgo * DAY, readyState: "READY", readySubstate: sub, target: "production", isRollbackCandidate: sub !== "STAGED", ...extra });

describe("Master control → Updates: which version is live, staged, and what Revert goes back to", () => {
  const list = [dep("dpl_new", 0.1, "STAGED"), dep("dpl_live", 1), dep("dpl_prev", 2), dep("dpl_old", 3), dep("dpl_ancient", 9), dep("dpl_err", 0.05, null, { readyState: "ERROR" })];

  it("the live one is the deployment answering (VERCEL_DEPLOYMENT_ID); the staged one is newer and never live; Revert goes to the one before", () => {
    const p = releasePlan(list, "dpl_live", now);
    expect(p.live?.id).toBe("dpl_live");
    expect(p.staged?.id).toBe("dpl_new");
    expect(p.previous?.id).toBe("dpl_prev");
  });
  it("only READY deployments count — a failed build is never offered", () => {
    expect(releasePlan(list, "dpl_live", now).history.map((v) => v.id)).not.toContain("dpl_err");
  });
  it("nothing older than 7 days is shown or offered (the owner's 7-day rule), but the live one always is", () => {
    const p = releasePlan(list, "dpl_live", now);
    expect(p.history.map((v) => v.id)).toEqual(["dpl_new", "dpl_live", "dpl_prev", "dpl_old"]);
    const q = releasePlan([dep("dpl_live", 10), dep("dpl_prev", 12)], "dpl_live", now);
    expect(q.history.map((v) => v.id)).toEqual(["dpl_live"]);
    expect(q.previous).toBeNull();
  });
  it("after a Revert the older one answers: the newer becomes the one to go back to, and no staged version is offered", () => {
    const p = releasePlan([dep("dpl_b", 1), dep("dpl_a", 2)], "dpl_a", now);
    expect(p.live?.id).toBe("dpl_a");
    expect(p.staged).toBeNull();
    expect(p.previous).toBeNull();   // a rollback goes back, never forward — going forward again is a new update
    expect(p.history.find((v) => v.id === "dpl_b")?.state).toBe("earlier");
  });
  it("without VERCEL_DEPLOYMENT_ID (a dev server) the newest that has been live is taken as live", () => {
    expect(releasePlan(list, null, now).live?.id).toBe("dpl_live");
  });
  it("a staged version older than the live one is not offered as an update", () => {
    expect(releasePlan([dep("dpl_live", 1), dep("dpl_stale", 2, "STAGED")], "dpl_live", now).staged).toBeNull();
  });
  it("a deployment Vercel marks as not a rollback candidate is not offered for Revert", () => {
    expect(releasePlan([dep("dpl_live", 1), dep("dpl_prev", 2, "PROMOTED", { isRollbackCandidate: false })], "dpl_live", now).previous).toBeNull();
  });
  it("a version's title is its commit's first line, else a short id", () => {
    const p = releasePlan([dep("dpl_abcdefghij", 0, "PROMOTED", { meta: { githubCommitMessage: "Fix the till\n\nbody", githubCommitSha: "abc123" } }), dep("dpl_zyxwvutsr", 1)], "dpl_abcdefghij", now);
    expect(p.live?.title).toBe("Fix the till");
    expect(p.live?.sha).toBe("abc123");
    expect(p.history[1].title).toBe("Version zyxwvut");
    expect(shortId("dpl_abcdefghij")).toBe("abcdefg");
  });
});

describe("the backup taken before an update: its label, and 7 days then gone", () => {
  const live = releasePlan([dep("dpl_new1234", 0, "STAGED"), dep("dpl_live567", 1)], "dpl_live567", now);
  it("is labelled so the 7-day rule finds it", () => {
    const label = backupLabel(live.live, live.staged!);
    expect(label).toBe("Before update · live567 → new1234");
    expect(isBeforeUpdate({ kind: "manual", label })).toBe(true);
    expect(isBeforeUpdate({ kind: "nightly", label })).toBe(false);
    expect(isBeforeUpdate({ kind: "manual", label: "My backup" })).toBe(false);
  });
  const row = (id: string, daysAgo: number, kind: BackupRow["kind"], label: string | null = null, status: BackupRow["status"] = "done"): BackupRow =>
    ({ id, kind, status, started_at: new Date(now - daysAgo * DAY).toISOString(), file_path: `${id}.gz`, label });
  it("is deleted after 7 days, kept before", () => {
    const rows = [row("u8", 8, "manual", "Before update · a → b"), row("u6", 6, "manual", "Before update · b → c"), row("n0", 0, "nightly")];
    expect(toPrune(rows, 14, new Date(now)).map((r) => r.id)).toEqual(["u8"]);
  });
  it("is not one of the newest-N kept — it neither pushes a nightly out nor is pushed out early", () => {
    const rows = [row("u1", 1, "manual", "Before update · a → b"), row("n0", 0, "nightly"), row("n1", 0.5, "nightly"), row("n2", 2, "nightly")];
    const gone = toPrune(rows, 2, new Date(now)).map((r) => r.id);
    expect(gone).toEqual(["n2"]);   // two nightlies kept; the before-update one is not counted and not gone (1 day old)
  });
});
