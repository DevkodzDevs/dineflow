"use client";
import { useState, useTransition } from "react";
import { ShieldAlert, ShieldCheck, CheckCheck } from "lucide-react";
import { Button, cn, useToast } from "@/components/ui";
import { markAlertsSeen } from "@/app/(app)/security/actions";

/**
 * The Security Guard's alerts (0203) — one list for a property's owner and managers (/security) and for Master control
 * (/admin/security). The database raises them (triggers on the audit trail, failed sign-ins, new master logins, new backup
 * nodes); this shows them newest first, unread ones marked, and marks them read.
 */
export type Alert = { id: number; restaurant_id: string | null; kind: string; severity: "high" | "medium"; title: string; detail: Record<string, unknown>; at: string; seen_at: string | null; property?: string | null };

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const val = (v: unknown) => (v == null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));
/** What changed, in a line: "upi_vpa: a@upi → b@upi" for a settings change, else the alert's own notes. */
function detailLine(a: Alert): string {
  const d = a.detail ?? {};
  const before = (d.before ?? null) as Record<string, unknown> | null, after = (d.after ?? null) as Record<string, unknown> | null;
  const parts: string[] = [];
  if (after && typeof after === "object") for (const k of Object.keys(after)) parts.push(`${k.replace(/_/g, " ")}: ${val(before?.[k])} → ${val(after[k])}`);
  for (const [k, v] of Object.entries(d)) if (!["before", "after", "by"].includes(k) && v != null) parts.push(`${k}: ${val(v)}`);
  return parts.join(" · ").slice(0, 300);
}

export function SecurityList({ alerts, showProperty = false }: { alerts: Alert[]; showProperty?: boolean }) {
  const toast = useToast();
  const [seen, setSeen] = useState<Set<number>>(() => new Set(alerts.filter((a) => a.seen_at).map((a) => a.id)));
  const [pending, start] = useTransition();
  const unread = alerts.filter((a) => !seen.has(a.id));
  const markAll = () => start(async () => {
    const r = await markAlertsSeen(unread.map((a) => a.id));
    if ("error" in r) return void toast(r.error!, "err");
    setSeen(new Set(alerts.map((a) => a.id))); toast("All alerts marked read");
  });
  if (!alerts.length) return (
    <div className="card p-6 flex items-center gap-3" data-security-empty>
      <ShieldCheck size={22} className="text-[var(--color-green)] shrink-0" aria-hidden />
      <div><div className="font-semibold">Nothing suspicious</div><div className="text-sm text-[var(--color-label-2)]">The Security Guard watches payments, voids, discounts, sign-ins and access, and alerts here at once.</div></div>
    </div>
  );
  return (
    <div className="space-y-3" data-security-list>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-[var(--color-label-2)]">{unread.length ? `${unread.length} unread` : "All read"} · {alerts.length} in the last 90 days</span>
        {unread.length > 0 && <Button size="sm" variant="outline" className="ml-auto" onClick={markAll} disabled={pending} data-security-markall><CheckCheck size={15} /> Mark all read</Button>}
      </div>
      <ul className="card divide-y divide-[var(--color-separator)] p-0 overflow-hidden">
        {alerts.map((a) => {
          const fresh = !seen.has(a.id); const by = typeof a.detail?.by === "string" ? a.detail.by : null;
          return (
            <li key={a.id} className={cn("p-4 flex gap-3 min-w-0", fresh && "bg-[color-mix(in_srgb,var(--color-red)_7%,transparent)]")} data-security-alert={a.kind} data-severity={a.severity} data-unread={fresh || undefined}>
              <ShieldAlert size={20} aria-hidden className={cn("shrink-0 mt-0.5", a.severity === "high" ? "text-[var(--color-red)]" : "text-[var(--color-orange)]")} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-semibold break-words">{a.title}</span>
                  <span className={cn("text-[11px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full", a.severity === "high" ? "bg-[var(--color-red-2)] text-[var(--color-red)]" : "bg-[var(--color-orange-2)] text-[var(--color-orange)]")}>{a.severity === "high" ? "Urgent" : "Check"}</span>
                </div>
                <div className="mt-1 text-[13px] text-[var(--color-label-2)] break-words">
                  {when(a.at)}{by ? ` · by ${by}` : ""}{showProperty ? ` · ${a.property ?? "Platform"}` : ""}
                </div>
                {detailLine(a) && <div className="mt-1 text-[12.5px] text-[var(--color-label-2)] break-words num">{detailLine(a)}</div>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
