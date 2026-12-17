import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { modulesFor, landingFor } from "@dineflow/shared";
import { seesFresh, deptOf } from "@/components/shell/sections";
import { PageHeader } from "@/components/shell/PageHeader";
import { Empty } from "@/components/ui";
import { asBoard, cornerMissing, CORNER_NEEDS_DB } from "@/lib/corner";
import { CornerClient, type CornerTab } from "./CornerClient";
export const metadata = { title: "Staff corner" };
export const dynamic = "force-dynamic";

/**
 * The Staff corner (0233, the add-on `corner`): a team scoreboard, short break games and music for every signed-in job. One call —
 * `corner_board()` — answers who the person is, the settings, whether the games are open now and the person's best scores. T1 is the
 * foundation: the screen, the add-on, the settings; the scoreboard, the music and the games arrive in the tasks after it. The screen
 * still opens while the database lacks 0233 (the code ships first): it says so instead of failing.
 */
export default async function CornerPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await requireSession();
  const role = session.profile.role;
  const dept = deptOf(role, session.profile.department ?? null, session.profile.position ?? null);
  if (!seesFresh("corner", role, dept, session.features)) {
    const mods = modulesFor(session.restaurant.property_type, role, session.restaurant.enabled_modules ?? null, session.profile.allowed_modules ?? null);
    redirect(`/${landingFor(role, mods, session.profile.position ?? null)}?locked=corner`);
  }
  const { tab } = await searchParams;
  const s = await createClient();
  const { data, error } = await s.rpc("corner_board");
  const board = error ? null : asBoard(data);

  const header = <PageHeader eyebrow="Break time" title="Staff corner" sub="The team's scores, a game in your break, and some music" />;
  if (error || !board) {
    const needsDb = cornerMissing(error);
    return (
      <>
        {header}
        <Empty icon="inbox" title={needsDb ? "The Staff corner needs a database update" : "The Staff corner did not load"}
          hint={needsDb ? `${CORNER_NEEDS_DB} The scoreboard appears here once it is.` : error?.message || "The answer did not read. Try again in a moment."} />
      </>
    );
  }

  // the setup tab is the owner's; anyone else who asks for it lands on the board
  const initialTab: CornerTab = tab === "games" ? "games" : tab === "music" ? "music" : tab === "setup" && board.me.can_setup ? "setup" : "board";
  return (
    <>
      {header}
      <CornerClient board={board} initialTab={initialTab} />
    </>
  );
}
