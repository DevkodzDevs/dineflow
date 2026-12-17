"use client";
import { useEffect, useState } from "react";
import { getClient } from "@/lib/supabase/lazy";
import { asTables, type TableRow } from "@/lib/corner/tables";

/** How often the lobby asks who is waiting. A cheap indexed call (`corner_match_list`, 0236), so every 15 s is plenty. */
export const WAITING_POLL_MS = 15000;

async function listTables(): Promise<unknown> {
  const c = await getClient();
  const { data, error } = await c.rpc("corner_match_list");
  if (error) throw new Error(error.message);
  return data;
}

/**
 * The first colleague waiting for a Carrom match — the lobby's "X wants a match" badge (look, T4) — or null.
 *
 * Asks `corner_match_list()` once when `enabled` turns on and then every 15 s, but only while the tab is visible and the phone is online; coming back to the tab
 * asks at once. `enabled` is the caller's whole rule: the games are open, Carrom is on, the phone is online and no game frame is open —
 * so when it is false nothing is requested and the badge is gone. Your own table is skipped (`mine`); a failed call hides the badge.
 * The list is the server's: tables of the last 10 minutes whose host is still in a round.
 */
export function useWaitingTables(enabled: boolean): TableRow | null {
  const [waiting, setWaiting] = useState<TableRow | null>(null);
  useEffect(() => {
    if (!enabled) { setWaiting(null); return; }
    let alive = true;
    let inflight = false;
    const ask = async () => {
      if (inflight || document.visibilityState === "hidden" || navigator.onLine === false) return;
      inflight = true;
      try {
        const rows = asTables(await listTables());
        if (alive) setWaiting(rows.find((t) => !t.mine) ?? null);
      } catch {
        if (alive) setWaiting(null);
      } finally { inflight = false; }
    };
    void ask();
    const id = setInterval(() => void ask(), WAITING_POLL_MS);
    const seen = () => { if (document.visibilityState === "visible") void ask(); };
    document.addEventListener("visibilitychange", seen);
    return () => { alive = false; clearInterval(id); document.removeEventListener("visibilitychange", seen); };
  }, [enabled]);
  return enabled ? waiting : null;
}
