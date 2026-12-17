"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { modulesFor } from "@dineflow/shared";
import { wrote, GSTIN_RE } from "@/lib/wrote";
import { buildEinvoices, type EinvBuyerAddress, type EinvInvoice } from "@/lib/einvoice";
export async function diningInvoice(billId: string, guest: { name?: string; phone?: string; gstin?: string }) {
  const s = await createClient(); const { data, error } = await s.rpc("generate_dining_invoice", { p_bill_id: billId, p_guest_name: guest.name || null, p_guest_phone: guest.phone || null, p_guest_gstin: guest.gstin || null });
  if (error) return { error: error.message }; revalidatePath("/invoices"); return { ok: true, id: data as string };
}
export async function stayInvoice(bookingId: string, gstin?: string) {
  const s = await createClient(); const { data, error } = await s.rpc("generate_stay_invoice", { p_booking_id: bookingId, p_guest_gstin: gstin || null });
  if (error) return { error: error.message }; revalidatePath("/invoices"); return { ok: true, id: data as string };
}
export async function updateInvoiceGuest(id: string, guest: { name?: string; phone?: string; gstin?: string }) {
  // a GSTIN on a tax invoice is the buyer's claim to input tax credit: it must at least be shaped like one
  const gstin = (guest.gstin ?? "").trim().toUpperCase() || null;
  if (gstin && !GSTIN_RE.test(gstin)) return { error: "Wrong GSTIN. It needs 15 characters, like 33ABCDE1234F1Z5." };
  const s = await createClient();
  const bad = wrote(await s.from("invoices").update({ guest_name: guest.name || null, guest_phone: guest.phone || null, guest_gstin: gstin }).eq("id", id).select("id"), "That invoice could not be changed.");
  if (bad) return bad; revalidatePath(`/invoices/${id}`); return { ok: true };
}

/* ── GST e-invoice JSON (INV-01, schema 1.1) — lib/einvoice.ts shapes it ─────────────────────────────────────────────────
   One invoice (`ids`) or a date range of B2B invoices (an invoice with a buyer GSTIN). Nothing is written and nothing is
   sent: the person uploads the file on the e-invoice portal. The invoice stores only the buyer's name, phone and GSTIN, so
   the buyer's address comes from the guest record of a stay and from what the person typed (`buyers`, kept in their
   browser and passed back by GSTIN) — what is still missing is listed. Who may ask: whoever may open Invoices or Tax. */
type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0) || 0;
const nextDay = (ymd: string) => new Date(new Date(ymd + "T00:00:00Z").getTime() + 86400000).toISOString().slice(0, 10);
const istDay = (ts: string) => new Date(new Date(ts).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const missingCol = (e: unknown) => /does not exist|schema cache|could not find/i.test(e instanceof Error ? e.message : String(e ?? ""));

export async function einvoiceJson(q: { ids?: string[]; from?: string; to?: string; buyers?: Record<string, EinvBuyerAddress> }) {
  const ids = (q.ids ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
  const range = !ids.length;
  if (range && !(/^\d{4}-\d{2}-\d{2}$/.test(q.from ?? "") && /^\d{4}-\d{2}-\d{2}$/.test(q.to ?? "") && q.from! <= q.to!)) return { error: "Choose the days." };
  if (range && (new Date(q.to!).getTime() - new Date(q.from!).getTime()) / 86400000 > 400) return { error: "Choose at most a year at a time." };
  const session = await requireSession(); const r = session.restaurant;
  const mods = modulesFor(r.property_type, session.profile.role, r.enabled_modules ?? null, session.profile.allowed_modules ?? null);
  if (!mods.includes("invoices") && !mods.includes("tax") && !session.isAdmin) return { error: "Only someone who can open Invoices or Tax can build the e-invoice file." };
  // the master's reads are pinned to the property it stands in; every other login already sees only its own (RLS)
  const pin = <T,>(x: T): T => (session.isAdmin ? (x as unknown as { eq: (c: string, v: string) => T }).eq("restaurant_id", r.id) : x);
  const s = await createClient();
  const cols = (vat: boolean) => `id, invoice_no, kind, bill_id, guest_name, guest_gstin, lines, subtotal, discount, cgst, sgst, round_off, total, status, issued_at${vat ? ", vat_base, vat" : ""}, bookings(guests(address))`;
  const PAGE = 1000;
  try {
    const read = async (vat: boolean): Promise<Row[]> => {
      const out: Row[] = [];
      for (let i = 0; ; i += PAGE) {
        let qy = pin(s.from("invoices").select(cols(vat)));
        qy = range ? qy.not("guest_gstin", "is", null).gte("issued_at", `${q.from}T00:00:00+05:30`).lt("issued_at", `${nextDay(q.to!)}T00:00:00+05:30`) : qy.in("id", ids);
        const { data, error } = await qy.order("invoice_no").range(i, i + PAGE - 1);
        if (error) throw new Error(error.message);
        out.push(...((data ?? []) as unknown as Row[])); if (!data || data.length < PAGE) return out;
      }
    };
    // 0221/0225 add vat_base / vat; a database without them has no liquor on any invoice
    const rows = await read(true).catch((e) => { if (missingCol(e)) return read(false); throw e; });
    const billIds = [...new Set(rows.map((i) => i.bill_id as string | null).filter((x): x is string => !!x))]; const operator = new Set<string>();
    for (let i = 0; i < billIds.length; i += 150) {
      const { data } = await pin(s.from("bills").select("id, gst_by_operator")).in("id", billIds.slice(i, i + 150)).eq("gst_by_operator", true);
      for (const b of (data ?? []) as { id: string }[]) operator.add(b.id);
    }
    const invoices: EinvInvoice[] = rows.map((i) => {
      const bk = i.bookings as { guests?: { address?: string | null } | { address?: string | null }[] | null } | null;
      const g = bk?.guests; const address = (Array.isArray(g) ? g[0]?.address : g?.address) ?? null;
      return {
        id: String(i.id), no: num(i.invoice_no), kind: String(i.kind) as "stay" | "facility" | "dining", date: istDay(String(i.issued_at)), status: (i.status as string | null) ?? null,
        buyerGstin: (i.guest_gstin as string | null) ?? null, buyerName: (i.guest_name as string | null) ?? null, buyerAddressText: address,
        lines: (Array.isArray(i.lines) ? (i.lines as Row[]) : []).map((l) => ({ description: String(l.description ?? ""), qty: num(l.qty), rate: num(l.rate), amount: num(l.amount),
          taxable: l.taxable == null ? null : num(l.taxable), gstRate: num(l.gst_rate), gst: num(l.gst), sac: (l.sac as string | null) ?? null, ...(l.liquor === true ? { liquor: true } : {}) })),
        subtotal: num(i.subtotal), discount: num(i.discount), cgst: num(i.cgst), sgst: num(i.sgst), roundOff: num(i.round_off), total: num(i.total),
        vatBase: num(i.vat_base), vat: num(i.vat), byOperator: !!i.bill_id && operator.has(String(i.bill_id)),
      };
    });
    const built = buildEinvoices({
      seller: { gstin: r.gstin, legalName: r.legal_name ?? null, name: r.name, address: r.address, pincode: r.pincode ?? null, district: r.district ?? null, stateCode: r.gst_state_code ?? null, scheme: r.gst_scheme ?? null },
      invoices, buyers: q.buyers ?? {}, tag: range ? `${q.from!.replaceAll("-", "")}_${q.to!.replaceAll("-", "")}` : undefined,
    });
    return { ok: true as const, ...built, asked: invoices.length, range };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not read the invoices." };
  }
}
