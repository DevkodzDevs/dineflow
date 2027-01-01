import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { modulesFor } from "@dineflow/shared";
import { StaffClient } from "./StaffClient";
import type { StaffList } from "./StaffChecklists";
import { StaffAttendance } from "./StaffAttendance";
import { StaffLeave, type LeaveRow } from "./StaffLeave";
import { todayIST } from "@/lib/format";
import { dayBefore, dutyRow } from "@/lib/duty";
import { staffContacts, withContacts } from "@/lib/staffContacts";
export const metadata = { title: "Staff" };
export const dynamic = "force-dynamic";
export default async function StaffPage() {
  const s = await createClient(); const session = await requireSession(); const today = todayIST();
  // 0127: who decides leave — the owner, managers, and a supervisor for their own team (RLS narrows them)
  const decides = ["owner", "manager", "supervisor", "supervisor_2"].includes(session.profile.role);
  const [{ data: people }, known, { data: invites }, { data: dom }, { data: marks }, leave, { data: away }, { data: listRows }] = await Promise.all([
    // filtered as well as trusted to RLS: a screen that lists people should say which people it means
    s.from("profiles").select("id, full_name, staff_code, role, is_active, created_at, allowed_modules, must_change_password, position, position_title, department, reports_to, joined_on, can_issue_passwords, assist_access, grants")
      .eq("restaurant_id", session.profile.restaurant_id).order("created_at"),
    staffContacts(s),   // phones and emails (0263)
    s.from("invites").select("code, role, expires_at, used_by").is("used_by", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
    // stored on the property, so a rename never strands the logins already issued
    s.rpc("staff_login_domain", { p_rid: session.profile.restaurant_id }),
    s.from("staff_attendance").select("profile_id, work_date, in_at, out_at, hours, method_in, resumed_at").gte("work_date", dayBefore(today)),
    decides ? s.from("staff_leave").select("id, profile_id, from_date, to_date, days, kind, reason, status, decision_note, created_at").order("created_at", { ascending: false }).limit(40) : Promise.resolve({ data: null }),
    // who is on approved leave today: shown as away on Attendance by itself (2026-10-23) — what 0135 lets this person see
    s.from("staff_leave").select("profile_id, kind, to_date").eq("status", "approved").lte("from_date", today).gte("to_date", today),
    // the active checklists, for each person's Checklists in Add staff and Access (0162: the owner or a manager sets them)
    ["owner", "manager"].includes(session.profile.role)
      ? s.from("checklists").select("id, name, shift, items, departments, jobs, positions, people, people_off").eq("is_active", true).order("sort_order")
      : Promise.resolve({ data: null }),
  ]);
  const staff = withContacts(people, known, ["email", "phone", "contact_email", "contact_verified_at"]);
  // one row a person: the duty they are on (0255: a night one began yesterday), else today's
  const att = [...new Set((marks ?? []).map((a) => a.profile_id as string))].flatMap((id) => dutyRow((marks ?? []).filter((a) => a.profile_id === id), today) ?? []);
  const lists = (listRows ?? []).map((l) => ({ ...l, items: ((l.items as string[] | null) ?? []).length })) as StaffList[];
  const methods = (session.restaurant.attendance_methods as string[] | undefined) ?? ["manual", "qr"];
  // what the person doing the managing holds themselves — they can only pass on what is in here
  const myModules = modulesFor(session.restaurant.property_type, session.profile.role, session.restaurant.enabled_modules ?? null, session.profile.allowed_modules ?? null);
  const onDuty = (att ?? []).filter((a) => a.in_at && !a.out_at).length;
  const names = Object.fromEntries((staff ?? []).map((p) => [p.id as string, p.full_name as string]));
  // temporary passwords (0136): the owner, or a manager the owner switched on — the database checks it again
  const mine = (staff ?? []).find((p) => p.id === session.userId) as { can_issue_passwords?: boolean } | undefined;
  const canIssue = session.profile.role === "owner" || (session.profile.role === "manager" && !!mine?.can_issue_passwords);
  const leaveRows = ((leave.data ?? []) as LeaveRow[]).sort((a, b) => Number(b.status === "requested") - Number(a.status === "requested"));
  return (<><StaffClient attends={methods.length > 0} onDuty={onDuty} me={session.userId} myRole={session.profile.role} myModules={myModules} type={session.restaurant.property_type} enabled={session.restaurant.enabled_modules ?? null} duty={(att ?? []) as never} staff={(staff ?? []) as never} invites={invites ?? []} loginDomain={(dom as string) ?? "dineflow.cloud"} canIssue={canIssue} lists={lists} />
    <StaffAttendance today={today} staff={(staff ?? []) as never} att={att ?? []} methods={methods} canMark={["owner", "manager", "supervisor"].includes(session.profile.role)} property={session.restaurant.name}
      // the register: the owner and managers; a supervisor (either rank) only when the owner gave them Staff — they are on
      // this page because of that tick, so the role is the test here
      canRegister={["owner", "manager", "supervisor", "supervisor_2"].includes(session.profile.role)} leaveToday={(away ?? []) as never} />
    {decides && <StaffLeave rows={leaveRows} names={names} me={session.userId} />}</>);
}
