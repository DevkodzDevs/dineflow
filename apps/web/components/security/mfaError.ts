/**
 * What went wrong with a two-step code, in words a person can act on (0204). The auth server answers every failure with a
 * code; "did not match" was shown for all of them, which hid the commonest real cause (2026-11-29, the owner's master login):
 * a code read from an OLDER DineFlow entry in the authenticator app — every "Turn on" makes a new key, and the old entry's
 * codes never match it.
 */
export function mfaMessage(err: { code?: string; message?: string; status?: number } | null | undefined, setup: boolean): string {
  const code = err?.code ?? "";
  if (code === "mfa_verification_failed" || /invalid totp/i.test(err?.message ?? ""))
    return setup
      ? "That code is not from this QR. In your authenticator app delete any older DineFlow entries, scan this QR again and type the newest code."
      : "That code did not match. Use the newest code in your authenticator app's DineFlow entry — and check the phone's time is set automatically.";
  if (code === "mfa_challenge_expired") return "That took too long — type the newest code again.";
  if (code === "over_request_rate_limit") return "Too many tries — wait a minute, then type the newest code.";
  if (code === "mfa_factor_not_found") return setup ? "This set-up was replaced — press Cancel and Turn on again." : "Two-step was changed on another device — sign in again.";
  if (code === "too_many_enrolled_mfa_factors") return "Too many unfinished set-ups — press Cancel, then Turn on again.";
  if (code === "mfa_totp_enroll_not_enabled" || code === "mfa_totp_verify_not_enabled") return "Authenticator codes are switched off for this site — ask DineFlow support.";
  if (err?.status === 0 || /fetch|network/i.test(err?.message ?? "")) return "No connection — check the internet and try again.";
  return err?.message ? `Could not check the code: ${err.message}` : "Could not check the code — try again.";
}
