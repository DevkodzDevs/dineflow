"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { hasFeature } from "@dineflow/shared";
import { validateSettings, asSettings, cornerSaid, type Settings } from "@/lib/corner";

/** The Staff corner is an add-on: a property without it is told so, whatever the screen sent. */
const OFF = "The Staff corner is not switched on for this property.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The corner's settings (0233, corner_settings_save): the owner only — the database checks the same, this is the first fence. The
 * settings are checked here with the database's own words, saved, and what the database answers (normalised) is handed back: the
 * screen shows that, not what it sent. A database without 0233 answers the usual "needs a database update".
 */
export async function saveCornerSettings(settings: Settings) {
  const s = await requireSession();
  if (s.profile.role !== "owner") return { error: "Only the owner sets the Staff corner up." as const };
  if (!hasFeature(s.features, "corner")) return { error: OFF };
  const v = validateSettings(settings); if (!v.ok) return { error: v.error };
  const c = await createClient();
  const { data, error } = await c.rpc("corner_settings_save", { p: v.value });
  if (error) return { error: cornerSaid(error) };
  revalidatePath("/corner");
  return { ok: true as const, result: asSettings(data) };
}

/** Take a score off the board (0233, corner_score_void): the owner or a manager — the database checks it too. */
export async function voidScore(sessionId: string) {
  const s = await requireSession();
  if (!["owner", "manager"].includes(s.profile.role)) return { error: "Only the owner and managers take a score off the board." as const };
  if (!hasFeature(s.features, "corner")) return { error: OFF };
  if (!UUID.test(String(sessionId ?? ""))) return { error: "That score did not read." };
  const c = await createClient();
  const { error } = await c.rpc("corner_score_void", { p_session: sessionId });
  if (error) return { error: cornerSaid(error, "Could not take the score off.") };
  revalidatePath("/corner");
  return { ok: true as const };
}
