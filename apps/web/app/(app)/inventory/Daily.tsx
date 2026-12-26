"use client";
/** The sheets behind the Pantry's one card (2026-12-27, Smart Pantry): what came, tomorrow's order, the night's questions, and what
 *  the pantry noticed. Loaded after the page has painted. Nothing here orders, receives or counts without a person's tap. */
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { X, PackageCheck, MessageCircle, Check, ChevronLeft, CircleCheck } from "lucide-react";
import { Button, cn, useToast, ask } from "@/components/ui";
import { formatINR, fmtDate } from "@/lib/format";
import { waTo, type Supplier } from "./Purchasing";
import { setPoStatus } from "./actions";
import { pantryOrder, pantryFixRecipe, pantryLetLearn } from "./pantry";
import { pantryReceiveAnywhere, countAnywhere } from "@/lib/offline/pantry";
import { asSaid } from "@/lib/pantry/read";
import { listenHere } from "@/lib/pantry/ear";
import { getClient } from "@/lib/supabase/lazy";
import { notesOf, type Due, type Plan, type Question, type Smart } from "./Today";

const f = (n: number) => Math.round(Number(n) * 1000) / 1000;
type Done = (r: { id?: string; text: string; queued?: boolean }) => void;

/** One line was short: change that line only. Starts from what the supplier said they would send. */
export function CameSheet({ due, onDone }: { due: Due; onDone: Done }) {
  const [got, setGot] = useState(() => Object.fromEntries(due.lines.map((l) => [l.id, { q: String(f(l.offer_qty ?? l.qty)), c: String(Number(l.offer_cost ?? l.unit_cost)) }])));
  const [pending, start] = useTransition(); const toast = useToast(); const id = useRef(crypto.randomUUID());
  return (
    <div className="space-y-3" data-came-sheet>
      <ul className="space-y-2">{due.lines.map((l) => { const g = got[l.id], less = Number(g.q) < Number(l.qty); return (
        <li key={l.id} className="feather !rounded-[18px] p-3 flex flex-wrap items-center gap-2" data-came-line={l.name}>
          <span className="flex-1 min-w-[8rem]"><span className="block font-bold text-[15px] truncate">{l.name}</span><span className={cn("block text-[12.5px]", less ? "text-[var(--color-orange)] font-bold" : "text-[var(--color-label-2)]")}>asked {f(l.qty)} {l.unit}{l.offer_qty !== null && Number(l.offer_qty) !== Number(l.qty) ? ` · supplier said ${f(l.offer_qty)}` : ""}</span></span>
          <button type="button" onClick={() => setGot({ ...got, [l.id]: { ...g, q: "0" } })} className="!min-h-11 px-3 rounded-xl bg-[var(--color-fill)] text-[13px] font-bold">None</button>
          <span className="flex items-center gap-1.5"><input type="number" inputMode="decimal" min="0" step="0.001" className="num !w-24 !h-11 text-right" value={g.q} aria-label={`${l.name}: how much came`} onChange={(e) => setGot({ ...got, [l.id]: { ...g, q: e.target.value } })} /><b className="text-[13px] text-steel w-7">{l.unit}</b></span>
          <span className="flex items-center gap-1 text-[13px] text-steel">₹<input type="number" inputMode="decimal" min="0" step="0.01" className="num !w-24 !h-11 text-right" value={g.c} aria-label={`${l.name}: price of one ${l.unit}`} onChange={(e) => setGot({ ...got, [l.id]: { ...g, c: e.target.value } })} />/{l.unit}</span>
        </li>); })}</ul>
      <div className="flex justify-between items-baseline"><span className="text-sm text-steel">Total</span><span className="num font-display text-[24px]">{formatINR(due.lines.reduce((t, l) => t + (Number(got[l.id].q) || 0) * (Number(got[l.id].c) || 0), 0))}</span></div>
      <Button size="lg" className="w-full" loading={pending} disabled={pending} data-came-save onClick={() => start(async () => {
        const r = await pantryReceiveAnywhere(id.current, due.id, due.lines.map((l) => ({ id: l.id, received_qty: Math.max(0, Number(got[l.id].q) || 0), unit_cost: Math.max(0, Number(got[l.id].c) || 0) })), due.supplier ?? `Order ${due.po_no}`);
        if ("error" in r) toast(r.error!, "err"); else onDone({ id: id.current, text: "Goods are in the pantry", queued: "queued" in r });
      })}><PackageCheck size={18} aria-hidden /> Save what came</Button>
    </div>
  );
}

/** The order as it stood when the sheet was opened: making it changes the page's own plan, and the Send buttons must stay. Asked for
 *  before the afternoon, when the page has not worked it out, it is worked out here. */
export function OrderNow({ first, ...p }: { first: Plan | null; suppliers: Supplier[]; restaurant: string }) {
  const [plan, setPlan] = useState<Plan | null | "wait" | "off">(first?.groups.length ? first : "wait"), asked = useRef(plan !== "wait");
  useEffect(() => { if (asked.current) return; let on = true; void (async () => { try { const { data, error } = await (await getClient()).rpc("pantry_plan"); if (on) setPlan(error ? "off" : (data as Plan | null)); } catch { if (on) setPlan("off"); } })(); return () => { on = false; }; }, []);
  if (plan === "wait") return <div className="shimmer h-64 rounded-2xl" />;
  if (plan === "off") return <p className="py-6 text-center text-[15px] text-steel">The order needs the internet. Try again when you are online.</p>;
  return plan?.groups.length ? <OrderSheet plan={plan} {...p} /> : <p className="py-6 text-center text-[15px] text-steel">Nothing needs ordering now.</p>;
}

/** Tomorrow's order, by supplier. Make the orders, then one tap on Send for each: WhatsApp opens with the list typed out. */
export function OrderSheet({ plan, suppliers, restaurant }: { plan: Plan; suppliers: Supplier[]; restaurant: string }) {
  const [groups, setGroups] = useState(() => plan.groups.map((g, k) => ({ ...g, k, lines: g.lines.map((l) => ({ ...l, q: String(f(l.qty)) })) })));
  const [made, setMade] = useState<{ id: string; po_no: number; link: string }[] | null>(null); const [sent, setSent] = useState<string[]>([]);
  const [pending, start] = useTransition(); const toast = useToast();
  const live = groups.map((g) => ({ ...g, lines: g.lines.filter((l) => Number(l.q) > 0) })).filter((g) => g.lines.length);
  const total = live.reduce((t, g) => t + g.lines.reduce((x, l) => x + Number(l.q) * Number(l.unit_cost), 0), 0);
  const text = (g: (typeof live)[number], o: { po_no: number; link: string }) => [`Order PO-${o.po_no} from ${restaurant} · needed ${fmtDate(plan.date)}`, "", ...g.lines.map((l) => `• ${l.name}: ${Number(l.q)} ${l.unit}${asSaid(l.q === "" ? 0 : Number(l.q), l.unit)}`), "", `Please tell us what you can send and the price: ${location.origin}/supply/${o.link}`].join("\n");
  if (made) return (
    <div className="space-y-3" data-send-orders>
      <p className="text-[13.5px] text-[var(--color-label-2)]">{made.length === 1 ? "The order is made." : `${made.length} orders are made.`} Send opens WhatsApp with the list typed out.</p>
      {live.map((g, i) => { const o = made[i], done = sent.includes(o.id); return (
        <div key={o.id} className="feather !rounded-[18px] p-3.5 flex items-center gap-3" data-no-foot>
          <span className="flex-1 min-w-0"><span className="block font-bold text-[15px] truncate">{g.supplier ?? "No supplier yet"}</span><span className="block text-[12.5px] text-[var(--color-label-2)]">PO-{o.po_no} · {g.lines.length} item{g.lines.length === 1 ? "" : "s"}{g.phone ? "" : " · pick who to send it to"}</span></span>
          <a href={waTo(g.phone, text(g, o))} target="_blank" rel="noopener noreferrer" className={cn("svc-btn sm", done ? "quiet" : "go")} data-send={o.po_no}
            onClick={() => { if (!done) { setSent([...sent, o.id]); start(async () => { const r = await setPoStatus(o.id, "sent"); if ("error" in r) toast(r.error!, "err"); }); } }}>{done ? <Check size={17} aria-hidden /> : <MessageCircle size={17} aria-hidden />}<span>{done ? "Sent" : "Send"}</span></a>
        </div>); })}
    </div>);
  return (
    <div className="space-y-4" data-order-sheet>
      <p className="text-[13.5px] text-[var(--color-label-2)]">For {fmtDate(plan.date)}{plan.covers ? ` · about ${Math.round(plan.covers)} covers` : ""}. Change any amount.</p>
      {groups.map((g) => g.lines.length > 0 && (
        <section key={g.k} className="feather !rounded-[20px] overflow-hidden" data-order-group={g.supplier ?? ""}>
          <div className="flex items-center gap-2 px-3.5 py-2.5 bg-[var(--color-fill)]">
            {g.supplier_id && plan.groups[g.k].supplier_id ? <b className="flex-1 min-w-0 truncate text-[14.5px]">{g.supplier}</b>
              : <select value={g.supplier_id ?? ""} aria-label="Supplier for these items" className="flex-1 min-w-0 !h-11" onChange={(e) => { const s = suppliers.find((x) => x.id === e.target.value); setGroups(groups.map((x) => (x.k === g.k ? { ...x, supplier_id: s?.id ?? null, supplier: s?.name ?? null, phone: s?.phone ?? null } : x))); }}><option value="">Choose a supplier</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
            <span className="num text-[13px] font-bold shrink-0">{formatINR(g.lines.reduce((t, l) => t + (Number(l.q) || 0) * Number(l.unit_cost), 0), { whole: true })}</span></div>
          <ul className="divide-y divide-[var(--color-separator)]">{g.lines.map((l) => { const put = (q: string | null) => setGroups(groups.map((x) => (x.k !== g.k ? x : { ...x, lines: q === null ? x.lines.filter((y) => y !== l) : x.lines.map((y) => (y === l ? { ...y, q } : y)) }))); return (
            <li key={l.ingredient_id} className="flex items-center gap-2 px-3.5 py-2 min-w-0" data-order-line={l.name}>
              <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-semibold truncate">{l.name}</span><span className="block text-[12px] text-steel truncate">have {f(l.have)} {l.unit}{Number(l.need) > 0 ? ` · tomorrow needs ${Math.round(Number(l.need) * 100) / 100}` : " · running low"}</span></span>
              <input type="number" inputMode="decimal" min="0" step="0.001" className="num !w-[5.5rem] !h-11 text-right shrink-0" value={l.q} aria-label={`${l.name}: how much to order`} onChange={(e) => put(e.target.value)} /><b className="w-7 text-[13px] text-steel shrink-0">{l.unit}</b>
              <button type="button" onClick={() => put(null)} aria-label={`Leave ${l.name} out`} className="h-11 w-9 grid place-items-center text-steel shrink-0"><X size={16} aria-hidden /></button></li>); })}</ul>
        </section>))}
      <Button size="lg" className="w-full" disabled={pending || !live.length} loading={pending} data-make-orders onClick={() => start(async () => {
        const r = await pantryOrder(live.map((g) => ({ supplier_id: g.supplier_id, lines: g.lines.map((l) => ({ ingredient_id: l.ingredient_id, qty: Number(l.q), unit_cost: Number(l.unit_cost) || 0 })) })));
        if ("error" in r) { toast(r.error!, "err"); return; }
        const by = new Map(r.orders.map((o) => [o.id, o])); setMade(r.ids.map((i) => by.get(i)!));
      })}>{live.length > 1 ? `Make ${live.length} orders` : "Make the order"} · {formatINR(total, { whole: true })}</Button>
    </div>
  );
}

/** One question at a time: "Rice, 12 kg left. Right?" Yes, or the number. Saved at the end, or when the sheet closes, as they were counted. */
export function CheckSheet({ questions: asked, onDone }: { questions: Question[]; onDone: Done }) {
  const [questions] = useState(asked);          // a sale while counting must not change the question on the screen
  const [at, setAt] = useState(0); const [said, setSaid] = useState<Record<string, number>>({}); const [typed, setTyped] = useState("");
  const [pending, start] = useTransition(); const toast = useToast(); const q = questions[at];
  const sent = useRef(false);                   // a second tap while the sheet closes must not save the night twice
  const save = (all: Record<string, number>) => { if (sent.current) return; sent.current = true; start(async () => {
    const counts = Object.entries(all).map(([ingredient_id, counted]) => ({ ingredient_id, counted }));
    if (!counts.length) { onDone({ text: "" }); return; }
    const r = await countAnywhere(counts); if ("error" in r) { sent.current = false; toast(r.error!, "err"); return; }
    onDone({ text: `Checked ${counts.length} item${counts.length === 1 ? "" : "s"}. Good night!`, queued: "queued" in r });
  }); };
  const next = (v: number | null) => { const all = v === null ? said : { ...said, [q.id]: v }; setSaid(all); setTyped(""); if (at + 1 < questions.length) setAt(at + 1); else save(all); };
  /* the same question answered aloud, through Madz; what was heard is shown and saved by a tap */
  const [heard, setHeard] = useState(false);
  useEffect(() => listenHere((h) => {
    if (heard) return { en: "Tap Save and we are done!", mix: "Save தட்டுங்க, முடிஞ்சது!", ta: "Save தட்டுங்க, முடிஞ்சது!" };
    const v = "yes" in h ? Number(q.stock) : "n" in h ? h.n : null, nx = questions[at + 1], w = v === null ? "" : `${q.name} ${f(v)} ${q.unit}. `;
    if (v !== null) setSaid({ ...said, [q.id]: v });
    setTyped("");
    if (!nx) { setHeard(true); return { en: `${w}That was the last one. Tap Save!`, mix: `${w}அவ்ளோ தான்! Save தட்டுங்க.`, ta: `${w}அவ்ளோ தான்! Save தட்டுங்க.` }; }
    setAt(at + 1);
    return { en: `${w}Next, ${nx.name}: ${f(nx.stock)} ${nx.unit} left. Right?`, mix: `${w}அடுத்தது ${nx.name}: ${f(nx.stock)} ${nx.unit} இருக்கு. சரியா?`, ta: `${w}அடுத்தது ${nx.name}: ${f(nx.stock)} ${nx.unit} இருக்கு. சரியா?` };
  }), [at, heard, q, questions, said]);
  if (heard) return (
    <div className="space-y-4" data-heard>
      <ul className="divide-y divide-[var(--color-separator)]">{questions.filter((x) => x.id in said).map((x) => <li key={x.id} className="flex items-center justify-between gap-3 py-2.5 text-[15px]"><b className="min-w-0 truncate">{x.name}</b><span className="num shrink-0">{f(said[x.id])} {x.unit}</span></li>)}</ul>
      <Button size="lg" className="w-full" loading={pending} disabled={pending} data-heard-save onClick={() => save(said)}><Check size={18} aria-hidden /> Save</Button>
      <button type="button" className="!min-h-11 w-full text-[13.5px] font-semibold text-steel" onClick={() => { setHeard(false); setAt(0); }}>Go through them again</button>
    </div>);
  const num = typed.trim() === "" ? null : Number(typed), odd = num !== null && Number(q.stock) > 0 && (num > Number(q.stock) * 3 || num < Number(q.stock) / 3);
  return (
    <div className="space-y-5" data-check-sheet={at + 1}>
      <div className="flex gap-1.5" aria-label={`Question ${at + 1} of ${questions.length}`}>{questions.map((x, i) => <span key={x.id} className="h-1.5 flex-1 rounded-full" style={{ background: i < at ? "var(--color-tint)" : i === at ? "color-mix(in srgb, var(--color-tint) 45%, var(--color-fill-2))" : "var(--color-fill-2)" }} />)}</div>
      <div className="text-center py-2">
        <div className="text-[19px] font-extrabold" data-question>{q.name}</div>
        <div className="mt-2"><span className="font-display num text-[52px] leading-none">{f(q.stock)}</span> <span className="text-[18px] font-bold text-steel">{q.unit}</span></div>
        <div className="mt-2 text-[14px] text-[var(--color-label-2)]">{q.below ? "By the recipes it is finished. Is it?" : "left. Right?"}{asSaid(q.stock, q.unit)}{q.today > 0 ? ` · ${f(q.today)} ${q.unit} used today` : ""}</div>
      </div>
      <button type="button" className="svc-btn go xl w-full" disabled={pending} onClick={() => next(Number(q.stock))} data-yes><CircleCheck size={22} aria-hidden /><span>Yes, right</span></button>
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (num !== null && num >= 0) next(num); }}>
        <input type="number" inputMode="decimal" min="0" step="0.001" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={`No, it is … ${q.unit}`} aria-label={`${q.name}: what is really there`} className="num !h-14 flex-1 min-w-0 !text-[17px]" data-real />
        <button type="submit" className="svc-btn quiet shrink-0" disabled={pending || num === null || !(num >= 0)} data-real-save>Save</button></form>
      {odd && <p className="text-[13px] font-bold text-[var(--color-orange)]" data-odd>{f(num!)} {q.unit}? The pantry expects about {f(q.stock)}.</p>}
      <div className="flex justify-between" data-no-foot><button type="button" disabled={at === 0 || pending} onClick={() => { setAt(at - 1); setTyped(""); }} className="!min-h-11 px-2 inline-flex items-center gap-1 text-[13.5px] font-semibold text-steel disabled:opacity-30"><ChevronLeft size={16} aria-hidden /> Back</button>
        <button type="button" disabled={pending} onClick={() => next(null)} className="!min-h-11 px-2 text-[13.5px] font-semibold text-steel" data-skip>Can&apos;t check now</button></div>
    </div>
  );
}

/** What the pantry noticed, in full, with the one thing to do about each where there is one. */
export function NotesSheet({ smart, boss, onChanged }: { smart: Smart; boss: boolean; onChanged: () => void }) {
  const [pending, start] = useTransition(); const toast = useToast(); const [done, setDone] = useState<string[]>([]);
  const list = notesOf(smart).filter((n) => !done.includes(n.key));
  if (!list.length) return <p className="py-6 text-center text-[15px] text-steel">All good.</p>;
  return (
    <ul className="space-y-2" data-notes>
      {list.map((n) => { const s = n.kind === "short" ? smart.short[n.at] : null; return (
        <li key={n.key} className="feather !rounded-[18px] p-3.5" data-note={n.kind}>
          <div className="flex gap-3"><span className="mt-1.5 h-2.5 w-2.5 rounded-full shrink-0" style={{ background: `var(--color-${n.tone})` }} aria-hidden /><p className="flex-1 min-w-0 text-[14.5px] font-semibold leading-snug">{n.text}.</p></div>
          {s?.why === "recipe" && s.dish_id && s.better && boss && <button type="button" disabled={pending} className="svc-btn quiet sm mt-2.5 ml-5" data-fix-recipe onClick={async () => {
            if (!await ask({ title: `Change ${s.dish}?`, body: `One portion will use ${f(s.better!)} ${s.unit} of ${s.name} instead of ${f(s.per!)}.`, ok: "Change recipe", cancel: "Not now" })) return;
            start(async () => { const r = await pantryFixRecipe(s.dish_id!, s.id, s.better!); if ("error" in r) toast(r.error!, "err"); else { toast("Recipe changed"); setDone([...done, n.key]); } }); }}>Use {f(s.better)} {s.unit} a portion</button>}
          {s?.why === "loss" && <Link href="/inventory/leaks" className="svc-btn quiet sm mt-2.5 ml-5">Open Leak finder</Link>}
          {n.kind === "ask" && (boss ? <button type="button" disabled={pending} className="svc-btn go sm mt-2.5 ml-5" data-let-learn onClick={() => start(async () => { const r = await pantryLetLearn(); if ("error" in r) toast(r.error!, "err"); else { toast("The pantry sets the low levels now"); setDone([...done, n.key]); onChanged(); } })}>Yes, let it</button> : <p className="mt-1.5 ml-5 text-[12.5px] text-steel">The owner or a manager can say yes.</p>)}
        </li>); })}
    </ul>
  );
}
