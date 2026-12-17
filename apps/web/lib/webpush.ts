import "server-only";
import { createPrivateKey, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { COMPANY } from "@/lib/company";

/**
 * Web Push, by hand (2026-12-17 — notifications when the app is closed). No library: a push with NO payload needs no
 * encryption, only a VAPID proof of who is asking (RFC 8292) — an ES256 JWT over {aud, exp, sub} signed with our private key,
 * sent as `Authorization: vapid t=<jwt>, k=<public key>`. The browser's service worker wakes on it, asks the app what is waiting
 * (`/api/push/latest`) and shows that. Nothing readable ever travels through Google's, Apple's or Mozilla's push service.
 *
 * Keys (env): VAPID_PUBLIC_KEY (or NEXT_PUBLIC_VAPID_PUBLIC_KEY) — the 65-byte uncompressed P-256 point, base64url;
 * VAPID_PRIVATE_KEY — its 32-byte scalar, base64url. Make them with `node scripts/vapid-keys.mjs`. VAPID_SUBJECT (optional) is the
 * contact the push service may write to ("mailto:…" or "https://…"); the default is the support address.
 * Without both keys the whole feature is off: configured() is false, sendPush() is a no-op, the screen hides the switch.
 */

const b64u = (b: Buffer | Uint8Array) => Buffer.from(b).toString("base64url");
const fromB64u = (s: string) => Buffer.from(s, "base64url");

export type VapidKeys = { publicKey: string; privateKey: string };
export type Sub = { endpoint: string; p256dh?: string; auth?: string };

/** The configured pair, or null when either half is missing or malformed (never throws). */
export function vapidKeys(env: NodeJS.ProcessEnv = process.env): VapidKeys | null {
  const publicKey = (env.VAPID_PUBLIC_KEY || env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
  const privateKey = (env.VAPID_PRIVATE_KEY || "").trim();
  if (!publicKey || !privateKey) return null;
  if (fromB64u(publicKey).length !== 65 || fromB64u(publicKey)[0] !== 4 || fromB64u(privateKey).length !== 32) return null;
  return { publicKey, privateKey };
}
export const configured = (env: NodeJS.ProcessEnv = process.env) => vapidKeys(env) !== null;

/** The contact for the VAPID `sub` claim — must be a mailto: or https: URL. */
export function vapidSubject(env: NodeJS.ProcessEnv = process.env): string {
  const s = (env.VAPID_SUBJECT || "").trim();
  if (/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(s)) return s;
  return `mailto:${COMPANY.supportEmail}`;
}

/** A fresh key pair in the format above (for the script and the tests). */
export function generateVapidKeys(): VapidKeys {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const d = fromB64u(String(privateKey.export({ format: "jwk" }).d));
  const jwk = publicKey.export({ format: "jwk" });
  return { publicKey: b64u(Buffer.concat([Buffer.from([4]), fromB64u(String(jwk.x)), fromB64u(String(jwk.y))])), privateKey: b64u(d) };
}

/** The private key as a Node KeyObject: the scalar d, with x and y taken from the public point. */
function privateKeyObject(k: VapidKeys): KeyObject {
  const pub = fromB64u(k.publicKey);
  return createPrivateKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: k.privateKey }, format: "jwk" });
}

/** The origin of a push address — the VAPID `aud` (the push service, not us). */
export const audienceOf = (endpoint: string) => new URL(endpoint).origin;

/** An ES256 JWT {aud, exp, sub}. `exp` is at most 12 hours ahead (the push services refuse more); 11 h is used. */
export function vapidJwt(endpoint: string, k: VapidKeys, opts: { now?: number; subject?: string; ttlSeconds?: number } = {}): string {
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  const ttl = Math.min(opts.ttlSeconds ?? 11 * 3600, 12 * 3600);
  const head = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(Buffer.from(JSON.stringify({ aud: audienceOf(endpoint), exp: now + ttl, sub: opts.subject ?? vapidSubject() })));
  const input = `${head}.${body}`;
  // ieee-p1363: the 64-byte r||s a JWT wants (the default would be DER)
  const sig = sign("sha256", Buffer.from(input), { key: privateKeyObject(k), dsaEncoding: "ieee-p1363" });
  return `${input}.${b64u(sig)}`;
}

export type PushOptions = { ttl?: number; urgency?: "very-low" | "low" | "normal" | "high"; now?: number; subject?: string };

/** The headers of an empty-payload push (RFC 8030 + 8292). */
export function pushHeaders(endpoint: string, k: VapidKeys, o: PushOptions = {}): Record<string, string> {
  return {
    Authorization: `vapid t=${vapidJwt(endpoint, k, { now: o.now, subject: o.subject })}, k=${k.publicKey}`,
    TTL: String(Math.max(0, Math.floor(o.ttl ?? 3600))),
    Urgency: o.urgency ?? "high",
    "Content-Length": "0",
  };
}

/** What the push service's answer means: delivered, the device is gone (delete it), a hiccup (try later), or our request is wrong. */
export type Outcome = "ok" | "gone" | "retry" | "rejected";
export function outcomeOf(status: number): Outcome {
  if (status >= 200 && status < 300) return "ok";
  if (status === 404 || status === 410) return "gone";
  if (status === 408 || status === 429 || status >= 500 || status === 0) return "retry";
  return "rejected";   // 400/401/403/413: a bad address, or keys the push service does not accept — not the device's fault to be deleted for
}

/** After this many failures in a row a subscription is dropped (a phone that has not answered for weeks). */
export const MAX_FAILS = 8;
/** What to do with a subscription row after an answer: keep it (and how its counters move), or delete it. */
export function afterOutcome(o: Outcome, failCount: number): { delete: boolean; failCount: number; ok: boolean } {
  if (o === "ok") return { delete: false, failCount: 0, ok: true };
  if (o === "gone") return { delete: true, failCount, ok: false };
  return { delete: failCount + 1 >= MAX_FAILS, failCount: failCount + 1, ok: false };
}

/** One empty push. Never throws: a network error is status 0. `fetchImpl` is for the tests. */
export async function sendPush(sub: Sub, o: PushOptions = {}, fetchImpl: typeof fetch = fetch, env: NodeJS.ProcessEnv = process.env): Promise<{ status: number; outcome: Outcome }> {
  const k = vapidKeys(env);
  if (!k) return { status: 0, outcome: "rejected" };
  try {
    const res = await fetchImpl(sub.endpoint, { method: "POST", headers: pushHeaders(sub.endpoint, k, { subject: vapidSubject(env), ...o }), signal: AbortSignal.timeout(4000) });
    try { await res.body?.cancel(); } catch { /* nothing to read */ }
    return { status: res.status, outcome: outcomeOf(res.status) };
  } catch { return { status: 0, outcome: "retry" }; }
}

/** A push address worth sending to: https, a host, no credentials. */
export function plausibleEndpoint(e: unknown): e is string {
  if (typeof e !== "string" || e.length > 1000) return false;
  try { const u = new URL(e); return u.protocol === "https:" && !u.username && !u.password && u.hostname.includes("."); } catch { return false; }
}
