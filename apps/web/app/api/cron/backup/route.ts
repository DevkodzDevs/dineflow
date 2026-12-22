import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runBackup, verifyStored, pruneBackups, offsiteCopy, secrets } from "@/lib/backup/run";
import { wakeBox, type BoxServer } from "@/lib/backup/cloudbox";

/**
 * The nightly backup (0172) — vercel.json runs it at 20:30 UTC (02:00 IST). Vercel Cron sends `Authorization: Bearer
 * <CRON_SECRET>`; any other scheduler may call it with ?key=<CRON_SECRET>. It fails closed: with CRON_SECRET unset it is
 * refused, and with no SUPABASE_SERVICE_ROLE_KEY it cannot read (there is no sign-in at 2 am). Then: back up, check it,
 * keep the newest N, copy off-site if that is on, and run the clean-up rules switched on in Master control → Data.
 *
 * 0230 — after the cloud's part, whatever its result, every Cloud Box (an InstaBox machine running the data node) that has its
 * nightly on, is not paused, has a machine id and is not online gets ONE wake: no retry, never a Start (a box paused or stopped
 * by hand stays that way), and the result is saved for the page and the Advisor. The node on the box is set to TZ=UTC and
 * DINEFLOW_NIGHTLY_HOUR=20, and it runs its own nightly on the first poll once its clock is past that hour
 * (dineflow-data-node.mjs: `now.getHours() >= cfg.nightlyHour`); this run is at 20:30 UTC, so a wake now is what starts it.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

type Part = { status: number; body: Record<string, unknown> };
const part = (body: Record<string, unknown>, status = 200): Part => ({ status, body });

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set on the server, so the nightly backup is off." }, { status: 503 });
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "") || new URL(req.url).searchParams.get("key") || "";
  if (!same(given, secret)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL; const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set on the server, so the nightly backup cannot read." }, { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // the cloud's part, then the boxes' — a throw in the first still lets the boxes be woken, and is then rethrown
  let cloud: Part; let thrown: unknown = null;
  try { cloud = await cloudNightly(db); } catch (e) { thrown = e; cloud = part({}, 500); }
  const cloudbox = await wakeBoxes(db);
  if (thrown) throw thrown;
  return NextResponse.json({ ...cloud.body, cloudbox }, { status: cloud.status });
}

async function cloudNightly(db: SupabaseClient): Promise<Part> {
  const { data: s, error } = await db.rpc("data_settings_get");
  if (error || !s) return part({ error: error?.message ?? "The backup settings could not be read — apply migration 0172." }, 500);
  if (!s.nightly) return part({ skipped: "The nightly backup is switched off in Master control → Data." });

  /* Up to three tries (2026-12-19, A-to-Z test F3b): on 2026-12-18 one slow minute on the database — "canceling statement due to
     statement timeout" — lost the night's copy, and every night before had taken 19–29 s. A try that fails stays in Records as
     failed; the waits (30 s, then 60 s) and the 150 s budget keep the three inside the route's 300 s. */
  const t0 = Date.now(); const run = () => runBackup(db, { kind: "nightly", includeFiles: s.include_files, filesCapMb: s.files_cap_mb });
  let r = await run(); let tries = 1;
  while (!r.ok && tries < 3 && Date.now() - t0 < 150_000) { await new Promise((ok) => setTimeout(ok, 30_000 * tries)); r = await run(); tries++; }
  if (!r.ok) return part({ ...r, tries }, 500);
  const checked = await verifyStored(db, r.id);
  const pruned = await pruneBackups(db, s.keep_count).catch(() => 0);
  const offsite = s.offsite_on ? await offsiteCopy(db, r.id) : null;

  const rules = Object.entries((s.cleanup ?? {}) as Record<string, { on?: boolean; days?: number }>).filter(([, v]) => v?.on);
  let cleanup: unknown = null;
  if (rules.length) {
    const { data } = await db.rpc("data_cleanup", { p_days: Object.fromEntries(rules.map(([k, v]) => [k, v.days ?? null])), p_apply: true, p_only: rules.map(([k]) => k) });
    cleanup = data;
  }
  return part({ ok: true, id: r.id, size: r.size, rows: r.rows, ms: r.ms, tries, checked, pruned, offsite, cleanup });
}

/** One wake for each Cloud Box that is due one. Never throws: the cloud's nightly has already run, and a box is a bonus copy. */
async function wakeBoxes(db: SupabaseClient): Promise<{ id: string; name: string; wake: string; state: string }[]> {
  const out: { id: string; name: string; wake: string; state: string }[] = [];
  try {
    const { data } = await db.rpc("data_servers_get");
    const due = ((data ?? []) as BoxServer[]).filter((x) => x.kind === "instabox" && x.nightly && !x.paused && x.box_machine_id && !x.online);
    if (!due.length) return out;
    const key = (await secrets(db)).instabox_api_key;
    for (const b of due) {
      if (!key) { out.push({ id: b.id, name: b.name, wake: "no_key", state: "unknown" }); continue; }
      try { const w = await wakeBox(db, key, b, { log: true }); out.push({ id: b.id, name: b.name, wake: w.wake?.wake ?? "error", state: w.view.state }); }
      catch { out.push({ id: b.id, name: b.name, wake: "error", state: "unknown" }); }
    }
  } catch { /* the servers could not be read — the next night tries again */ }
  return out;
}
