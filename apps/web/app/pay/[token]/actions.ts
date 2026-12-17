"use server";
import { guestError } from "@/lib/guestError";
import { createClient } from "@supabase/supabase-js";
import type { PayInfo } from "./types";
import { publicWrite } from "@/lib/visitor";
const anon = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });

/** The bill as the guest may see it. Polled while unpaid, so the page notices when the counter confirms. */
export async function payInfo(token: string) {
  const { data, error } = await anon().rpc("pay_link", { p_token: token });
  if (error) return guestError(error, "pay");
  return { ok: true, info: data as PayInfo | null };
}

/** One rating from the guest, once the bill is paid. Tied to the order; a second try is ignored, not an error. */
export async function sendReview(token: string, rating: number, body: string, name: string) {
  const g = await publicWrite("review"); if ("error" in g) return g;
  const { data, error } = await g.db.rpc("pay_link_review", { p_token: token, p_rating: rating, p_body: body.slice(0, 500) || null, p_name: name.slice(0, 60) || null });
  if (error) return guestError(error, "pay");
  return { ok: true, again: !!(data as { again?: boolean } | null)?.again };
}
/** "I've paid by UPI" — a note for the counter, with the UTR if the guest has it. Changes nothing else. */
export async function claimPaid(token: string, ref: string) {
  const g = await publicWrite("claim"); if ("error" in g) return g;
  const { error } = await g.db.rpc("pay_link_claim", { p_token: token, p_ref: ref.slice(0, 40) || null });
  if (error) return guestError(error, "pay");
  return { ok: true };
}
