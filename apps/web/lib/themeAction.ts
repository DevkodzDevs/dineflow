"use server";
import { createClient } from "@/lib/supabase/server";

/** Remember the person's theme on their login (user_prefs via set_my_theme), so every device they sign in on follows it.
 *  Says whether it landed: the device marks a choice as saved only on `ok: true` (components/ui/Theme.tsx), so a save that
 *  failed — signed out, offline, the database slow — is tried again on the next page instead of the old theme coming back.
 *  Until 2026-11-29 it answered ok whatever happened (`rpc` returns its error, it does not throw). */
export async function saveTheme(mode: "dark" | "paper" | "royal" | "ember" | "system"): Promise<{ ok: boolean }> {
  try {
    const s = await createClient();
    const { error } = await s.rpc("set_my_theme", { p_theme: mode });
    return { ok: !error };
  } catch { return { ok: false }; }
}
