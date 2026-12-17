"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, Send } from "lucide-react";
import { cn, Switch, useToast } from "@/components/ui";
import { mutedKinds, pushDisable, pushEnable, pushState, pushSyncMuted, pushTest, type PushState } from "@/lib/pushClient";

/**
 * "Notifications when the app is closed" (2026-12-17) — the switch for Web Push on THIS device. It sits in the device's
 * notification settings (Settings → Notifications, My profile → This device, the bell's Sound & alerts), under Background alerts.
 * Hidden altogether when this DineFlow has no VAPID keys. Switching on asks the browser for permission, subscribes and saves the
 * device; a device that switched a kind off in "Alert me about" is not woken for it (`kinds` → `muted`). "Send a test" pushes to
 * the person's own devices, so they can close the app and see it arrive.
 */
const WHY: Record<Exclude<PushState, "off-server" | "off" | "on">, string> = {
  unsupported: "This browser cannot show notifications when DineFlow is closed. Try Chrome, Edge or Firefox, or the DineFlow app.",
  "needs-install": "On iPhone and iPad, add DineFlow to the Home Screen first (Share → Add to Home Screen, iOS 16.4 or newer), then open it from there and switch this on.",
  blocked: "Blocked in the browser. Allow notifications for DineFlow in the browser's site settings, then come back here.",
};

export function PushSwitch({ kinds }: { kinds: Record<string, boolean> }) {
  const toast = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const muted = mutedKinds(kinds).join(",");
  const first = useRef(true);

  useEffect(() => { let live = true; void pushState().then((s) => { if (live) setState(s); }); return () => { live = false; }; }, []);
  // "Alert me about" changed on this device: tell the server which kinds to leave out (not on the first run — the state is read then)
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (state !== "on") return;
    const t = setTimeout(() => void pushSyncMuted(kinds), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [muted, state]);

  const flip = useCallback(async (want: boolean) => {
    setBusy(true); setNote(null);
    try {
      if (want) {
        const r = await pushEnable(muted ? muted.split(",") : []);
        setState(r.state);
        if (r.error) setNote(r.error); else if (r.state === "on") toast("Notifications are on for this device", "ok");
      } else {
        setState(await pushDisable());
        toast("Switched off for this device", "info");
      }
    } finally { setBusy(false); }
  }, [muted, toast]);

  const test = useCallback(async () => {
    setBusy(true); setNote(null);
    try {
      const r = await pushTest();
      setNote(r.limited ? "Wait a minute before another test."
        : !r.ok ? "The test could not be sent. Try again in a moment."
          : r.devices === 0 ? "No device of yours is switched on."
            : r.woken === 0 ? "Sent, but the phone's push service did not take it. Try again."
              : `Sent to ${r.woken} device${r.woken === 1 ? "" : "s"} — close the app and wait a few seconds.`);
    } finally { setBusy(false); }
  }, []);

  if (state === null || state === "off-server") return null;
  const can = state === "on" || state === "off";
  return (
    <div className="rounded-2xl border border-[var(--color-separator)] p-3.5 space-y-3" data-push-switch data-push-state={state}>
      <label className={cn("flex flex-wrap items-center gap-3", can && "cursor-pointer")}>
        <span className={cn("h-10 w-10 rounded-xl grid place-items-center shrink-0", state === "on" ? "bg-[var(--color-green-2)] text-[var(--color-green)]" : "bg-[var(--color-fill)] text-steel")}><BellRing size={18} aria-hidden /></span>
        <span className="flex-1 min-w-[12rem]">
          <span className="block text-sm font-semibold">Notifications when the app is closed</span>
          <span className="block text-xs text-steel">
            {can ? (state === "on" ? "On for this device — chat, new orders, bookings and security alerts reach it even when DineFlow is closed." : "Chat, new orders, bookings and security alerts reach this device even when DineFlow is closed.") : WHY[state as keyof typeof WHY]}
          </span>
        </span>
        {can && <span className={cn(busy && "opacity-60 pointer-events-none")}><Switch on={state === "on"} onChange={(v) => void flip(v)} name="Notifications when the app is closed" /></span>}
      </label>
      {state === "on" && (
        <button type="button" onClick={() => void test()} disabled={busy} data-push-test className="btn btn-gray w-full !h-12 inline-flex items-center justify-center gap-2 disabled:opacity-60"><Send size={15} aria-hidden /> Send a test</button>
      )}
      {note && <p className="text-xs text-steel" role="status" data-push-note>{note}</p>}
    </div>
  );
}
