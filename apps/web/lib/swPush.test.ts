import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

/**
 * public/sw.js runs in a browser worker, so it is loaded here into a sandbox with a stand-in `self` (2026-12-17, Web Push):
 * the push handler, the tap handler and the key-change handler are driven with fake events and the calls they make are read back.
 */
const code = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

type Item = { kind: string; title: string; body: string; url: string; tag: string };
function worker(o: { items?: Item[] | null; fails?: boolean; watching?: boolean; ua?: string; sub?: boolean; open?: { url: string; focus?: boolean }[] } = {}) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const shown: { title: string; opts: Record<string, unknown> }[] = [];
  const fetched: { url: string; init: Record<string, unknown> }[] = [];
  const opened: string[] = [], focused: string[] = [], navigated: string[] = [];
  const self = {
    addEventListener: (t: string, f: (e: unknown) => void) => { handlers[t] = f; },
    location: { origin: "https://app.dineflow.test" },
    navigator: { userAgent: o.ua ?? "Mozilla/5.0 (Linux; Android 14) Chrome/130" },
    skipWaiting: () => Promise.resolve(),
    registration: {
      navigationPreload: undefined,
      pushManager: { getSubscription: async () => (o.sub === false ? null : { endpoint: "https://fcm.googleapis.com/fcm/send/abc" }) },
      showNotification: async (title: string, opts: Record<string, unknown>) => { shown.push({ title, opts }); },
    },
    clients: {
      claim: () => Promise.resolve(),
      openWindow: async (u: string) => { opened.push(u); },
      matchAll: async () => (o.open ?? (o.watching ? [{ url: "https://app.dineflow.test/orders", visibilityState: "visible", focused: true }] : [])).map((c) => ({
        visibilityState: "visible", focused: false, ...c,
        focus: async () => { focused.push(c.url); }, navigate: async (u: string) => { navigated.push(u); },
      })),
    },
  };
  const sandbox = {
    self, caches: { open: async () => ({ put: async () => {}, match: async () => undefined }), keys: async () => [], delete: async () => true, match: async () => undefined },
    fetch: async (url: string, init: Record<string, unknown>) => {
      fetched.push({ url, init });
      if (o.fails) throw new Error("offline");
      return { ok: true, status: 200, json: async () => ({ ok: true, items: o.items === undefined ? [] : o.items }) };
    },
    URL, Response, AbortSignal, Promise, Map, JSON, setTimeout, clearTimeout, console, Date, Math, Set, Array, Object, RegExp, Error, location: self.location,
  };
  runInNewContext(code, sandbox);
  const fire = async (type: string, ev: Record<string, unknown> = {}) => {
    const waits: Promise<unknown>[] = [];
    handlers[type]({ ...ev, waitUntil: (p: Promise<unknown>) => { waits.push(p); } });
    await Promise.all(waits);
  };
  return { fire, shown, fetched, opened, focused, navigated, handlers };
}
const line = (kind: string, n: number, extra: Partial<Item> = {}): Item => ({ kind, title: `T${n}`, body: `b${n}`, url: `/chat?with=${n}`, tag: `${kind}:${n}`, ...extra });

describe("service worker — Web Push (v28, 2026-12-17)", () => {
  it("is the version after the last one, and listens for push, taps and a changed address", () => {
    expect(code).toMatch(/const V = "dineflow-v28"/);
    const w = worker();
    for (const t of ["push", "notificationclick", "pushsubscriptionchange", "install", "activate", "fetch"]) expect(typeof w.handlers[t]).toBe("function");
  });
  it("a push asks the app, as the signed-in person, for this device's lines and shows them oldest first", async () => {
    const w = worker({ items: [line("chat", 3), line("chat", 2), line("online", 1, { url: "/online-orders" })] });
    await w.fire("push");
    expect(w.fetched).toHaveLength(1);
    expect(w.fetched[0].url).toBe("/api/push/latest");
    expect(w.fetched[0].init.method).toBe("POST");
    expect(w.fetched[0].init.credentials).toBe("include");
    expect(JSON.parse(String(w.fetched[0].init.body))).toEqual({ endpoint: "https://fcm.googleapis.com/fcm/send/abc" });
    expect(w.shown.map((s) => s.title)).toEqual(["T1", "T2", "T3"]);   // the newest ends on top
    expect(w.shown[2].opts).toMatchObject({ body: "b3", tag: "chat:3", data: { url: "/chat?with=3" }, icon: "/icon-192.png", renotify: false });
    expect(w.shown[2].opts.vibrate).toEqual([200, 100, 200]);
  });
  it("an announcement and a security alert stay until touched; the rest do not", async () => {
    const w = worker({ items: [line("announce", 1), line("security", 2), line("booking", 3)] });
    await w.fire("push");
    const by = Object.fromEntries(w.shown.map((s) => [s.title, s.opts]));
    expect(by.T1.requireInteraction).toBe(true);
    expect(by.T2.requireInteraction).toBe(true);
    expect(by.T3.requireInteraction).toBeUndefined();
  });
  it("when the answer cannot be had, the generic line opens the app — a push always ends in something visible", async () => {
    for (const o of [{ fails: true }, { items: null }, { items: [] as Item[] }, { sub: false }]) {
      const w = worker(o);
      await w.fire("push");
      expect(w.shown).toHaveLength(1);
      expect(w.shown[0].title).toBe("DineFlow — something new");
      expect(w.shown[0].opts).toMatchObject({ data: { url: "/dashboard" }, tag: "df-generic" });
    }
  });
  it("with DineFlow open and in front, the page's own alert has told them: nothing is shown — but a test always is", async () => {
    const w = worker({ items: [line("chat", 1)], watching: true });
    await w.fire("push");
    expect(w.shown).toHaveLength(0);
    const t = worker({ items: [line("test", 1, { title: "DineFlow — test" })], watching: true });
    await t.fire("push");
    expect(t.shown.map((s) => s.title)).toEqual(["DineFlow — test"]);
  });
  it("on an iPhone or iPad a push that shows nothing counts against the site, so it always shows", async () => {
    const w = worker({ items: [line("chat", 1)], watching: true, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit Mobile/15E148" });
    await w.fire("push");
    expect(w.shown).toHaveLength(1);
  });
  it("a tap focuses a DineFlow window that is open and takes it to the line's screen", async () => {
    const w = worker({ open: [{ url: "https://elsewhere.example/x" }, { url: "https://app.dineflow.test/orders" }] });
    let closed = false;
    await w.fire("notificationclick", { notification: { close: () => { closed = true; }, data: { url: "/chat?with=7" } } });
    expect(closed).toBe(true);
    expect(w.focused).toEqual(["https://app.dineflow.test/orders"]);
    expect(w.navigated).toEqual(["https://app.dineflow.test/chat?with=7"]);
    expect(w.opened).toHaveLength(0);
  });
  it("with none open a tap opens one; an address that is not ours can only ever lead to the dashboard", async () => {
    const w = worker();
    await w.fire("notificationclick", { notification: { close() {}, data: { url: "/security" } } });
    expect(w.opened).toEqual(["https://app.dineflow.test/security"]);
    const x = worker();
    await x.fire("notificationclick", { notification: { close() {}, data: { url: "https://evil.example/phish" } } });
    expect(x.opened).toEqual(["https://app.dineflow.test/dashboard"]);
    const y = worker();
    await y.fire("notificationclick", { notification: { close() {}, data: undefined } });
    expect(y.opened).toEqual(["https://app.dineflow.test/dashboard"]);
  });
});
