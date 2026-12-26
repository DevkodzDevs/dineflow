"use server";
/** Smart Pantry's writes (0250–0253, 2026-12-27). Each is one RPC that checks the caller itself; a list is all or none, sent twice
 *  is once, and what it did can be undone for a day. */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { findStandardRecipe } from "@dineflow/shared";

export type AddLine = { ingredient_id?: string; name?: string; unit?: string; category?: string; qty: number | null; cost?: number | null; low?: number; full?: number | null; track?: "exact" | "level"; shelf?: number | null; pack_qty?: number | null; plus?: boolean };
export type AddInput = { id: string; mode: "have" | "came"; lines: AddLine[]; supplier?: string | null; supplierId?: string | null; invoice?: string | null };

const moved = () => ["/inventory", "/tomorrow", "/dashboard"].forEach((p) => revalidatePath(p));

export async function pantryAdd(a: AddInput) {
  const s = await createClient();
  const { data, error } = await s.rpc("pantry_add", { p_id: a.id, p_mode: a.mode, p_lines: a.lines, p_supplier: a.supplier || null, p_supplier_id: a.supplierId || null, p_invoice: a.invoice || null });
  if (error) return { error: error.message };
  moved(); return { ok: true as const, ...(data as { id: string; made?: number; total?: number }) };
}
export async function pantryReceive(id: string, po: string, lines: { id: string; received_qty: number; unit_cost: number }[] | null, invoice?: string | null) {
  const s = await createClient();
  const { error } = await s.rpc("pantry_receive", { p_id: id, p_po: po, p_lines: lines, p_invoice: invoice || null });
  if (error) return { error: error.message };
  moved(); return { ok: true as const };
}
export async function pantryUndo(id: string) {
  const s = await createClient(); const { error } = await s.rpc("pantry_undo", { p_id: id });
  if (error) return { error: error.message }; moved(); return { ok: true as const };
}
export type OrderGroup = { supplier_id: string | null; lines: { ingredient_id: string; qty: number; unit_cost: number }[] };
export async function pantryOrder(groups: OrderGroup[]) {
  const s = await createClient(); const { data, error } = await s.rpc("pantry_order", { p_groups: groups });
  if (error) return { error: error.message };
  const { data: made, error: e2 } = await s.from("purchase_orders").select("id, po_no, link, supplier_id").in("id", data as string[]);
  if (e2) return { error: e2.message };
  revalidatePath("/inventory"); return { ok: true as const, ids: data as string[], orders: (made ?? []) as { id: string; po_no: number; link: string; supplier_id: string | null }[] };
}
export async function pantryLetLearn() {
  const s = await createClient(); const { data, error } = await s.rpc("pantry_let_learn");
  if (error) return { error: error.message }; revalidatePath("/inventory"); return { ok: true as const, n: Number(data) };
}
export async function pantryFixRecipe(dish: string, ingredient: string, qty: number) {
  const s = await createClient(); const { error } = await s.rpc("pantry_fix_recipe", { p_dish: dish, p_ingredient: ingredient, p_qty: qty });
  if (error) return { error: error.message }; revalidatePath("/menu"); return { ok: true as const };
}
/** What this menu cooks with, most used first: the standard recipe of every dish on it. The recipe library stays on the server. */
export async function menuNeeds(): Promise<string[]> {
  const s = await createClient(); const { data } = await s.from("menu_items").select("name").eq("is_active", true).limit(500);
  const n = new Map<string, number>();
  for (const d of data ?? []) for (const i of findStandardRecipe(String(d.name))?.lines ?? []) n.set(i.name, (n.get(i.name) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k).slice(0, 120);
}
