"use client";
import { useEffect, useState, useTransition } from "react";
import { ShieldCheck, ShieldPlus, ShieldOff, Copy } from "lucide-react";
import { Button, cn, useToast } from "@/components/ui";
import { getClient } from "@/lib/supabase/lazy";
import { copyText } from "@/lib/clipboard";
import { mfaMessage } from "./mfaError";

/**
 * Two-step sign-in (0204, 2026-11-29 — the owner: "no attacker can do anything"). An authenticator app's 6-digit code after
 * the password (Supabase Auth TOTP). Turned on here; from then the sign-in asks for the code (/login/verify) and the database
 * refuses every request of a session that skipped it (_request_gate) — a leaked password alone opens nothing.
 */
type Factor = { id: string; status: string; friendly_name?: string | null; created_at?: string };

export function TwoStep() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string; issuer: string } | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const load = async () => { const c = await getClient(); const { data } = await c.auth.mfa.listFactors(); setFactors(((data?.all ?? []) as Factor[]).filter((f) => (f as { factor_type?: string }).factor_type !== "phone")); };
  useEffect(() => { void load(); }, []);
  const on = (factors ?? []).some((f) => f.status === "verified");

  const begin = () => start(async () => {
    setErr(null); setCode("");
    const c = await getClient();
    // a set-up started and never finished leaves an unverified factor behind: clear it first (read fresh — another tab may have
    // started one since this card loaded)
    const { data: now } = await c.auth.mfa.listFactors();
    for (const f of (now?.all ?? []) as Factor[]) if (f.status !== "verified") await c.auth.mfa.unenroll({ factorId: f.id });
    // the label the authenticator app shows: dated to the minute, so a new entry is told apart from an older one (every set-up
    // is a new key, and an old entry's codes never match it — the commonest "code does not work")
    const stamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
    const { data, error } = await c.auth.mfa.enroll({ factorType: "totp", issuer: `DineFlow ${stamp}`, friendlyName: `DineFlow ${new Date().toISOString()}` });
    if (error || !data) return void setErr(mfaMessage(error, true));
    setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret, issuer: `DineFlow ${stamp}` });
  });
  const confirm = () => start(async () => {
    setErr(null);
    if (!/^\d{6}$/.test(code.trim())) return void setErr("Enter the 6-digit code from the app");
    const c = await getClient();
    const { error } = await c.auth.mfa.challengeAndVerify({ factorId: setup!.id, code: code.trim() });
    if (error) { setCode(""); return void setErr(mfaMessage(error, true)); }
    setSetup(null); setCode(""); await load(); toast("Two-step sign-in is on");
  });
  const turnOff = () => start(async () => {
    setErr(null);
    const c = await getClient();
    for (const f of factors ?? []) { const { error } = await c.auth.mfa.unenroll({ factorId: f.id }); if (error) return void setErr(mfaMessage(error, false)); }
    await c.auth.refreshSession(); await load(); toast("Two-step sign-in is off");
  });

  return (
    <div className="mt-3 rounded-[18px] bg-[var(--color-fill)] p-4 min-w-0" data-two-step={on ? "on" : "off"}>
      <div className="flex items-start gap-3 min-w-0">
        <span className={cn("h-10 w-10 shrink-0 rounded-xl grid place-items-center", on ? "bg-[var(--color-green-2)] text-[var(--color-green)]" : "bg-[var(--color-orange-2)] text-[var(--color-orange)]")}>{on ? <ShieldCheck size={18} /> : <ShieldPlus size={18} />}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold leading-tight">Two-step sign-in {on ? "is on" : "is off"}</div>
          <div className="text-[12.5px] text-[var(--color-label-2)] mt-0.5">{on ? "Your password and a 6-digit code from your phone." : "Add a 6-digit code from an authenticator app — a stolen password alone will not open your account."}</div>
        </div>
        {factors && !setup && (on
          ? <Button size="sm" variant="outline" onClick={turnOff} disabled={pending} data-two-step-off><ShieldOff size={15} /> Turn off</Button>
          : <Button size="sm" onClick={begin} disabled={pending} data-two-step-on>Turn on</Button>)}
      </div>
      {setup && (
        <div className="mt-4 grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] items-start" data-two-step-setup>
          {/* the QR is an SVG the auth server made for this account; an <img> runs nothing in it */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="Scan with Google Authenticator, Microsoft Authenticator or similar" width={176} height={176} className="rounded-xl bg-white p-2 justify-self-center" />
          <div className="min-w-0 space-y-3">
            <ol className="text-[13.5px] text-[var(--color-label-2)] list-decimal pl-5 space-y-1">
              <li>Open Google Authenticator, Microsoft Authenticator or a similar app.</li>
              <li>Scan this code — or type the key below.</li>
              <li>Enter the 6-digit code the app shows.</li>
            </ol>
            <p className="text-[12.5px] font-semibold text-[var(--color-orange)]" data-two-step-older>Scanned a DineFlow code before? Delete that older entry in the app first — this is a new key, and only the entry named <span className="num">{setup.issuer}</span> works.</p>
            <button type="button" onClick={() => { void copyText(setup.secret); toast("Key copied"); }} className="w-full min-h-11 px-3 rounded-xl bg-[var(--color-bg-2)] text-left num text-[13px] break-all inline-flex items-center gap-2" data-two-step-secret>
              <Copy size={14} className="shrink-0" aria-hidden />{setup.secret}
            </button>
            <div className="flex gap-2">
              <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} onKeyDown={(e) => { if (e.key === "Enter") confirm(); }}
                inputMode="numeric" autoComplete="one-time-code" placeholder="123456" aria-label="6-digit code" className="num text-center tracking-[.3em] !text-[18px] flex-1 min-w-0" data-two-step-code />
              <Button onClick={confirm} disabled={pending || code.length !== 6} data-two-step-confirm>Confirm</Button>
            </div>
            <button type="button" className="text-[12.5px] text-[var(--color-label-2)] underline min-h-11" onClick={() => setSetup(null)}>Cancel</button>
          </div>
        </div>
      )}
      {err && <p className="mt-3 text-[13px] font-semibold text-[var(--color-red)]" role="alert">{err}</p>}
    </div>
  );
}
