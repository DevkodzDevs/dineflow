import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { releasePlan, type ReleasePlan } from "./plan";
import { lastJob, listProduction, vercelConfig, type AliasJob } from "./vercel";
import { BEFORE_UPDATE, isBeforeUpdate, toPrune, UPDATE_KEEP_DAYS, type BackupRow } from "@/lib/backup/plan";
import { deleteBackups } from "@/lib/backup/run";

/** What Master control → Updates shows (2026-11-30). `db` is the master's own sign-in (data_backups is master-only). */
export type UpdateBackup = { id: string; label: string; at: string; status: string; bytes: number | null; verified: boolean | null; expires: string };
export type ReleaseStatus = {
  connected: boolean; error: string | null;
  plan: ReleasePlan | null; job: AliasJob;
  /** true on Vercel (VERCEL_DEPLOYMENT_ID says which version answers); false on a dev server */
  onVercel: boolean;
  backups: UpdateBackup[]; keepDays: number;
};

export async function updateBackups(db: SupabaseClient): Promise<UpdateBackup[]> {
  const { data } = await db.from("data_backups").select("id, kind, label, started_at, status, size_bytes, verify_ok")
    .eq("kind", "manual").like("label", `${BEFORE_UPDATE}%`).order("started_at", { ascending: false }).limit(20);
  return ((data ?? []) as { id: string; kind: string; label: string; started_at: string; status: string; size_bytes: number | null; verify_ok: boolean | null }[])
    .map((b) => ({ id: b.id, label: b.label, at: b.started_at, status: b.status, bytes: b.size_bytes, verified: b.verify_ok,
      expires: new Date(new Date(b.started_at).getTime() + UPDATE_KEEP_DAYS * 86400000).toISOString() }));
}

/** Delete the before-update backups past their 7 days (the file, then the row). Leaves every other backup alone. */
export async function pruneUpdateBackups(db: SupabaseClient, now = new Date()): Promise<number> {
  const { data } = await db.from("data_backups").select("id, kind, status, started_at, file_path, label").eq("kind", "manual").like("label", `${BEFORE_UPDATE}%`).limit(200);
  const gone = toPrune((data ?? []) as BackupRow[], 1_000_000, now).filter(isBeforeUpdate);
  return gone.length ? deleteBackups(db, gone.map((g) => g.id), gone) : 0;
}

export async function releaseStatus(db: SupabaseClient): Promise<ReleaseStatus> {
  const cfg = vercelConfig();
  const onVercel = !!process.env.VERCEL_DEPLOYMENT_ID;
  const backups = await updateBackups(db).catch(() => [] as UpdateBackup[]);
  if (!cfg) return { connected: false, error: null, plan: null, job: null, onVercel, backups, keepDays: UPDATE_KEEP_DAYS };
  try {
    const [deps, job] = await Promise.all([listProduction(cfg), lastJob(cfg).catch(() => null)]);
    return { connected: true, error: null, plan: releasePlan(deps, process.env.VERCEL_DEPLOYMENT_ID ?? null), job, onVercel, backups, keepDays: UPDATE_KEEP_DAYS };
  } catch (e) {
    return { connected: true, error: (e as Error).message, plan: null, job: null, onVercel, backups, keepDays: UPDATE_KEEP_DAYS };
  }
}
