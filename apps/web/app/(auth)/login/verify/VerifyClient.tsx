"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui";
import { getClient } from "@/lib/supabase/lazy";
import { mfaMessage } from "@/components/security/mfaError";

/** Enter the authenticator app's code; then a full load into the app (the session cookie now says aal2). */
export function VerifyClient({ next }: { next: string }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  const verify = () => start(async () => {
    setErr(null);
    if (!/^\d{6}$/.test(code)) return void setErr("Enter the 6-digit code from your authenticator app");
    const c = await getClient();
    const { data } = await c.auth.mfa.listFactors();
    const f = (data?.totp ?? []).find((x) => x.status === "verified");
    if (!f) { location.replace(next); return; }                 // two-step was turned off meanwhile: nothing to ask
    const { error } = await c.auth.mfa.challengeAndVerify({ factorId: f.id, code });
    if (error) { setCode(""); box.current?.focus(); return void setErr(mfaMessage(error, false)); }
    location.replace(next);
  });
  const signOut = () => start(async () => { const c = await getClient(); await c.auth.signOut(); location.replace("/login"); });
  // Sized like AuthForm: the (auth) layout's right panel already fills the screen and centres its child. A full-screen
  // wrapper of its own here (min-h-dvh + padding) made the panel taller than the screen — the page scrolled ~140px and the
  // left wall slid down (2026-11-30, the owner at 1920×923).
  return (
    <main className="w-full max-w-sm min-[1800px]:max-w-[26rem]" data-verify>
      <div className="card w-full p-6 space-y-4">
        <div className="flex items-center gap-3"><ShieldCheck size={26} className="text-[var(--color-green)]" aria-hidden /><h1 className="text-[24px]">Enter your code</h1></div>
        <p className="text-[14px] text-[var(--color-label-2)]">Open your authenticator app and type the 6-digit code for DineFlow.</p>
        <input ref={box} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} onKeyDown={(e) => { if (e.key === "Enter") verify(); }}
          inputMode="numeric" autoComplete="one-time-code" placeholder="123456" aria-label="6-digit code" className="num text-center tracking-[.4em] !text-[22px] w-full" data-verify-code />
        {err && <p className="text-[13px] font-semibold text-[var(--color-red)]" role="alert">{err}</p>}
        <Button size="lg" className="w-full" onClick={verify} disabled={pending || code.length !== 6} data-verify-go>Continue</Button>
        <button type="button" onClick={signOut} className="w-full min-h-11 text-[13px] text-[var(--color-label-2)] underline">Sign out</button>
      </div>
    </main>
  );
}
