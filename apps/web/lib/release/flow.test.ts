import { describe, expect, it } from "vitest";
import { runUpdate, type UpdateSteps } from "./flow";

const steps = (over: Partial<UpdateSteps> = {}) => {
  const calls: string[] = [];
  const s: UpdateSteps = {
    backup: async () => { calls.push("backup"); return { ok: true, id: "b1", size: 1000, rows: 50 }; },
    verify: async () => { calls.push("verify"); return { ok: true, note: "all as written" }; },
    promote: async () => { calls.push("promote"); },
    prune: async () => { calls.push("prune"); return 2; },
    ...over,
  };
  return { s, calls };
};

describe("Update now: nothing goes live without its backup (2026-11-30)", () => {
  it("backs up, checks the backup, then puts the version live, then tidies — in that order", async () => {
    const { s, calls } = steps();
    const r = await runUpdate(s);
    expect(calls).toEqual(["backup", "verify", "promote", "prune"]);
    expect(r).toEqual({ ok: true, backup: { id: "b1", size: 1000, rows: 50, note: "all as written" }, deleted: 2 });
  });
  it("a failed backup stops it: nothing is put live", async () => {
    const { s, calls } = steps({ backup: async () => ({ ok: false, error: "disk full" }) });
    const r = await runUpdate(s);
    expect(r).toMatchObject({ ok: false, stage: "backup" });
    expect(calls).not.toContain("promote");
  });
  it("a backup that throws stops it too", async () => {
    const { s, calls } = steps({ backup: async () => { throw new Error("timeout"); } });
    expect(await runUpdate(s)).toMatchObject({ ok: false, stage: "backup" });
    expect(calls).not.toContain("promote");
  });
  it("a backup that cannot be checked stops it: nothing is put live", async () => {
    const { s, calls } = steps({ verify: async () => ({ ok: false, note: "the file has changed" }) });
    expect(await runUpdate(s)).toMatchObject({ ok: false, stage: "verify" });
    expect(calls).toEqual(["backup"]);
  });
  it("if Vercel refuses, it says the data is backed up and nothing went live", async () => {
    const { s } = steps({ promote: async () => { throw new Error("409 a job is running"); } });
    const r = await runUpdate(s);
    expect(r).toMatchObject({ ok: false, stage: "promote" });
    expect(!r.ok && r.error).toMatch(/backed up/);
  });
  it("a failed tidy-up never fails the update", async () => {
    const { s } = steps({ prune: async () => { throw new Error("storage"); } });
    expect(await runUpdate(s)).toMatchObject({ ok: true, deleted: 0 });
  });
});
