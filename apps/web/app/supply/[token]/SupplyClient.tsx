"use client";
/** One order, for the supplier: what is wanted, what they can send, the price. Big fields, English and Tamil, one button. */
import { useState, useTransition } from "react";
import { CircleCheck, Send } from "lucide-react";
import { Button, cn } from "@/components/ui";
import { fmtDate, formatINR } from "@/lib/format";
import { asSaid, knownFor } from "@/lib/pantry/read";
import { supplyReply } from "./actions";

type Line = { id: string; name: string; unit: string; qty: number; offer_qty: number | null; offer_cost: number | null };
export type Supply = { property: string; po_no: number; supplier: string | null; needed: string | null; note: string | null; open: boolean; status: string; replied_at: string | null; reply_note: string | null; lines: Line[] };
const f = (n: number) => String(Math.round(Number(n) * 1000) / 1000);
const money = (n: number | null) => (n !== null && Number(n) > 0 ? String(Number(n)) : "");

export function SupplyClient({ token, order }: { token: string; order: Supply }) {
  const [rows, setRows] = useState(() => order.lines.map((l) => ({ ...l, q: f(l.offer_qty ?? l.qty), c: money(l.offer_cost) })));
  const [note, setNote] = useState(order.reply_note ?? ""); const [done, setDone] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (id: string, p: Partial<(typeof rows)[number]>) => { setDone(false); setRows((r) => r.map((x) => (x.id === id ? { ...x, ...p } : x))); };
  const total = rows.reduce((t, r) => t + (Number(r.q) || 0) * (Number(r.c) || 0), 0);
  const bad = rows.some((r) => r.q.trim() === "" || !(Number(r.q) >= 0) || (r.c !== "" && !(Number(r.c) >= 0)));
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6 pb-32 space-y-4" data-supply={order.open ? "open" : "closed"}>
      <header>
        <p className="text-[13px] font-semibold text-[var(--color-label-2)]">Order PO-{order.po_no}{order.supplier ? ` · ${order.supplier}` : ""}</p>
        <h1 className="font-display text-[28px] leading-tight">{order.property}</h1>
        {order.needed && <p className="mt-1 text-[14.5px]">Needed on <b>{fmtDate(order.needed)}</b> <span className="text-[var(--color-label-2)]">· தேவைப்படும் நாள்</span></p>}
        {order.note && <p className="mt-1 text-[14px] text-[var(--color-label-2)]">{order.note}</p>}
      </header>
      {!order.open && <p className="feather !rounded-[18px] p-4 text-[15px] font-semibold" data-closed>{order.status === "received" ? "This order has been delivered. Thank you!" : "This order is closed. Please call the restaurant."}<span className="block mt-1 text-[13.5px] font-normal text-[var(--color-label-2)]">{order.status === "received" ? "பொருள் வந்து சேர்ந்தது. நன்றி!" : "இந்த ஆர்டர் முடிந்துவிட்டது. உணவகத்தை அழைக்கவும்."}</span></p>}
      {order.open && <p className="text-[14px] text-[var(--color-label-2)]">Fill what you can send and the price of one. <span className="block">நீங்கள் தர முடிந்த அளவும், ஒன்றின் விலையும் எழுதவும்.</span></p>}
      <ul className="space-y-2.5">{rows.map((r) => { const ta = knownFor(r.name)?.ta; return (
        <li key={r.id} className="feather !rounded-[18px] p-3.5" data-supply-line={r.name}>
          <div className="flex items-baseline justify-between gap-3"><span className="min-w-0"><b className="block text-[16px] truncate">{r.name}</b>{ta && <span className="block text-[13px] text-[var(--color-label-2)]">{ta}</span>}</span><span className="shrink-0 text-[14px] text-[var(--color-label-2)]">wants <b className="num text-[var(--color-label)]">{f(r.qty)} {r.unit}{asSaid(r.qty, r.unit)}</b></span></div>
          <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2.5">
            <label className="min-w-0"><span className={cn("block mb-1 text-[12.5px] font-semibold", Number(r.q) < Number(r.qty) ? "text-[var(--color-orange)]" : "text-[var(--color-label-2)]")}>I can send ({r.unit})</span><input type="number" inputMode="decimal" min="0" step="0.001" disabled={!order.open} value={r.q} onChange={(e) => set(r.id, { q: e.target.value })} className="num w-full !h-12 !text-[17px]" data-qty /></label>
            <label className="min-w-0"><span className="block mb-1 text-[12.5px] font-semibold text-[var(--color-label-2)]">Price of {r.unit === "pcs" ? "one" : `1 ${r.unit}`} (₹)</span><input type="number" inputMode="decimal" min="0" step="0.01" disabled={!order.open} value={r.c} onChange={(e) => set(r.id, { c: e.target.value })} className="num w-full !h-12 !text-[17px]" data-price /></label>
          </div>
        </li>); })}</ul>
      {order.open && <label className="block"><span className="block mb-1 text-[13px] font-semibold text-[var(--color-label-2)]">Anything to say? · ஏதாவது சொல்ல வேண்டுமா?</span><input value={note} maxLength={300} onChange={(e) => { setDone(false); setNote(e.target.value); }} className="w-full !h-12" data-supply-note /></label>}
      {order.open && <div className="fixed inset-x-0 bottom-0 bg-[var(--color-bg)] border-t border-[var(--color-separator)] px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-xl space-y-2">
          {err && <p role="alert" className="text-[14px] font-semibold text-[var(--color-red)]">{err}</p>}
          {done ? <p role="status" className="flex items-center gap-2 min-h-12 text-[15.5px] font-bold" data-supply-done><CircleCheck size={22} className="text-[var(--color-green)] shrink-0" aria-hidden /> Sent. Thank you! · அனுப்பியாச்சு, நன்றி!</p>
            : <Button size="lg" className="w-full" disabled={pending || bad} loading={pending} data-supply-send onClick={() => start(async () => {
              setErr(null);
              try { const r = await supplyReply(token, rows.map((x) => ({ id: x.id, qty: Number(x.q), cost: x.c === "" ? null : Number(x.c) })), note.trim()); if ("error" in r) setErr(r.error); else setDone(true); }
              catch { setErr("No internet. Please try again."); }
            })}><Send size={18} aria-hidden /> Send{total > 0 ? ` · ${formatINR(total)}` : ""}</Button>}
        </div></div>}
    </main>
  );
}
