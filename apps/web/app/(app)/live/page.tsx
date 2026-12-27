import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireSession, featureOn } from "@/lib/auth";
import { PageHeader } from "@/components/shell/PageHeader";
import { holdDue } from "@/lib/holdDue";
import { mergedTables, type MergedRow } from "@/lib/merged";
import type { BookedRow, QueuedRow } from "@/lib/floor";
import type { Order, Table } from "@/lib/live";
import { LiveClient, type Board } from "./LiveClient";
export const metadata = { title: "Live" };
export const dynamic = "force-dynamic";

/** Live (0259, the add-on `live`): the owner's and managers' one picture. Two reads side by side: the floor exactly as Orders reads it
 *  (orders_floor) and everything else in one (live_board). */
export default async function LivePage() {
  const s = await createClient(); const held = holdDue(s);
  const [session, floor, board] = await Promise.all([requireSession(), s.rpc("orders_floor"), s.rpc("live_board")]);
  if (!["owner", "manager"].includes(session.profile.role) || !featureOn(session, "live")) redirect("/dashboard?locked=live");
  if (floor.error || board.error) throw new Error((floor.error ?? board.error)!.message);
  const f = floor.data as { tables: Table[]; orders: Order[]; cleans: { table_id: string }[]; booked: BookedRow[]; queued: QueuedRow[]; merged_from: MergedRow[] };
  await held;
  return (
    <>
      <PageHeader eyebrow="Right now" title="Live" sub="The whole place, one picture" />
      <LiveClient at={Date.now()} board={board.data as Board} merged={mergedTables(f.merged_from, f.orders)}
        floor={{ tables: f.tables, orders: f.orders.map((o) => ({ id: o.id, order_no: o.order_no, type: o.type, table_id: o.table_id, created_at: o.created_at, bills: o.bills, order_items: (o.order_items ?? []).map((i) => ({ status: i.status, created_at: i.created_at })) })), cleans: f.cleans.map((c) => ({ table_id: c.table_id })), booked: f.booked, queued: f.queued }} />
    </>
  );
}
