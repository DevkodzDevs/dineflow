"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isShortMapLink, placeFromText, WORK_COOKIE } from "@/lib/workLock";

/** The work area (0256). Every one of these is the owner's: the database checks it itself. */
const YEAR = 60 * 60 * 24 * 365;
const call = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await (await createClient()).rpc(fn, args);
  return { data, error: error?.message ?? null };
};

export type WorkList = {
  devices: { id: string; label: string; last_at: string | null }[];
  away: { id: string; name: string; access: "view" | "all"; until: string | null }[];
  outside: { name: string; day: string; first_at: string; last_at: string; distance_m: number }[];
};
export async function workList(): Promise<{ list?: WorkList; error: string | null }> {
  const { data, error } = await call("work_list", {});
  return error ? { error } : { list: data as WorkList, error: null };
}

export async function saveWorkArea(lock: "off" | "watch" | "on", radius: number, punch: boolean) {
  const { error } = await call("set_work_area", { p_lock: lock, p_radius: Math.round(radius), p_punch: punch });
  if (!error) revalidatePath("/settings");
  return { error };
}
export async function savePlace(lat: number, lng: number) {
  const { error } = await call("set_property_place", { p_lat: lat, p_lng: lng });
  if (!error) { revalidatePath("/settings"); revalidatePath("/dashboard"); }
  return { error };
}

/** A pasted Google Maps link as a place. A short share link is followed on Google's own hosts only, and nothing is sent but it. */
export async function readPlace(text: string): Promise<{ lat: number; lng: number } | { error: string }> {
  let t = String(text ?? "").trim().slice(0, 2000);
  for (let hop = 0; hop < 3; hop++) {
    const p = placeFromText(t); if (p) return p;
    if (!isShortMapLink(t)) break;
    const next = await fetch(t, { redirect: "manual", signal: AbortSignal.timeout(6000) }).then((r) => r.headers.get("location")).catch(() => null);
    if (!next) break; t = next;
  }
  const p = placeFromText(t); if (p) return p;
  return { error: "No place found in that. In Google Maps, press and hold on the property, then copy the numbers or the link." };
}

/** This browser is the property's own computer: its secret goes into a cookie no script can read. Phones and tablets go home with people. */
export async function markComputer(label: string) {
  const { data, error } = await call("work_device_add", { p_label: label });
  if (error) return { error };
  (await cookies()).set(WORK_COOKIE, data as string, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: YEAR });
  revalidatePath("/settings"); return { error: null };
}
export async function removeComputer(id: string) {
  const { error } = await call("work_device_remove", { p_id: id });
  if (!error) revalidatePath("/settings");
  return { error };
}

/** One manager outside the area: not at all, looking only, or all work — until a day, or until taken back. */
export async function setAway(profile: string, access: "view" | "all" | null, until: string | null) {
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return { error: "Choose a day" };
  const { error } = await call("work_away_set", { p_profile: profile, p_access: access, p_until: until ? `${until}T23:59:59+05:30` : null });
  if (!error) revalidatePath("/staff");
  return { error };
}
