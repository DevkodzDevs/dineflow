"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpCircle, CheckCircle2, CloudUpload, DatabaseBackup, History, PlugZap, RotateCcw, ShieldCheck, Undo2 } from "lucide-react";
import { Button, ask, cn } from "@/components/ui";
import { fmtBytes } from "@/lib/backup/bytes";
import type { ReleaseStatus } from "@/lib/release/status";
import type { Version } from "@/lib/release/plan";

/** Master control → Updates (2026-11-30). The page's data comes from lib/release/status; every action is api/admin/updates. */
const when = (t: number | string) => new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const short = (id: string) => id.replace(/^dpl_/, "").slice(0, 7);

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch("/api/admin/updates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "No answer." }));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? "Something went wrong.");
  return j as T;
}

function Ver({ v, tone, tag }: { v: Version; tone: "tint" | "orange" | "blue"; tag: string }) {
  return (
    <div className="flex items-start gap-3 min-w-0">
      <span className={cn("h-11 w-11 rounded-[14px] grid place-items-center shrink-0", tone === "tint" ? "bg-[var(--color-green-2)] text-[var(--color-tint)]" : tone === "orange" ? "bg-[var(--color-orange-2)] text-[var(--color-orange)]" : "bg-[var(--color-blue-2)] text-[var(--color-blue)]")}>
        {tone === "tint" ? <CheckCircle2 size={20} /> : tone === "orange" ? <ArrowUpCircle size={20} /> : <Undo2 size={20} />}
      </span>
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-[.12em] text-[var(--color-label-2)]">{tag}</div>
        <div className="font-semibold text-[16px] leading-snug break-words">{v.title}</div>
        <div className="text-[12.5px] text-[var(--color-label-2)] mt-0.5 num">{when(v.at)} · {short(v.id)}{v.sha ? ` · ${v.sha.slice(0, 7)}` : ""}</div>
      </div>
    </div>
  );
}

export function UpdatesClient({ initial }: { initial: ReleaseStatus }) {
  /* what happened, said on the page — Master control has no ToastProvider (only the app's layout mounts one), so a toast here
     was silence: "Updated", "Reverted" and every refusal went unseen (caught by upd84.mjs, 2026-11-30) */
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const toast = (text: string, kind?: "err") => setNote({ ok: kind !== "err", text });
  const [st, setSt] = useState(initial);
  const [busy, setBusy] = useState<null | "update" | "revert">(null);
  const [step, setStep] = useState<string>("");
  const refresh = async () => { try { setSt(await post<ReleaseStatus>({ op: "status" })); } catch { /* keep what is shown */ } };
  // the 7-day rule also runs here, so it holds even before the nightly job is switched on (A3)
  useEffect(() => { void post<{ deleted: number }>({ op: "cleanup" }).then((r) => { if (r.deleted) void refresh(); }).catch(() => {}); }, []);

  const plan = st.plan;
  const update = async () => {
    if (!plan?.staged) return;
    if (!(await ask({ title: "Update every device?", body: `DineFlow first backs up all the data and checks the backup. Only then does “${plan.staged.title}” go live — every open app then shows Update available.`, ok: "Back up and update", tone: "go", icon: "check" }))) return;
    setNote(null); setBusy("update"); setStep("Backing up the data…");
    const t = setTimeout(() => setStep("Checking the backup, then updating…"), 9000);
    try {
      const r = await post<{ backup: { size: number; rows: number } }>({ op: "update", to: plan.staged.id });
      toast(`Updated · backup ${fmtBytes(r.backup.size)}, ${r.backup.rows.toLocaleString("en-IN")} rows`);
    } catch (e) { toast((e as Error).message, "err"); }
    clearTimeout(t); setBusy(null); setStep(""); await refresh();
  };
  const revert = async () => {
    if (!plan?.previous) return;
    if (!(await ask({ title: "Go back for every device?", body: `The live site returns to “${plan.previous.title}”. The data stays as it is — if the update changed data badly, restore its backup in Data.`, ok: "Revert", tone: "danger", icon: "alert" }))) return;
    setNote(null); setBusy("revert"); setStep("Going back…");
    try { await post({ op: "revert", to: plan.previous.id }); toast("Reverted — every device is back on the previous version"); }
    catch (e) { toast((e as Error).message, "err"); }
    setBusy(null); setStep(""); await refresh();
  };

  if (!st.connected) return (
    <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" data-updates="off">
      <section className="card p-6">
        <div className="flex items-center gap-3"><span className="h-11 w-11 rounded-[14px] grid place-items-center bg-[var(--color-orange-2)] text-[var(--color-orange)]"><PlugZap size={20} /></span>
          <div><h2 className="text-xl">Connect to Vercel</h2><p className="text-sm text-[var(--color-label-2)]">Once, then Updates works by itself</p></div></div>
        <ol className="mt-5 space-y-3 text-[14px] leading-relaxed list-decimal pl-5">
          <li>Vercel → <b>Account Settings → Tokens</b> → <b>Create</b> — scope: the DineFlow team, no expiry or a long one.</li>
          <li>On this computer, in the DineFlow folder: <code className="px-1.5 py-0.5 rounded bg-[var(--color-fill)]">node scripts/release.mjs --setup</code> — paste the token when it asks. Never paste it in a chat.</li>
          <li>Send the next version with <code className="px-1.5 py-0.5 rounded bg-[var(--color-fill)]">node scripts/release.mjs</code> — it waits here until you press Update now.</li>
        </ol>
      </section>
      <HowItWorks keep={st.keepDays} />
      <Backups st={st} />
    </div>
  );

  return (
    <div className="mt-6 space-y-4" data-updates="on">
      {note && <div className={cn("rounded-2xl px-4 py-3 text-sm flex items-start gap-2", note.ok ? "bg-[var(--color-green-2)] text-[var(--color-tint)]" : "bg-[var(--color-red-2)] text-[var(--color-red)]")} role={note.ok ? "status" : "alert"} data-updates-note={note.ok ? "ok" : "err"}>
        {note.ok ? <CheckCircle2 size={16} className="shrink-0 mt-0.5" /> : <PlugZap size={16} className="shrink-0 mt-0.5" />}<span className="flex-1">{note.text}</span>
        <button type="button" className="shrink-0 underline text-[12.5px] min-h-11 -my-3 px-1" onClick={() => setNote(null)}>Close</button></div>}
      {st.error && <div className="rounded-2xl bg-[var(--color-red-2)] text-[var(--color-red)] px-4 py-3 text-sm" role="alert" data-updates-error>{st.error}</div>}
      {busy && <div className="rounded-2xl bg-[var(--color-fill)] px-4 py-3 text-sm flex items-center gap-2" data-updates-busy><RotateCcw size={15} className="animate-spin" /> {step}</div>}
      {st.job && st.job.jobStatus && st.job.jobStatus !== "succeeded" && st.job.jobStatus !== "skipped" &&
        <div className="rounded-2xl bg-[var(--color-orange-2)] px-4 py-3 text-sm" data-updates-job>Vercel is still {st.job.type === "rollback" ? "going back" : "updating"} ({st.job.jobStatus}) — <button className="underline" onClick={() => void refresh()}>check again</button></div>}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-5 flex flex-col gap-4" data-updates-live>
          {plan?.live ? <Ver v={plan.live} tone="tint" tag="Live now · every device" /> : <p className="text-sm text-[var(--color-label-2)]">No live version found.</p>}
          {!st.onVercel && <p className="text-[12.5px] text-[var(--color-label-2)]">This server is not Vercel, so the newest live version is shown.</p>}
        </section>
        <section className="card p-5 flex flex-col gap-4" data-updates-staged>
          {plan?.staged ? <>
            <Ver v={plan.staged} tone="orange" tag="Ready · waiting for you" />
            <Button onClick={() => void update()} loading={busy === "update"} disabled={!!busy} className="mt-auto" data-updates-go><DatabaseBackup size={16} /> Back up and update</Button>
          </> : <div className="flex items-start gap-3"><span className="h-11 w-11 rounded-[14px] grid place-items-center bg-[var(--color-fill)] text-[var(--color-label-2)] shrink-0"><CloudUpload size={20} /></span>
            <div><div className="font-semibold">No new version waiting</div><p className="text-[13px] text-[var(--color-label-2)] mt-0.5">Send one with <code>node scripts/release.mjs</code></p></div></div>}
        </section>
        <section className="card p-5 flex flex-col gap-4" data-updates-revert>
          {plan?.previous ? <>
            <Ver v={plan.previous} tone="blue" tag="Previous · go back to" />
            <Button variant="gray" onClick={() => void revert()} loading={busy === "revert"} disabled={!!busy} className="mt-auto" data-updates-revert-go><Undo2 size={16} /> Revert to this version</Button>
          </> : <div className="flex items-start gap-3"><span className="h-11 w-11 rounded-[14px] grid place-items-center bg-[var(--color-fill)] text-[var(--color-label-2)] shrink-0"><Undo2 size={20} /></span>
            <div><div className="font-semibold">Nothing to go back to</div><p className="text-[13px] text-[var(--color-label-2)] mt-0.5">Versions older than {st.keepDays} days are not kept</p></div></div>}
        </section>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5" data-updates-history>
          <h3 className="flex items-center gap-2 text-lg"><History size={17} /> The last {st.keepDays} days</h3>
          <ul className="mt-3 divide-y divide-[var(--color-separator)]">
            {(plan?.history ?? []).map((v) => (
              <li key={v.id} className="py-2.5 flex items-center gap-3 min-w-0">
                <span className={cn("text-[11px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full shrink-0", v.state === "live" ? "bg-[var(--color-green-2)] text-[var(--color-tint)]" : v.state === "staged" ? "bg-[var(--color-orange-2)] text-[var(--color-orange)]" : "bg-[var(--color-fill)] text-[var(--color-label-2)]")}>{v.state === "live" ? "Live" : v.state === "staged" ? "Waiting" : "Earlier"}</span>
                <span className="min-w-0 flex-1 truncate text-[14px]">{v.title}</span>
                <span className="text-[12.5px] text-[var(--color-label-2)] num shrink-0">{when(v.at)}</span>
              </li>))}
            {!(plan?.history ?? []).length && <li className="py-3 text-sm text-[var(--color-label-2)]">No versions in the last {st.keepDays} days.</li>}
          </ul>
        </section>
        <Backups st={st} />
      </div>
      <HowItWorks keep={st.keepDays} />
    </div>
  );
}

function Backups({ st }: { st: ReleaseStatus }) {
  return (
    <section className="card p-5" data-updates-backups>
      <h3 className="flex items-center gap-2 text-lg"><DatabaseBackup size={17} /> Backups before updates</h3>
      <p className="text-[13px] text-[var(--color-label-2)] mt-1">Kept {st.keepDays} days, then deleted by themselves · restore one in <Link href="/admin/data" className="underline">Data</Link></p>
      <ul className="mt-3 divide-y divide-[var(--color-separator)]">
        {st.backups.map((b) => (
          <li key={b.id} className="py-2.5 flex items-center gap-3 min-w-0" data-update-backup={b.status}>
            {b.verified ? <ShieldCheck size={16} className="text-[var(--color-tint)] shrink-0" aria-label="Checked" /> : <DatabaseBackup size={16} className="text-[var(--color-label-2)] shrink-0" />}
            <span className="min-w-0 flex-1"><span className="block truncate text-[14px]">{b.label}</span><span className="block text-[12px] text-[var(--color-label-2)] num">{when(b.at)}{b.bytes ? ` · ${fmtBytes(b.bytes)}` : ""} · deleted {when(b.expires)}</span></span>
          </li>))}
        {!st.backups.length && <li className="py-3 text-sm text-[var(--color-label-2)]">None yet — one is taken before every update.</li>}
      </ul>
    </section>
  );
}

function HowItWorks({ keep }: { keep: number }) {
  return (
    <section className="card p-5" data-updates-how>
      <h3 className="text-lg">How it works</h3>
      <ul className="mt-3 space-y-2 text-[13.5px] leading-relaxed text-[var(--color-label-2)]">
        <li><b className="text-[var(--color-label)]">A new version waits.</b> scripts/release.mjs sends it to Vercel without putting it live.</li>
        <li><b className="text-[var(--color-label)]">Update backs up first.</b> All the data is backed up and checked; only then does the new version go live — for every device at once. Each open app shows <i>Update available</i>, and staff tap Update or Later.</li>
        <li><b className="text-[var(--color-label)]">Revert goes back.</b> The previous version is live again for every device in seconds. Data is not changed by a revert.</li>
        <li><b className="text-[var(--color-label)]">{keep} days.</b> Backups taken before updates, and the versions offered to go back to, are kept {keep} days.</li>
      </ul>
    </section>
  );
}
