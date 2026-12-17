import { afterEach, describe, expect, it, vi } from "vitest";
import { __resetWorkSignal, emitWork, lastWork, onWork } from "./workSignal";

afterEach(() => {
  __resetWorkSignal();
  vi.unstubAllGlobals();
});

describe("workSignal", () => {
  it("tells every listener, with the kind and the time", () => {
    const a = vi.fn(), b = vi.fn();
    onWork(a); onWork(b);
    emitWork("kot", 1000);
    expect(a).toHaveBeenCalledWith({ kind: "kot", at: 1000 });
    expect(b).toHaveBeenCalledWith({ kind: "kot", at: 1000 });
  });

  it("stamps the time itself when none is given", () => {
    const cb = vi.fn();
    onWork(cb);
    const before = Date.now();
    emitWork("online");
    const w = cb.mock.calls[0][0];
    expect(w.kind).toBe("online");
    expect(w.at).toBeGreaterThanOrEqual(before);
  });

  it("stops telling a listener that unsubscribed", () => {
    const cb = vi.fn();
    const off = onWork(cb);
    emitWork("call", 1);
    off();
    emitWork("call", 2);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("keeps the last piece of work, and none before any", () => {
    expect(lastWork()).toBeNull();
    emitWork("ready", 5);
    emitWork("kot", 9);
    expect(lastWork()).toEqual({ kind: "kot", at: 9 });
  });

  it("one throwing listener does not stop the next", () => {
    const bad = vi.fn(() => { throw new Error("boom"); });
    const good = vi.fn();
    onWork(bad); onWork(good);
    emitWork("kot", 1);
    expect(good).toHaveBeenCalledTimes(1);
  });

  it("is mirrored to other tabs over BroadcastChannel('df-work') and hears them", () => {
    const made: { name: string; sent: unknown[]; onmessage: ((e: { data: unknown }) => void) | null; close: () => void }[] = [];
    class FakeChannel {
      name: string; sent: unknown[] = []; onmessage: ((e: { data: unknown }) => void) | null = null;
      constructor(name: string) { this.name = name; made.push(this); }
      postMessage(m: unknown) { this.sent.push(m); }
      close() { /* nothing */ }
    }
    vi.stubGlobal("BroadcastChannel", FakeChannel);
    __resetWorkSignal();

    const cb = vi.fn();
    onWork(cb);
    expect(made).toHaveLength(1);
    expect(made[0].name).toBe("df-work");

    emitWork("kot", 42);
    expect(made[0].sent).toEqual([{ kind: "kot", at: 42 }]);

    // another tab's event arrives: listeners hear it, and it is not sent back out (no echo loop)
    made[0].onmessage?.({ data: { kind: "online", at: 77 } });
    expect(cb).toHaveBeenLastCalledWith({ kind: "online", at: 77 });
    expect(lastWork()).toEqual({ kind: "online", at: 77 });
    expect(made[0].sent).toHaveLength(1);

    // rubbish on the channel is ignored
    made[0].onmessage?.({ data: { kind: "chat", at: 1 } });
    made[0].onmessage?.({ data: null });
    expect(cb).toHaveBeenCalledTimes(2);
  });

  it("works with no BroadcastChannel at all", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    __resetWorkSignal();
    const cb = vi.fn();
    onWork(cb);
    expect(() => emitWork("call", 3)).not.toThrow();
    expect(cb).toHaveBeenCalledWith({ kind: "call", at: 3 });
  });
});
