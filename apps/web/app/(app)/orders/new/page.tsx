import { aiEnabled } from "@/lib/ai";
import { manualAllowed } from "@/lib/manualBilling";
import { createClient } from "@/lib/supabase/server";
import { holdDue } from "@/lib/holdDue";
import { requireSession, featureOn } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { withOptions } from "@/lib/menuOptions";
import { optionReads, optionsFor } from "@/lib/scoped";
import { asHappyHour } from "@dineflow/shared";
import { tableFromParam } from "@/lib/tableLink";
import type { HadLine } from "@/lib/nextUp";
import { PosClient } from "./PosClient";

export const metadata = { title: "New order" };

const MENU = "id, name, price, gst_rate, is_veg, category_id, is_available, is_combo, image_url, station, prep_minutes, categories(station)";

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ table?: string; type?: string; add?: string; tab?: string }> }) {
  const { table: asked, type, add, tab } = await searchParams;
  const s = await createClient(); const held = holdDue(s);   // a booking due now holds its table or room (0154)
  // the session travels with the page's own rows, not in front of them: one trip, not two
  const [session, { data: categories }, { data: items }, { data: tables }, { data: inHouse }, { data: stock }, { data: running }, v0, g0, l0, c0, { data: pairings }, { data: sold }, { data: booked }, { data: cleans }, { data: addRow }, { data: had }] = await Promise.all([
    requireSession(),
    s.from("categories").select("id, name").order("sort_order"),
    // 0221: how each dish is taxed — liquor carries VAT, not GST (the offline bill draws it before the server pins it)
    s.from("menu_items").select(`${MENU}, tax_class, vat_rate`).order("name"),
    s.from("dining_tables").select("id, name, status").order("sort_order"),
    s.from("bookings").select("id, booking_no, rooms(number), guests(full_name)").eq("status", "checked_in"),
    // how many portions of each dish the pantry can still cover, so the till can say so before a
    // waiter promises it to a table rather than after the kitchen has picked the ticket up
    s.rpc("menu_stock"),
    // the orders already running on a table, so tapping an occupied one can offer the open ticket
    // open tickets for the top strip: the tables', and (2026-10-24) the parcels' — a parcel shows parcels, never tables
    s.from("orders").select("id, order_no, table_id, type, token_no, customer_name, created_at, order_items(qty, status), dining_tables(name), bills(status)").eq("status", "open").in("type", ["dine_in", "takeaway", "delivery"]).order("created_at", { ascending: false }).limit(60),
    // sizes, add-on groups and combo parts: what a dish asks before it goes on a ticket
    ...optionReads(s),
    // what this property's guests order together, for "Goes well with" at the till (0080) — only asked while the add-on is
    // on (0175): the rail is the one query of its own this page makes
    requireSession().then(async (ss) => ({ data: featureOn(ss, "till-pairings") ? (await s.rpc("menu_pairings")).data : [] })),
    // what sells most here, for the till's Popular chip: plates in the last 30 days
    s.from("order_items").select("menu_item_id, qty").gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString()).neq("status", "cancelled").not("menu_item_id", "is", null).limit(5000),
    // today's bookings that hold a table, and the tables still being cleaned: with the open orders, what is not free
    s.from("reservations").select("table_id, at_time").eq("on_date", todayIST()).in("status", ["requested", "confirmed"]).not("table_id", "is", null),
    s.from("table_cleanings").select("table_id").in("status", ["pending", "in_progress"]),
    // *Add items* on an open order (0165): the order the new dishes join, as a new kitchen ticket on it
    add && /^[0-9a-f-]{36}$/i.test(add) ? s.from("orders").select("id, order_no, table_id, type, status, customer_name, bills(status)").eq("id", add).maybeSingle() : Promise.resolve({ data: null }),
    // "Same again" (0257): what the order being added to has had — asked only while the waiter card is on
    (add && /^[0-9a-f-]{36}$/i.test(add)) || asked ? requireSession().then(async (ss) => {
      if (!featureOn(ss, "waiter-card")) return { data: null };
      const q = s.from("order_items").select("menu_item_id, variant_id, qty, status, kot_id, created_at, orders!inner(id, table_id, status, dining_tables(name))").eq("orders.status", "open");
      if (add) return q.eq("order_id", add);
      // the address names the table (lib/tableLink.ts) and its id is not known until these reads are back: ask by either
      return /^[0-9a-f-]{36}$/i.test(asked!) ? q.eq("orders.table_id", asked!)
        : s.from("order_items").select("menu_item_id, variant_id, qty, status, kot_id, created_at, orders!inner(id, table_id, status, dining_tables!inner(name))").eq("orders.status", "open").eq("orders.dining_tables.name", asked!.trim());
    }) : Promise.resolve({ data: null }),
  ]);
  // ?table= says the table by its name ("T3", 2026-12-27) or, as before, by its id (lib/tableLink.ts): from here on it is the id
  const table = tableFromParam(asked, (tables ?? []) as { id: string; name: string }[]);
  // it joins while it is open and no bill is printed on it (0145's rule for QR rounds); otherwise the till sends a separate order
  const ar = addRow as { id: string; order_no: number; table_id: string | null; type: string; status: string; customer_name: string | null; bills: { status: string }[] | null } | null;
  const addTo = ar && ar.status === "open" && !(ar.bills ?? []).some((b) => b.status === "unpaid" || b.status === "paid")
    ? { id: ar.id, order_no: ar.order_no, table_id: ar.table_id, type: ar.type as "dine_in" | "takeaway" | "delivery" | "room_service", customer_name: ar.customer_name } : null;
  // the master reads every property's options (lib/scoped.ts): only for it, ask again for this property
  const [{ data: variants }, { data: groups }, { data: links }, { data: combos }] = await optionsFor(s, session, [v0, g0, l0, c0] as const);
  // A new order picks from the free tables only (2026-10-20, the owner): not one with an open order or marked occupied,
  // not one held — marked reserved, or a booking due from 30 min ago to 2 h from now (IST) — and not one being cleaned.
  const ist = new Date(Date.now() + 5.5 * 3600000); const nowMin = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const minsOf = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
  const notFree: Record<string, "occupied" | "reserved" | "cleaning"> = {};
  for (const c of (cleans ?? []) as { table_id: string }[]) notFree[c.table_id] = "cleaning";
  for (const b of (booked ?? []) as { table_id: string; at_time: string }[]) { const m = minsOf(b.at_time); if (m >= nowMin - 30 && m <= nowMin + 120) notFree[b.table_id] = "reserved"; }
  for (const t of (tables ?? []) as { id: string; status: string }[]) if (t.status === "reserved") notFree[t.id] = "reserved";
  for (const t of (tables ?? []) as { id: string; status: string }[]) if (t.status === "occupied") notFree[t.id] = "occupied";
  for (const o of (running ?? []) as { table_id: string | null }[]) if (o.table_id) notFree[o.table_id] = "occupied";
  const popular: Record<string, number> = {};
  for (const r of (sold ?? []) as { menu_item_id: string; qty: number }[]) popular[r.menu_item_id] = (popular[r.menu_item_id] ?? 0) + Number(r.qty);
  const pairs: Record<string, { id: string; n: number }[]> = {};
  for (const p of (pairings ?? []) as { item: string; pair: string; together: number }[]) (pairs[p.item] ??= []).push({ id: p.pair, n: p.together });
  /* 0221: before the migration the read with tax_class fails — read the menu as before (every dish is then GST). A liquor dish
     carries the VAT % the server will pin on its line (order_item_tax: the dish's own, else the property's Bar VAT %) as
     liquor_vat, for the bill this device draws while a ticket waits offline. */
  type Row = { id: string; name: string; price: number; is_combo?: boolean; tax_class?: string | null; vat_rate?: number | null };
  const rows = ((items ?? (await s.from("menu_items").select(MENU).order("name")).data ?? []) as Row[])
    .map(({ tax_class, vat_rate, ...m }) => ({ ...m, liquor_vat: tax_class === "liquor" ? Number(vat_rate ?? session.restaurant.bar_vat_rate ?? 0) : null }));
  const menu = withOptions(rows, (variants ?? []) as never, (groups ?? []) as never, links ?? [], combos ?? []);
  // 0166 (the owner): a table takes one open order and none while it is being cleaned. Opened on a table whose order is
  // still open with no bill, the till adds to that order; opened on a table being cleaned, it starts with no table chosen.
  type Run = { id: string; order_no: number; table_id: string | null; type: string; customer_name?: string | null; bills: { status: string }[] | null };
  const busyOn = !addTo && table ? ((running ?? []) as Run[]).find((o) => o.table_id === table) : undefined;
  const into = addTo ?? (busyOn && !(busyOn.bills ?? []).some((b) => b.status === "unpaid" || b.status === "paid")
    ? { id: busyOn.id, order_no: busyOn.order_no, table_id: busyOn.table_id, type: busyOn.type as "dine_in" | "takeaway" | "delivery" | "room_service", customer_name: busyOn.customer_name ?? null } : null);
  const first = table && notFree[table] === "cleaning" ? null : table || into?.table_id || null;
  /* T5, the Bar's tabs: ?tab=1 opens a running tab for a guest at the bar counter — no table, the guest's name. Only where the Bar add-on is on,
     and never while adding to an order (that order already is what it is). */
  const barTab = tab === "1" && !add && featureOn(session, "bar");
  await held;
  /* 0224: the Bar's happy hour — the setting rides in the session bundle (absent until 0224 is applied); only where the add-on is on */
  const happyHour = featureOn(session, "bar") ? asHappyHour((session.restaurant as { bar_happy_hour?: unknown }).bar_happy_hour) : null;
  return <PosClient happyHour={happyHour} barTab={barTab} manual={manualAllowed(session.restaurant as { manual_billing?: boolean }, session.profile.role)} stockBlock={(session.restaurant as { stock_block?: boolean }).stock_block !== false} categories={categories ?? []} items={menu as never} tables={tables ?? []} initialTable={barTab ? null : first} addTo={barTab ? null : into} initialType={!barTab && (type === "takeaway" || type === "delivery") ? type : null}
    inHouse={(inHouse ?? []) as never} stock={(stock ?? {}) as never} running={(running ?? []) as never}
    /* 0175: the spoken order needs the server's key and the AI and "Say the order" add-ons; the promise its own add-on */
    ai={aiEnabled() && featureOn(session, "ai") && featureOn(session, "till-voice")}
    promise={session.restaurant.promise_enabled && featureOn(session, "promise") ? { minutes: Number(session.restaurant.promise_minutes ?? 30), pct: Number(session.restaurant.promise_pct ?? 0) } : null} usual={featureOn(session, "waiter-card")} had={into ? ((had ?? []) as unknown as (HadLine & { orders: { id: string } })[]).filter((h) => h.orders.id === into.id).map(({ orders: _o, ...h }) => h) : []} pairs={pairs} popular={popular} notFree={notFree} />;
}
