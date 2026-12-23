import "server-only";
import { revalidatePath } from "next/cache";
import { balanceDue } from "@dineflow/shared";
import type { createClient } from "@/lib/supabase/server";
import type { Session } from "@/lib/auth";
import { modulesOf, reach } from "@/lib/assist/data";
import { fmtDate, fmtTime } from "@/lib/format";
import { SCREENS, nextNames, tableKey, type Cmd } from "./commands";

/**
 * Madz's hands (2026-12-23): one command, carried out with the signed-in person's own sign-in — the same database rules,
 * role fences and functions as the buttons on the screens, so Madz can never do what that person could not do by hand.
 * Two commands write (make tables, join two tables' orders); they are bounded and say exactly what they did. Everything
 * else reads. Records are data: nothing read here is ever taken as an instruction.
 */

type DB = Awaited<ReturnType<typeof createClient>>;
export type Tone = "ok" | "info" | "err";
/** What Madz says back, where to go after (a screen path), and how the robot should take it. */
export type Reply = { say: string; tone: Tone; go?: string; did?: string };

const BOSS = ["owner", "manager"];
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const mins = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
/** "12 min ago", "3 h ago", and after a day the date and time (India time) */
const ago = (iso: string) => { const m = mins(iso); return m < 60 ? `${m} min ago` : m < 24 * 60 ? `${Math.round(m / 60)} h ago` : `on ${fmtDate(iso)} at ${fmtTime(iso)}`; };

/** The screen a path belongs to, as the app's module key ("tables" lives under Orders). */
const moduleOf = (path: string) => { const m = path.split("/")[1] || "dashboard"; return m === "tables" ? "orders" : m; };

export async function run(cmd: Cmd, { s, session }: { s: DB; session: Session }): Promise<Reply> {
  const mods = modulesOf(session), r = reach(mods), role = session.profile.role;
  const rooms = session.restaurant.property_type !== "restaurant";

  switch (cmd.k) {
    case "go": {
      if (!mods.includes(moduleOf(cmd.path)) && cmd.path !== "/dashboard") return { say: `${cmd.name} isn't open to your role. The owner can add it for you in Staff.`, tone: "err" };
      return { say: `Opening ${cmd.name}.`, tone: "ok", go: cmd.path };
    }

    case "create_tables": {
      if (!BOSS.includes(role)) return { say: "Only the owner or a manager can add tables.", tone: "err" };
      const count = Math.min(20, Math.max(1, Math.round(cmd.count))), seats = Math.min(30, Math.max(1, Math.round(cmd.seats ?? 4)));
      const { data: have, error: e1 } = await s.from("dining_tables").select("name, sort_order");
      if (e1) return { say: "I couldn't read the tables just now. Try again in a moment.", tone: "err" };
      const names = nextNames((have ?? []).map((t) => String(t.name)), count);
      let order = Math.max(0, ...(have ?? []).map((t) => Number(t.sort_order) || 0));
      const rows = names.map((name) => ({ name, capacity: seats, zone: cmd.zone, sort_order: ++order }));
      const { error } = await s.from("dining_tables").insert(rows);
      if (error) return { say: "Those tables couldn't be added. Nothing was changed.", tone: "err" };
      revalidatePath("/", "layout");
      const list = names.length > 2 ? `${names[0]} to ${names[names.length - 1]}` : names.join(" and ");
      return { say: `Done. ${count} new table${count > 1 ? "s" : ""} on ${cmd.zone}: ${list}, ${seats} seats each.`, tone: "ok", go: "/tables", did: `added ${names.join(", ")} on ${cmd.zone}` };
    }

    case "join_tables": {
      if (!r.floor) return { say: "Joining tables is for the floor team. It isn't open to your role.", tone: "err" };
      const { data: tables } = await s.from("dining_tables").select("id, name");
      const find = (k: string) => (tables ?? []).find((t) => tableKey(String(t.name)) === tableKey(k));
      const A = find(cmd.a), B = find(cmd.b);
      if (!A || !B) return { say: `I can't find table ${!A ? cmd.a : cmd.b}. Check the name on the Tables screen.`, tone: "err", go: "/tables" };
      const { data: open } = await s.from("orders").select("id, order_no, table_id").eq("status", "open").in("table_id", [A.id, B.id]).order("created_at");
      const onA = (open ?? []).find((o) => o.table_id === A.id), onB = (open ?? []).find((o) => o.table_id === B.id);
      if (!onA && !onB) return { say: `${A.name} and ${B.name} are both free, so there's nothing to join yet. Start the order on ${A.name}; when the party spreads to ${B.name}, ask me again.`, tone: "info", go: "/tables" };
      if (!onA || !onB) {
        const busy = onA ? A : B, free = onA ? B : A;
        return { say: `${free.name} has no order of its own yet, so there's nothing to merge. Add the dishes for ${free.name} to ${busy.name}'s order (#${(onA ?? onB)!.order_no}) and it stays one bill.`, tone: "info", go: `/orders/${(onA ?? onB)!.id}` };
      }
      if (onA.id === onB.id) return { say: `${A.name} and ${B.name} are already one order (#${onA.order_no}).`, tone: "info" };
      const { error } = await s.rpc("merge_orders", { p_from: onB.id, p_into: onA.id });
      if (error) return { say: `I couldn't join them: ${error.message.slice(0, 120)}`, tone: "err" };
      ["/orders", "/tables", "/kitchen", "/billing", "/dashboard"].forEach((p) => revalidatePath(p));
      return { say: `Joined. ${B.name}'s order is now part of ${A.name}'s order #${onA.order_no}: one order, one bill.`, tone: "ok", go: "/tables", did: `merged order #${onB.order_no} into #${onA.order_no}` };
    }

    case "bill": {
      if (!r.money) return { say: "Bills aren't open to your role.", tone: "err" };
      const { data: b } = await s.from("bills").select("id, bill_no, total, status, created_at, paid_at, payments(amount)").eq("bill_no", cmd.no).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!b) return { say: `There's no bill #${cmd.no}.`, tone: "err" };
      const total = Number(b.total), due = balanceDue(total, b.payments as { amount: number }[] | null);
      if (b.status === "paid") return { say: `Yes, bill #${b.bill_no} is paid: ${inr(total)}, settled ${b.paid_at ? ago(b.paid_at) : "earlier"}.`, tone: "ok" };
      if (b.status === "void") return { say: `Bill #${b.bill_no} was voided. Nothing is owed on it.`, tone: "info" };
      return { say: due + 0.01 < total ? `Bill #${b.bill_no} is part-paid: ${inr(total - due)} in, ${inr(due)} still to pay of ${inr(total)}.` : `No, bill #${b.bill_no} isn't paid yet: ${inr(total)}, printed ${ago(b.created_at)}.`, tone: "info", go: `/billing/${b.id}` };
    }

    case "room": {
      if (!rooms) return { say: "This property has no rooms.", tone: "info" };
      if (!r.rooms) return { say: "Rooms aren't open to your role.", tone: "err" };
      const { data: room, error } = await s.from("rooms").select("id, number, status, room_types(name)").eq("number", cmd.no).maybeSingle();
      if (error || !room) return { say: `I can't find room ${cmd.no}.`, tone: "err" };
      const [{ data: stay }, { data: hk }] = await Promise.all([
        s.from("bookings").select("status, check_out, guests(full_name)").eq("room_id", room.id).in("status", ["checked_in", "reserved"]).order("check_in").limit(1).maybeSingle(),
        s.from("housekeeping_tasks").select("status").eq("room_id", room.id).neq("status", "done").limit(1).maybeSingle(),
      ]);
      const type = (room.room_types as { name?: string } | null)?.name;
      const guest = (stay?.guests as { full_name?: string } | null)?.full_name;
      const what: Record<string, string> = {
        available: "clean and free", cleaning: "being cleaned right now", maintenance: "blocked for maintenance",
        occupied: `occupied${guest ? ` by ${guest}` : ""}${stay?.check_out ? `, checking out ${new Date(stay.check_out + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}` : ""}`,
        reserved: `reserved${guest ? ` for ${guest}` : ""}`,
      };
      const task = hk && room.status !== "cleaning" ? ` A cleaning task is ${String(hk.status).replace(/_/g, " ")}.` : "";
      return { say: `Room ${room.number}${type ? ` (${type})` : ""} is ${what[room.status] ?? room.status}.${task}`, tone: room.status === "available" ? "ok" : "info" };
    }

    case "table": {
      if (!r.floor) return { say: "Tables aren't open to your role.", tone: "err" };
      const { data: tables } = await s.from("dining_tables").select("id, name, status, capacity, zone");
      const t = (tables ?? []).find((x) => tableKey(String(x.name)) === tableKey(cmd.name));
      if (!t) return { say: `I can't find table ${cmd.name}.`, tone: "err" };
      const { data: o } = await s.from("orders").select("id, order_no, created_at, order_items(qty, status)").eq("status", "open").eq("table_id", t.id).limit(1).maybeSingle();
      if (!o) return { say: `${t.name} (${t.capacity} seats${t.zone ? `, ${t.zone}` : ""}) is ${t.status === "reserved" ? "reserved" : t.status === "cleaning" ? "being cleaned" : "free"}.`, tone: "info" };
      const items = (o.order_items as { qty: number; status: string }[] | null) ?? [];
      const waiting = items.filter((i) => i.status !== "served" && i.status !== "cancelled").length;
      return { say: `${t.name} has order #${o.order_no}, opened ${ago(o.created_at)}: ${items.length} line${items.length === 1 ? "" : "s"}${waiting ? `, ${waiting} still to serve` : ", all served"}.`, tone: "info", go: `/orders/${o.id}` };
    }

    case "summary": return summary(s, r, rooms);

    case "help":
      return { say: `I'm Madz. Ask me things like: "join table 4 and 5", "create 4 tables on the first floor", "is bill 23 paid?", ${rooms ? `"is room 102 clean?", ` : ""}"open the kitchen" or "what's happening now?"`, tone: "info" };

    default:
      return { say: `I didn't catch that one. Try "join table 4 and 5", "is bill 23 paid?", ${rooms ? `"is room 102 clean?", ` : ""}"open ${SCREENS[0].name.toLowerCase()}" or "what's happening?"`, tone: "info" };
  }
}

/** "What's happening?" — the house in a few sentences, only the parts this person's role can see. */
async function summary(s: DB, r: ReturnType<typeof reach>, rooms: boolean): Promise<Reply> {
  const since = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10) + "T00:00:00+05:30";
  const skip = Promise.resolve({ data: null });
  const [paid, unpaid, open, kots, tables, rs] = await Promise.all([
    r.money ? s.from("bills").select("total").eq("status", "paid").gte("paid_at", since) : skip,
    r.money ? s.from("bills").select("bill_no").eq("status", "unpaid") : skip,
    r.floor ? s.from("orders").select("id").eq("status", "open") : skip,
    r.kitchen ? s.from("kots").select("status, created_at").in("status", ["pending", "preparing", "ready"]) : skip,
    r.floor ? s.from("dining_tables").select("status") : skip,
    rooms && r.rooms ? s.from("rooms").select("status") : skip,
  ]);
  const out: string[] = [];
  const P = (paid.data ?? []) as { total: number }[];
  if (r.money) out.push(P.length ? `${inr(P.reduce((t, b) => t + Number(b.total), 0))} taken today from ${P.length} bill${P.length > 1 ? "s" : ""}` : "no bills paid yet today");
  if (r.floor) { const T = (tables.data ?? []) as { status: string }[]; out.push(`${(open.data ?? []).length} open order${(open.data ?? []).length === 1 ? "" : "s"}, ${T.filter((t) => t.status === "occupied").length} of ${T.length} tables in use`); }
  if (r.kitchen) {
    const K = (kots.data ?? []) as { status: string; created_at: string }[];
    const late = K.filter((k) => k.status !== "ready" && mins(k.created_at) > 15).length, ready = K.filter((k) => k.status === "ready").length;
    out.push(`${K.length} ticket${K.length === 1 ? "" : "s"} in the kitchen${late ? `, ${late} running late` : ""}${ready ? `, ${ready} ready to carry out` : ""}`);
  }
  if (r.money && (unpaid.data ?? []).length) out.push(`${(unpaid.data ?? []).length} bill${(unpaid.data ?? []).length > 1 ? "s" : ""} printed and not paid`);
  if (rooms && r.rooms) {
    const R = (rs.data ?? []) as { status: string }[], c = (k: string) => R.filter((x) => x.status === k).length;
    out.push(`rooms: ${c("occupied")} occupied, ${c("available")} ready, ${c("cleaning")} being cleaned${c("maintenance") ? `, ${c("maintenance")} blocked` : ""}`);
  }
  if (!out.length) return { say: "Nothing on my side to report for your role right now.", tone: "info" };
  const s1 = out.map((x, i) => (i === 0 ? x[0].toUpperCase() + x.slice(1) : x));
  return { say: `Right now: ${s1.join("; ")}.`, tone: "info" };
}
