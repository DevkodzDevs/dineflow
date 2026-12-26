"use client";
import { okPhone } from "@/lib/phone";
import { useState, useTransition, useEffect, type ReactNode } from "react";
import { type LucideIcon, Phone, Bell, BellRing, Armchair, X, QrCode, UserPlus, MessageCircle, Users, CalendarClock, AlertTriangle, Check, Hourglass, Clock, Timer, ArrowRight, Hash, MessageSquareText } from "lucide-react";
import Link from "next/link";
import { waHref, firstName } from "@/lib/wa";
import { Card, useToast, cn, FlapShuffle, FlapSpell, FlapClock, FlapBreathe, PhoneInput } from "@/components/ui";
import { Say } from "@/components/ui/Say";
import { SvcHead } from "@/components/ui/Service";
import { motion } from "framer-motion";
import { listV, itemV } from "@/lib/motion";
import { useLive } from "@/lib/useLive";
import { fmtSince } from "@/lib/format";
import { addWalkin, setWalkin, holdWalkin, quote } from "./actions";
import { enqueue, sendOrQueue } from "@/lib/offline/sync";
import { reach } from "@/lib/reach";
import { pickTables, tablesLabel, seatsOf } from "@/lib/tables";
import { useOffline } from "@/lib/offline/OfflineProvider";

type T = { id: string; name: string; capacity: number; stage: "free" | "seated" | "ordered" | "eating" | "served" | "billed" | "cleaning"; age: number; mins_left: number; free_at: string };
type Pulse = { tables: T[]; free_now: number; seats_free_now: number; next_free_min: number | null; avg_dwell: number; history_days: number };
type R = { id: string; table_id: string; guest_name: string; party_size: number; at_time: string };
type W = { id: string; token: string; token_no?: number | null; name: string; phone: string | null; party: number; quoted_min: number | null; status: "waiting" | "called"; joined_at: string; table_id: string | null; table_ids?: string[] | null; note?: string | null; wa_ok?: boolean };
/** 0180: every table a guest holds — the first and the ones joined to it. */
const tablesOf = (w: { table_id: string | null; table_ids?: string[] | null }) => [w.table_id, ...(w.table_ids ?? [])].filter((x): x is string => !!x);

/* "seated": a walk-in sat down, nothing ordered yet (table_pulse, 0131). A stage this screen does not know reads as
   "in use" rather than throwing — an older screen met "seated" before it was deployed. */
const STAGE = { free: ["free", "pill-ready"], seated: ["just seated", "pill-sky"], ordered: ["ordered", "pill-pending"], eating: ["eating", "pill-preparing"], served: ["served", "pill-sky"], billed: ["bill out", "pill-gold"], cleaning: ["cleaning", "pill-sky"] } as const;
/** Minutes as a person says them: 25 min, 2h 10m, 3 days — never "34736 min". */
const dur = (m: number) => m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${Math.floor(m / 1440)} day${m >= 2880 ? "s" : ""}`;
/** 20:30:00 → 8:30 pm */
const clock = (t: string) => { const [h, mm] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
/** An order open longer than this is not a sitting, it is a table someone forgot to bill or close. */
const STALE = 12 * 60;
type Tab = "all" | "free" | "reserved" | "busy";
const PARTY = [1, 2, 3, 4, 5, 6, 8, 10];

/** A numbered step: the number in a disc, the words beside it — the add-a-guest card reads 1 · 2 · 3. */
function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 mb-2.5">
      <span className="h-7 w-7 shrink-0 rounded-full bg-[var(--color-label)] text-[var(--color-on-label)] grid place-items-center text-[13px] font-bold num" aria-hidden>{n}</span>
      <h3 className="text-[15px] font-bold leading-tight">{children}</h3>
    </div>
  );
}

/** A section's title with one plain line under it, saying what the block is for. */
function Head({ title, sub, end, icon: I, tone = "var(--color-tint)" }: { title: ReactNode; sub: string; end?: ReactNode; icon?: LucideIcon; tone?: string }) {
  return (
    <div className="flex items-start gap-3 mb-4">
      {I && <span className="h-10 w-10 shrink-0 rounded-[12px] grid place-items-center" style={{ color: tone, background: `color-mix(in srgb, ${tone} 15%, transparent)` }} aria-hidden><I size={19} /></span>}
      <div className="min-w-0 flex-1">
        <h2 className="text-[18px] font-extrabold leading-tight">{title}</h2>
        <p className="text-[13px] text-steel mt-0.5 leading-snug">{sub}</p>
      </div>
      {end}
    </div>
  );
}

/* A row action under a waiting guest: an icon in a 44px square (48 on touch); its word shows beside the icon
   once the card is wide enough to carry it (the card is an @container). */
const ACT = "h-11 [@media(pointer:coarse)]:h-12 min-w-11 [@media(pointer:coarse)]:min-w-12 px-3 shrink-0 rounded-[14px] inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)] transition-colors";

export function PulseClient({ pulse, queue, booked = [], slug, base, listed, restaurant = "", floor = [] }: { pulse: Pulse; queue: W[]; booked?: R[]; slug: string; base: string; listed: boolean; restaurant?: string; floor?: { id: string; zone: string | null; sort_order: number | null; status?: string }[] }) {
  useLive(["orders", "order_items", "bills", "dining_tables", "walkins"]);
  const toast = useToast(); const [pending, start] = useTransition(); const { online } = useOffline();
  const [party, setParty] = useState(2); const [q, setQ] = useState<number | null | undefined>(undefined);
  const [form, setForm] = useState({ name: "", phone: "", note: "" });
  /* the table picker under a guest: "hold" sets the table they will get (0164, kept in walkins.table_id — a refresh no
     longer loses it); "seat" seats a called guest who has none */
  const [seat, setSeat] = useState<{ id: string; mode: "hold" | "seat" } | null>(null);
  const pick = (w: W, mode: "hold" | "seat") => setSeat(seat?.id === w.id && seat.mode === mode ? null : { id: w.id, mode });
  /* What the host just did shows at once (2026-10-21, the owner: "Seat now, Table ready — nothing shows until I refresh"):
     the card leaves on Seat or Left, turns Called on Table ready, and the table reads "just seated" — before the
     write comes back through useLive. A write that fails puts it back. */
  const [mine, setMine] = useState<{ gone: Record<string, true>; called: Record<string, true>; sat: Record<string, true>; held: Record<string, string[]> }>({ gone: {}, called: {}, sat: {}, held: {} });
  const mark = (k: "gone" | "called" | "sat", id: string, on = true) => setMine((m) => { const x = { ...m[k] }; if (on) x[id] = true; else delete x[id]; return { ...m, [k]: x }; });
  const markHeld = (id: string, tables: string[] | null) => setMine((m) => { const x = { ...m.held }; if (tables && tables.length) x[id] = tables; else delete x[id]; return { ...m, held: x }; });
  /* 0180: the zone and floor order of each table, for picking two or three that sit together */
  const floorOf = new Map(floor.map((f) => [f.id, f]));
  const withFloor = (t: T) => ({ ...t, zone: floorOf.get(t.id)?.zone ?? "", sort_order: floorOf.get(t.id)?.sort_order ?? 0 });
  const tables: T[] = pulse.tables.map((t) => mine.sat[t.id] && t.stage === "free" ? { ...t, stage: "seated", age: 0, mins_left: Math.max(15, pulse.avg_dwell) }
    // the table's own mark (lib/floor.ts): somebody sat there with nothing ordered. 0249 says so itself, with how long
    : t.stage === "free" && floorOf.get(t.id)?.status === "occupied" ? { ...t, stage: "seated", age: 0, mins_left: Math.max(15, pulse.avg_dwell) } : t);
  const live: W[] = queue.filter((w) => !mine.gone[w.id]).map((w) => ({ ...w, status: mine.called[w.id] && w.status === "waiting" ? "called" : w.status,
    table_id: mine.held[w.id] ? mine.held[w.id][0] : w.table_id, table_ids: mine.held[w.id] ? mine.held[w.id].slice(1) : (w.table_ids ?? []) }));
  /* A table held for a waiting guest (0164: given by itself when a table that fits is free, or set by hand). It is not
     Free — it shows under Reserved as "Held · name" and is never offered to another party. */
  const heldBy = new Map(live.flatMap((w) => tablesOf(w).map((id) => [id, w] as const)));
  /* 0180: one table, or two or three joined — the first is walkins.table_id, the rest table_ids */
  const hold = (w: W, ts: T[]) => {
    const was = tablesOf(w); const label = tablesLabel(ts.map((t) => t.name)); markHeld(w.id, ts.map((t) => t.id)); setSeat(null);
    if (!online) { void enqueue("walkin_hold", { id: w.id, table: ts[0].id, more: ts.slice(1).map((t) => t.id) }, `Queue · ${w.name} ${label}`); toast(`${label} set for ${w.name}`); return; }
    start(async () => {
      // no answer at all (Wi-Fi with no internet): kept on the device, as with no line (2026-12-20)
      const r = await reach(() => sendOrQueue(() => holdWalkin(w.id, ts[0].id, ts.slice(1).map((t) => t.id)), () => enqueue("walkin_hold", { id: w.id, table: ts[0].id, more: ts.slice(1).map((t) => t.id) }, `Queue · ${w.name} ${label}`)));
      if (!r) { toast(`${label} set for ${w.name}`); return; }
      if ("error" in r && r.error) { toast(r.error, "err"); markHeld(w.id, was.length ? was : null); } else toast(`${label} set for ${w.name}`);
    });
  };
  const act = (w: W, status: "called" | "seated" | "left", tables?: T[]) => {
    if (status === "called") mark("called", w.id); else mark("gone", w.id);
    tables?.forEach((t) => mark("sat", t.id));
    if (!online) { void enqueue("walkin_set", { id: w.id, status, ...(tables?.length ? { table: tables[0].id, more: tables.slice(1).map((t) => t.id) } : {}) }, `Queue · ${w.name} ${status}`); return; }
    start(async () => {
      const r = await reach(() => sendOrQueue(() => setWalkin(w.id, status, tables?.[0]?.id, tables?.slice(1).map((t) => t.id) ?? []), () => enqueue("walkin_set", { id: w.id, status, ...(tables?.length ? { table: tables[0].id, more: tables.slice(1).map((t) => t.id) } : {}) }, `Queue · ${w.name} ${status}`)));
      if (!r) return;
      if ("error" in r && r.error) { toast(r.error, "err"); if (status === "called") mark("called", w.id, false); else mark("gone", w.id, false); tables?.forEach((t) => mark("sat", t.id, false)); }
    });
  };
  useEffect(() => { let on = true; quote(party).then((m) => { if (on) setQ(m); }, () => { /* no line: no figure, never an error screen */ }); return () => { on = false; }; }, [party, pulse]);
  const busy = tables.filter((t) => t.stage !== "free");
  /* The floor in three kinds. A free table with a booking still to come today is Reserved, not Free —
     seating a walk-in there is how a booked party ends up waiting. A table in use keeps its booking as
     a note ("next: Meera 8:30 pm"). */
  const minsOf = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const nowMin = minsOf(new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(11, 16));
  // a booking still counts for half an hour after its time — the party may be running late
  const nextBooking = (id: string) => booked.find((r) => r.table_id === id && minsOf(r.at_time) >= nowMin - 30);
  const kindOf = (t: T): Exclude<Tab, "all"> => t.stage !== "free" ? "busy" : nextBooking(t.id) || heldBy.has(t.id) || floorOf.get(t.id)?.status === "reserved" ? "reserved" : "free";
  const counts = { all: tables.length, free: 0, reserved: 0, busy: 0 } as Record<Tab, number>;
  tables.forEach((t) => { counts[kindOf(t)]++; });
  const [tab, setTab] = useState<Tab>("all");
  const order = (t: T) => kindOf(t) === "busy" ? (t.age > STALE ? -1 : t.mins_left) : kindOf(t) === "reserved" ? 1e4 : 2e4 + t.capacity;
  const shown = tables.filter((t) => tab === "all" || kindOf(t) === tab).sort((a, b) => order(a) - order(b));
  const soon = busy.filter((t) => t.age <= STALE).sort((a, b) => a.mins_left - b.mins_left).slice(0, 4);
  const STAGE_CLS: Record<T["stage"], string> = { free: "st-free", seated: "st-new", ordered: "st-new", eating: "st-cook", served: "st-eat", billed: "st-bill", cleaning: "st-clean" };
  /* The answer to "how long?", in words a host can say at the door: the free table that fits (the smallest
     one, never one held for a booking), or the wait, or why there is no figure. quote_wait answers null when
     no table seats the party, or when more parties of that size are waiting than there are tables for them. */
  /* 0180: the smallest free table that seats them, else two or three joined in one zone (lib/tables.ts — the database picks the same way) */
  const fitTs = pickTables(tables.filter((t) => kindOf(t) === "free").map(withFloor), party);
  const fit = fitTs[0];
  const bigEnough = tables.some((t) => t.capacity >= party) || pickTables(tables.map(withFloor), party).length > 0;
  const wait = q === undefined ? { tone: "st-new", big: "…", small: "Working out the wait" }
    : q === 0 ? { tone: "st-ready", big: "Seat now", small: fitTs.length ? `${tablesLabel(fitTs.map((t) => t.name))} free · seats ${seatsOf(fitTs)}` : "A table is free" }
      : q === null ? { tone: "st-cook", big: bigEnough ? "Long wait" : "No table fits", small: bigEnough ? "Many parties this size" : "Not even three joined" }
        : { tone: "st-new", big: `About ${dur(q)}`, small: fitTs.length > 1 || party > Math.max(0, ...tables.map((t) => t.capacity)) ? `for ${party} across joined tables` : `for a table of ${party}` };
  const add = () => { if (!online) { void enqueue("walkin_add", { name: form.name, phone: form.phone, party, client_id: crypto.randomUUID(), note: form.note.trim() || null }, `Queue · ${form.name}`); toast(`${form.name} added · syncs later`); setForm({ name: "", phone: "", note: "" }); return; } start(async () => { const cid = crypto.randomUUID(); const r = await reach(() => sendOrQueue(() => addWalkin(form.name, form.phone, party, form.note, cid), () => enqueue("walkin_add", { name: form.name, phone: form.phone, party, client_id: cid, note: form.note.trim() || null }, `Queue · ${form.name}`))); if (!r) { toast(`${form.name} added · syncs later`); setForm({ name: "", phone: "", note: "" }); return; } if ("error" in r) toast(r.error ?? "Could not add", "err"); else { const no = r.token_no != null ? ` · No. ${r.token_no}` : ""; toast(r.table ? `${form.name} added${no} · ${r.table} held` : `${form.name} added${no} · ~${r.quoted_min ?? "?"} min`); setForm({ name: "", phone: "", note: "" }); } }); };
  const callNow = (w: W) => act(w, "called");
  const glance = [
    { k: "free", Icon: Armchair, n: String(counts.free), of: `of ${tables.length}`, label: "Tables free to seat", tone: "var(--color-green)" },
    { k: "wait", Icon: Users, n: String(live.length), of: "", label: live.length === 1 ? "Party waiting" : "Parties waiting", tone: "var(--color-blue)" },
    { k: "sit", Icon: Timer, n: dur(pulse.avg_dwell), of: "", label: "Avg sitting time", tone: "var(--color-orange)" },
  ];

  return (
    <div>
      <SvcHead icon="pulse" title="Pulse" sub="Queue & free tables"
        actionsClassName="max-md:hidden"
        actions={<Link href="/pulse/qr" className="svc-btn quiet sm" data-joinqr-link><QrCode size={18} aria-hidden /><span>Join by QR</span></Link>} />

      {/* On a phone (2026-10-22, the owner: "not looking good"): one card instead of a full-width Join by QR bar and three
          cramped tiles — "The floor now" with Join by QR as a pill on its right, then the three figures in slim columns
          with hairlines between, the flaps at a size that fits a third of a phone. iPad and desktop keep the tiles below. */}
      <Card className="md:hidden !p-0 !rounded-[22px] overflow-hidden mb-5" data-pulse-glance="phone">
        <div className="flex items-center gap-2 pl-4 pr-2 py-2">
          <span className="h-2 w-2 rounded-full bg-[var(--color-green)] shrink-0" aria-hidden />
          <span className="flex-1 min-w-0 truncate text-[11.5px] font-bold uppercase tracking-[.12em] text-steel">The floor now</span>
          <Link href="/pulse/qr" className="relative shrink-0 h-9 !min-h-9 px-3 rounded-full inline-flex items-center gap-1.5 text-[12.5px] font-bold bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)] before:absolute before:-inset-1 before:content-['']" data-joinqr-link><QrCode size={15} aria-hidden />Join by QR</Link>
        </div>
        <div className="grid grid-cols-3 divide-x divide-[var(--color-separator)] border-t border-[var(--color-separator)]">
          {([
            ["free", Armchair, "Tables free", "var(--color-green)"],
            ["wait", Users, "Waiting", "var(--color-blue)"],
            ["sit", Timer, "Avg sitting", "var(--color-orange)"],
          ] as const).map(([k, I, word, tone]) => (
            <div key={k} className="min-w-0 px-3 pt-3 pb-3.5 flex flex-col gap-2.5" data-glance={k}>
              <span className="inline-flex items-center gap-1.5 min-w-0 text-[11.5px] font-bold" style={{ color: tone }}><I size={14} aria-hidden className="shrink-0" /><span className="truncate">{word}</span></span>
              {k === "free" ? <div className="flex items-end gap-1 min-w-0" data-glance-n={String(counts.free)}><FlapShuffle value={counts.free} pad={0} size="xs" tile="40px" bare say={`${counts.free} of ${tables.length} tables free to seat`} /><span className="text-[14px] font-semibold text-steel num pb-1">/{tables.length}</span></div>
                : k === "wait" ? <div data-glance-n={String(live.length)}><FlapBreathe value={live.length} pad={0} size="xs" tile="40px" say={`${live.length} waiting`} /></div>
                : <div className="font-display num text-[30px] leading-[40px] truncate" title="Avg sitting time">{dur(pulse.avg_dwell)}</div>}
            </div>))}
        </div>
      </Card>

      {/* the floor in three numbers, before anything else: what is free, who is waiting, how long a table takes */}
      <div className="max-md:hidden grid grid-cols-3 gap-2 sm:gap-3 mb-5" data-pulse-glance>
        {glance.map(({ k, Icon, n, of, label, tone }) => (
          <Card key={k} className="!p-3 sm:!p-4 !rounded-[20px] flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
            <span className="h-9 w-9 sm:h-11 sm:w-11 shrink-0 rounded-[12px] grid place-items-center" style={{ color: tone, background: `color-mix(in srgb, ${tone} 15%, transparent)` }}><Icon size={19} aria-hidden /></span>
            <div className="min-w-0">
              {/* 2026-10-20 flap numbers: who is waiting breathes, what is free shuffles when it changes; a duration stays words */}
              {k === "wait" ? <div className="py-1" data-glance-n={n}><FlapBreathe value={live.length} pad={0} size="xs" tile="clamp(32px, 6vw, 40px)" say={`${n} ${label}`} /></div>
                : k === "free" ? <div className="flex items-end gap-1.5 flex-wrap" data-glance-n={n}><FlapShuffle value={counts.free} pad={0} size="xs" tile="clamp(32px, 6vw, 40px)" bare say={`${n} ${of} ${label}`} /><span className="font-sans text-[12px] sm:text-[13px] font-semibold text-steel">{of}</span></div>
                : <div className="font-display num text-[22px] sm:text-[28px] leading-none truncate">{n}{of && <span className="font-sans text-[12px] sm:text-[13px] font-semibold text-steel"> {of}</span>}</div>}
              <div className="text-[12px] sm:text-[13px] text-steel mt-1 leading-tight">{label}</div>
            </div>
          </Card>
        ))}
      </div>

      {/* Left: a guest at the door, in three numbered steps — how many, who, add — with the wait as the
          answer to step 1. Right: who is waiting, each with one big next move. Side by side from lg. */}
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-5 mb-8 items-start" data-pulse-top>
        <Card className="min-w-0 !rounded-[24px] @container" data-quote>
          <Head icon={UserPlus} title="Add waiting guest" sub="We quote the wait" />

          <Step n={1}>How many people?</Step>
          <div className="grid grid-cols-4 @[34rem]:grid-cols-8 gap-2" role="group" aria-label="Party size">
            {PARTY.map((n) => <button key={n} type="button" onClick={() => setParty(n)} aria-pressed={party === n}
              className={cn("h-14 @[34rem]:h-16 rounded-[16px] font-display num text-[24px] transition-colors", party === n ? "bg-[var(--color-label)] text-[var(--color-on-label)] shadow-sm" : "bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)]")}>{n}</button>)}
          </div>
          {/* the answer: as large as the buttons above it, in the floor's colours — green to seat, blue to wait */}
          <div className={cn("mt-3 flex items-center gap-3.5 rounded-[18px] px-4 py-3.5 border", wait.tone)} style={{ background: "var(--st-2)", borderColor: "color-mix(in srgb, var(--st) 35%, transparent)" }} data-wait aria-live="polite">
            <span className="h-12 w-12 shrink-0 rounded-[14px] grid place-items-center" style={{ background: "color-mix(in srgb, var(--st) 18%, transparent)", color: "var(--st-ink)" }}>
              {q === 0 ? <Armchair size={24} aria-hidden /> : q === null ? <AlertTriangle size={22} aria-hidden /> : <Hourglass size={22} aria-hidden />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-bold" style={{ color: "var(--st-ink)" }}>For <span className="num">{party}</span> {party === 1 ? "person" : "people"}</div>
              {/* the table to seat is spelled on the flaps ("T4"); a quoted wait counts its minutes on them */}
              {q === 0 && fit ? <div className="flex items-center gap-3 mt-1 flex-wrap"><span className="font-display num text-[28px] @[28rem]:text-[34px] leading-none" style={{ color: "var(--st-ink)" }}>{wait.big}</span><FlapSpell text={fitTs.map((t) => t.name).join("+").slice(0, 8)} size="xs" tile="40px" bare tone="live" say={`table ${tablesLabel(fitTs.map((t) => t.name))}`} /></div>
                : typeof q === "number" && q > 0 && q < 100 ? <div className="flex items-end gap-2 mt-1"><span className="font-display text-[22px] leading-none pb-1" style={{ color: "var(--st-ink)" }}>About</span><FlapShuffle value={q} pad={0} size="xs" tile="40px" bare say={`about ${q} minutes`} /><span className="font-display text-[22px] leading-none pb-1" style={{ color: "var(--st-ink)" }}>min</span></div>
                : <div className="font-display num text-[28px] @[28rem]:text-[34px] leading-none mt-1" style={{ color: "var(--st-ink)" }}>{wait.big}</div>}
              <div className="text-[13px] font-semibold mt-1.5 leading-snug" style={{ color: "var(--st-ink)" }}>{wait.small}</div>
            </div>
          </div>

          <div className="mt-5"><Step n={2}>Their name and phone</Step></div>
          <div className="grid grid-cols-1 @[26rem]:grid-cols-2 gap-2">
            <input placeholder="Name" aria-label="Guest's name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="!h-12" autoComplete="off" />
            <PhoneInput placeholder="Phone (optional)" aria-label="Guest's phone (optional)" className="!h-12" value={form.phone} onValue={(v) => setForm({ ...form, phone: v })} autoComplete="off" />
          </div>
          <p className="mt-1.5 text-[12px] text-steel">Phone for WhatsApp alert</p>
          {/* 0179: one line — a pram, a wheelchair, a birthday — shown on their row and on Join by QR's list */}
          <input placeholder="Special request (optional) — pram, wheelchair, birthday" aria-label="Special request (optional)" value={form.note} maxLength={140} onChange={(e) => setForm({ ...form, note: e.target.value })} className="!h-12 mt-2" autoComplete="off" data-walkin-note />

          <div className="mt-5"><Step n={3}>Add to list</Step></div>
          <button type="button" className="svc-btn go xl w-full" disabled={!form.name.trim() || pending || !okPhone(form.phone)} onClick={add} data-add-walkin><UserPlus size={21} aria-hidden /><Say w="add_waiting" /></button>
          <p className="mt-2 text-[12px] text-steel">{pulse.history_days >= 7 ? `Learned from ${pulse.history_days} days` : "Assumes 45 min a table"}</p>
        </Card>

        <Card className="min-w-0 !rounded-[24px]" data-queue>
          <Head icon={Users} tone="var(--color-blue)" title={<>Waiting now <span className="ml-1 align-middle inline-grid place-items-center min-w-7 h-7 px-2 rounded-full bg-[var(--color-fill-2)] text-[14px] font-bold num">{live.length}</span></>}
            sub="First come, first served" />
          {live.length === 0 && (
            <div className="rounded-[20px] border border-dashed border-[var(--color-separator)] px-5 py-8 text-center">
              <span className="mx-auto h-14 w-14 rounded-[18px] grid place-items-center bg-[var(--color-fill)] text-[var(--color-label-2)]"><Users size={26} aria-hidden /></span>
              <div className="mt-3 text-[16px] font-bold">Nobody is waiting</div>
              <p className="mt-1 text-[13px] text-steel">Add here or via QR</p>
              <Link href="/pulse/qr" className="mt-3 inline-flex items-center gap-1.5 min-h-11 px-4 rounded-full bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)] text-[13px] font-semibold"><QrCode size={15} aria-hidden /> Show the door QR <ArrowRight size={14} aria-hidden /></Link>
            </div>
          )}
          <div className="space-y-2.5">
            {live.map((w, i) => {
              const wa = waHref(w.phone, `Hi ${firstName(w.name)}, your table at ${restaurant} is ready. Please come to the host stand.${slug ? ` ${base}/queue/${slug}?t=${w.token}` : ""}`);
              // the tables this guest could have: free, big enough, not held for anyone else (theirs first)
              const avail = tables.filter((t) => kindOf(t) === "free" || (kindOf(t) === "reserved" && heldBy.get(t.id)?.id === w.id)).map(withFloor);
              const fits = avail.filter((t) => t.capacity >= w.party).sort((a, b) => a.capacity - b.capacity);
              // 0180: no single table seats them → the best two or three joined in one zone, offered as one button
              const combo = fits.length ? [] : pickTables(avail, w.party);
              const mineTs = tablesOf(w).map((id) => tables.find((t) => t.id === id)).filter((t): t is T => !!t);
              const mineT = mineTs[0] ?? null; const mineLabel = tablesLabel(mineTs.map((t) => t.name));
              const called = w.status === "called";
              const open = seat?.id === w.id ? seat.mode : null;
              /* one guest (2026-10-21, the owner: "messy"): their place and name with the state on the right; the party,
                 the wait so far and what they were told as chips; then one row — the next move, Call, WhatsApp, Left —
                 every button the same height. Called turns the card green. */
              return (
                <div key={w.id} className={cn("@container rounded-[20px] border p-3.5 min-w-0 transition-colors", called ? "border-[color-mix(in_srgb,var(--color-green)_55%,transparent)] bg-[color-mix(in_srgb,var(--color-green)_7%,var(--color-bg))]" : "border-[var(--color-separator)] bg-[var(--color-bg)]")} data-walkin={w.status}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={cn("h-9 w-9 shrink-0 rounded-full grid place-items-center font-display num text-[16px]", called ? "bg-[var(--color-green)] text-[var(--color-on-tint)]" : "bg-[var(--color-fill-2)]")} aria-label={`Number ${i + 1} in line`}>{i + 1}</span>
                    <span className="font-extrabold text-[17px] truncate min-w-0 flex-1" data-walkin-name>{w.name}</span>
                    {/* 0179: the number of the day — what the board at the door shows and the voice calls */}
                    {w.token_no != null && <span className="shrink-0 inline-flex items-center gap-0.5 h-7 px-2 rounded-full bg-[var(--color-label)] text-[var(--color-on-label)] text-[12.5px] font-bold num" title="Their number on the board" data-walkin-no={w.token_no}><Hash size={12} aria-hidden />{w.token_no}</span>}
                    <span className={cn("shrink-0 inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[12px] font-bold", called ? "bg-[var(--color-green-2)] text-[var(--color-green)]" : "bg-[var(--color-orange-2)] text-[var(--color-orange)]")} data-walkin-state>
                      {called ? <><BellRing size={13} aria-hidden /> Called</> : <><Hourglass size={13} aria-hidden /> Waiting</>}
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold text-[var(--color-label-2)]">
                    <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full bg-[var(--color-fill)]"><Users size={14} aria-hidden /><span className="num">{w.party}</span> {w.party === 1 ? "guest" : "guests"}</span>
                    <span className="inline-flex items-center gap-1.5 h-8 pl-2.5 pr-1 rounded-full bg-[var(--color-fill)] num"><Clock size={14} aria-hidden /><span className="sr-only" suppressHydrationWarning>waiting {fmtSince(w.joined_at)}</span><FlapClock since={w.joined_at} hurry={w.quoted_min} late={w.quoted_min != null ? w.quoted_min + 10 : null} size="xs" tile="24px" bare /></span>
                    {w.quoted_min != null && w.quoted_min > 0 && !mineT && <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full bg-[var(--color-fill)]"><Timer size={14} aria-hidden />told <span className="num">{w.quoted_min}</span> min</span>}
                    {w.note && <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full bg-[var(--color-orange-2)] text-[var(--color-orange)] max-w-full min-w-0" title={w.note} data-walkin-note><MessageSquareText size={14} aria-hidden className="shrink-0" /><span className="truncate">{w.note}</span></span>}
                    {/* their table: held for them (green), or none free that fits yet */}
                    {mineT
                      ? <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full bg-[var(--color-green-2)] text-[var(--color-green)] font-bold" data-walkin-table={mineLabel}><Armchair size={14} aria-hidden />{mineTs.length > 1 ? "Tables" : "Table"} <span className="font-display text-[15px] leading-none">{mineLabel}</span></span>
                      : <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full bg-[var(--color-fill)] text-steel" data-walkin-table=""><Hourglass size={14} aria-hidden />No table yet</span>}
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    {/* called with a table: one tap seats them there; called with none: pick one and seat */}
                    {called && mineT
                      ? <button type="button" className="svc-btn go sm flex-1 min-w-0 !px-3 !min-h-11" onClick={() => { setSeat(null); act(w, "seated", mineTs); toast(`${w.name} seated at ${mineLabel}`); }} data-seat-walkin={mineLabel}><Armchair size={18} aria-hidden className="shrink-0" /><span className="truncate">Seat at {mineLabel}</span></button>
                      : called
                        ? <button type="button" className="svc-btn go sm flex-1 !px-3 !min-h-11" onClick={() => pick(w, "seat")} aria-expanded={open === "seat"} data-seat-walkin=""><Armchair size={18} aria-hidden /><Say w="seat_now" /></button>
                        : <button type="button" className="svc-btn go sm flex-1 !px-3 !min-h-11" onClick={() => callNow(w)} data-table-ready><Bell size={18} aria-hidden /><Say w="table_ready" /></button>}
                    <button type="button" onClick={() => pick(w, "hold")} aria-label={mineT ? `Change ${w.name}'s table` : `Set a table for ${w.name}`} aria-expanded={open === "hold"} title={mineT ? "Change table" : "Set a table"} className={ACT} data-set-table><Armchair size={18} aria-hidden /><span className="hidden @[36rem]:inline">{mineT ? "Change" : "Table"}</span></button>
                    {w.phone && <a href={`tel:${w.phone}`} aria-label={`Call ${w.name}`} title="Call" className={ACT}><Phone size={18} aria-hidden /><span className="hidden @[36rem]:inline">Call</span></a>}
                    {/* "Your table is ready" on WhatsApp, with their place-in-line link. Sending it is calling them. */}
                    {wa && <a href={wa} target="_blank" rel="noreferrer" aria-label={`Tell ${w.name} on WhatsApp their table is ready`} title="Table ready — WhatsApp" onClick={() => { if (!called) act(w, "called"); }}
                      className={cn(ACT, "text-[var(--color-green)]")}><MessageCircle size={18} aria-hidden /><span className="hidden @[36rem]:inline">WhatsApp</span></a>}
                    <button type="button" aria-label={`${w.name} left`} title="Left — take them off the list" className={cn(ACT, "text-steel hover:!bg-[var(--color-red-2)] hover:text-[var(--color-red)]")}
                      onClick={() => act(w, "left")}><X size={18} aria-hidden /><span className="hidden @[36rem]:inline">Left</span></button>
                  </div>
                  {open && <div className="mt-3 pt-3 border-t border-[var(--color-separator)]" data-seat-picker={open}>
                    <div className="text-[13px] font-semibold text-steel mb-2">{open === "seat" ? `Seat ${w.party} at` : `Table for ${w.party}`}</div>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
                      {fits.map((t) => {
                        const r = nextBooking(t.id);
                        return (
                          <button key={t.id} type="button" aria-pressed={t.id === w.table_id} className={cn("min-h-14 px-2 py-1.5 rounded-[14px] flex flex-col items-center justify-center leading-tight transition-colors", t.id === w.table_id ? "bg-[var(--color-green-2)] text-[var(--color-green)] ring-2 ring-[var(--color-green)]" : r ? "bg-[var(--color-orange-2)] hover:brightness-105" : "bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)]")} data-seat-table={t.name}
                            onClick={() => { if (open === "seat") { setSeat(null); act(w, "seated", [t]); toast(`${w.name} seated at ${t.name}`); } else if (t.id !== w.table_id || mineTs.length > 1) hold(w, [t]); else setSeat(null); }}>
                            <span className="font-display text-[20px]">{t.name}</span>
                            <span className={cn("text-[11.5px] font-semibold", r ? "text-[var(--color-orange)]" : "text-steel")}>{r ? `booked ${clock(r.at_time)}` : `seats ${t.capacity}`}</span>
                          </button>
                        );
                      })}
                      {/* 0180: the joined pair or triple, one button — "T1 + T2 · seats 8" */}
                      {combo.length > 1 && (
                        <button type="button" aria-pressed={combo.every((t) => mineTs.some((m) => m.id === t.id)) && mineTs.length === combo.length}
                          className={cn("col-span-2 min-h-14 px-3 py-1.5 rounded-[14px] flex flex-col items-center justify-center leading-tight transition-colors", combo.every((t) => mineTs.some((m) => m.id === t.id)) && mineTs.length === combo.length ? "bg-[var(--color-green-2)] text-[var(--color-green)] ring-2 ring-[var(--color-green)]" : "bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)]")} data-seat-table={tablesLabel(combo.map((t) => t.name))}
                          onClick={() => { if (open === "seat") { setSeat(null); act(w, "seated", combo as T[]); toast(`${w.name} seated at ${tablesLabel(combo.map((t) => t.name))}`); } else hold(w, combo as T[]); }}>
                          <span className="font-display text-[20px]">{tablesLabel(combo.map((t) => t.name))}</span>
                          <span className="text-[11.5px] font-semibold text-steel">joined · seats {seatsOf(combo)}</span>
                        </button>
                      )}
                    </div>
                    {fits.length === 0 && combo.length === 0 && <p className="text-[13px] text-steel">No table fits yet — not even joined</p>}
                  </div>}
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* the tables that free next — what a host quoting a wait looks at */}
      {/* the two floor sections are cards like the two above, each head with its icon (2026-10-21, the owner: "messy") */}
      <Card className="mb-5 min-w-0 !rounded-[24px]" data-frees-next>
        <Head icon={Timer} tone="var(--color-orange)" title="Freeing up next" sub="For “how long?”" />
        {soon.length === 0 ? <div className="rounded-[18px] border border-dashed border-[var(--color-separator)] px-4 py-4 flex items-center gap-3" data-frees-empty>
            <span className="h-10 w-10 shrink-0 rounded-[12px] grid place-items-center bg-[var(--color-fill)] text-[var(--color-label-2)]">{busy.length ? <AlertTriangle size={18} aria-hidden /> : <Check size={18} aria-hidden />}</span>
            <p className="text-[14px] text-[var(--color-label-2)] leading-snug">{busy.length ? "Only stale tables open" : "All tables free"}</p>
          </div> : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {soon.map((t) => (
              <div key={t.id} className={cn("rounded-[20px] border-2 p-3.5 min-w-0", STAGE_CLS[t.stage])} style={{ borderColor: "var(--st)", background: "var(--st-2)" }}>
                <div className="flex items-center justify-between gap-1"><span className="font-display text-[28px] leading-none truncate">{t.name}</span><span className="text-[13px] font-bold text-steel inline-flex items-center gap-1 shrink-0"><Users size={14} aria-hidden />{t.capacity}</span></div>
                <div className="mt-2 num text-[16px] font-extrabold" style={{ color: "var(--st-ink)" }}>{t.mins_left <= 0 ? "any minute" : `in ${dur(t.mins_left)}`}</div>
                <div className="text-[12px] font-semibold text-steel mt-0.5">{(STAGE[t.stage] ?? ["in use"])[0]}</div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="min-w-0 !rounded-[24px]" data-every-table>
        <Head icon={Armchair} tone="var(--color-green)" title="Every table" sub="Free, booked, in use"
          end={<span className="text-[12.5px] font-semibold text-steel num shrink-0 mt-1 hidden sm:block">{busy.length} in use · {tables.filter((t) => kindOf(t) === "free").reduce((n, t) => n + t.capacity, 0)} seats free</span>} />
        {/* Free · Reserved · In use as tabs, each with its count; the tables as tiles you can read
            from across the floor. In use is sorted by when it frees (a forgotten table first). */}
        <div role="tablist" aria-label="Tables" className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[var(--color-fill)] mb-3 max-w-[40rem]">
          {([["all", "All"], ["free", "Free"], ["reserved", "Reserved"], ["busy", "In use"]] as const).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cn("!min-h-[52px] sm:!min-h-[44px] rounded-xl px-1 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[12.5px] sm:text-[13px] font-semibold transition-colors min-w-0",
                tab === k ? "bg-[var(--color-label)] text-[var(--color-on-label)] shadow-sm" : "text-[var(--color-label-2)] hover:text-[var(--color-label)]")}>
              <span className="truncate max-w-full">{label}</span>
              <span className={cn("num text-[11px] min-w-5 h-5 px-1.5 rounded-full grid place-items-center", tab === k ? "bg-[color-mix(in_srgb,var(--color-on-label)_18%,transparent)]" : "bg-[var(--color-fill-2)]")}>{counts[k]}</span>
            </button>
          ))}
        </div>
        <motion.div key={tab} className="grid gap-2.5 grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]" variants={listV} initial="hidden" animate="show">
          {shown.map((t) => {
            const kind = kindOf(t); const r = nextBooking(t.id); const stale = kind === "busy" && t.age > STALE;
            const share = kind === "busy" && !stale ? Math.min(100, Math.round((t.age / Math.max(1, t.age + t.mins_left)) * 100)) : 0;
            return (
              <motion.div key={t.id} variants={itemV} data-table={kind}
                className={cn("min-w-0 rounded-2xl border p-3.5 flex flex-col gap-2.5",
                  stale ? cn("border-[color-mix(in_srgb,var(--color-orange)_70%,transparent)] bg-[color-mix(in_srgb,var(--color-orange)_9%,var(--color-bg-2))]", STAGE_CLS[t.stage])
                    : kind === "free" ? "border-dashed border-[var(--color-line-2)] bg-[var(--color-bg-2)]"
                      : kind === "reserved" ? "border-dashed border-[var(--color-orange)] bg-[var(--color-orange-2)]"
                        : cn("border-[var(--st)] bg-[var(--st-2)]", STAGE_CLS[t.stage]))}>
                <div className="flex items-center gap-2">
                  <span className="font-display text-[24px] leading-none truncate">{t.name}</span>
                  <span className="ml-auto inline-flex items-center gap-1 h-6 px-2 rounded-full bg-[var(--color-fill-2)] text-[11.5px] font-semibold text-[var(--color-label-2)] num shrink-0" title={`Seats ${t.capacity}`}><Users size={12} aria-hidden />{t.capacity}</span>
                </div>
                {kind === "free" && <>
                  <span className="self-start inline-flex items-center gap-1 h-6 px-2.5 rounded-full text-[11.5px] font-bold bg-[var(--color-green-2)] text-[var(--color-green)]"><Check size={12} strokeWidth={3} aria-hidden />Free</span>
                  <span className="text-[13px] text-[var(--color-label-2)]">Ready to seat</span>
                </>}
                {kind === "reserved" && !r && heldBy.get(t.id) && <>
                  <span className="self-start inline-flex items-center gap-1 h-6 px-2.5 rounded-full text-[11.5px] font-bold bg-[var(--color-bg-2)] text-[var(--color-orange)]" data-held><Hourglass size={12} aria-hidden />Held</span>
                  <span className="text-[13px] min-w-0"><span className="font-semibold truncate block">{heldBy.get(t.id)!.name}</span><span className="text-[var(--color-label-2)]">party of {heldBy.get(t.id)!.party}</span></span>
                </>}
                {kind === "reserved" && !r && !heldBy.get(t.id) && <span className="self-start inline-flex items-center gap-1 h-6 px-2.5 rounded-full text-[11.5px] font-bold bg-[var(--color-bg-2)] text-[var(--color-orange)]" data-marked><CalendarClock size={12} aria-hidden />Reserved</span>}
                {kind === "reserved" && r && <>
                  <span className="self-start inline-flex items-center gap-1 h-6 px-2.5 rounded-full text-[11.5px] font-bold bg-[var(--color-bg-2)] text-[var(--color-orange)]"><CalendarClock size={12} aria-hidden />Reserved · {clock(r.at_time)}</span>
                  <span className="text-[13px] min-w-0"><span className="font-semibold truncate block">{r.guest_name}</span><span className="text-[var(--color-label-2)]">party of {r.party_size}</span></span>
                </>}
                {kind === "busy" && <>
                  <span className="self-start inline-flex items-center h-6 px-2.5 rounded-full text-[11.5px] font-bold bg-[var(--color-fill-2)]" style={{ color: "var(--st-ink)" }}>{(STAGE[t.stage] ?? ["in use"])[0]}</span>
                  {/* a table open past a service (2026-10-23, the owner: "make it like the other card"): the same build as a
                      sitting — the time big, a tag where "frees ~" sits, a full bar — in amber, and the move in one line */}
                  {stale
                    ? <div data-stale>
                        <div className="flex items-baseline justify-between gap-2"><span className="num text-[20px] font-semibold leading-none text-[var(--color-orange)]">{dur(t.age)}</span><span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[var(--color-orange)]"><AlertTriangle size={12} aria-hidden />overdue</span></div>
                        <div className="h-1.5 rounded-full bg-[var(--color-orange)] mt-2" aria-hidden />
                        <div className="text-[11.5px] text-[var(--color-label-2)] mt-1.5">Bill or close it</div>
                      </div>
                    : <div>
                        <div className="flex items-baseline justify-between gap-2"><span className="num text-[20px] font-semibold leading-none">{dur(t.mins_left)}</span><span className="text-[11.5px] text-[var(--color-label-2)] num">frees ~{t.free_at}</span></div>
                        <div className="h-1.5 rounded-full bg-[var(--color-fill-2)] overflow-hidden mt-2"><div className="h-full rounded-full" style={{ width: `${share}%`, background: "var(--st)" }} /></div>
                        <div className="text-[11.5px] text-[var(--color-label-2)] mt-1.5">{t.stage === "cleaning" ? "waiting" : "seated"} {dur(t.age)}{t.stage === "cleaning" ? "" : " ago"}</div>
                      </div>}
                  {r && <span className="text-[11.5px] text-[var(--color-orange)] font-semibold truncate">Next: {r.guest_name} · {clock(r.at_time)}</span>}
                </>}
              </motion.div>
            );
          })}
          {shown.length === 0 && <div className="col-span-full rounded-2xl border border-dashed border-[var(--color-separator)] p-6 text-center text-sm text-[var(--color-label-2)]">
            {tab === "free" ? "None free" : tab === "reserved" ? "No bookings today" : tab === "busy" ? "All tables free" : "Add tables in Settings"}
          </div>}
        </motion.div>
      </Card>
      {/* Join by QR moved to its own screen (/pulse/qr, 2026-10-20); `listed` stays a prop for the link's wording */}
      {!listed && <p className="mt-6 text-[12.5px] text-steel">Join by QR is off — <Link href="/pulse/qr" className="font-semibold text-[var(--color-tint)] inline-flex min-h-11 min-w-11 items-center -my-3">turn on</Link></p>}
    </div>
  );
}
