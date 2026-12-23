import "server-only";
import { revalidatePath } from "next/cache";
import { balanceDue } from "@dineflow/shared";
import type { createClient } from "@/lib/supabase/server";
import type { Session } from "@/lib/auth";
import { modulesOf, reach } from "@/lib/assist/data";
import { fmtDate, fmtTime } from "@/lib/format";
import { nextNames, tableKey, type Cmd, type Lang, type Press } from "./commands";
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
 * Auto: the language they asked in) in the bubble or in Settings → Appearance (2026-12-24).
 */

type DB = Awaited<ReturnType<typeof createClient>>;
export type Tone = "ok" | "info" | "err";
/** a button for the page to press: the till's Send to kitchen, or a kitchen ticket's next step */
export type Act = { what: Press; table?: string; order?: number };
/** What Madz says back (in the asker's language, and in English for a device with no Tamil voice), where to go after, what to press. */
export type Reply = { say: string; en: string; tone: Tone; go?: string; act?: Act; did?: string };

const BOSS = ["owner", "manager"];
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const mins = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
/** "12 min ago", "3 h ago", and after a day the date and time (India time) */
const agoEn = (iso: string) => { const m = mins(iso); return m < 60 ? `${m} min ago` : m < 24 * 60 ? `${Math.round(m / 60)} h ago` : `on ${fmtDate(iso)} at ${fmtTime(iso)}`; };
const agoTaPure = (iso: string) => { const m = mins(iso); return m < 60 ? `${m} நிமிஷம் முன்னாடி` : m < 24 * 60 ? `${Math.round(m / 60)} மணி நேரம் முன்னாடி` : `${tamilWhen(iso)}-க்கு`; };
const agoTa = (iso: string) => { const m = mins(iso); return m < 60 ? `${m} நிமிஷம் முன்னாடி` : m < 24 * 60 ? `${Math.round(m / 60)} மணி நேரம் முன்னாடி` : `${fmtDate(iso)} ${fmtTime(iso)}-க்கு`; };

/** The screen a path belongs to, as the app's module key ("tables" lives under Orders). */
const moduleOf = (path: string) => { const m = path.split("/")[1] || "dashboard"; return m === "tables" ? "orders" : m; };

export async function run(cmd: Cmd, { s, session, lang }: { s: DB; session: Session; lang: Lang }): Promise<Reply> {
  const mods = modulesOf(session), r = reach(mods), role = session.profile.role;
  const rooms = session.restaurant.property_type !== "restaurant";
  /** one answer in English, Mix and Tamil; `say` is the one the person picked */
  const A = (tone: Tone, en: string, mix: string, ta: string, more: Partial<Reply> = {}): Reply => ({ say: lang === "ta" ? ta : lang === "mix" ? mix : en, en, tone, ...more });
  const no = (en: string, mix: string, ta: string) => A("err", `${en} isn't open to your role.`, `${mix} உங்க role-க்கு open இல்ல.`, `${ta} உங்களுக்கு அனுமதி இல்ல.`);

  switch (cmd.k) {
    case "go": {
      if (!mods.includes(moduleOf(cmd.path)) && cmd.path !== "/dashboard") return no(cmd.name, cmd.name, `${cmd.name} பார்க்க`);
      return A("ok", `Opening ${cmd.name}.`, `${cmd.name} open பண்றேன்.`, `${cmd.name} திறக்கிறேன்.`, { go: cmd.path });
    }

    case "create_tables": {
      if (!BOSS.includes(role)) return A("err", "Only the owner or a manager can add tables.", "Tables add பண்ண owner இல்ல manager தான் முடியும்.", "மேசைகள் சேர்க்க உரிமையாளர் அல்லது மேலாளரால் மட்டும் தான் முடியும்.");
      const count = Math.min(20, Math.max(1, Math.round(cmd.count))), seats = Math.min(30, Math.max(1, Math.round(cmd.seats ?? 4)));
      const { data: have, error: e1 } = await s.from("dining_tables").select("name, sort_order");
      if (e1) return A("err", "I couldn't read the tables just now. Try again.", "இப்போ tables படிக்க முடியல. மறுபடி try பண்ணுங்க.", "இப்போ மேசைகளைப் படிக்க முடியல. மறுபடி முயற்சி பண்ணுங்க.");
      const names = nextNames((have ?? []).map((t) => String(t.name)), count);
      let order = Math.max(0, ...(have ?? []).map((t) => Number(t.sort_order) || 0));
      const rows = names.map((name) => ({ name, capacity: seats, zone: cmd.zone, sort_order: ++order }));
      const { error } = await s.from("dining_tables").insert(rows);
      if (error) return A("err", "Couldn't add those tables. Nothing changed.", "Tables add பண்ண முடியல. எதுவும் மாறல.", "மேசைகளைச் சேர்க்க முடியல. எதுவும் மாறல.");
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
      if (!a || !b) { const x = !a ? cmd.a : cmd.b; return A("err", `I can't find table ${x}.`, `Table ${x} கிடைக்கல.`, `மேசை ${x} கிடைக்கல.`); }
      const { data: open } = await s.from("orders").select("id, order_no, table_id").eq("status", "open").in("table_id", [a.id, b.id]).order("created_at");
      const onA = (open ?? []).find((o) => o.table_id === a.id), onB = (open ?? []).find((o) => o.table_id === b.id);
      if (!onA && !onB) return A("info", `${a.name} and ${b.name} are both free. Nothing to join yet.`, `${a.name}, ${b.name} ரெண்டுமே free-ஆ இருக்கு. இப்போ join பண்ண எதுவும் இல்ல.`, `${a.name}, ${b.name} ரெண்டும் காலியா இருக்கு. இப்போ இணைக்க எதுவும் இல்ல.`);
      if (!onA || !onB) {
        const busy = onA ? a : b, free = onA ? b : a, o = (onA ?? onB)!;
        return A("info", `${free.name} has no order yet. Add its dishes to ${busy.name}'s order #${o.order_no}.`,
          `${free.name}-ல இன்னும் order இல்ல. அதோட dishes-ஐ ${busy.name} order #${o.order_no}-லயே சேர்த்துடுங்க.`,
          `${free.name}-ல இன்னும் ஆர்டர் இல்ல. அதோட உணவுகளை ${busy.name} ஆர்டர் #${o.order_no}-லயே சேர்த்துடுங்க.`, { go: `/orders/${o.id}` });
      }
      if (onA.id === onB.id) return A("info", `${a.name} and ${b.name} are already one order.`, `${a.name}, ${b.name} ஏற்கனவே ஒரே order தான்.`, `${a.name}, ${b.name} ஏற்கனவே ஒரே ஆர்டர் தான்.`);
      const { error } = await s.rpc("merge_orders", { p_from: onB.id, p_into: onA.id });
      if (error) return A("err", `Couldn't join them: ${error.message.slice(0, 100)}`, `Join பண்ண முடியல: ${error.message.slice(0, 100)}`, `இணைக்க முடியல: ${error.message.slice(0, 100)}`);
      ["/orders", "/tables", "/kitchen", "/billing", "/dashboard"].forEach((p) => revalidatePath(p));
      return A("ok", `Joined! ${a.name} and ${b.name} are one order now, #${onA.order_no}.`, `Join பண்ணிட்டேன்! ${a.name}, ${b.name} இப்போ ஒரே order — #${onA.order_no}.`, `இணைச்சுட்டேன்! ${a.name}, ${b.name} இப்போ ஒரே ஆர்டர் — #${onA.order_no}.`,
        { go: "/tables", did: `merged order #${onB.order_no} into #${onA.order_no}` });
    }

    case "bill": {
      if (!r.money) return no("Bills", "Bills", "பில்கள் பார்க்க");
      const { data: b } = await s.from("bills").select("id, bill_no, total, status, created_at, paid_at, payments(amount)").eq("bill_no", cmd.no).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!b) return A("err", `There's no bill #${cmd.no}.`, `Bill #${cmd.no} இல்லையே.`, `பில் #${cmd.no} இல்லையே.`);
      const total = Number(b.total), due = balanceDue(total, b.payments as { amount: number }[] | null);
      if (b.status === "paid") return A("ok", `Yes, bill #${b.bill_no} is paid — ${inr(total)}${b.paid_at ? `, ${agoEn(b.paid_at)}` : ""}.`,
        `ஆமா, bill #${b.bill_no} paid ஆயிடுச்சு — ${inr(total)}${b.paid_at ? `, ${agoTa(b.paid_at)}` : ""}.`,
        `ஆமா, பில் #${b.bill_no} செலுத்தியாச்சு — ${inr(total)}${b.paid_at ? `, ${agoTaPure(b.paid_at)}` : ""}.`);
      if (b.status === "void") return A("info", `Bill #${b.bill_no} was voided. Nothing is owed.`, `Bill #${b.bill_no} void பண்ணியாச்சு. எதுவும் கட்ட வேண்டாம்.`, `பில் #${b.bill_no} ரத்து பண்ணியாச்சு. எதுவும் கட்ட வேண்டாம்.`);
      if (due + 0.01 < total) return A("info", `Bill #${b.bill_no} is part-paid: ${inr(total - due)} in, ${inr(due)} still due.`,
        `Bill #${b.bill_no} கொஞ்சம் தான் paid: ${inr(total - due)} வந்திருக்கு, ${inr(due)} இன்னும் வரணும்.`,
        `பில் #${b.bill_no} பாதி தான் செலுத்தியிருக்காங்க: ${inr(total - due)} வந்திருக்கு, ${inr(due)} இன்னும் வரணும்.`, { go: `/billing/${b.id}` });
      return A("info", `No, bill #${b.bill_no} isn't paid yet — ${inr(total)} due.`, `இல்ல, bill #${b.bill_no} இன்னும் paid ஆகல — ${inr(total)} வரணும்.`, `இல்ல, பில் #${b.bill_no} இன்னும் செலுத்தல — ${inr(total)} வரணும்.`, { go: `/billing/${b.id}` });
    }

    case "room": {
      if (!rooms) return A("info", "This property has no rooms.", "இங்க rooms இல்லையே.", "இங்க அறைகள் இல்லையே.");
      if (!r.rooms) return no("Rooms", "Rooms", "அறைகள் பார்க்க");
      const { data: room, error } = await s.from("rooms").select("id, number, status").eq("number", cmd.no).maybeSingle();
      if (error || !room) return A("err", `I can't find room ${cmd.no}.`, `Room ${cmd.no} கிடைக்கல.`, `அறை ${cmd.no} கிடைக்கல.`);
      const [{ data: stay }, { data: hk }] = await Promise.all([
        s.from("bookings").select("status, check_out, guests(full_name)").eq("room_id", room.id).in("status", ["checked_in", "reserved"]).order("check_in").limit(1).maybeSingle(),
        s.from("housekeeping_tasks").select("status").eq("room_id", room.id).neq("status", "done").limit(1).maybeSingle(),
      ]);
      const n = room.number, guest = (stay?.guests as { full_name?: string } | null)?.full_name;
      const outTa = stay?.check_out ? tamilWhen(stay.check_out + "T12:00:00+05:30", false) : null;
      const out = stay?.check_out ? new Date(stay.check_out + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : null;
      const [en, mix, ta] = ({
        available: [`Room ${n} is clean and free.`, `Room ${n} clean-ஆ, free-ஆ இருக்கு.`, `அறை ${n} சுத்தமா, காலியா இருக்கு.`],
        cleaning: [`Room ${n} is being cleaned right now.`, `Room ${n} இப்போ cleaning-ல இருக்கு.`, `அறை ${n} இப்போ சுத்தம் பண்ணிட்டு இருக்காங்க.`],
        maintenance: [`Room ${n} is blocked for maintenance.`, `Room ${n} maintenance-க்காக block பண்ணிருக்கு.`, `அறை ${n} பராமரிப்புக்காக நிறுத்தி வெச்சிருக்கு.`],
        occupied: [`Room ${n} is occupied${guest ? ` by ${guest}` : ""}${out ? `, checking out ${out}` : ""}.`, `Room ${n}-ல ${guest ?? "guest"} இருக்காங்க${out ? `, ${out} check-out` : ""}.`,
          `அறை ${n}-ல ${guest ?? "விருந்தினர்"} தங்கியிருக்காங்க${outTa ? `, ${outTa} அன்னைக்கு காலி பண்றாங்க` : ""}.`],
        reserved: [`Room ${n} is reserved${guest ? ` for ${guest}` : ""}.`, `Room ${n}${guest ? `, ${guest}-க்கு` : ""} reserve ஆகியிருக்கு.`, `அறை ${n}${guest ? `, ${guest}-க்கு` : ""} முன்பதிவு ஆகியிருக்கு.`],
      } as Record<string, [string, string, string]>)[room.status] ?? [`Room ${n} is ${room.status}.`, `Room ${n} ${room.status}-ல இருக்கு.`, `அறை ${n} இப்போ ${room.status} நிலையில இருக்கு.`];
      const task = hk && room.status !== "cleaning";
      const busy = hk?.status === "in_progress";
      return A(room.status === "available" ? "ok" : "info",
        en + (task ? ` A cleaning task is ${busy ? "in progress" : "waiting"}.` : ""),
        mix + (task ? ` ஒரு cleaning task ${busy ? "நடந்துட்டு இருக்கு" : "pending-ல இருக்கு"}.` : ""),
        ta + (task ? ` சுத்தம் பண்ற வேலை ஒண்ணு ${busy ? "நடந்துட்டு இருக்கு" : "காத்திருக்கு"}.` : ""));
    }

    case "table": {
      if (!r.floor) return no("Tables", "Tables", "மேசைகள் பார்க்க");
      const { data: tables } = await s.from("dining_tables").select("id, name, status, capacity, zone");
      const t = (tables ?? []).find((x) => tableKey(String(x.name)) === tableKey(cmd.name));
      if (!t) return A("err", `I can't find table ${cmd.name}.`, `Table ${cmd.name} கிடைக்கல.`, `மேசை ${cmd.name} கிடைக்கல.`);
      const [{ data: o }, { data: cl }] = await Promise.all([
        s.from("orders").select("id, order_no, created_at, order_items(qty, status)").eq("status", "open").eq("table_id", t.id).limit(1).maybeSingle(),
        s.from("table_cleanings").select("status").eq("table_id", t.id).not("status", "in", "(done,skipped)").limit(1).maybeSingle(),
      ]);
      if (cl) return cl.status === "pending"
        ? A("info", `${t.name} needs cleaning — nobody has taken it yet.`, `${t.name} clean பண்ணணும் — இன்னும் யாரும் எடுக்கல.`, `${t.name} சுத்தம் பண்ணணும் — இன்னும் யாரும் எடுக்கல.`)
        : A("info", `${t.name} is being cleaned.`, `${t.name} இப்போ clean பண்ணிட்டு இருக்காங்க.`, `${t.name} இப்போ சுத்தம் பண்ணிட்டு இருக்காங்க.`);
      if (!o) return t.status === "reserved"
        ? A("info", `${t.name} is reserved.`, `${t.name} reserve ஆகியிருக்கு.`, `${t.name} முன்பதிவு ஆகியிருக்கு.`)
        : A("ok", `${t.name} is clean and free — ${t.capacity} seats${t.zone ? `, ${t.zone}` : ""}.`, `${t.name} clean-ஆ, free-ஆ இருக்கு — ${t.capacity} seats${t.zone ? `, ${t.zone}` : ""}.`,
          `${t.name} சுத்தமா, காலியா இருக்கு — ${t.capacity} இருக்கைகள்${t.zone ? `, ${t.zone}` : ""}.`);
      const items = (o.order_items as { qty: number; status: string }[] | null) ?? [];
      const waiting = items.filter((i) => i.status !== "served" && i.status !== "cancelled").length;
      return A("info", `${t.name} has order #${o.order_no}: ${items.length} item${items.length === 1 ? "" : "s"}, ${waiting ? `${waiting} still to serve` : "all served"}.`,
        `${t.name}-ல order #${o.order_no} இருக்கு: ${items.length} items, ${waiting ? `${waiting} இன்னும் serve பண்ணணும்` : "எல்லாம் serve ஆயிடுச்சு"}.`,
        `${t.name}-ல ஆர்டர் #${o.order_no} இருக்கு: ${items.length} உணவுகள், ${waiting ? `${waiting} இன்னும் பரிமாறணும்` : "எல்லாம் பரிமாறியாச்சு"}.`, { go: `/orders/${o.id}` });
    }

    case "press": {
      if (cmd.what === "send") {
        if (!r.floor) return A("err", "Sending orders isn't open to your role.", "Order அனுப்புறது உங்க role-க்கு இல்ல.", "ஆர்டர் அனுப்ப உங்களுக்கு அனுமதி இல்ல.");
        return A("info", "On it — sending this order to the kitchen.", "சரி, இந்த order-ஐ kitchen-க்கு அனுப்புறேன்.", "சரி, இந்த ஆர்டரை சமையலறைக்கு அனுப்புறேன்.", { act: { what: "send" } });
      }
      if (!r.kitchen && !r.floor) return no("The kitchen board", "Kitchen board", "சமையலறைப் பலகை பார்க்க");
      const who = cmd.table ? cmd.table.replace(/^(\d)/, "T$1") : cmd.order ? `order #${cmd.order}` : "the ticket";
      const whoMix = cmd.table ? cmd.table.replace(/^(\d)/, "T$1") : cmd.order ? `order #${cmd.order}` : "ticket";
      const whoTa = cmd.table ? cmd.table.replace(/^(\d)/, "T$1") : cmd.order ? `ஆர்டர் #${cmd.order}` : "டிக்கெட்டை";
      const [en, mix, ta] = cmd.what === "start" ? [`On it — starting ${who}.`, `சரி, ${whoMix} cooking start பண்றேன்.`, `சரி, ${whoTa} சமைக்கத் தொடங்குறேன்.`]
        : cmd.what === "ready" ? [`On it — marking ${who} ready.`, `சரி, ${whoMix} ready-னு மாத்துறேன்.`, `சரி, ${whoTa} தயார்னு மாத்துறேன்.`]
        : [`On it — marking ${who} served.`, `சரி, ${whoMix} served-னு மாத்துறேன்.`, `சரி, ${whoTa} பரிமாறியாச்சுன்னு மாத்துறேன்.`];
      return A("info", en, mix, ta, { act: { what: cmd.what, table: cmd.table, order: cmd.order } });
    }

    case "summary": return summary(s, r, rooms, lang);

    case "help":
      return A("info", `Hi, I'm Madz! Try "is room 102 clean?", "is bill 23 paid?", "join table 4 and 5" or "send to kitchen".`,
        `வணக்கம், நான் Madz! "room 102 clean-ஆ?", "bill 23 paid ஆச்சா?", "table 4, 5 join பண்ணு", "kitchen-க்கு அனுப்பு" — இப்படி கேளுங்க.`,
        `வணக்கம், நான் Madz! "அறை 102 சுத்தமா?", "பில் 23 செலுத்தியாச்சா?", "மேசை 4, 5 இணை", "சமையலறைக்கு அனுப்பு" — இப்படிக் கேளுங்க.`);

    default:
      return A("info", `Sorry, I didn't get that. Try "is bill 23 paid?" or "open the kitchen".`, `மன்னிக்கணும், புரியல. "bill 23 paid ஆச்சா?" இல்ல "kitchen open பண்ணு" மாதிரி கேளுங்க.`,
        `மன்னிக்கணும், புரியல. "பில் 23 செலுத்தியாச்சா?" இல்லன்னா "சமையலறையைத் திற" மாதிரி கேளுங்க.`);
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
  if (r.money) add(P.length ? `${sum} taken today` : "nothing paid yet today", P.length ? `இன்னைக்கு ${sum} வந்திருக்கு` : "இன்னைக்கு இன்னும் payment இல்ல",
    P.length ? `இன்னைக்கு ${sum} வந்திருக்கு` : "இன்னைக்கு இன்னும் பணம் வரல");
  if (r.floor) {
    const T = (tables.data ?? []) as { status: string }[], busy = T.filter((t) => t.status === "occupied").length, o = (open.data ?? []).length;
    add(`${o} open order${o === 1 ? "" : "s"}, ${busy} of ${T.length} tables busy`, `${o} open orders, ${T.length}-ல ${busy} tables busy`, `${o} திறந்த ஆர்டர்கள், ${T.length}-ல ${busy} மேசைகள் நிரம்பியிருக்கு`);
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
    add(`rooms: ${c("occupied")} occupied, ${c("available")} ready, ${c("cleaning")} cleaning`, `rooms: ${c("occupied")} occupied, ${c("available")} ready, ${c("cleaning")} cleaning`,
      `அறைகள்: ${c("occupied")} நிரம்பியது, ${c("available")} தயார், ${c("cleaning")} சுத்தம் ஆகுது`);
  }
  const pick = (e: string, m: string, t: string) => lang === "ta" ? t : lang === "mix" ? m : e;
  if (!en.length) { const e = "Nothing to report for your role right now."; return { say: pick(e, "உங்க role-க்கு சொல்ல இப்போ எதுவும் இல்ல.", "உங்க பணிக்குச் சொல்ல இப்போ எதுவும் இல்ல."), en: e, tone: "info" }; }
  const E = `Right now: ${en.join("; ")}.`;
  return { say: pick(E, `இப்போ: ${mix.join("; ")}.`, `இப்போ: ${ta.join("; ")}.`), en: E, tone: "info" };
}
