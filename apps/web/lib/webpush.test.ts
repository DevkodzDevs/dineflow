import { describe, expect, it, vi } from "vitest";
import { createPublicKey, verify } from "node:crypto";
vi.mock("server-only", () => ({}));
import { MAX_FAILS, afterOutcome, audienceOf, configured, generateVapidKeys, outcomeOf, plausibleEndpoint, pushHeaders, sendPush, vapidJwt, vapidKeys, vapidSubject } from "./webpush";

const b64u = (b: Buffer) => b.toString("base64url");
const unb64u = (s: string) => Buffer.from(s, "base64url");
const EP = "https://fcm.googleapis.com/fcm/send/abc:def-123";
const parts = (jwt: string) => jwt.split(".");
const json = (s: string) => JSON.parse(unb64u(s).toString("utf8")) as Record<string, unknown>;

/** the public point the pair was made from, as a key Node can verify with */
const publicKeyOf = (publicKey: string) => { const p = unb64u(publicKey); return createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(p.subarray(1, 33)), y: b64u(p.subarray(33, 65)) }, format: "jwk" }); };

describe("web push — keys (2026-12-17)", () => {
  it("a generated pair has the sizes the push services expect: a 65-byte point starting 0x04 and a 32-byte scalar", () => {
    const k = generateVapidKeys();
    expect(unb64u(k.publicKey)).toHaveLength(65);
    expect(unb64u(k.publicKey)[0]).toBe(4);
    expect(unb64u(k.privateKey)).toHaveLength(32);
    expect(k.publicKey).toMatch(/^[A-Za-z0-9_-]+$/);   // url-safe, no padding
  });
  it("off unless both halves are set and well formed; either public name works", () => {
    const k = generateVapidKeys();
    expect(configured({} as never)).toBe(false);
    expect(configured({ VAPID_PUBLIC_KEY: k.publicKey } as never)).toBe(false);
    expect(configured({ VAPID_PRIVATE_KEY: k.privateKey } as never)).toBe(false);
    expect(configured({ VAPID_PUBLIC_KEY: "short", VAPID_PRIVATE_KEY: k.privateKey } as never)).toBe(false);
    expect(configured({ VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: "short" } as never)).toBe(false);
    expect(configured({ VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey } as never)).toBe(true);
    expect(vapidKeys({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey } as never)).toEqual(k);
  });
  it("the contact is a mailto: or https: address; anything else falls back to the support mailbox", () => {
    expect(vapidSubject({ VAPID_SUBJECT: "mailto:ops@example.in" } as never)).toBe("mailto:ops@example.in");
    expect(vapidSubject({ VAPID_SUBJECT: "https://example.in/contact" } as never)).toBe("https://example.in/contact");
    expect(vapidSubject({ VAPID_SUBJECT: "ops@example.in" } as never)).toMatch(/^mailto:\S+@\S+$/);
    expect(vapidSubject({} as never)).toMatch(/^mailto:\S+@\S+$/);
  });
});

describe("web push — the VAPID token (RFC 8292)", () => {
  const k = generateVapidKeys();
  const now = Date.UTC(2026, 11, 17, 6, 0, 0);

  it("is an ES256 JWT whose signature verifies with the public key, in the raw r||s form", () => {
    const [h, b, s] = parts(vapidJwt(EP, k, { now, subject: "mailto:ops@example.in" }));
    expect(json(h)).toEqual({ typ: "JWT", alg: "ES256" });
    const sig = unb64u(s);
    expect(sig).toHaveLength(64);   // r||s, not DER
    expect(verify("sha256", Buffer.from(`${h}.${b}`), { key: publicKeyOf(k.publicKey), dsaEncoding: "ieee-p1363" }, sig)).toBe(true);
  });
  it("a tampered body or another key does not verify", () => {
    const [h, , s] = parts(vapidJwt(EP, k, { now }));
    const forged = b64u(Buffer.from(JSON.stringify({ aud: "https://evil.example", exp: Math.floor(now / 1000) + 60, sub: "mailto:a@b.c" })));
    expect(verify("sha256", Buffer.from(`${h}.${forged}`), { key: publicKeyOf(k.publicKey), dsaEncoding: "ieee-p1363" }, unb64u(s))).toBe(false);
    const other = generateVapidKeys();
    const [h2, b2, s2] = parts(vapidJwt(EP, k, { now }));
    expect(verify("sha256", Buffer.from(`${h2}.${b2}`), { key: publicKeyOf(other.publicKey), dsaEncoding: "ieee-p1363" }, unb64u(s2))).toBe(false);
  });
  it("aud is the push service's origin, sub is the contact, exp is ahead but never more than 12 hours", () => {
    const c = json(parts(vapidJwt(EP, k, { now, subject: "mailto:ops@example.in" }))[1]);
    expect(c.aud).toBe("https://fcm.googleapis.com");
    expect(c.sub).toBe("mailto:ops@example.in");
    const ahead = Number(c.exp) - Math.floor(now / 1000);
    expect(ahead).toBeGreaterThan(3600);
    expect(ahead).toBeLessThanOrEqual(12 * 3600);
    // asking for more is cut to the limit
    const greedy = json(parts(vapidJwt(EP, k, { now, ttlSeconds: 99 * 3600 }))[1]);
    expect(Number(greedy.exp) - Math.floor(now / 1000)).toBeLessThanOrEqual(12 * 3600);
  });
  it("aud follows each push service: Mozilla, Apple, Windows", () => {
    expect(audienceOf("https://updates.push.services.mozilla.com/wpush/v2/gAAAA")).toBe("https://updates.push.services.mozilla.com");
    expect(audienceOf("https://web.push.apple.com/QGxx")).toBe("https://web.push.apple.com");
    expect(audienceOf("https://wns2-pn1p.notify.windows.com/w/?token=abc")).toBe("https://wns2-pn1p.notify.windows.com");
  });
});

describe("web push — the request", () => {
  const k = generateVapidKeys();
  it("headers: `vapid t=<jwt>, k=<public key>`, TTL, Urgency, an empty body", () => {
    const h = pushHeaders(EP, k, { ttl: 600, urgency: "high", now: Date.UTC(2026, 11, 17) });
    expect(h.Authorization).toMatch(/^vapid t=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+, k=[A-Za-z0-9_-]+$/);
    expect(h.Authorization.endsWith(`k=${k.publicKey}`)).toBe(true);
    expect(h.TTL).toBe("600");
    expect(h.Urgency).toBe("high");
    expect(h["Content-Length"]).toBe("0");
    expect(pushHeaders(EP, k).TTL).toBe("3600");   // the default hour: a line about a table is stale by then
  });
  it("sendPush posts to the endpoint with those headers and no body, and says what the answer means", async () => {
    const env = { VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey } as never;
    const calls: { url: string; init: RequestInit }[] = [];
    const answer = (status: number) => (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(null, { status }); }) as unknown as typeof fetch;
    expect(await sendPush({ endpoint: EP }, {}, answer(201), env)).toEqual({ status: 201, outcome: "ok" });
    expect(await sendPush({ endpoint: EP }, {}, answer(410), env)).toEqual({ status: 410, outcome: "gone" });
    expect(calls[0].url).toBe(EP);
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toBeUndefined();
    expect((calls[0].init.headers as Record<string, string>).Authorization).toMatch(/^vapid t=/);
  });
  it("a network error is a retry, never a throw; with no keys it sends nothing at all", async () => {
    const env = { VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey } as never;
    const boom = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await sendPush({ endpoint: EP }, {}, boom, env)).toEqual({ status: 0, outcome: "retry" });
    const spy = vi.fn();
    expect((await sendPush({ endpoint: EP }, {}, spy as never, {} as never)).outcome).toBe("rejected");
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("web push — what to do with the answer (the clean-up decision)", () => {
  it("2xx delivered; 404 and 410 mean the device is gone; 429, 5xx and no answer are worth another try; the rest are our fault", () => {
    for (const s of [200, 201, 202]) expect(outcomeOf(s)).toBe("ok");
    for (const s of [404, 410]) expect(outcomeOf(s)).toBe("gone");
    for (const s of [0, 408, 429, 500, 502, 503]) expect(outcomeOf(s)).toBe("retry");
    for (const s of [400, 401, 403, 413]) expect(outcomeOf(s)).toBe("rejected");
  });
  it("410 deletes the subscription; success clears the failures; a hiccup counts one and only a long run of them deletes", () => {
    expect(afterOutcome("gone", 0)).toEqual({ delete: true, failCount: 0, ok: false });
    expect(afterOutcome("ok", 5)).toEqual({ delete: false, failCount: 0, ok: true });
    expect(afterOutcome("retry", 2)).toEqual({ delete: false, failCount: 3, ok: false });
    expect(afterOutcome("retry", MAX_FAILS - 1).delete).toBe(true);
    // a rejection (bad keys on our side) must not wipe every device in one go
    expect(afterOutcome("rejected", 0).delete).toBe(false);
  });
  it("only an https address with a real host is sent to", () => {
    expect(plausibleEndpoint(EP)).toBe(true);
    for (const bad of ["http://fcm.googleapis.com/x", "https://user:pw@fcm.googleapis.com/x", "https://localhost/x", "javascript:alert(1)", "", null, 7, "https://" + "a".repeat(1100) + ".com"]) expect(plausibleEndpoint(bad)).toBe(false);
  });
});
