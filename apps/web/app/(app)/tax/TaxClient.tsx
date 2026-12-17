"use client";
import { keepDownload } from "@/lib/files/keep";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { csvCell } from "@/lib/csv";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Download, ExternalLink, FileJson, FileText, HardDrive, Landmark, Mail, Paperclip, Pencil, Plus, Trash2, Undo2, UserRound, X } from "lucide-react";
import { createClient as browserClient } from "@/lib/supabase/client";
import { Button, Card, CardStrip, Field, Pill, Sheet, cn, type StripAction, ask, PhoneInput } from "@/components/ui";
import { formatINR } from "@/lib/format";
import { DOC_KINDS, GST_STATES, financialYear, statutoryCalendar, taxLabels, type CalendarItem } from "@dineflow/shared";
import { saveTaxProfile, saveDoc, deleteDoc, docFileUrl, markFiled, unmarkFiled, gstr1Month } from "./actions";
import type { Gstr1Summary } from "@/lib/gstr1";
import { useEinvoice } from "@/components/einvoice/EInvoice";
import { Guide } from "./Guide";
import { TallyTab } from "./TallyTab";

export type Tab = "overview" | "returns" | "calendar" | "documents" | "tally" | "profile" | "guide";
type Rest = { id: string; name: string; property_type: string; room_gst_rate_high?: number; room_gst_threshold?: number; facility_gst_rate?: number; gstin: string | null; legal_name?: string | null; pan?: string | null; gst_scheme?: string | null; gst_state_code?: string | null; gst_monthly?: boolean | null; fssai_no?: string | null; gst_rate: number; room_gst_rate?: number; ca_name?: string | null; ca_firm?: string | null; ca_membership_no?: string | null; ca_email?: string | null; ca_phone?: string | null };
type Filing = { id: string; form: string; period: string; due_on: string; filed_on: string | null; ack_no: string | null };
type Doc = { id: string; kind: string; title: string; number: string | null; issuer: string | null; issued_on: string | null; expires_on: string | null; period: string | null; url: string | null; notes: string | null;
  /* 0189: the stored copy, in the private compliance bucket under this property's folder */
  file_path?: string | null; file_name?: string | null; file_bytes?: number | null; file_mime?: string | null };
type Row = { sac: string; kind: string; rate: number; count: number; taxable: number; cgst: number; sgst: number; total: number };
type Totals = { count: number; taxable: number; cgst: number; sgst: number; total: number };
type Summary = { from: string; to: string; dining: Row[]; stay: Row[]; b2b: { gstin: string; name: string | null; count: number; taxable: number; cgst: number; sgst: number; total: number }[]; dining_totals: Totals; stay_totals: Totals;
  /* 0146: food sold through Swiggy / Zomato / ONDC (the operator paid the GST, section 9(5)) and credit notes issued */
  eco?: { count: number; total: number }; credit_notes?: Totals;
  /* 0221: liquor — outside GST; its value and the state VAT on it, per VAT rate (absent before the migration); 0225: counter bills and stay invoices (liquor charged to a room) */
  vat?: { count: number; base: number; vat: number; rates?: { rate: number; count: number; base: number; vat: number }[]; tin?: string | null; credit?: { count: number; base: number; vat: number } } } | null;
/** the GST inside the month's expenses (input credit, an estimate) — null when this login cannot read expenses */
type Itc = { count: number; gst: number } | null;

const TABS: { key: Tab; label: string }[] = [{ key: "overview", label: "Overview" }, { key: "returns", label: "Returns" }, { key: "calendar", label: "Calendar" }, { key: "documents", label: "Documents" }, { key: "tally", label: "Tally" }, { key: "profile", label: "Profile & CA" }, { key: "guide", label: "Guide" }];
const day = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const monthLabel = (ym: string) => new Date(ym + "-01T00:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const shiftMonth = (ym: string, by: number) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + by, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const daysBetween = (a: string, b: string) => Math.round((new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / 86400000);
const n2 = (v: unknown) => Number(v ?? 0).toFixed(2);

export function TaxClient({ tab, month, fy, today, restaurant: r, role, filings, docs, summary, summaryError, staffCount, itc = null, nasKept = false }:
  { tab: Tab; month: string; fy: string; today: string; restaurant: Rest; role: string; filings: Filing[]; docs: Doc[]; summary: Summary; summaryError: string | null; staffCount: number; itc?: Itc; nasKept?: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [msg, setMsg] = useState<string | null>(null);
  const scheme = r.gst_scheme ?? "regular";
  const lab = taxLabels(r.gst_state_code);
  const calendar = useMemo(() => statutoryCalendar({ fy, scheme, stateCode: r.gst_state_code, monthlyGst: r.gst_monthly !== false, hasStaff: staffCount > 1 }), [fy, scheme, r.gst_state_code, r.gst_monthly, staffCount]);
  // The Returns tab follows the month, which may sit in a different financial year from the Calendar tab's
  // `fy` (stepping back from April lands in March of the year before). Its GST returns come from the
  // month's own year; a quarterly (QRMP) filer is matched on the quarter the month belongs to.
  const monthReturns = useMemo(() => {
    const mfy = financialYear(month + "-01");
    const cal = mfy === fy ? calendar : statutoryCalendar({ fy: mfy, scheme, stateCode: r.gst_state_code, monthlyGst: r.gst_monthly !== false, hasStaff: staffCount > 1 });
    const quarter = `Q${Math.floor(((Number(month.slice(5, 7)) + 8) % 12) / 3) + 1} ${mfy}`;
    return cal.filter((c) => (c.form === "GSTR-1" || c.form === "GSTR-3B") && (c.period === month || c.period === quarter));
  }, [month, fy, calendar, scheme, r.gst_state_code, r.gst_monthly, staffCount]);
  const filedKey = useMemo(() => new Map(filings.filter((f) => f.filed_on).map((f) => [`${f.form}|${f.period}`, f])), [filings]);
  const status = (c: CalendarItem) => { const f = filedKey.get(`${c.form}|${c.period}`); if (f) return { kind: "filed" as const, f }; const d = daysBetween(today, c.due); return d < 0 ? { kind: "overdue" as const, days: -d } : { kind: "due" as const, days: d }; };
  const overdue = calendar.filter((c) => !c.optional && status(c).kind === "overdue");
  const upcoming = calendar.filter((c) => !c.optional && status(c).kind === "due").slice(0, 6);
  const expiring = docs.filter((d) => d.expires_on && daysBetween(today, d.expires_on) <= 60);

  const go = (q: Record<string, string>) => { const p = new URLSearchParams({ tab, month, fy, ...q }); router.push(`/tax?${p.toString()}`); };

  return (
    <div>
      <div className="rail-fade sm:![-webkit-mask-image:none] sm:![mask-image:none] flex gap-1 p-1 bg-[var(--color-fill)] rounded-2xl w-fit max-w-full overflow-x-auto [scrollbar-width:none] mb-6">
        {TABS.map((t) => <Link key={t.key} href={`/tax?tab=${t.key}&month=${month}&fy=${fy}`} className={cn("shrink-0 h-9 [@media(pointer:coarse)]:h-11 px-4 rounded-xl text-sm font-semibold grid place-items-center transition-colors", tab === t.key ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "text-[var(--color-label-2)] hover:text-[var(--color-label)]")}>{t.label}</Link>)}
      </div>
      {msg && <p className={cn("text-sm mb-4", /error|not|fail|cannot/i.test(msg) ? "text-[var(--color-red)]" : "text-[var(--color-green)]")}>{msg}</p>}

      {tab === "overview" && <Overview r={r} scheme={scheme} lab={lab} summary={summary} month={month} overdue={overdue} upcoming={upcoming} expiring={expiring} today={today} docsCount={docs.length} />}
      {tab === "returns" && <Returns r={r} lab={lab} month={month} today={today} summary={summary} error={summaryError} itc={itc} go={go} monthly={monthReturns} status={status} onFile={(c, filedOn, ack) => start(async () => { const x = await markFiled(c.form, c.period, c.due, filedOn, ack); setMsg("error" in x ? x.error! : `${c.form} ${c.period} filed.`); })} pending={pending} />}
      {tab === "calendar" && <Calendar fy={fy} go={go} calendar={calendar} status={status} today={today} pending={pending}
        onFile={(c, filedOn, ack) => start(async () => { const x = await markFiled(c.form, c.period, c.due, filedOn, ack); setMsg("error" in x ? x.error! : `${c.form} ${c.period} filed.`); })}
        onUndo={(c) => start(async () => { const x = await unmarkFiled(c.form, c.period); setMsg("error" in x ? x.error! : `${c.form} ${c.period} reopened.`); })} />}
      {tab === "documents" && <Documents docs={docs} today={today} pending={pending} restaurantId={r.id} nasKept={nasKept} canFile={["owner", "manager"].includes(role)} onSave={(fd) => start(async () => { const x = await saveDoc(fd); setMsg("error" in x ? x.error! : "Document saved."); })} onDelete={(id) => start(async () => { const x = await deleteDoc(id); setMsg("error" in x ? x.error! : "Document removed."); })} />}
      {tab === "profile" && <Profile r={r} role={role} pending={pending} onSave={(fd) => start(async () => { const x = await saveTaxProfile(fd); setMsg("error" in x ? x.error! : "Profile saved."); })} />}
      {tab === "tally" && <TallyTab month={month} company={(r as { tally_company?: string | null }).tally_company ?? ""} ledgers={((r as { tally_ledgers?: Record<string, string> }).tally_ledgers ?? {}) as never} canEdit={role === "owner" || role === "manager"} />}
      {tab === "guide" && <Guide propertyType={r.property_type} />}
    </div>
  );
}

/* ── Overview ─────────────────────────────────────────────────────────────── */
function Overview({ r, scheme, lab, summary, month, overdue, upcoming, expiring, today, docsCount }: { r: Rest; scheme: string; lab: ReturnType<typeof taxLabels>; summary: Summary; month: string; overdue: CalendarItem[]; upcoming: CalendarItem[]; expiring: { title: string; expires_on: string | null }[]; today: string; docsCount: number }) {
  const missing = [!r.gstin && scheme !== "unregistered" && "GSTIN", !r.pan && "PAN", !r.fssai_no && "FSSAI licence", !r.ca_name && "your CA"].filter(Boolean) as string[];
  const dt = summary?.dining_totals, st = summary?.stay_totals;
  const tax = Number(dt?.cgst ?? 0) + Number(dt?.sgst ?? 0) + Number(st?.cgst ?? 0) + Number(st?.sgst ?? 0);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <div className="card-title"><h3>Registration</h3><Pill tone={scheme === "unregistered" ? "pending" : "ready"}>{scheme === "regular" ? "Regular · " + (r.gst_monthly === false ? "quarterly" : "monthly") : scheme}</Pill></div>
        {/* Short labels in a column sized to them, values that wrap. "Rates in use" was one
            unbreakable line in the display face and ran out of the card at every width; it is a
            row of chips now, one per rate, and they wrap like words. */}
        <dl className="text-sm grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2.5 items-baseline">
          <dt className="text-[var(--color-label-2)]">Legal name</dt><dd className="min-w-0 break-words">{r.legal_name || r.name}</dd>
          <dt className="text-[var(--color-label-2)]">GSTIN</dt><dd className="num break-all">{r.gstin || <span className="text-[var(--color-red)]">not set</span>}</dd>
          <dt className="text-[var(--color-label-2)]">PAN</dt><dd className="num break-all">{r.pan || <span className="text-[var(--color-label-3)]">—</span>}</dd>
          <dt className="text-[var(--color-label-2)]">State</dt><dd className="min-w-0">{lab.stateName ? <>{lab.stateName} ({r.gst_state_code}) <span className="text-[var(--color-label-2)]">· {lab.central} + {lab.state}</span></> : <span className="text-[var(--color-label-3)]">—</span>}</dd>
          <dt className="text-[var(--color-label-2)]">FSSAI</dt><dd className="num break-all">{r.fssai_no || <span className="text-[var(--color-label-3)]">—</span>}</dd>
          <dt className="text-[var(--color-label-2)] self-start pt-1">GST rates</dt>
          <dd className="flex flex-wrap gap-1.5">
            {[`Dining ${r.gst_rate}%`, ...(r.property_type !== "restaurant" ? [`Rooms ${r.room_gst_rate ?? 5}% to ₹${Number(r.room_gst_threshold ?? 7500).toLocaleString("en-IN")}`, `${r.room_gst_rate_high ?? 18}% above`, `Extras ${r.facility_gst_rate ?? 18}%`] : [])]
              .map((t) => <span key={t} className="num inline-flex items-center h-7 px-2.5 rounded-lg bg-[var(--color-fill)] text-[12.5px] whitespace-nowrap">{t}</span>)}
          </dd>
          <dt className="text-[var(--color-label-2)]">CA</dt>
          <dd className="min-w-0">{r.ca_name ? <><span className="block">{r.ca_name}{r.ca_firm && <span className="text-[var(--color-label-2)]">, {r.ca_firm}</span>}</span>{r.ca_phone && <a href={`tel:${r.ca_phone.replace(/\s/g, "")}`} className="num text-[var(--color-label-2)] hover:text-[var(--color-label)]">{r.ca_phone}</a>}</> : <span className="text-[var(--color-label-3)]">—</span>}</dd>
        </dl>
        {missing.length > 0 && <p className="text-sm mt-4 text-[var(--color-orange)]">Missing: {missing.join(", ")} · <Link href="/tax?tab=profile" className="underline inline-flex items-center justify-center min-h-11 min-w-11 -my-3">Add</Link></p>}
        {!r.gstin?.trim() && <p className="text-xs mt-3 text-[var(--color-orange)]">No GSTIN — no GST billed</p>}
        {r.gst_scheme === "composition" && <p className="text-xs mt-3 text-[var(--color-label-2)]">Composition: pay via CMP-08</p>}
      </Card>

      <Card>
        <div className="card-title"><h3>{monthLabel(month)}</h3><Link href={`/tax?tab=returns&month=${month}`} className="more">Returns →</Link></div>
        {summary ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2.5">
            <Stat label="Taxable sales" value={formatINR(Number(dt?.taxable ?? 0) + Number(st?.taxable ?? 0))} />
            <Stat label={`${lab.central} + ${lab.state}`} value={formatINR(tax)} />
            <Stat label="Bills · stays" value={`${dt?.count ?? 0} · ${st?.count ?? 0}`} />
          </div>
        ) : <p className="text-sm text-[var(--color-label-2)]">No figures yet</p>}
        <p className="footnote mt-3">{scheme === "composition" ? "You pay 5% of turnover" : "GSTR-3B table 3.1(a)"}</p>
      </Card>

      <Card>
        <div className="card-title"><h3>Coming up</h3><Link href={`/tax?tab=calendar`} className="more">Calendar →</Link></div>
        {overdue.length > 0 && <div className="flex items-center gap-2 rounded-xl bg-[var(--color-red-2)] text-[var(--color-red)] px-3 py-2 text-sm mb-3"><AlertTriangle size={15} /> {overdue.length} return{overdue.length === 1 ? "" : "s"} overdue</div>}
        {upcoming.length === 0 ? <p className="text-sm text-[var(--color-label-2)]">Nothing left to file</p> : (
          <ul className="space-y-2 text-sm">{upcoming.map((c) => <li key={c.form + c.period} className="flex items-center justify-between gap-3"><span className="min-w-0 truncate"><b>{c.form}</b> <span className="text-[var(--color-label-2)]">{c.period}</span></span><span className={cn("num shrink-0", daysBetween(today, c.due) <= 7 && "text-[var(--color-orange)]")}>{day(c.due)}</span></li>)}</ul>
        )}
      </Card>

      <Card>
        <div className="card-title"><h3>Documents</h3><Link href={`/tax?tab=documents`} className="more">All {docsCount} →</Link></div>
        {expiring.length === 0 ? <p className="text-sm text-[var(--color-label-2)]">{docsCount === 0 ? "Add GST, PAN, FSSAI" : "No expiry in 60 days"}</p> : (
          <ul className="space-y-2 text-sm">{expiring.map((d, i) => { const left = daysBetween(today, d.expires_on!); return <li key={i} className="flex items-center justify-between gap-3"><span className="min-w-0 truncate">{d.title}</span><Pill tone={left < 0 ? "alert" : left <= 14 ? "preparing" : "pending"}>{left < 0 ? `expired ${-left}d ago` : `${left}d left`}</Pill></li>; })}</ul>
        )}
      </Card>
    </div>
  );
}
const Stat = ({ label, value }: { label: string; value: string }) => <div className="min-w-0 rounded-xl bg-[var(--color-fill)] px-3.5 py-3"><div className="text-[10.5px] uppercase tracking-wide text-[var(--color-label-2)] truncate">{label}</div><div className="num text-xl font-semibold mt-1 truncate">{value}</div></div>;

/* ── Returns: the month's figures in GSTR shape ────────────────────────────── */
function Returns({ r, lab, month, today, summary, error, itc, go, monthly, status, onFile, pending }: { r: Rest; lab: ReturnType<typeof taxLabels>; month: string; today: string; summary: Summary; error: string | null; itc: Itc; go: (q: Record<string, string>) => void; monthly: CalendarItem[]; status: (c: CalendarItem) => { kind: string; f?: Filing; days?: number }; onFile: (c: CalendarItem, filedOn: string, ack: string) => void; pending: boolean }) {
  const rows = [...(summary?.dining ?? []), ...(summary?.stay ?? [])];
  const t = (k: keyof Totals) => Number(summary?.dining_totals?.[k] ?? 0) + Number(summary?.stay_totals?.[k] ?? 0);
  const cn = { count: Number(summary?.credit_notes?.count ?? 0), taxable: Number(summary?.credit_notes?.taxable ?? 0), cgst: Number(summary?.credit_notes?.cgst ?? 0), sgst: Number(summary?.credit_notes?.sgst ?? 0), total: Number(summary?.credit_notes?.total ?? 0) };
  const eco = { count: Number(summary?.eco?.count ?? 0), total: Number(summary?.eco?.total ?? 0) };
  const vat = { count: Number(summary?.vat?.count ?? 0), base: Number(summary?.vat?.base ?? 0), vat: Number(summary?.vat?.vat ?? 0), rates: summary?.vat?.rates ?? [], tin: summary?.vat?.tin ?? null,
    credit: { count: Number(summary?.vat?.credit?.count ?? 0), base: Number(summary?.vat?.credit?.base ?? 0), vat: Number(summary?.vat?.credit?.vat ?? 0) } };   // 0226: net of credit notes
  // GSTR-1 JSON (2026-11-09): the server action gathers the month (lib/gstr1.ts shapes it); the file is saved here and
  // the figures it holds are shown under the button so the owner can see them agree with the table above.
  const [building, setBuilding] = useState(false); const [built, setBuilt] = useState<{ fileName: string; summary: Gstr1Summary } | { error: string } | null>(null);
  const json = async () => {
    setBuilding(true); setBuilt(null);
    const x = await gstr1Month(month);
    setBuilding(false);
    if ("error" in x) { setBuilt({ error: x.error! }); return; }
    const blob = new Blob([JSON.stringify(x.json)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = x.fileName; a.click(); URL.revokeObjectURL(a.href);
    keepDownload(x.fileName, blob);
    setBuilt({ fileName: x.fileName, summary: x.summary });
  };
  // e-Invoice JSON (2026-12-17): the month's B2B tax invoices in NIC's INV-01 format, for the e-invoice portal's bulk upload
  const lastOfMonth = `${month}-${String(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()).padStart(2, "0")}`;
  const einv = useEinvoice({ mode: "range", from: `${month}-01`, to: lastOfMonth });
  const outputTax = t("cgst") + t("sgst") - cn.cgst - cn.sgst;
  const mailto = r.ca_email ? `mailto:${r.ca_email}?subject=${encodeURIComponent(`GST ${monthLabel(month)} · ${r.legal_name || r.name}${r.gstin ? ` · ${r.gstin}` : ""}`)}&body=${encodeURIComponent(`Attached: the GSTR-1 JSON and the CSV for ${monthLabel(month)} from DineFlow.\n\nTaxable ₹${n2(t("taxable"))} · ${lab.central} ₹${n2(t("cgst"))} · ${lab.state} ₹${n2(t("sgst"))}${cn.count ? ` · ${cn.count} credit note${cn.count === 1 ? "" : "s"}` : ""}${eco.count ? ` · ${eco.count} platform bill${eco.count === 1 ? "" : "s"} u/s 9(5)` : ""}.\n`)}` : null;
  const csv = () => {
    const lines = [["Period", month], ["GSTIN", r.gstin ?? ""], [], ["SAC", "Supply", "Rate %", "Invoices", "Taxable value", lab.central, lab.state, "Invoice value"],
      ...rows.map((x) => [x.sac, x.kind === "dining" ? "Restaurant service" : "Accommodation", x.rate, x.count, n2(x.taxable), n2(x.cgst), n2(x.sgst), n2(x.total)]),
      ["", "Total", "", t("count"), n2(t("taxable")), n2(t("cgst")), n2(t("sgst")), n2(t("total"))], [], ["B2B (recipient GSTIN)", "Name", "Invoices", "Taxable value", lab.central, lab.state, "Invoice value"],
      ...(summary?.b2b ?? []).map((b) => [b.gstin, b.name ?? "", b.count, n2(b.taxable), n2(b.cgst), n2(b.sgst), n2(b.total)]),
      [], ["Credit notes issued", "", "", cn.count, n2(-cn.taxable), n2(-cn.cgst), n2(-cn.sgst), n2(-cn.total)],
      ["Through an e-commerce operator, u/s 9(5)", "", "", eco.count, "", "", "", n2(eco.total)],
      // 0221: liquor is outside GST — its value (GSTR-1 table 8, non-GST) and the state VAT on it, for the VAT return
      ...(vat.count || vat.credit.count ? [[], ["Liquor (outside GST)", "VAT rate %", "", "Bills + stays", "Liquor value", "VAT", "", "Value with VAT"],
        ...vat.rates.map((v) => ["", v.rate, "", v.count, n2(v.base), n2(v.vat), "", n2(Number(v.base) + Number(v.vat))]),
        ...(vat.credit.count ? [["", "Less credit notes", "", vat.credit.count, n2(-vat.credit.base), n2(-vat.credit.vat), "", n2(-(vat.credit.base + vat.credit.vat))]] : []),
        ["", "Total", "", vat.count, n2(vat.base), n2(vat.vat), "", n2(vat.base + vat.vat)]] : [])];
    const blob = new Blob([lines.map((l) => l.map(csvCell).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `gst-${month}-${(r.gstin ?? r.name).replace(/\W+/g, "")}.csv`; a.click(); URL.revokeObjectURL(a.href);
    keepDownload(a.download, blob);
  };
  return (
    <div className="space-y-4">
      {/* a phone: the month as one stepper bar (back · month · forward, the month centred) and the CSV
          button full width under it — they wrapped into a half-empty row with the button stranded */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="flex items-center gap-2 max-sm:p-1 max-sm:rounded-2xl max-sm:bg-[var(--color-fill)]">
          <button className="h-10 w-10 max-sm:h-11 max-sm:w-11 shrink-0 grid place-items-center rounded-xl bg-[var(--color-fill)] max-sm:bg-[var(--color-bg-2)]" onClick={() => go({ month: shiftMonth(month, -1) })} aria-label="Previous month"><ChevronLeft size={16} /></button>
          <h3 className="text-xl flex-1 max-sm:text-center sm:min-w-[200px]">{monthLabel(month)}</h3>
          <button className="h-10 w-10 max-sm:h-11 max-sm:w-11 shrink-0 grid place-items-center rounded-xl bg-[var(--color-fill)] max-sm:bg-[var(--color-bg-2)]" onClick={() => go({ month: shiftMonth(month, 1) })} aria-label="Next month"><ChevronRight size={16} /></button>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 sm:ml-auto">
          <Button variant="outline" className="max-sm:w-full" onClick={csv} disabled={!summary}><Download size={15} /> CSV for your CA</Button>
          {einv.button}
          <Button className="max-sm:w-full" onClick={() => void json()} disabled={!summary || building} loading={building} data-gstr1><FileJson size={15} /> GSTR-1 JSON</Button>
        </div>
      </div>
      {/* one file for the CA: where it goes, and (when a CA email is on the profile) a mail with the subject ready */}
      <p className="footnote -mt-1 flex flex-wrap items-center gap-x-2 gap-y-1" data-gstr1-hint>
        <span>Import in the GST offline tool or the portal → Returns → GSTR-1 → Import</span>
        {mailto ? <a href={mailto} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 text-[var(--color-tint)] hover:underline" data-send-ca><Mail size={13} /> Send to CA</a>
          : <Link href={`/tax?tab=profile&month=${month}`} className="inline-flex items-center min-h-[44px] sm:min-h-0 text-[var(--color-label-2)] hover:underline">Add your CA&apos;s email to send</Link>}
      </p>
      {built && ("error" in built
        ? <p className="text-sm text-[var(--color-red)]" data-gstr1-result>Could not build GSTR-1: {built.error}</p>
        : <p className="text-sm text-[var(--color-label-2)] num" data-gstr1-result>
            <span className="text-[var(--color-label)]">{built.fileName}</span> · B2B {built.summary.b2b.count} · B2CS ₹{n2(built.summary.b2cs.taxable)}
            {built.summary.cdnr.count + built.summary.netted.count > 0 && <> · credit notes {built.summary.cdnr.count + built.summary.netted.count}</>} · HSN rows {built.summary.hsnRows}
            {built.summary.eco.count > 0 && <> · 9(5) ₹{n2(built.summary.eco.value)} kept out — table 14(b) needs the operator&apos;s GSTIN</>}
            {/* 0221: liquor is outside GST — its value goes in table 8 as non-GST supply; the VAT on it is the state's return */}
            {built.summary.nonGst.count > 0 && <span data-gstr1-nongst> · liquor ₹{n2(built.summary.nonGst.value)} in table 8 as non-GST (VAT ₹{n2(built.summary.nonGst.vat)} goes in the state VAT return)</span>}
          </p>)}
      {einv.notes}
      {error && <p className="text-sm text-[var(--color-red)]">Could not build the summary: {error}</p>}
      <Card>
        <div className="card-title"><h3>Outward supplies</h3><span className="footnote">GSTR-3B 3.1(a) · GSTR-1 tables 4, 7</span></div>
        {rows.length > 0 && <div className="table-wrap"><table className="w-full text-sm"><thead className="text-xs uppercase tracking-wide text-[var(--color-label-2)] border-b border-[var(--color-separator)]"><tr><th className="text-left py-2">SAC</th><th className="text-left py-2">Supply</th><th className="text-right py-2">Rate</th><th className="text-right py-2">Nos.</th><th className="text-right py-2">Taxable</th><th className="text-right py-2">{lab.central}</th><th className="text-right py-2">{lab.state}</th><th className="text-right py-2">Value</th></tr></thead>
          <tbody>
            {rows.map((x, i) => <tr key={i} className="border-b border-[var(--color-separator)]/60"><td className="py-2 num">{x.sac}</td><td className="py-2">{x.kind === "dining" ? "Restaurant service" : "Accommodation"}</td><td className="py-2 text-right num">{x.rate}%</td><td className="py-2 text-right num">{x.count}</td><td className="py-2 text-right num">{n2(x.taxable)}</td><td className="py-2 text-right num">{n2(x.cgst)}</td><td className="py-2 text-right num">{n2(x.sgst)}</td><td className="py-2 text-right num">{n2(x.total)}</td></tr>)}
            {rows.length > 0 && <tr className="font-semibold"><td className="py-2" colSpan={3}>Total</td><td className="py-2 text-right num">{t("count")}</td><td className="py-2 text-right num">{n2(t("taxable"))}</td><td className="py-2 text-right num">{n2(t("cgst"))}</td><td className="py-2 text-right num">{n2(t("sgst"))}</td><td className="py-2 text-right num">{n2(t("total"))}</td></tr>}
          </tbody></table></div>}
        {rows.length === 0 && <p className="py-3 text-sm text-[var(--color-label-2)]">No sales this month</p>}
        <p className="footnote mt-3">Excludes alcohol (no GST)</p>
      </Card>
      {(cn.count > 0 || eco.count > 0) && (
        <Card data-gst-adjust>
          <div className="card-title"><h3>Credit notes · platform sales</h3><span className="footnote">GSTR-1 table 9B · GSTR-3B 3.1.1(ii)</span></div>
          <div className="table-wrap"><table className="w-full text-sm"><thead className="text-xs uppercase tracking-wide text-[var(--color-label-2)] border-b border-[var(--color-separator)]"><tr><th className="text-left py-2"></th><th className="text-right py-2">Nos.</th><th className="text-right py-2">Taxable</th><th className="text-right py-2">{lab.central}</th><th className="text-right py-2">{lab.state}</th><th className="text-right py-2">Value</th></tr></thead>
            <tbody>
              {cn.count > 0 && <tr className="border-b border-[var(--color-separator)]/60" data-gst-credit><td className="py-2">Credit notes issued</td><td className="py-2 text-right num">{cn.count}</td><td className="py-2 text-right num">−{n2(cn.taxable)}</td><td className="py-2 text-right num">−{n2(cn.cgst)}</td><td className="py-2 text-right num">−{n2(cn.sgst)}</td><td className="py-2 text-right num">−{n2(cn.total)}</td></tr>}
              {eco.count > 0 && <tr data-gst-eco><td className="py-2">Through Swiggy · Zomato · ONDC</td><td className="py-2 text-right num">{eco.count}</td><td className="py-2 text-right num">—</td><td className="py-2 text-right num">—</td><td className="py-2 text-right num">—</td><td className="py-2 text-right num">{n2(eco.total)}</td></tr>}
            </tbody></table></div>
          <p className="footnote mt-3">Credit notes reduce tax · 9(5) sales: value only</p>
        </Card>
      )}
      {/* 0221: liquor is outside GST — the month's liquor value and the state VAT on it, per rate, for the VAT return */}
      {(vat.count > 0 || vat.credit.count > 0) && (
        <Card data-gst-vat>
          <div className="card-title"><h3>Liquor · state VAT</h3><span className="footnote">Outside GST · GSTR-1 table 8{vat.tin ? ` · VAT TIN ${vat.tin}` : ""}</span></div>
          <div className="table-wrap"><table className="w-full text-sm"><thead className="text-xs uppercase tracking-wide text-[var(--color-label-2)] border-b border-[var(--color-separator)]"><tr><th className="text-left py-2">VAT rate</th><th className="text-right py-2">Bills + stays</th><th className="text-right py-2">Liquor value</th><th className="text-right py-2">VAT</th></tr></thead>
            <tbody>
              {vat.rates.map((v) => <tr key={v.rate} className="border-b border-[var(--color-separator)]/60" data-gst-vat-rate><td className="py-2 num">{v.rate}%</td><td className="py-2 text-right num">{v.count}</td><td className="py-2 text-right num">{n2(v.base)}</td><td className="py-2 text-right num">{n2(v.vat)}</td></tr>)}
              {vat.credit.count > 0 && <tr className="border-b border-[var(--color-separator)]/60" data-gst-vat-credit><td className="py-2">Credit notes</td><td className="py-2 text-right num">{vat.credit.count}</td><td className="py-2 text-right num">−{n2(vat.credit.base)}</td><td className="py-2 text-right num">−{n2(vat.credit.vat)}</td></tr>}
              <tr className="font-semibold"><td className="py-2">Total</td><td className="py-2 text-right num">{vat.count}</td><td className="py-2 text-right num">{n2(vat.base)}</td><td className="py-2 text-right num">{n2(vat.vat)}</td></tr>
            </tbody></table></div>
          <p className="footnote mt-3">For the state VAT return</p>
        </Card>
      )}
      {/* input credit (GSTR-3B table 4): the GST inside the month's expenses, set against the output tax above — an
          estimate, since what is eligible (blocked credits, s.17(5)) is the CA's call; a restaurant at 5% has none */}
      {itc && summary && (
        <Card data-gst-itc>
          <div className="card-title"><h3>Input credit</h3><span className="footnote">GSTR-3B table 4 · estimate</span></div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2.5">
            <Stat label="Output tax" value={formatINR(outputTax)} />
            <Stat label="Input GST · expenses" value={formatINR(itc.gst)} />
            <Stat label={outputTax - itc.gst < 0 ? "Credit carried" : "Net payable"} value={formatINR(Math.abs(outputTax - itc.gst))} />
          </div>
          <p className="footnote mt-3">From {itc.count} expense{itc.count === 1 ? "" : "s"} · estimate — your CA confirms eligibility</p>
        </Card>
      )}
      <Card>
        <div className="card-title"><h3>B2B invoices</h3><span className="footnote">GSTR-1 table 4</span></div>
        {(summary?.b2b ?? []).length === 0 ? <p className="text-sm text-[var(--color-label-2)]">None this month</p> : (
          <div className="table-wrap"><table className="w-full text-sm"><thead className="text-xs uppercase tracking-wide text-[var(--color-label-2)] border-b border-[var(--color-separator)]"><tr><th className="text-left py-2">Recipient GSTIN</th><th className="text-left py-2">Name</th><th className="text-right py-2">Nos.</th><th className="text-right py-2">Taxable</th><th className="text-right py-2">{lab.central}</th><th className="text-right py-2">{lab.state}</th><th className="text-right py-2">Value</th></tr></thead>
            <tbody>{summary!.b2b.map((b, i) => <tr key={i} className="border-b border-[var(--color-separator)]/60"><td className="py-2 num">{b.gstin}</td><td className="py-2">{b.name ?? "—"}</td><td className="py-2 text-right num">{b.count}</td><td className="py-2 text-right num">{n2(b.taxable)}</td><td className="py-2 text-right num">{n2(b.cgst)}</td><td className="py-2 text-right num">{n2(b.sgst)}</td><td className="py-2 text-right num">{n2(b.total)}</td></tr>)}</tbody></table></div>
        )}
      </Card>
      {monthly.length > 0 && <Card>
        <div className="card-title"><h3>Filed for {monthLabel(month)}?</h3>{monthly[0]?.period !== month && <span className="footnote">Quarterly filer</span>}</div>
        <div className="grid sm:grid-cols-2 gap-3">{monthly.map((c) => <FileRow key={c.form + c.period} c={c} st={status(c)} onFile={onFile} pending={pending} today={today} />)}</div>
      </Card>}
    </div>
  );
}

/* ── one return: its state, and the way to mark it filed ──────────────────── */
/* The actions are the card's footer strip, edge to edge (CardStrip) — they were a small outline button
   and a text link sitting in the card. Due or overdue: Mark filed on a soft green · Open portal.
   Marking opens the date and the ARN inside the card and the strip turns into Cancel · Save as filed
   (there was no way back out before). Filed: the ARN in the card, the strip Open portal and, where the
   screen allows it (Calendar), Undo filing. `raised` gives the card its own surface where it sits on
   the page (Calendar), not inside another card (Returns). */
function FileRow({ c, st, onFile, onUndo, pending, today, raised }: { c: CalendarItem; st: { kind: string; f?: Filing; days?: number }; onFile: (c: CalendarItem, filedOn: string, ack: string) => void; onUndo?: (c: CalendarItem) => void; pending: boolean; today?: string; raised?: boolean }) {
  const [open, setOpen] = useState(false); const [filedOn, setFiledOn] = useState(today ?? new Date().toISOString().slice(0, 10)); const [ack, setAck] = useState("");
  const portal: StripAction = { key: "portal", label: "Open portal", icon: <ExternalLink />, href: c.portal, external: true, aria: `Open the portal for ${c.title}` };
  const undo: StripAction[] = onUndo ? [{ key: "undo", label: "Undo filing", icon: <Undo2 />, onClick: () => onUndo(c), disabled: pending, aria: `${c.title}: not filed after all` }] : [];
  const actions: StripAction[] = st.kind === "filed" ? [portal, ...undo]
    : open ? [{ key: "cancel", label: "Cancel", icon: <X />, onClick: () => setOpen(false) },
      { key: "save", label: "Save as filed", icon: <Check />, tone: "go", disabled: pending || !filedOn, onClick: () => { onFile(c, filedOn, ack); setOpen(false); } }]
    : [{ key: "file", label: "Mark filed", icon: <Check />, tone: "go", onClick: () => setOpen(true), aria: `Mark ${c.title} filed` }, portal];
  return (
    <div data-filing={c.form} data-state={st.kind} className={cn("rounded-xl border overflow-hidden flex flex-col min-w-0",
      st.kind === "overdue" ? "border-[var(--color-red)]/50 bg-[var(--color-red-2)]" : st.kind === "filed" ? "border-[var(--color-green)]/40" : "border-[var(--color-separator)]",
      raised && st.kind !== "overdue" && "bg-[var(--color-bg-2)]", raised && "shadow-[var(--shadow-card)]")}>
      <div className="p-4 flex-1 min-w-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-sm">{c.title}{c.optional && <span className="text-[var(--color-label-3)] font-normal"> · if it applies</span>}</div>
          <div className="text-xs text-[var(--color-label-2)] mt-0.5">{c.period} · due <span className="num">{day(c.due)}</span> · <span className="num">{c.ref}</span></div>
          <div className="text-xs text-[var(--color-label-2)] mt-1">{c.what}</div>
        </div>
        <div className="shrink-0 text-right">
          {st.kind === "filed" ? <Pill tone="ready">filed {st.f?.filed_on ? day(st.f.filed_on) : ""}</Pill> : st.kind === "overdue" ? <Pill tone="alert">{st.days}d overdue</Pill> : <Pill tone="pending">{st.days === 0 ? "today" : `in ${st.days}d`}</Pill>}
        </div>
      </div>
      {st.kind === "filed" && st.f?.ack_no && <div className="mt-2 text-xs text-[var(--color-label-2)]" data-ack>ARN <span className="num text-[var(--color-label)] break-all">{st.f.ack_no}</span></div>}
      {open && st.kind !== "filed" && (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 mt-3" data-marking>
          <Field label="Filed on"><input type="date" className="num" value={filedOn} onChange={(e) => setFiledOn(e.target.value)} /></Field>
          <Field label="ARN / acknowledgement"><input className="num" value={ack} onChange={(e) => setAck(e.target.value)} placeholder="optional" /></Field>
        </div>
      )}
      </div>
      <CardStrip actions={actions} data-file-actions />
    </div>
  );
}

/* ── Calendar: the whole financial year ───────────────────────────────────── */
function Calendar({ fy, go, calendar, status, today, onFile, onUndo, pending }: { fy: string; go: (q: Record<string, string>) => void; calendar: CalendarItem[]; status: (c: CalendarItem) => { kind: string; f?: Filing; days?: number }; today: string; onFile: (c: CalendarItem, filedOn: string, ack: string) => void; onUndo: (c: CalendarItem) => void; pending: boolean }) {
  const [showOptional, setShowOptional] = useState(false);
  const y = Number(fy.slice(0, 4));
  const list = calendar.filter((c) => showOptional || !c.optional);
  const byMonth = list.reduce((m, c) => { const k = c.due.slice(0, 7); (m[k] ??= []).push(c); return m; }, {} as Record<string, CalendarItem[]>);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <button className="h-10 w-10 grid place-items-center rounded-xl bg-[var(--color-fill)]" onClick={() => go({ fy: `${y - 1}-${String(y % 100).padStart(2, "0")}` })} aria-label="Previous year"><ChevronLeft size={16} /></button>
        <h3 className="text-xl min-w-[160px]">FY {fy}</h3>
        <button className="h-10 w-10 grid place-items-center rounded-xl bg-[var(--color-fill)]" onClick={() => go({ fy: `${y + 1}-${String((y + 2) % 100).padStart(2, "0")}` })} aria-label="Next year"><ChevronRight size={16} /></button>
        <label className="ml-auto flex items-center gap-2 text-sm"><input type="checkbox" checked={showOptional} onChange={(e) => setShowOptional(e.target.checked)} /> Show optional items</label>
      </div>
      {Object.entries(byMonth).map(([m, items]) => (
        <div key={m}>
          <div className="eyebrow mb-2">{monthLabel(m)}</div>
          <div className="grid lg:grid-cols-2 gap-3">{items.map((c) => <FileRow key={c.form + c.period} c={c} st={status(c)} onFile={onFile} onUndo={onUndo} pending={pending} today={today} raised />)}</div>
        </div>
      ))}
    </div>
  );
}

/* ── Documents: the register of certificates and filings ─────────────────── */
/** The stored copy is a PDF or a photo up to 20 MB (the bucket's own limit). It goes from the browser straight into the private
 *  `compliance` bucket under this property's folder — storage RLS lets only the owner or a manager write there — and saveDoc records
 *  the path. A server action would cap it at 2 MB. The file's kind is read from its first bytes, not its name. */
const FILE_MAX = 20 * 1024 * 1024;
const fileKind = (b: Uint8Array): { mime: string; ext: string } | null =>
  b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 ? { mime: "application/pdf", ext: "pdf" }
  : b[0] === 0xff && b[1] === 0xd8 ? { mime: "image/jpeg", ext: "jpg" } : b[0] === 0x89 && b[1] === 0x50 ? { mime: "image/png", ext: "png" }
  : b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 ? { mime: "image/webp", ext: "webp" } : null;
const fmtMB = (n: number) => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
async function putDocFile(restaurantId: string, file: File): Promise<{ path?: string; mime?: string; error?: string }> {
  if (file.size > FILE_MAX) return { error: "The copy is over 20 MB — scan it smaller." };
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer()); const kind = fileKind(head);
  if (!kind) return { error: "Attach a PDF or a JPG, PNG or WebP photo." };
  const stem = file.name.replace(/\.[^.]+$/, "").replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "copy";
  const path = `${restaurantId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}/${stem}.${kind.ext}`;
  const up = await browserClient().storage.from("compliance").upload(path, file, { contentType: kind.mime, upsert: false });
  if (up.error) return { error: /row-level security|unauthori[sz]ed|403|policy/i.test(up.error.message) ? "Only the owner or a manager can store documents." : up.error.message };
  return { path, mime: kind.mime };
}

function Documents({ docs, today, pending, onSave, onDelete, restaurantId, nasKept, canFile }: { docs: Doc[]; today: string; pending: boolean; onSave: (fd: FormData) => void; onDelete: (id: string) => void; restaurantId: string; nasKept: boolean; canFile: boolean }) {
  const [fileMsg, setFileMsg] = useState<string | null>(null); const [uploading, setUploading] = useState(false); const [dropFile, setDropFile] = useState(false);
  const openCopy = async (d: Doc) => { const r = await docFileUrl(d.id); if (r.url) window.open(r.url, "_blank", "noopener"); else setFileMsg(r.error ?? "The copy could not be opened."); };
  const [edit, setEdit] = useState<Partial<Doc> | null>(null);
  const kindOf = (k: string) => DOC_KINDS.find((x) => x.key === k);
  const held = new Set(docs.map((d) => d.kind));
  const essentials = DOC_KINDS.filter((k) => ["gst_reg", "pan", "fssai", "trade_licence", "shop_estab"].includes(k.key) && !held.has(k.key));
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2"><h3 className="text-xl">On file</h3><Button data-kbd-new className="ml-auto" onClick={() => setEdit({ kind: "gst_reg", title: kindOf("gst_reg")?.label })}><Plus size={15} /> Add a document</Button></div>
      {essentials.length > 0 && <Card><div className="card-title"><h3>Not on file yet</h3></div><div className="flex flex-wrap gap-2">{essentials.map((k) => <button key={k.key} className="chip" onClick={() => setEdit({ kind: k.key, title: k.label })}>+ {k.label}</button>)}</div></Card>}
      {docs.length === 0 ? <p className="text-sm text-[var(--color-label-2)]">No documents yet</p> : (
        <div className="grid md:grid-cols-2 gap-3">{docs.map((d) => { const k = kindOf(d.kind); const left = d.expires_on ? daysBetween(today, d.expires_on) : null; return (
          /* the card's actions are its footer strip, edge to edge (CardStrip): Open copy on a soft
             green when there is a link, Edit, Remove in red — they were three small text links */
          <Card key={d.id} className="!p-0 overflow-hidden flex flex-col" data-doc={d.kind}>
            <div className="p-4 flex items-start gap-3 flex-1 min-w-0">
              <span className="h-10 w-10 rounded-xl bg-[var(--color-fill)] grid place-items-center shrink-0"><FileText size={17} /></span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold leading-snug line-clamp-2">{d.title}</div>
                {/* the number is what an officer asks for at the counter: it wraps, it is never "124…" */}
                <div className="text-xs text-[var(--color-label-2)] mt-0.5 break-words">{k?.label ?? d.kind}{d.number && <> · <span className="num text-[var(--color-label)] break-all">{d.number}</span></>}{d.period && ` · ${d.period}`}</div>
                <div className="text-xs text-[var(--color-label-2)] mt-1">{d.issuer && `${d.issuer} · `}{d.issued_on && `issued ${day(d.issued_on)}`}{d.expires_on && ` · expires ${day(d.expires_on)}`}</div>
                {d.notes && <div className="text-xs mt-1">{d.notes}</div>}
                {d.file_path && <div className="text-xs mt-1.5 flex items-center gap-1.5 flex-wrap text-[var(--color-label-2)]" data-doc-file><Paperclip size={12} aria-hidden /><span className="truncate max-w-[220px]">{d.file_name ?? "copy"}</span>{d.file_bytes ? <span className="num">· {fmtMB(d.file_bytes)}</span> : null}{nasKept && <span className="chip !py-0 !px-1.5 !text-[11px] inline-flex items-center gap-1" title="A copy is also on the NAS set up in Master control"><HardDrive size={10} aria-hidden /> on the NAS</span>}</div>}
              </div>
              {left !== null && <Pill tone={left < 0 ? "alert" : left <= 30 ? "preparing" : "ready"}>{left < 0 ? "expired" : left <= 60 ? `${left}d` : "valid"}</Pill>}
            </div>
            <CardStrip data-doc-actions actions={[
              ...(d.file_path ? [{ key: "download", label: "Download", icon: <Download />, tone: "go", disabled: !canFile, onClick: () => void openCopy(d), aria: `Download the stored copy of ${d.title}` } satisfies StripAction] : []),
              ...(d.url ? [{ key: "open", label: d.file_path ? "Open link" : "Open copy", icon: <ExternalLink />, tone: d.file_path ? undefined : "go", href: d.url, external: true, aria: `Open the copy of ${d.title}` } satisfies StripAction] : []),
              { key: "edit", label: "Edit", icon: <Pencil />, onClick: () => setEdit(d), aria: `Edit ${d.title}` },
              { key: "remove", label: "Remove", icon: <Trash2 />, tone: "red", disabled: pending, onClick: async () => { if (await ask({ title: "Remove from register?", body: `"${d.title}" leaves the register.`, ok: "Remove", tone: "danger", icon: "trash" })) onDelete(d.id); }, aria: `Remove ${d.title}` },
            ]} />
          </Card>); })}</div>
      )}
      <Sheet open={!!edit} onClose={() => { setEdit(null); setDropFile(false); setFileMsg(null); }} title={edit?.id ? "Edit document" : "Add a document"}>
        <form className="space-y-4" action={async (fd) => {
          const f = fd.get("file"); fd.delete("file");
          if (f instanceof File && f.size > 0) {
            setUploading(true); const r = await putDocFile(restaurantId, f); setUploading(false);
            if (r.error || !r.path) { setFileMsg(r.error ?? "The copy could not be stored."); return; }
            fd.set("file_path", r.path); fd.set("file_name", f.name.slice(0, 160)); fd.set("file_bytes", String(f.size)); fd.set("file_mime", r.mime ?? "");
          } else if (dropFile) fd.set("remove_file", "1");
          setFileMsg(null); setDropFile(false); onSave(fd); setEdit(null); }}>
          {edit?.id && <input type="hidden" name="id" value={edit.id} />}
          <Field label="What is it" hint={kindOf(edit?.kind ?? "other")?.hint}><select name="kind" defaultValue={edit?.kind ?? "gst_reg"} onChange={(e) => setEdit({ ...edit, kind: e.target.value, title: edit?.title || kindOf(e.target.value)?.label })}>{DOC_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></Field>
          <Field label="Title"><input name="title" value={edit?.title ?? ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} required placeholder="e.g. FSSAI licence" /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Number"><input name="number" className="num" defaultValue={edit?.number ?? ""} /></Field><Field label="Issued by"><input name="issuer" defaultValue={edit?.issuer ?? ""} placeholder="e.g. FSSAI" /></Field></div>
          <div className="grid grid-cols-2 gap-3"><Field label="Issued on"><input name="issued_on" type="date" className="num" defaultValue={edit?.issued_on ?? ""} /></Field><Field label="Expires on" hint="Blank = never expires"><input name="expires_on" type="date" className="num" defaultValue={edit?.expires_on ?? ""} /></Field></div>
          <Field label="Period" hint="Returns, e.g. 2026-08"><input name="period" className="num" defaultValue={edit?.period ?? ""} /></Field>
          {canFile && <Field label="Stored copy" hint={nasKept ? "PDF or photo, up to 20 MB — kept with your data and copied to the NAS" : "PDF or photo, up to 20 MB — kept with your data"}>
            {edit?.file_path && !dropFile ? <div className="flex items-center gap-2 text-sm flex-wrap" data-doc-file-current><Paperclip size={14} aria-hidden /><span className="truncate max-w-[240px]">{edit.file_name ?? "copy"}</span>{edit.file_bytes ? <span className="num text-[var(--color-label-2)]">{fmtMB(edit.file_bytes)}</span> : null}
              <button type="button" className="chip ml-auto" onClick={() => setDropFile(true)}>Replace or remove</button></div>
            : <input type="file" name="file" accept="application/pdf,image/png,image/jpeg,image/webp" data-doc-file-input />}
            {dropFile && edit?.file_path && <p className="text-xs text-[var(--color-label-2)] mt-1">Choose a new file, or save to remove the stored copy.</p>}
          </Field>}
          <Field label="Copy link" hint="DigiLocker, Drive…"><input name="url" defaultValue={edit?.url ?? ""} placeholder="https://…" /></Field>
          <Field label="Notes"><input name="notes" defaultValue={edit?.notes ?? ""} /></Field>
          {fileMsg && <p className="text-sm text-[var(--color-red)]" role="alert">{fileMsg}</p>}
          <Button className="w-full" disabled={pending || uploading}>{uploading ? "Storing the copy…" : "Save"}</Button>
        </form>
      </Sheet>
    </div>
  );
}

/* ── Profile: how the property is registered, and who signs for it ───────── */
function Profile({ r, role, pending, onSave }: { r: Rest; role: string; pending: boolean; onSave: (fd: FormData) => void }) {
  const [scheme, setScheme] = useState(r.gst_scheme ?? "regular");
  return (
    <form className="grid lg:grid-cols-2 gap-4 items-start" action={onSave}>
      <Card>
        <div className="card-title"><h3><Landmark size={18} className="inline mr-2 -mt-1" />GST registration</h3></div>
        <div className="space-y-4">
          <Field label="Scheme" hint={scheme === "composition" ? "5% of turnover; dining GST 0" : scheme === "unregistered" ? "Bills print without tax" : "File GSTR-1 and GSTR-3B"}>
            <select name="gst_scheme" value={scheme} onChange={(e) => setScheme(e.target.value)}><option value="regular">Regular</option><option value="composition">Composition (Sec 10)</option><option value="unregistered">Not registered</option></select></Field>
          {scheme === "regular" && <Field label="Filing period" hint="QRMP: up to ₹5 crore"><select name="gst_period" defaultValue={r.gst_monthly === false ? "quarterly" : "monthly"}><option value="monthly">Monthly</option><option value="quarterly">Quarterly (QRMP)</option></select></Field>}
          <Field label="GSTIN" hint="15 characters"><input name="gstin" className="num uppercase" defaultValue={r.gstin ?? ""} placeholder="33ABCDE1234F1Z5" maxLength={15} /></Field>
          <Field label="Legal name" hint="As on the certificate"><input name="legal_name" defaultValue={r.legal_name ?? ""} placeholder={r.name} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="PAN"><input name="pan" className="num uppercase" defaultValue={r.pan ?? ""} placeholder="ABCDE1234F" maxLength={10} /></Field>
            <Field label="State"><select name="gst_state_code" defaultValue={r.gst_state_code ?? ""}><option value="">From the GSTIN</option>{Object.entries(GST_STATES).map(([c, s]) => <option key={c} value={c}>{c} · {s.name}</option>)}</select></Field>
          </div>
          <Field label="FSSAI licence number" hint="14 digits, on bills"><input name="fssai_no" className="num" defaultValue={r.fssai_no ?? ""} maxLength={14} /></Field>
        </div>
      </Card>
      <div className="space-y-4">
        <Card>
          <div className="card-title"><h3><UserRound size={18} className="inline mr-2 -mt-1" />Chartered Accountant</h3></div>
          <div className="space-y-4">
            <Field label="Name"><input name="ca_name" defaultValue={r.ca_name ?? ""} /></Field>
            <Field label="Firm"><input name="ca_firm" defaultValue={r.ca_firm ?? ""} /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="ICAI membership no."><input name="ca_membership_no" className="num" defaultValue={r.ca_membership_no ?? ""} /></Field><Field label="Phone"><PhoneInput name="ca_phone" defaultValue={r.ca_phone ?? ""} /></Field></div>
            <Field label="Email"><input name="ca_email" type="email" defaultValue={r.ca_email ?? ""} /></Field>
          </div>
        </Card>
        <Button className="w-full" size="lg" disabled={pending || !["owner", "manager"].includes(role)}>Save</Button>
        {!["owner", "manager"].includes(role) && <p className="footnote text-center">Owner or manager only</p>}
      </div>
    </form>
  );
}
