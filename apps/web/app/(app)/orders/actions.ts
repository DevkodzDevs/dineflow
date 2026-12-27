"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { wrote } from "@/lib/wrote";
import { newOrderSchema } from "@dineflow/shared";
import { z } from "zod/v4";
import { askJson } from "@/lib/ai";
import { requireSession, featureOn } from "@/lib/auth";
import { tellOwnerSoon } from "@/lib/ownerAlert";

const bump = () => ["/orders", "/kitchen", "/billing", "/dashboard", "/inventory"].forEach((p) => revalidatePath(p));

export async function placeOrder(input: unknown) {
  const parsed = newOrderSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const s = await createClient();
  const d = parsed.data;
  const raw = input as { client_id?: string; placed_at?: string };
  // placed_at is the offline outbox's own clock, kept so a bill replayed after a dead hour carries the time the guest ordered
  // (0166/0167 let such a replay through the busy-table and pantry checks). It is believed only with the outbox's client_id,
  // only as a real moment, only in the past, and only within three days (2026-11-17 security review): a fresh order that
  // merely names a time is an ordinary order and gets every check.
  const at = raw.placed_at ? Date.parse(raw.placed_at) : NaN;
  const placedAt = raw.client_id && Number.isFinite(at) && at <= Date.now() + 60_000 && at >= Date.now() - 3 * 86_400_000 ? new Date(at).toISOString() : null;
  const { data, error } = await s.rpc("place_order", {
    p_type: d.type, p_table_id: d.table_id ?? null, p_items: d.items,
    p_customer: { name: d.customer_name ?? null, phone: d.customer_phone ?? null },
    p_note: d.note || null, p_client_id: raw.client_id ?? null, p_placed_at: placedAt,
    p_promise: d.promise ?? false,
  });
  if (error) return { error: error.message };
  bump();
  return { ok: true, orderId: data as string };
}
/** *Add items* on an open order (0165): a new kitchen ticket on the same order, so its running total and its bill include
 *  it — it used to be a second order on the table until somebody merged. Refused once the bill is printed. */
export async function addItems(input: unknown) {
  const parsed = newOrderSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const raw = input as { add_to?: string; client_id?: string };
  if (!raw.add_to || !/^[0-9a-f-]{36}$/i.test(raw.add_to)) return { error: "No order to add to" };
  const s = await createClient();
  const d = parsed.data;
  // client_id: the round's id from the till — a retry after a lost answer adds nothing twice (0165's kots.client_id)
  const cid = raw.client_id && /^[0-9a-f-]{36}$/i.test(raw.client_id) ? raw.client_id : null;
  const { data, error } = await s.rpc("order_add_items", { p_order_id: raw.add_to, p_items: d.items, p_note: d.note || null, p_client_id: cid });
  if (error) return { error: error.message };
  bump();
  return { ok: true, orderId: data as string };
}
export async function setItemStatus(id: string, status: string) {
  const s = await createClient(); const { error } = await s.from("order_items").update({ status }).eq("id", id);
  if (error) return { error: error.message }; bump(); return { ok: true };
}
export async function setKotStatus(kotId: string, status: "preparing" | "ready" | "served") {
  const s = await createClient();
  const { error } = await s.from("order_items").update({ status }).eq("kot_id", kotId).neq("status", "cancelled");
  if (error) return { error: error.message }; bump(); return { ok: true };
}
/** A station bumps only its own lines; the ticket as a whole follows once every station is done. */
export async function setItemsStatus(ids: string[], status: "preparing" | "ready") {
  if (!ids.length) return { ok: true };
  const s = await createClient(); const { error } = await s.from("order_items").update({ status }).in("id", ids).neq("status", "cancelled");
  if (error) return { error: error.message }; bump(); return { ok: true };
}
/** A ticket bumped by mistake comes back to "ready" — the recall key every kitchen screen has. */
export async function recallKot(kotId: string) {
  const s = await createClient(); const { error } = await s.rpc("recall_kot", { p_kot_id: kotId });
  if (error) return { error: error.message }; bump(); return { ok: true };
}
/** Through cancel_order (0087): managers and cashiers, with a reason; one audit line; the table freed if nothing else runs on it. */
export async function cancelOrder(id: string, reason: string) {
  const s = await createClient(); const { error } = await s.rpc("cancel_order", { p_order_id: id, p_reason: reason });
  if (error) return { error: error.message }; tellOwnerSoon(); bump(); return { ok: true };
}
/** One dish off an open order. Anyone while it is pending; once the kitchen has started it, a manager. */
export async function cancelLine(id: string, reason: string) {
  const s = await createClient(); const { error } = await s.rpc("cancel_line", { p_item_id: id, p_reason: reason });
  if (error) return { error: error.message }; tellOwnerSoon(); bump(); return { ok: true };
}
/** The whole order goes to another table. */
export async function moveOrder(orderId: string, tableId: string) {
  const s = await createClient(); const { error } = await s.rpc("move_order", { p_order_id: orderId, p_table_id: tableId });
  if (error) return { error: error.message }; bump(); return { ok: true as const };
}
/** This order's lines and tickets join another open order; this one closes as merged. */
export async function mergeOrders(fromId: string, intoId: string) {
  const s = await createClient(); const { error } = await s.rpc("merge_orders", { p_from: fromId, p_into: intoId });
  if (error) return { error: error.message }; bump(); return { ok: true as const };
}
/** Chosen lines — whole or in part — move to a new order on the same table, billed on its own. */
export async function splitOrder(orderId: string, lines: { id: string; qty?: number }[]) {
  const s = await createClient(); const { data, error } = await s.rpc("split_order", { p_order_id: orderId, p_lines: lines });
  if (error) return { error: error.message };
  const { data: o } = await s.from("orders").select("order_no").eq("id", data as string).maybeSingle();
  bump(); return { ok: true as const, orderId: data as string, orderNo: o?.order_no as number | undefined };
}
/** A held course goes to the kitchen now. */
export async function fireKot(kotId: string) {
  const s = await createClient(); const { error } = await s.rpc("fire_kot", { p_kot_id: kotId });
  if (error) return { error: error.message }; bump(); return { ok: true as const };
}
/** A waiter answers a table's call (the table's QR: waiter, bill, water) — one call, or all of a table's open ones (0103). */
export async function answerCall(tableId: string) {
  const s = await createClient(); const { data, error } = await s.rpc("service_call_done", { p_id: null, p_table: tableId });
  if (error) return { error: error.message }; revalidatePath("/orders"); return { ok: true, answered: Number(data ?? 0) };
}
export async function setTableStatus(id: string, status: "free" | "reserved") {
  const s = await createClient(); const bad = wrote(await s.from("dining_tables").update({ status }).eq("id", id).select("id"), "That table could not be changed."); if (bad) return bad; bump(); revalidatePath("/tables"); return { ok: true };
}

/* ── AI: an order in plain words, turned into cart lines on this property's own menu ──────── */
const spokenOrder = z.object({
  lines: z.array(z.object({
    menu_item_id: z.string().describe("An id from the menu list, exactly as given"),
    qty: z.number().int().min(1).max(50),
    note: z.string().max(120).nullable().describe("Only what changes the cooking: less spicy, no onion, extra gravy. Null when nothing was said."),
  })).max(30),
  table: z.string().max(20).nullable().describe("The table's name exactly as it appears in the tables list, if the order names one"),
  order_type: z.enum(["dine_in", "takeaway", "delivery", "room_service"]).nullable().describe("Only when the words make it clear: parcel/pack/takeaway, deliver, room number"),
  customer_name: z.string().max(60).nullable().describe("A name given for a parcel or delivery, or 'Room 104' for room service"),
  unresolved: z.array(z.string().max(60)).max(10).describe("Things asked for that are not on this menu, in the words used"),
});
/**
 * "Two chicken biryani, one without onion, and a lime soda for table four." The model reads it the
 * way a waiter would — quantity words, Indian-English and transliterated dish names, cooking notes,
 * the table — and answers only in ids from this property's menu. Anything it names that is not on
 * the menu comes back as `unresolved` for the waiter to see, never as the nearest thing.
 *
 * Nothing is placed. The lines land in the cart; the waiter reads them and presses Send.
 */
export async function parseOrder(text: string) {
  const said = text.trim().slice(0, 600);
  if (!said) return { error: "Say or type the order first." };
  // 0175: a paid call on the server's key — only while the property has the AI and "Say the order" add-ons
  const session = await requireSession();
  if (!featureOn(session, "ai") || !featureOn(session, "till-voice")) return { error: "Say the order is not switched on for this property." };
  const s = await createClient();
  const [{ data: menu }, { data: tables }] = await Promise.all([
    s.from("menu_items").select("id, name, price, is_veg, is_available, categories(name)").eq("is_active", true).order("name"),
    s.from("dining_tables").select("id, name").order("sort_order"),
  ]);
  if (!menu?.length) return { error: "The menu is empty." };
  const known = new Map(menu.map((m) => [m.id, m]));
  const r = await askJson({
    schema: spokenOrder, effort: "low", maxTokens: 2500,
    system: `You take a food order for a restaurant in India from a waiter's spoken or typed words and map it onto the restaurant's own menu. Quantities may be words (two, a couple, half a dozen). Dish names may be shortened, misspelt, in Indian English, or transliterated from Tamil, Hindi, Malayalam, Kannada or Telugu (kozhi = chicken, murgh = chicken, meen = fish, paneer, sabzi, roti, parotta); match on the dish itself. "Without X", "no X", "extra X", "less spicy", "Jain" are cooking notes on that line. "Parcel", "pack", "takeaway" mean takeaway; "deliver" means delivery; "room 104" means room service for Room 104. "Table 4", "T4", "table four" is the table — answer with its name from the list. Use only ids from the menu list. If something ordered is not on the menu at all, put the words under unresolved and do not substitute. A dish marked unavailable is still on the menu — include it; the till will warn.`,
    user: `Order as said: "${said}"\n\nMenu (id · name · ₹ · veg · category · available):\n${menu.map((m) => `${m.id} · ${m.name} · ${m.price} · ${m.is_veg ? "veg" : "non-veg"} · ${(m.categories as unknown as { name?: string } | null)?.name ?? "-"} · ${m.is_available ? "yes" : "sold out today"}`).join("\n")}\n\nTables: ${(tables ?? []).map((t) => t.name).join(", ") || "none"}`,
  });
  if (!r.ok) return { error: r.error };
  const lines = r.data.lines
    .filter((l) => known.has(l.menu_item_id))
    .map((l) => ({ menu_item_id: l.menu_item_id, name: known.get(l.menu_item_id)!.name, qty: l.qty, note: l.note?.trim() || null }));
  const table = r.data.table ? (tables ?? []).find((t) => t.name.toLowerCase() === r.data.table!.toLowerCase()) ?? null : null;
  if (!lines.length && !r.data.unresolved.length) return { error: "Could not make out any dish in that. Try again." };
  return { ok: true as const, lines, table_id: table?.id ?? null, table_name: table?.name ?? null, order_type: r.data.order_type, customer_name: r.data.customer_name, unresolved: r.data.unresolved };
}

export type PhoneCard = {
  customer: { name: string | null; address: string | null; visits: number; spend: number; notes: string | null; last: string | null } | null;
  last_address: string | null;
  orders: { id: string; no: number; type: string; at: string; items: { menu_item_id: string | null; variant_id: string | null; name: string; variant: string | null; qty: number; price: number }[] }[];
} | null;
/** The call screen's card for a number (0105 phone_order_card): who they are, where they live, what they had. */
export async function phoneCard(phone: string) {
  const s = await createClient(); const { data, error } = await s.rpc("phone_order_card", { p_phone: phone });
  if (error) return { error: error.message }; return { ok: true as const, card: data as PhoneCard };
}
/** What this guest orders again and again (0257) — asked only while the waiter card is on, once a phone number is whole. */
export async function guestUsual(phone: string) {
  const s = await createClient(); const { data, error } = await s.rpc("guest_usual", { p_phone: phone });
  if (error) return { error: error.message }; return { ok: true as const, usual: (data ?? []) as { id: string; variant_id: string | null; n: number }[] };
}
/** Where a delivery goes — on the order, and kept on the customer for the next call (0105 order_delivery). */
export async function setDelivery(orderId: string, address: string) {
  const s = await createClient(); const { error } = await s.rpc("order_delivery", { p_order: orderId, p_address: address });
  if (error) return { error: error.message }; return { ok: true as const };
}
