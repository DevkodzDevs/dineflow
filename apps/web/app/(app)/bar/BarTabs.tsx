"use client";
import Link from "next/link";
import { Beer, Plus, Receipt } from "lucide-react";
import { Card, Empty } from "@/components/ui";
import { formatINR } from "@dineflow/shared";
import { fmtTime } from "@/lib/format";

/** One open bar tab (page.tsx works out the numbers): `phone` is null for anyone who may not see it. */
export type TabRow = { id: string; order_no: number; name: string; phone: string | null; opened_at: string; drinks: number; amount: number; billed: boolean;
  /** 0238: what was already taken on the tab's bill, and what is still to pay */
  paid?: number; left?: number };

/**
 * Tabs: the guests who sit at the bar with no table. A tab is an open dine-in order with no table and the guest's name (nothing new in
 * the database). The bartender opens one and adds drinks; the bar manager or a cashier bills it — `canBill` is who may follow to the bill.
 */
export function BarTabs({ tabs, canBill, failed }: { tabs: TabRow[]; canBill: boolean; failed: boolean }) {
  return (
    <div className="space-y-5" data-bar-tabs>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/orders/new?tab=1" className="btn btn-filled min-h-11 inline-flex items-center gap-2" data-tab-open><Plus size={16} aria-hidden /> Open a tab</Link>
        <span className="footnote min-w-0">A guest at the counter, under their name. The bar manager or a cashier takes the money.</span>
      </div>
      {failed && <div role="alert" className="rounded-xl px-4 py-2.5 text-sm bg-[var(--color-red-2)] text-[var(--color-red)]">The tabs could not be read just now. Try again in a moment.</div>}
      {tabs.length === 0 && !failed ? (
        <Empty icon="orders" title="No open tabs" hint="Open a tab when a guest sits at the bar." />
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3 md:gap-4">
          {tabs.map((t) => (
            <li key={t.id} className="min-w-0 flex" data-tab-card={t.id}>
              <Card className="flex-1 min-w-0 flex flex-col gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span aria-hidden className="grid place-items-center h-10 w-10 shrink-0 rounded-full bg-[var(--color-fill)] text-[var(--color-label-2)]"><Beer size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-xl leading-tight truncate" title={t.name}>{t.name}</div>
                    <div className="text-[13px] text-[var(--color-label-2)] truncate">
                      #{t.order_no} · opened {fmtTime(t.opened_at)}{t.phone ? ` · ${t.phone}` : ""}
                    </div>
                  </div>
                </div>
                <div className="flex items-end justify-between gap-3 min-w-0">
                  <span className="text-[13px] font-semibold text-[var(--color-label-2)] num">{t.drinks} {t.drinks === 1 ? "drink" : "drinks"}</span>
                  <span className="font-display num text-[22px] leading-none truncate" title="Before tax">{formatINR(t.amount)}</span>
                </div>
                {t.billed && <div className="rounded-xl px-3 py-2 text-[13px] font-semibold bg-[var(--color-orange-2)] text-[var(--color-orange)]" data-tab-billed>{Number(t.paid ?? 0) > 0 ? <>Part paid <span className="num">{formatINR(Number(t.paid))}</span> · balance <span className="num">{formatINR(Number(t.left ?? 0))}</span></> : "Bill made — unpaid"}</div>}
                <div className="mt-auto flex flex-wrap gap-2 min-w-0">
                  {!t.billed && <Link href={`/orders/new?add=${t.id}`} className="btn btn-gray min-h-11 inline-flex items-center gap-1.5 flex-1 justify-center" data-tab-add><Plus size={15} aria-hidden /> Add drinks</Link>}
                  {canBill && <Link href={`/orders/${t.id}`} className="btn btn-filled min-h-11 inline-flex items-center gap-1.5 flex-1 justify-center" data-tab-bill><Receipt size={15} aria-hidden /> Bill</Link>}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <p className="footnote">Amounts are before tax: GST on food and VAT on liquor are added when the bill is made.</p>
    </div>
  );
}
