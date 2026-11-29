import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { PageHeader } from "@/components/shell/PageHeader";
import { manualAllowed } from "@/lib/manualBilling";
import { ManualBillClient } from "./ManualBillClient";

export const metadata = { title: "Manual bill" };
export const dynamic = "force-dynamic";

/**
 * Manual bill (0198, the owner 2026-11-27: "a small hotel needs to bill by hand"). Items and prices typed at the counter,
 * no menu and no kitchen — `manual_order`, then the ordinary bill page raises, takes payment and prints. Offered only with
 * the owner's switch on (Settings → Tax & billing) and to the owner, a manager or a cashier; the database checks both again.
 */
export default async function ManualBillPage() {
  const session = await requireSession();
  const r = session.restaurant as { manual_billing?: boolean; gst_rate?: number; gstin?: string | null; service_charge_pct?: number };
  const role = session.profile.role;
  const allowed = manualAllowed(r, role);
  return (
    <>
      <PageHeader eyebrow="Cash & counter" title="Manual bill" actions={<Link href="/billing" className="btn btn-gray">Billing</Link>} />
      {allowed
        ? <ManualBillClient gstNote={r.gstin ? `GST ${Number(r.gst_rate ?? 0)}%${Number(r.service_charge_pct ?? 0) > 0 ? ` and service ${Number(r.service_charge_pct)}%` : ""} added on the bill` : Number(r.service_charge_pct ?? 0) > 0 ? `Service ${Number(r.service_charge_pct)}% added on the bill` : "No GST on this property's bills"} />
        : (
          <div className="card p-6 max-w-xl" data-manual-off>
            <h2 className="text-[20px] font-semibold">{r.manual_billing ? "Not for your role" : "Manual billing is off"}</h2>
            <p className="mt-2 text-[14px] text-[var(--color-label-2)]">
              {r.manual_billing ? "Only the owner, a manager or a cashier can type a price." : role === "owner" ? "Turn it on in Settings → Tax & billing." : "The owner turns it on in Settings."}
            </p>
            {!r.manual_billing && role === "owner" && <Link href="/settings" className="btn btn-filled mt-4 inline-flex">Open Settings</Link>}
          </div>
        )}
    </>
  );
}
