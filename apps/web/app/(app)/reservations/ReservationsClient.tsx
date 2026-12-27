"use client";
import { isMobile } from "@/lib/phone";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Users, Phone, X, Armchair, BedDouble, Plus, Star, PartyPopper, Percent, ChevronLeft, ChevronRight, MessageCircle, Clock, AlarmClock, MoreHorizontal, ClipboardList, Check, CalendarDays, List, Undo2, CloudOff } from "lucide-react";
import { waHref, waDate, waTime, firstName } from "@/lib/wa";
import { Button, Card, Field, Pill, Sheet, cn, Empty, useToast, FlapClock, ask, PhoneInput } from "@/components/ui";
import { Say } from "@/components/ui/Say";
import { SvcHead } from "@/components/ui/Service";
import { useLive } from "@/lib/useLive";
import { tableParam } from "@/lib/tableLink";
import { replyReview, draftReviewReply } from "./actions";
import { addReservationAnywhere, setReservationAnywhere, type AddShow } from "@/lib/offline/reserve";
import { lineOnly } from "@/lib/offline/sync";
import { useJobs } from "@/lib/offline/useJobs";
import { useOffline, offLead } from "@/lib/offline/OfflineProvider";
import { AiButton } from "@/components/ui/AiButton";
import { Calendar, type Day } from "./Calendar";

type R = { id: string; reservation_no: number; guest_name: string; guest_phone: string; on_date: string; at_time: string; party_size: number; occasion: string | null; note: string | null; status: string; table_id: string | null; offer_label: string | null; discount_pct: number; source: string; created_at: string;
  booking_id?: string | null; stay?: { id: string; rooms: { number: string } | null; guests: { full_name: string } | null } | null;
  /** 0240: a change to it is still on this device — the card shows it as it will be */
  onDevice?: boolean };
/** Someone staying now (page.tsx), for New booking's Room. */
export type Stay = { id: string; room: string; guest: string; phone: string };
type T = { id: string; name: string; capacity: number; status: string; busy?: "cleaning" | "order" | null };
/** a live booking with a table, from today on (page.tsx) — what makes a table not free for New booking */
export type Taken = { id: string; table_id: string; on_date: string; at_time: string };
/** a table is taken this many minutes either side of another booking on it (0154 holds one 30 min before; a sitting runs ~90) */
const SLOT = 90;
type V = { id: string; guest_name: string | null; rating: number; body: string | null; reply: string | null; created_at: string };
type Kind = "coming" | "late" | "seated";
/** minutes into the day, in India — a booking's time is the restaurant's wall clock */
const nowIST = () => { const [h, m] = new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour12: false }).split(":").map(Number); return h * 60 + m; };
const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
/** a booking this many minutes past its time, not yet seated, is late */
const LATE_AFTER = 15;

/**
 * Who is coming to eat (globals.css SIMPLE SERVICE): one panel with the month, the chosen day's numbers and a rail of
 * the next seven days, then the chips for Coming (blue), Late (red) and At table (green) beside the Day · Month · Reviews
 * switch; then one card per
 * booking — the time big, the name, how many — with Seat now, a call and the WhatsApp confirmation. The
 * month grid and the guests' reviews are the other two tabs.
 */
export function ReservationsClient({ day, today, days, list: served, tables, reviews, month, ai = false, restaurant = "", stays = [], openNew = null, taken: takenServed = [] }: { day: string; today: string; days: { date: string; n: number }[]; list: R[]; tables: T[]; reviews: V[]; month: Day[]; ai?: boolean; restaurant?: string; stays?: Stay[]; openNew?: { stay: string } | null; taken?: Taken[] }) {
  const toast = useToast(); const [pending, start] = useTransition();
  /* 0240: what is still on this device (it outlives a reload). A change to a booking shows the booking as it will be once it has
     gone — seated, done, cancelled — with "On this device"; a new booking has no number yet and is listed above the cards; a
     table it took is not offered again. One held for a person (a refusal) is shown as the server has it. */
  const { online, why } = useOffline();
  const jobs = useJobs().filter((j) => !j.held).sort((a, b) => a.at - b.at);
  const queuedSet = new Map<string, { status: string; table: string | null }>();
  for (const j of jobs) if (j.kind === "reservation_set") { const a = j.args as { id: string; status: string; table?: string | null }; queuedSet.set(a.id, { status: a.status, table: a.table ?? queuedSet.get(a.id)?.table ?? null }); }
  const queuedNew = jobs.filter((j) => j.kind === "reservation_add").map((j) => ({ id: j.id, ...(j.args as { name: string; date: string; time: string; party: number; table: string | null }), tableName: (j.show as AddShow | undefined)?.tableName ?? null }));
  const list = served.map((r) => { const q = queuedSet.get(r.id); return q ? { ...r, status: q.status, table_id: q.table ?? r.table_id, onDevice: true } : r; });
  const taken: Taken[] = [...takenServed, ...queuedNew.filter((q) => q.table).map((q) => ({ id: q.id, table_id: q.table!, on_date: q.date, at_time: q.time }))];
  const seatedHere = new Set([...queuedSet.values()].filter((q) => q.status === "seated" && q.table).map((q) => q.table!));
  const dayNew = queuedNew.filter((q) => q.date === day);
  const [tab, setTab] = useState<"day" | "month" | "reviews">("day");
  const opened = openNew ? stays.find((x) => x.id === openNew.stay) : undefined;
  const [walkIn, setWalkIn] = useState(!!openNew); const [seating, setSeating] = useState<R | null>(null);
  const [w, setW] = useState({ name: opened?.guest ?? "", phone: opened?.phone ?? "", date: day, time: "19:30", party: 2, note: "", table: "", stay: opened?.id ?? "" });
  const [replyTo, setReplyTo] = useState<V | null>(null); const [reply, setReply] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [more, setMore] = useState<string | null>(null);
  const [only, setOnly] = useState<Kind | null>(null);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(nowIST()); const t = setInterval(() => setNow(nowIST()), 30000); return () => clearInterval(t); }, []);
  useLive(["reservations"], 30000);

  /* New booking's Table offers only a free table (2026-11-04, the owner: "only show free tables in the dropdown"): one that seats
     the party, with no other live booking on it within SLOT minutes of the chosen time that day, and — for a time within SLOT of
     now today — no order open on it, not being cleaned and not in use. Auto stays: one that fits is given when the time comes. */
  const busyWhy = (t: T): string | null => {
    if (!w.date || !w.time) return null;
    const at = mins(w.time);
    const hit = taken.find((x) => x.table_id === t.id && x.on_date === w.date && Math.abs(mins(x.at_time) - at) < SLOT);
    if (hit) return `booked ${hit.at_time.slice(0, 5)}`;
    if (w.date === today && now !== null && at - now < SLOT && at - now > -SLOT) {
      if (t.busy === "cleaning") return "being cleaned";
      if (t.busy === "order" || t.status === "occupied") return "in use";
    }
    return null;
  };
  const freeTables = tables.filter((t) => t.capacity >= w.party && !busyWhy(t));
  const fitting = tables.filter((t) => t.capacity >= w.party).length;
  // a table chosen, then made busy by another date or time (or a bigger party), goes back to Auto
  const chosenOk = !w.table || freeTables.some((t) => t.id === w.table);
  useEffect(() => { if (!chosenOk) setW((x) => ({ ...x, table: "" })); }, [chosenOk]);

  const lateBy = (r: R) => (now !== null && r.on_date === today ? now - mins(r.at_time) : -1);
  const kindOf = (r: R): Kind | null => r.status === "seated" ? "seated" : ["requested", "confirmed"].includes(r.status) ? (lateBy(r) > LATE_AFTER ? "late" : "coming") : null;
  const live = list.filter((r) => kindOf(r));
  const count = (k: Kind) => live.filter((r) => kindOf(r) === k).length;
  // late first (they are standing at the door or not coming), then by time; the seated after
  const order: Record<Kind, number> = { late: 0, coming: 1, seated: 2 };
  const shown = live.filter((r) => !only || kindOf(r) === only).sort((a, b) => order[kindOf(a)!] - order[kindOf(b)!] || a.at_time.localeCompare(b.at_time));
  const covers = list.filter((r) => r.status !== "cancelled" && r.status !== "no_show").reduce((t, r) => t + r.party_size, 0);
  // the panel's heading: the month the seven days sit in, and the chosen day with its tables and guests
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { ...o, timeZone: "UTC" });
  const first = days[0]?.date ?? day, last = days[days.length - 1]?.date ?? day;
  const monthLabel = first.slice(0, 7) === last.slice(0, 7) ? fmt(first, { month: "long", year: "numeric" }) : `${fmt(first, { month: "short" })} – ${fmt(last, { month: "short", year: "numeric" })}`;
  const dayLabel = day === today ? `Today, ${fmt(day, { day: "numeric", month: "short" })}` : fmt(day, { weekday: "short", day: "numeric", month: "short" });
  const dayTables = days.find((d) => d.date === day)?.n ?? list.filter((r) => r.status !== "cancelled" && r.status !== "no_show").length;
  const move = (d: number) => { const x = new Date(`${day}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return `/reservations?date=${x.toISOString().slice(0, 10)}`; };
  // 0240: kept on this device with no line, and sent — once, in order — when it is back
  const act = (r: R, status: "seated" | "completed" | "cancelled" | "no_show", table?: string) => start(async () => { const x = await setReservationAnywhere(r, status, table); if ("error" in x) toast(x.error!, "err"); else { toast(`${status === "seated" ? `${r.guest_name} seated` : `Marked ${status.replace("_", " ")}`}${"queued" in x ? " — saved on this device, sent when the line is back" : ""}`); setSeating(null); setMore(null); } });
  const K: Record<Kind, { cls: string; w: "coming" | "late" | "at_table"; Icon: typeof Clock }> = { coming: { cls: "st-new", w: "coming", Icon: Clock }, late: { cls: "st-late", w: "late", Icon: AlarmClock }, seated: { cls: "st-ready", w: "at_table", Icon: Armchair } };

  /** one booking: the time big, who and how many, where it stands; Seat now, a call, the WhatsApp confirmation */
  const card = (r: R, i: number) => {
    const k = kindOf(r)!; const meta = K[k]; const [h, mm] = r.at_time.split(":").map(Number); const late = lateBy(r);
    const wa = ["requested", "confirmed"].includes(r.status) ? waHref(r.guest_phone, `Hi ${firstName(r.guest_name)}, your table for ${r.party_size} at ${restaurant} is confirmed for ${waDate(r.on_date)} at ${waTime(r.at_time)}. Booking #${r.reservation_no}. See you soon!`) : null;
    const tbl = r.table_id ? tables.find((t) => t.id === r.table_id) : null;
    return (
      <motion.div key={r.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: .97 }} transition={{ delay: Math.min(i, 8) * 0.02 }}
        className={cn("feather !rounded-[22px] relative overflow-hidden p-4 pl-5 min-w-0", meta.cls)} data-res={r.id} data-kind={k}>
        <span aria-hidden className="absolute inset-y-0 left-0 w-[5px]" style={{ background: "var(--st)" }} />
        <div className="flex items-start gap-3 min-w-0">
          <div className="text-center shrink-0 min-w-[4.5rem] flex flex-col items-center">
            {/* 2026-10-20: the booking time on flap tiles (Flap.tsx); AM/PM stays the line under it */}
            <div className="leading-none" data-res-time={`${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")}`}><FlapClock at={r.at_time} half={false} size="xs" tile="32px" bare say={`${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`} /></div>
            <div className="mt-1 text-[12px] font-bold text-steel">{h < 12 ? "AM" : "PM"}</div>
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-extrabold text-[17px] leading-tight line-clamp-2 break-words">{r.guest_name}</div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] font-semibold text-steel">
              <span className="inline-flex items-center gap-1"><Users size={15} aria-hidden />{r.party_size}</span>
              {/* the table chosen, or given when its time came (0154) */}
              {tbl && r.status !== "seated" && <span className="inline-flex items-center gap-1" data-res-table><Armchair size={14} aria-hidden />{tbl.name}</span>}
              {/* staying here (0157): their room, so the bill can go to it */}
              {r.stay?.rooms?.number && <span className="inline-flex items-center gap-1 text-[var(--color-violet)]" data-res-room><BedDouble size={14} aria-hidden />Room {r.stay.rooms.number}</span>}
              {r.occasion && <span className="inline-flex items-center gap-1"><PartyPopper size={14} aria-hidden />{r.occasion}</span>}
              {r.offer_label && <span className="inline-flex items-center gap-1 text-[var(--color-orange)]"><Percent size={13} aria-hidden />{r.discount_pct}% off</span>}
              {r.onDevice && <span className="inline-flex items-center gap-1 text-[var(--color-label)]" data-res-device><CloudOff size={14} aria-hidden />On this device</span>}
            </div>
            {r.note && <p className="text-[13px] text-steel mt-1 truncate">“{r.note}”</p>}
          </div>
          <span className={cn("svc-chip lone !min-h-8 !text-[13px] !px-3 shrink-0", meta.cls)}><meta.Icon size={14} aria-hidden />{k === "late" ? <span className="num">Late {late} min</span> : k === "seated" && tbl ? <span>At {tbl.name}</span> : <Say w={meta.w} start />}</span>
        </div>
        <div className="mt-3.5 flex items-center gap-2">
          {r.status === "seated"
            ? <>{tbl ? <Link href={`/orders/new?table=${tableParam(tbl.id, tables)}`} className="svc-btn quiet sm flex-1"><ClipboardList size={18} aria-hidden /><Say w="take_order" /></Link> : null}
                <button type="button" className={cn("svc-btn quiet sm", !tbl && "flex-1")} disabled={pending} onClick={() => act(r, "completed")}><Check size={18} aria-hidden /> Done</button></>
            : <button type="button" className="svc-btn go sm flex-1" onClick={() => setSeating(r)} data-seat><Armchair size={18} aria-hidden /><Say w="seat_now" /></button>}
          <a href={`tel:${r.guest_phone}`} aria-label={`Call ${r.guest_name}`} title="Call" className="h-11 w-11 [@media(pointer:coarse)]:h-12 [@media(pointer:coarse)]:w-12 shrink-0 rounded-[14px] grid place-items-center bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)]"><Phone size={18} /></a>
          {wa && <a href={wa} target="_blank" rel="noreferrer" aria-label={`Send ${r.guest_name} the confirmation on WhatsApp`} title="Confirm on WhatsApp" className="h-11 w-11 [@media(pointer:coarse)]:h-12 [@media(pointer:coarse)]:w-12 shrink-0 rounded-[14px] grid place-items-center bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)] text-[var(--color-green)]"><MessageCircle size={18} /></a>}
          {r.status !== "seated" && <button type="button" onClick={() => setMore((x) => (x === r.id ? null : r.id))} aria-expanded={more === r.id} aria-label={`More for ${r.guest_name}`} className="h-11 w-11 [@media(pointer:coarse)]:h-12 [@media(pointer:coarse)]:w-12 shrink-0 rounded-[14px] grid place-items-center bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)]"><MoreHorizontal size={18} /></button>}
        </div>
        {more === r.id && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" className="svc-btn quiet sm" disabled={pending} onClick={() => act(r, "no_show")}>Did not come</button>
            <button type="button" className="svc-btn no sm" disabled={pending} onClick={async () => { if (await ask({ title: "Cancel booking?", body: `${r.guest_name}'s booking is cancelled.`, ok: "Cancel booking", cancel: "Keep it", tone: "danger", icon: "alert" })) act(r, "cancelled"); }}><X size={16} aria-hidden /> Cancel booking</button>
          </div>
        )}
      </motion.div>
    );
  };

  return (
    <>
      <SvcHead icon="reservations" title="Reservations" sub="Seat on arrival"
        actions={<button type="button" className="svc-btn go sm !px-5" onClick={() => { setW((x) => ({ ...x, date: day })); setWalkIn(true); }} data-new-booking><Plus size={19} aria-hidden /><Say w="new_booking" /></button>} />

      {/* one panel for "which day, and what to show": the month and the chosen day's numbers with the day arrows, the
          next seven days as a rail of day pills (seven across at every width — 47px each on a 412 phone), then the
          state chips and the Day · Month · Reviews switch on one bar (2026-10-20) */}
      <section className="feather !rounded-[24px] p-3 sm:p-4 mb-5 min-w-0" data-res-top>
        {/* the month with the day arrows joined on the right, then the chosen day's line with Today beside it — on a
            phone the summary ran under a Today button and two arrows on one row (2026-10-21, the owner: "messy") */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-[16px] sm:text-[18px] font-extrabold leading-tight min-w-0 flex-1" data-month-label>
            <CalendarDays size={17} className="shrink-0 text-steel" aria-hidden /><span className="truncate">{monthLabel}</span>
          </div>
          <div className="shrink-0 flex items-center rounded-[14px] bg-[var(--color-fill)] p-0.5" data-day-arrows>
            <Link href={move(-1)} aria-label="Previous day" className="h-10 w-11 [@media(pointer:coarse)]:h-11 grid place-items-center rounded-[12px] hover:bg-[var(--color-fill-2)]"><ChevronLeft size={19} /></Link>
            <span className="h-5 w-px bg-[var(--color-separator)]" aria-hidden />
            <Link href={move(1)} aria-label="Next day" className="h-10 w-11 [@media(pointer:coarse)]:h-11 grid place-items-center rounded-[12px] hover:bg-[var(--color-fill-2)]"><ChevronRight size={19} /></Link>
          </div>
        </div>
        <div className="mt-1.5 flex items-center gap-2 min-w-0">
          <div className="min-w-0 flex-1 text-[12.5px] sm:text-[13px] font-semibold text-steel num truncate" data-day-summary>
            {dayLabel}<span aria-hidden> · </span>{dayTables} table{dayTables === 1 ? "" : "s"}
            {covers > 0 && <><span aria-hidden> · </span><span data-guests>{covers} guest{covers === 1 ? "" : "s"}</span></>}
          </div>
          {day !== today && <Link href={`/reservations?date=${today}`} className="relative shrink-0 h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-[12.5px] font-bold bg-[color-mix(in_srgb,var(--color-tint)_14%,transparent)] text-[var(--color-tint)] before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']" data-today-jump>
            <Undo2 size={14} aria-hidden />Today</Link>}
        </div>

        {/* the next seven days: the chosen one solid, today ringed in the tint, an empty day quieter; a busy day shows
            up to three dots on a phone and "n tables" from sm (the words stay for a screen reader on a phone) */}
        <div className="mt-3 grid grid-cols-7 gap-1 sm:gap-2 min-w-0" data-days>
          {days.map((d) => {
            const on = d.date === day; const isToday = d.date === today; const dt = new Date(`${d.date}T00:00:00Z`);
            return (
              <Link key={d.date} href={`/reservations?date=${d.date}`} aria-current={on ? "date" : undefined} data-day={d.date} data-busy={d.n > 0 || undefined}
                className={cn("min-w-0 min-h-[62px] sm:min-h-[86px] rounded-[15px] sm:rounded-[18px] flex flex-col items-center justify-center gap-1 px-0.5 transition-colors",
                  on ? "bg-[var(--color-label)] text-[var(--color-on-label)] shadow-[var(--shadow-card)]" : "bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)]",
                  !on && isToday && "shadow-[inset_0_0_0_2px_var(--color-tint)]")}>
                <span className={cn("text-[10px] sm:text-[11.5px] font-extrabold uppercase tracking-[.06em] leading-none max-w-full truncate", !on && (isToday ? "text-[var(--color-tint)]" : "text-steel"))}>
                  {isToday ? "Today" : dt.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" })}</span>
                <span className={cn("font-display num text-[21px] sm:text-[30px] leading-none", !on && d.n === 0 && "text-[var(--color-label-2)]")}>{dt.getUTCDate()}</span>
                <span className="h-1.5 flex items-center gap-[3px] sm:hidden" aria-hidden>
                  {Array.from({ length: Math.min(d.n, 3) }, (_, i) => <span key={i} className={cn("h-1.5 w-1.5 rounded-full", on ? "bg-[var(--color-on-label)]" : "bg-[var(--color-tint)]")} />)}
                </span>
                <span className={cn("max-sm:sr-only text-[11.5px] font-bold num leading-none", on ? "opacity-75" : d.n ? "text-[var(--color-label-2)]" : "text-[var(--color-label-3)]")}>{d.n} table{d.n === 1 ? "" : "s"}</span>
              </Link>
            );
          })}
        </div>

        {/* the chips filter the list; the switch picks Day, Month or Reviews — one bar, or two rows on a phone */}
        <div className="mt-3 pt-3 border-t border-[var(--color-separator)] flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3 min-w-0">
          <div className="grid grid-flow-col auto-cols-fr gap-2 sm:flex sm:flex-wrap min-w-0" data-res-chips>
            {(["coming", "late", "seated"] as Kind[]).map((k) => { const meta = K[k]; const n = count(k); if (k === "late" && !n) return null; return (
              <button key={k} type="button" onClick={() => setOnly((x) => (x === k ? null : k))} aria-pressed={only === k} className={cn("svc-chip min-w-0 [@media(pointer:coarse)]:!min-h-11 max-sm:justify-center max-sm:!px-2 max-sm:!gap-1.5 max-sm:!text-[13px]", meta.cls)} data-state-chip={k}><meta.Icon size={15} aria-hidden className="shrink-0" /><Say w={meta.w} start /><b className="num shrink-0">{n}</b></button>
            ); })}
          </div>
          <div role="tablist" aria-label="Show" className="sm:ml-auto grid grid-cols-3 sm:inline-grid sm:auto-cols-max sm:grid-flow-col gap-1 p-1 rounded-[16px] bg-[var(--color-fill)] min-w-0" data-res-tabs>
            {([["day", "Day", List], ["month", "Month", CalendarDays], ["reviews", "Reviews", Star]] as const).map(([v, label, Icon]) => (
              <button key={v} type="button" role="tab" aria-selected={tab === v} data-on={tab === v} data-tab={v} onClick={() => setTab(v)}
                className={cn("!min-h-10 [@media(pointer:coarse)]:!min-h-11 min-w-0 px-3 sm:px-4 rounded-[12px] inline-flex items-center justify-center gap-1.5 text-[14px] font-bold transition-colors",
                  tab === v ? "bg-[var(--color-label)] text-[var(--color-on-label)] shadow-[0_2px_8px_-3px_rgb(0_0_0/.45)]" : "text-steel hover:text-[var(--color-label)]")}>
                <Icon size={15} className="shrink-0" aria-hidden /><span className="truncate">{label}</span>
                {v === "reviews" && reviews.length > 0 && <b className={cn("num shrink-0 min-w-5 h-5 px-1.5 rounded-full grid place-items-center text-[11.5px]", tab === v ? "bg-[color-mix(in_srgb,var(--color-on-label)_16%,transparent)]" : "bg-[var(--color-fill-2)]")}>{reviews.length}</b>}
              </button>))}
          </div>
        </div>
      </section>

      {!online && <p className="mb-4 rounded-2xl bg-[var(--color-orange-2)] text-[var(--color-label)] border-l-4 border-[var(--color-orange)] px-4 py-3 text-[13.5px] font-semibold" role="status" data-offline-res>{offLead(why)} — new bookings, seating, done, did not come and cancelling are kept on this device and sent when the line is back. Replying to a review waits for the line.</p>}
      {/* 0240: new bookings taken with no line — no number yet; seated once they have gone */}
      {tab === "day" && dayNew.length > 0 && (
        <section className="mb-4 rounded-2xl bg-[var(--color-green-2)] text-[var(--color-label)] border-l-4 border-[var(--color-green)] px-4 py-3 min-w-0" role="status" data-res-device-new={dayNew.length}>
          <div className="text-[13.5px] font-semibold flex items-center gap-1.5"><CloudOff size={15} className="shrink-0" aria-hidden />On this device, not sent yet · {dayNew.length === 1 ? "1 new booking" : `${dayNew.length} new bookings`}</div>
          <ul className="mt-1.5 space-y-1 text-[13.5px]">
            {dayNew.map((q) => <li key={q.id} className="flex items-baseline gap-2 min-w-0"><b className="num shrink-0">{q.time.slice(0, 5)}</b><span className="truncate font-semibold">{q.name}</span><span className="shrink-0">· <span className="num">{q.party}</span>{q.tableName ? ` · ${q.tableName}` : ""}</span></li>)}
          </ul>
          <p className="mt-1.5 text-[12.5px]">It is numbered when the line is back — seat it once it has gone.</p>
        </section>
      )}
      {tab === "day" ? (
        list.length === 0 ? <Empty title="No bookings for this day" hint="Add a booking" action={<Link href="/settings/storefront"><Button variant="gray">Set up the storefront</Button></Link>} /> : (
          <div className="grid gap-3 md:grid-cols-2 min-[100rem]:grid-cols-3" data-bookings>
            <AnimatePresence>{shown.map((r, i) => card(r, i))}</AnimatePresence>
            {shown.length === 0 && <p className="text-[15px] text-steel py-6 md:col-span-2">{only ? "Nobody here" : "Everyone has arrived."}</p>}
          </div>
        )
      ) : tab === "month" ? (
        /* the month grid: which days are busy; tap one and it opens on Day */
        <div className="min-w-0" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setTab("day"); }}><Calendar day={day} month={month} today={today} /></div>
      ) : (
        reviews.length === 0 ? <Empty title="No reviews yet" hint="After each visit" /> : (
          <div className="space-y-3">{reviews.map((v) => (
            <Card key={v.id}>
              <div className="flex items-center gap-2"><Pill tone={v.rating >= 4 ? "ready" : v.rating >= 3 ? "preparing" : "alert"}><Star size={11} fill="currentColor" /> {v.rating}</Pill>
                <span className="font-semibold text-sm">{v.guest_name ?? "Guest"}</span>
                <span className="text-xs text-[var(--color-label-3)] ml-auto">{new Date(v.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</span></div>
              {v.body && <p className="text-sm mt-2">{v.body}</p>}
              {v.reply ? <p className="text-sm mt-2 pl-3 border-l-2 border-[var(--color-champagne)] text-[var(--color-label-2)]"><b>You replied:</b> {v.reply}</p>
                : <Button size="sm" variant="gray" className="mt-3" onClick={() => { setReplyTo(v); setReply(""); }}>Reply publicly</Button>}
            </Card>))}</div>
        )
      )}

      <Sheet open={!!seating} onClose={() => setSeating(null)} title={`Seat ${seating?.guest_name ?? ""}`}>
        <div className="space-y-4">
          <p className="text-sm text-[var(--color-label-2)]">Pick a table. {seating ? `${seating.party_size} people.` : ""}</p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {tables.map((t) => (
              /* 0166: a table being cleaned or with an order open cannot be seated (reservation_set refuses it too) */
              /* 0240: a table seated from this device with no line is taken too, though the server does not know it yet */
              <button key={t.id} disabled={t.status === "occupied" || !!t.busy || seatedHere.has(t.id)} onClick={() => seating && act(seating, "seated", t.id)} data-seat-table={t.name} data-busy={t.busy ?? (seatedHere.has(t.id) ? "device" : undefined)}
                className={cn("card !min-h-16 p-3 text-center disabled:opacity-35", t.capacity < (seating?.party_size ?? 0) && "border-[var(--color-red)]/40", t.id === seating?.table_id && "ring-2 ring-[var(--color-tint)]")}>
                <div className="font-display text-xl">{t.name}</div><div className="text-[11px] text-[var(--color-label-2)]">{t.busy === "cleaning" ? "Being cleaned" : t.busy === "order" || t.status === "occupied" || seatedHere.has(t.id) ? "In use" : `${t.capacity} seats`}</div>
              </button>
            ))}
          </div>
          <Button variant="gray" className="w-full" onClick={() => seating && act(seating, "seated")}>Seat without a table</Button>
        </div>
      </Sheet>

      <Sheet open={walkIn} onClose={() => setWalkIn(false)} title="New booking">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} /></Field>
            <Field label="Phone"><PhoneInput value={w.phone} onValue={(v) => setW({ ...w, phone: v })} /></Field>
            <Field label="Date"><input type="date" value={w.date} onChange={(e) => setW({ ...w, date: e.target.value })} className="num" /></Field>
            <Field label="Time"><input type="time" value={w.time} onChange={(e) => setW({ ...w, time: e.target.value })} className="num" /></Field>
          </div>
          <Field label="How many"><div className="flex gap-1.5 flex-wrap">{[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => <button key={n} type="button" onClick={() => setW({ ...w, party: n, table: (tables.find((t) => t.id === w.table)?.capacity ?? 0) >= n ? w.table : "" })} className={cn("chip !h-11 !min-w-11 justify-center", w.party === n && "on")}>{n}</button>)}</div></Field>
          {/* Table and Room on one row (2026-10-30, the owner: "compact, and show the Room option too"): the table chips ran
              to two rows of fourteen. Table — Auto (a table that seats them is held when their time comes, 0154) or one that
              seats the party; Room — a hotel's or resort's guest staying now (0157), whose name and phone fill in. The words
              are short ("Auto", "101 · Arjun" — the whole name fills the Name field) — the icons say table and room, and a half-width field on an iPad cut longer ones. */}
          <div className={cn("grid gap-3", stays.length ? "grid-cols-2" : "grid-cols-1")}>
            <Field label="Table"><label className="relative block min-w-0" data-new-table><Armchair size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-steel pointer-events-none z-[1]" aria-hidden />
              <select className="!pl-10 !font-semibold" value={w.table} onChange={(e) => setW({ ...w, table: e.target.value })} aria-label="Table" data-new-table-select>
                <option value="">{freeTables.length ? "Auto" : "Auto · none free now"}</option>
                {freeTables.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.capacity} seats</option>)}
              </select></label>
              {/* how many of the tables that seat them are free then — the rest are booked near that time, or in use now */}
              <span className="mt-1 block text-[12px] font-semibold text-steel num" data-new-table-free={freeTables.length}>
                {fitting === 0 ? "No table seats them" : freeTables.length === fitting ? `${freeTables.length} free` : `${freeTables.length} of ${fitting} free`}</span></Field>
            {stays.length > 0 && <Field label="Room"><label className="relative block min-w-0" data-new-room><BedDouble size={17} className={cn("absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-[1]", w.stay ? "text-[var(--color-violet)]" : "text-steel")} aria-hidden />
              <select className="!pl-10 !font-semibold" value={w.stay} aria-label="Room — a guest staying here" data-new-room-select
                onChange={(e) => { const x = stays.find((y) => y.id === e.target.value); setW({ ...w, stay: e.target.value, name: x && !w.name ? x.guest : w.name, phone: x && !w.phone ? x.phone : w.phone }); }}>
                <option value="">Not staying</option>
                {stays.map((x) => <option key={x.id} value={x.id}>{x.room} · {x.guest.split(" ")[0]}</option>)}
              </select></label></Field>}
          </div>
          <Field label="Note"><input value={w.note} onChange={(e) => setW({ ...w, note: e.target.value })} placeholder="Window table, birthday cake…" /></Field>
          <Button className="w-full" size="lg" loading={pending} disabled={!w.name || !isMobile(w.phone)} onClick={() => start(async () => { const r = await addReservationAnywhere(w, { tableName: tables.find((t) => t.id === w.table)?.name ?? null }); if ("error" in r) toast(r.error!, "err"); else { setWalkIn(false); toast("queued" in r ? "Booking saved on this device — it is added when the line is back" : "Booking added"); } })}>Add booking</Button>
        </div>
      </Sheet>

      <Sheet open={!!replyTo} onClose={() => setReplyTo(null)} title="Reply publicly">
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <p className="text-sm text-[var(--color-label-2)] flex-1">Shown publicly</p>
            {ai && <AiButton label="Draft it" busy={drafting} onClick={() => { setDrafting(true); void lineOnly(() => draftReviewReply(replyTo!.id)).then((r) => { if ("error" in r) toast(r.error!, "err"); else setReply(r.reply); }).finally(() => setDrafting(false)); }} />}
          </div>
          <textarea rows={4} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Thanks for visiting…" />
          {/* 0240: this screen is kept for offline use now — a reply needs the line and says so, never the error page */}
          <Button className="w-full" loading={pending} disabled={!reply} onClick={() => start(async () => { const r = await lineOnly(() => replyReview(replyTo!.id, reply)); if ("error" in r && r.error) { toast(r.error, "err"); return; } setReplyTo(null); toast("Reply posted"); })}>Post reply</Button>
        </div>
      </Sheet>
    </>
  );
}
