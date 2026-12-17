/**
 * "New work came in" — the one small signal the Staff corner's games listen to (T4).
 *
 * `Notifier.tsx` calls `emitWork(kind)` the moment a kitchen ticket, a ready order, a table's call or an online order is
 * announced to this device (before the per-device mute check, so a muted phone still locks the games). A game round
 * that is playing hears it through `onWork` and locks. Module-scope pub/sub, mirrored to the other tabs of the same
 * browser over a BroadcastChannel("df-work") where there is one — the Notifier lives in one tab, the game may be in another.
 *
 * Pure of React. Safe on the server (no channel is opened there, nothing is emitted).
 */
import type { LockKind } from "@/lib/corner";

export type Work = { kind: LockKind; at: number };
type Listener = (w: Work) => void;

const KINDS: readonly string[] = ["kot", "ready", "call", "online"];
const isWork = (v: unknown): v is Work => {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return typeof o.kind === "string" && KINDS.includes(o.kind) && typeof o.at === "number" && Number.isFinite(o.at);
};

let listeners = new Set<Listener>();
let last: Work | null = null;
let channel: BroadcastChannel | null = null;
let channelTried = false;

function deliver(w: Work) {
  last = w;
  for (const cb of [...listeners]) {
    try { cb(w); } catch { /* one listener must not stop the rest */ }
  }
}

function chan(): BroadcastChannel | null {
  if (channelTried) return channel;
  channelTried = true;
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    channel = new BroadcastChannel("df-work");
    channel.onmessage = (e: MessageEvent) => { if (isWork(e.data)) deliver({ kind: e.data.kind, at: e.data.at }); };
  } catch { channel = null; }
  return channel;
}

/** A piece of new work reached this person at `at` (ms since the epoch). */
export function emitWork(kind: LockKind, at: number = Date.now()): void {
  const w: Work = { kind, at };
  deliver(w);
  try { chan()?.postMessage(w); } catch { /* a closed channel: this tab still heard it */ }
}

/** Hear every piece of new work, from this tab and from the other tabs. Returns the unsubscribe. */
export function onWork(cb: Listener): () => void {
  chan();   // open the channel on the first listener, so a tab that only listens still hears the others
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/** The latest piece of new work this browser heard, or null. */
export function lastWork(): Work | null {
  return last;
}

/** Tests only: forget every listener, the last event and the channel. */
export function __resetWorkSignal(): void {
  listeners = new Set();
  last = null;
  try { channel?.close(); } catch { /* ignore */ }
  channel = null;
  channelTried = false;
}
