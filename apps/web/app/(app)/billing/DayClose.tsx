"use client";
import { useEffect, useState, useTransition } from "react";
import { Lock, Copy, Check, MessageCircle } from "lucide-react";
import { Button, Sheet, Field, Flip, useToast } from "@/components/ui";
import { shiftExpected, shiftClose, type ShiftExpected } from "./actions";
import { needsLine } from "@/lib/offline/sync";
import { formatINR } from "@/lib/format";
import { copyText } from "@/lib/clipboard";

/**
 * Shift close in sixty seconds: what the tills should hold from the day's bills, what was counted,
 * the difference, and one paragraph the owner can read on WhatsApp.
 */
export function DayClose({ today, lastClosed }: { today: string; lastClosed: string | null }) {
  const [open, setOpen] = useState(false); const [e, setE] = useState<ShiftExpected | null>(null); const [counted, setCounted] = useState(""); const [float, setFloat] = useState("2000"); const [note, setNote] = useState("");
  const [done, setDone] = useState<{ summary: string; variance: number } | null>(null); const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition(); const toast = useToast();
  useEffect(() => { if (!open) return; setDone(null); needsLine(() => shiftExpected()).then((r) => { if ("expected" in r && r.expected) setE(r.expected); else toast(("error" in r && r.error) || "Could not read the till", "err"); }); }, [open, toast]);
  /* 0208: measured against what the drawer should hold — the server's own figure (cash sales + the front desk's cash + cash in
     − cash out). It used cash sales alone, so with a float top-up or a guest's cash at check-out the preview said "over"
     while the close the server recorded said exact. */
  const drawer = e ? Number(e.cash_drawer ?? e.cash) : 0;
  const variance = e && counted !== "" ? Number(counted) - Number(float || 0) - drawer : null;
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Lock size={16} /> Close shift</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Close the shift" wide>
        {!e ? <div className="shimmer h-24" /> : done ? (
          <div className="space-y-5">
            <div className="flip-row justify-center"><Flip value={Math.abs(Math.round(done.variance))} label={done.variance < -0.5 ? "short" : done.variance > 0.5 ? "over" : "exact"} tone={Math.abs(done.variance) < 1 ? "live" : done.variance < 0 ? "alert" : undefined} /></div>
            <p className="text-[15px] leading-relaxed rounded-2xl bg-[var(--color-fill)] p-4">{done.summary}</p>
            <div className="flex gap-2"><Button className="flex-1" onClick={() => { copyText(done.summary); setCopied(true); }}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy"}</Button><a href={`https://wa.me/?text=${encodeURIComponent(done.summary)}`} target="_blank" rel="noreferrer" className="btn btn-outline flex-1 justify-center"><MessageCircle size={16} /> WhatsApp</a><Button variant="gray" onClick={() => setOpen(false)}>Done</Button></div>
          </div>
        ) : (
          <form className="space-y-5" onSubmit={(ev) => { ev.preventDefault(); start(async () => { const r = await needsLine(() => shiftClose(Number(counted), Number(float || 0), note, today)); if ("error" in r) toast(r.error ?? "Could not close", "err"); else setDone({ summary: r.summary, variance: r.variance }); }); }}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[["Cash", e.cash], ["UPI", e.upi], ["Card", e.card], ["Total", e.total]].map(([k, v]) => <div key={String(k)} className="feather p-4"><div className="text-xs text-steel">{k}</div><div className="num text-2xl mt-1">{formatINR(Number(v))}</div></div>)}
            </div>
            {/* what else is in the drawer besides the bills' cash (0208): the front desk's takings, and cash in / out */}
            {(Number(e.desk_total ?? 0) > 0 || Number(e.cash_in ?? 0) > 0 || Number(e.cash_out ?? 0) > 0) && (
              <p className="text-sm" data-drawer-parts>
                {Number(e.desk_total ?? 0) > 0 && <>Front desk <b className="num">{formatINR(Number(e.desk_total))}</b> (cash <span className="num">{formatINR(Number(e.desk_cash ?? 0))}</span>)</>}
                {Number(e.desk_total ?? 0) > 0 && (Number(e.cash_in ?? 0) > 0 || Number(e.cash_out ?? 0) > 0) && " · "}
                {(Number(e.cash_in ?? 0) > 0 || Number(e.cash_out ?? 0) > 0) && <>Cash in <span className="num">{formatINR(Number(e.cash_in ?? 0))}</span>, out <span className="num">{formatINR(Number(e.cash_out ?? 0))}</span></>}
                {" · "}drawer should hold <b className="num">{formatINR(drawer)}</b> + float
              </p>
            )}
            <p className="text-sm text-steel">{e.bills} bills since {new Date(e.since).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}{e.open_orders > 0 && <> · <b className="text-chili">{e.open_orders} orders still open</b></>}{e.unpaid > 0 && <> · <b className="text-chili" data-unpaid>{e.unpaid} bills unpaid{e.unpaid_due !== undefined && <>, <span className="num">{formatINR(Number(e.unpaid_due))}</span> due</>}{Number(e.part_paid ?? 0) > 0 && <> ({e.part_paid} part paid)</>}</b></>}{lastClosed && <> · last closed {lastClosed}</>}</p>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Cash in till (₹)" hint="Including float"><input type="number" inputMode="decimal" className="num !text-xl" value={counted} onChange={(x) => setCounted(x.target.value)} required autoFocus /></Field>
              <Field label="Float for tomorrow (₹)"><input type="number" inputMode="decimal" className="num !text-xl" value={float} onChange={(x) => setFloat(x.target.value)} /></Field>
            </div>
            {variance !== null && <div className={`rounded-2xl p-4 flex items-center gap-4 ${Math.abs(variance) < 1 ? "bg-[var(--color-green-2)]" : "bg-[var(--color-red-2)]"}`}><span className="num text-3xl">{Math.abs(variance) < 1 ? "Exact" : `${formatINR(Math.abs(variance))} ${variance < 0 ? "short" : "over"}`}</span><span className="text-sm text-steel">vs {formatINR(drawer)} expected in the drawer</span></div>}
            <Field label="Anything to explain"><textarea rows={2} value={note} onChange={(x) => setNote(x.target.value)} placeholder="e.g. Gas ₹1,100 from till" /></Field>
            <Button className="w-full !h-[52px] !text-base" disabled={pending || counted === ""}><Lock size={16} /> Close shift</Button>
          </form>
        )}
      </Sheet>
    </>
  );
}
