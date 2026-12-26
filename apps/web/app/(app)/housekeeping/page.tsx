import { createClient } from "@/lib/supabase/server";
import { CLEAN_BOSSES } from "@/lib/notify";
import { requireSession } from "@/lib/auth";
import { PageHeader } from "@/components/shell/PageHeader";
import { todayIST } from "@/lib/format";
import { arriving, roomsNow } from "@/lib/floor";
import { HousekeepingClient } from "./HousekeepingClient";
export const metadata = { title: "Room status" };
export const dynamic = "force-dynamic";

export default async function HK() {
  const s = await createClient(); const today = todayIST();
  // the session is fetched alongside the rows, not in front of them — one round trip, not two
  const [session, { data: tasks }, { data: rooms }, { data: stays }, { data: done }, { data: people }] = await Promise.all([
    requireSession(),
    s.from("housekeeping_tasks").select("*, rooms(number, floor)").neq("status", "done").order("created_at"),
    s.from("rooms").select("id, number, floor, status, condition, condition_at").order("sort_order"),
    // who is in which room tonight, so an attendant knows whose bed it is and when they leave
    // — and which rooms are booked for tonight: Reserved, not Vacant (lib/floor.ts)
    s.from("bookings").select("room_id, status, check_in, check_out, is_block, guests(full_name, vip)").or(`status.eq.checked_in,and(status.eq.reserved,check_in.lte.${today})`),
    s.from("housekeeping_tasks").select("id, kind, done_at, done_by, taken_at, rooms(number)").eq("status", "done").order("done_at", { ascending: false }).limit(10),
    // who has each task, and who a supervisor can give one to (0111)
    s.from("profiles").select("id, full_name, role, position_title, department, position").eq("is_active", true).order("full_name"),
  ]);
  const canInspect = ["owner", "manager", "supervisor", "supervisor_2"].includes(session.profile.role);
  // giving tasks out is narrower than signing rooms off: not a 2nd-level supervisor (0159 — lib/notify.ts CLEAN_BOSSES)
  const canAssign = CLEAN_BOSSES.includes(session.profile.role);
  const inspectRule = !!session.restaurant.hk_inspect_required;
  return (
    <>
      <PageHeader eyebrow="Rooms division" title="Room" accent="status" sub={inspectRule ? "Inspected before sale" : "Clean, then on sale"} />
      <HousekeepingClient today={today} tasks={(tasks ?? []) as never} rooms={roomsNow(rooms, arriving(stays, today)) as never} stays={(stays ?? []).filter((b) => b.status === "checked_in") as never} done={(done ?? []) as never} canInspect={canInspect} canAssign={canAssign} inspectRule={inspectRule}
        people={(people ?? []) as never} me={session.profile.id} />
    </>
  );
}
