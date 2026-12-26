"use client";
/** The pantry's daily writes with no line (2026-12-27, Smart Pantry): kept on the device with the id made here (sent twice = once)
 *  and the moment they were done. Same rules as lib/offline/daily.ts. */
import { sendOrQueue, enqueue } from "./sync";
import { pantryAdd, pantryReceive, type AddInput } from "@/app/(app)/inventory/pantry";
import { stockCount } from "@/app/(app)/inventory/actions";

type Queued = { ok: true; queued: true };
const QUEUED: Queued = { ok: true, queued: true };
const now = () => new Date().toISOString();

export async function pantryAddAnywhere(a: AddInput) {
  const at = now(), n = a.lines.length;
  return (await sendOrQueue(() => pantryAdd(a), () => enqueue("pantry_add", { ...a, at }, `${a.mode === "came" ? "Goods arrived" : "Pantry list"} · ${n} item${n === 1 ? "" : "s"}`))) ?? QUEUED;
}
export async function pantryReceiveAnywhere(id: string, po: string, lines: Parameters<typeof pantryReceive>[2], label: string) {
  const at = now();
  return (await sendOrQueue(() => pantryReceive(id, po, lines), () => enqueue("pantry_receive", { id, po, lines, at }, `${label} · all came`))) ?? QUEUED;
}
/** What was counted, and when: the shelf's own movements since are kept (stock_count, 0109). */
export async function countAnywhere(counts: { ingredient_id: string; counted: number }[], at = now()) {
  return (await sendOrQueue(() => stockCount(counts), () => enqueue("stock_count", { counts, counted_at: at }, `Stock count · ${counts.length} item${counts.length === 1 ? "" : "s"}`))) ?? QUEUED;
}
