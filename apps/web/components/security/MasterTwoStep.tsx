"use client";
import { useEffect, useState } from "react";
import { getClient } from "@/lib/supabase/lazy";
import { TwoStep } from "./TwoStep";

/** Master control (0204): the login that can open every property should not rest on a password alone — until two-step sign-in
 *  is on, this stands at the top of Master control with the set-up in it. */
export function MasterTwoStep() {
  const [off, setOff] = useState(false);
  useEffect(() => { void (async () => { const c = await getClient(); const { data } = await c.auth.mfa.listFactors(); setOff(!(data?.totp ?? []).some((f) => f.status === "verified")); })(); }, []);
  if (!off) return null;
  return (
    <div role="alert" data-master-two-step className="rounded-2xl border border-[var(--color-orange)] bg-[var(--color-orange-2)] px-4 py-3">
      <p className="text-sm font-semibold text-[var(--color-orange)]">Master control opens every property — turn on two-step sign-in for this login.</p>
      <TwoStep />
    </div>
  );
}
