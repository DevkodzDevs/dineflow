import "server-only";
import { revalidatePath } from "next/cache";
import { balanceDue } from "@dineflow/shared";
import type { createClient } from "@/lib/supabase/server";
import type { Session } from "@/lib/auth";
import { modulesOf, reach } from "@/lib/assist/data";
import { fmtDate, fmtTime, todayIST } from "@/lib/format";
import { arriving, holds, roomsNow, tableMark, type BookedRow, type QueuedRow } from "@/lib/floor";
import { mergedRows } from "@/lib/merged";
import { nextNames, tableKey, type Cmd, type Lang } from "./commands";
import type { Act } from "./press";
import { quick } from "./quick";
import { asSaid, find } from "@/lib/pantry/read";
import type { PantryAsk } from "@/lib/pantry/open";
import { tamilWhen } from "./tamil";

/**
 * Madz's hands (2026-12-23): one command, carried out with the signed-in person's own sign-in — the same database rules,
 * role fences and functions as the buttons on the screens, so Madz can never do what that person could not do by hand.
 * Two commands write (make tables, join two tables' orders); they are bounded and say exactly what they did. "Press" does
 * nothing here: it names a button, and the page has the robot press it (lib/madz/press.ts) — the button's own rules apply.
 * Everything else reads. Records are data: nothing read here is ever taken as an instruction.
 *
 * Every answer is short (it is said aloud and shown in a bubble over the robot's head) and comes in three languages: English,
 * Tamil, and Mix — Tamil the way people speak it here, with the English words left in English. The person picks one (or
 * Auto: the language they asked in) in Settings → Appearance (2026-12-24). They are worded the way a cheerful colleague
 * talks ("ஆமாங்க! Bill 23 paid ஆயிடுச்சு."), not the way a report is written: no dashes, no "#", one thought to a sentence
 * (the owner, 2026-12-24: "the reply feels like an AI"). How each word is pronounced: lib/madz/say.ts.
 */

type DB = Awaited<ReturnType<typeof createClient>>;
export type Tone = "ok" | "info" | "err";
/** What Madz says back (in the asker's language, and in English for a device with no Tamil voice), where to go after, what to press. */
export type Reply = { say: string; en: string; tone: Tone; go?: string; act?: Act; pantry?: PantryAsk; did?: string };

const BOSS = ["owner", "manager"];
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const mins = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
/** "12 min ago", "3 h ago", and after a day the date and time (India time) */
const agoEn = (iso: string) => { const m = mins(iso); return m < 60 ? `${m} min ago` : m < 24 * 60 ? `${Math.round(m / 60)} h ago` : `on ${fmtDate(iso)} at ${fmtTime(iso)}`; };
const agoTaPure = (iso: string) => { const m = mins(iso); return m < 60 ? `${m} நிமிஷம் முன்னாடி` : m < 24 * 60 ? `${Math.round(m / 60)} மணி நேரம் முன்னாடி` : `${tamilWhen(iso)}-க்கு`; };
const agoTa = (iso: string) => { const m = mins(iso); return m < 60 ? `${m} நிமிஷம் முன்னாடி` : m < 24 * 60 ? `${Math.round(m / 60)} மணி நேரம் முன்னாடி` : `${fmtDate(iso)} ${fmtTime(iso)}-க்கு`; };

export async function run(cmd: Cmd, { s, session, lang, may }: { s: DB; session: Session; lang: Lang; may: string[] }): Promise<Reply> {
  const now = quick(cmd, lang, may); if (now) return now;
  const mods = modulesOf(session), r = reach(mods), role = session.profile.role;
  const rooms = session.restaurant.property_type !== "restaurant";
  /** one answer in English, Mix and Tamil; `say` is the one the person picked */
  const A = (tone: Tone, en: string, mix: string, ta: string, more: Partial<Reply> = {}): Reply => ({ say: lang === "ta" ? ta : lang === "mix" ? mix : en, en, tone, ...more });
  const no = (en: string, mix: string, ta: string) => A("err", `Oh! ${en} isn't open to your role.`, `அச்சோ! ${mix} உங்க role-க்கு open இல்லையே.`, `அச்சோ! ${ta} உங்களுக்கு அனுமதி இல்லையே.`);

  switch (cmd.k) {
    case "create_tables": {
      if (!BOSS.includes(role)) return A("err", "Only the owner or a manager can add tables.", "Tables add பண்ண owner இல்ல manager தான் முடியும்.", "மேசைகள் சேர்க்க உரிமையாளர் அல்லது மேலாளரால் மட்டும் தான் முடியும்.");
      const count = Math.min(20, Math.max(1, Math.round(cmd.count))), seats = Math.min(30, Math.max(1, Math.round(cmd.seats ?? 4)));
      const { data: have, error: e1 } = await s.from("dining_tables").select("name, sort_order");
      if (e1) return A("err", "Oh, I couldn't read the tables just now. Once more?", "அச்சோ, tables பார்க்க முடியல. இன்னொரு தடவை சொல்லுங்களேன்?", "அச்சோ, மேசைகளைப் பார்க்க முடியல. இன்னொரு தடவை சொல்லுங்களேன்?");
      const names = nextNames((have ?? []).map((t) => String(t.name)), count);
      let order = Math.max(0, ...(have ?? []).map((t) => Number(t.sort_order) || 0));
      const rows = names.map((name) => ({ name, capacity: seats, zone: cmd.zone, sort_order: ++order }));
      const { error } = await s.from("dining_tables").insert(rows);
      if (error) return A("err", "Oh no, those tables didn't go in. Nothing changed.", "அச்சோ, tables add ஆகல. எதுவும் மாறல, கவலப்படாதீங்க.", "அச்சோ, மேசைகளைச் சேர்க்க முடியல. எதுவும் மாறல, கவலப்படாதீங்க.");
      revalidatePath("/", "layout");
      const list = names.length > 2 ? `${names[0]} to ${names[names.length - 1]}` : names.join(" and ");
      const listTa = names.length > 2 ? `${names[0]} முதல் ${names[names.length - 1]} வரை` : names.join(", ");
      return A("ok", `Done! ${list} added on ${cmd.zone}, ${seats} seats each.`, `முடிஞ்சது! ${cmd.zone}-ல ${listTa} add பண்ணிட்டேன், ஒவ்வொன்னும் ${seats} seats.`,
        `முடிஞ்சது! ${cmd.zone}-ல ${listTa} சேர்த்துட்டேன், ஒவ்வொன்றிலும் ${seats} இருக்கைகள்.`,
        { go: "/tables", did: `added ${names.join(", ")} on ${cmd.zone}` });
    }

    case "join_tables": {
      if (!r.floor) return A("err", "Joining tables isn't open to your role.", "Tables join பண்றது உங்க role-க்கு இல்ல.", "மேசைகளை இணைக்க உங்களுக்கு அனுமதி இல்ல.");
      const { data: tables } = await s.from("dining_tables").select("id, name");
      const find = (k: string) => (tables ?? []).find((t) => tableKey(String(t.name)) === tableKey(k));
      const a = find(cmd.a), b = find(cmd.b);
      if (!a || !b) { const x = !a ? cmd.a : cmd.b; return A("err", `Hmm, I can't see table ${x} anywhere.`, `அச்சோ! Table ${x} எங்கயும் காணோமே.`, `அச்சோ! மேசை ${x} எங்கயும் காணோமே.`); }
      const { data: open } = await s.from("orders").select("id, order_no, table_id").eq("status", "open").in("table_id", [a.id, b.id]).order("created_at");
      const onA = (open ?? []).find((o) => o.table_id === a.id), onB = (open ?? []).find((o) => o.table_id === b.id);
      if (!onA && !onB) return A("info", `${a.name} and ${b.name} are both free. Nothing to join yet.`, `${a.name}, ${b.name} ரெண்டுமே free தான். இப்போ join பண்ண எதுவும் இல்லையே.`, `${a.name}, ${b.name} ரெண்டும் காலியா இருக்கு. இப்போ இணைக்க எதுவும் இல்ல.`);
      if (!onA || !onB) {
        const busy = onA ? a : b, free = onA ? b : a, o = (onA ?? onB)!;
        return A("info", `${free.name} has no order yet. Just add its dishes to ${busy.name}'s order ${o.order_no}.`,
          `${free.name}-ல இன்னும் order இல்ல. அதோட dishes எல்லாம் ${busy.name} order ${o.order_no}-லயே சேர்த்துடுங்க.`,
          `${free.name}-ல இன்னும் ஆர்டர் இல்ல. அதோட உணவுகளை ${busy.name} ஆர்டர் ${o.order_no}-லயே சேர்த்துடுங்க.`, { go: `/orders/${o.id}` });
      }
      if (onA.id === onB.id) return A("info", `${a.name} and ${b.name} are already one order.`, `${a.name}, ${b.name} ஏற்கனவே ஒரே order தான்.`, `${a.name}, ${b.name} ஏற்கனவே ஒரே ஆர்டர் தான்.`);
      const { error } = await s.rpc("merge_orders", { p_from: onB.id, p_into: onA.id });
      if (error) return A("err", `Couldn't join them: ${error.message.slice(0, 100)}`, `Join பண்ண முடியல: ${error.message.slice(0, 100)}`, `இணைக்க முடியல: ${error.message.slice(0, 100)}`);
      ["/orders", "/tables", "/kitchen", "/billing", "/dashboard"].forEach((p) => revalidatePath(p));
      return A("ok", `Joined! ${a.name} and ${b.name} are one order now, order ${onA.order_no}.`, `Join பண்ணிட்டேன்! ${a.name}, ${b.name} இப்போ ஒரே order, order ${onA.order_no}.`, `இணைச்சுட்டேன்! ${a.name}, ${b.name} இப்போ ஒரே ஆர்டர், ஆர்டர் ${onA.order_no}.`,
        { go: "/tables", did: `merged order #${onB.order_no} into #${onA.order_no}` });
    }

    case "bill": {
      if (!r.money) return no("Bills", "Bills", "பில்கள் பார்க்க");
      const { data: b } = await s.from("bills").select("id, bill_no, total, status, created_at, paid_at, payments(amount)").eq("bill_no", cmd.no).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!b) return A("err", `Hmm, there's no bill ${cmd.no}.`, `அச்சோ! Bill ${cmd.no} இல்லவே இல்லையே.`, `அச்சோ! பில் ${cmd.no} இல்லவே இல்லையே.`);
      const total = Number(b.total), due = balanceDue(total, b.payments as { amount: number }[] | null);
      if (b.status === "paid") return A("ok", `Yes! Bill ${b.bill_no} is paid. ${inr(total)}${b.paid_at ? `, ${agoEn(b.paid_at)}` : ""}.`,
        `ஆமாங்க! Bill ${b.bill_no} paid ஆயிடுச்சு. ${inr(total)}${b.paid_at ? `, ${agoTa(b.paid_at)}` : ""}.`,
        `ஆமாங்க! பில் ${b.bill_no} பணம் கட்டியாச்சு. ${inr(total)}${b.paid_at ? `, ${agoTaPure(b.paid_at)}` : ""}.`);
      if (b.status === "void") return A("info", `Bill ${b.bill_no} was voided, so there's nothing to pay.`, `Bill ${b.bill_no} void பண்ணியாச்சுங்க. எதுவும் கட்ட வேண்டாம்.`, `பில் ${b.bill_no} ரத்து பண்ணியாச்சுங்க. எதுவும் கட்ட வேண்டாம்.`);
      if (due + 0.01 < total) return A("info", `Only part of bill ${b.bill_no} is paid. ${inr(total - due)} came in, ${inr(due)} still to come.`,
        `Bill ${b.bill_no} பாதி தாங்க வந்திருக்கு. ${inr(total - due)} வந்தாச்சு, இன்னும் ${inr(due)} வரணும்.`,
        `பில் ${b.bill_no} பாதி தாங்க வந்திருக்கு. ${inr(total - due)} வந்தாச்சு, இன்னும் ${inr(due)} வரணும்.`, { go: `/billing/${b.id}` });
      return A("info", `Not yet! Bill ${b.bill_no} still has ${inr(total)} to pay.`, `இன்னும் இல்லைங்க! Bill ${b.bill_no}-க்கு ${inr(total)} வரணும்.`, `இன்னும் இல்லைங்க! பில் ${b.bill_no}-க்கு ${inr(total)} வரணும்.`, { go: `/billing/${b.id}` });
    }

    case "room": {
      if (!rooms) return A("info", "This property has no rooms.", "இங்க rooms இல்லையே.", "இங்க அறைகள் இல்லையே.");
      if (!r.rooms) return no("Rooms", "Rooms", "அறைகள் பார்க்க");
      const { data: room, error } = await s.from("rooms").select("id, number, status").eq("number", cmd.no).maybeSingle();
      if (error || !room) return A("err", `Hmm, I can't see room ${cmd.no} anywhere.`, `அச்சோ! Room ${cmd.no} எங்கயும் காணோமே.`, `அச்சோ! அறை ${cmd.no} எங்கயும் காணோமே.`);
      const [{ data: stay }, { data: hk }] = await Promise.all([
        s.from("bookings").select("room_id, status, check_in, check_out, is_block, guests(full_name)").eq("room_id", room.id).or(`status.eq.checked_in,and(status.eq.reserved,check_out.gt.${todayIST()})`).order("check_in").limit(1).maybeSingle(),
        s.from("housekeeping_tasks").select("status").eq("room_id", room.id).neq("status", "done").limit(1).maybeSingle(),
      ]);
      room.status = roomsNow([room], arriving(stay ? [stay] : [], todayIST()))[0].status;   // booked for tonight: reserved, never free (lib/floor.ts)
      const n = room.number, guest = (stay?.guests as { full_name?: string } | null)?.full_name;
      const outTa = stay?.check_out ? tamilWhen(stay.check_out + "T12:00:00+05:30", false) : null;
      const out = stay?.check_out ? new Date(stay.check_out + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : null;
      const [en, mix, ta] = ({
        available: [`Yes! Room ${n} is clean and free.`, `ஆமாங்க! Room ${n} சுத்தமா இருக்கு, free தான்!`, `ஆமாங்க! அறை ${n} சுத்தமா இருக்கு, காலி தான்!`],
        cleaning: [`They're cleaning room ${n} right now.`, `Room ${n} இப்போ தான் clean பண்ணிட்டு இருக்காங்க.`, `அறை ${n} இப்போ தான் சுத்தம் பண்ணிட்டு இருக்காங்க.`],
        maintenance: [`Room ${n} is closed for repairs.`, `Room ${n} repair வேலைக்காக block பண்ணி வெச்சிருக்காங்க.`, `அறை ${n} பராமரிப்புக்காக நிறுத்தி வெச்சிருக்கு.`],
        occupied: [`${guest ?? "A guest"} is in room ${n}${out ? `, checking out ${out}` : ""}.`, `Room ${n}-ல ${guest ?? "guest"} இருக்காங்க${out ? `, ${out} check-out` : ""}.`,
          `அறை ${n}-ல ${guest ?? "விருந்தினர்"} தங்கியிருக்காங்க${outTa ? `, ${outTa} அன்னைக்கு காலி பண்றாங்க` : ""}.`],
        reserved: [`Room ${n} is reserved${guest ? ` for ${guest}` : ""}.`, `Room ${n}${guest ? `, ${guest}-க்கு` : ""} reserve ஆகியிருக்கு.`, `அறை ${n}${guest ? `, ${guest}-க்கு` : ""} முன்பதிவு ஆகியிருக்கு.`],
      } as Record<string, [string, string, string]>)[room.status] ?? [`Room ${n} is ${room.status}.`, `Room ${n} ${room.status}-ல இருக்கு.`, `அறை ${n} இப்போ ${room.status} நிலையில இருக்கு.`];
      const task = hk && room.status !== "cleaning";
      const busy = hk?.status === "in_progress";
      return A(room.status === "available" ? "ok" : "info",
        en + (task ? ` Its cleaning is ${busy ? "going on" : "still waiting"}.` : ""),
        mix + (task ? ` Cleaning மட்டும் ${busy ? "நடந்துட்டு இருக்கு" : "இன்னும் பாக்கி"}.` : ""),
        ta + (task ? ` சுத்தம் பண்றது மட்டும் ${busy ? "நடந்துட்டு இருக்கு" : "இன்னும் பாக்கி"}.` : ""));
    }

    case "table": {
      if (!r.floor) return no("Tables", "Tables", "மேசைகள் பார்க்க");
      const { data: tables } = await s.from("dining_tables").select("id, name, status, capacity, zone");
      const t = (tables ?? []).find((x) => tableKey(String(x.name)) === tableKey(cmd.name));
      if (!t) return A("err", `Hmm, I can't see table ${cmd.name} anywhere.`, `அச்சோ! Table ${cmd.name} எங்கயும் காணோமே.`, `அச்சோ! மேசை ${cmd.name} எங்கயும் காணோமே.`);
      const ORDER = "id, order_no, created_at, order_items(qty, status)";
      const [{ data: own }, { data: cl }, { data: bk }, { data: qd }, { data: mg }] = await Promise.all([
        s.from("orders").select(ORDER).eq("status", "open").eq("table_id", t.id).limit(1).maybeSingle(),
        s.from("table_cleanings").select("status").eq("table_id", t.id).not("status", "in", "(done,skipped)").limit(1).maybeSingle(),
        // what else keeps it from being free (lib/floor.ts): a booking later today, a party in the queue, a party merged away
        s.from("reservations").select("table_id, at_time, guest_name").eq("table_id", t.id).eq("on_date", todayIST()).in("status", ["requested", "confirmed"]),
        s.from("walkins").select("name, table_id, table_ids").in("status", ["waiting", "called"]).not("table_id", "is", null),
        mergedRows(s).eq("table_id", t.id),
      ]);
      const into = !own && !cl ? ((mg ?? []) as { merged_into: string | null }[]).map((m) => m.merged_into).filter((x): x is string => !!x) : [];
      const o = own ?? (into.length ? (await s.from("orders").select(ORDER).eq("status", "open").in("id", into).limit(1).maybeSingle()).data : null);
      if (cl && !o && t.status !== "occupied") return cl.status === "pending"
        ? A("info", `${t.name} needs a clean. Nobody has taken it yet!`, `${t.name} clean பண்ணணுங்க. இன்னும் யாரும் எடுக்கல!`, `${t.name} சுத்தம் பண்ணணுங்க. இன்னும் யாரும் எடுக்கல!`)
        : A("info", `They're cleaning ${t.name} right now.`, `${t.name} இப்போ clean பண்ணிட்டு இருக்காங்க.`, `${t.name} இப்போ சுத்தம் பண்ணிட்டு இருக்காங்க.`);
      const hold = holds(bk as BookedRow[] | null, qd as QueuedRow[] | null).get(t.id); const mark = tableMark(t.status, false, !!hold);
      if (!o && mark === "seated") return A("info", `Guests are sitting at ${t.name}. No order yet!`, `${t.name}-ல guests உட்கார்ந்திருக்காங்க. இன்னும் order எடுக்கல!`, `${t.name}-ல விருந்தினர் உட்கார்ந்திருக்காங்க. இன்னும் ஆர்டர் எடுக்கல!`);
      if (!o) return mark === "reserved"
        ? A("info", `${t.name} is reserved.`, `${t.name} reserve ஆகியிருக்கு.`, `${t.name} முன்பதிவு ஆகியிருக்கு.`)
        : A("ok", `Yes! ${t.name} is clean and free. ${t.capacity} seats${t.zone ? `, ${t.zone}` : ""}.`, `ஆமாங்க! ${t.name} சுத்தமா இருக்கு, free தான்! ${t.capacity} seats${t.zone ? `, ${t.zone}` : ""}.`,
          `ஆமாங்க! ${t.name} சுத்தமா இருக்கு, காலி தான்! ${t.capacity} இருக்கைகள்${t.zone ? `, ${t.zone}` : ""}.`);
      const items = (o.order_items as { qty: number; status: string }[] | null) ?? [];
      const waiting = items.filter((i) => i.status !== "served" && i.status !== "cancelled").length;
      return A("info", `${t.name} is on order ${o.order_no}. ${items.length} item${items.length === 1 ? "" : "s"}, ${waiting ? `${waiting} still to serve` : "all served"}.`,
        `${t.name}-ல order ${o.order_no} ஓடிட்டு இருக்கு. ${items.length} items, ${waiting ? `இன்னும் ${waiting} serve பண்ணணும்` : "எல்லாம் serve ஆயிடுச்சு"}.`,
        `${t.name}-ல ஆர்டர் ${o.order_no} ஓடிட்டு இருக்கு. ${items.length} உணவுகள், ${waiting ? `இன்னும் ${waiting} பரிமாறணும்` : "எல்லாம் பரிமாறியாச்சு"}.`, { go: `/orders/${o.id}` });
    }

    case "pantry": {
      const n2 = (v: unknown) => String(Math.round(Number(v) * 100) / 100), oops = () => A("err", "Oh, I couldn't read the pantry just now. Once more?", "அச்சோ, pantry பார்க்க முடியல. இன்னொரு தடவை சொல்லுங்களேன்?", "அச்சோ, சரக்கு பார்க்க முடியல. இன்னொரு தடவை சொல்லுங்களேன்?");
      if (cmd.what === "buy") {
        const { data, error } = await s.rpc("pantry_plan"); if (error) return oops();
        const lines = ((data as { groups?: { lines: { name: string; qty: number; unit: string }[] }[] } | null)?.groups ?? []).flatMap((g) => g.lines);
        if (!lines.length) return A("ok", "Nothing to buy now. The pantry has enough!", "இப்போ எதுவும் வாங்க வேணாம். Pantry-ல போதுமான அளவு இருக்கு!", "இப்போ எதுவும் வாங்க வேணாம். போதுமான அளவு இருக்கு!");
        const top = lines.slice(0, 4).map((l) => `${l.name} ${asSaid(l.qty, l.unit).slice(3) || `${n2(l.qty)} ${l.unit}`}`).join(", "), more = lines.length - 4;
        return A("info", `Buy ${top}${more > 0 ? ` and ${more} more` : ""}. Here is the order!`, `${top}${more > 0 ? `, இன்னும் ${more}` : ""} வாங்கணும். Order இதோ!`, `${top}${more > 0 ? `, இன்னும் ${more}` : ""} வாங்கணும். ஆர்டர் இதோ!`, { go: "/inventory", pantry: { what: "order" } });
      }
      const { data: all, error } = await s.from("ingredients").select("id, name, unit, category, current_stock, reorder_level, track, full_qty").eq("is_active", true).order("name");
      if (error) return oops();
      const got = find(cmd.item ?? "", (all ?? []) as never), mine = got.which.length ? got.which.map((w) => w.id) : [got.id], rows2 = (all ?? []).filter((i) => mine.includes(i.id));
      if (!rows2.length) return A("info", `${got.name} isn't in the pantry list yet.`, `${got.name} இன்னும் pantry list-ல இல்ல.`, `${got.name} இன்னும் பட்டியல்ல இல்ல.`);
      const amt = (n: number, u: string) => asSaid(n, u).slice(3) || `${n2(n)} ${u}`;   // "2.5 kg", not "2500 g"
      const lvl = (i: (typeof rows2)[number]) => { const p = Number(i.current_stock) / (Number(i.full_qty) || 1); return p >= 0.75 ? "full" : p >= 0.25 ? "half" : "empty"; };
      const say = (i: (typeof rows2)[number]) => i.track === "level" ? `${i.name} ${lvl(i)}` : `${i.name} ${amt(Math.max(0, Number(i.current_stock)), i.unit)}`;
      if (cmd.what === "why") {
        const i = rows2[0], since = new Date(Date.now() - 7 * 864e5).toISOString();
        const [{ data: led }, { data: smart }] = await Promise.all([s.from("stock_ledger").select("qty, reason").eq("ingredient_id", i.id).gte("created_at", since).limit(1000), s.rpc("pantry_smart")]);
        const sum = (w: string) => Math.abs((led ?? []).filter((l) => l.reason === w && Number(l.qty) < 0).reduce((t, l) => t + Number(l.qty), 0));
        const used = sum("sale"), waste = sum("wastage"), short = ((smart as { short?: { id: string; why: string; lost: number; dish: string | null }[] } | null)?.short ?? []).find((x) => x.id === i.id);
        const tail = short ? short.why === "recipe" ? [` Each count is short: the recipe${short.dish ? ` of ${short.dish}` : ""} may be too small.`, ` ஒவ்வொரு count-லயும் குறையுது. ${short.dish ?? "Recipe"} அளவு கம்மியா இருக்கலாம்.`] : [` ${amt(short.lost, i.unit)} is missing too.`, ` ${amt(short.lost, i.unit)} காணோம்.`] : ["", ""];
        return A("info", `${say(i)} left. This week the dishes used ${amt(used, i.unit)}${waste ? ` and ${amt(waste, i.unit)} was waste` : ""}.${tail[0]}`, `${say(i)} இருக்கு. இந்த வாரம் dishes-க்கு ${amt(used, i.unit)} ஆச்சு${waste ? `, ${amt(waste, i.unit)} waste` : ""}.${tail[1]}`, `${say(i)} இருக்கு. இந்த வாரம் உணவுகளுக்கு ${amt(used, i.unit)} ஆச்சு${waste ? `, ${amt(waste, i.unit)} வீண்` : ""}.${tail[1]}`);
      }
      const low = rows2.length === 1 && rows2[0].track !== "level" && Number(rows2[0].current_stock) <= Number(rows2[0].reorder_level), list = rows2.slice(0, 5).map(say).join(", ");
      return A("info", `${list} left.${low ? " That's low, buy soon!" : ""}`, `${list} இருக்கு.${low ? " கம்மியா இருக்கு, சீக்கிரம் வாங்கணும்!" : ""}`, `${list} இருக்கு.${low ? " கம்மியா இருக்கு, சீக்கிரம் வாங்கணும்!" : ""}`);
    }

    case "summary": return summary(s, r, rooms, lang);

    case "number": {
      // "102" on its own (2026-12-25, the owner's "one zero two" went to Assist): a room if there is one by that number, else a
      // table, else a bill — and if none, ask which
      const n = cmd.no;
      if (rooms && r.rooms) { const { data } = await s.from("rooms").select("id").eq("number", n).maybeSingle(); if (data) return run({ k: "room", no: n }, { s, session, lang, may }); }
      if (r.floor) { const { data } = await s.from("dining_tables").select("name"); if ((data ?? []).some((t) => tableKey(String(t.name)) === tableKey(n))) return run({ k: "table", name: n }, { s, session, lang, may }); }
      if (r.money && /^\d+$/.test(n)) { const { data } = await s.from("bills").select("id").eq("bill_no", Number(n)).limit(1).maybeSingle(); if (data) return run({ k: "bill", no: Number(n) }, { s, session, lang, may }); }
      return A("info", `${n}? Is that a room, a table or a bill? Say "room ${n}", "table ${n}" or "bill ${n}".`,
        `${n}-ஆ? Room-ஆ, table-ஆ, bill-ஆ? "room ${n}", "table ${n}", இல்ல "bill ${n}"-னு சொல்லுங்க.`,
        `${n}-ஆ? அறையா, மேசையா, பில்லா? "அறை ${n}", "மேசை ${n}", இல்ல "பில் ${n}"-னு சொல்லுங்க.`);
    }

    default:
      return A("info", `Oops, I missed that. Once more? Like "is bill 23 paid?"`, `அச்சோ, சரியா கேக்கல! இன்னொரு தடவை சொல்லுங்களேன்? "bill 23 paid ஆச்சா" மாதிரி.`,
        `அச்சோ, சரியா கேக்கல! இன்னொரு தடவை சொல்லுங்களேன்? "பில் 23 கட்டியாச்சா" மாதிரி.`);
  }
}

/** "What's happening?" — the house in a few short phrases, only the parts this person's role can see. */
async function summary(s: DB, r: ReturnType<typeof reach>, rooms: boolean, lang: Lang): Promise<Reply> {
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
  const en: string[] = [], mix: string[] = [], ta: string[] = [];
  const add = (e: string, m: string, t: string) => { en.push(e); mix.push(m); ta.push(t); };
  const P = (paid.data ?? []) as { total: number }[], sum = inr(P.reduce((t, b) => t + Number(b.total), 0));
  if (r.money) add(P.length ? `${sum} taken today` : "nothing paid yet today", P.length ? `இன்னைக்கு ${sum} வந்திருக்கு` : "இன்னைக்கு இன்னும் payment வரல",
    P.length ? `இன்னைக்கு ${sum} வந்திருக்கு` : "இன்னைக்கு இன்னும் பணம் வரல");
  if (r.floor) {
    const T = (tables.data ?? []) as { status: string }[], busy = T.filter((t) => t.status === "occupied").length, o = (open.data ?? []).length;
    add(`${o} open order${o === 1 ? "" : "s"}, ${busy} of ${T.length} tables busy`, `${o} orders ஓடிட்டு இருக்கு, ${T.length} tables-ல ${busy} busy`, `${o} ஆர்டர்கள் ஓடிட்டு இருக்கு, ${T.length} மேசைல ${busy} நிரம்பியிருக்கு`);
  }
  if (r.kitchen) {
    const K = (kots.data ?? []) as { status: string; created_at: string }[];
    const late = K.filter((k) => k.status !== "ready" && mins(k.created_at) > 15).length, ready = K.filter((k) => k.status === "ready").length;
    add(`${K.length} kitchen ticket${K.length === 1 ? "" : "s"}${late ? `, ${late} late` : ""}${ready ? `, ${ready} ready` : ""}`,
      `kitchen-ல ${K.length} tickets${late ? `, ${late} late` : ""}${ready ? `, ${ready} ready` : ""}`,
      `சமையலறையில ${K.length} டிக்கெட்டுகள்${late ? `, ${late} தாமதம்` : ""}${ready ? `, ${ready} தயார்` : ""}`);
  }
  const U = (unpaid.data ?? []).length;
  if (r.money && U) add(`${U} bill${U > 1 ? "s" : ""} not paid`, `${U} bills இன்னும் paid ஆகல`, `${U} பில்கள் இன்னும் செலுத்தல`);
  if (rooms && r.rooms) {
    const R = (rs.data ?? []) as { status: string }[], c = (k: string) => R.filter((x) => x.status === k).length;
    add(`in the rooms, ${c("occupied")} occupied, ${c("available")} ready, ${c("cleaning")} cleaning`, `rooms-ல ${c("occupied")} occupied, ${c("available")} ready, ${c("cleaning")} cleaning`,
      `அறைகள்ல ${c("occupied")} நிரம்பியிருக்கு, ${c("available")} தயார், ${c("cleaning")} சுத்தம் ஆகுது`);
  }
  const pick = (e: string, m: string, t: string) => lang === "ta" ? t : lang === "mix" ? m : e;
  if (!en.length) { const e = "Nothing to report for your role right now."; return { say: pick(e, "உங்க role-க்கு சொல்ல இப்போ எதுவும் இல்ல.", "உங்க பணிக்குச் சொல்ல இப்போ எதுவும் இல்ல."), en: e, tone: "info" }; }
  const cap = (x: string) => x[0].toUpperCase() + x.slice(1), E = `Here's how we're doing! ${en.map(cap).join(". ")}.`;
  return { say: pick(E, `இதோ சொல்றேன்! ${mix.map(cap).join(". ")}.`, `இதோ சொல்றேன்! ${ta.join(". ")}.`), en: E, tone: "info" };
}
