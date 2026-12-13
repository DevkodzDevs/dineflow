import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getMachine, wakeMachine, startMachine, boxView, problemView, wakeOutcome, settleWake, reportFrom, InstaboxError, type BoxView, type BoxProblem, type WakeResult, type Fetch } from "@/lib/instabox";

/**
 * Cloud Box (0230) — the three things the app does with a box, shared by Master control's API and the nightly: read it, wake
 * it, start it. Every result is saved with data_cloudbox_note so the page and the Advisor never call InstaBox on a render.
 * A wake is made only when the machine is not running; a start only for a machine paused or stopped by hand; nothing here
 * ever keeps a machine awake, suspends or stops one.
 */
type Db = SupabaseClient;
export type BoxServer = { id: string; kind: string; name: string; box_machine_id: string | null; online: boolean; last_seen_at: string | null; nightly: boolean; paused: boolean };
export type BoxResult = { view: BoxView; wake?: WakeResult; problem?: BoxProblem };
type Ctx = { f?: Fetch; now?: number };

const problemOf = (e: unknown): BoxProblem => (e instanceof InstaboxError ? e.kind : "error");
const messageOf = (e: unknown) => (e instanceof InstaboxError ? e.message : "InstaBox could not do that");
const nodeOf = (s: BoxServer) => ({ online: s.online, last_seen_at: s.last_seen_at });

/** Save what InstaBox said. A failure to save is the caller's problem only in a log line — it never blocks a wake or a queue. */
async function note(db: Db, s: BoxServer, r: BoxResult, log: boolean, now: number) {
  try { await db.rpc("data_cloudbox_note", { p_id: s.id, p_report: reportFrom(r.view, r.wake, r.problem, now), p_log: log }); } catch { /* the page shows the last saved report */ }
}

export async function loadBoxServer(db: Db, id: string): Promise<BoxServer | null> {
  const { data, error } = await db.rpc("data_servers_get");
  if (error) throw new Error(error.message);
  const s = ((data ?? []) as BoxServer[]).find((x) => x.id === id);
  return s && s.kind === "instabox" ? s : null;
}

/** Read one box. A refused key or a missing machine is a verdict and is saved; a timeout is not, and is not. */
export async function readBox(db: Db, key: string, s: BoxServer, c: Ctx = {}): Promise<BoxResult> {
  const now = c.now ?? Date.now();
  if (!s.box_machine_id) return { view: problemView("missing", "Choose this box's machine first.") };
  let r: BoxResult;
  try { r = { view: boxView(await getMachine(key, s.box_machine_id, { fetch: c.f }), nodeOf(s), now) }; }
  catch (e) { const p = problemOf(e); r = { view: problemView(p, messageOf(e)), problem: p }; }
  if (r.problem === "bad_key" || r.problem === "missing" || !r.problem) await note(db, s, r, false, now);
  return r;
}

/** Wake a box if — and only if — InstaBox says it is asleep. One try, no retry, no start. `log` writes the admin log line. */
export async function wakeBox(db: Db, key: string, s: BoxServer, o: { log: boolean } & Ctx): Promise<BoxResult> {
  const now = o.now ?? Date.now(); const c = { fetch: o.f };
  if (!s.box_machine_id) return { view: problemView("missing", "Choose this box's machine first."), wake: { wake: "missing" } };
  let before: BoxView;
  try { before = boxView(await getMachine(key, s.box_machine_id, c), nodeOf(s), now); }
  catch (e) {
    const p = problemOf(e); const out: BoxResult = { view: problemView(p, messageOf(e)), problem: p, wake: { wake: p === "bad_key" ? "bad_key" : p === "missing" ? "missing" : p === "rate_limited" ? "rate_limited" : "error" } };
    await note(db, s, out, o.log, now); return out;
  }
  let wake: WakeResult;
  if (before.state === "running") wake = { wake: "ok", already: true };
  else if (before.state === "cooldown") wake = { wake: "cooldown", ...(before.cooldownUntil ? { cooldownUntil: before.cooldownUntil } : {}) };
  else if (before.state === "paused_by_hand" || before.state === "stopped") wake = { wake: "by_hand" };
  else if (before.state === "starting") wake = { wake: "busy", retryAfterSeconds: 20 };
  else if (before.state === "missing") wake = { wake: "missing" };
  else if (!before.canWake) wake = { wake: "error" };
  else {
    try { const r = await wakeMachine(key, s.box_machine_id, c); wake = wakeOutcome(r.status, r.body); }
    // the resume carries on at InstaBox after our 10 s are up: it is "busy", not failed
    catch (e) { wake = { wake: problemOf(e) === "timeout" ? "busy" : "error", ...(problemOf(e) === "timeout" ? { retryAfterSeconds: 20 } : {}) }; }
  }
  let after = before; let problem: BoxProblem | undefined;
  if ((wake.wake === "ok" && !wake.already) || wake.wake === "busy") {
    try { after = boxView(await getMachine(key, s.box_machine_id, c), nodeOf(s), now); } catch (e) { problem = problemOf(e); }
  }
  const out: BoxResult = { view: after, wake: settleWake(wake, after), ...(problem ? { problem } : {}) };
  await note(db, s, out, o.log, now);
  return out;
}

/** The master's Start button: a machine paused or stopped by hand. Anything else is refused here, not sent to InstaBox. */
export async function startBox(db: Db, key: string, s: BoxServer, c: Ctx = {}): Promise<BoxResult | { refused: string; view: BoxView }> {
  const now = c.now ?? Date.now();
  if (!s.box_machine_id) return { refused: "Choose this box's machine first.", view: problemView("missing", "Choose this box's machine first.") };
  let before: BoxView;
  try { before = boxView(await getMachine(key, s.box_machine_id, { fetch: c.f }), nodeOf(s), now); }
  catch (e) { const p = problemOf(e); const out: BoxResult = { view: problemView(p, messageOf(e)), problem: p }; await note(db, s, out, true, now); return out; }
  if (!before.canStart) return { refused: "Start is only for a box that was paused or stopped by hand.", view: before };
  let wake: WakeResult;
  try { const r = await startMachine(key, s.box_machine_id, { fetch: c.f }); wake = wakeOutcome(r.status, r.body); }
  catch (e) { wake = { wake: problemOf(e) === "timeout" ? "busy" : "error" }; }
  let after = before; let problem: BoxProblem | undefined;
  if (wake.wake === "ok" || wake.wake === "busy") { try { after = boxView(await getMachine(key, s.box_machine_id, { fetch: c.f }), nodeOf(s), now); } catch (e) { problem = problemOf(e); } }
  const out: BoxResult = { view: after, wake, ...(problem ? { problem } : {}) };
  await note(db, s, out, true, now);
  return out;
}
