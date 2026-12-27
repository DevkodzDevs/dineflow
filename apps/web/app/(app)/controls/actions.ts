"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { tellOwnerSoon } from "@/lib/ownerAlert";

/** Cash in or out of the drawer that is not a sale — through cash_move (0087), which checks the role and insists on a reason. */
/** clientId (0199): the id the screen made for this move — a send whose answer was lost and is sent again lands once */
export async function cashMove(kind: "in" | "out", amount: number, reason: string, note: string, clientId?: string) {
  const s = await createClient();
  const { data, error } = await s.rpc("cash_move", { p_kind: kind, p_amount: amount, p_reason: reason, p_note: note || null, p_client_id: clientId && /^[0-9a-f-]{36}$/i.test(clientId) ? clientId : null });
  if (error) return { error: error.message };
  if (kind === "out") tellOwnerSoon();   // 0258
  ["/controls", "/billing", "/audit"].forEach((p) => revalidatePath(p));
  return { ok: true as const, id: data as string };
}
