/**
 * Notifications when the app is closed — the browser's half (2026-12-17). One place for what the switch in My profile /
 * Settings → Notifications needs: is this browser able to, what state is it in, subscribe, unsubscribe, and the one small
 * call chat makes after a message leaves. The server's half is lib/webpush.ts + lib/pushEvents.ts; the worker's is public/sw.js.
 */

export type PushState =
  | "off-server"      // not switched on for this DineFlow (no VAPID keys / service key): the switch is hidden
  | "unsupported"     // this browser cannot (an old one, or Safari outside the Home Screen)
  | "needs-install"   // an iPhone / iPad in the browser: Web Push exists only in the Home Screen app (iOS 16.4+)
  | "blocked"         // the person said No in the browser's site settings
  | "off"             // can be switched on here
  | "on";             // subscribed on this device

/** A VAPID public key, base64url → the bytes `pushManager.subscribe` wants. */
export function keyBytes(b64url: string): Uint8Array {
  const pad = "=".repeat((4 - (b64url.length % 4)) % 4);
  const raw = atob((b64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Is a subscription made with this key? (After the owner rotates the keys, an old subscription still answers `getSubscription()` — and is refused by the push service.) */
export function sameKey(have: ArrayBuffer | Uint8Array | null | undefined, want: Uint8Array): boolean {
  if (!have) return false;
  const a = have instanceof Uint8Array ? have : new Uint8Array(have);
  return a.length === want.length && a.every((b, i) => b === want[i]);
}

export const isApple = (ua: string) => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && /Mobile/.test(ua));

/** What a browser's facts mean for the switch. Pure, so every case is a test. */
export function stateOf(f: { serverOn: boolean; hasApi: boolean; permission: "default" | "granted" | "denied" | "unsupported"; subscribed: boolean; ua: string; standalone: boolean }): PushState {
  if (!f.serverOn) return "off-server";
  if (!f.hasApi || f.permission === "unsupported") return isApple(f.ua) && !f.standalone ? "needs-install" : "unsupported";
  if (f.permission === "denied") return "blocked";
  if (f.permission === "granted" && f.subscribed) return "on";
  return "off";
}

const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin", keepalive: true });

let config: Promise<{ enabled: boolean; key?: string }> | null = null;
/** `/api/push/config`, asked once per page load. */
export function pushConfig() {
  config ??= fetch("/api/push/config", { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : { enabled: false })).catch(() => ({ enabled: false })) as Promise<{ enabled: boolean; key?: string }>;
  return config;
}

const hasApi = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && typeof Notification !== "undefined";

/** The worker's registration — waits a few seconds for it (it registers 1.2 s after paint, in production builds only; a dev server never has one). */
async function registration() {
  try {
    return (await navigator.serviceWorker.getRegistration()) ?? (await Promise.race([navigator.serviceWorker.ready, new Promise<undefined>((ok) => setTimeout(() => ok(undefined), 4000))]));
  } catch { return undefined; }
}

/** The state on this device right now. */
export async function pushState(): Promise<PushState> {
  const c = await pushConfig();
  const nav = typeof navigator !== "undefined" ? navigator : ({ userAgent: "" } as Navigator);
  const standalone = typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  const api = hasApi();
  let subscribed = false;
  if (api && Notification.permission === "granted") { const reg = await registration(); subscribed = !!(await reg?.pushManager.getSubscription().catch(() => null)); }
  return stateOf({ serverOn: !!c.enabled, hasApi: api, permission: api ? Notification.permission : "unsupported", subscribed, ua: nav.userAgent, standalone: !!standalone });
}

/** Ask permission, subscribe with the public key and save the device. Returns the new state, or a plain-words refusal. */
export async function pushEnable(muted: string[]): Promise<{ state: PushState; error?: string }> {
  if (!hasApi()) return { state: await pushState() };
  try {
    /* asked first, before anything is awaited: a browser (Safari above all) only shows the prompt inside the tap that asked for it */
    const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    const c = await pushConfig();
    if (!c.enabled || !c.key) return { state: await pushState() };
    if (perm !== "granted") return { state: perm === "denied" ? "blocked" : "off" };
    const reg = await registration();
    if (!reg) return { state: "unsupported", error: "The app's service worker is not running yet — reload the page and try again." };
    const want = keyBytes(c.key);
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub.options?.applicationServerKey, want)) { await sub.unsubscribe().catch(() => {}); sub = null; }   // made with other keys
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want as BufferSource });
    const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    const r = await post("/api/push/subscribe", { endpoint: j.endpoint, keys: j.keys, muted });
    if (!r.ok) { await sub.unsubscribe().catch(() => {}); return { state: "off", error: "DineFlow could not save this device. Try again in a moment." }; }
    return { state: "on" };
  } catch (e) {
    return { state: await pushState(), error: e instanceof Error && /permission|denied|not allowed/i.test(e.message) ? "The browser did not allow it." : "Could not switch it on here. Try again, or use another browser." };
  }
}

/** Switch this device off: tell the server, then drop the browser's subscription. */
export async function pushDisable(): Promise<PushState> {
  try {
    const reg = await registration(); const sub = await reg?.pushManager.getSubscription();
    if (sub) { await post("/api/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
  } catch { /* already off */ }
  return pushState();
}

/** The kinds this device has switched off (the notify prefs' `kinds`, false) — a closed app is not woken for them. */
export const mutedKinds = (kinds: Record<string, boolean>) => Object.keys(kinds).filter((k) => kinds[k] === false).sort();

/** The device's "Alert me about" changed: tell the server which kinds to leave out (only when this device is subscribed). */
export async function pushSyncMuted(kinds: Record<string, boolean>) {
  try {
    if (!hasApi() || Notification.permission !== "granted") return;
    const reg = await registration(); const sub = await reg?.pushManager.getSubscription(); if (!sub) return;
    await post("/api/push/muted", { endpoint: sub.endpoint, muted: mutedKinds(kinds) });
  } catch { /* the next change sends it */ }
}

/** "Send a test" — a push to my own devices. */
export async function pushTest(): Promise<{ ok: boolean; devices: number; woken: number; limited?: boolean }> {
  try {
    const r = await post("/api/push/test", {});
    if (r.status === 429) return { ok: false, devices: 0, woken: 0, limited: true };
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; devices?: number; woken?: number };
    return { ok: !!j.ok, devices: j.devices ?? 0, woken: j.woken ?? 0 };
  } catch { return { ok: false, devices: 0, woken: 0 }; }
}

/** Chat: "this message / announcement was just sent" — the server checks it and pushes the recipient(s). Fire and forget. */
export async function pushEvent(kind: "chat" | "announce", id: string) {
  try {
    if (!(await pushConfig()).enabled) return;
    await post("/api/push/event", { kind, id });
  } catch { /* the message is already sent */ }
}
