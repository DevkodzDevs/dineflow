"use client";
/**
 * The daily writes that keep working with no line (0199, 2026-11-27 — the owner: "keep everything on the device, then update
 * it correctly with no mistakes once online"). Each is the screen's own server action when the line is up; with no line —
 * or a send that gets no answer — it goes to the outbox (lib/offline/sync.ts) with a client id made here (sent twice = landed
 * once) and the moment it was done (believed by the server only with that id, in the past, within three days).
 *
 * They answer as the actions do, so the screens need no new branches: `{ ok: true, queued: true }` means "kept on this device";
 * the shell's offline pill counts it, and it is sent — in order, once — when the line is back.
 */
import { sendOrQueue, enqueue } from "./sync";
import { takeJob, finishJob, type JobKind } from "@/app/(app)/cleaning/actions";
import { setCondition } from "@/app/(app)/housekeeping/actions";
import { cashMove } from "@/app/(app)/controls/actions";
import { addExpense } from "@/app/(app)/expenses/actions";

export type Queued = { ok: true; queued: true };
const QUEUED: Queued = { ok: true, queued: true };
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();

/** Take a cleaning job / room / table. */
export async function takeJobAnywhere(kind: JobKind, jobId: string, label = "Job") {
  return (await sendOrQueue(() => takeJob(kind, jobId), () => enqueue("clean_take", { kind, id: jobId, client_id: id(), at: now() }, `${label} · taken`))) ?? QUEUED;
}
/** Finish a cleaning job / room / table, with an optional note. */
export async function finishJobAnywhere(kind: JobKind, jobId: string, note?: string, label = "Job") {
  return (await sendOrQueue(() => finishJob(kind, jobId, note), () => enqueue("clean_done", { kind, id: jobId, note: note?.trim() || null, client_id: id(), at: now() }, `${label} · done`))) ?? QUEUED;
}
/** A room's condition. A newer change made elsewhere wins when this one arrives late (set_room_condition, 0199). */
export async function setConditionAnywhere(roomId: string, condition: "dirty" | "clean" | "pickup", label = "Room") {
  return (await sendOrQueue(() => setCondition(roomId, condition), () => enqueue("room_condition", { room_id: roomId, condition, client_id: id(), at: now() }, `${label} · ${condition}`))) ?? QUEUED;
}
/** Cash in or out of the drawer. */
export async function cashMoveAnywhere(kind: "in" | "out", amount: number, reason: string, note: string) {
  const cid = id();
  return (await sendOrQueue(() => cashMove(kind, amount, reason, note, cid), () => enqueue("cash_move", { kind, amount, reason, note: note || null, client_id: cid, at: now() }, `Cash ${kind} · ₹${amount}`))) ?? QUEUED;
}
/** An expense. Cash paid out on the day it was typed leaves that day's drawer, whenever it reaches the server. */
export async function addExpenseAnywhere(e: Parameters<typeof addExpense>[0]) {
  const cid = id();
  return (await sendOrQueue(() => addExpense({ ...e, client_id: cid }), () => enqueue("expense_add", {
    spent_on: e.spent_on || null, category: e.category, payee: e.payee || null, amount: e.amount, gst: e.gst || 0, method: e.method, ref: e.ref || null, note: e.note || null,
    client_id: cid, at: now(),
  }, `Expense · ${e.category} · ₹${e.amount}`))) ?? QUEUED;
}
