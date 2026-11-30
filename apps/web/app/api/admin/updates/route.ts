import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { crossSite } from "@/lib/sameOrigin";
import { runBackup, verifyStored } from "@/lib/backup/run";
import { backupLabel, releasePlan } from "@/lib/release/plan";
import { runUpdate } from "@/lib/release/flow";
import { listProduction, promote, rollback, vercelConfig } from "@/lib/release/vercel";
import { pruneUpdateBackups, releaseStatus } from "@/lib/release/status";

/**
 * Master control → Updates (2026-11-30). POST { op } — master only (401 / 403), this site's own pages only (crossSite).
 *   status                → ReleaseStatus
 *   update  { to }        → back the data up (a manual backup labelled "Before update · from → to"), check it, and only then
 *                           put the staged version live (Vercel promote). A failed or unchecked backup stops it: nothing
 *                           goes live without its backup.
 *   revert  { to }        → put the previous version back live for every device (Vercel rollback). The data is not touched;
 *                           the before-update backup stays in Data for a restore by hand if the update changed data badly.
 *   cleanup               → delete before-update backups past their 7 days
 * `to` must be the version the server itself picks (the staged one / the previous one) — never trusted from the browser.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  if (crossSite(req)) return bad("Not allowed.", 403);
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return bad("Sign in as Master control.", 401);
  const { data: isMaster } = await db.rpc("is_master");
  if (!isMaster) return bad("Master control only.", 403);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return bad("Bad request."); }
  const op = String(body.op ?? ""), to = typeof body.to === "string" ? body.to : "";

  try {
    if (op === "status") return NextResponse.json(await releaseStatus(db));
    if (op === "cleanup") return NextResponse.json({ ok: true, deleted: await pruneUpdateBackups(db) });

    const cfg = vercelConfig();
    if (!cfg) return bad("Updates are not connected to Vercel yet — run scripts/release.mjs --setup once.", 503);
    const plan = releasePlan(await listProduction(cfg), process.env.VERCEL_DEPLOYMENT_ID ?? null);

    if (op === "update") {
      if (!plan.staged || plan.staged.id !== to) return bad("That version is no longer waiting — refresh the page.", 409);
      const { data: s, error } = await db.rpc("data_settings_get");
      if (error || !s) return bad(error?.message ?? "The backup settings could not be read.", 500);
      const staged = plan.staged;
      // back up → check → only then live → tidy (lib/release/flow.ts, tested: nothing goes live without its backup)
      const r = await runUpdate({
        backup: () => runBackup(db, { kind: "manual", label: backupLabel(plan.live, staged), includeFiles: s.include_files, filesCapMb: s.files_cap_mb }),
        verify: (id) => verifyStored(db, id),
        promote: () => promote(cfg, staged.id),
        prune: () => pruneUpdateBackups(db),
      });
      return r.ok ? NextResponse.json({ ...r, live: staged }) : bad(r.error, 500);
    }

    if (op === "revert") {
      if (!plan.previous || plan.previous.id !== to) return bad("That version can no longer be gone back to — refresh the page.", 409);
      await rollback(cfg, plan.previous.id, `Reverted from DineFlow Master control by ${user.email ?? "the master"}`);
      return NextResponse.json({ ok: true, live: plan.previous });
    }
    return bad("Unknown operation.");
  } catch (e) {
    return bad((e as Error).message, 500);
  }
}
