"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { GST_STATES, modulesFor } from "@dineflow/shared";
import { buildGstr1, istDate, monthWindow, type Gstr1Input, type Gstr1Item, type TaxPart } from "@/lib/gstr1";
import type { SaleDay, Expense, StayInvoice, CreditVoucher } from "@/lib/tally";

const bump = () => ["/tax", "/settings", "/billing", "/invoices", "/admin/compliance"].forEach((p) => revalidatePath(p));
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const dateOrNull = (v: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** The registration the property files under, and the CA who signs for it. */
export async function saveTaxProfile(fd: FormData) {
  // The screen says only the owner or a manager may change these; hold that here too, not just on the button.
  const session = await requireSession();
  if (!["owner", "manager"].includes(session.profile.role)) return { error: "Only the owner or a manager can change this." };
  const s = await createClient();
  const gstin = str(fd, "gstin").toUpperCase(), pan = str(fd, "pan").toUpperCase();
  // GSTIN: 2-digit state · 10-character PAN · entity number · Z · check character
  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return { error: "GSTIN must be 15 characters, e.g. 33ABCDE1234F1Z5." };
  if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) return { error: "PAN must be 10 characters, e.g. ABCDE1234F." };
  if (gstin && pan && gstin.slice(2, 12) !== pan) return { error: "GSTIN and PAN don't match — GSTIN characters 3 to 12 are the PAN." };
  const scheme = str(fd, "gst_scheme");
  if (!["regular", "composition", "unregistered"].includes(scheme)) return { error: "Choose a GST scheme." };
  if (scheme !== "unregistered" && !gstin) return { error: "A registered business needs its GSTIN here." };
  const chosen = str(fd, "gst_state_code");
  if (chosen && !GST_STATES[chosen]) return { error: "Choose a state from the list." };
  if (chosen && gstin && gstin.slice(0, 2) !== chosen) return { error: `The GSTIN starts with ${gstin.slice(0, 2)} (${GST_STATES[gstin.slice(0, 2)]?.name ?? "unknown state"}) but the state chosen is ${chosen} (${GST_STATES[chosen].name}). Pick "From the GSTIN" or correct one of them.` };
  const state = chosen || (gstin ? gstin.slice(0, 2) : "");
  const { error } = await s.from("restaurants").update({
    gstin: gstin || null, legal_name: str(fd, "legal_name") || null, pan: pan || null, gst_scheme: scheme, gst_state_code: state || null,
    gst_monthly: str(fd, "gst_period") !== "quarterly", fssai_no: str(fd, "fssai_no") || null,
    ca_name: str(fd, "ca_name") || null, ca_firm: str(fd, "ca_firm") || null, ca_membership_no: str(fd, "ca_membership_no") || null,
    ca_email: str(fd, "ca_email") || null, ca_phone: str(fd, "ca_phone") || null,
  }).eq("id", session.restaurant.id);
  if (error) return { error: error.message };
  bump(); return { ok: true };
}

/** One statutory document: what it is, its number, when it expires, and where the signed copy lives. */
export async function saveDoc(fd: FormData) {
  const s = await createClient(); const id = str(fd, "id");
  const row = {
    kind: str(fd, "kind") || "other", title: str(fd, "title"), number: str(fd, "number") || null, issuer: str(fd, "issuer") || null,
    issued_on: dateOrNull(str(fd, "issued_on")), expires_on: dateOrNull(str(fd, "expires_on")), period: str(fd, "period") || null,
    url: str(fd, "url") || null, notes: str(fd, "notes") || null,
  };
  if (!row.title) return { error: "Give the document a title." };
  // 0189: the signed copy itself. The browser put it in the private `compliance` bucket under this property's folder (storage RLS:
  // owner or manager, own folder only); here only a path inside that folder is recorded, and a replaced or removed copy is deleted.
  const session = await requireSession(); const folder = `${session.restaurant.id}/`;
  const filePath = str(fd, "file_path"), dropFile = str(fd, "remove_file") === "1";
  if (filePath && (!filePath.startsWith(folder) || filePath.includes(".."))) return { error: "That file is not in this property's folder." };
  const file = filePath ? { file_path: filePath, file_name: str(fd, "file_name").slice(0, 160) || filePath.split("/").pop()!, file_bytes: Math.max(0, Number(str(fd, "file_bytes")) || 0), file_mime: str(fd, "file_mime").slice(0, 80) || null }
    : dropFile ? { file_path: null, file_name: null, file_bytes: null, file_mime: null } : {};
  const old = id && (filePath || dropFile) ? (await s.from("compliance_docs").select("file_path").eq("id", id).maybeSingle()).data?.file_path : null;
  if (row.url && !/^https?:\/\//i.test(row.url)) return { error: "The link should start with http:// or https://." };
  const { error } = await (id ? s.from("compliance_docs").update({ ...row, ...file }).eq("id", id) : s.from("compliance_docs").insert({ ...row, ...file }));
  if (error) return { error: error.message };
  if (old && old !== filePath && old.startsWith(folder)) await s.storage.from("compliance").remove([old]);
  bump(); return { ok: true };
}
export async function deleteDoc(id: string) {
  const s = await createClient();
  const was = (await s.from("compliance_docs").select("file_path").eq("id", id).maybeSingle()).data?.file_path;
  const { error } = await s.from("compliance_docs").delete().eq("id", id);
  if (error) return { error: error.message };
  if (was) await s.storage.from("compliance").remove([was]);   // 0189: the stored copy goes with the entry
  bump(); return { ok: true };
}
/** A five-minute link to the stored copy of a document (0189) — the bucket is private, so the browser never has a lasting address. */
export async function docFileUrl(id: string): Promise<{ url?: string; error?: string }> {
  const s = await createClient();
  const { data: d } = await s.from("compliance_docs").select("file_path").eq("id", id).maybeSingle();
  if (!d?.file_path) return { error: "No copy is stored for this document." };
  const { data, error } = await s.storage.from("compliance").createSignedUrl(d.file_path, 300, { download: true });
  if (error || !data?.signedUrl) return { error: /unauthori[sz]ed|403|not allowed|security/i.test(error?.message ?? "") ? "Only the owner or a manager can open stored documents." : error?.message ?? "The copy could not be opened." };
  return { url: data.signedUrl };
}

/** Records that a return was filed: the date and the acknowledgement number from the portal. */
export async function markFiled(form: string, period: string, dueOn: string, filedOn: string, ack: string) {
  const s = await createClient(); const session = await requireSession();
  const filed = dateOrNull(filedOn); if (!filed) return { error: "Enter the date it was filed." };
  if (!dateOrNull(dueOn) || !form || !period) return { error: "That return could not be identified." };
  // restaurant_id is part of the conflict key, so it is set here rather than left to the insert trigger.
  const { error } = await s.from("compliance_filings").upsert(
    { restaurant_id: session.restaurant.id, form, period, due_on: dueOn, filed_on: filed, ack_no: ack.trim() || null, updated_at: new Date().toISOString() },
    { onConflict: "restaurant_id,form,period" });
  if (error) return { error: error.message };
  bump(); return { ok: true };
}
export async function unmarkFiled(form: string, period: string) {
  const s = await createClient(); const { error } = await s.from("compliance_filings").delete().eq("form", form).eq("period", period);
  if (error) return { error: error.message }; bump(); return { ok: true };
}

/** A period's paid dining bills a day and its expenses, for the Tally file (0105 tally_days; owner or manager).
 *  Since 2026-11-09 also the period's credit notes (a Credit Note voucher each) and each day's packing & delivery
 *  charges (0146 bills.charges), which go to the sales ledger — tally_days carries neither, so they are read here,
 *  pinned to the property for the master. 0221: and each day's liquor and its VAT (bills.vat_base / vat), the same way —
 *  the liquor after the discount without its share of the service charge goes to Liquor Sales, the VAT to Output VAT. */
export async function tallyDays(from: string, to: string) {
  const s = await createClient();
  const { data, error } = await s.rpc("tally_days", { p_from: from, p_to: to });
  if (error) return { error: error.message };
  const session = await requireSession(); const rid = session.restaurant.id;
  const pin = pinTo(session.isAdmin, rid);
  const out = data as { sales: SaleDay[]; expenses: Expense[]; stays: StayInvoice[]; credits?: CreditVoucher[] };
  const [cns, charged, barBills] = await Promise.all([
    // 2026-12-17: paged, and a failed read is said — a file without its refunds would put the period's sales too high
    allRows((a, b) => pin(s.from("credit_notes").select("id, cn_no, amount, taxable, cgst, sgst, vat_base, vat, refund_method, created_at, bills(bill_no)"))
      .gte("created_at", `${from}T00:00:00+05:30`).lt("created_at", `${nextDay(to)}T00:00:00+05:30`).order("created_at").order("cn_no").range(a, b))
      .catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })),
    // 2026-12-17 (T6): paged too, and a failed read is said — it was one 1,000-row call whose error was dropped, so a busy
    // quarter's packing & delivery past the first 1,000 bills (or all of it, on a failed read) never reached the sales ledger
    allRows((a, b) => pin(s.from("bills").select("paid_at, charges")).eq("status", "paid").gt("charges", 0)
      .gte("paid_at", `${from}T00:00:00+05:30`).lt("paid_at", `${nextDay(to)}T00:00:00+05:30`).order("bill_no").range(a, b))
      .catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })),
    // 0221: paged — a bar has more than PostgREST's 1,000 rows of liquor bills in a quarter. A missing column is a database
    // without the bar (no bill has liquor there); any other failure is said, not passed over as "no VAT"
    allRows((a, b) => pin(s.from("bills").select("paid_at, subtotal, discount_amount, promise_waived, service_charge, promise_fee, charges, vat_base, vat")).eq("status", "paid").neq("vat_base", 0)
      .gte("paid_at", `${from}T00:00:00+05:30`).lt("paid_at", `${nextDay(to)}T00:00:00+05:30`).order("bill_no").range(a, b))
      .catch((e: unknown) => (missingColumn(e) ? [] : { error: e instanceof Error ? e.message : String(e) })),
  ]);
  if (!Array.isArray(cns)) return { error: cns.error };
  if (!Array.isArray(charged)) return { error: charged.error };
  if (!Array.isArray(barBills)) return { error: barBills.error };
  out.credits = (cns as unknown as { id: string; cn_no: number; amount: number; taxable: number; cgst: number; sgst: number; vat_base?: number | null; vat?: number | null; refund_method: string; created_at: string; bills: { bill_no: number } | null }[])
    .map((c) => ({ id: c.id, no: c.cn_no, day: istDate(c.created_at), amount: Number(c.amount), taxable: Number(c.taxable), cgst: Number(c.cgst), sgst: Number(c.sgst), vat_base: Number(c.vat_base ?? 0), vat: Number(c.vat ?? 0), method: c.refund_method, bill_no: c.bills?.bill_no ?? null }));
  const byDay = new Map<string, number>();
  for (const b of charged as unknown as { paid_at: string; charges: number }[]) { const d = istDate(b.paid_at); byDay.set(d, Math.round(((byDay.get(d) ?? 0) + Number(b.charges)) * 100) / 100); }
  for (const d of out.sales ?? []) d.charges = byDay.get(String(d.day).slice(0, 10)) ?? 0;
  const bar = new Map<string, { liquor: number; vat: number }>();
  for (const b of barBills as unknown as { paid_at: string; subtotal: number; discount_amount: number; promise_waived: number | null; service_charge: number; promise_fee: number | null; charges: number | null; vat_base: number; vat: number }[]) {
    // the bill's base (generate_bill), and the liquor's part of it less its share of the service charge
    const base = Number(b.subtotal) - Number(b.discount_amount) - Number(b.promise_waived ?? 0) + Number(b.service_charge) + Number(b.promise_fee ?? 0) + Number(b.charges ?? 0);
    const liquor = base > 0 ? Number(b.vat_base) * (base - Number(b.service_charge)) / base : 0;
    const d = istDate(b.paid_at), cur = bar.get(d) ?? { liquor: 0, vat: 0 };
    bar.set(d, { liquor: Math.round((cur.liquor + Math.round(liquor * 100) / 100) * 100) / 100, vat: Math.round((cur.vat + Number(b.vat)) * 100) / 100 });
  }
  for (const d of out.sales ?? []) { const x = bar.get(String(d.day).slice(0, 10)); if (x) { d.liquor = x.liquor; d.vat = x.vat; } }
  return { ok: true as const, data: out as { sales: SaleDay[]; expenses: Expense[]; stays: StayInvoice[]; credits: CreditVoucher[] } };
}
/** The master's read, pinned to the property it is standing in (lib/scoped.ts); anyone else's rows are already only theirs (RLS). */
const pinTo = (isAdmin: boolean, rid: string) => <Q>(q: Q): Q => (isAdmin ? (q as unknown as { eq: (c: string, v: string) => Q }).eq("restaurant_id", rid) : q);
const nextDay = (ymd: string) => new Date(new Date(ymd + "T00:00:00Z").getTime() + 86400000).toISOString().slice(0, 10);

/* ── GSTR-1 (2026-11-09): the month's documents, shaped by lib/gstr1.ts ───────────────────────────────────────────────
   Who may ask is who may open Tax at all — the same `modulesFor` test the (app) layout applies to /tax (owner, manager,
   supervisor by their ceilings; nobody else holds "tax") — or the master. The master's reads are pinned to the property
   it is standing in (lib/scoped.ts): bills, invoices and credit notes are read through RLS, so every other login already
   sees only its own. PostgREST answers at most 1,000 rows a call; a busy month has more bills, so every list is paged. */
type Row = Record<string, unknown>;
const PAGE = 1000;
async function allRows<T extends Row>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += PAGE) {
    const { data, error } = await page(i, i + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? [])); if (!data || data.length < PAGE) return out;
  }
}
const num = (v: unknown) => Number(v ?? 0) || 0;
/** 0221: a column the bar's migration adds is not there yet — read on as before (no bill has liquor without it) */
const missingColumn = (e: unknown) => /does not exist|schema cache|could not find/i.test(e instanceof Error ? e.message : String(e ?? ""));
const parts = (tl: unknown): TaxPart[] | null => Array.isArray(tl) ? (tl as Row[]).map((l) => ({ rate: num(l.rate), taxable: num(l.base ?? l.taxable), cgst: num(l.cgst), sgst: num(l.sgst) })) : null;

/** The month's GSTR-1 JSON for the portal's offline tool, and the figures in it. */
export async function gstr1Month(month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) return { error: "Choose a month." };
  const session = await requireSession(); const r = session.restaurant;
  const mods = modulesFor(r.property_type, session.profile.role, r.enabled_modules ?? null, session.profile.allowed_modules ?? null);
  if (!mods.includes("tax") && !session.isAdmin) return { error: "Only the owner, a manager or a supervisor can build the return." };
  const s = await createClient(); const rid = r.id; const w = monthWindow(month);
  const pin = pinTo(session.isAdmin, rid);
  try {
    const [bills, invoices, credits, series, invoiceNos, vatRows] = await Promise.all([
      allRows((a, b) => pin(s.from("bills").select("id, bill_no, order_id, paid_at, subtotal, discount_amount, service_charge, promise_fee, charges, cgst, sgst, total, tax_lines, gst_by_operator"))
        .eq("status", "paid").gte("paid_at", w.fromTs).lt("paid_at", w.toTs).order("bill_no").range(a, b)),
      allRows((a, b) => pin(s.from("invoices").select("id, invoice_no, kind, bill_id, guest_gstin, guest_name, lines, subtotal, discount, cgst, sgst, total, status, issued_at, vat_base, vat"))
        .or("kind.in.(stay,facility),guest_gstin.not.is.null").gte("issued_at", w.fromTs).lt("issued_at", w.toTs).order("invoice_no").range(a, b)),
      allRows((a, b) => pin(s.from("credit_notes").select("id, cn_no, bill_id, invoice_id, amount, taxable, cgst, sgst, tax_lines, vat_base, vat, created_at"))
        .gte("created_at", w.fromTs).lt("created_at", w.toTs).order("cn_no").range(a, b)),
      allRows((a, b) => pin(s.from("bills").select("bill_no, status")).gte("created_at", w.fromTs).lt("created_at", w.toTs).order("bill_no").range(a, b)),
      allRows((a, b) => pin(s.from("invoices").select("invoice_no, status")).gte("issued_at", w.fromTs).lt("issued_at", w.toTs).order("invoice_no").range(a, b)),
      // 0221: each paid bill's liquor share and the VAT on it — outside GST; null before the migration
      allRows((a, b) => pin(s.from("bills").select("id, vat_base, vat")).eq("status", "paid").gte("paid_at", w.fromTs).lt("paid_at", w.toTs).neq("vat_base", 0).order("bill_no").range(a, b))
        .catch((e) => { if (missingColumn(e)) return null; throw e; }),
    ]);
    const vatOf = new Map((vatRows ?? []).map((v) => [String(v.id), { base: num(v.vat_base), vat: num(v.vat) }]));
    // the dishes on each bill's order, for the HSN table (order_items.hsn / gst_rate are the dish's at the time, 0146)
    const orderIds = [...new Set(bills.filter((b) => !b.gst_by_operator).map((b) => String(b.order_id)))];
    const items: Row[] = []; const ITEMS = "order_id, qty, price_snapshot, hsn, gst_rate, status, name_snapshot, menu_items(hsn)";
    for (let i = 0; i < orderIds.length; i += 150) {
      const ids = orderIds.slice(i, i + 150);
      // 0221: a dish with a VAT rate is liquor (outside GST, kept out of the HSN table) — the column is read only once it is there
      items.push(...(vatRows
        ? await allRows((a, b) => pin(s.from("order_items").select(`${ITEMS}, vat_rate`)).in("order_id", ids).neq("status", "cancelled").range(a, b))
        : await allRows((a, b) => pin(s.from("order_items").select(ITEMS)).in("order_id", ids).neq("status", "cancelled").range(a, b))));
    }
    const itemsByOrder = new Map<string, Gstr1Item[]>();
    for (const it of items) {
      const mi = it.menu_items as { hsn?: string | null } | null; const list = itemsByOrder.get(String(it.order_id)) ?? []; itemsByOrder.set(String(it.order_id), list);
      list.push({ hsn: (it.hsn as string | null) ?? mi?.hsn ?? null, name: String(it.name_snapshot ?? ""), qty: num(it.qty), value: Math.round(num(it.price_snapshot) * num(it.qty) * 100) / 100, rate: it.gst_rate == null ? null : num(it.gst_rate),
        ...(it.vat_rate != null ? { liquor: true } : {}) });
    }
    // which operator a 9(5) bill came through — a label for the CA; the file needs the operator's GSTIN, which is not held
    const ecoIds = bills.filter((b) => b.gst_by_operator).map((b) => String(b.id)); const operatorOf = new Map<string, string>();
    if (ecoIds.length) {
      const { data: ops } = await s.from("bills").select("id, orders(order_channels(kind, label))").in("id", ecoIds.slice(0, 1000));
      for (const o of (ops ?? []) as unknown as { id: string; orders: { order_channels: { kind: string; label: string } | null } | null }[]) {
        const ch = o.orders?.order_channels; if (ch) operatorOf.set(o.id, ch.label || ch.kind);
      }
    }
    // a credit note's buyer is the buyer on its bill's tax invoice (which may have been issued in another month)
    const invGstin = new Map(invoices.map((i) => [String(i.id), (i.guest_gstin as string | null) ?? null]));
    const missing = [...new Set(credits.map((c) => c.invoice_id as string | null).filter((id): id is string => !!id && !invGstin.has(id)))];
    if (missing.length) {
      const { data: more } = await s.from("invoices").select("id, guest_gstin").in("id", missing.slice(0, 1000));
      for (const i of (more ?? []) as { id: string; guest_gstin: string | null }[]) invGstin.set(i.id, i.guest_gstin);
    }
    const defaultRate = num(r.gst_rate);
    const input: Gstr1Input = {
      gstin: r.gstin ?? "", stateCode: r.gst_state_code ?? (r.gstin ?? "").slice(0, 2), month, defaultRate,
      bills: bills.map((b) => {
        // 0146: the bill's tax per rate; an older bill as gst_summary reads it — one part at its blended rate. 0221: a bill that is
        // all liquor records no GST part (tax_lines []) and must not fall back to one — its value is a non-GST supply (vatBase)
        const base = num(b.subtotal) - num(b.discount_amount) + num(b.service_charge);
        const tl = parts(b.tax_lines); const v = vatOf.get(String(b.id));
        return {
          id: String(b.id), no: num(b.bill_no), date: istDate(String(b.paid_at)), total: num(b.total), byOperator: !!b.gst_by_operator, operator: operatorOf.get(String(b.id)) ?? null,
          parts: tl && (tl.length || v) ? tl : [{ rate: base > 0 ? Math.round(((num(b.cgst) + num(b.sgst)) / base) * 1000) / 10 : 0, taxable: Math.round(base * 100) / 100, cgst: num(b.cgst), sgst: num(b.sgst) }],
          items: itemsByOrder.get(String(b.order_id)) ?? [],
          ...(v ? { vatBase: v.base, vat: v.vat } : {}),
        };
      }),
      invoices: invoices.filter((i) => String(i.status ?? "") !== "void").map((i) => ({
        id: String(i.id), no: num(i.invoice_no), kind: String(i.kind) as "stay" | "facility" | "dining", date: istDate(String(i.issued_at)), billId: (i.bill_id as string | null) ?? null,
        buyerGstin: (i.guest_gstin as string | null) ?? null, buyerName: (i.guest_name as string | null) ?? null,
        lines: (Array.isArray(i.lines) ? (i.lines as Row[]) : []).map((l) => ({ sac: (l.sac as string | null) ?? null, description: String(l.description ?? ""), qty: num(l.qty), taxable: num(l.taxable ?? l.amount), rate: num(l.gst_rate), gst: num(l.gst),
          ...(l.liquor === true ? { liquor: true } : {}) })),
        // 0225: a stay invoice's liquor (charged to the room) is outside GST — out of its taxable value, reported as non-GST
        taxable: Math.round((num(i.subtotal) - num(i.discount) - num(i.vat_base)) * 100) / 100, cgst: num(i.cgst), sgst: num(i.sgst), total: num(i.total),
        ...(num(i.vat_base) !== 0 ? { vatBase: num(i.vat_base), vat: num(i.vat) } : {}),
      })),
      creditNotes: credits.map((c) => ({
        id: String(c.id), no: num(c.cn_no), date: istDate(String(c.created_at)), amount: num(c.amount), taxable: num(c.taxable), cgst: num(c.cgst), sgst: num(c.sgst),
        parts: parts(c.tax_lines), buyerGstin: c.invoice_id ? invGstin.get(String(c.invoice_id)) ?? null : null,
        ...(num(c.vat_base) || num(c.vat) ? { vatBase: num(c.vat_base), vat: num(c.vat) } : {}),   // 0226
      })),
      documents: {
        bills: series.map((b) => ({ no: num(b.bill_no), cancelled: String(b.status) === "void" })),
        invoices: invoiceNos.filter((i) => String(i.status ?? "") !== "void").map((i) => num(i.invoice_no)),
        creditNotes: credits.map((c) => num(c.cn_no)),
      },
    };
    const built = buildGstr1(input);
    return { ok: true as const, ...built };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not read the month." };
  }
}
/** The company and ledger names the Tally file uses (0105 tally_settings_save; owner or manager). */
export async function saveTallyNames(company: string, ledgers: Record<string, string>) {
  const s = await createClient();
  const { error } = await s.rpc("tally_settings_save", { p_company: company, p_ledgers: ledgers });
  if (error) return { error: error.message };
  revalidatePath("/tax"); return { ok: true as const };
}
