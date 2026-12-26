"use server";
import { guestError } from "@/lib/guestError";
import { publicWrite } from "@/lib/visitor";

/** What the supplier can send and at what price. Changes the offer on that one order; never the stock. */
export async function supplyReply(token: string, lines: { id: string; qty: number; cost: number | null }[], note: string) {
  const g = await publicWrite("supply"); if ("error" in g) return g;
  const { error } = await g.db.rpc("supply_reply", { p_link: token, p_lines: lines.slice(0, 300), p_note: note.slice(0, 300) || null });
  if (error) return guestError(error, "supply");
  return { ok: true as const };
}
