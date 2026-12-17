import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * A live Carrom match's line (0236): a Realtime Broadcast on the match's PRIVATE topic ('crn:' + 32 hex). Only the database
 * sends on it, from its definer functions (`realtime.send`): `join` (the guest sat down), `shot` (one shot, as `corner_match_shot`
 * stored it), `end` (the match closed). `realtime.messages` lets only the match's two players read the topic, and has no insert
 * policy, so a browser cannot send on it.
 *
 * The line only makes things fast. Everything on it is also in `corner_match_get`, which the screen polls every 2 seconds, so a
 * line that never joins, or drops, costs speed and nothing else. Client-only: no top-level Supabase import here.
 */
export type MatchEvent = "join" | "shot" | "end";

export function joinMatchLine(
  client: SupabaseClient,
  topic: string,
  onEvent: (event: MatchEvent, payload: Record<string, unknown>) => void,
  onStatus?: (joined: boolean) => void,
): () => void {
  let left = false;
  const ch = client.channel(topic, { config: { private: true, broadcast: { self: false } } });
  for (const ev of ["join", "shot", "end"] as const) {
    ch.on("broadcast", { event: ev }, (m: { payload?: Record<string, unknown> }) => { if (!left) onEvent(ev, m.payload ?? {}); });
  }
  // the token must be set before the join: realtime-js sends one only when it has it
  void client.realtime.setAuth().catch(() => null).then(() => {
    if (left) return;
    ch.subscribe((status) => { if (!left) onStatus?.(status === "SUBSCRIBED"); });
  });
  return () => { left = true; onStatus?.(false); void client.removeChannel(ch).catch(() => null); };
}
