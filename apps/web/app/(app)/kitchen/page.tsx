import { createClient } from "@/lib/supabase/server";
import { readBoard } from "@/lib/board";
import { requireSession } from "@/lib/auth";
import type { BoardNext } from "@/lib/nextUp";
import { KitchenClient, type Needs, type Bumped } from "./KitchenClient";
export const metadata = { title: "Kitchen" };
export const dynamic = "force-dynamic";

export default async function KitchenPage() {
  const s = await createClient();
  /**
   * The board shows the last day's service, not everything ever left open. Reading the three live
   * statuses with no time bound meant a ticket nobody marked ready was fetched and rendered for the
   * rest of the property's life, and the board grew heavier every week. Anything older is counted
   * rather than dropped, so the screen can say so instead of silently losing it.
   */
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const recent = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  /* The session goes in the same breath as the board's own rows. None of these queries needs it —
     the database scopes every one of them to the caller regardless — so awaiting it first only put
     a second round trip in front of the screen that is reloaded most often in the building. */
  /* The board comes back from one request (kitchen_board, 0216): the live tickets — each line with the station that
     makes it, the dish's own else its category's; the channel order a ticket came from (0163); who is cooking it (0113),
     as `cook` — what the board still needs, the stale count, and the recall strip (served in the last half hour, newest
     first). Five requests were five of the live API's ten connections, on the screen re-read most often in the
     building (2026-12-08: 18 statements per open, measured on live). */
  const [session, board] = await Promise.all([
    requireSession(),
    readBoard("kitchen_board", () => s.rpc("kitchen_board", { p_since: since, p_recent: recent })),   // a failed read is an error, not an empty kitchen (lib/board.ts)
  ]);
  const { kots: withCook, needs, stale, bumped, next } = (board ?? {}) as { kots?: unknown[]; needs?: unknown; stale?: number; bumped?: unknown[]; next?: BoardNext };
  const r = session.restaurant;
  return (
    <KitchenClient initial={(withCook ?? []) as never} needs={(needs ?? {}) as Needs} stale={(stale as number) ?? 0} bumped={(bumped ?? []) as never as Bumped[]}
      stations={r.kds_stations ?? []} warnAt={r.kds_warn_minutes ?? 10} lateAt={r.kds_target_minutes ?? 15} at={Date.now()} next={next ?? null} />
  );
}
