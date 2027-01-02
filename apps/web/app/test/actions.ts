"use server";
import { adminClient, serviceRoleConfigured } from "@/lib/supabase/admin";
import { guestError } from "@/lib/guestError";
import type { Severity } from "@/lib/qa/score";

/**
 * A tester's answers (0267). The link's own secret is the only key they have: every qa_* function below checks it and is
 * closed to the public key, so nothing but this server can call them. `closed` tells the page to stop sending.
 */
type Err = { error: string; closed?: boolean };
const OFF: Err = { error: "Testing is off on this server just now." };
const no = (e: { code?: string; message: string }): Err => ({ ...guestError(e, "qa"), closed: e.code === "P0002" });

export async function qaSave(token: string, a: { step: string; status: "pass" | "problem" | ""; severity: Severity | null; note: string; shots: string[]; device: string }): Promise<{ ok: true } | Err> {
  if (!serviceRoleConfigured()) return OFF;
  const { error } = await adminClient().rpc("qa_save", { p_token: String(token), p_step: String(a.step), p_status: a.status, p_severity: a.severity, p_note: String(a.note ?? "").slice(0, 2000), p_shots: a.shots, p_device: String(a.device ?? "").slice(0, 200) });
  return error ? no(error) : { ok: true };
}

/** A signed address for one screenshot: the picture goes from the phone straight to the private bucket. */
export async function qaShotUrl(token: string): Promise<{ ok: true; path: string; upload: string } | Err> {
  if (!serviceRoleConfigured()) return OFF;
  const db = adminClient();
  const { data, error } = await db.rpc("qa_shot_slot", { p_token: String(token) });
  if (error) return no(error);
  const signed = await db.storage.from("qa-shots").createSignedUploadUrl(data as string);
  if (signed.error || !signed.data) return guestError(signed.error ?? { message: "no address" }, "qa-shot");
  return { ok: true, path: data as string, upload: signed.data.token };
}
