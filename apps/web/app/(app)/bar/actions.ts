"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { hasFeature, validateHappyHour, asHappyHour, validateMeasures, validateBrand, validateCount, validateRegisterRange, seesBarGap, asCountResult, asRegister, type BarMeasure, type BrandInput, type CountResult } from "@dineflow/shared";

/** 0222 is not on the database yet (live has 0220–0222 only after they are applied): the function the Bar writes through is missing. */
const NEEDS_DB = "The Bar needs a database update that has not been applied yet.";
const missing = (e: { code?: string; message?: string }) =>
  e.code === "PGRST202" || e.code === "42883" || /could not find the function|schema cache|does not exist/i.test(e.message ?? "");
const said = (e: { code?: string; message?: string }) => (missing(e) ? NEEDS_DB : e.message ?? "Could not save.");

const bump = () => ["/bar", "/menu", "/inventory", "/settings"].forEach((p) => revalidatePath(p));

/** Owner and manager set the bar up; the database checks the same (bar_setup_save, bar_add_brand), this is the first fence. */
async function setupSession() {
  const s = await requireSession();
  if (!["owner", "manager"].includes(s.profile.role)) return { error: "Only the owner and managers set the bar up." as const };
  if (!hasFeature(s.features, "bar")) return { error: "The Bar is not switched on for this property." as const };
  return { s };
}

export type SetupResult = { bar_vat_rate: number | null; bar_measures: BarMeasure[] | null; category_id: string | null };
const asSetup = (d: unknown): SetupResult => {
  const o = (d ?? {}) as Record<string, unknown>;
  return {
    bar_vat_rate: o.bar_vat_rate === null || o.bar_vat_rate === undefined ? null : Number(o.bar_vat_rate),
    bar_measures: Array.isArray(o.bar_measures) ? (o.bar_measures as BarMeasure[]) : null,
    category_id: typeof o.category_id === "string" ? o.category_id : null,
  };
};

/**
 * The bar's VAT rate and VAT TIN (the owner only — a null argument leaves the value as it is). `tin`: null leaves it, a blank
 * string clears it. Through bar_setup_save (0222), which also creates the Bar category and station.
 */
export async function saveBarVat(input: { rate: number; tin: string | null }) {
  const g = await setupSession(); if ("error" in g) return { error: g.error };
  if (g.s.profile.role !== "owner") return { error: "Only the owner sets the VAT." };
  const rate = Number(input.rate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { error: "VAT is between 0 and 100 %." };
  const tin = input.tin === null ? null : String(input.tin).trim().toUpperCase().slice(0, 30);
  const s = await createClient();
  const { data, error } = await s.rpc("bar_setup_save", { p_vat_rate: Math.round(rate * 100) / 100, p_vat_tin: tin, p_measures: null });
  if (error) return { error: said(error) };
  bump(); return { ok: true as const, result: asSetup(data) };
}

/** The pour sizes (1–8 of them). A manager may; the VAT arguments are null, so nothing else moves. */
export async function saveBarMeasures(measures: BarMeasure[]) {
  const g = await setupSession(); if ("error" in g) return { error: g.error };
  const v = validateMeasures(measures); if (!v.ok) return { error: v.error };
  const s = await createClient();
  const { data, error } = await s.rpc("bar_setup_save", { p_vat_rate: null, p_vat_tin: null, p_measures: v.value });
  if (error) return { error: said(error) };
  bump(); return { ok: true as const, result: asSetup(data) };
}

/**
 * One brand: its pantry line in ml, its dish in the Bar category, a size for each measure priced, and the opening stock — through
 * bar_add_brand (0222). Prices are the menu prices, before VAT. Returns the new dish's id.
 */
export async function addBrand(input: BrandInput) {
  const g = await setupSession(); if ("error" in g) return { error: g.error };
  const v = validateBrand(input); if (!v.ok) return { error: v.error };
  const s = await createClient();
  const { data, error } = await s.rpc("bar_add_brand", { p: v.value });
  if (error) return { error: said(error) };
  bump(); return { ok: true as const, id: typeof data === "string" ? data : null };
}

/**
 * The blind closing count (0223, bar_count). Anyone who can open the Bar counts; the database says who may ("Only the bar's
 * team counts the bottles.") and sets each bottle's stock to what was counted. The answer carries the gap only for the owner,
 * a manager or the bar manager — a counter gets `{ count_id, counted }` and nothing about what the shelf should have held.
 */
export async function barCount(counts: { ingredient_id: string; counted_ml: number }[], note: string | null) {
  const s = await requireSession();
  if (!hasFeature(s.features, "bar")) return { error: "The Bar is not switched on for this property." };
  const v = validateCount(counts, note); if (!v.ok) return { error: v.error };
  const c = await createClient();
  const { data, error } = await c.rpc("bar_count", { p_counts: v.value.counts, p_note: v.value.note });
  if (error) return { error: said(error) };
  ["/bar", "/inventory"].forEach((p) => revalidatePath(p));
  const r = asCountResult(data);
  // belt and braces: whoever may not see the gap is never handed it, whatever the database sent
  if (!seesBarGap(s.profile.role, s.profile.position ?? null)) return { ok: true as const, result: { count_id: r.count_id, counted: r.counted } as CountResult };
  return { ok: true as const, result: r };
}

/** The register for a span of business days (0223, bar_register): the owner, managers and the bar manager only. */
export async function barRegister(from: string, to: string) {
  const s = await requireSession();
  if (!hasFeature(s.features, "bar")) return { error: "The Bar is not switched on for this property." };
  if (!seesBarGap(s.profile.role, s.profile.position ?? null)) return { error: "The register is for the owner, managers and the bar manager." };
  const v = validateRegisterRange(from, to); if (!v.ok) return { error: v.error };
  const c = await createClient();
  const { data, error } = await c.rpc("bar_register", { p_from: v.value.from, p_to: v.value.to });
  if (error) return { error: said(error) };
  return { ok: true as const, data: asRegister(data) };
}

/**
 * The happy hour (0224, bar_happy_hour_save): the owner or a manager. `{ on: false }` switches it off and keeps the window. The
 * database's own words (a day not ticked, a time that is not HH:MM, a % outside 1 to 90) are shown as they come; a database
 * without 0224 answers the usual "needs a database update". The till reads it on its next load.
 */
export async function saveHappyHour(input: { on: boolean; days?: number[]; from?: string; to?: string; pct?: number | string }) {
  const g = await setupSession(); if ("error" in g) return { error: g.error };
  const v = validateHappyHour(input); if (!v.ok) return { error: v.error };
  const s = await createClient();
  const { data, error } = await s.rpc("bar_happy_hour_save", { p_setting: v.value });
  if (error) return { error: said(error) };
  bump(); revalidatePath("/orders/new");
  return { ok: true as const, result: asHappyHour(data) };
}
