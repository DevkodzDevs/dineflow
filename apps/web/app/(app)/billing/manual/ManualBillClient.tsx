"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { markBusy } from "@/lib/buildGate";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { Plus, Trash2, UserRound, Armchair, ShoppingBag, ReceiptText, WifiOff, X } from "lucide-react";
import { Button, Segmented, PhoneInput, cn } from "@/components/ui";
import { formatINR } from "@/lib/format";
import { okPhone } from "@/lib/phone";
import { useOffline } from "@/lib/offline/OfflineProvider";
import { rowValue, rowProblem, type ManualRow } from "@/lib/manualBilling";
import { sendOrQueue, enqueue } from "@/lib/offline/sync";
import type { OrderShow } from "@/lib/offline/local";
import { manualOrder } from "../actions";

/**
 * The Manual bill screen (0198). Rows of item · qty · rate, typed. Enter walks name → qty → rate → the next row (a new one at
 * the end), so a whole bill is typed without the mouse; Ctrl Enter or F10 makes the bill. The rows are kept on this device
 * until the bill is made (df-manual-draft), and the last items typed here come back as one-tap chips with their price
 * (df-manual-recent) — a small hotel types the same tea and meals all day. Offline (0199) the bill is kept on the device and
 * paid on /billing/local; it is numbered when it reaches the server.
 */
const DRAFT = "df-manual-draft", RECENT = "df-manual-recent";
type Recent = { name: string; price: number };
const blank = (): ManualRow => ({ key: crypto.randomUUID(), name: "", qty: "1", price: "" });

export function ManualBillClient({ gstNote }: { gstNote: string }) {
  const router = useRouter();
  const { online } = useOffline();
  // the first row's key is fixed: a random one differs between the server's render and the browser's, and the row is found by it
  const [rows, setRows] = useState<ManualRow[]>([{ key: "r0", name: "", qty: "1", price: "" }]);
  /* lines being typed are work in hand: no reload onto a new build under them (lib/buildGate.ts, 2026-12-01) */
  const typing = rows.some((r) => r.name.trim() || r.price.trim());
  useEffect(() => { markBusy("manual-bill", typing); return () => markBusy("manual-bill", false); }, [typing]);
  const [type, setType] = useState<"dine_in" | "takeaway">("dine_in");
  const [guestOpen, setGuestOpen] = useState(false);
  const [guest, setGuest] = useState({ name: "", phone: "" });
  const [recent, setRecent] = useState<Recent[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [loaded, setLoaded] = useState(false);
  const clientId = useRef<string>("");
  const grid = useRef<HTMLDivElement>(null);

  // the draft and the recent items are this device's, read after mount so the server's render and the first client render agree
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null") as { at: number; rows: ManualRow[]; type: "dine_in" | "takeaway"; guest: { name: string; phone: string } } | null;
      if (d && Date.now() - d.at < 12 * 3600e3 && Array.isArray(d.rows) && d.rows.length) {
        setRows(d.rows.map((r) => ({ key: crypto.randomUUID(), name: String(r.name ?? ""), qty: String(r.qty ?? "1"), price: String(r.price ?? "") })));
        if (d.type === "takeaway") setType("takeaway");
        if (d.guest?.name || d.guest?.phone) { setGuest(d.guest); setGuestOpen(true); }
      }
      setRecent((JSON.parse(localStorage.getItem(RECENT) ?? "[]") as Recent[]).filter((x) => x && typeof x.name === "string").slice(0, 12));
    } catch { /* private mode: the screen works, nothing is kept */ }
    clientId.current = crypto.randomUUID();
    setLoaded(true);
    setTimeout(() => grid.current?.querySelector<HTMLInputElement>("[data-manual-name]")?.focus(), 50);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      const started = rows.some((r) => r.name.trim() || r.price.trim());
      if (!started && !guest.name && !guest.phone) localStorage.removeItem(DRAFT);
      else localStorage.setItem(DRAFT, JSON.stringify({ at: Date.now(), rows, type, guest }));
    } catch {}
  }, [rows, type, guest, loaded]);

  const set = (key: string, patch: Partial<ManualRow>) => { setErr(null); setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r))); };
  /* the cursor moves at once, not a moment later: a fast typist's next keys would land in the field being left */
  const focus = (key: string, field: "name" | "qty" | "price") =>
    grid.current?.querySelector<HTMLInputElement>(`[data-manual-row="${key}"] [data-manual-${field}]`)?.select();
  const addRow = (after?: string, fill?: Recent) => {
    const r = { ...blank(), ...(fill ? { name: fill.name, price: String(fill.price) } : {}) };
    // drawn now (flushSync), so the new row's field is there to take the cursor before the next key
    flushSync(() => setRows((rs) => {
      // a chip fills the first empty row rather than leaving a blank one above it
      if (fill) { const i = rs.findIndex((x) => !x.name.trim() && !x.price.trim()); if (i >= 0) { const n = [...rs]; n[i] = { ...n[i], name: fill.name, price: String(fill.price), qty: "1" }; r.key = n[i].key; return n; } }
      const i = after ? rs.findIndex((x) => x.key === after) : rs.length - 1;
      const n = [...rs]; n.splice(i + 1, 0, r); return n;
    }));
    focus(r.key, fill ? "qty" : "name");
  };
  const remove = (key: string) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : [blank()]));
  const step = (e: React.KeyboardEvent<HTMLInputElement>, r: ManualRow, field: "name" | "qty" | "price") => {
    if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (field === "name") focus(r.key, "qty");
    else if (field === "qty") focus(r.key, "price");
    else { const i = rows.findIndex((x) => x.key === r.key); if (i < rows.length - 1) focus(rows[i + 1].key, "name"); else addRow(r.key); }
  };

  const filled = rows.map((r) => ({ r, v: rowValue(r), p: rowProblem(r) }));
  const good = filled.filter((x) => x.v).map((x) => x.v!);
  const total = good.reduce((t, l) => t + l.amount, 0);
  const count = good.reduce((t, l) => t + l.qty, 0);
  const problem = filled.find((x) => x.p)?.p ?? null;

  // one bill at a time: a second press (or a held key) while the first is on its way would send the same bill twice
  const sending = useRef(false);
  const make = () => { if (sending.current) return; sending.current = true; start(async () => { try { await makeNow(); } finally { sending.current = false; } }); };
  const makeNow = async () => {
    setErr(null);
    if (problem) return setErr(problem);
    if (!good.length) return setErr("Add at least one item");
    if (guest.phone && !okPhone(guest.phone)) { setGuestOpen(true); return setErr("The guest's phone needs all 10 digits"); }
    const lines = good.map((l) => ({ name: l.name, qty: l.qty, price: l.price }));
    const cid = clientId.current;
    // the items typed here become one-tap chips next time, newest first, by name; the draft is done with
    const keep = () => {
      try {
        const next = [...good.map((l) => ({ name: l.name, price: l.price })), ...recent].filter((x, i, a) => a.findIndex((y) => y.name.toLowerCase() === x.name.toLowerCase()) === i).slice(0, 12);
        localStorage.setItem(RECENT, JSON.stringify(next)); localStorage.removeItem(DRAFT);
      } catch {}
    };
    /* 0199 (the owner: "manual billing must work offline too"). With no line — or a send that gets no answer — the bill is kept
       on this device: the outbox sends it with the moment it was typed and this client id (sent twice = one order), and the
       offline bill (/billing/local) takes the payment now. The bill gets its number in the sequence when it reaches the server,
       as every bill made offline does (GST wants an unbroken run). */
    const show: OrderShow = { type, table_id: null, where: guest.name.trim() || "Manual bill", customer: guest.name.trim() || null,
      lines: lines.map((l) => ({ name: l.name, qty: l.qty, price: l.price, gstRate: null })) };
    const r = await sendOrQueue(
      () => manualOrder({ lines, type, customer: { name: guest.name || undefined, phone: guest.phone || undefined }, client_id: cid }),
      () => enqueue("manual_order", { lines: lines.map((l) => ({ manual: true, ...l })), type, customer: { name: guest.name.trim() || null, phone: guest.phone || null },
        client_id: cid, placed_at: new Date().toISOString() }, `Manual bill · ${count} item${count === 1 ? "" : "s"}`, show));
    if (!r) { keep(); router.push(`/billing/local?c=${cid}`); return; }
    if ("error" in r) return setErr(r.error!);
    keep();
    router.push(`/billing/${r.orderId}`);
  };
  const makeRef = useRef(make); makeRef.current = make;
  // Ctrl/⌘ Enter and F10 make the bill from any field on this screen (Keys.tsx leaves both to it)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Enter" && (e.ctrlKey || e.metaKey)) || e.key === "F10") {
        e.preventDefault();
        if (e.repeat || sending.current || document.querySelector("[role=dialog]")) return;
        makeRef.current();
      }
    };
    addEventListener("keydown", onKey); return () => removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)] items-start" data-manual-bill>
      <div className="card p-4 sm:p-5 min-w-0">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Segmented value={type} onChange={setType} className="min-w-0" options={[
            { value: "dine_in", label: <span className="inline-flex items-center gap-1.5" data-manual-type="dine_in"><Armchair size={15} aria-hidden /> Eat here</span> },
            { value: "takeaway", label: <span className="inline-flex items-center gap-1.5" data-manual-type="takeaway"><ShoppingBag size={15} aria-hidden /> Parcel</span> },
          ]} />
          <button type="button" onClick={() => setGuestOpen((v) => !v)} aria-expanded={guestOpen} data-manual-guest data-kbd-customer
            className={cn("ml-auto min-h-11 px-3.5 rounded-full inline-flex items-center gap-1.5 text-[14px] font-semibold", guestOpen || guest.name || guest.phone ? "bg-[var(--color-green-2)] text-[var(--color-label)]" : "bg-[var(--color-fill)] text-[var(--color-label-2)]")}>
            <UserRound size={15} aria-hidden /><span className="truncate max-w-[12rem]">{guest.name || (guest.phone ? guest.phone : "Guest")}</span>
          </button>
        </div>
        {guestOpen && (
          <div className="grid gap-3 sm:grid-cols-2 mb-4" data-manual-guest-panel>
            <label className="block min-w-0"><span className="text-[12px] font-semibold text-[var(--color-label-2)]">Name</span>
              <input value={guest.name} onChange={(e) => setGuest((g) => ({ ...g, name: e.target.value }))} maxLength={80} placeholder="Optional" className="mt-1" /></label>
            <label className="block min-w-0"><span className="text-[12px] font-semibold text-[var(--color-label-2)]">Phone</span>
              <PhoneInput value={guest.phone} onValue={(v: string) => setGuest((g) => ({ ...g, phone: v }))} className="mt-1" /></label>
          </div>
        )}

        {/* the rows: a table from sm, stacked fields on a phone */}
        <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_88px_120px_110px_44px] gap-2 px-1 pb-2 text-[11px] font-semibold uppercase tracking-[.1em] text-[var(--color-label-3)]" aria-hidden>
          <span>Item</span><span className="text-right">Qty</span><span className="text-right">Rate ₹</span><span className="text-right">Amount</span><span />
        </div>
        <div ref={grid} className="space-y-2" data-manual-rows>
          {filled.map(({ r, v, p }, i) => (
            <div key={r.key} data-manual-row={r.key} data-bad={(p && (r.name.trim() || r.price.trim()) && r.price.trim()) ? "" : undefined}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] sm:grid-cols-[minmax(0,1fr)_88px_120px_110px_44px] gap-2 items-center rounded-2xl sm:rounded-none p-2 sm:p-0 bg-[var(--color-bg-2)] sm:bg-transparent">
              <input value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} onKeyDown={(e) => step(e, r, "name")} maxLength={80}
                placeholder={i === 0 ? "Item — e.g. Meals" : "Item"} aria-label={`Item ${i + 1}`} data-manual-name className="col-span-2 sm:col-span-1 min-w-0" />
              {/* on a phone the column heads are gone, so each box names itself in its corner */}
              <label className="relative block min-w-0">
                <span className="sm:hidden absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold uppercase tracking-[.08em] text-[var(--color-label-3)] pointer-events-none" aria-hidden>Qty</span>
                <input value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value.replace(/[^\d]/g, "").slice(0, 3) })} onKeyDown={(e) => step(e, r, "qty")}
                  inputMode="numeric" aria-label={`Quantity of item ${i + 1}`} data-manual-qty className="num text-right w-full min-w-0" />
              </label>
              <label className="relative block min-w-0 max-sm:col-start-2 max-sm:row-start-2">
                <span className="sm:hidden absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold uppercase tracking-[.08em] text-[var(--color-label-3)] pointer-events-none" aria-hidden>Rate ₹</span>
                <input value={r.price} onChange={(e) => set(r.key, { price: e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 9) })} onKeyDown={(e) => step(e, r, "price")}
                  inputMode="decimal" placeholder="0" aria-label={`Rate of item ${i + 1}`} data-manual-price className="num text-right w-full min-w-0" />
              </label>
              <span className="num text-right text-[15px] font-semibold max-sm:hidden" data-manual-amount>{v ? formatINR(v.amount) : "—"}</span>
              <button type="button" onClick={() => remove(r.key)} aria-label={`Remove item ${i + 1}`} data-manual-remove
                className="h-11 w-11 rounded-xl grid place-items-center text-[var(--color-label-2)] hover:text-[var(--color-red)] hover:bg-[var(--color-fill)] max-sm:row-start-1 max-sm:col-start-3"><Trash2 size={16} /></button>
              <span className="sm:hidden num text-right text-[14px] font-semibold col-start-3 row-start-2 self-center pr-1 truncate">{v ? formatINR(v.amount, { whole: v.amount % 1 === 0 }) : ""}</span>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => addRow()} data-manual-add className="mt-3 min-h-11 px-4 rounded-xl inline-flex items-center gap-2 text-[14px] font-semibold border border-dashed border-[var(--color-separator)] text-[var(--color-label-2)] hover:text-[var(--color-label)] hover:border-[var(--color-tint)]">
          <Plus size={16} aria-hidden /> Add line <span className="hidden sm:inline-flex"><kbd className="kbd">Enter</kbd></span>
        </button>

        {recent.length > 0 && (
          <div className="mt-5" data-manual-recent>
            <div className="text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--color-label-3)] mb-2">Typed before</div>
            <div className="flex flex-wrap gap-2">
              {recent.map((x) => (
                <span key={x.name} className="inline-flex items-center rounded-full bg-[var(--color-fill)] min-w-0">
                  <button type="button" onClick={() => addRow(undefined, x)} className="min-h-11 pl-3.5 pr-2 inline-flex items-center gap-1.5 text-[14px] font-semibold min-w-0" data-manual-chip>
                    <Plus size={13} aria-hidden className="text-[var(--color-tint)] shrink-0" /><span className="truncate max-w-[10rem]">{x.name}</span><span className="num text-[12.5px] font-medium text-[var(--color-label-2)]">{formatINR(x.price, { whole: x.price % 1 === 0 })}</span>
                  </button>
                  <button type="button" aria-label={`Forget ${x.name}`} onClick={() => { const n = recent.filter((y) => y.name !== x.name); setRecent(n); try { localStorage.setItem(RECENT, JSON.stringify(n)); } catch {} }}
                    className="h-11 w-9 grid place-items-center text-[var(--color-label-3)] hover:text-[var(--color-label)]"><X size={13} /></button>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <aside className="card p-5 min-w-0 lg:sticky lg:top-24" data-manual-summary>
        <div className="flex items-center gap-2 text-[var(--color-label-2)] text-[13px] font-semibold"><ReceiptText size={16} aria-hidden /> {count} item{count === 1 ? "" : "s"} · {type === "takeaway" ? "Parcel" : "Eat here"}</div>
        <div className="mt-3 flex items-baseline justify-between gap-3">
          <span className="text-[14px] text-[var(--color-label-2)]">Items total</span>
          <span className="num text-[30px] font-semibold leading-none" data-manual-total>{formatINR(total)}</span>
        </div>
        <p className="mt-2 text-xs text-[var(--color-label-2)]">{gstNote}</p>
        {err && <p className="mt-3 text-[13px] font-semibold text-[var(--color-red)]" role="alert" data-manual-err>{err}</p>}
        {!online && <p className="mt-3 text-[13px] font-semibold text-[var(--color-orange)] inline-flex items-center gap-1.5" data-manual-offline><WifiOff size={14} aria-hidden /> Offline · kept on this device, numbered when online</p>}
        <Button size="lg" className="w-full mt-4" onClick={make} disabled={pending || !good.length} loading={pending} data-manual-make>
          Make bill
        </Button>
        <p className="mt-3 text-xs text-[var(--color-label-2)]"><span className="hidden sm:inline"><kbd className="kbd">F10</kbd> or <kbd className="kbd">Ctrl</kbd> <kbd className="kbd">Enter</kbd> · then</span><span className="sm:hidden">Then</span> discount, payment and print — as any bill.</p>
      </aside>
    </div>
  );
}
