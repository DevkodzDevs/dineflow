"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Box, Plus, Archive, Loader2, Check, RefreshCw, ChevronRight, KeyRound, Search, Sunrise, Play, Plug } from "lucide-react";
import { Sheet, Switch, ask, cn } from "@/components/ui";
import { fmtBytes } from "@/lib/backup/bytes";
import { api, ago, when, n, useNow, Note, Meter, Panel } from "../bits";
import { saveDataSettings } from "../actions";
import type { SetupInfo } from "../servers/Setup";
import { CloudBoxSetup } from "./CloudBoxSetup";
import type { BoxReport, BoxResult, BoxState, BoxWake, DataServer, Settings } from "../types";
import s from "../Data.module.css";

type Tone = "ok" | "warn" | "bad" | "tint" | undefined;
type Machine = { id: string; name: string | null; state: string };

/** What each state is called on the page, how it is coloured, and what the owner does about it (also the guide's list). */
export const STATE_UI: Record<BoxState, { label: string; tone: Tone; how: string }> = {
  running: { label: "Running", tone: "ok", how: "Awake, and the backup program can take jobs. It pauses itself after 30 idle minutes — nothing to do." },
  asleep: { label: "Asleep — wakes when needed", tone: undefined, how: "It paused itself because nothing was happening. That is normal and free. Back up now and the nightly wake it first. Press Wake only if you want it up sooner." },
  paused_by_hand: { label: "Paused by hand", tone: "warn", how: "Someone paused it on InstaBox. DineFlow never undoes that on its own — press Start if you want it back." },
  stopped: { label: "Stopped", tone: "warn", how: "It was stopped on InstaBox. Only Start brings it back." },
  cooldown: { label: "On a break", tone: "warn", how: "The free plan makes a machine rest for 5 to 135 minutes after a long run. Nothing to do: it cannot be woken until the break ends, and a backup waits." },
  starting: { label: "Starting", tone: "tint", how: "It is coming up. Press Check now again in a minute." },
  missing: { label: "Not found", tone: "bad", how: "InstaBox has no machine with that id. Press Find my machines and pick it again." },
  unknown: { label: "Not read", tone: "bad", how: "InstaBox could not be read — the key was refused or InstaBox did not answer. Check the key above, then press Check now." },
};
/** What a wake or start answered, in words (the server's own sentences live in a server-only file). */
const WAKE_TEXT: Record<BoxWake, string> = {
  ok: "Woken.", busy: "It is waking up — read it again in about 20 seconds.", cooldown: "It is on a break (free plan) and cannot be woken yet.",
  by_hand: "It was paused or stopped by hand — press Start.", rate_limited: "InstaBox allows only a few starts a minute — try again in a minute.",
  bad_key: "InstaBox refused the key.", missing: "InstaBox has no machine with that id.", error: "InstaBox could not wake it.",
};
const MACHINE_ID = /^[A-Za-z0-9_.-]{1,80}$/;

/** The chip's words: the state's own, with the break's end in India time and the problem's own word for "Not read". */
function chipText(r: BoxReport): string {
  if (r.state === "cooldown") return r.cooldownUntil ? `On a break until ${when(r.cooldownUntil)} IST` : "On a break";
  if (r.state === "unknown" && r.label) return r.label;
  return STATE_UI[r.state]?.label ?? "Unknown";
}

export function CloudBoxClient({ servers, at, setup, keySet: keySet0, keyHint: keyHint0, env, adding: adding0 = false }: {
  servers: DataServer[]; at: string; setup: SetupInfo; keySet: boolean; keyHint: string | null; env: { cron: boolean; serviceRole: boolean }; adding?: boolean;
}) {
  const router = useRouter(); const now = useNow(Date.parse(at));
  const boxes = servers.filter((x) => x.kind === "instabox");
  const [adding, setAdding] = useState(adding0); const [name, setName] = useState("");
  const [made, setMade] = useState<{ id: string; token: string; name: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const [keySet, setKeySet] = useState(keySet0); const [keyHint, setKeyHint] = useState(keyHint0); const [keyText, setKeyText] = useState("");
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [found, setFound] = useState<Machine[] | null>(null); const [finding, setFinding] = useState(false);
  useEffect(() => { setKeySet(keySet0); setKeyHint(keyHint0); }, [keySet0, keyHint0]);

  const lastBackup = boxes.map((x) => x.last_backup?.at).filter(Boolean).sort().pop() ?? null;
  const attention = !keySet || boxes.some((x) => { const r = x.box_report; return !r || r.nodeSilent || ["missing", "unknown", "paused_by_hand", "stopped", "cooldown"].includes(r.state); });
  const needs = [!env.cron && "CRON_SECRET", !env.serviceRole && "SUPABASE_SERVICE_ROLE_KEY"].filter(Boolean) as string[];

  const find = async (): Promise<boolean> => {
    setFinding(true); setErr(null);
    const r = await api<{ machines?: Machine[] }>("cloudbox-machines");
    setFinding(false);
    if (r.error) { setFound(null); setErr(r.error); return false; }
    setFound(r.machines ?? []); return true;
  };
  const saveKey = async (clear = false) => {
    setBusy("key"); setKeyMsg(null);
    const r = await saveDataSettings(clear ? { clear_instabox_api_key: true } : { instabox_api_key: keyText });
    setBusy(null);
    if ("error" in r && r.error) { setKeyMsg({ ok: false, text: r.error }); return; }
    const st = ("settings" in r ? r.settings : null) as Settings | null;
    setKeySet(st ? Boolean(st.instabox_api_key_set) : !clear); setKeyHint(st?.instabox_api_key_hint ?? null); setKeyText("");
    if (clear) setFound(null);
    setKeyMsg({ ok: true, text: clear ? "The key is forgotten." : "Key saved. Press Test the key, or Find my machines on a box." });
  };
  const forget = async () => {
    if (!(await ask({ title: "Forget the InstaBox key?", body: "Cloud Boxes can no longer be read or woken from here until a new key is saved. Backups already on them stay where they are.", ok: "Forget the key", tone: "danger", icon: "trash" }))) return;
    await saveKey(true);
  };
  const testKey = async () => {
    setBusy("test"); setKeyMsg(null); const ok = await find(); setBusy(null);
    if (ok) setKeyMsg({ ok: true, text: "InstaBox accepted the key." });
  };
  const add = async () => {
    setBusy("add"); setErr(null);
    const r = await api<{ id?: string; token?: string }>("server-add", { kind: "instabox", name });
    setBusy(null);
    if (r.error || !r.id || !r.token) { setErr(r.error ?? "Could not add the Cloud Box."); return; }
    setMade({ id: r.id, token: r.token, name: name.trim() }); setName(""); router.refresh();
  };
  const close = () => { setAdding(false); setMade(null); setErr(null); try { window.history.replaceState(null, "", "/admin/data/cloudbox"); } catch { /* ignore */ } };

  return (
    <div className="contents" data-cloudbox data-cloudbox-key={keySet ? "set" : "unset"}>
      {err && <Note tone="bad" data-cloudbox-error>{err}</Note>}

      {/* the hero: what a Cloud Box is, then the three facts */}
      <div className={s.hero} data-online={String(!attention && boxes.length > 0)} data-cloudbox-hero>
        <span className={s.heroIcon}><Box size={26} aria-hidden /></span>
        <div className="min-w-0">
          <div className={s.heroName}>{boxes.length === 0 ? "No Cloud Box yet" : boxes.length === 1 ? boxes[0].name : `${boxes.length} Cloud Boxes`}</div>
          <div className={s.heroSub}>
            {boxes.length === 0 ? <span>A Cloud Box is a free cloud computer (InstaBox) that keeps your backups away from the property. It sleeps when idle and DineFlow wakes it only for real work.</span>
              : <><span>A free cloud computer that keeps backups and sleeps when idle</span><span data-cloudbox-count>{boxes.length} box{boxes.length === 1 ? "" : "es"}</span>
                <span data-cloudbox-last>last backup on a box {lastBackup ? ago(lastBackup, now) : "never"}</span></>}
            <span data-cloudbox-keystate>{keySet ? `InstaBox key saved ${keyHint ?? ""}` : "InstaBox key not saved yet"}</span>
          </div>
        </div>
        <div className={s.heroActs}>
          <button type="button" className={s.key} onClick={() => setAdding(true)} data-cloudbox-add><Plus size={14} aria-hidden /> Add a Cloud Box</button>
          {boxes.length > 0 && <Link className={s.key} href="/admin/data/records"><Archive size={14} aria-hidden /> Every backup record</Link>}
        </div>
      </div>

      {/* the InstaBox account: one key for every box */}
      <Panel title="InstaBox account" sub="One key lets DineFlow read your machine and wake it when there is work." right={<span className={s.chip} data-tone={keySet ? "ok" : "warn"} data-cloudbox-keychip>{keySet ? <><Check size={11} aria-hidden /> saved {keyHint}</> : "not saved"}</span>} data-cloudbox-account>
        <div className={s.pad}>
          <div className="flex flex-wrap gap-2 items-end">
            <label className={s.label} style={{ flex: "1 1 14rem", minWidth: "min(14rem, 100%)" }}>API key {keySet && <span className="font-medium text-[var(--color-label-3)]">Saved {keyHint} — leave blank to keep it</span>}
              <input type="password" value={keyText} onChange={(e) => setKeyText(e.target.value)} autoComplete="new-password" spellCheck={false} placeholder={keySet ? "••••••••" : "paste the key from instabox keys create"} data-cloudbox-key /></label>
            <button type="button" className={s.key} disabled={!keyText.trim() || !!busy} onClick={() => void saveKey()} data-cloudbox-key-save>{busy === "key" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <KeyRound size={14} aria-hidden />} Save the key</button>
            <button type="button" className={s.key} disabled={!keySet || !!busy || finding} onClick={() => void testKey()} data-cloudbox-key-test>{busy === "test" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Plug size={14} aria-hidden />} Test the key</button>
            {keySet && <button type="button" className={s.key} data-tone="bad" disabled={!!busy} onClick={() => void forget()} data-cloudbox-key-forget>Forget the key</button>}
          </div>
          <p className="text-[12.5px] text-[var(--color-label-2)]">The key is kept on DineFlow&apos;s server and is never shown again — only its last four characters. It needs the scope <code>machines:write</code>. DineFlow uses it to read the machine, wake it and start it; it never keeps it awake.</p>
          {keyMsg && <Note tone={keyMsg.ok ? "ok" : "bad"} data-cloudbox-key-msg={keyMsg.ok ? "ok" : "error"}>{keyMsg.text}</Note>}
        </div>
      </Panel>

      {boxes.map((x) => <BoxPanel key={x.id} x={x} now={now} keySet={keySet} found={found} finding={finding} onFind={find} />)}

      {boxes.length === 0 && (
        <Panel title="What a Cloud Box does here" sub="One small cloud machine, one job: keep a copy of every backup." data-cloudbox-what>
          <dl className={s.kv}>
            <div><dt>Backups</dt><dd>the whole database as one checked file · keep 7–365</dd></div>
            <div><dt>Runs</dt><dd>only DineFlow&apos;s backup program — never DineFlow itself</dd></div>
            <div><dt>Sleeps</dt><dd>after 30 idle minutes; DineFlow wakes it for real work</dd></div>
            <div><dt>Needs</dt><dd>an InstaBox account · outgoing internet only</dd></div>
          </dl>
        </Panel>
      )}

      <Panel title="Set up a Cloud Box" sub="Four commands on your computer, one block inside the box." data-cloudbox-steps>
        <div className={s.pad}><CloudBoxSetup name="your Cloud Box" token={null} setup={setup} /></div>
      </Panel>

      <Panel title="How to use it" sub="In plain words." data-cloudbox-guide>
        <div className={cn(s.pad, "text-[13.5px] leading-[1.5]")}>
          <section className="grid gap-1.5" data-guide="states">
            <h3 className="text-[14px] font-bold">What the state means, and what to do</h3>
            <div className="grid gap-2 grid-cols-[auto_minmax(0,1fr)] items-start">
              {(Object.keys(STATE_UI) as BoxState[]).map((k) => (
                <div key={k} className="contents" data-guide-state={k}>
                  <span className={s.chip} data-tone={STATE_UI[k].tone}>{STATE_UI[k].label}</span>
                  <span className="min-w-0 text-[var(--color-label-2)]">{STATE_UI[k].how}</span>
                </div>))}
            </div>
          </section>
          <section className="grid gap-1" data-guide="backup-now">
            <h3 className="text-[14px] font-bold">Back up now</h3>
            <p className="text-[var(--color-label-2)]">It works even when the box is asleep. DineFlow checks first; if InstaBox says it is asleep, it wakes it (up to 50 seconds), then queues the backup. Under the button you see how the wake went. If the box cannot be woken — paused by hand, on a break — the backup stays queued and runs when it is up.</p>
          </section>
          <section className="grid gap-1" data-guide="nightly">
            <h3 className="text-[14px] font-bold">The nightly</h3>
            <p className="text-[var(--color-label-2)]">At 02:00 India time DineFlow wakes the box if it is asleep, the backup runs, and the box goes back to sleep after 30 idle minutes. {needs.length
              ? <>Nightly waits for <b>{needs.join(" and ")}</b> on Vercel.</> : "The scheduler keys are set, so it is ready."} Switch it on for each box in its panel.</p>
          </section>
          <section className="grid gap-1" data-guide="plans">
            <h3 className="text-[14px] font-bold">Free plan and Pro</h3>
            <ul className="list-disc pl-5 text-[var(--color-label-2)] grid gap-0.5">
              <li><b>Free:</b> one machine per account · 4 vCPU, 8 GB memory, 20 GB disk · it pauses itself after 30 idle minutes · a run lasts 2 hours at first, growing to 8, then the machine rests for 5 to 135 minutes.</li>
              <li><b>Pro</b> ($20 a month): no pause and no run limit are needed — the box can simply stay up.</li>
            </ul>
          </section>
          <section className="grid gap-1" data-guide="care">
            <h3 className="text-[14px] font-bold">Two things to keep in mind</h3>
            <ul className="list-disc pl-5 text-[var(--color-label-2)] grid gap-0.5">
              <li><b>Never the only copy.</b> Keep the cloud backup and a download as well. A free machine can be locked, rested or deleted.</li>
              <li><b>No tricks.</b> Do not run anything to keep it awake, and do not use several free accounts: InstaBox&apos;s free plan is one machine per account and it can lock a machine that breaks that.</li>
            </ul>
          </section>
          <section className="grid gap-1" data-guide="remove">
            <h3 className="text-[14px] font-bold">Removing it</h3>
            <p className="text-[var(--color-label-2)]">Open its dashboard and press <b>Remove server</b>. Then on your computer run <code>instabox rm dineflow-backup</code>, and revoke the key in InstaBox. Backups already made stay in the records.</p>
          </section>
        </div>
      </Panel>

      <Sheet open={adding} onClose={close} title={made ? `${made.name} is added` : "Add a Cloud Box"} wide>
        {made ? (
          <div className="grid gap-4" data-cloudbox-made>
            <CloudBoxSetup name={made.name} token={made.token} setup={setup} />
            <div className="flex gap-2 flex-wrap"><Link href={`/admin/data/servers/${made.id}`} className="btn btn-filled !h-11" data-cloudbox-made-dashboard>Open its dashboard</Link><button type="button" className="btn btn-gray !h-11" onClick={close}>Done</button></div>
          </div>
        ) : (
          <div className="grid gap-4" data-cloudbox-name>
            <Note>A Cloud Box keeps backups on a free InstaBox machine. It never runs DineFlow. After a name, the token is made and shown once, inside the steps that carry it.</Note>
            <label className={s.label}>A name for it<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Cloud Box" maxLength={60} autoFocus data-cloudbox-name-input /></label>
            <div className="flex gap-2 flex-wrap"><button type="button" className="btn btn-gray !h-11" onClick={close}>Cancel</button>
              <button type="button" className="btn btn-filled !h-11" disabled={name.trim().length < 2 || busy === "add"} onClick={() => void add()} data-cloudbox-make>{busy === "add" ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Plus size={16} aria-hidden />} Make the token</button></div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

/** One Cloud Box: what InstaBox last said (and Check now), Wake / Start / Back up now, its machine, the nightly. A wake or a start
 *  can take up to 50 s — every button of this box is off meanwhile and a line says what is happening. */
function BoxPanel({ x, now, keySet, found, finding, onFind }: { x: DataServer; now: number; keySet: boolean; found: Machine[] | null; finding: boolean; onFind: () => Promise<boolean> }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const [live, setLive] = useState<BoxReport | null>(null);   // what an action on this page just read — shown until the server's newer one arrives
  const [out, setOut] = useState<{ tone: "ok" | "warn" | "bad"; text: string; wake?: BoxWake } | null>(null);
  const [idDraft, setIdDraft] = useState(x.box_machine_id ?? "");
  useEffect(() => { setIdDraft(x.box_machine_id ?? ""); }, [x.box_machine_id]);
  const saved = x.box_report; const savedAt = x.box_at ? Date.parse(x.box_at) : 0;
  const rep: BoxReport | null = live && Date.parse(live.at) >= savedAt ? live : (saved ?? null);
  const rest = rep?.state === "cooldown" && rep.cooldownUntil && Date.parse(rep.cooldownUntil) <= now;   // the break's end has passed — read again
  const hasId = Boolean(x.box_machine_id); const canRead = hasId && keySet;
  const info = x.last_report; const diskPct = info?.disk_total ? Math.round(((info.disk_total - (info.disk_free ?? 0)) / info.disk_total) * 100) : null;
  const locked = !!busy || finding;
  const nodeAsleep = !x.online && rep?.state === "asleep";

  const take = (r: BoxResult) => { setLive({ ...r.view, at: new Date().toISOString(), ...(r.problem ? { problem: r.problem } : {}) }); };
  const check = async () => {
    setBusy("check"); setErr(null); setOut(null);
    const r = await api<BoxResult>("cloudbox-state", { id: x.id }); setBusy(null);
    if (r.error) { setErr(r.error); return; } take(r); router.refresh();
  };
  const wake = async () => {
    setBusy("wake"); setErr(null); setOut(null);
    const r = await api<BoxResult>("cloudbox-wake", { id: x.id }); setBusy(null);
    if (r.error) { setErr(r.error); return; }
    take(r); const w = r.wake?.wake ?? "error";
    setOut({ tone: w === "ok" ? "ok" : w === "busy" ? "warn" : "bad", wake: w, text: r.wake?.already ? "It was already running." : WAKE_TEXT[w] }); router.refresh();
  };
  const start = async () => {
    if (!(await ask({ title: `Start ${x.name}?`, body: "It was paused or stopped by hand on InstaBox, so DineFlow does not wake it on its own. Start brings it up now. It will pause itself again after 30 idle minutes.", ok: "Start it", icon: "ask" }))) return;
    setBusy("start"); setErr(null); setOut(null);
    const r = await api<BoxResult>("cloudbox-start", { id: x.id }); setBusy(null);
    if (r.error) { setErr(r.error); return; }
    take(r); const w = r.wake?.wake ?? "error";
    setOut({ tone: w === "ok" ? "ok" : w === "busy" ? "warn" : "bad", wake: w, text: w === "ok" ? "Started." : WAKE_TEXT[w] }); router.refresh();
  };
  const backup = async () => {
    setBusy("backup"); setErr(null); setOut(null);
    const r = await api<{ id?: string; wake?: { wake: BoxWake; state?: BoxState; already?: boolean } }>("server-command", { id: x.id, op: "backup", args: { kind: "manual", label: "From Master control" } });
    setBusy(null);
    if (r.error) { setErr(r.error); return; }
    const w = r.wake;
    if (!w) setOut({ tone: "ok", text: x.online ? "Backup queued — the box takes it within a minute." : "Backup queued. The box was not asked to wake (no key or machine saved), so it runs when the box is up." });
    else if (w.wake === "ok") setOut({ tone: "ok", wake: "ok", text: w.already ? "The box was awake. Backup queued." : "The box was asleep — woken. Backup queued; it takes it within a minute." });
    else setOut({ tone: w.wake === "busy" ? "warn" : "bad", wake: w.wake, text: `Backup queued, but the box was not woken: ${WAKE_TEXT[w.wake]} The backup waits and runs when the box is up.` });
    router.refresh();
  };
  const set = async (p: Record<string, unknown>, label: string) => {
    setBusy(label); setErr(null); const r = await api("server-set", { id: x.id, p }); setBusy(null);
    if (r.error) { setErr(r.error); return false; } router.refresh(); return true;
  };
  const saveId = async () => {
    const id = idDraft.trim();
    if (id && !MACHINE_ID.test(id)) { setErr("A machine id uses letters, digits, dash, dot and underscore only."); return; }
    if (await set({ box_machine_id: id }, "id") && id && keySet) await check();
  };
  const connect = async () => {
    if (!(await ask({ title: `Connect to ${x.name}?`, body: "Back up now, the nightly backup and Restore will use this Cloud Box. DineFlow wakes it when it is asleep. The live database stays on Supabase.", ok: "Connect", tone: "danger", icon: "alert" }))) return;
    setBusy("connect"); const r = await api("active-server", { id: x.id }); setBusy(null);
    if (r.error) setErr(r.error); else router.refresh();
  };
  const pending = busy === "wake" ? "Waking the box — InstaBox can take up to 50 seconds. Buttons are off until it answers."
    : busy === "start" ? "Starting the box — InstaBox can take up to 50 seconds. Buttons are off until it answers."
    : busy === "backup" ? "Checking the box, waking it if it is asleep (up to 50 seconds), then queuing the backup." : busy === "check" ? "Asking InstaBox…" : null;

  return (
    <Panel title={x.name} data-cloudbox-card={x.id} data-box-state={rep?.state ?? "unread"} data-box-busy={busy ?? ""}
      sub={<span className="flex items-center gap-1.5 flex-wrap" data-cloudbox-node={x.online ? "online" : nodeAsleep ? "asleep" : x.last_seen_at ? "offline" : "never"}>
        <i className={s.dot} data-on={x.online ? "true" : x.last_seen_at ? "warn" : "false"} />
        {x.online ? "backup program online" : nodeAsleep ? `asleep · backup program last seen ${ago(x.last_seen_at, now)}` : x.last_seen_at ? `backup program offline · seen ${ago(x.last_seen_at, now)}` : "never connected — set it up"}
        {info?.host && <> · {info.host}</>}{x.paused && <span className={s.chip} data-tone="warn">paused</span>}</span>}
      right={<span className={s.chip} data-tone={x.active ? "tint" : undefined}>{x.active ? <><Check size={11} aria-hidden /> connected</> : "kept"}</span>}>
      <div className="px-[18px] pb-[18px] grid gap-3">
        {/* what InstaBox last said */}
        <div className="rounded-[16px] bg-[var(--color-fill)] p-3 grid gap-1.5" data-cloudbox-state>
          <div className="flex items-center gap-2 flex-wrap">
            {rep ? <span className={s.chip} data-tone={STATE_UI[rep.state]?.tone} data-box-chip={rep.state}>{chipText(rep)}</span> : <span className={s.chip} data-box-chip="unread">Not read yet</span>}
            <span className="text-[12.5px] text-[var(--color-label-2)]" data-box-read>{rep ? `read ${ago(rep.at, now)}` : hasId && keySet ? "press Check now" : !keySet ? "save the InstaBox key first" : "choose the machine first"}</span>
          </div>
          {rep && <p className="text-[13px] text-[var(--color-label-2)]">{rest ? "The break should be over — press Check now." : rep.detail}</p>}
        </div>
        {rep?.nodeSilent && rep.state === "running" && !x.online && (
          <Note tone="warn" data-box-silent>InstaBox says it is running but the backup program has not checked in for 5 minutes — open the terminal (<code>instabox ssh dineflow-backup</code>) and run <code>systemctl status dineflow-data-node</code>.</Note>)}
        {err && <Note tone="bad" data-box-error>{err}</Note>}
        {pending && <Note data-box-pending><Loader2 size={14} className="animate-spin inline mr-1.5" aria-hidden />{pending}</Note>}
        {out && !busy && <Note tone={out.tone} data-box-outcome={out.wake ?? "queued"}>{out.text}</Note>}

        {/* which InstaBox machine this is */}
        <div className="flex flex-wrap gap-2 items-end" data-cloudbox-machine>
          {found && found.length > 0 && (
            <label className={s.label} style={{ flex: "1 1 12rem", minWidth: "min(12rem, 100%)" }}>Your machines
              <select value={found.some((m) => m.id === idDraft) ? idDraft : ""} onChange={(e) => e.target.value && setIdDraft(e.target.value)} disabled={locked} data-box-pick>
                <option value="">Pick one…</option>
                {found.map((m) => <option key={m.id} value={m.id}>{m.name || m.id} · {m.state || "?"}</option>)}
              </select></label>)}
          <label className={s.label} style={{ flex: "1 1 12rem", minWidth: "min(12rem, 100%)" }}>InstaBox machine id
            <input value={idDraft} onChange={(e) => setIdDraft(e.target.value)} placeholder="from Find my machines, or type it" autoComplete="off" spellCheck={false} maxLength={80} disabled={locked} data-box-id /></label>
          <button type="button" className={s.key} disabled={locked || !keySet} onClick={() => void onFind()} data-box-find>{finding ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Search size={14} aria-hidden />} Find my machines</button>
          <button type="button" className={s.key} disabled={locked || idDraft.trim() === (x.box_machine_id ?? "")} onClick={() => void saveId()} data-box-id-save>{busy === "id" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Check size={14} aria-hidden />} Save</button>
        </div>
        {found && found.length === 0 && <Note>InstaBox lists no machines on this account yet. Run step 2 of the setup first.</Note>}

        <div className={s.srvFacts} style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
          <div className={s.srvFact}><i>Backups here</i><b>{n(x.backups)}{x.last_backup ? ` · ${ago(x.last_backup.at, now)}` : ""}</b></div>
          <div className={s.srvFact}><i>Disk</i><b>{info?.disk_free != null ? `${fmtBytes(info.disk_free)} free` : "—"}</b>{diskPct !== null && <Meter used={diskPct} max={100} label="Disk used" />}</div>
          <div className={s.srvFact}><i>Machine</i><b title={x.box_machine_id ?? undefined}>{x.box_machine_id ?? "not chosen"}</b></div>
          <div className={s.srvFact}><i>Read</i><b>{x.box_at ? when(x.box_at) : "never"}</b></div>
        </div>

        {/* the nightly */}
        <div className="rounded-[16px] bg-[var(--color-fill)] overflow-hidden" data-cloudbox-switches>
          <label className={cn(s.setRow, "!border-t-0 cursor-pointer")} data-cloudbox-switch="nightly">
            <div><div className={s.setName}><Sunrise size={14} className="inline mr-1.5 -mt-0.5" aria-hidden />Nightly backup on this box</div>
              <div className={s.setSub}>At 2:00 am India time DineFlow wakes it if it is asleep, backs up, and it sleeps again after 30 idle minutes. Keeps the newest {x.keep_count}.</div></div>
            <span className="flex items-center gap-2 flex-none max-[480px]:basis-full max-[480px]:justify-end">
              <select value={x.keep_count} onChange={(e) => void set({ keep_count: Number(e.target.value) }, "keep")} disabled={locked} aria-label="Keep the newest" data-box-keep>
                {[7, 14, 30, 60, 90, 180, 365].map((k) => <option key={k} value={k}>keep {k}</option>)}</select>
              <Switch on={x.nightly} onChange={(v) => void set({ nightly: v }, "nightly")} name="Nightly backup on this Cloud Box" />
            </span>
          </label>
        </div>

        <div className={s.srvActs} data-cloudbox-actions>
          <button type="button" className={s.key} disabled={locked || !canRead} onClick={() => void check()} data-box-check>{busy === "check" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Check now</button>
          {rep?.canWake && <button type="button" className={s.key} disabled={locked || !canRead} onClick={() => void wake()} data-box-wake>{busy === "wake" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Sunrise size={14} aria-hidden />} Wake</button>}
          {rep?.canStart && <button type="button" className={s.key} disabled={locked || !canRead} onClick={() => void start()} data-box-start>{busy === "start" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Play size={14} aria-hidden />} Start</button>}
          <button type="button" className={s.key} disabled={locked || (!x.online && !canRead)} onClick={() => void backup()} data-box-backup-now>{busy === "backup" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Archive size={14} aria-hidden />} Back up now</button>
          {!x.active && <button type="button" className={s.key} disabled={locked} onClick={() => void connect()} data-box-connect><Check size={14} aria-hidden /> Connect</button>}
          <Link className={s.key} href={`/admin/data/servers/${x.id}`} data-box-open>Dashboard &amp; job log <ChevronRight size={14} aria-hidden /></Link>
          {x.queued > 0 && <span className={s.chip} data-tone="tint">{x.queued} job{x.queued === 1 ? "" : "s"} waiting</span>}
          {x.failed_24h > 0 && <span className={s.chip} data-tone="bad">{x.failed_24h} failed today</span>}
        </div>
        {!canRead && !x.online && <p className="text-[12.5px] text-[var(--color-label-3)]">{!keySet ? "Save the InstaBox key above, then choose this box's machine." : "Choose this box's machine to read it, wake it and back up while it sleeps."}</p>}
      </div>
    </Panel>
  );
}
