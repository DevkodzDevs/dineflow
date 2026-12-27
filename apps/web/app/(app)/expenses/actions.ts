"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { tellOwnerSoon } from "@/lib/ownerAlert";

const bump = () => ["/expenses", "/controls", "/reports", "/tax"].forEach((p) => revalidatePath(p));

/** One expense through expense_add (0105): the role, the amounts and the date are checked there; cash paid today also
 *  leaves the drawer. */
/** client_id (0199): the id the screen made for this expense — sent again after a lost answer, it lands once */
export async function addExpense(e: { spent_on: string; category: string; payee: string; amount: number; gst: number; method: string; ref: string; note: string; client_id?: string }) {
  const s = await createClient();
  const { data, error } = await s.rpc("expense_add", { p_spent_on: e.spent_on || null, p_category: e.category, p_payee: e.payee || null, p_amount: e.amount, p_gst: e.gst || 0, p_method: e.method, p_ref: e.ref || null, p_note: e.note || null, p_client_id: e.client_id && /^[0-9a-f-]{36}$/i.test(e.client_id) ? e.client_id : null });
  if (error) return { error: error.message };
  if (e.method === "cash") tellOwnerSoon();   // 0258: cash that left the drawer
  bump(); return { ok: true as const, id: data as string };
}

/** Strike one out (owner or manager), with a reason; cash goes back into the drawer. */
export async function voidExpense(id: string, reason: string) {
  const s = await createClient();
  const { data, error } = await s.rpc("expense_void", { p_id: id, p_reason: reason });
  if (error) return { error: error.message };
  bump(); return { ok: true as const, n: Number(data ?? 0) };
}
