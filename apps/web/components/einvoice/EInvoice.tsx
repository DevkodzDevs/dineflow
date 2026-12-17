"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Download, FileJson } from "lucide-react";
import { Button, Field, Sheet } from "@/components/ui";
import { keepDownload } from "@/lib/files/keep";
import { formatINR } from "@/lib/format";
import { einvoiceJson } from "@/app/(app)/invoices/actions";
import type { EinvBuyerAddress, EinvSkip } from "@/lib/einvoice";

/**
 * The GST e-invoice JSON download (lib/einvoice.ts builds it, invoices/actions.ts einvoiceJson gathers it).
 * `useEinvoice` hands back the button and, apart from it, the notes — the hint, what the file holds, what was left out and
 * why — so a screen can put the button in its own row of downloads (Tax → Returns) and the notes under it. A buyer's address
 * is not stored on an invoice: what a person types for a GSTIN is kept in this browser (`df-einv-buyers`) and sent back with
 * the next request, so a company that is billed often is asked for once.
 */
export const EINV_HINT = "Upload this file on the e-invoice portal to get the IRN. Needed only if your turnover crossed ₹5 crore.";
const KEY = "df-einv-buyers";
const read = (): Record<string, EinvBuyerAddress> => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
const remember = (gstin: string, b: EinvBuyerAddress) => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [gstin]: b })); } catch { /* a full or blocked store only costs asking again */ } };

type Reply = Awaited<ReturnType<typeof einvoiceJson>>;
type Built = Extract<Reply, { ok: true }>;
type Spec = { mode: "range"; from: string; to: string; label?: string } | { mode: "one"; id: string; gstin: string | null; label?: string };

export function useEinvoice(spec: Spec): { button: ReactNode; notes: ReactNode } {
  const [busy, setBusy] = useState(false); const [out, setOut] = useState<{ error: string } | Built | null>(null);
  const [ask, setAsk] = useState<EinvSkip | null>(null); const [form, setForm] = useState({ name: "", addr1: "", loc: "", pin: "" });
  const one = spec.mode === "one"; const gstin = one ? (spec.gstin ?? "").trim().toUpperCase() : "";

  const run = async (extra?: Record<string, EinvBuyerAddress>) => {
    setBusy(true); setOut(null);
    const buyers = { ...read(), ...extra };
    const x = await einvoiceJson(spec.mode === "one" ? { ids: [spec.id], buyers } : { from: spec.from, to: spec.to, buyers });
    setBusy(false);
    if (!("ok" in x)) { setOut({ error: x.error }); return; }
    setOut(x);
    if (x.docs.length) {
      const blob = new Blob([JSON.stringify(x.docs)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = x.fileName; a.click(); URL.revokeObjectURL(a.href);
      keepDownload(x.fileName, blob);
    }
    // one invoice that only lacks the buyer's details: ask for them here instead of sending the person elsewhere
    const need = one && !x.sellerProblems.length ? x.skipped.find((s) => s.needsBuyer) : undefined;
    if (need) { const mine = read()[gstin] ?? {}; setForm({ name: String(mine.name ?? need.known?.name ?? ""), addr1: String(mine.addr1 ?? need.known?.addr1 ?? ""), loc: String(mine.loc ?? need.known?.loc ?? ""), pin: String(mine.pin ?? need.known?.pin ?? "") }); setAsk(need); }
  };
  const give = async () => {
    const b: EinvBuyerAddress = { name: form.name.trim(), addr1: form.addr1.trim(), loc: form.loc.trim(), pin: form.pin.trim() };
    remember(gstin, b); setAsk(null); await run({ [gstin]: b });
  };

  const button = one && !gstin ? null : (
    <Button variant="outline" className="max-sm:w-full" onClick={() => void run()} disabled={busy} loading={busy} data-einvoice aria-label="Download e-Invoice JSON">
      <FileJson size={15} /> {spec.label ?? "e-Invoice JSON"}
    </Button>
  );

  const ok = out && "ok" in out ? out : null; const err = out && !("ok" in out) ? out.error : null;
  const notes = (
    <div className="space-y-2 min-w-0" data-einvoice-notes>
      <p className="footnote" data-einvoice-hint>{EINV_HINT}</p>
      {err && <p className="text-sm text-[var(--color-red)]" data-einvoice-result>Could not build the e-invoice file: {err}</p>}
      {ok && ok.sellerProblems.length > 0 && (
        <div className="text-sm text-[var(--color-orange)]" data-einvoice-seller>
          <p>No file yet — add this first:</p>
          <ul className="list-disc pl-5 space-y-0.5">{ok.sellerProblems.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}
      {ok && !ok.sellerProblems.length && (
        <p className="text-sm text-[var(--color-label-2)] num break-words" data-einvoice-result>
          {ok.docs.length > 0
            ? <><span className="text-[var(--color-label)]">{ok.fileName}</span> · {ok.summary.count} {ok.summary.count === 1 ? "invoice" : "invoices"} · taxable {formatINR(ok.summary.taxable)}
                {ok.summary.igst > 0 ? <> · IGST {formatINR(ok.summary.igst)}</> : <> · CGST {formatINR(ok.summary.cgst)} · SGST {formatINR(ok.summary.sgst)}</>} · total {formatINR(ok.summary.total)}</>
            : ok.asked === 0 ? (ok.range ? "No invoices with a buyer GSTIN in these days." : "That invoice was not found.") : "Nothing to put in a file."}
        </p>
      )}
      {ok && ok.tooBig && <p className="text-sm text-[var(--color-orange)]" data-einvoice-big>The file is over 2 MB and the portal will refuse it. Choose fewer days.</p>}
      {ok && ok.skipped.length > 0 && (
        <div className="text-sm" data-einvoice-skipped>
          <p className="text-[var(--color-label-2)]">{ok.skipped.length === 1 ? "1 invoice not included:" : `${ok.skipped.length} invoices not included:`}</p>
          <ul className="space-y-1 mt-1">
            {ok.skipped.map((s) => (
              <li key={s.id} className="min-w-0 break-words">
                {one ? <span className="num font-semibold">{s.ref}</span>
                  : <Link href={`/invoices/${s.id}`} className="num font-semibold text-[var(--color-tint)] hover:underline inline-flex items-center min-h-[44px] sm:min-h-0 pr-1">{s.ref}</Link>}
                <span className={s.needsBuyer ? "text-[var(--color-orange)]" : "text-[var(--color-label-2)]"}> — {s.reasons.join(" ")}</span>
                {s.needsBuyer && !one && <span className="text-[var(--color-label-2)]"> Open it and use “Download e-Invoice JSON” to add them.</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Sheet open={!!ask} onClose={() => setAsk(null)} title="Buyer details for the e-invoice">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void give(); }} data-einvoice-form>
          <p className="footnote">The portal needs the buyer&apos;s full address. It is not saved on the invoice — this browser remembers it for {gstin}.</p>
          <Field label="Legal name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={100} required /></Field>
          <Field label="Address (building, street)"><input value={form.addr1} onChange={(e) => setForm({ ...form, addr1: e.target.value })} maxLength={100} required /></Field>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
            <Field label="City or town"><input value={form.loc} onChange={(e) => setForm({ ...form, loc: e.target.value })} maxLength={100} required /></Field>
            <Field label="PIN code"><input value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })} inputMode="numeric" className="num" required /></Field>
          </div>
          <Button className="w-full" disabled={busy} loading={busy}><Download size={15} /> Download e-Invoice JSON</Button>
        </form>
      </Sheet>
    </div>
  );
  return { button, notes };
}

/** The button and its notes together — for a screen with no row of downloads (Invoices). */
export function EInvoiceRange({ from, to, label }: { from: string; to: string; label?: string }) {
  const ei = useEinvoice({ mode: "range", from, to, label });
  return (
    <div className="mb-4 space-y-2 min-w-0" data-einvoice-range>
      <div className="flex">{ei.button}</div>
      {ei.notes}
    </div>
  );
}
