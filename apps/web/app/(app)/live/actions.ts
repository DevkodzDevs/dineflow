"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** Live's few buttons (0259). Every function checks for itself: the owner or a manager, and the add-on on. */
async function call(fn: string, args: Record<string, unknown>) {
  const s = await createClient(); const { error } = await s.rpc(fn, args);
  if (error) return { error: error.message as string };
  revalidatePath("/live"); return { ok: true as const };
}
/** Send a get-ready job now — once; a second tap finds it sent. */
export async function sendStep(ref: string) { return call("ready_send", { p_ref: String(ref).slice(0, 60) }); }
/** Take back what the app gave out, while nobody has started it. */
export async function undoGiven(kind: "job" | "table" | "room", id: string) { return call("live_undo", { p_kind: kind, p_id: id }); }
export type Pilot = { mode: "off" | "suggest" | "auto"; party_min: number; kitchen_min: number; table_min: number; room_min: number };
export async function savePilot(p: Partial<Pilot>) {
  const r = await call("autopilot_set", { p });
  return r.error && /check constraint/.test(r.error) ? { error: "That number is not right" } : r;
}
/** The cleaning hand-out's minutes — the same setting as on Cleaning (0158). */
export async function saveCleanAfter(minutes: number) { return call("clean_auto_save", { p_minutes: minutes }); }
