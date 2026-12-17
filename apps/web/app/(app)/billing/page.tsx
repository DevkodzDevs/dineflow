import { createClient } from "@/lib/supabase/server";
import { readBoard } from "@/lib/board";
import { requireSession } from "@/lib/auth";
import { PageHeader } from "@/components/shell/PageHeader";
import { todayIST } from "@/lib/format";
import { DayClose } from "./DayClose";
import { BillingBoard, type OpenOrder, type TodayBill } from "./BillingBoard";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { manualAllowed } from "@/lib/manualBilling";

export const metadata = { title: "Billing" };
export const dynamic = "force-dynamic";

/**
 * The counter (redrawn 2026-10-24, the owner: "pro-level billing — smart options, an ultra-modern design, and the name of who
 * billed, from the login"). page.tsx fetches; BillingBoard.tsx draws and filters. Who is at the counter is the signed-in
 * person; who billed each bill is bills.created_by and who took each payment payments.received_by (0139), both named from
 * the property's own people.
 */
export default async function BillingPage() {
  const s = await createClient();
  const today = todayIST();
  /* The counter comes back from one request (billing_board, 0217) — the open orders with their table and lines, today's
     bills with their order and payments, the last day close, the property's people — and in the same breath as the
     session, not after it. Four requests after the session were two round trips and four of the live API's ten
     connections (2026-12-08: 15 statements per open, measured on live). */
  const [session, board] = await Promise.all([
    requireSession(),
    readBoard("billing_board", () => s.rpc("billing_board", { p_from: `${today}T00:00:00+05:30` })),   // a failed read is an error, not an empty counter (lib/board.ts)
  ]);
  const { open, bills, closes, people } = (board ?? {}) as { open?: unknown[]; bills?: unknown[]; closes?: { business_date: string }[]; people?: { id: string; full_name: string }[] };
  const names = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name]));
  return (
    <>
      <PageHeader eyebrow="Cash & counter" title="Billing" actions={<div className="flex flex-wrap items-center gap-2">
        {/* 0198: with the owner's switch on, a bill typed by hand (F6) */}
        {manualAllowed(session.restaurant as { manual_billing?: boolean }, session.profile.role) && <Link href="/billing/manual" className="btn btn-gray inline-flex items-center gap-1.5" data-manual-open><PenLine size={16} aria-hidden /> Manual bill <span className="hidden md:inline-flex"><kbd className="kbd">F6</kbd></span></Link>}
        <DayClose today={today} lastClosed={closes?.[0]?.business_date ?? null} />
      </div>} />
      <BillingBoard open={(open ?? []) as unknown as OpenOrder[]} bills={(bills ?? []) as unknown as TodayBill[]} names={names} cashier={session.profile.full_name} me={session.userId} />
    </>
  );
}
