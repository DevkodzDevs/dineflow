"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { formatINR } from "@dineflow/shared";
import { Armchair, BedDouble, ChefHat, Flame, SprayCan, Send, Undo2, Settings2, ArrowRight } from "lucide-react";
import { Segmented, cn, useToast } from "@/components/ui";
import { useLive } from "@/lib/useLive";
import { needsLine } from "@/lib/offline/sync";
import { type Svc } from "@/lib/service";
import { tableParam } from "@/lib/tableLink";
import type { BookedRow, QueuedRow } from "@/lib/floor";
import { tiles, kitchen, forecast, sellOut, roomState, ROOM_LOOK, hm, istMinute, stepWhen, MIN_DAYS, type Table, type Order, type Room, type RoomState, type Usual, type Dish, type Step } from "@/lib/live";
import { sendStep, undoGiven, savePilot, saveCleanAfter, type Pilot } from "./actions";

export type Board = {
  now: string; sofar: number; usual: Usual; dishes: Dish[]; rooms: Room[]; steps: Step[];
  jobs: { id: string; ref: string | null; title: string; status: string; due: string | null; by_app: boolean; who: string | null }[];
  given: { kind: "table" | "room"; id: string; place: string | null; who: string | null; at: string | null }[];
  pilot: Pilot; clean_min: number; late_min: number;
};
type Floor = { tables: Table[]; orders: Order[]; cleans: { table_id: string }[]; booked: BookedRow[]; queued: QueuedRow[] };

const WORD: Record<Svc, string> = { free: "Free", hold: "Reserved", new: "Ordered", cook: "Cooking", ready: "Food ready", eat: "At table", bill: "Bill", clean: "To clean" };
const SHOW: (Svc | "late")[] = ["late", "bill", "ready", "cook", "new", "eat", "clean", "hold", "free"];
const clock = (iso: string) => hm(istMinute(new Date(iso).getTime()));
const inr = (n: number) => formatINR(n, { whole: true });
const STEP_ICON = { kitchen: ChefHat, table: Armchair, room: BedDouble } as const;

/* on a phone the day and what to get ready come first; side by side from lg up, where the two columns are real boxes */
const ORDER: Record<string, string> = { today: "order-1", ready: "order-2", tables: "order-3", kitchen: "order-4", rooms: "order-5", out: "order-6", pilot: "order-7" };
const lasted = (m: number) => m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} m` : `${Math.floor(m / 1440)} d`;

function Panel({ title, right, children, name }: { title: string; right?: React.ReactNode; children: React.ReactNode; name: string }) {
  return <section className={cn("card p-4 md:p-5 min-w-0 lg:order-none", ORDER[name])} data-live={name}><div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-3 min-w-0"><h2 className="text-[17px] font-bold max-w-full shrink-0">{title}</h2>{right && <div className="ml-auto shrink-0">{right}</div>}</div>{children}</section>;
}

/** The owner's and managers' one picture (0259). Colours and words are the floor's own (`.st-*`): a table reads here as it does on Orders. */
export function LiveClient({ floor, board, merged, at }: { floor: Floor; board: Board; merged: Record<string, string[]>; at: number }) {
  useLive(["orders", "order_items", "dining_tables", "table_cleanings", "housekeeping_tasks", "rooms", "jobs", "reservations", "bills"], 60000);
  const [now, setNow] = useState(at);   // first drawn with the server's time, then the device's
  useEffect(() => { const t = () => setNow(Date.now()); t(); const iv = setInterval(t, 30000); return () => clearInterval(iv); }, [at]);
  const toast = useToast(); const [busy, start] = useTransition(); const [times, setTimes] = useState(false);
  const run = (f: () => Promise<{ error?: string } | { ok: true }>, said: string) => start(async () => { const r = await needsLine(f); if ("error" in r && r.error) toast(r.error, "err"); else toast(said); });

  const late = board.late_min;
  const f = useMemo(() => tiles({ ...floor, merged }, late, now), [floor, merged, late, now]);
  const k = useMemo(() => kitchen(floor.orders, late, now), [floor.orders, late, now]);
  const count = (s: Svc | "late") => f.filter((t) => (s === "late" ? t.late : t.svc === s)).length;
  const zones = [...new Set(f.map((t) => t.zone))];
  const fc = useMemo(() => forecast(Number(board.sofar), board.usual, now), [board.sofar, board.usual, now]);
  const out = useMemo(() => sellOut(board.dishes, board.usual.days, now, fc?.pace ?? 0), [board.dishes, board.usual.days, now, fc?.pace]);
  const floors = [...new Set(board.rooms.map((r) => r.floor ?? 0))].sort((a, b) => a - b);
  const p = board.pilot; const giving = board.clean_min > 0;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] items-start pb-6" data-live-page>
      <div className="contents lg:grid gap-4 min-w-0">
        {f.length > 0 && <Panel title="Tables" name="tables" right={<Link href="/orders" className="btn btn-gray !min-h-[44px] text-sm">Orders <ArrowRight size={15} aria-hidden /></Link>}>
          <div className="flex flex-wrap gap-2 mb-4" data-live-count>
            {SHOW.filter((s) => count(s)).map((s) => <span key={s} className={cn("svc-chip !min-h-[34px] !text-[13px]", `st-${s}`)}>{s === "late" ? "Late" : WORD[s]} <b>{count(s)}</b></span>)}
          </div>
          {zones.map((z) => <div key={z} className="mt-3 first:mt-0">
            {zones.length > 1 && <div className="eyebrow mb-2">{z}</div>}
            <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(92px,1fr))]">
              {f.filter((t) => t.zone === z).map((t) => (
                <Link key={t.id} href={t.order ? `/orders/${t.order}` : t.svc === "clean" ? "/cleaning" : `/orders/new?table=${tableParam(t.id, floor.tables)}`} prefetch={false}
                  className={cn("rounded-2xl border-[1.5px] px-0.5 py-2 min-h-[64px] min-w-0 flex flex-col justify-center text-center", t.late ? "st-late" : `st-${t.svc}`, t.svc === "free" && "border-dashed")}
                  style={{ borderColor: t.svc === "free" ? "var(--color-line-2)" : "var(--st)", background: t.svc === "free" ? undefined : "var(--st-2)" }} data-live-table={t.name} data-state={t.svc} data-late={t.late || undefined}>
                  <span className="font-bold text-[16px] truncate">{t.name}</span>
                  <span className="text-[12px] font-semibold leading-tight break-words max-w-full" style={{ color: "var(--st-ink)" }}>{t.late ? "Late" : WORD[t.svc]}</span>
                  {t.mins != null && <span className="text-[11px] num text-[var(--color-label-2)]">{lasted(t.mins)}</span>}
                </Link>))}
            </div>
          </div>)}
        </Panel>}

        <Panel title="Kitchen" name="kitchen" right={<Link href="/kitchen" className="btn btn-gray !min-h-[44px] text-sm">Kitchen <ArrowRight size={15} aria-hidden /></Link>}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {([["Waiting", k.waiting, "st-new"], ["Cooking", k.cooking, "st-cook"], ["Ready", k.ready, "st-ready"], ["Late", k.late, "st-late"]] as const).map(([w, n, c]) => (
              <div key={w} className={cn("rounded-2xl py-3 px-1 text-center min-w-0", c)} style={{ background: n ? "var(--st-2)" : "var(--color-fill)" }} data-live-kitchen={w}>
                <div className="text-[26px] font-bold num leading-none" style={n ? { color: "var(--st-ink)" } : undefined}>{n}</div><div className="mt-1.5 text-[12px] font-semibold text-[var(--color-label-2)] leading-tight break-words">{w}</div>
              </div>))}
          </div>
        </Panel>

        {board.rooms.length > 0 && <Panel title="Rooms" name="rooms" right={<Link href="/rooms" className="btn btn-gray !min-h-[44px] text-sm">Rooms <ArrowRight size={15} aria-hidden /></Link>}>
          <div className="flex flex-wrap gap-2 mb-4">
            {(Object.keys(ROOM_LOOK) as RoomState[]).map((s) => { const n = board.rooms.filter((r) => roomState(r) === s).length; return n ? <span key={s} className={cn("svc-chip !min-h-[34px] !text-[13px]", ROOM_LOOK[s].cls)}>{ROOM_LOOK[s].word} <b>{n}</b></span> : null; })}
          </div>
          {floors.map((fl) => <div key={fl} className="mt-3 first:mt-0">
            {floors.length > 1 && <div className="eyebrow mb-2">{`Floor ${fl}`}</div>}
            <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(92px,1fr))]">
              {board.rooms.filter((r) => (r.floor ?? 0) === fl).map((r) => { const s = roomState(r); const L = ROOM_LOOK[s]; return (
                <div key={r.id} className={cn("rounded-2xl border-[1.5px] px-0.5 py-2 min-h-[54px] text-center min-w-0", L.cls, s === "ready" && "border-dashed")} style={{ borderColor: s === "ready" ? "var(--color-line-2)" : "var(--st)", background: s === "ready" ? undefined : "var(--st-2)" }} data-live-room={r.number} data-state={s}>
                  <div className="font-bold num truncate">{r.number}</div><div className="text-[12px] font-semibold leading-tight break-words" style={{ color: "var(--st-ink)" }}>{L.word}</div>
                </div>); })}
            </div>
          </div>)}
        </Panel>}
      </div>

      <div className="contents lg:grid gap-4 min-w-0">
        <Panel title="Today" name="today">
          {fc ? <>
            <div className="text-[28px] lg:text-[24px] xl:text-[32px] font-bold num leading-tight" data-live-range>{fc.done || fc.low === fc.high ? inr(fc.mid) : <>{inr(fc.low)} – {inr(fc.high)}</>}</div>
            <div className="mt-1 text-[13px] text-[var(--color-label-2)]">Bills by closing, an estimate</div>
          </> : <div className="text-[15px] text-[var(--color-label-2)]" data-live-learning>{`Needs ${MIN_DAYS} days of bills to estimate`}</div>}
          <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-[var(--color-separator)] pt-3 text-[15px]"><span className="text-[var(--color-label-2)]">So far</span><b className="num" data-live-sofar>{inr(Number(board.sofar))}</b></div>
        </Panel>

        <Panel title="Get ready" name="ready">
          {p.mode === "off" ? <p className="text-[15px] text-[var(--color-label-2)]">Off</p> : board.steps.length === 0 && board.jobs.length === 0 ? <p className="text-[15px] text-[var(--color-label-2)]">Nothing to get ready</p> : null}
          <ul className="grid gap-2">
            {p.mode !== "off" && board.steps.map((s) => { const I = STEP_ICON[s.kind]; const w = stepWhen(s, now); return (
              <li key={s.ref} className="flex items-center gap-3 rounded-2xl bg-[var(--color-fill)] p-3 min-w-0" data-live-step={s.kind} data-when={w}>
                <I size={20} aria-hidden className={cn("shrink-0", w === "now" ? "text-[var(--color-orange)]" : "text-[var(--color-label-2)]")} />
                <div className="min-w-0 flex-1"><div className="font-semibold text-[15px] leading-snug break-words">{s.title}</div>
                  <div className={cn("text-[13px]", w === "now" ? "font-semibold text-[var(--color-orange)]" : "text-[var(--color-label-2)]")}>{w === "now" ? "Start now" : <>Start at <span className="num">{clock(s.at)}</span></>}</div></div>
                <button type="button" disabled={busy} className="btn btn-gray !min-h-[44px] !px-3 text-sm shrink-0" onClick={() => run(() => sendStep(s.ref), "Sent")}><Send size={15} aria-hidden /> Send</button>
              </li>); })}
            {board.jobs.map((j) => (
              <li key={j.id} className="flex items-center gap-3 rounded-2xl border border-[var(--color-separator)] p-3 min-w-0" data-live-job={j.status}>
                <div className="min-w-0 flex-1"><div className="font-semibold text-[15px] leading-snug break-words">{j.title}</div>
                  <div className="text-[13px] text-[var(--color-label-2)] truncate">{j.status === "done" ? "Done" : j.status === "in_progress" ? "Started" : j.by_app ? "Sent by the app" : "Sent"}{j.who && <> · <span translate="no">{j.who}</span></>}</div></div>
                {j.status === "pending" && <button type="button" disabled={busy} className="btn btn-gray !min-h-[44px] !px-3 text-sm shrink-0" onClick={() => run(() => undoGiven("job", j.id), "Taken back")} data-live-undo><Undo2 size={15} aria-hidden /> Undo</button>}
              </li>))}
          </ul>
        </Panel>

        {out.length > 0 && <Panel title="Runs out today" name="out">
          <ul className="divide-y divide-[var(--color-separator)]">
            {out.map((d) => <li key={d.id} className="flex items-baseline gap-3 py-2.5 first:pt-0 last:pb-0 min-w-0" data-live-out={d.name}>
              <Flame size={15} aria-hidden className="shrink-0 self-center text-[var(--color-orange)]" /><span className="font-semibold min-w-0 truncate">{d.name}</span><span className="text-[13px] text-[var(--color-label-2)] shrink-0">{`${d.left} left`}</span>
              <b className={cn("ml-auto shrink-0 num text-[15px]", d.at == null && "text-[var(--color-red)]")}>{d.at == null ? "Out" : hm(d.at)}</b></li>)}
          </ul>
        </Panel>}

        <Panel title="Autopilot" name="pilot" right={<button type="button" className="btn btn-gray !min-h-[44px] !px-3 text-sm" aria-expanded={times} onClick={() => setTimes((v) => !v)} data-live-times><Settings2 size={16} aria-hidden /> Times</button>}>
          <Segmented value={p.mode} onChange={(mode) => run(() => savePilot({ mode }), "Saved")} options={[{ value: "off", label: "Off" }, { value: "suggest", label: "Suggest" }, { value: "auto", label: "Auto" }]} />
          <p className="mt-2 text-[13px] text-[var(--color-label-2)]" data-live-mode={p.mode}>{p.mode === "auto" ? "The app sends each job on time" : p.mode === "suggest" ? "The app reminds, you send" : "No reminders"}</p>
          {times && <Times key={JSON.stringify(p)} p={p} rooms={board.rooms.length > 0} save={(v) => run(() => savePilot(v), "Saved")} />}
          <div className="mt-4 border-t border-[var(--color-separator)] pt-4"><div className="flex items-center gap-2 mb-2 text-[15px] font-semibold"><SprayCan size={17} aria-hidden /> Cleaning to a free cleaner</div>
            <Segmented value={!giving ? "0" : board.clean_min === 1 ? "1" : board.clean_min === 5 ? "5" : "x"} onChange={(v) => { if (v !== "x") run(() => saveCleanAfter(Number(v)), "Saved"); }}
              options={[{ value: "0", label: "Off" }, { value: "1", label: "1 min" }, { value: "5", label: "5 min" }, ...(giving && ![1, 5].includes(board.clean_min) ? [{ value: "x", label: `${board.clean_min} min` }] : [])]} />
          </div>
          {board.given.length > 0 && <ul className="mt-3 grid gap-2">{board.given.map((g) => (
            <li key={g.id} className="flex items-center gap-3 rounded-2xl bg-[var(--color-fill)] p-3 min-w-0" data-live-given={g.kind}><div className="min-w-0 flex-1"><div className="font-semibold text-[15px] truncate">{g.place || "A table"}</div><div className="text-[13px] text-[var(--color-label-2)] truncate"><span translate="no">{g.who}</span></div></div>
              <button type="button" disabled={busy} className="btn btn-gray !min-h-[44px] !px-3 text-sm shrink-0" onClick={() => run(() => undoGiven(g.kind, g.id), "It is with you now")}><Undo2 size={15} aria-hidden /> Undo</button></li>))}</ul>}
          <p className="mt-4 text-[13px] text-[var(--color-label-2)]">Bills, refunds and cancelling: always a person</p>
        </Panel>
      </div>
    </div>
  );
}

/** From how many guests, and how long before: four numbers, saved as each is left. */
function Times({ p, rooms, save }: { p: Pilot; rooms: boolean; save: (v: Partial<Pilot>) => void }) {
  const rows: [keyof Omit<Pilot, "mode">, string, string, number, number][] = [["party_min", "Parties from", "guests", 1, 500], ["kitchen_min", "Kitchen starts", "min before", 5, 720], ["table_min", "Table set", "min before", 5, 240], ...(rooms ? [["room_min", "Room cleaned", "min before", 15, 720] as [keyof Omit<Pilot, "mode">, string, string, number, number]] : [])];
  return <div className="mt-3 grid gap-2" data-live-times-list>{rows.map(([k, l, u, min, max]) => (
    <label key={k} className="flex items-center gap-3 min-h-[44px] text-[15px]"><span className="min-w-0 flex-1">{l}</span>
      <input type="number" inputMode="numeric" min={min} max={max} defaultValue={p[k]} aria-label={l} className="!w-[84px] !min-h-[44px] text-center num" data-live-time={k}
        onBlur={(e) => { const n = Math.round(Number(e.target.value)); if (!Number.isFinite(n) || n < min || n > max) { e.target.value = String(p[k]); return; } if (n !== p[k]) save({ [k]: n }); }} />
      <span className="w-[96px] shrink-0 text-[13px] text-[var(--color-label-2)]">{u}</span></label>))}</div>;
}
