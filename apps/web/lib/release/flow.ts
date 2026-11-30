/**
 * The order of Update now (2026-11-30), kept apart so it is tested (flow.test.ts): back up → check the backup → only then
 * put the new version live → tidy the old before-update backups. A backup that fails, or that cannot be checked, stops it
 * before anything goes live — the owner's rule: "before it updates, the current version is backed up".
 */
export type Backup = { ok: true; id: string; size: number; rows: number } | { ok: false; error: string };
export type UpdateSteps = {
  backup: () => Promise<Backup>;
  verify: (id: string) => Promise<{ ok: boolean; note: string }>;
  promote: () => Promise<unknown>;
  prune: () => Promise<number>;
};
export type UpdateResult = { ok: true; backup: { id: string; size: number; rows: number; note: string }; deleted: number } | { ok: false; error: string; stage: "backup" | "verify" | "promote" };

export async function runUpdate(steps: UpdateSteps): Promise<UpdateResult> {
  const b = await steps.backup().catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (!b.ok) return { ok: false, stage: "backup", error: `The backup failed, so nothing was updated: ${b.error}` };
  const v = await steps.verify(b.id).catch((e: Error) => ({ ok: false, note: e.message }));
  if (!v.ok) return { ok: false, stage: "verify", error: `The backup could not be checked, so nothing was updated: ${v.note}` };
  try { await steps.promote(); } catch (e) { return { ok: false, stage: "promote", error: `The data is backed up, but Vercel did not put the new version live: ${(e as Error).message}` }; }
  const deleted = await steps.prune().catch(() => 0);
  return { ok: true, backup: { id: b.id, size: b.size, rows: b.rows, note: v.note }, deleted };
}
