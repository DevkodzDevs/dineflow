"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { Package, BellRing, Check } from "lucide-react";
import { Sheet, useToast } from "@/components/ui";
import { getClient } from "@/lib/supabase/lazy";
import { whenSettled } from "@/lib/idle";
import { setKotStatus } from "@/app/(app)/orders/actions";
import { reach } from "@/lib/reach";
import { sendOrQueue, enqueue } from "@/lib/offline/sync";
import { useJobs } from "@/lib/offline/useJobs";
import { liveFilter } from "@/lib/liveScope";
import { useLiveScope } from "./LiveScope";

/**
 * Food that is ready, brought to whoever has to take it out (2026-10-24, the owner: "after the kitchen, a floating parcel
 * icon with a count for the takeaway and online food; and a ready-order icon for whoever took the order").
 *
 * Two round bubbles on the right, over the screen, above Assist:
 *   • Parcels (amber, a parcel) — takeaway, delivery and online orders whose ticket is Ready.
 *   • Your orders (green, a bell) — dine-in tickets that are Ready, for the person who took the order (orders.created_by);
 *     a supervisor and above sees every table's.
 * A count on each; a soft ring while something waits. A tap opens the list — the table or token, the dishes, how long it
 * has stood at the pass — with Served / Handed over (setKotStatus 'served', what the kitchen's own button does).
 *
 * Read with the browser's own session (RLS keeps it to this property), after the screen has settled (lib/idle.ts), then
 * live: any change to a ticket asks again (one channel, kots), and every minute as a floor. Never on the kitchen's own
 * screens — the cooks have the board.
 */
type Row = { id: string; kot_no: number; ready_at: string | null; orders: { order_no: number; type: string; token_no: number | null; customer_name: string | null; created_by: string | null; channel_id: string | null; dining_tables: { name: string } | null } | null; order_items: { qty: number; name_snapshot: string; status: string }[] };

const ago = (iso: string | null) => { if (!iso) return ""; const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 1 ? "just now" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

export function ReadyDock({ me, all, parcels }: { me: string; all: boolean; parcels: boolean }) {
  const path = usePathname();
  const [rows, setRows] = useState<Row[]>([]);
  /* a ticket served on this device and not sent yet is not drawn again by the next read (2026-12-20) */
  const servedHere = new Set(useJobs().filter((j) => j.kind === "kot_status" && (j.args as { status?: string }).status === "served").map((j) => (j.args as { id?: string }).id));
  const [open, setOpen] = useState<"parcel" | "mine" | null>(null);
  const [pending, start] = useTransition(); const toast = useToast();
  const alive = useRef(true);
  const rid = useLiveScope();   // this property's tickets only (lib/liveScope.ts)
  const load = useCallback(async () => {
    try {
      const c = await getClient();
      const { data } = await c.from("kots").select("id, kot_no, ready_at, orders!inner(order_no, type, token_no, customer_name, created_by, channel_id, dining_tables(name)), order_items(qty, name_snapshot, status)")
        .eq("status", "ready").neq("orders.status", "cancelled").gte("created_at", new Date(Date.now() - 36 * 3600e3).toISOString()).order("ready_at", { ascending: true }).limit(40);
      // a ticket with no dish left to carry out is not food at the pass (2026-11-01: a cancelled order's ticket sat here for
      // good — Served found nothing to move; 0158 now closes those, this keeps an older one off the list too)
      if (alive.current) setRows(((data ?? []) as unknown as Row[]).filter((r) => r.order_items.some((i) => i.status !== "cancelled")));
    } catch { /* offline: keep what we had */ }
  }, []);
  useEffect(() => {
    alive.current = true; let ch: { unsubscribe: () => void } | null = null; let iv: ReturnType<typeof setInterval> | null = null;
    const cancel = whenSettled(() => {
      void load(); iv = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60000);
      void getClient().then((c) => { if (!alive.current) return; ch = c.channel("df-ready").on("postgres_changes", { event: "UPDATE", schema: "public", table: "kots", ...liveFilter("kots", rid) }, () => void load()).subscribe(); }).catch(() => {});
    }, 2000);
    const vis = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { alive.current = false; cancel(); if (iv) clearInterval(iv); ch?.unsubscribe(); document.removeEventListener("visibilitychange", vis); };
  }, [load, rid]);

  if (path.startsWith("/kitchen")) return null;
  const isParcel = (r: Row) => !!r.orders && (r.orders.type === "takeaway" || r.orders.type === "delivery" || !!r.orders.channel_id);
  const shown = rows.filter((r) => !servedHere.has(r.id));
  const parcelRows = parcels ? shown.filter(isParcel) : [];
  const mineRows = shown.filter((r) => !isParcel(r) && r.orders?.type === "dine_in" && (all || r.orders.created_by === me));
  const list = open === "parcel" ? parcelRows : open === "mine" ? mineRows : [];
  const label = (r: Row) => r.orders?.dining_tables?.name ? r.orders.dining_tables.name
    : r.orders?.token_no ? `Token ${r.orders.token_no}` : r.orders?.customer_name || `#${r.orders?.order_no ?? r.kot_no}`;
  const kind = (r: Row) => r.orders?.channel_id ? "Online" : r.orders?.type === "delivery" ? "Delivery" : r.orders?.type === "takeaway" ? "Takeaway" : "Dine in";
  /* 2026-12-20: with no line, Served is kept on this device and sent when it is back — as the kitchen's own Served is
     (kot_status); it said "No connection" and the dish stayed at the pass on the waiter's phone */
  const served = (r: Row) => start(async () => {
    const x = await reach(() => sendOrQueue(() => setKotStatus(r.id, "served"), () => enqueue("kot_status", { id: r.id, status: "served" }, `${label(r)} · served`)));
    if (x && "error" in x && x.error) { toast(x.error, "err"); return; }
    if (!x) toast(`${label(r)} · served — saved on this device, sent when the line is back`);
    setRows((rs) => rs.filter((y) => y.id !== r.id));
    if (list.length <= 1) setOpen(null);
  });
  const bubbles = ([["parcel", parcelRows.length, Package, "var(--color-orange)", "Parcels ready"], ["mine", mineRows.length, BellRing, "var(--color-green)", "Your orders ready"]] as const).filter(([, n]) => n > 0);
  if (!bubbles.length && !open) return null;

  return (
    <>
      <div className="fixed z-40 right-4 md:right-6 flex flex-col gap-3 bottom-[calc(var(--tabbar)+12px+56px+14px)] md:bottom-[calc(24px+56px+14px)]" data-ready-dock>
        {bubbles.map(([k, n, Icon, hue, title]) => (
          <button key={k} type="button" onClick={() => setOpen(k)} aria-label={`${title}: ${n}`} title={title} data-ready={k}
            className="ready-bubble relative h-14 w-14 rounded-full grid place-items-center text-white" style={{ background: hue, ["--hue" as string]: hue }}>
            <Icon size={24} strokeWidth={2.2} aria-hidden />
            <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1.5 rounded-full bg-[var(--color-red)] text-white text-[12px] font-bold grid place-items-center ring-2 ring-[var(--color-bg)] num" data-ready-count={n}>{n}</span>
          </button>
        ))}
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open === "parcel" ? "Parcels ready" : "Your orders ready"}>
        {/* each ticket a card (2026-11-01, the owner marked the rows and the button): the table or token on a tile in the
            dock's colour, what it is, the dishes, how long it has stood at the pass, and one flat Served key. The pale box the owner
            saw round the old button was the Sheet pinning the last row's button as the dialog's footer (markSheetFoot, now never
            inside a list item) */}
        <ul className="space-y-2.5" data-ready-list={open ?? ""}>
          {list.map((r) => {
            const dishes = r.order_items.filter((i) => i.status !== "cancelled");
            const mins = r.ready_at ? Math.round((Date.now() - new Date(r.ready_at).getTime()) / 60000) : 0;
            return (
              <li key={r.id} className="ready-row" style={{ ["--hue" as string]: open === "parcel" ? "var(--color-orange)" : "var(--color-green)" }} data-ready-row>
                <span className="ready-tile" aria-hidden>
                  {open === "parcel" ? <Package size={18} /> : <BellRing size={18} />}
                  <b className="font-display">{label(r).replace(/^Token /, "#")}</b>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] font-bold text-steel truncate">{kind(r)} · #{r.orders?.order_no}</span>
                  <span className="block mt-0.5 text-[14.5px] font-semibold text-[var(--color-label)] line-clamp-2">{dishes.map((i) => `${i.qty} × ${i.name_snapshot}`).join(", ")}</span>
                  <span className="ready-since num" data-late={mins >= 5 || undefined}>Ready {ago(r.ready_at)}</span>
                </span>
                <button type="button" disabled={pending} onClick={() => served(r)} className="ready-go" aria-label={`${open === "parcel" ? "Handed over" : "Served"} · ${label(r)}`} data-ready-served><Check size={17} strokeWidth={2.6} aria-hidden /><span>{open === "parcel" ? "Handed over" : "Served"}</span></button>
              </li>
            );
          })}
          {list.length === 0 && <li className="text-sm text-steel py-4 text-center">All taken out.</li>}
        </ul>
      </Sheet>
    </>
  );
}
