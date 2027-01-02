"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";

/** Master control → Team tests (0267). Each qa_* function asks is_master() itself; requireAdmin also asks for the second step. */
type R = { ok: true; id?: string } | { error: string };
async function call(fn: string, args: Record<string, unknown>): Promise<R> {
  await requireAdmin(); const s = await createClient();
  const { data, error } = await s.rpc(fn, args);
  if (error) return { error: error.message };
  revalidatePath("/admin/team-tests");
  return { ok: true, id: typeof data === "string" ? data : undefined };
}
export const roundAdd = async (name: string, place: string) => call("qa_round_add", { p_name: name, p_place: place });
export const roundSet = async (id: string, open: boolean) => call("qa_round_set", { p_id: id, p_open: open });
export const testerAdd = async (round: string, name: string, part: number | null) => call("qa_tester_add", { p_round: round, p_name: name, p_part: part });
export const testerSet = async (id: string, active: boolean) => call("qa_tester_set", { p_id: id, p_active: active });
export const askRetest = async (tester: string, step: string) => call("qa_retest", { p_tester: tester, p_step: step });

/** The round, its people and answers, then its screenshots (the function answers their paths). */
export async function roundRemove(id: string): Promise<R> {
  await requireAdmin(); const s = await createClient();
  const { data, error } = await s.rpc("qa_round_remove", { p_id: id });
  if (error) return { error: error.message };
  const paths = (data as string[] | null) ?? [];
  for (let i = 0; i < paths.length; i += 100) { const r = await s.storage.from("qa-shots").remove(paths.slice(i, i + 100)); if (r.error) console.error("[qa-shots remove]", r.error.message); }
  revalidatePath("/admin/team-tests");
  return { ok: true };
}
