"use server";
import { createClient } from "@/lib/supabase/server";
import type { PropertyType } from "@dineflow/shared";
import { publicWrite } from "@/lib/visitor";
import { guestError } from "@/lib/guestError";

/**
 * Spin up a self-destructing demo property. The login page has no session, so this server calls the RPC
 * as the service role (0231). It returns a login email and password that the caller uses to sign in immediately.
 */
export async function createDemo(type: PropertyType) {
  const supabase = await createClient();
  // create_demo_sandbox sweeps expired sandboxes itself (0098): the sweep deletes sign-ins, so it is
  // no longer something a visitor's key can call. Since 0231 the service role only, five an hour from one
  // address (lib/visitor.ts) under the ten an hour in all.
  const g = await publicWrite("demo"); if ("error" in g) return g;
  const { data, error } = await g.db.rpc("create_demo_sandbox", { p_type: type });
  if (error) return guestError(error, "demo");
  const d = data as { login_email: string; password: string; type: string; expires_in_hours: number };

  // sign in as the demo user immediately
  const { error: signErr } = await supabase.auth.signInWithPassword({
    email: d.login_email, password: d.password,
  });
  if (signErr) return { error: signErr.message };
  return { ok: true as const, ...d };
}
