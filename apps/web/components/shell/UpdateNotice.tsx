"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpCircle, Check, Download, Loader2, Sparkles, X, WifiOff } from "lucide-react";
import { Sheet, cn } from "@/components/ui";
import { useOffline } from "@/lib/offline/OfflineProvider";
import { flush } from "@/lib/offline/sync";
import {
  appUpdate, changeLines, notesSince, shellOf, siteUpdate, SHELL_KEY, UPDATED_KEY,
  type UpdateNote, type VersionInfo,
} from "@/lib/appUpdate";

/**
 * "Update available" (2026-11-27 — the owner: "after we change something, an app that is already installed must show
 * update available; the client taps Update, sees what changed, and it updates properly"). Mounted under the top bar in
 * the app (app/(app)/layout.tsx) and in Master control (app/admin/layout.tsx).
 *
 *  - **A new site build** (/api/version's `build` ≠ this screen's NEXT_PUBLIC_BUILD_ID): "New version ready" → What's
 *    new (Master control's notes since this screen's build, 0197) → **Update**: sends the offline outbox (what cannot go
 *    stays in IndexedDB and goes after), fetches the new service worker, then reloads onto the new build. The next page
 *    says "Updated" with the same notes, once.
 *  - **A newer Windows or Android app file** (App files, compared with the app's own version — lib/appUpdate.ts):
 *    "New Windows app 1.2.0" → What's new (that file's notes) → Download, and how it installs over the old one.
 *
 * Asks 10 s after a screen opens, every 5 minutes, when the screen comes back to the front, and when the line returns.
 * "Later" hides that version for this visit. Hooks: [data-update-banner=site|app|updated], [data-update-whatsnew],
 * [data-update-now], [data-update-later], [data-update-sheet], [data-update-step], [data-update-download].
 */

const MINE = process.env.NEXT_PUBLIC_BUILD_ID ?? "";
const MINE_AT = process.env.NEXT_PUBLIC_BUILT_AT ?? "";
const EVERY = 5 * 60_000;
const LATER = "df-update-later";

type Step = "idle" | "save" | "get" | "restart";
type Updated = { from: string; fromAt: string; at: number };

const read = (s: Storage | undefined, k: string) => { try { return s?.getItem(k) ?? null; } catch { return null; } };
const write = (s: Storage | undefined, k: string, v: string | null) => { try { if (v === null) s?.removeItem(k); else s?.setItem(k, v); } catch { /* private mode */ } };
const when = (iso: string) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : ""; };
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** The new service worker, fetched and in charge — or as far as it gets in `ms`. It skips waiting by itself (sw.js). */
async function freshWorker(ms: number) {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  if (!reg) return;
  await Promise.race([reg.update().catch(() => {}), sleep(ms)]);
  const w = reg.installing ?? reg.waiting;
  if (!w || w.state === "activated") return;
  await Promise.race([new Promise<void>((ok) => w.addEventListener("statechange", () => { if (w.state === "activated" || w.state === "redundant") ok(); })), sleep(ms)]);
}

export function UpdateNotice() {
  const off = useOffline();
  const offRef = useRef(off); offRef.current = off;
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [shell, setShell] = useState<ReturnType<typeof shellOf>>(null);
  const [updated, setUpdated] = useState<Updated | null>(null);
  const [later, setLater] = useState<string | null>(null);
  const [open, setOpen] = useState<"site" | "app" | "updated" | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [err, setErr] = useState<string | null>(null);
  const lastAsk = useRef(0);

  const check = useCallback(async () => {
    lastAsk.current = Date.now();
    try {
      const r = await fetch("/api/version", { cache: "no-store", credentials: "same-origin" });
      if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return;
      setInfo((await r.json()) as VersionInfo);
    } catch { /* offline: ask again when the line returns */ }
  }, []);

  useEffect(() => {
    setShell(shellOf(navigator.userAgent, read(window.sessionStorage, SHELL_KEY)));
    setLater(read(window.sessionStorage, LATER));
    // just updated? say so once — unless the reload landed on the same build (then the banner simply comes back)
    const raw = read(window.localStorage, UPDATED_KEY);
    if (raw) {
      write(window.localStorage, UPDATED_KEY, null);
      try { const u = JSON.parse(raw) as Updated; if (u.from !== MINE && Date.now() - u.at < 10 * 60_000) setUpdated(u); } catch { /* not ours */ }
    }
    const first = setTimeout(check, raw ? 300 : 10_000);
    const t = setInterval(check, EVERY);
    const back = () => { if (document.visibilityState === "visible" && Date.now() - lastAsk.current > 60_000) void check(); };
    const now = () => void check();
    document.addEventListener("visibilitychange", back);
    addEventListener("online", now);
    addEventListener("df-check-update", now);
    return () => { clearTimeout(first); clearInterval(t); document.removeEventListener("visibilitychange", back); removeEventListener("online", now); removeEventListener("df-check-update", now); };
  }, [check]);

  // "Updated" fades by itself after 30 s unless its notes are open
  useEffect(() => {
    if (!updated || open === "updated") return;
    const t = setTimeout(() => setUpdated(null), 30_000);
    return () => clearTimeout(t);
  }, [updated, open]);

  const site = siteUpdate(MINE, info) && later !== info?.build;
  const app = appUpdate(shell, info);
  const appShown = !site && !!app && later !== `app-${app.version}`;
  const siteNotes: UpdateNote[] = info ? notesSince(info.updates, MINE_AT) : [];
  const updatedNotes: UpdateNote[] = info && updated ? notesSince(info.updates, updated.fromAt) : [];

  const hide = (key: string) => { write(window.sessionStorage, LATER, key); setLater(key); setOpen(null); };

  const updateNow = async () => {
    setErr(null);
    if (!navigator.onLine) { setErr("No internet. Connect, then tap Update."); return; }
    setStep("save");
    if (offRef.current.pending > 0) {
      void flush();
      for (let i = 0; i < 20 && offRef.current.pending > 0; i++) await sleep(500);   // up to 10 s; what is left stays queued
    }
    setStep("get");
    await freshWorker(15_000);
    setStep("restart");
    write(window.localStorage, UPDATED_KEY, JSON.stringify({ from: MINE, fromAt: MINE_AT, at: Date.now() } satisfies Updated));
    await sleep(250);
    location.reload();
  };

  // "Updated" waits for the notes (asked at once after an update), so its line does not change under the reader
  const updatedShown = !!updated && !!info;
  if (!site && !appShown && !updatedShown) return null;

  const kindName = app?.kind === "android" ? "Android" : "Windows";
  const changes = (list: UpdateNote[]) => list.reduce((n, u) => n + Math.max(1, changeLines(u.notes).length), 0);

  return (
    <>
      {site && (
        <Banner kind="site" icon={<ArrowUpCircle size={20} aria-hidden />} title="New version ready"
          sub={siteNotes.length ? `${changes(siteNotes)} change${changes(siteNotes) === 1 ? "" : "s"} · takes a few seconds` : "Improvements and fixes · takes a few seconds"}
          onWhat={() => setOpen("site")} onGo={() => { setOpen("site"); void updateNow(); }} goLabel="Update" onLater={() => hide(info!.build)} busy={step !== "idle"} />
      )}
      {appShown && app && (
        <Banner kind="app" icon={<Download size={20} aria-hidden />} title={`New ${kindName} app ${app.version}`}
          sub={`You have ${shell?.version} · download once, it installs over this one`}
          onWhat={() => setOpen("app")} onGo={() => setOpen("app")} goLabel="Get update" onLater={() => hide(`app-${app.version}`)} />
      )}
      {!site && !appShown && updatedShown && (
        <Banner kind="updated" icon={<Check size={20} aria-hidden />} title="Updated — you have the latest DineFlow"
          sub={updatedNotes.length ? `${changes(updatedNotes)} change${changes(updatedNotes) === 1 ? "" : "s"} in this version` : "Improvements and fixes"}
          onWhat={updatedNotes.length ? () => setOpen("updated") : undefined} onLater={() => { setUpdated(null); setOpen(null); }} />
      )}

      <Sheet open={open === "site"} onClose={() => step === "idle" && setOpen(null)} title="What's new">
        <div className="grid gap-4" data-update-sheet="site">
          <Notes list={siteNotes} />
          {off.pending > 0 && <p className="text-[13px] text-[var(--color-label-2)]">{off.pending} offline change{off.pending === 1 ? "" : "s"} will be sent first — nothing is lost.</p>}
          {step === "idle" && <p className="text-[13px] text-[var(--color-label-2)]">Finish anything you are typing on this screen before you update.</p>}
          {step !== "idle" && <Steps step={step} />}
          {err && <p role="alert" className="flex items-center gap-2 text-[13.5px] rounded-xl px-3 py-2.5 bg-[var(--color-red-2)] text-[var(--color-red)]"><WifiOff size={16} aria-hidden /> {err}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void updateNow()} disabled={step !== "idle"} className="btn btn-filled !h-11 !px-5 disabled:opacity-60" data-update-now>
              {step === "idle" ? <><ArrowUpCircle size={16} aria-hidden /> Update now</> : <><Loader2 size={16} className="animate-spin" aria-hidden /> Updating…</>}</button>
            {step === "idle" && <button type="button" onClick={() => hide(info!.build)} className="btn btn-gray !h-11" data-update-later>Later</button>}
          </div>
        </div>
      </Sheet>

      <Sheet open={open === "app" && !!app} onClose={() => setOpen(null)} title={app ? `${kindName} app ${app.version}` : "App update"}>
        {app && <div className="grid gap-4" data-update-sheet="app">
          <Notes list={app.notes ? [{ id: "app", title: `What's new in ${app.version}`, notes: app.notes, at: "" }] : []} />
          <ol className="grid gap-2 text-[13.5px] list-decimal pl-5 marker:font-semibold marker:text-[var(--color-label-2)]">
            <li>Tap <b>Download</b>{app.kind === "windows" ? " — it saves in your browser's Downloads." : "."}</li>
            <li>Open the file{app.kind === "android" ? " and tap Update when Android asks." : " — it installs over this one."}</li>
            <li>DineFlow opens again, signed in. Your data stays — it lives on the server.</li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <a href={app.url} {...(app.kind === "android" ? { download: app.file } : { target: "_blank", rel: "noopener noreferrer" })}
              className="btn btn-filled !h-11 !px-5" data-update-download={app.kind}><Download size={16} aria-hidden /> Download {app.version}</a>
            <button type="button" onClick={() => hide(`app-${app.version}`)} className="btn btn-gray !h-11" data-update-later>Later</button>
          </div>
        </div>}
      </Sheet>

      <Sheet open={open === "updated"} onClose={() => { setOpen(null); setUpdated(null); }} title="What's new">
        <div className="grid gap-4" data-update-sheet="updated"><Notes list={updatedNotes} /></div>
      </Sheet>
    </>
  );
}

function Banner({ kind, icon, title, sub, onWhat, onGo, goLabel, onLater, busy }: {
  kind: "site" | "app" | "updated"; icon: React.ReactNode; title: string; sub: string;
  onWhat?: () => void; onGo?: () => void; goLabel?: string; onLater: () => void; busy?: boolean;
}) {
  return (
    <div role="status" data-update-banner={kind}
      className={cn("card mt-3 mb-1 px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0",
        kind === "updated" ? "border-[color-mix(in_srgb,var(--color-green)_35%,transparent)]" : "border-[color-mix(in_srgb,var(--color-tint)_35%,transparent)]")}>
      <span className={cn("h-10 w-10 rounded-xl grid place-items-center shrink-0",
        kind === "updated" ? "bg-[var(--color-green-2)] text-[var(--color-green)]" : "bg-[color-mix(in_srgb,var(--color-tint)_16%,transparent)] text-[var(--color-tint)]")}>{icon}</span>
      <div className="min-w-0 flex-1 basis-[12rem]">
        <div className="text-[15px] font-bold leading-tight">{title}</div>
        <div className="text-[12.5px] text-[var(--color-label-2)] mt-0.5">{sub}</div>
      </div>
      <div className="flex items-center gap-2 ml-auto">
        {onWhat && <button type="button" onClick={onWhat} className="h-11 px-3.5 rounded-xl inline-flex items-center gap-1.5 text-[13px] font-semibold bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)]" data-update-whatsnew><Sparkles size={15} aria-hidden /> What&apos;s new</button>}
        {onGo && <button type="button" onClick={onGo} disabled={busy} className="btn btn-filled !h-11 !px-4 disabled:opacity-60" data-update-go>{goLabel}</button>}
        <button type="button" onClick={onLater} aria-label={kind === "updated" ? "Close" : "Later"} title={kind === "updated" ? "Close" : "Later"}
          className="h-11 w-11 rounded-xl grid place-items-center text-[var(--color-label-2)] hover:bg-[var(--color-fill)]" data-update-dismiss><X size={17} aria-hidden /></button>
      </div>
    </div>
  );
}

function Notes({ list }: { list: UpdateNote[] }) {
  if (!list.length) return <p className="text-[14px] text-[var(--color-label-2)]" data-update-notes="none">Improvements and fixes to make DineFlow faster and smoother.</p>;
  return (
    <div className="grid gap-3" data-update-notes={list.length}>
      {list.map((u) => {
        const lines = changeLines(u.notes);
        return (
          <section key={u.id} className="rounded-2xl bg-[var(--color-fill)] px-4 py-3 min-w-0">
            <div className="flex items-baseline gap-2 min-w-0"><b className="text-[14.5px] min-w-0 flex-1">{u.title}</b>{u.at && <span className="text-[12px] text-[var(--color-label-2)] shrink-0">{when(u.at)}</span>}</div>
            {lines.length > 0 && <ul className="mt-2 grid gap-1.5">
              {lines.map((l, i) => <li key={i} className="flex gap-2 text-[13.5px] min-w-0"><Check size={15} className="shrink-0 mt-0.5 text-[var(--color-tint)]" aria-hidden /><span className="min-w-0">{l}</span></li>)}
            </ul>}
          </section>
        );
      })}
    </div>
  );
}

function Steps({ step }: { step: Step }) {
  const all: [Step, string][] = [["save", "Saving your work"], ["get", "Getting the new version"], ["restart", "Restarting DineFlow"]];
  const at = all.findIndex(([s]) => s === step);
  return (
    <ol className="grid gap-2" data-update-step={step}>
      {all.map(([s, label], i) => (
        <li key={s} className={cn("flex items-center gap-2.5 text-[14px]", i > at && "text-[var(--color-label-3)]")}>
          {i < at ? <Check size={16} className="text-[var(--color-green)]" aria-hidden /> : i === at ? <Loader2 size={16} className="animate-spin text-[var(--color-tint)]" aria-hidden /> : <span className="h-4 w-4 rounded-full border-2 border-[var(--color-separator)]" aria-hidden />}
          {label}
        </li>
      ))}
    </ol>
  );
}
