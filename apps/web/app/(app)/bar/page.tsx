import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { modulesFor, landingFor, DEFAULT_BAR_MEASURES, asHappyHour, seesBarGap, seesBarMoney, balanceDue, paidSoFar, type BarMeasure } from "@dineflow/shared";
import { seesFresh, deptOf } from "@/components/shell/sections";
import { PageHeader } from "@/components/shell/PageHeader";
import { BarClient, type Bottle } from "./BarClient";
import type { TabRow } from "./BarTabs";
export const metadata = { title: "Bar" };
export const dynamic = "force-dynamic";

/**
 * The Bar (0222, the add-on `bar`): what is on the bar's shelf, and — for the owner and managers — its setup (VAT, the pour
 * sizes, a new brand). Everything here reads and writes the tables 0220/0221 made; the screen still opens while the database
 * lacks them (0222 is applied after the code): the stock list says so, and the setup falls back to the default pour sizes.
 */
export default async function BarPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await requireSession();
  const role = session.profile.role;
  const dept = deptOf(role, session.profile.department ?? null, session.profile.position ?? null);
  if (!seesFresh("bar", role, dept, session.features)) {
    const mods = modulesFor(session.restaurant.property_type, role, session.restaurant.enabled_modules ?? null, session.profile.allowed_modules ?? null);
    redirect(`/${landingFor(role, mods, session.profile.position ?? null)}?locked=bar`);
  }
  const rid = session.restaurant.id;
  const canSetup = role === "owner" || role === "manager";
  const owner = role === "owner";
  // the owner, a manager or the bar manager see the gap, the register and the shelf's quantity; everyone else counts blind
  const seesGap = seesBarGap(role, session.profile.position ?? null);
  // the tabs' phone numbers and the Bill button are for the people who take the money: owner, manager, cashier, bar manager
  const seesMoney = seesBarMoney(role, session.profile.position ?? null);
  const { tab } = await searchParams;
  const s = await createClient();

  // every liquor bottle of this property — a pantry line with a kind (0220). Where the stock lives: ingredients.current_stock, in ml,
  // kept by the ledger's trigger — the Pantry reads the same column. Before 0220 the filter's column is missing: the read fails, the list is empty.
  const [bottlesRead, measuresRead, tinRead, tabsRead] = await Promise.all([
    s.from("ingredients").select("id, name, brand, unit, pack_qty, pack_cost, cost_per_unit, current_stock, liquor_kind")
      .eq("restaurant_id", rid).eq("is_active", true).not("liquor_kind", "is", null).order("name"),
    // 0222's column — absent until applied
    canSetup ? s.from("restaurants").select("bar_measures").eq("id", rid).maybeSingle() : Promise.resolve(null),
    // the TIN is the owner's alone (0221): asked for nobody else, or the whole query fails
    owner ? s.from("restaurants").select("bar_vat_tin").eq("id", rid).maybeSingle() : Promise.resolve(null),
    // bar tabs (T5): open dine-in orders with no table, newest first — with their lines (a cancelled line is not counted) and their bills
    s.from("orders").select("id, order_no, customer_name, customer_phone, created_at, order_items(qty, price_snapshot, status), bills(status, total, payments(amount))")
      .eq("restaurant_id", rid).eq("type", "dine_in").is("table_id", null).eq("status", "open").order("created_at", { ascending: false }).limit(200),
  ]);
  type TabOrder = { id: string; order_no: number; customer_name: string | null; customer_phone: string | null; created_at: string; order_items: { qty: number; price_snapshot: number | string; status: string }[] | null; bills: { status: string; total?: number; payments?: { amount: number }[] | null }[] | null };
  const tabs: TabRow[] = ((tabsRead.error ? [] : tabsRead.data ?? []) as unknown as TabOrder[]).map((o) => {
    const lines = (o.order_items ?? []).filter((i) => i.status !== "cancelled");
    const out = (o.bills ?? []).find((b) => b.status === "unpaid");   // 0238: its bill may be part-paid
    return {
      id: o.id, order_no: o.order_no, name: o.customer_name?.trim() || "Guest", phone: seesMoney ? o.customer_phone : null, opened_at: o.created_at,
      drinks: lines.reduce((n, i) => n + Number(i.qty), 0),
      amount: Math.round(lines.reduce((n, i) => n + Number(i.qty) * Number(i.price_snapshot), 0) * 100) / 100,
      billed: !!out,
      paid: paidSoFar(out?.payments), left: out ? balanceDue(out.total ?? 0, out.payments) : 0,
    };
  });
  const needsDb = !!bottlesRead.error;
  // blind: a person who may not see the gap never receives the shelf quantity at all (not merely hidden on the screen)
  const bottles = (needsDb ? [] : (bottlesRead.data ?? [])).map((b) => (seesGap ? b : { ...b, current_stock: 0 })) as Bottle[];

  const saved = measuresRead && !measuresRead.error ? (measuresRead.data as { bar_measures?: BarMeasure[] | null } | null)?.bar_measures : null;
  const measures = Array.isArray(saved) && saved.length ? saved : DEFAULT_BAR_MEASURES;
  const vatReady = "bar_vat_rate" in session.restaurant;
  // 0224: the happy hour rides in the session bundle with the rest of the property row (the column is absent until 0224 is applied)
  const happyReady = "bar_happy_hour" in session.restaurant;
  const happy = happyReady ? asHappyHour(session.restaurant.bar_happy_hour) : null;
  const tin = tinRead && !tinRead.error ? ((tinRead.data as { bar_vat_tin?: string | null } | null)?.bar_vat_tin ?? "") : null;

  return (
    <>
      <PageHeader eyebrow="Bottles & pegs" title="Bar" sub="What is on the shelf, the closing count, and how the bar is set up" />
      <BarClient
        bottles={bottles} needsDb={needsDb} canSetup={canSetup} owner={owner} showCost={canSetup}
        seesGap={seesGap} tabs={tabs} canBill={seesMoney} tabsFailed={!!tabsRead.error}
        initialTab={tab === "setup" && canSetup ? "setup" : tab === "tabs" ? "tabs" : tab === "count" ? "count" : tab === "register" && seesGap ? "register" : "stock"}
        setup={canSetup ? { measures, measuresSaved: Array.isArray(saved) && saved.length > 0, measuresReady: !!measuresRead && !measuresRead.error, vatReady, happy, happyReady, vat: vatReady ? Number(session.restaurant.bar_vat_rate ?? 0) : 0, tin } : null} />
    </>
  );
}
