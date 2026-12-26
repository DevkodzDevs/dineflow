"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { getClient } from "@/lib/supabase/lazy";
import { calmRefresher } from "@/lib/liveRefresh";
import { isOnline } from "@/lib/offline/sync";
import { liveFilter } from "@/lib/liveScope";
import { useLiveScope } from "@/components/shell/LiveScope";
import { JOIN_GRACE_MS, timerShouldRefresh } from "@/lib/liveTimer";
import { onReturn } from "@/lib/resume";
/**
 * Subscribe to table changes and refresh the screen — but coalesce bursts.
 * A busy kitchen fires dozens of events a second; we refresh at most every 2 s, only when the tab is visible, and
 * never over the answer of an action this screen just sent (lib/liveRefresh.ts) — so a tap's result is never thrown
 * away for a second render, and scrolling and typing never stutter.
 */
export function useLive(tables: string[], every = 60000) {
  const router = useRouter();
  const rid = useLiveScope();   // only this property's rows are asked for (lib/liveScope.ts)
  useEffect(() => {
    /**
     * A refresh is a whole server render — session, page queries, HTML — so two of them back to back
     * cost more than the events that asked for them. The 400 ms window coalesces a burst, and the
     * 2 s floor keeps a kitchen that never stops writing from queueing one render after another:
     * a busy service fires on several of these tables at once, and the screen only has to be right,
     * not instantaneous. The tab-focus refresh and the timer (a net while the socket is joined) still catch anything missed.
     */
    /* Not with no line (2026-11-27, offline199): a refresh that cannot reach the server makes Next fall back to a whole-page
       load, so a live screen left open offline reloaded itself from the device's copy every minute — and took whatever was
       half-typed with it. The `online` event (and the tab coming back) refreshes it as soon as the line returns. */
    /* 2026-12-03 (the owner: "lag, hang, jerk"): the timer used to refresh on every tick — the kitchen every 15 s, Orders
       every 30 s, the dashboard every 60 s — on every open device, all day, whether or not anything had changed. Each is a
       whole server render (session, the page's queries) and, on a phone, a whole re-render of the screen. Every watched
       table is in the realtime publication (checked 2026-12-03), so while the socket is joined each change already arrives
       as an event; the timer is now only the net: it refreshes on its tick when the socket is not joined (joining, dropped,
       refused), and otherwise only if nothing has refreshed for SAFETY_MS — which still catches a hard delete (a filtered
       binding never hears DELETE: a room or dining table removed in settings) and anything else the socket missed. A join
       that comes late, or a re-join after a drop, refreshes once to catch up. The tab coming back still refreshes. */
    let lastAt = Date.now(), joined = false;
    const r = calmRefresher(() => { lastAt = Date.now(); if (isOnline()) router.refresh(); }, 2000);
    const back = () => r.now();
    addEventListener("online", back);

    /* The socket is opened just after the screen paints rather than as part of loading it: the
       realtime client is the single heaviest thing the browser would otherwise have to parse before
       showing anything. The timer below covers the gap, so the screen is never stale while it
       arrives, and a screen closed in that moment tears the subscription down on arrival. */
    let sb: SupabaseClient | null = null, ch: RealtimeChannel | null = null, gone = false;
    void (async () => {
      const c = await getClient();
      // the socket must carry the signed-in token before it joins: joined first, it joined as anon, the server answered
      // every change with "401 Unauthorized" or not at all, and the screen only caught up on its timer (0116)
      try { const { data } = await c.auth.getSession(); if (data.session) c.realtime.setAuth(data.session.access_token); } catch { /* the timer still covers it */ }
      if (gone) return;
      sb = c; ch = c.channel(`live-${tables.join("-")}`);
      tables.forEach((table) => ch!.on("postgres_changes", { event: "*", schema: "public", table, ...liveFilter(table, rid) }, r.bump));
      ch.subscribe((status) => {
        const was = joined; joined = status === "SUBSCRIBED";
        if (joined && !was && Date.now() - lastAt > JOIN_GRACE_MS) r.bump();
      });
    })();

    let lastTick = Date.now();
    const iv = setInterval(() => {
      if (Date.now() - lastTick > every * 1.5) { lastTick = Date.now(); return; }   // the timer slept with the device: the return above has it
      lastTick = Date.now();
      if (timerShouldRefresh({ visible: document.visibilityState === "visible", joined, sinceLast: Date.now() - lastAt })) r.now();
    }, every);
    /* the tab coming back: once, a moment after it has painted (lib/resume.ts) — the overdue timer and a re-joining socket
       fire in the same instant on an iPad, and used to make it two or three whole renders (2026-12-25) */
    const offReturn = onReturn(() => { if (Date.now() - lastAt > 1500) r.now(); }, "screen");
    return () => {
      gone = true;
      if (sb && ch) sb.removeChannel(ch);
      clearInterval(iv); offReturn(); removeEventListener("online", back); r.stop();
    };
  }, [router, tables.join("-"), every, rid]); // eslint-disable-line react-hooks/exhaustive-deps
}
