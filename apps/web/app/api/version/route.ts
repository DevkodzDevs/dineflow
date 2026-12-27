import { availableDownloads } from "@/lib/installers";
import { later, sweepSecurity } from "@/lib/pushEvents";
import { sweepOwner } from "@/lib/ownerAlert";
import type { UpdateNote, VersionInfo } from "@/lib/appUpdate";

/**
 * Which build is serving now, what changed, and the newest app files (2026-11-27 — "Update available",
 * components/shell/UpdateNotice.tsx). An open screen asks every few minutes; a `build` different from its own means a
 * new version is live. `updates` are Master control's notes (0197 `app_updates`, read as anyone — the same words every
 * client sees), kept 30 s here; the app files come from availableDownloads (60 s). Never cached by the browser or the CDN:
 * the answer must be the build that is really serving.
 */
export const dynamic = "force-dynamic";

let kept: { at: number; rows: UpdateNote[] } | null = null;
async function updates(): Promise<UpdateNote[]> {
  if (kept && Date.now() - kept.at < 30_000) return kept.rows;
  const sb = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, ""), key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let rows: UpdateNote[] = [];
  if (sb && key) {
    try {
      const r = await fetch(`${sb}/rest/v1/app_updates?select=id,title,notes,published_at&order=published_at.desc&limit=20`,
        { headers: { apikey: key, authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(4000) });
      if (r.ok) rows = ((await r.json()) as { id: string; title: string; notes: string; published_at: string }[])
        .map((u) => ({ id: u.id, title: u.title, notes: u.notes, at: u.published_at }));
    } catch { /* no notes is not an error: the banner still says a new version is ready */ }
  }
  kept = { at: Date.now(), rows };
  return rows;
}

export async function GET(req: Request) {
  /* ?build=1 — only "which build answers now", asked before every background refresh of a live screen (lib/buildGate.ts):
     no notes, no app files, no database. The service worker never caches /api/ (sw.js). */
  if (new URL(req.url).searchParams.get("build") === "1")
    return Response.json({ build: process.env.NEXT_PUBLIC_BUILD_ID ?? "" }, { headers: { "cache-control": "no-store" } });
  /* Web Push (2026-12-17): the Security Guard writes its alerts in the database, with no server step to push from — every open
     screen asks here every 5 minutes, so this is where a closed app's alert is picked up (once a minute at most per instance; the
     inbox refuses a second line for the same alert). Off, and free, when Web Push is not configured. */
  // 0258: first whoever has Owner alert (a push, else an email), then the rest
  later(async () => { await sweepOwner(); await sweepSecurity(); });
  const [notes, files] = await Promise.all([updates(), availableDownloads().catch(() => null)]);
  const app = (d: { version: string | null; url: string; file: string; notes?: string | null } | null | undefined) =>
    d ? { version: d.version, url: d.url, file: d.file, notes: d.notes ?? null } : null;
  const body: VersionInfo = {
    build: process.env.NEXT_PUBLIC_BUILD_ID ?? "",
    builtAt: process.env.NEXT_PUBLIC_BUILT_AT ?? "",
    updates: notes,
    apps: {
      android: app(files?.android), windows: app(files?.windows),
      msstore: files?.msstore ? { url: files.msstore.url, file: files.msstore.file } : null,
    },
  };
  return Response.json(body, { headers: { "cache-control": "no-store, max-age=0" } });
}
