"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** Marks Security Guard alerts read (0203 security_alerts_seen: only the ones this person may see). */
export async function markAlertsSeen(ids: number[]) {
  const clean = ids.filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 500);
  if (!clean.length) return { ok: true as const, n: 0 };
  const s = await createClient();
  const { data, error } = await s.rpc("security_alerts_seen", { p_ids: clean });
  if (error) return { error: error.message };
  revalidatePath("/security"); revalidatePath("/admin/security");
  return { ok: true as const, n: Number(data ?? 0) };
}

/** Owner alert (0258): what the owner hears about, from how much; null switches a line off. The owner's alone (alert_limits_set checks). */
export async function saveAlertLimits(p: Record<string, number | null>) {
  const s = await createClient(); const { error } = await s.rpc("alert_limits_set", { p });
  if (error) return { error: /check constraint/.test(error.message) ? "That number is not right" : error.message };
  revalidatePath("/security"); return { ok: true as const };
}
