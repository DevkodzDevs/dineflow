"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { hasFeature, validateMeasures, validateBrand, type BarMeasure, type BrandInput } from "@dineflow/shared";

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
