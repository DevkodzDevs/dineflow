"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { NextCard, type NextRow } from "@/components/work/NextCard";
import { waiterNext, type FloorNext, type WaiterItem } from "@/lib/nextUp";
import { motion } from "framer-motion";
import { Users, Clock, ChevronRight, Armchair, ShoppingBag, BedDouble, Bike, CalendarClock, CalendarX, Plus, LayoutGrid, List, HandPlatter, Check, Sparkles, Phone, Receipt, GlassWater, QrCode, UserPlus, Search, Link2, CloudOff, BellRing } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { useLive } from "@/lib/useLive";
import { cn, Empty, Sheet, useToast } from "@/components/ui";
import { ViewSwitch, useViewPref } from "@/components/ui/ViewSwitch";
import { Say } from "@/components/ui/Say";
import { StateChip, SVC_ICON, stClass } from "@/components/ui/Service";
import { Rail } from "@/components/ui/Rail";
import { formatINR, fmtSince } from "@/lib/format";
import { holds, tableMark, type BookedRow, type QueuedRow } from "@/lib/floor";
import { tableParam } from "@/lib/tableLink";
import { orderState, isLate, SVC_WORD, type Svc } from "@/lib/service";
import { setTableStatus, answerCall, setKotStatus } from "./actions";
import { acceptOnline } from "../online-orders/actions";
import { assignJob } from "../cleaning/actions";
import { takeJobAnywhere as takeJob, finishJobAnywhere as finishJob } from "@/lib/offline/daily";
import { useOffline } from "@/lib/offline/OfflineProvider";
import { useJobs } from "@/lib/offline/useJobs";
import { cacheSet } from "@/lib/offline/db";
import { needsLine, sendOrQueue, enqueue } from "@/lib/offline/sync";
import { floorWith, isLocal, cidOf, FLOOR_SNAP, type FloorSnap } from "@/lib/offline/local";

type Table = { id: string; name: string; capacity: number; zone: string; status: "free" | "occupied" | "reserved" };
type Item = { id: string; name_snapshot: string; qty: number; price_snapshot: number; status: string; created_at?: string | null };
type Order = { id: string; order_no: number; type: string; table_id: string | null; customer_name: string | null; created_at: string; token_no?: number | null; order_items: Item[]; bills?: { status: string }[] | null };
type Call = { id: string; table_id: string; kind: "waiter" | "bill" | "water"; created_at: string };
/** An order a guest placed from the table's QR that nobody has accepted yet (online_orders, status new). */
type QrOrder = { id: string; table_id: string; display_id: string | null; gross: number; items: { qty: number }[]; created_at: string };
const CALL_ICON: Record<Call["kind"], typeof HandPlatter> = { waiter: HandPlatter, bill: Receipt, water: GlassWater };
/** A table paid and left, not yet cleaned (0111), with whoever has it. */
export type Clean = { id: string; table_id: string; status: "pending" | "in_progress"; created_at: string; assigned_to: string | null; assigned_name: string | null; taken_by: string | null; taken_name: string | null; taken_at: string | null };
const CALL_WORD: Record<Call["kind"], string> = { waiter: "Calling", bill: "Wants bill", water: "Water" };
const KIND: Record<string, { word: "parcel" | "delivery" | "room" | "dine_in"; Icon: typeof Armchair }> = {
  dine_in: { word: "dine_in", Icon: Armchair }, takeaway: { word: "parcel", Icon: ShoppingBag },
  room_service: { word: "room", Icon: BedDouble }, delivery: { word: "delivery", Icon: Bike },
};
/** an order open longer than a service is a table someone forgot to bill or close (Pulse's STALE) */
const STALE_MS = 12 * 3600e3;
const live = (o: Order) => o.order_items.filter((x) => x.status !== "cancelled");
const totalOf = (o: Order) => live(o).reduce((s, x) => s + Number(x.price_snapshot) * x.qty, 0);
/** 19:30:00 → 7:30 pm */
const clock12 = (t: string) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const stateOf = (o: Order): Svc => orderState(o.order_items, (o.bills ?? []).some((b) => b.status === "unpaid"));
/* the plate-by-plate colours of the list view: the same hues as the floor */
const PLATE: Record<string, { word: "ordered" | "cooking" | "food_ready" | "eating"; cls: string }> = {
  pending: { word: "ordered", cls: "st-new" }, preparing: { word: "cooking", cls: "st-cook" }, ready: { word: "food_ready", cls: "st-ready" }, served: { word: "eating", cls: "st-eat" },
};

/**
 * The floor, read by colour (globals.css SIMPLE SERVICE): a free table is a dashed card with Take order;
 * a table with a ticket is filled in its state's colour — ordered, cooking, food ready (ringed), eating,
 * bill — with how long and how much; LATE when a dish is past the kitchen's target. The chips on top
 * count each state and, tapped, show only those tables. "List" is every open order as a card with its
 * dishes, for whoever wants the detail.
 */
/** Someone a table can be given to (page.tsx: on duty first, then the cleaners). */
export type Crew = { id: string; name: string; title: string | null; on_duty: boolean; cleans: boolean };

export function OrdersClient({ tables, orders: fromServer, calls = [], qrOrders = [], lateAt = 15, cleaning = [], me = "", boss = false, cleaner = false, crew = [], merged = {}, booked = [], queued = [], bar = false, next = null, seesAll = false, at }: { next?: FloorNext; seesAll?: boolean; at?: number; tables: Table[]; orders: Order[]; calls?: Call[]; qrOrders?: QrOrder[]; lateAt?: number; cleaning?: Clean[]; me?: string; boss?: boolean; cleaner?: boolean; crew?: Crew[]; merged?: Record<string, string[]>; booked?: BookedRow[]; queued?: QueuedRow[]; bar?: boolean }) {
  /* the table an owner, manager or supervisor is giving to someone (2026-10-30): a sheet of the crew, on duty first */
  const [giving, setGiving] = useState<{ table: Table; job: Clean } | null>(null); const [find, setFind] = useState("");
  const [pending, start] = useTransition(); const toast = useToast();
  const [clock, tick] = useState(() => at ?? Date.now());   // first drawn with the server's time (kitchen: #418), then the device's
  /* This device's own work, on the floor (2026-11-22, offline Step 2 — lib/offline/local.ts). An order taken with no line is
     in the outbox, not on the server: until now its table still read Free and it could not be opened. `orders` is the
     server's open orders plus the dishes queued for them, plus the orders that exist only here, less any paid here. An
     order that is only here has no number yet (`noOf`) and opens on the offline bill; with no line every order does —
     the order page (/orders/<id>) is one per order and is not kept on the device. The floor as the server last gave it is
     kept (`snap:floor`) for that screen to read. */
  const { online } = useOffline(); const jobs = useJobs();
  const orders = floorWith(fromServer, jobs) as Order[];
  useEffect(() => { if (typeof navigator !== "undefined" && navigator.onLine) void cacheSet(FLOOR_SNAP, { orders: fromServer, tables: tables.map((t) => ({ id: t.id, name: t.name })) } satisfies FloorSnap); }, [fromServer, tables]);
  const hrefOf = (o: Order) => isLocal(o.id) ? `/billing/local?c=${cidOf(o.id)}` : online ? `/orders/${o.id}` : `/billing/local?o=${o.id}`;
  const noOf = (o: Order) => (isLocal(o.id) ? "Offline" : `#${o.order_no}`);
  useLive(["orders", "order_items", "dining_tables", "bills", "service_calls", "table_cleanings", "online_orders", "reservations", "walkins"], 30000);
  useEffect(() => { const t = setInterval(() => tick(Date.now()), 30000); const f = setTimeout(() => tick(Date.now()), 0); return () => { clearInterval(t); clearTimeout(f); }; }, []);
  /* Tables · List as the app's one view switch (2026-10-25, the owner: "this design, everywhere it is needed"): a tap shows
     the other for this visit, the pin keeps it as this device's default; a choice kept before (df-orders-view) reads as pinned. */
  const lay = useViewPref("orders", ["tables", "list"] as const, { legacy: "df-orders-view" });
  const view = lay.chosen ?? "tables";
  const [only, setOnly] = useState<Svc | "late" | null>(null);

  const byTable = new Map<string, Order>(); orders.forEach((o) => { if (o.table_id && !byTable.has(o.table_id)) byTable.set(o.table_id, o); });
  const cleanOf = new Map(cleaning.map((c) => [c.table_id, c]));
  /* merged tables (2026-11-04, the owner: "show that both tables are merged", lib/merged.ts): a table whose order joined
     another shows that order — its state, its total, a tap opens it — with "With T3"; the table it joined says "+ T5" */
  const nameOf = new Map(tables.map((t) => [t.id, t.name]));
  const joinedTo = new Map<string, Order>();
  orders.forEach((o) => (merged[o.id] ?? []).forEach((tid) => { if (!byTable.has(tid) && !cleanOf.has(tid)) joinedTo.set(tid, o); }));
  const mergedNames = (o: Order) => (merged[o.id] ?? []).filter((tid) => joinedTo.get(tid) === o).map((tid) => nameOf.get(tid)).filter((n): n is string => !!n);
  const orderAt = (t: Table) => byTable.get(t.id) ?? joinedTo.get(t.id);
  /* the one rule for a table with no order (lib/floor.ts, 2026-12-27) — a booking later today or a party in the queue holds it too */
  const heldBy = holds(booked, queued);
  const tableState = (t: Table): Svc => { const o = orderAt(t); if (o) return stateOf(o); const m = tableMark(t.status, cleanOf.has(t.id), heldBy.has(t.id)); return m === "seated" ? "eat" : m === "reserved" ? "hold" : m; };
  const lateOf = (o: Order | undefined) => !!o && isLate(live(o), lateAt, o.created_at);
  const zones = [...new Set(tables.map((t) => t.zone))];
  const loose = orders.filter((o) => !o.table_id);
  // the count on each chip: tables by state, and the parcels and deliveries in theirs
  const counts = new Map<Svc | "late", number>();
  tables.forEach((t) => { const s = tableState(t); counts.set(s, (counts.get(s) ?? 0) + 1); if (lateOf(byTable.get(t.id))) counts.set("late", (counts.get("late") ?? 0) + 1); });
  loose.forEach((o) => { const s = stateOf(o); counts.set(s, (counts.get(s) ?? 0) + 1); if (lateOf(o)) counts.set("late", (counts.get("late") ?? 0) + 1); });
  const chips = (["free", "clean", "hold", "new", "cook", "ready", "eat", "bill", "late"] as const).filter((s) => (counts.get(s) ?? 0) > 0 || s === "free");
  const shows = (s: Svc, late: boolean) => !only || only === s || (only === "late" && late);

  /* What a table is asking for (0103; redrawn 2026-10-27, the owner: "the Water pill over the cards looks collapsed and
     messy"): bars inside the top of its card, full width, the card's content moved down under them (`alertPad`) — the pill
     sat on the card above and under the LATE tag. **A call** (orange): the kind's icon, Calling · Wants bill · Water (bill
     winning, +n for more kinds), how long, and a tick — a tap is "on my way": it answers every open call of the table and
     the guest's tile turns On the way. **A QR order nobody has accepted** (violet): its total and Accept, which takes it
     into the kitchen (accept_online_order — a KOT and the table's ticket). Both are buttons over the card's link, siblings
     of it, never inside it. */
  // answered calls and accepted orders, by id: a later call or order from the same table shows again (it has a new id)
  const [answered, setAnswered] = useState<Record<string, true>>({});
  const callsOf = (tableId: string) => calls.filter((c) => c.table_id === tableId && !answered[c.id]);
  const qrOf = (tableId: string) => qrOrders.filter((o) => o.table_id === tableId && !answered[o.id]);
  const mins = (iso: string) => { const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000)); return m ? `${m}m` : "now"; };
  const settle = (ids: string[], on: boolean) => setAnswered((a) => { const n = { ...a }; ids.forEach((i) => { if (on) n[i] = true; else delete n[i]; }); return n; });
  const alertsOf = (t: Table, outside = false) => {
    const cs = callsOf(t.id); const qs = qrOf(t.id); if (!cs.length && !qs.length) return null;
    const rows: React.ReactNode[] = [];
    if (qs.length) {
      const o = qs[0]; const sum = qs.reduce((x, q) => x + Number(q.gross), 0);
      rows.push(
        <button key="qr" type="button" disabled={pending} data-qr-order={t.name} aria-label={`${t.name}: new order from the QR, ${formatINR(sum, { whole: true })} — accept and send to the kitchen`}
          onClick={() => { const ids = qs.map((q) => q.id); settle(ids, true); start(async () => { for (const q of qs) { const r = await needsLine(() => acceptOnline(q.id)); if ("error" in r) { toast(r.error!, "err"); settle(ids, false); return; } } toast(`${t.name} · sent to kitchen`); }); }}
          className="relative w-full h-11 min-h-11 rounded-[14px] px-1.5 flex items-center gap-2 bg-[var(--color-violet)] text-[var(--color-bezel)] text-[13px] font-extrabold shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-violet)_28%,transparent)] active:scale-[.97] transition">
          <span className="h-7 w-7 shrink-0 rounded-[10px] grid place-items-center bg-[color-mix(in_srgb,var(--color-bezel)_14%,transparent)]" aria-hidden><QrCode size={15} className="animate-pulse" /></span>
          <span className="min-w-0 flex-1 truncate text-left num"><span className="max-md:hidden">New order · </span>{formatINR(sum, { whole: true })}</span>
          <span className="max-md:hidden shrink-0 text-[11.5px] font-bold opacity-75 num" suppressHydrationWarning>{mins(o.created_at)}</span>
          <span className="shrink-0 h-7 px-2.5 rounded-full grid place-items-center bg-[var(--color-bezel)] text-[var(--color-violet)] text-[12px] font-extrabold">Accept</span>
        </button>);
    }
    if (cs.length) {
      const kinds = [...new Set(cs.map((c) => c.kind))]; const lead = kinds.includes("bill") ? "bill" : kinds.includes("waiter") ? "waiter" : "water"; const KI = CALL_ICON[lead];
      rows.push(
        <button key="call" type="button" disabled={pending} data-call={t.name} title={`${t.name}: ${kinds.map((k) => CALL_WORD[k]).join(", ")} — tap when you are on your way`} aria-label={`${t.name} ${kinds.map((k) => CALL_WORD[k]).join(", ")} — on my way`}
          onClick={() => { const ids = cs.map((c) => c.id); settle(ids, true); start(async () => { const r = await needsLine(() => answerCall(t.id)); if ("error" in r) { toast(r.error!, "err"); settle(ids, false); } else toast(`${t.name} — on your way`); }); }}
          className="relative w-full h-11 min-h-11 rounded-[14px] px-1.5 flex items-center gap-2 bg-[var(--color-orange)] text-[var(--color-bezel)] text-[13px] font-extrabold shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-orange)_28%,transparent)] active:scale-[.97] transition">
          <span className="h-7 w-7 shrink-0 rounded-[10px] grid place-items-center bg-[color-mix(in_srgb,var(--color-bezel)_14%,transparent)]" aria-hidden><KI size={15} className="animate-pulse" /></span>
          <span className="min-w-0 flex-1 truncate text-left">{CALL_WORD[lead]}{kinds.length > 1 ? ` +${kinds.length - 1}` : ""}</span>
          <span className="max-md:hidden shrink-0 text-[11.5px] font-bold opacity-75 num" suppressHydrationWarning>{mins(cs[0].created_at)}</span>
          <span className="shrink-0 h-6 w-6 rounded-full grid place-items-center bg-[var(--color-bezel)] text-[var(--color-orange)]" aria-hidden><Check size={14} strokeWidth={3} /></span>
        </button>);
    }
    /* the bars sit 10px inside the card's border, top and sides alike (a card that is a link holds them from outside its 2px
       border: 12px) (2026-10-27, the owner: "more space above than beside"); the card's
       content starts 12px under the last one; LATE moves up off the bar (alertCls) */
    return { pad: { paddingTop: 10 + rows.length * 44 + (rows.length - 1) * 6 + 12 }, cls: "[&>.late-tag]:!-top-[20px]", el: <div className={cn("absolute z-[2] flex flex-col gap-1.5", outside ? "top-3 inset-x-3" : "top-2.5 inset-x-2.5")} data-table-alerts>{rows}</div> };
  };
  /* The waiter card (0257, lib/nextUp.ts): the one thing to do first, out of what this floor already knows. Off = `next` is null and
     nothing is drawn. Every line does what a button elsewhere already does: Served (the ready bubble's), On my way and Accept
     (the bars in the table's card), Take order (the table's own link). */
  const servedHere = new Set(jobs.filter((j) => j.kind === "kot_status" && (j.args as { status?: string }).status === "served").map((j) => (j.args as { id?: string }).id));
  const toDo = waiterNext({ next: next && { ...next, ready: next.ready.filter((r) => !servedHere.has(r.kot)) }, tables, calls, qr: qrOrders, me, all: seesAll, done: answered, now: clock,
    busy: new Set(tables.filter((t) => orderAt(t)).map((t) => t.id)) });
  const nextRow = (x: WaiterItem): NextRow => {
    const base = { key: x.key, tile: x.name, data: `${x.kind}:${x.name}` }; const wait = <>{x.mins} min</>;
    const doing = (go: (id: string) => Promise<unknown>, said: string, one = false) => () => { settle(x.ids, true); start(async () => { for (const id of one ? x.ids.slice(0, 1) : x.ids) { const r = (await go(id)) as { error?: string } | null; if (r && r.error) { toast(r.error, "err"); settle(x.ids, false); return; } } toast(`${x.name} · ${said}`); if (x.kind === "ready") setTimeout(() => settle(x.ids, false), 20000); }); };   // a ticket the kitchen recalls can come back
    if (x.kind === "ready") return { ...base, Icon: BellRing, hue: "--color-green", title: <>Food ready</>, sub: <>{wait}{x.what && <> · <span>{x.what}</span></>}</>, label: "Served",
      onClick: doing((id) => sendOrQueue(() => setKotStatus(id, "served"), () => enqueue("kot_status", { id, status: "served" }, `${x.name} · served`)), "served") };
    if (x.kind === "qr") return { ...base, Icon: QrCode, hue: "--color-violet", title: <>New order</>, sub: wait, label: "Accept", onClick: doing((id) => needsLine(() => acceptOnline(id)), "sent to kitchen") };
    if (x.kind === "seat") return { ...base, Icon: Users, hue: "--color-blue", title: <>No order yet</>, sub: <>Seated {wait}</>, label: "Take order", href: `/orders/new?table=${tableParam(x.table, tables)}` };
    return { ...base, Icon: CALL_ICON[x.kind], hue: "--color-orange", title: <>{CALL_WORD[x.kind]}</>, sub: wait, label: "On my way", onClick: doing(() => needsLine(() => answerCall(x.table)), "on your way", true) };
  };
  const reserve = (t: Table) => start(async () => { const r = await needsLine(() => setTableStatus(t.id, t.status === "reserved" ? "free" : "reserved")); if ("error" in r) toast(r.error!, "err"); });

  /** One table: a link to its ticket, or — free — a card whose Take order covers it, with Reserve on top. */
  const tableCard = (t: Table, i: number) => {
    const o = orderAt(t); const s = tableState(t); const late = lateOf(o); const I = SVC_ICON[s];
    const joined = o && o.table_id !== t.id ? nameOf.get(o.table_id ?? "") ?? null : null; const others = o && !joined ? mergedNames(o) : [];
    const seats = <span className="ml-auto flex items-center gap-1 text-[14px] font-bold text-[var(--color-label-2)] shrink-0"><Users size={16} aria-hidden />{t.capacity}</span>;
    const motionProps = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { delay: Math.min(i, 12) * 0.012 } };
    /* Paid and left (0111): cyan and dashed — who has it and since when, and the one move this person can make (take it,
       Done, Assign). No order until it is clean (2026-11-01). */
    const c = !o && s === "clean" ? cleanOf.get(t.id) : undefined;
    const al = alertsOf(t, !!o || (s !== "free" && s !== "hold" && s !== "clean"));
    if (c) {
      /* who gets which move (2026-10-30, the owner: "don't show I'll take it to everyone — only the cleaning people; a
         manager or supervisor gets assign"): a cleaner takes a table nobody else was given; anyone takes the one given to
         them; a boss gives it out (Assign, Reassign) and finishes only what they took themselves; a waiter or cashier sees
         who has it. */
      const theirs = !!c.assigned_to && c.assigned_to !== me;
      const canTake = c.status === "pending" && (c.assigned_to === me || (cleaner && !theirs));
      const canDone = c.status === "in_progress" && (c.taken_by === me || c.assigned_to === me || (cleaner && !c.taken_by));
      const canGive = boss && !canTake && !canDone;
      const who = c.status === "in_progress" ? `${c.taken_by === me ? "You are on it" : `${c.taken_name ?? "Someone"} is on it`}`
        : c.assigned_to ? `Given to ${c.assigned_to === me ? "you" : c.assigned_name}` : "Waiting for someone";
      const since = fmtSince(c.status === "in_progress" ? c.taken_at ?? c.created_at : c.created_at);
      return (
        <motion.div key={t.id} {...motionProps} className={cn("svc-table", stClass("clean"))} style={al?.pad} data-table-card={t.name} data-state="clean" data-clean={c.status}>
          {al?.el}
          {/* the same build as every other table (2026-10-21, the owner: "messy"): name and seats, the state, who has it,
              then the foot — how long, and one compact move with + beside it to seat the next party anyway */}
          {/* a phone (2026-10-27, the owner: "compact"): how long it has waited rides the name's row in place of the seats, so
              the card is the name, Cleaning, who has it (only when someone does) and the one move */}
          <div className="flex items-center gap-2 min-w-0"><span className="tname">{t.name}</span><span className="max-md:hidden contents">{seats}</span>
            <span className="md:hidden ml-auto shrink-0 h-7 px-2.5 rounded-full inline-flex items-center gap-1 text-[12.5px] font-bold num" style={{ background: "color-mix(in srgb, var(--st) 16%, transparent)", color: "var(--st-ink)" }} data-clean-since><Clock size={13} aria-hidden />{since}</span></div>
          <div className="tstate"><I size={19} aria-hidden /><Say w="cleaning" start /></div>
          <div className="max-md:hidden mt-1 text-[13px] font-semibold text-[var(--color-label-2)] truncate num" data-clean-who>{who} · {since}</div>
          {/* who has it, in a few words — left out while nobody has (the button says it: I'll take it) */}
          {(c.status === "in_progress" || c.assigned_to) && <div className="md:hidden mt-1 min-w-0 truncate text-[12.5px] font-semibold text-[var(--color-label-2)]" title={who} data-clean-who-phone>
            {c.status === "in_progress" ? (c.taken_by === me ? "You're on it" : `${(c.taken_name ?? "Someone").split(" ")[0]}'s on it`) : `For ${c.assigned_to === me ? "you" : (c.assigned_name ?? "").split(" ")[0]}`}</div>}
          <div className="mt-auto pt-2 flex items-center gap-2 min-w-0">
            <span className="flex items-center gap-1.5 min-w-0 w-full">
              {canTake ? <button type="button" disabled={pending} className="relative flex-1 min-w-0 justify-center h-9 px-3 rounded-full inline-flex items-center gap-1.5 text-[13px] font-bold whitespace-nowrap overflow-hidden bg-[var(--st)] text-[var(--color-bezel)] active:scale-[.97] transition before:absolute before:-inset-1 before:content-['']" data-clean-take onClick={() => start(async () => { const r = await takeJob("table", c.id); if ("error" in r) toast(r.error!, "err"); else toast(`${t.name} is yours`); })}><Sparkles size={15} aria-hidden className="shrink-0 max-[399.98px]:hidden" /><span className="min-w-0 truncate"><Say w="take_it" /></span></button>
                : canDone ? <button type="button" disabled={pending} className="relative flex-1 min-w-0 justify-center h-9 px-3 rounded-full inline-flex items-center gap-1.5 text-[13px] font-bold whitespace-nowrap overflow-hidden bg-[var(--color-green)] text-[var(--color-on-tint)] active:scale-[.97] transition before:absolute before:-inset-1 before:content-['']" data-clean-done onClick={() => start(async () => { const r = await finishJob("table", c.id); if ("error" in r) toast(r.error!, "err"); else toast(`${t.name} is clean`); })}><Check size={16} aria-hidden className="shrink-0 max-[399.98px]:hidden" /><span className="min-w-0 truncate"><Say w="clean_done" /></span></button>
                : canGive ? <button type="button" disabled={pending} className="relative flex-1 min-w-0 justify-center h-9 px-3 rounded-full inline-flex items-center gap-1.5 text-[13px] font-bold whitespace-nowrap overflow-hidden bg-[var(--st)] text-[var(--color-bezel)] active:scale-[.97] transition before:absolute before:-inset-1 before:content-['']" data-clean-give onClick={() => setGiving({ table: t, job: c })}><UserPlus size={15} aria-hidden className="shrink-0 max-[399.98px]:hidden" /><span className="min-w-0 truncate">{c.assigned_to || c.status === "in_progress" ? "Reassign" : "Assign"}</span></button>
                : <span className="flex-1 min-w-0 h-9 px-3 rounded-full inline-flex items-center justify-center text-[12.5px] font-semibold text-[var(--color-label-2)] bg-[var(--color-fill)] truncate" data-clean-wait>{c.status === "in_progress" ? "Being cleaned" : "Waiting to clean"}</span>}
              {/* no order on a table that is being cleaned (2026-11-01, the owner: "a table given for cleaning must not take
                  orders") — the + that seated the next party anyway is gone; the table takes orders once it is Done */}
            </span>
          </div>
        </motion.div>
      );
    }
    if (!o && (s === "free" || s === "hold")) {
      return (
        <motion.div key={t.id} {...motionProps} className={cn("svc-table", stClass(s))} style={al?.pad} data-table-card={t.name} data-state={s}>
          {al?.el}
          <div className="flex items-center gap-2 min-w-0 -my-1">
            <span className="tname">{t.name}</span>{seats}
            {/* Reserve sits over the card's tap area: the whole card takes the order, this button holds the table */}
            {(s === "free" || t.status === "reserved") && <button type="button" onClick={() => reserve(t)} disabled={pending} aria-label={`${s === "hold" ? "Unreserve" : "Reserve"} ${t.name}`} title={s === "hold" ? "Unreserve" : "Reserve for a booking"}
              className="relative z-[1] -mr-1.5 h-10 w-10 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 shrink-0 rounded-xl grid place-items-center text-[var(--color-label-2)] hover:text-[var(--color-label)] hover:bg-[var(--color-fill)]">
              {s === "hold" ? <CalendarX size={18} /> : <CalendarClock size={18} />}</button>}
          </div>
          {s === "hold" && <div className="tstate"><CalendarClock size={18} aria-hidden /><Say w="reserved" start /></div>}
          {s === "hold" && heldBy.get(t.id) && <div className="-mt-1 min-w-0 truncate text-[12.5px] font-semibold text-[var(--color-label-2)] num" data-held-for>{heldBy.get(t.id)!.at_time ? `${clock12(heldBy.get(t.id)!.at_time!)} · ` : ""}{heldBy.get(t.id)!.guest_name}</div>}
          <Link href={`/orders/new?table=${tableParam(t.id, tables)}`} className="svc-take mt-auto after:absolute after:inset-0 after:rounded-[20px]" aria-label={`Take order at ${t.name}`}><Plus size={20} aria-hidden /><Say w="take_order" /></Link>
        </motion.div>
      );
    }
    return (
      <motion.div key={t.id} {...motionProps} className="min-w-0 flex relative">
        {al?.el}
        <Link href={o ? hrefOf(o) : `/orders/new?table=${tableParam(t.id, tables)}`} className={cn("svc-table flex-1", stClass(s), al?.cls)} style={al?.pad} data-table-card={t.name} data-state={s} data-late={late || undefined} data-local={o && isLocal(o.id) ? "" : undefined}>
          <div className="flex items-center gap-2 min-w-0"><span className="tname">{t.name}</span>{seats}</div>
          <div className="tstate"><I size={19} aria-hidden className={cn(s === "ready" && "animate-pulse")} /><Say w={o ? SVC_WORD[s] : "at_table"} start /></div>
          {(joined || others.length > 0) && <div className="mt-1.5 self-start max-w-full h-7 px-2.5 rounded-full inline-flex items-center gap-1 text-[12.5px] font-bold num bg-[color-mix(in_srgb,var(--st)_18%,transparent)] text-[var(--st-ink)]" data-merged={joined ? "joined" : "into"} title={joined ? `Merged with ${joined}` : `Merged with ${others.join(", ")}`}>
            <Link2 size={13} strokeWidth={2.4} aria-hidden className="shrink-0" /><span className="truncate">{joined ? `With ${joined}` : `+ ${others.join(" + ")}`}</span></div>}
          {/* taken on this device and not sent yet (2026-11-22): said on the card, in the label colours that read in every theme */}
          {o && isLocal(o.id) && <div className="mt-1.5 self-start max-w-full h-7 px-2.5 rounded-full inline-flex items-center gap-1 text-[12.5px] font-bold bg-[var(--color-label)] text-[var(--color-on-label)]" data-local-tag title="Taken on this device · sends when online"><CloudOff size={13} aria-hidden className="shrink-0" /><span className="truncate">On this device</span></div>}
          <div className="mt-auto pt-2 flex items-end gap-2 font-bold min-w-0">
            {o ? <><span className={cn("flex items-center gap-1 text-[14px] shrink-0", Date.now() - new Date(o.created_at).getTime() > STALE_MS ? "text-[var(--color-orange)]" : "text-[var(--color-label-2)]")} suppressHydrationWarning><Clock size={15} aria-hidden />{fmtSince(o.created_at)}</span>
              <span className="ml-auto font-display num text-[21px] leading-none truncate">{formatINR(totalOf(o), { whole: true })}</span></>
              : <span className="text-[13px] text-[var(--color-label-2)]">Tap to order</span>}
          </div>
          {late && <span className="late-tag"><SVC_ICON.late size={13} aria-hidden /> LATE</span>}
        </Link>
      </motion.div>
    );
  };

  /** A parcel, a delivery or room service: no table, so the card says what it is instead. */
  const looseCard = (o: Order, i: number) => {
    const s = stateOf(o); const late = lateOf(o); const k = KIND[o.type] ?? KIND.takeaway; const I = SVC_ICON[s];
    return (
      <motion.div key={o.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.012 }} className="min-w-0 flex">
        <Link href={hrefOf(o)} className={cn("svc-table flex-1", stClass(s))} data-table-card={noOf(o)} data-state={s} data-late={late || undefined} data-local={isLocal(o.id) ? "" : undefined}>
          <div className="flex items-center gap-2 min-w-0"><k.Icon size={22} aria-hidden className="shrink-0" /><span className="tname !text-[28px]">{o.token_no ? <>Token {o.token_no}</> : <>{noOf(o)}</>}</span></div>
          <div className="mt-1 text-[13px] font-semibold text-[var(--color-label-2)] truncate">{o.type === "dine_in" && bar ? <>Bar tab</> : <Say w={k.word} start />}{o.customer_name ? ` · ${o.customer_name}` : ""}</div>
          <div className="tstate"><I size={19} aria-hidden className={cn(s === "ready" && "animate-pulse")} /><Say w={SVC_WORD[s]} start /></div>
          <div className="mt-auto pt-2 flex items-end gap-2 font-bold"><span className="flex items-center gap-1 text-[14px] text-[var(--color-label-2)] shrink-0" suppressHydrationWarning><Clock size={15} aria-hidden />{fmtSince(o.created_at)}</span>
            <span className="ml-auto font-display num text-[21px] leading-none truncate">{formatINR(totalOf(o), { whole: true })}</span></div>
          {late && <span className="late-tag"><SVC_ICON.late size={13} aria-hidden /> LATE</span>}
        </Link>
      </motion.div>
    );
  };

  const GRID = "grid grid-cols-2 min-[35rem]:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 min-[87.5rem]:grid-cols-6 gap-3 md:gap-4";
  return (
    <div className="space-y-6">
      {toDo.length > 0 && <NextCard name="What to do now" rows={toDo.map(nextRow)} />}
      {/* what each colour means, with how many tables are in it — tap one to see only those */}
      {/* On a phone the chips are one compact row that slides sideways (they wrapped into three uneven rows);
          from sm they wrap beside Tables · List. .rail-fade's mask is unlayered: only an !important utility
          takes it off. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-2" data-legend>
        <Rail wrapClassName="min-w-0 sm:flex-1" arrowClassName="!bottom-0" label="Tables by state"
          className="rail-fade flex gap-2 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible sm:![mask-image:none] sm:![-webkit-mask-image:none] [scrollbar-width:none]">
          {chips.map((s) => <StateChip key={s} s={s} n={counts.get(s) ?? 0} on={only === s} onClick={() => setOnly((x) => (x === s ? null : s))} className="shrink-0 max-sm:!pl-3 max-sm:!pr-1.5 max-sm:!gap-1.5 max-sm:!text-[13px]" />)}
        </Rail>
        <div className="sm:ml-auto shrink-0"><ViewSwitch label="Show orders as" data="orders" shown={view} onPick={lay.pick} saved={lay.saved}
          onKeep={(v) => { lay.keep(v); toast(v === "list" ? "List set as default" : "Tables set as default"); }}
          options={[{ v: "tables", label: "Tables", icon: LayoutGrid, word: "Tables" }, { v: "list", label: "List", icon: List, word: "List" }]} /></div>
      </div>

      {view === "tables" ? (<>
        {zones.map((z) => {
          const here = tables.filter((t) => t.zone === z && shows(tableState(t), lateOf(byTable.get(t.id))));
          if (!here.length) return null;
          return (
            <section key={z} className="min-w-0" data-zone={z}>
              <h2 className="eyebrow !text-[12px] !font-semibold uppercase !tracking-[0.14em] mb-3">{z}</h2>
              <div className={GRID}>{here.map((t, i) => tableCard(t, i))}</div>
            </section>
          );
        })}
        {loose.filter((o) => shows(stateOf(o), lateOf(o))).length > 0 && (
          <section className="min-w-0" data-zone="parcel">
            <h2 className="eyebrow !text-[12px] !font-semibold uppercase !tracking-[0.14em] mb-3">Parcel · delivery · room</h2>
            <div className={GRID}>{loose.filter((o) => shows(stateOf(o), lateOf(o))).map((o, i) => looseCard(o, i))}</div>
          </section>
        )}
        {only && <button type="button" onClick={() => setOnly(null)} className="svc-btn quiet sm w-full sm:w-auto">Show every table</button>}
        {tables.length === 0 && <Empty title="No tables set up" hint="Add tables in Settings." action={<Link href="/orders/new?type=takeaway" className="svc-btn go sm"><ShoppingBag size={18} /> Parcel / Takeaway</Link>} />}
      </>) : (
        <section data-open-orders>
          {orders.length === 0
            ? <>
              <div className="sm:hidden rounded-[22px] border border-dashed border-[var(--color-separator)] p-8 text-center text-sm text-steel">No open orders</div>
              {/* iPad and desktop (2026-10-24, the owner): the empty floor said properly, with the two ways to start */}
              <EmptyState from="sm" icon={HandPlatter} hue="blue" title="No open orders" data-orders-empty
                actions={<><Link href="/orders/new?type=takeaway" className="btn btn-filled" data-empty-parcel><ShoppingBag size={17} aria-hidden />Parcel</Link><Link href="/orders/phone" className="btn btn-gray" data-empty-phone><Phone size={17} aria-hidden />Phone order</Link></>} />
            </>
            : <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 min-[100rem]:grid-cols-4 gap-3 lg:gap-4" data-order-grid>
            {orders.filter((o) => shows(stateOf(o), lateOf(o))).map((o, i) => {
              const items = live(o); const plates = items.reduce((s, x) => s + x.qty, 0); const s = stateOf(o); const I = SVC_ICON[s];
              const tbl = tables.find((t) => t.id === o.table_id); const k = KIND[o.type] ?? KIND.dine_in; const late = lateOf(o);
              const by = (st: string) => items.filter((x) => (x.status === "pending" || x.status === "preparing" || x.status === "ready" ? x.status : "served") === st).reduce((t, x) => t + x.qty, 0);
              const parts = (["served", "ready", "preparing", "pending"] as const).map((st) => ({ st, n: by(st) })).filter((p) => p.n);
              return (
                /* one card per order: where and its state on top, the kitchen's progress plate by plate,
                   the first dishes, and the total in a footer strip edge to edge */
                <motion.div key={o.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.02 }} className="min-w-0">
                  <Link href={hrefOf(o)} data-order={o.order_no} data-state={s} className={cn("feather feather-lift group relative overflow-hidden h-full flex flex-col", stClass(s))}
                    style={{ borderColor: s === "ready" || late ? `color-mix(in srgb, var(${late ? "--color-red" : "--color-green"}) 45%, transparent)` : undefined }}>
                    <span aria-hidden className="absolute inset-y-0 left-0 w-[4px]" style={{ background: late ? "var(--color-red)" : "var(--st)" }} />
                    <div className="p-4 pl-5 flex flex-col gap-3 flex-1 min-w-0">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="h-12 w-12 rounded-[14px] bg-[var(--color-fill)] grid place-items-center shrink-0" aria-hidden>
                          {tbl ? <span className="font-display text-[18px] leading-none num">{tbl.name}</span> : <k.Icon size={20} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[16px] font-bold truncate" data-title>{tbl ? `Table ${[tbl.name, ...mergedNames(o)].join(" + ")}` : <Say w={k.word} start />}</div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-steel num min-w-0">
                            <span className="shrink-0">{noOf(o)}</span><span aria-hidden>·</span><span className="shrink-0">{plates} item{plates === 1 ? "" : "s"}</span><span aria-hidden>·</span>
                            <span className={cn("inline-flex items-center gap-1 shrink-0", Date.now() - new Date(o.created_at).getTime() > STALE_MS && "text-[var(--color-orange)] font-semibold")} data-age suppressHydrationWarning><Clock size={12} />{fmtSince(o.created_at)}</span>
                          </div>
                          {o.customer_name && <div className="mt-0.5 text-[13px] truncate">{o.customer_name}</div>}
                        </div>
                        <span className={cn("svc-chip lone !min-h-8 !text-[13px] !px-2.5 shrink-0", late ? "st-late" : stClass(s))} data-status><I size={14} aria-hidden /><Say w={late ? "late" : SVC_WORD[s]} start /></span>
                      </div>
                      <div data-progress>
                        <div className="h-2 rounded-full bg-[var(--color-fill)] overflow-hidden flex gap-px">
                          {parts.map((p) => <span key={p.st} className={cn("h-full", PLATE[p.st].cls)} style={{ width: `${(p.n / Math.max(1, plates)) * 100}%`, background: "var(--st)" }} />)}
                        </div>
                        <div className="mt-1.5 text-[12px] text-steel flex flex-wrap gap-x-3">{parts.slice().reverse().map((p) => <span key={p.st} className={cn("num whitespace-nowrap inline-flex items-center gap-1", PLATE[p.st].cls)}><span className="h-2 w-2 rounded-full" style={{ background: "var(--st)" }} />{p.n} <Say w={PLATE[p.st].word} /></span>)}</div>
                      </div>
                      <ul className="space-y-1 min-w-0" data-dishes>
                        {items.slice(0, 3).map((x) => (
                          <li key={x.id} className="flex items-center gap-2 text-[14px] min-w-0">
                            <span className={cn("h-2 w-2 rounded-full shrink-0", (PLATE[x.status] ?? PLATE.served).cls)} style={{ background: "var(--st)" }} />
                            <span className="num text-steel shrink-0">{x.qty}×</span><span className="truncate">{x.name_snapshot}</span>
                          </li>
                        ))}
                        {items.length > 3 && <li className="text-[12px] text-steel pl-4">+{items.length - 3} more</li>}
                      </ul>
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-3 px-4 pl-5 h-12 border-t border-[var(--color-separator)] bg-[color-mix(in_srgb,var(--color-fill)_45%,transparent)]">
                      <span className="font-display num text-[20px] leading-none" data-total>{formatINR(totalOf(o))}</span>
                      <span className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-steel group-hover:text-[var(--color-label)] transition-colors">View order<ChevronRight size={15} className="transition-transform group-hover:translate-x-0.5" /></span>
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>}
        </section>
      )}
      {/* Assign (2026-10-30; redrawn the same day — the owner: "ultra-modern, unique, user friendly"): the table and how long it has
          waited at the top; the people as tiles — only the ones who clean (2026-11-01), on duty first — each with their initials (a
          green dot when they are on duty today), their job, and "Now" on whoever has it; a search once there are more than
          eight; "Anyone who cleans" puts it back in the queue. clean_assign checks the boss again. */}
      <Sheet open={!!giving} onClose={() => { setGiving(null); setFind(""); }} title={giving ? `Who cleans ${giving.table.name}?` : "Assign"}>
        {giving && (() => {
          const give = (id: string | null, who: string) => { const { table, job } = giving; setGiving(null); setFind(""); start(async () => { const r = await needsLine(() => assignJob("table", job.id, id)); if ("error" in r) toast(r.error!, "err"); else toast(id ? `${table.name} given to ${who}` : `${table.name}: anyone who cleans can take it`); }); };
          /* Already clean (2026-12-27, the owner: "a button that says the table is cleaned — someone there cleaned it right away"):
             the boss closes the job as done in their own name with a note, and the table is free for the next guests. clean_done
             lets an owner / manager / supervisor finish any job (0113, 0199); offline it queues like Done. */
          const markClean = () => { const { table, job } = giving; setGiving(null); setFind(""); start(async () => { const r = await finishJob("table", job.id, "Cleaned on the spot", table.name); if ("error" in r) toast(r.error!, "err"); else toast(`${table.name} is clean — ready for guests`); }); };
          const q = find.trim().toLowerCase(); const list = crew.filter((p) => !q || `${p.name} ${p.title ?? ""}`.toLowerCase().includes(q));
          // only the people who clean (2026-11-01 — page.tsx); split by who is in today when anyone has clocked in
          const word = crew.some((p) => p.cleans) ? "Cleaners" : "Staff";
          const groups = (crew.some((p) => p.on_duty)
            ? [{ k: "cleans", label: `${word} on duty`, people: list.filter((p) => p.on_duty) }, { k: "off", label: "Not clocked in", people: list.filter((p) => !p.on_duty) }]
            : [{ k: "cleans", label: word, people: list }]).filter((g) => g.people.length);
          const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
          return (
            <div className="space-y-4" data-clean-give-sheet>
              <div className="crew-head">
                <span className="crew-table font-display">{giving.table.name}</span>
                <span className="min-w-0"><span className="block text-[14px] font-bold">{giving.job.assigned_name ? `Now with ${giving.job.assigned_name}` : "Waiting to be cleaned"}</span>
                  <span className="block text-[12.5px] text-steel num">since {fmtSince(giving.job.created_at)}{crew.some((p) => p.on_duty) ? ` · ${crew.filter((p) => p.on_duty).length} on duty` : ""}</span></span>
              </div>
              <button type="button" disabled={pending} className="crew-clean" data-clean-now onClick={markClean}>
                <span className="crew-clean-ic" aria-hidden><Sparkles size={22} strokeWidth={2.2} /></span>
                <span className="min-w-0 flex-1"><span className="block text-[15.5px] font-extrabold"><Say w="already_clean" /></span>
                  <span className="block text-[12.5px] opacity-80 truncate">Cleaned on the spot · {giving.table.name} is free</span></span>
                <span className="crew-clean-go" aria-hidden><Check size={17} strokeWidth={3} /></span>
              </button>
              {crew.length > 0 && <div className="crew-or" data-crew-or><span><Say w="or_give_to" /></span></div>}
              {crew.length > 8 && <label className="relative block"><Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-steel pointer-events-none" aria-hidden />
                <input className="!h-11 !min-h-11 !pl-10" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find someone" aria-label="Find someone" data-clean-give-find /></label>}
              {crew.length === 0 && <p className="text-[14px] text-steel py-2">No cleaner on staff yet — add one in Staff.</p>}
              {crew.length > 0 && !crew.some((p) => p.cleans) && <p className="text-[12.5px] text-steel -mt-1" data-crew-fallback>No table cleaner on staff — add a Busser or Cleaner in Staff.</p>}
              {groups.map((g) => (
                <section key={g.k} className="space-y-2" data-crew-group={g.k}>
                  <div className="text-[11.5px] font-extrabold uppercase tracking-[.12em] text-steel">{g.label} <span className="num">· {g.people.length}</span></div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {g.people.map((p) => { const on = giving.job.assigned_to === p.id; return (
                      <button key={p.id} type="button" disabled={pending || on} data-clean-give-to={p.name} data-now={on || undefined} onClick={() => give(p.id, p.name)} className="crew-tile">
                        <span className="crew-ava" data-cleans={p.cleans || undefined}>{initials(p.name)}{p.on_duty && <span className="crew-duty" title="On duty today" />}</span>
                        <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-bold truncate">{p.name}</span>
                          <span className="block text-[12px] text-steel truncate">{p.title || (p.cleans ? "Cleans" : "Staff")}{p.on_duty ? " · on duty" : ""}</span></span>
                        {on ? <span className="crew-now"><Check size={13} strokeWidth={3} aria-hidden />Now</span> : <span className="crew-go" aria-hidden><ChevronRight size={16} /></span>}
                      </button>); })}
                  </div>
                </section>))}
              {giving.job.assigned_to && <button type="button" disabled={pending} className="svc-btn quiet sm w-full" data-clean-give-anyone onClick={() => give(null, "")}>Anyone who cleans</button>}
            </div>);
        })()}
      </Sheet>
    </div>
  );
}
