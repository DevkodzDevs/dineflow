import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { readBoard } from "@/lib/board";
import { requireSession } from "@/lib/auth";
import { modulesFor } from "@dineflow/shared";
import { opensFor } from "@/lib/routeModule";
import { formatINR, todayIST } from "@/lib/format";
import { greetingAt, istHour } from "@/lib/greeting";
import { Live } from "./Live";
import { PlaceCard } from "@/components/work/PlaceCard";
import { Sun } from "lucide-react";
import { Overview, type Flap, type LiveRow, type Money, type Rank, type Tile, type Tx, type Who } from "./Overview";

export const metadata = { title: "Control room" };
export const dynamic = "force-dynamic";

const IST = 5.5 * 3600e3;

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ locked?: string }> }) {
  const s = await createClient();
  const today = todayIST();
  // The session travels with the page's own rows rather than in front of them: one round trip
  // to Mumbai, not two. The rooms queries are asked unconditionally — a restaurant has none, so
  // they come back empty, and waiting to learn which kind of property this is cost more than
  // the empty answers do.
  /* Today's takings, the week's curve and the top dishes are counted by the database
     (dashboard_figures, 0090). Added up here from raw rows they came out short past 1000 rows — a
     busy week of bills, a busy day of dish lines — and made this the slowest screen in the app. */
  /* The eleven lists come back from one request (dashboard_board, 0215), in the shapes the separate reads had: the
     live API has 10 database connections for everyone, and eleven requests at once for one screen — again on every live
     refresh — was what made screens queue under load (2026-12-08: 36 statements per open, measured on live). */
  const [session, board] = await Promise.all([requireSession(), readBoard("dashboard_board", () => s.rpc("dashboard_board"))]);   // a failed read is an error, not an empty board (lib/board.ts)
  type Line = { qty: number; price_snapshot: number; status: string };
  const rows = (board ?? {}) as {
    figs?: unknown;
    open?: { id: string; order_no: number; created_at: string; type: string; customer_name: string | null; dining_tables: { name: string } | null; order_items: Line[] }[];
    kots?: { id: string; status: string; created_at: string }[];
    low?: { id: string; name: string; unit: string; current_stock: number; reorder_level: number }[];
    tables?: { status: string; free?: boolean }[];
    rooms?: { status: string }[];
    bookings?: { id: string; status: string; check_in: string; check_out: string; rate: number; rooms: { number: string } | null; guests: { full_name: string } | null }[];
    hk?: number;
    online?: { id: string; status: string; gross: number }[];
    recent?: { id: string; bill_no: number; total: number; paid_at: string; payments: { method: string }[] }[];
    staff?: { id: string; full_name: string; role: string }[];
  };
  const { figs, kots, low, tables, rooms, bookings, online, recent, staff } = rows;
  // oldest first, so a live refresh never shuffles the floor list or the places line
  const open = rows.open?.slice().sort((x, y) => x.created_at.localeCompare(y.created_at) || x.order_no - y.order_no);

  const hotel = session.restaurant.property_type !== "restaurant";   // decides what is drawn, not what is asked
  /* a tile or a link is offered only into a section this person can open (lib/routeModule.ts — 2026-12-17: the demo has nine
     modules, and its board linked to Online orders and Room status: a click showed them, a reload sent the visitor back) */
  const mods = modulesFor(session.restaurant.property_type, session.profile.role, session.restaurant.enabled_modules ?? null, session.profile.allowed_modules ?? null);
  const opens = (href: string) => opensFor(mods, href);
  const fig = (figs ?? null) as { sales_today: number; desk_today?: number; week: { day: string; total: number }[]; top: { name: string; qty: number }[] } | null;
  const sales = Number(fig?.sales_today ?? 0);
  const desk = Number(fig?.desk_today ?? 0);   // stay payments and advances the front desk took today (0261)
  const inHouse = (bookings ?? []).filter((b: { status: string }) => b.status === "checked_in");
  const arrivals = (bookings ?? []).filter((b: { status: string; check_in: string }) => b.status === "reserved" && b.check_in <= today);
  const departures = inHouse.filter((b: { check_out: string }) => b.check_out <= today);
  const occ = rooms?.length ? Math.round((rooms.filter((r) => r.status === "occupied").length / rooms.length) * 100) : 0;
  const ready = rooms?.filter((r) => r.status === "available").length ?? 0;
  const dishes: Rank[] = (fig?.top ?? []).map((d) => ({ name: d.name, value: Number(d.qty) }));
  // free to seat, as the floor says it (0249: not seated, reserved, booked, held or being cleaned); its own mark until 0249 is in
  const freeTables = (tables ?? []).filter((t) => t.free ?? t.status === "free").length;
  const occupied = (tables ?? []).filter((t) => t.status === "occupied").length;
  /* the first paint's greeting; Overview keeps it in step with the clock once it is on the device (lib/greeting.ts) */
  const greet = greetingAt();
  const hour = istHour();   // the Tomorrow's-brief card below shows from 17:00
  const late = (kots ?? []).filter((k) => Date.now() - new Date(k.created_at).getTime() > 15 * 60000 && k.status !== "ready").length;
  const hkCount = Number(rows.hk ?? 0);
  const onlineGross = (online ?? []).reduce((t, o) => t + Number(o.gross), 0);
  const onFloor = (open ?? []).reduce((t, o) => t + (o.order_items as { qty: number; price_snapshot: number; status: string }[]).filter((i) => i.status !== "cancelled").reduce((x, i) => x + i.qty * Number(i.price_snapshot), 0), 0);

  /* Seven labelled days, oldest first, so the curve always has the same number of points
     whether the property traded every day or only twice. */
  const byDay = new Map<string, number>((fig?.week ?? []).map((d) => [d.day, Number(d.total)]));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() + IST - (6 - i) * 86400e3);
    const key = d.toISOString().slice(0, 10);
    return { day: d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }).slice(0, 2), value: byDay.get(key) ?? 0 };
  });

  /* money taken, not money to come: the front desk's own line instead of tonight's rates (F8); online is inside the paid bills */
  const parts: Money[] = hotel
    ? [{ label: "Dining", value: sales - onlineGross > 0 ? sales - onlineGross : sales, tone: "mint" }, { label: "Front desk", value: desk, tone: "amber" }, { label: "Online", value: onlineGross, tone: "sky" }]
    : [{ label: "Dining", value: sales - onlineGross > 0 ? sales - onlineGross : sales, tone: "mint" }, { label: "Online", value: onlineGross, tone: "amber" }, { label: "On the floor", value: onFloor, tone: "sky" }];

  /* A helper only so each branch of the ternaries below is typed as it is written: without a
     contextual type the string literals widen and "mint" stops being a Tone. */
  const tile = (t: Tile): Tile => t;
  const tiles: Tile[] = ([
    hotel
      ? tile({ icon: "BedDouble", label: "Occupancy", value: `${occ}%`, sub: `${inHouse.length} in house · ${ready} ready`, tone: occ >= 80 ? "mint" : "plain", href: "/rooms" })
      : tile({ icon: "Users", label: "Tables", value: `${occupied}/${tables?.length ?? 0}`, sub: `${open?.length ?? 0} open orders`, tone: occupied ? "mint" : "plain", href: "/orders" }),
    hotel
      ? tile({ icon: "ConciergeBell", label: "Front desk", value: `${arrivals.length} in · ${departures.length} out`, sub: arrivals.length ? "Waiting to check in" : departures.length ? "Due to check out" : "Nothing due today", tone: arrivals.length + departures.length ? "amber" : "plain", href: "/frontdesk" })
      : tile({ icon: "Bike", label: "Online orders", value: (online ?? []).filter((o) => o.status === "new").length, sub: `${formatINR(onlineGross)} today`, tone: (online ?? []).some((o) => o.status === "new") ? "chili" : "plain", href: "/online-orders" }),
    ...(hotel ? [tile({ icon: "Sparkles", label: "Room status", value: hkCount, sub: hkCount ? "Rooms still to turn" : "All rooms ready", tone: hkCount > 3 ? "chili" : hkCount ? "amber" : "plain", href: "/housekeeping" })] : []),
    tile({ icon: "Timer", label: "Running late", value: late, sub: late ? "Tickets over 15 minutes" : "Kitchen is on time", tone: late ? "chili" : "plain", href: "/kitchen" }),
    tile({ icon: "Boxes", label: "Low stock", value: low?.length ?? 0, sub: low?.length ? low.slice(0, 2).map((l) => l.name).join(", ") : "Pantry healthy", tone: low?.length ? "chili" : "plain", href: "/inventory" }),
  ] as Tile[]).filter((t) => opens(t.href));

  const floor: LiveRow[] = (open ?? []).map((o) => {
    const items = (o.order_items as { qty: number; price_snapshot: number; status: string }[]).filter((i) => i.status !== "cancelled");
    return {
      id: o.id as string,
      where: ((o.dining_tables as unknown as { name: string } | null)?.name) ?? (o.customer_name as string) ?? String(o.type).replace("_", " "),
      items: items.reduce((t, i) => t + i.qty, 0),
      total: items.reduce((t, i) => t + i.qty * Number(i.price_snapshot), 0),
      href: `/orders/${o.id as string}`,
    };
  });

  /* The three the split-flap tiles carry — the same three the old board showed, because they are
     the ones worth reading from the pass rather than from a chair. Each sits in a card of its own with its section's name
     and one line the tile cannot say (2026-12-02, the owner: "don't leave this much gap") — strings the Tamil and Hindi
     dictionaries already carry, so the cards translate whole. */
  const places = floor.map((r) => r.where);
  const placesLine = places.length ? places.slice(0, 4).join(" · ") + (places.length > 4 ? ` +${places.length - 4}` : "") : "Nothing open";
  const kitchenLine = late ? `${late} late` : kots?.length ? "On time" : "Nothing cooking";
  const flaps: Flap[] = hotel
    ? [{ value: occ, label: "% full", name: "Rooms", sub: `${ready} ready`, href: "/rooms", tone: occ >= 80 ? "live" : undefined },
       { value: open?.length ?? 0, label: "orders", name: "Orders", sub: placesLine, href: "/orders" },
       { value: kots?.length ?? 0, label: "in kitchen", name: "Kitchen", sub: kitchenLine, href: "/kitchen", tone: late ? "alert" : undefined }]
    : [{ value: `${occupied}/${tables?.length ?? 0}`, label: "tables", name: "Tables", sub: `${freeTables} free`, href: "/orders" },
       { value: open?.length ?? 0, label: "orders", name: "Orders", sub: placesLine, href: "/orders" },
       { value: kots?.length ?? 0, label: "in kitchen", name: "Kitchen", sub: kitchenLine, href: "/kitchen", tone: late ? "alert" : undefined }];

  /* the same shape for the other two tabs, so one list renders all three */
  const roomRows: LiveRow[] = (inHouse as unknown as { id: string; rate: number; rooms: { number: string } | null; guests: { full_name: string } | null }[])
    .map((b) => ({ id: b.id, where: b.rooms?.number ?? "—", items: 1, total: Number(b.rate), href: `/frontdesk/${b.id}` }));
  const webRows: LiveRow[] = ((online ?? []) as unknown as { id: string; status: string; gross: number }[])
    .filter((o) => !["rejected", "picked_up"].includes(o.status))
    .map((o) => ({ id: o.id, where: o.status === "new" ? "new" : o.status.slice(0, 4), items: 1, total: Number(o.gross), href: "/online-orders" }));

  const tx: Tx[] = ((recent ?? []) as unknown as { id: string; bill_no: number; total: number; paid_at: string; payments: { method: string }[] }[])
    .map((b) => ({ id: b.id, no: b.bill_no, total: Number(b.total), at: b.paid_at, method: b.payments?.[0]?.method ?? null }));
  const rota: Who[] = ((staff ?? []) as { id: string; full_name: string; role: string }[]).map((p) => ({ id: p.id, name: p.full_name, role: p.role }));

  return (
    <Live>
      {(await searchParams)?.locked && <div className="feather p-4 mb-4 text-sm flex items-center gap-3"><span className="h-9 w-9 rounded-xl bg-[var(--color-fill)] grid place-items-center">🔒</span><div><b>That section isn&apos;t switched on for this property.</b> <span className="text-steel">Ask the master admin.</span></div></div>}
      {session.profile.role === "owner" && !session.actingAs && session.restaurant.attend_lat == null && <PlaceCard rid={session.restaurant.id} property={session.restaurant.name} />}
      <Overview
        greet={greet}
        name={session.profile.full_name.split(" ")[0]}
        property={session.restaurant.name}
        owner={session.profile.full_name}
        money={sales + desk}
        parts={parts}
        tiles={tiles}
        flaps={flaps}
        dishes={dishes}
        tx={tx}
        staff={rota}
        days={days}
        floor={floor}
        rooms={roomRows}
        web={opens("/online-orders") ? webRows : []}
        locked={["reports", "billing", "staff", "frontdesk"].filter((k) => !opens(`/${k}`))}
        onFloor={onFloor}
        kitchen={kots?.length ?? 0}
      />
      {hour >= 17 && opens("/tomorrow") && (
        <Link href="/tomorrow" className="feather feather-lift edge-lit flex items-center gap-4 p-5 mt-4 bg-gradient-to-r from-card to-champagne-2/50 border-champagne/50">
          <span className="h-11 w-11 rounded-2xl bg-gradient-to-b from-saffron-2 to-saffron text-ink grid place-items-center shrink-0"><Sun size={20} /></span>
          <div className="flex-1 min-w-0"><div className="font-semibold">Tomorrow&apos;s brief is ready</div><div className="text-xs text-steel">Prep, buying, guests</div></div>
          <span className="text-sm font-semibold text-steel">Open →</span>
        </Link>
      )}
    </Live>
  );
}
