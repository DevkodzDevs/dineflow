"use client";
import { isMobile } from "@/lib/phone";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Star, MapPin, Phone, Clock, Percent, Check, ChevronLeft, ChevronRight, Minus, Plus, Bike, ShoppingBag, UtensilsCrossed, BedDouble, Users, CalendarDays, Building2, TreePalm, Trash2, User, Wallet, AlertCircle, Send, LoaderCircle } from "lucide-react";
import { Button, Field, Segmented, Sheet, Select, cn, PhoneInput } from "@/components/ui";
import { formatINR } from "@/lib/format";
import { slots as fetchSlots, reserve, placeOrder, trackToken, applyCoupon } from "../actions";
import { OptionChooser } from "@/components/OptionChooser";
import { hasOptions, linePrice, lineKey, lineName, lineExtras, billTax, type Variant, type Addon, type AddonGroup } from "@dineflow/shared";
import { GuestNotice } from "@/components/legal/GuestNotice";
import { TableCalls } from "./TableCalls";
import { StoreCover, coverKind } from "./StoreCover";
import { MenuBrowse, FoodMark, type Item } from "./MenuBrowse";
import { TableOrders, keepTableOrder } from "./TableOrders";
import { reach } from "@/lib/reach";

/** As the storefront sends it: the add-on groups are carried once on the property, and a dish
 *  names the ones it offers by id. `resolve` below puts them back together for the screen. */
type RawItem = Omit<Item, "addon_groups"> & { addon_group_ids?: string[] };
/** One basket line: a dish with the size and extras it was chosen with. */
type CartLine = { key: string; item: Item; variant: Variant | null; addons: Addon[]; qty: number };
type Cat = { id: string; name: string; items: RawItem[] };
type Offer = { id: string; title: string; kind: string; value: number; scope: string; min_order: number; code: string | null; from_time?: string | null; to_time?: string | null; days?: number[] | null };
type D = { table?: { id: string; name: string; zone: string } | null; room?: { number: string; in_house: boolean } | null; slug: string; name: string; type: string; tagline: string | null; addon_groups?: AddonGroup[]; cuisines: string[]; price_for_two: number | null; rating: number | null; rating_count: number; address: string | null; phone: string | null; photos: string[]; opens_at: string; closes_at: string; gst_rate: number; gst_collect?: boolean; dining: boolean; delivery: boolean; takeaway: boolean; rooms: boolean; min_order: number; delivery_fee: number; packing_charge: number; open_now: boolean; online_paused?: boolean; menu: Cat[]; offers: Offer[]; reviews: { guest: string; rating: number; body: string; reply: string | null; at: string }[] };
type Slot = { time: string; left: number; full: boolean; offer_id: string | null; offer: string | null; offer_pct: number | null };

const KIND_WORD = { restaurant: "Restaurant", hotel: "Hotel", resort: "Resort" } as const;
const KIND_ICON = { restaurant: UtensilsCrossed, hotel: Building2, resort: TreePalm } as const;

const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const r2 = (x: number) => Math.round(x * 100) / 100;
/** A refusal from the server, as a sentence for a guest — a database message nobody should read becomes "ask a waiter". */
const nice = (m: string) => /operator|function|relation|column|syntax|violates|null value|permission/i.test(m) ? "Something went wrong on our side — please try again, or ask a waiter." : m.charAt(0).toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? "" : ".");
/* the kitchen notes a guest reaches for most — one tap puts it in, a second takes it out */
const QUICK_NOTES = ["Less spicy", "Extra spicy", "No onion", "No garlic", "Jain"];

export function StorefrontClient({ slug, d, initialSlots, tab, tableToken = null, roomToken = null, busy = null, loyalty = null }: { slug: string; d: D; initialSlots: Slot[]; tab: "book" | "order"; tableToken?: string | null; roomToken?: string | null; busy?: { paused_until: string | null; extra_min: number } | null; loyalty?: { enabled: boolean; earn_pct: number; point_value: number } | null }) {
  /* Reached from the code on a table: the menu is for ordering at that table and nothing else — no booking tab, no delivery, no address. */
  const atTable = !!(tableToken && d.table);
  /* 0170: reached from the code in a room — room service, on the guest's room bill. Priced like the table (the in-house menu,
     no packing, the dining offers); the guest proves the stay once with the last four digits of their booking's phone, and
     the phone keeps the stay's pass (`df-room-pass:<slug>:<code>`) so the next order asks nothing. */
  const atRoom = !atTable && !!(roomToken && d.room);
  const inPlace = atTable || atRoom;
  const passKey = `df-room-pass:${slug}:${roomToken ?? ""}`;
  const [pass, setPass] = useState<string | null>(null);
  useEffect(() => { if (!atRoom) return; try { setPass(localStorage.getItem(passKey)); } catch { /* private window */ } }, [atRoom, passKey]);
  const [digits, setDigits] = useState("");
  const forget = () => { try { localStorage.removeItem(passKey); } catch { /* nothing kept */ } setPass(null); };
  const kind = coverKind(d.type, d.rooms); const KindIcon = KIND_ICON[kind];
  /* what the server refused, said on the page — public pages have no ToastProvider, so a toast here was silence */
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<"book" | "order">(inPlace ? "order" : d.dining ? tab : "order");
  const [pending, start] = useTransition();
  const [done, setDone] = useState<{ kind: "book" | "order"; data: Record<string, unknown> } | null>(null);

  /* ── table booking ── */
  const [date, setDate] = useState(today()); const [party, setParty] = useState(2);
  const [slotList, setSlotList] = useState<Slot[]>(initialSlots); const [slot, setSlot] = useState<Slot | null>(null);
  const [guest, setGuest] = useState({ full_name: "", phone: "", email: "" });
  const [occasion, setOccasion] = useState(""); const [note, setNote] = useState("");
  useEffect(() => { start(async () => { const r = await reach(() => fetchSlots(slug, date, party)); if ("slots" in r) { setSlotList(r.slots as Slot[]); setSlot(null); } }); }, [slug, date, party]);

  /* ── ordering ── */
  const [cart, setCart] = useState<CartLine[]>([]);
  const [chooser, setChooser] = useState<Item | null>(null);
  const [omode, setOmode] = useState<"delivery" | "takeaway" | "dine_in">(inPlace ? "dine_in" : d.delivery ? "delivery" : "takeaway");
  const [addr, setAddr] = useState(""); const [cartOpen, setCartOpen] = useState(false);
  /* 0183: a coupon code the guest typed. dine_coupon resolved it; dine_order validates it again at order time. */
  const [coupon, setCoupon] = useState<{ id: string; title: string; code: string; kind: string; value: number; min: number } | null>(null);
  const [codeInput, setCodeInput] = useState(""); const [couponErr, setCouponErr] = useState<string | null>(null);
  /* 0183: the last order placed from this page, for a one-tap repeat (per place, this device; never for a table or room). */
  const [lastRaw, setLastRaw] = useState<{ id: string; v: string | null; a: string[]; q: number }[] | null>(null);
  /* The groups arrive once; a dish names the ones it offers. Rebuilt here, so everything below —
     the tiles, the chooser, the pricing — sees a dish with its add-ons on it, as it always did. */
  const menu = useMemo(() => {
    const byId = new Map((d.addon_groups ?? []).map((g) => [g.id, g]));
    const resolve = (i: RawItem): Item => ({ ...i, addon_groups: (i.addon_group_ids ?? []).map((id) => byId.get(id)).filter((g): g is AddonGroup => !!g) });
    return d.menu.map((c) => ({ ...c, items: c.items.map(resolve) }));
  }, [d.menu, d.addon_groups]);
  const flat = useMemo(() => menu.flatMap((c) => c.items), [menu]);
  /* 0132: a dish off online is not sold for delivery or takeaway — at the table it is; one the guest already added
     leaves the basket when they switch to delivery or takeaway (the server would drop it anyway) */
  const sells = (i: { available: boolean; online?: boolean }) => i.available && (omode === "dine_in" || i.online !== false);
  useEffect(() => { setCart((c) => c.filter((l) => sells(l.item))); }, [omode]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = cart.filter((l) => l.qty > 0 && sells(l.item));
  const sub = lines.reduce((t, l) => t + linePrice(l.item, l.variant, l.addons) * l.qty, 0);
  /* 0144: the offer the server honours — a flat % or a flat amount, on its days (0–6 from Sunday, 7 also Sunday) and
     between its hours, IST, for this kind of order — the one taking the most off. A happy hour or a free item takes
     nothing off here (it never did on the server; the page showed it off and the order then failed). GST to the paise
     as the server rounds it, the total to the rupee. */
  const offOf = (o: Offer) => (o.kind === "flat_pct" ? r2((sub * Number(o.value)) / 100) : Math.min(Number(o.value), sub));
  const ist = new Date(Date.now() + 5.5 * 3600e3); const dow = ist.getUTCDay(); const hms = ist.toISOString().slice(11, 19);
  const onNow = (o: Offer) => (o.kind === "flat_pct" || o.kind === "flat_amount") && (!o.days?.length || o.days.includes(dow) || (dow === 0 && o.days.includes(7))) && (!o.from_time || !o.to_time || (hms >= o.from_time && hms <= o.to_time));
  const autoOffer = d.offers.filter((o) => [omode === "dine_in" ? "dining" : "delivery", "both"].includes(o.scope) && sub >= Number(o.min_order) && onNow(o)).sort((a, b) => offOf(b) - offOf(a))[0];
  const autoDisc = autoOffer ? offOf(autoOffer) : 0;
  /* 0183: the typed code's money off, recomputed as the basket changes; it counts only once the basket clears its minimum */
  const couponDisc = coupon && sub >= coupon.min ? (coupon.kind === "flat_pct" ? r2((sub * Number(coupon.value)) / 100) : Math.min(Number(coupon.value), sub)) : 0;
  const useCoupon = !!coupon && couponDisc >= autoDisc && couponDisc > 0;
  /* the bill line and the order carry the better of the automatic offer and the typed code */
  const bestOffer: { id: string; title: string } | undefined = useCoupon ? { id: coupon!.id, title: `${coupon!.title} (${coupon!.code})` } : autoOffer;
  const disc = useCoupon ? couponDisc : autoDisc;
  const fee = omode === "dine_in" ? 0 : (omode === "delivery" ? Number(d.delivery_fee) : 0) + Number(d.packing_charge);
  /* 0146/0147: the bill's own sum (billTax = the database's bill_tax) — each dish at its own GST rate, packing and delivery
     taxed with the food, no GST where the property may not collect it — so the basket is the quote and the quote the bill */
  const tax = billTax(lines.map((l) => ({ rate: l.item.gst_rate ?? Number(d.gst_rate), amount: linePrice(l.item, l.variant, l.addons) * l.qty })), r2(sub - disc + fee), d.gst_collect !== false);
  const gst = r2(tax.cgst + tax.sgst);
  const gstRates = [...new Set(tax.lines.map((t) => t.rate))];
  const total = Math.round(sub - disc + fee + gst);
  /* 0184: what this order earns — only delivery/takeaway from the own page earn (dine-in and room earn at the counter) */
  const earnPoints = loyalty?.enabled && !inPlace && (omode === "delivery" || omode === "takeaway") ? Math.round(Math.max(0, sub - disc) * Number(loyalty.earn_pct) / 100) : 0;
  const count = lines.reduce((t, l) => t + l.qty, 0);
  const qtyOf = (id: string) => cart.filter((l) => l.item.id === id).reduce((t, l) => t + l.qty, 0);
  const put = (item: Item, variant: Variant | null, addons: Addon[], n: number) => setCart((c) => {
    const key = lineKey(item.id, variant?.id, addons.map((a) => a.id)); const at = c.findIndex((l) => l.key === key);
    if (at < 0) return n > 0 ? [...c, { key, item, variant, addons, qty: n }] : c;
    const next = [...c]; const q = next[at].qty + n; if (q <= 0) next.splice(at, 1); else next[at] = { ...next[at], qty: q }; return next;
  });
  const bumpLine = (key: string, n: number) => setCart((c) => c.map((l) => (l.key === key ? { ...l, qty: l.qty + n } : l)).filter((l) => l.qty > 0));
  /** The tile's own + and −: a dish that asks a question opens it; − takes one off its last line, whichever size. */
  const add = (id: string, n: number) => {
    const item = flat.find((i) => i.id === id); if (!item) return;
    if (n > 0) { if (hasOptions(item)) setChooser(item); else put(item, null, [], n); }
    else { const last = [...cart].reverse().find((l) => l.item.id === id); if (last) bumpLine(last.key, n); }
  };

  /* 0183: the saved last order, rebuilt against today's menu — a dish gone or off is dropped, a price is today's. */
  const lastKey = `df-last:${slug}`;
  const lastLines = useMemo((): CartLine[] | null => {
    if (!lastRaw || inPlace) return null;
    const built = lastRaw.flatMap((l): CartLine[] => {
      const item = flat.find((i) => i.id === l.id); if (!item || !sells(item) || !(l.q > 0)) return [];
      const variant = item.variants?.find((x) => x.id === l.v) ?? null;
      const addons = (item.addon_groups ?? []).flatMap((g) => g.addons).filter((a) => l.a.includes(a.id));
      return [{ key: lineKey(item.id, variant?.id, addons.map((a) => a.id)), item, variant, addons, qty: Math.min(99, l.q) }];
    });
    return built.length ? built : null;
  }, [lastRaw, flat, omode]); // eslint-disable-line react-hooks/exhaustive-deps
  const reorder = () => { if (lastLines) { setCart(lastLines); setCartOpen(true); } };

  /* The basket survives a trip away and back (2026-10-27: the privacy link, the browser's Back, a reload): this tab only,
     per place and table — the lines by id, the name, phone and note, and whether the sheet was open. */
  const bk = `df-basket:${slug}:${tableToken ?? (roomToken ? `r:${roomToken}` : "")}`;
  const restored = useRef(false);
  useEffect(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(bk) ?? "null") as { lines?: { id: string; v: string | null; a: string[]; q: number }[]; guest?: typeof guest; note?: string; addr?: string; open?: boolean } | null;
      if (v) {
        const back = (v.lines ?? []).flatMap((l): CartLine[] => {
          const item = flat.find((i) => i.id === l.id); if (!item || !(l.q > 0)) return [];
          const variant = item.variants?.find((x) => x.id === l.v) ?? null; const addons = (item.addon_groups ?? []).flatMap((g) => g.addons).filter((a) => l.a.includes(a.id));
          return [{ key: lineKey(item.id, variant?.id, addons.map((a) => a.id)), item, variant, addons, qty: Math.min(99, l.q) }];
        });
        if (back.length) setCart(back);
        if (v.guest) setGuest((g) => ({ ...g, ...v.guest }));
        if (v.note) setNote(v.note); if (v.addr) setAddr(v.addr);
        if (v.open && back.length) setCartOpen(true);
      }
    } catch { /* nothing kept, or a private window */ }
    restored.current = true;
    if (!inPlace) try { const s = localStorage.getItem(`df-last:${slug}`); if (s) setLastRaw(JSON.parse(s)); } catch { /* private window */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!restored.current) return;
    try { sessionStorage.setItem(bk, JSON.stringify({ lines: cart.map((l) => ({ id: l.item.id, v: l.variant?.id ?? null, a: l.addons.map((a) => a.id), q: l.qty })), guest, note, addr, open: cartOpen })); } catch { /* full or private */ }
  }, [cart, guest, note, addr, cartOpen, bk]);
  useEffect(() => { setErr(null); }, [cartOpen, mode]);
  const toggleNote = (w: string) => setNote((n) => { const parts = n.split(",").map((x) => x.trim()).filter(Boolean); return (parts.includes(w) ? parts.filter((x) => x !== w) : [...parts, w]).join(", "); });

  /* at a table the guest stays on the menu: the basket empties and the order's live card takes the top (TableOrders);
     anywhere else the confirmation page, with its tracking link */
  const applyCode = () => start(async () => {
    setCouponErr(null);
    const r = await reach(() => applyCoupon(slug, codeInput.trim(), sub, omode));
    if (!("ok" in r) || !r.ok) { setCouponErr(("error" in r ? r.error : null) ?? "That code is not valid."); return; }
    setCoupon({ id: r.id, title: r.title, code: r.code, kind: r.kind, value: r.value, min: r.min });
  });
  const placeNow = () => start(async () => {
    setErr(null);
    const items = lines.map((l) => ({ id: l.item.id, qty: l.qty, variant_id: l.variant?.id ?? null, addon_ids: l.addons.map((a) => a.id) }));
    const usedPass = atRoom ? (pass ?? null) : null;
    const r = await reach(() => atRoom
      ? placeOrder(slug, { full_name: "", phone: "" }, items, "room", note, bestOffer?.id ?? null, null, { token: roomToken!, pass: usedPass ?? digits })
      : placeOrder(slug, { ...guest, address: addr }, items, omode, note, bestOffer?.id ?? null, atTable ? tableToken : null));
    if ("error" in r) {
      // a pass from an earlier stay (or this stay's, after a reset) is forgotten and the digits asked for instead
      if ("verify" in r && r.verify && usedPass) { forget(); setErr("Please confirm the last 4 digits of the phone number on your booking."); return; }
      setErr(nice(r.error!)); return;
    }
    const o = r.order as Record<string, unknown>;
    if (!atTable && !atRoom) try { localStorage.setItem(lastKey, JSON.stringify(lines.map((l) => ({ id: l.item.id, v: l.variant?.id ?? null, a: l.addons.map((a) => a.id), q: l.qty })))); setLastRaw(null); } catch { /* private window */ }
    if (atRoom && typeof o.pass === "string") { try { localStorage.setItem(passKey, o.pass); } catch { /* private window */ } setPass(o.pass); setDigits(""); }
    // 0181: a prepaid order is held until the guest pays — take them to its UPI pay page rather than a confirmation
    if (o.prepay && typeof o.pay_token === "string") { setCart([]); setNote(""); try { sessionStorage.removeItem(bk); } catch { /* private window */ } window.location.href = `/dine/pay/${o.pay_token}`; return; }
    if (atTable) { keepTableOrder(slug, tableToken!, String(o.id)); setCart([]); setNote(""); setCartOpen(false); window.scrollTo({ top: 0 }); }
    else { if (atRoom) { setCart([]); setNote(""); } setCartOpen(false); setDone({ kind: "order", data: o }); }
  });

  if (done) return <Confirmation kind={done.kind} data={done.data} name={d.name} slug={slug} back={atRoom ? `/dine/${slug}?r=${roomToken}` : undefined} onBack={atRoom ? () => setDone(null) : undefined} />;
  /* where this phone is ordering from, as a tile on the cover: read once, it stays out of the way of the menu */
  const place = atTable ? { word: "Table", name: d.table!.name, say: "Pay at the table" } : atRoom ? { word: "Room", name: d.room!.number, say: "On your room bill" } : null;
  const width = inPlace ? "max-w-6xl" : "max-w-4xl";
  const offers = inPlace ? d.offers.filter((o) => o.scope === "dining" || o.scope === "both") : d.offers;

  return (
    <div className={cn("min-h-dvh bg-[var(--color-bg)]", inPlace ? "pb-44" : "pb-32")}>
      {/* hero: the property's photo, or a drawn cover for its kind (StoreCover, 2026-10-23) — glass controls on top,
          the name and the facts on glass chips at the foot; the page slides up over its bottom edge on a phone */}
      <header className={cn("store-hero relative overflow-hidden text-white", inPlace ? "h-[13.5rem] md:h-64" : "h-[17rem] md:h-80")} data-store-hero={kind}>
        <StoreCover kind={kind} photo={d.photos?.[0]} />
        <div className="absolute inset-0 store-cover-shade" />
        <div className={cn("absolute top-0 inset-x-0 mx-auto px-4 pt-4 flex items-center justify-between gap-3", width)}>
          {inPlace ? null : <Link href="/dine" aria-label="Back" className="h-11 w-11 rounded-full cover-glass grid place-items-center text-white active:scale-95 transition"><ChevronLeft size={20} /></Link>}
          <span className="cover-glass h-9 px-3.5 rounded-full inline-flex items-center gap-1.5 text-[12.5px] font-semibold" data-store-kind><KindIcon size={14} aria-hidden /> {KIND_WORD[kind]}</span>
          {inPlace && d.phone && <a href={`tel:${d.phone}`} aria-label={atRoom ? "Call reception" : "Call the restaurant"} className="h-11 w-11 rounded-full cover-glass grid place-items-center text-white active:scale-95 transition" data-place-call><Phone size={18} /></a>}
        </div>
        {/* at a table or in a room (2026-12-27): the name, one line of facts, and where the food will come — nothing a guest
            already sitting here needs telling (the address, the hours, the price for two) */}
        {place ? (
          <div className={cn("absolute bottom-0 inset-x-0 mx-auto px-5 pb-10 sm:pb-6 flex items-end gap-3", width)}>
            <div className="flex-1 min-w-0">
              <h1 className="font-display text-[30px] sm:text-[36px] md:text-5xl leading-[1.04] line-clamp-2 break-words [text-shadow:0_2px_18px_rgb(0_0_0/.45)]">{d.name}</h1>
              <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-white min-w-0 [text-shadow:0_1px_8px_rgb(0_0_0/.7)]" data-store-facts>
                {d.rating ? <><Star size={13} fill="currentColor" className="text-[var(--cv-star)] shrink-0" aria-hidden /><span className="num">{d.rating}</span><span aria-hidden>·</span></> : null}
                <span className="truncate">{place.say}</span></p>
            </div>
            <div className="cover-glass shrink-0 max-w-[42%] min-w-[84px] rounded-[20px] px-3.5 py-2.5 text-center" {...(atTable ? { "data-table-banner": true } : { "data-room-banner": true })}>
              <span className="block text-[11px] font-bold uppercase tracking-[.14em] text-white/85">{place.word}</span>
              <span className={cn("block font-display num leading-tight break-words line-clamp-2", place.name.length > 5 ? "text-[17px]" : "text-[28px]")}>{place.name}</span>
            </div>
          </div>
        ) : <div className="absolute bottom-0 inset-x-0 max-w-4xl mx-auto px-5 pb-10 sm:pb-6">
          <h1 className="font-display text-[36px] md:text-5xl leading-[1.02] [text-shadow:0_2px_18px_rgb(0_0_0/.45)]">{d.name}</h1>
          {d.tagline && <p className="mt-1 text-[14px] text-white/80 line-clamp-1">{d.tagline}</p>}
          <div className="mt-3 flex flex-wrap gap-1.5 text-[12.5px] font-semibold" data-store-facts>
            {d.rating ? <span className="cover-glass h-8 px-2.5 rounded-full inline-flex items-center gap-1"><Star size={13} fill="currentColor" className="text-[var(--cv-star)]" aria-hidden /><span className="num">{d.rating}</span><span className="text-white/65 font-medium num">({d.rating_count})</span></span> : null}
            {d.cuisines?.length ? <span className="cover-glass h-8 px-2.5 rounded-full inline-flex items-center min-w-0 max-w-full"><span className="truncate">{d.cuisines.join(" · ")}</span></span> : null}
            {d.price_for_two ? <span className="cover-glass h-8 px-2.5 rounded-full inline-flex items-center"><span className="num">{formatINR(d.price_for_two, { whole: true })}</span>&nbsp;for two</span> : null}
            <span className="cover-glass h-8 px-2.5 rounded-full inline-flex items-center gap-1.5">
              <span className={cn("h-2 w-2 rounded-full", d.open_now ? "bg-[var(--cv-open)] animate-pulse" : "bg-[var(--cv-closed)]")} aria-hidden />
              {d.open_now ? "Open now" : "Closed"}<span className="text-white/65 font-medium num">· {d.opens_at.slice(0, 5)}–{d.closes_at.slice(0, 5)}</span>
            </span>
          </div>
        </div>}
      </header>

      <main className={cn("relative mx-auto px-5 py-5 -mt-5 sm:mt-0 rounded-t-[26px] sm:rounded-none bg-[var(--color-bg)]", width)}>
        {atRoom && !d.room!.in_house && <div className="mb-5 rounded-2xl bg-[var(--color-red-2)] text-[var(--color-red)] px-4 py-3 flex items-center gap-3 text-sm" data-room-closed>
          <BedDouble size={18} className="shrink-0" />
          <div className="min-w-0"><b>Room {d.room!.number} has no guest checked in.</b> To order, please call reception.</div>
        </div>}
        {atTable && <TableOrders slug={slug} token={tableToken!} />}
        {atTable && <TableCalls slug={slug} token={tableToken!} table={d.table!.name} />}
        {/* the property has switched online orders off, or paused them (0133): said before anyone fills a basket; a guest at
            a table (the QR) still orders */}
        {d.online_paused && !d.table && !atRoom && <div className="mb-4 rounded-2xl border border-[color-mix(in_srgb,var(--color-orange)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-orange)_10%,var(--color-bg-2))] px-4 py-3 flex items-center gap-3 text-[14px] font-semibold" data-online-paused>
          <Clock size={18} className="shrink-0 text-[var(--color-orange)]" aria-hidden />Not taking online orders right now. Please check back soon.</div>}
        {/* Phone: address and phone as one contact card, each a full-width row with its own action
            (directions, call). Side by side they both wrapped mid-line. Wider screens keep the line. */}
        {!inPlace && d.address && (
          <div className="sm:hidden card !p-0 mb-4 overflow-hidden divide-y divide-[var(--color-separator)]">
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.name}, ${d.address}`)}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-4 py-3 min-h-[60px]">
              <span className="h-10 w-10 rounded-xl grid place-items-center shrink-0 bg-[var(--color-green-2)] text-[var(--color-green)]"><MapPin size={18} /></span>
              <span className="flex-1 min-w-0 text-[14px] leading-snug text-[var(--color-label)] line-clamp-2">{d.address}</span>
              <span className="shrink-0 text-[13px] font-semibold text-[var(--color-green)]">Directions</span>
            </a>
            {d.phone && (
              <a href={`tel:${d.phone}`} className="flex items-center gap-3 px-4 py-3 min-h-[60px]">
                <span className="h-10 w-10 rounded-xl grid place-items-center shrink-0 bg-[var(--color-blue-2)] text-[var(--color-blue)]"><Phone size={18} /></span>
                <span className="flex-1 min-w-0 num text-[15px] font-semibold text-[var(--color-label)] whitespace-nowrap">{d.phone}</span>
                <span className="shrink-0 h-9 px-4 rounded-full grid place-items-center text-[13px] font-semibold bg-[var(--color-label)] text-[var(--color-on-label)]">Call</span>
              </a>
            )}
          </div>
        )}
        {!inPlace && d.address && <div className="hidden sm:flex items-center gap-4 text-sm text-[var(--color-label-2)] mb-4"><span className="flex items-center gap-1.5"><MapPin size={14} /> {d.address}</span>{d.phone && <a href={`tel:${d.phone}`} className="flex items-center gap-1.5 py-3 -my-3 hover:text-[var(--color-label)]"><Phone size={14} /> {d.phone}</a>}</div>}

        {offers.length > 0 && (
          <div className="flex gap-2 overflow-x-auto -mx-5 px-5 mb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-offers>
            {offers.map((o) => (
              <span key={o.id} className="shrink-0 h-10 pl-3 pr-4 rounded-full inline-flex items-center gap-2 whitespace-nowrap text-[13px] bg-[var(--color-green-2)]">
                <Percent size={14} className="text-[var(--color-green)]" aria-hidden /><b>{o.title}</b>
                {(o.min_order > 0 || o.code) && <span className="text-[var(--color-label-2)]">{[o.min_order > 0 ? `above ${formatINR(o.min_order, { whole: true })}` : null, o.code ? `code ${o.code}` : null].filter(Boolean).join(" · ")}</span>}
              </span>))}
          </div>
        )}

        {!inPlace && <div className="flex items-center gap-2 mb-5 flex-wrap">
          <Segmented value={mode} onChange={setMode} options={[
            ...(d.dining ? [{ value: "book" as const, label: <span className="flex items-center gap-1.5"><UtensilsCrossed size={13} /> Book a table</span> }] : []),
            ...(d.delivery || d.takeaway ? [{ value: "order" as const, label: <span className="flex items-center gap-1.5"><Bike size={13} /> Order online</span> }] : []),
          ]} />
          {d.rooms && <Link href={`/book/${slug}`} className="chip"><BedDouble size={14} /> Book a room</Link>}
        </div>}

        {/* ── BOOK A TABLE ── */}
        {mode === "book" && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
            <div className="card p-5">
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Date"><input type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} className="num" /></Field>
                <Field label="How many"><div className="flex gap-1.5 flex-wrap">{[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <button key={n} onClick={() => setParty(n)} className={cn("chip !h-9 !px-3.5 min-w-11 justify-center", party === n && "on")}>{n}</button>)}</div></Field>
              </div>
              <div className="mt-5">
                <div className="eyebrow mb-2">Pick a time</div>
                {slotList.length === 0 ? <p className="text-sm text-[var(--color-label-2)]">No times left today. Try tomorrow.</p> : (
                  <div className="flex flex-wrap gap-2">
                    {slotList.map((s) => (
                      <button key={s.time} disabled={s.full} onClick={() => setSlot(s)}
                        className={cn("relative rounded-xl px-3.5 py-2 text-sm font-semibold transition border", slot?.time === s.time ? "bg-[var(--color-ink)] text-[var(--color-bg-2)] border-transparent" : "bg-[var(--color-bg-2)] border-[var(--color-separator)] hover:border-[var(--color-line-2)]", s.full && "opacity-35 line-through cursor-not-allowed")}>
                        {s.time}
                        {s.offer_pct ? <span className="absolute -top-2 -right-1.5 pill pill-gold !text-[10px] !py-0">{s.offer_pct}% off</span> : null}
                      </button>
                    ))}
                  </div>
                )}
                {slot?.offer && <p className="text-sm mt-3 p-3 rounded-xl bg-[var(--color-champagne-2)]"><b>{slot.offer}</b> applies at {slot.time} — taken off your bill at the table.</p>}
              </div>
            </div>

            <AnimatePresence>{slot && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="card p-5">
                <h2 className="text-xl mb-4">Your details</h2>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field label="Name"><input value={guest.full_name} onChange={(e) => setGuest({ ...guest, full_name: e.target.value })} /></Field>
                  <Field label="Phone"><PhoneInput value={guest.phone} onValue={(v) => setGuest({ ...guest, phone: v })} /></Field>
                  <Field label="Occasion (optional)"><Select value={occasion} onChange={setOccasion} placeholder="Just dining" options={[{ value: "", label: "Just dining" }, { value: "Birthday", label: "🎂 Birthday" }, { value: "Anniversary", label: "💍 Anniversary" }, { value: "Business", label: "💼 Business meal" }, { value: "Family", label: "👨‍👩‍👧 Family get-together" }]} /></Field>
                  <Field label="Anything we should know"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Window table, high chair…" /></Field>
                </div>
                <div className="mt-4 flex items-center justify-between text-sm border-t border-[var(--color-separator)] pt-3">
                  <span className="text-[var(--color-label-2)] flex items-center gap-1.5"><CalendarDays size={14} /> {date} · {slot.time} · <Users size={13} /> {party}</span>
                  {slot.offer_pct ? <span className="pill pill-gold">{slot.offer_pct}% off</span> : null}
                </div>
                {err && <div role="alert" className="mt-4 flex gap-2.5 rounded-[16px] bg-[var(--color-red-2)] text-[var(--color-red)] px-3.5 py-3 text-[13.5px] font-semibold" data-book-error><AlertCircle size={18} className="shrink-0 mt-px" aria-hidden />{err}</div>}
                <Button size="lg" className="w-full mt-4" loading={pending} disabled={!guest.full_name || !isMobile(guest.phone)}
                  onClick={() => start(async () => { const r = await reach(() => reserve(slug, guest, date, slot.time, party, occasion, note, slot.offer_id)); if ("error" in r) setErr(nice(r.error!)); else setDone({ kind: "book", data: r.booking as Record<string, unknown> }); })}>
                  Confirm booking
                </Button>
                <p className="text-xs text-[var(--color-label-3)] mt-2 text-center">Free to book, no card needed. Call the restaurant to cancel any time.</p>
                <GuestNotice property={d.name} use="for this booking" className="mt-1" />
              </motion.div>
            )}</AnimatePresence>
          </motion.div>
        )}

        {/* ── ORDER ONLINE ── */}
        {mode === "order" && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            {/* the kitchen's pace, said before a basket is filled — a guest at a table is never paused */}
            {!inPlace && busy?.paused_until && <div className="mb-5 rounded-2xl bg-[var(--color-red-2)] text-[var(--color-red)] px-4 py-3 text-sm"><b>Not taking online orders right now.</b> Back at {new Date(busy.paused_until).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })} — the menu is here to look at.</div>}
            {!inPlace && !busy?.paused_until && (busy?.extra_min ?? 0) > 0 && <div className="mb-5 rounded-2xl bg-[rgb(255_179_64/.14)] text-[var(--color-orange)] px-4 py-3 text-sm"><b>The kitchen is busy.</b> Orders are taking about {busy!.extra_min} minutes longer than usual.</div>}
            {!inPlace && lines.length === 0 && lastLines && (
              <button type="button" onClick={reorder} className="mb-6 w-full flex items-center justify-between gap-3 rounded-2xl border border-[var(--color-tint)] bg-[var(--color-green-2)] px-4 py-3 text-left" data-order-again>
                <span className="min-w-0"><span className="block font-semibold text-[var(--color-tint)]">Order your usual again</span><span className="block text-[12.5px] text-[var(--color-label-2)] truncate">{lastLines.reduce((t, l) => t + l.qty, 0)} item{lastLines.reduce((t, l) => t + l.qty, 0) === 1 ? "" : "s"} from last time</span></span>
                <span className="h-9 px-3 rounded-xl bg-[var(--color-tint)] text-[var(--color-on-tint)] grid place-items-center font-semibold text-[13px] shrink-0">Add all</span>
              </button>
            )}
            <MenuBrowse menu={menu} sells={sells} qtyOf={qtyOf} onAdd={add} wide={inPlace} />
          </motion.div>
        )}

        {d.reviews.length > 0 && (
          <section className="mt-8">
            <h2 className="text-xl mb-3">What people said</h2>
            <div className="space-y-3">{d.reviews.slice(0, 5).map((v, i) => (
              <div key={i} className="card p-4">
                <div className="flex items-center gap-2"><span className="pill pill-ready"><Star size={11} fill="currentColor" /> {v.rating}</span><span className="font-semibold text-sm">{v.guest ?? "Guest"}</span><span className="text-xs text-[var(--color-label-3)] ml-auto">{new Date(v.at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</span></div>
                {v.body && <p className="text-sm mt-2">{v.body}</p>}
                {v.reply && <p className="text-sm mt-2 pl-3 border-l-2 border-[var(--color-champagne)] text-[var(--color-label-2)]"><b>Reply:</b> {v.reply}</p>}
              </div>))}</div>
          </section>
        )}
        {atTable && <Link href={`/feedback/${slug}?t=${encodeURIComponent(tableToken!)}`} className="mt-6 h-12 rounded-full flex items-center justify-center gap-2 text-[14px] font-semibold border border-[var(--color-separator)] bg-[var(--color-bg-2)]" data-rate-link><Star size={16} aria-hidden /> Rate your meal</Link>}
      </main>

      {/* The basket bar (2026-10-27, the owner: "not looking good"): one capsule in the page's ink — the bag with its count on a
          badge, the total large with what was saved under it, and View order as its own bright key. Gone while the sheet is up. */}
      <AnimatePresence>{mode === "order" && lines.length > 0 && !cartOpen && (
        <motion.div initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }} transition={{ type: "spring", stiffness: 340, damping: 30 }}
          className="fixed bottom-[max(12px,env(safe-area-inset-bottom))] inset-x-3 z-40 max-w-xl mx-auto" data-basket-bar>
          <button type="button" onClick={() => setCartOpen(true)} aria-label={`View your order — ${count} item${count === 1 ? "" : "s"}, ${formatINR(total)}`}
            className="w-full h-[68px] rounded-[26px] px-2.5 flex items-center gap-3 bg-[var(--color-label)] text-[var(--color-on-label)] shadow-[0_22px_44px_-18px_rgb(0_0_0/.6)] active:scale-[.985] transition">
            <span className="relative h-12 w-12 shrink-0 rounded-[18px] grid place-items-center bg-[color-mix(in_srgb,var(--color-on-label)_12%,transparent)]" aria-hidden>
              <ShoppingBag size={21} />
              <motion.span key={count} initial={{ scale: .4 }} animate={{ scale: 1 }} className="absolute -top-1.5 -right-1.5 h-[22px] min-w-[22px] px-1 rounded-full grid place-items-center text-[11.5px] font-extrabold num bg-[var(--color-tint)] text-[var(--color-on-tint)] ring-2 ring-[var(--color-label)]" data-basket-count>{count}</motion.span>
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block font-display num text-[22px] leading-none" data-basket-total>{formatINR(total)}</span>
              <span className={cn("block mt-1 text-[12px] font-semibold truncate", disc > 0 ? "text-[color-mix(in_srgb,var(--color-tint)_55%,var(--color-on-label))]" : "opacity-70")}>{disc > 0 ? `You save ${formatINR(disc)}` : `${count} item${count === 1 ? "" : "s"} · with GST`}</span>
            </span>
            <span className="shrink-0 h-12 pl-4 pr-2.5 rounded-[18px] inline-flex items-center gap-0.5 text-[14.5px] font-bold bg-[var(--color-tint)] text-[var(--color-on-tint)]">View order<ChevronRight size={18} strokeWidth={2.6} aria-hidden /></span>
          </button>
        </motion.div>
      )}</AnimatePresence>

      {/* The order sheet (2026-10-27, the owner: "upgrade this design"): where it goes (the table as a card, or delivery /
          takeaway), each line a card with the food mark, its price and a 44px stepper (the bin at one), Add more; the bill
          on its own panel with To pay large and the saving as a chip; the guest's details with icons, the kitchen note with
          one-tap notes; how to pay; a refusal said in red right above the button; and Place order pinned to the foot with
          the total on it (the Sheet's own pinned footer). */}
      <Sheet open={cartOpen} onClose={() => setCartOpen(false)} title="Your order">
        <div className="space-y-5" data-order-sheet>
          {atTable ? (
            <div className="flex items-center gap-3 rounded-[18px] bg-[var(--color-green-2)] px-3.5 py-3" data-sheet-table>
              <span className="h-11 w-11 rounded-[15px] grid place-items-center bg-[var(--color-tint)] text-[var(--color-on-tint)] shrink-0" aria-hidden><UtensilsCrossed size={19} /></span>
              <span className="min-w-0"><span className="block text-[15.5px] font-bold leading-tight">Table {d.table!.name}</span><span className="block text-[12.5px] text-[var(--color-label-2)] mt-0.5">Dine-in · brought to your table</span></span>
            </div>
          ) : atRoom ? (
            <div className="flex items-center gap-3 rounded-[18px] bg-[var(--color-green-2)] px-3.5 py-3" data-sheet-room>
              <span className="h-11 w-11 rounded-[15px] grid place-items-center bg-[var(--color-tint)] text-[var(--color-on-tint)] shrink-0" aria-hidden><BedDouble size={19} /></span>
              <span className="min-w-0"><span className="block text-[15.5px] font-bold leading-tight">Room {d.room!.number}</span><span className="block text-[12.5px] text-[var(--color-label-2)] mt-0.5">Room service · brought to your room</span></span>
            </div>
          ) : (d.delivery && d.takeaway) && <Segmented value={omode as "delivery" | "takeaway"} onChange={setOmode} className="w-full" options={[{ value: "delivery", label: "Delivery" }, { value: "takeaway", label: "Takeaway" }]} />}

          <section>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11.5px] font-extrabold uppercase tracking-[.12em] text-[var(--color-label-2)]">{count} item{count === 1 ? "" : "s"}</span>
              <button type="button" onClick={() => setCartOpen(false)} className="-my-2 -mr-2 h-11 px-3 rounded-full inline-flex items-center gap-1 text-[13px] font-bold text-[var(--color-tint)] hover:bg-[var(--color-fill)]" data-add-more><Plus size={15} strokeWidth={2.6} aria-hidden />Add more</button>
            </div>
            <div className="space-y-2" data-sheet-lines>
              {lines.map((l) => (
                <div key={l.key} className="flex items-center gap-3 rounded-[18px] bg-[var(--color-bg)] border border-[var(--color-separator)] p-2.5 pl-3.5" data-sheet-line>
                  <FoodMark veg={l.item.is_veg} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[14.5px] font-semibold leading-snug truncate">{lineName(l.item, l.variant)}</span>
                    {lineExtras({ addons: l.addons, components: l.item.components }).map((x, j) => <span key={j} className="block text-[12px] text-[var(--color-label-2)] truncate">{x}</span>)}
                    <span className="block mt-0.5 text-[13.5px] font-bold num">{formatINR(linePrice(l.item, l.variant, l.addons) * l.qty)}</span>
                  </span>
                  <div className="flex items-center h-11 rounded-[14px] bg-[var(--color-fill)] shrink-0" data-sheet-stepper>
                    <button type="button" onClick={() => bumpLine(l.key, -1)} className="h-11 w-11 grid place-items-center rounded-[14px] active:scale-90 transition" aria-label={l.qty === 1 ? `Remove ${l.item.name}` : `One less ${l.item.name}`}>{l.qty === 1 ? <Trash2 size={16} className="text-[var(--color-red)]" /> : <Minus size={16} strokeWidth={2.6} />}</button>
                    <span className="num w-6 text-center text-[15px] font-bold" aria-live="polite">{l.qty}</span>
                    <button type="button" onClick={() => bumpLine(l.key, 1)} className="h-11 w-11 grid place-items-center rounded-[14px] active:scale-90 transition" aria-label={`One more ${l.item.name}`}><Plus size={16} strokeWidth={2.6} /></button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[20px] bg-[var(--color-bg)] border border-[var(--color-separator)] p-4" data-sheet-bill>
            <div className="space-y-2 text-[14px]">
              <Row k="Item total" v={sub} />
              {disc > 0 && <Row k={bestOffer!.title} v={-disc} good />}
              {fee > 0 && <Row k={omode === "delivery" ? "Delivery & packing" : "Packing"} v={fee} />}
              {gst > 0 && <Row k={gstRates.length === 1 ? `GST ${gstRates[0]}%` : "GST"} v={gst} />}
            </div>
            {/* 0183: a coupon code box — not at a room's menu (room service goes on the stay bill) */}
            {!atRoom && (coupon ? (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-[var(--color-green-2)] px-3 py-2 text-[13px]" data-coupon-on>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-green)] min-w-0"><Percent size={13} aria-hidden /><span className="truncate">Code {coupon.code} applied{sub < coupon.min ? " — add more to use it" : ""}</span></span>
                <button type="button" className="text-[var(--color-label-2)] underline shrink-0" onClick={() => { setCoupon(null); setCodeInput(""); setCouponErr(null); }}>Remove</button>
              </div>
            ) : (
              <div className="mt-3">
                <div className="flex gap-2">
                  <input value={codeInput} onChange={(e) => { setCodeInput(e.target.value); setCouponErr(null); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCode(); } }} placeholder="Have a code?" aria-label="Coupon code" maxLength={24}
                    className="flex-1 min-w-0 h-11 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg-2)] px-3 text-[14px] uppercase placeholder:normal-case placeholder:text-[var(--color-label-3)]" />
                  <button type="button" disabled={pending || codeInput.trim().length < 2} onClick={applyCode} className="h-11 px-4 rounded-xl bg-[var(--color-fill)] text-[var(--color-label)] font-semibold text-[14px] disabled:opacity-50">Apply</button>
                </div>
                {couponErr && <p className="mt-1.5 text-[12px] text-[var(--color-red)]" data-coupon-err>{couponErr}</p>}
              </div>
            ))}
            <div className="mt-3 pt-3 border-t border-dashed border-[var(--color-line-2)] flex items-end justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-[12px] font-extrabold uppercase tracking-[.1em] text-[var(--color-label-2)]">{atRoom ? "On your room bill" : "To pay"}</span>
                {disc > 0 && <span className="mt-1 inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11.5px] font-bold bg-[var(--color-green-2)] text-[var(--color-green)] num"><Check size={12} strokeWidth={3} aria-hidden />You save {formatINR(disc)}</span>}
              </span>
              <span className="font-display num text-[30px] leading-none" data-sheet-total>{formatINR(total)}</span>
            </div>
            {earnPoints > 0 && <p className="mt-2.5 text-[12.5px] text-[var(--color-tint)] font-semibold" data-earn-points>You’ll earn {earnPoints} point{earnPoints === 1 ? "" : "s"} on this order.</p>}
          </section>
          {!inPlace && sub < Number(d.min_order) && <p className="text-sm text-[var(--color-red)]">Add {formatINR(Number(d.min_order) - sub)} more — the minimum order here is {formatINR(d.min_order)}.</p>}

          <section className="space-y-3" data-sheet-details>
            <span className="block text-[11.5px] font-extrabold uppercase tracking-[.12em] text-[var(--color-label-2)]">{atRoom ? "Your stay" : "Your details"}</span>
            {atRoom ? (pass ? (
              <div className="flex items-center gap-3 rounded-[16px] bg-[var(--color-green-2)] px-3.5 py-3 text-[13.5px]" data-room-verified>
                <Check size={17} strokeWidth={3} className="shrink-0 text-[var(--color-green)]" aria-hidden />
                <span className="flex-1 min-w-0 font-semibold">Confirmed for this stay</span>
                <button type="button" onClick={forget} className="-my-2 h-11 px-3 rounded-full text-[13px] font-semibold text-[var(--color-label-2)] hover:bg-[var(--color-fill)]">Not you?</button>
              </div>
            ) : (
              <Field label="Last 4 digits of the phone number on your booking">
                <div className="relative"><Phone size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-label-3)] pointer-events-none" aria-hidden />
                  <input aria-label="Last 4 digits of your phone number" inputMode="numeric" autoComplete="off" maxLength={4} value={digits} onChange={(e) => setDigits(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="••••" className="num !pl-11 tracking-[.3em]" data-room-digits /></div>
              </Field>
            )) : <div className="grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
              <Field label="Name"><div className="relative"><User size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-label-3)] pointer-events-none" aria-hidden /><input aria-label="Name" autoComplete="name" value={guest.full_name} onChange={(e) => setGuest({ ...guest, full_name: e.target.value })} placeholder="Your name" className="!pl-11" /></div></Field>
              <Field label="Phone"><div className="relative"><Phone size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-label-3)] pointer-events-none" aria-hidden /><PhoneInput aria-label="Phone" value={guest.phone} onValue={(v) => setGuest({ ...guest, phone: v })} placeholder="10-digit mobile" className="!pl-11" /></div></Field>
            </div>}
            {omode === "delivery" && <Field label="Delivery address"><textarea rows={2} value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Door number, street, landmark" /></Field>}
            <Field label="Note for the kitchen"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Less spicy, no onion…" /></Field>
            <div className="flex gap-2 overflow-x-auto -mx-5 px-5 sm:mx-0 sm:px-0 sm:flex-wrap [scrollbar-width:none]" data-quick-notes>
              {QUICK_NOTES.map((w) => { const on = note.split(",").map((x) => x.trim()).includes(w); return (
                <button key={w} type="button" onClick={() => toggleNote(w)} aria-pressed={on} className={cn("shrink-0 h-11 px-3.5 rounded-full border text-[13px] font-semibold inline-flex items-center gap-1.5 transition", on ? "bg-[var(--color-label)] text-[var(--color-on-label)] border-transparent" : "border-[var(--color-separator)] text-[var(--color-label-2)] hover:border-[var(--color-line-2)]")}>
                  {on && <Check size={13} strokeWidth={3} aria-hidden />}{w}</button>); })}
            </div>
          </section>

          <div className="flex items-center gap-3 rounded-[16px] bg-[var(--color-fill)] px-3.5 py-3 text-[13px] text-[var(--color-label-2)]" data-pay-note>
            <Wallet size={18} className="shrink-0 text-[var(--color-label)]" aria-hidden />
            <span>{atRoom ? "Added to your room bill — pay at check-out." : atTable ? "Pay at the table when you're done — cash, UPI or card." : `Pay on ${omode === "delivery" ? "delivery" : "pickup"} — cash, UPI or card. The restaurant confirms within a few minutes.`}</span>
          </div>
          {err && <div role="alert" className="flex gap-2.5 rounded-[16px] bg-[var(--color-red-2)] text-[var(--color-red)] px-3.5 py-3 text-[13.5px] font-semibold" data-order-error><AlertCircle size={18} className="shrink-0 mt-px" aria-hidden />{err}</div>}
          {atRoom
            ? (!d.room!.in_house ? <p className="text-center text-[12.5px] text-[var(--color-red)]" data-order-needs>No guest is checked in to this room — please call reception</p>
               : !pass && digits.length !== 4 && <p className="text-center text-[12.5px] text-[var(--color-label-3)]" data-order-needs>Enter the last 4 digits of your phone number to order</p>)
            : (!guest.full_name || !isMobile(guest.phone)) && <p className="text-center text-[12.5px] text-[var(--color-label-3)]" data-order-needs>Add your name and phone to place the order</p>}
          <GuestNotice property={d.name} use="for this order" />
          <div>
            <button type="button" onClick={placeNow} disabled={pending || (atRoom ? !d.room!.in_house || (!pass && digits.length !== 4) : !guest.full_name || !isMobile(guest.phone)) || (!inPlace && sub < Number(d.min_order)) || (omode === "delivery" && !addr)}
              className="w-full h-14 rounded-[18px] pl-5 pr-2 flex items-center gap-3 bg-[var(--color-tint)] text-[var(--color-on-tint)] text-[16px] font-bold shadow-[0_16px_30px_-16px_color-mix(in_srgb,var(--color-tint)_90%,transparent)] disabled:opacity-45 active:scale-[.985] transition" data-place-order>
              {pending ? <LoaderCircle size={20} className="animate-spin shrink-0" aria-hidden /> : <Send size={18} className="shrink-0" aria-hidden />}
              <span className="flex-1 text-left">{pending ? "Placing…" : "Place order"}</span>
              <span className="h-10 px-3.5 rounded-[13px] grid place-items-center bg-[color-mix(in_srgb,var(--color-on-tint)_18%,transparent)] font-display num text-[19px]">{formatINR(total)}</span>
            </button>
          </div>
        </div>
      </Sheet>
      {/* the question a dish asks: size, extras, how many */}
      <OptionChooser item={chooser} withNote={false} onClose={() => setChooser(null)} onAdd={(v, a, q) => { if (chooser) put(chooser, v, a, q); }} />
    </div>
  );
}

const Row = ({ k, v, good }: { k: string; v: number; good?: boolean }) => <div className="flex justify-between gap-3"><span className="min-w-0 truncate text-[var(--color-label-2)]">{k}</span><span className={cn("num shrink-0 font-semibold", good && "text-[var(--color-green)]")}>{v < 0 ? `− ${formatINR(-v)}` : formatINR(v)}</span></div>;

function Confirmation({ kind, data, name, slug, back, onBack }: { kind: "book" | "order"; data: Record<string, unknown>; name: string; slug: string; back?: string; onBack?: () => void }) {
  const d = data as never as { no?: number; ref?: string; date?: string; time?: string; party?: number; offer?: string; discount_pct?: number; total?: number; eta?: number; mode?: string; table?: string; room?: string; accepted?: boolean; order_no?: number; phone?: string; address?: string; id?: string };
  const room = d.mode === "room";
  return (
    <div className="min-h-dvh grid place-items-center p-6 aurora">
      <motion.div initial={{ opacity: 0, y: 14, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 26 }} className="material-thick p-8 max-w-md w-full text-center rounded-[28px]">
        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: .15, type: "spring", stiffness: 400, damping: 18 }} className="h-16 w-16 rounded-3xl bg-[var(--color-green-2)] grid place-items-center mx-auto text-[var(--color-green)]"><Check size={30} strokeWidth={3} /></motion.span>
        <h1 className="text-3xl mt-5">{kind === "book" ? <>Table <em>booked</em></> : <>Order <em>placed</em></>}</h1>
        <p className="text-[var(--color-label-2)] mt-1.5">{name}</p>
        <div className="card p-4 mt-5 text-left text-sm space-y-1.5">
          {kind === "book" ? (<>
            <div className="flex justify-between"><span className="text-[var(--color-label-2)]">Reference</span><span className="num font-bold">#{d.no}</span></div>
            <div className="flex justify-between"><span className="text-[var(--color-label-2)]">When</span><span className="num">{d.date} · {d.time}</span></div>
            <div className="flex justify-between"><span className="text-[var(--color-label-2)]">Party</span><span className="num">{d.party} people</span></div>
            {d.offer && <div className="flex justify-between"><span className="text-[var(--color-label-2)]">Offer</span><span className="font-semibold">{d.offer}{d.discount_pct ? ` · ${d.discount_pct}% off` : ""}</span></div>}
          </>) : (<>
            <div className="flex justify-between"><span className="text-[var(--color-label-2)]">Reference</span><span className="num font-bold">{d.ref}</span></div>
            <div className="flex justify-between"><span className="text-[var(--color-label-2)]">{d.mode === "delivery" ? "Arriving in" : "Ready in"}</span><span className="num">~{d.eta} min</span></div>
            <div className="flex justify-between text-base font-bold pt-1.5 border-t border-[var(--color-separator)]" data-confirm-total><span>{room ? "On your room bill" : "To pay"}</span><span className="num">{formatINR(Number(d.total ?? 0))}</span></div>
          </>)}
        </div>
        <p className="text-sm text-[var(--color-label-2)] mt-4" data-confirm-note>{kind === "book" ? "Show this number at the door — they already have your booking." : room
          ? (d.accepted ? `The kitchen has it${d.order_no ? ` as order #${d.order_no}` : ""}. It comes to Room ${d.room ?? ""} and goes on your room bill — pay at check-out.` : `Reception will confirm it in a moment and send it to the kitchen. It comes to Room ${d.room ?? ""} and goes on your room bill.`)
          : d.mode === "dine_in" ? (d.accepted ? `The kitchen has it${d.order_no ? ` as order #${d.order_no}` : ""}. It comes to Table ${d.table ?? ""}. Pay at the table when you are done.` : `The counter will confirm it in a moment and send it to the kitchen. It comes to Table ${d.table ?? ""}.`) : "The kitchen has it. Pay on delivery — cash, UPI or card."}</p>
        <div className="flex gap-2 mt-5">
          {d.phone && <a href={`tel:${d.phone}`} className="flex-1"><Button variant="gray" className="w-full"><Phone size={15} /> Call</Button></a>}
          {kind === "order" && d.mode !== "dine_in" && !room && <TrackLink id={d.id} phone={d.phone} />}
          {onBack ? <Button className="flex-1" onClick={onBack} data-confirm-more>Order more</Button>
            : <Link href={back ?? `/dine/${slug}`} className="flex-1"><Button className="w-full">Done</Button></Link>}
        </div>
      </motion.div>
    </div>
  );
}

/** Track your order (0140): the link appears once the order's own token comes back for the phone that placed it. */
function TrackLink({ id, phone }: { id?: string; phone?: string }) {
  const [tok, setTok] = useState<string | null>(null);
  useEffect(() => { if (!id || !phone) return; void trackToken(id, phone).then((r) => { if ("token" in r && r.token) setTok(r.token); }); }, [id, phone]);
  if (!tok) return null;
  return <Link href={`/track/${tok}`} className="flex-1" data-track-link><Button variant="gray" className="w-full"><MapPin size={15} /> Track</Button></Link>;
}
