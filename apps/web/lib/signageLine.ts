import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * One TV's line (0229): a Realtime Broadcast on the TV's PRIVATE topic ('sgn:' + 32 hex). The database sends on it from
 * its definer functions (realtime.send) — `remote` (the remote's state), `now` (what the TV says it plays), `feed` (ask
 * the feed again now). Clients only listen: realtime.messages has a select policy for 'sgn:' topics and no insert policy,
 * so a send from a browser is refused. Used by the TV (anon client) and the Remote (the signed-in client).
 *
 * The line only makes things fast. Every state it carries is also in the database and in the TV's feed, so a line that
 * never joins, or drops, costs speed and nothing else. Client-only: no top-level Supabase import here.
 */
export type LineHandlers = Partial<Record<"remote" | "now" | "feed", (payload: Record<string, unknown>) => void>>;

export function joinLine(
  client: SupabaseClient,
  topic: string,
  isPrivate: boolean,
  handlers: LineHandlers,
  onStatus?: (joined: boolean) => void,
): () => void {
  let left = false;
  const ch = client.channel(topic, { config: { private: isPrivate, broadcast: { self: false } } });
  for (const ev of ["remote", "now", "feed"] as const) {
    const h = handlers[ev];
    if (h) ch.on("broadcast", { event: ev }, (m: { payload?: Record<string, unknown> }) => { if (!left) h(m.payload ?? {}); });
  }
  // the token must be set before the join: realtime-js only sends one when it has it (the anon key for a TV)
  void client.realtime.setAuth().catch(() => null).then(() => {
    if (left) return;
    ch.subscribe((status) => { if (!left) onStatus?.(status === "SUBSCRIBED"); });
  });
  return () => { left = true; onStatus?.(false); void client.removeChannel(ch).catch(() => null); };
}
