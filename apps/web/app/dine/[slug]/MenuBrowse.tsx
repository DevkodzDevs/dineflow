"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { Sheet, cn } from "@/components/ui";
import { formatINR } from "@/lib/format";
import { DishImage } from "@/components/menu/DishImage";
import { glyphFor } from "@/components/menu/DishGlyph";
import { hasOptions, tilePrice, type AddonGroup, type Variant } from "@dineflow/shared";
import { DishArt } from "./DishArt";

export type Item = { id: string; name: string; price: number; gst_rate?: number | null; is_veg: boolean; description: string | null; available: boolean; online?: boolean; image_url?: string | null; image_credit?: string | null; variants?: Variant[]; addon_groups?: AddonGroup[]; is_combo?: boolean; components?: { name: string; qty: number }[] };
type Group = { id: string; name: string; items: Item[] };
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** the page's top edge to `y`, smoothly unless the phone asks for no movement */
const goTo = (y: number) => window.scrollTo({ top: Math.max(0, y), behavior: still() ? "auto" : "smooth" });
/** the height the pinned rail covers — a section's heading stops under it */
const RAIL = 62;
const credit = (c: string) => c.replace(/^Photo: /, "");

/**
 * The menu a guest orders from (2026-12-27, the owner: "modern, clean, and it must never break on a phone"): search, a Veg
 * switch where the menu has both kinds, the categories as a rail pinned to the top — it follows the scroll, a tap goes to the
 * section — and the dishes, what is sold out last. A tap on a dish opens it large (DishSheet). The rail keeps its own state,
 * so scrolling never re-renders the dishes; everything here is already on the page, nothing is asked of the server.
 */
export function MenuBrowse({ menu, sells, qtyOf, onAdd, wide }: { menu: Group[]; sells: (i: Item) => boolean; qtyOf: (id: string) => number; onAdd: (id: string, n: number) => void; wide?: boolean }) {
  const [q, setQ] = useState(""); const [veg, setVeg] = useState(false);
  const [look, setLook] = useState<{ item: Item; cat: string } | null>(null);
  const box = useRef<HTMLDivElement>(null); const field = useRef<HTMLInputElement>(null);
  const all = useMemo(() => menu.flatMap((c) => c.items), [menu]);
  const both = useMemo(() => all.some((i) => i.is_veg) && all.some((i) => !i.is_veg), [all]);
  const credited = useMemo(() => all.filter((i) => i.image_url && i.image_credit), [all]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const groups = menu.map((c) => ({ ...c, items: c.items
    .filter((i) => (!veg || i.is_veg) && words.every((w) => `${i.name} ${c.name} ${i.description ?? ""}`.toLowerCase().includes(w)))
    .sort((a, b) => Number(sells(b)) - Number(sells(a))) })).filter((c) => c.items.length > 0);
  const toSearch = () => { field.current?.focus({ preventScroll: true }); if (box.current) goTo(box.current.getBoundingClientRect().top + window.scrollY - 12); };

  if (!all.length) return <p className="py-14 text-center text-[15px] text-[var(--color-label-2)]" data-menu-none>The menu is coming soon</p>;
  return (
    <div data-menu-browse>
      <div ref={box} className="flex items-center gap-2" data-menu-search>
        <div className="relative flex-1 min-w-0">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--color-label-3)] pointer-events-none" aria-hidden />
          <input ref={field} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setQ(""); }}
            placeholder="Search dishes" aria-label="Search dishes" className={cn("!h-12 !min-h-12 !py-0 !pl-11 !rounded-full", q ? "!pr-11" : "!pr-3")} />
          {q && <button type="button" onClick={() => { setQ(""); field.current?.focus(); }} aria-label="Clear the search" className="absolute right-0.5 top-0.5 h-11 w-11 grid place-items-center rounded-full text-[var(--color-label-2)]"><X size={18} /></button>}
        </div>
        {both && <button type="button" role="switch" aria-checked={veg} onClick={() => setVeg(!veg)} data-veg-only
          className={cn("shrink-0 h-12 px-4 rounded-full inline-flex items-center gap-2 text-[14px] font-bold border transition-colors", veg ? "bg-[var(--color-green-2)] border-[var(--color-green)] text-[var(--color-green)]" : "bg-[var(--color-bg-2)] border-[var(--color-separator)] text-[var(--color-label)]")}><FoodMark veg />Veg</button>}
      </div>

      <Rail groups={groups} box={box} onSearch={toSearch} />

      {groups.length === 0 && (
        <div className="py-14 text-center" data-menu-empty>
          <p className="text-[17px] font-bold">No dish found</p>
          <button type="button" onClick={() => { setQ(""); setVeg(false); }} className="mt-3 h-11 px-5 rounded-full bg-[var(--color-fill)] text-[14px] font-semibold">Show all</button>
        </div>)}
      {groups.map((c) => (
        <section key={c.id} id={`cat-${c.id}`} data-menu-section={c.id} className="pt-3 pb-5">
          <div className="flex items-baseline gap-2 mb-3"><h2 className="text-[23px] min-w-0 break-words">{c.name}</h2><span className="text-[13px] font-semibold text-[var(--color-label-3)] num">{c.items.length}</span></div>
          <div className={cn("grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]", wide && "xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]")}>
            {c.items.map((i) => <DishCard key={i.id} i={i} cat={c.name} sells={sells(i)} qty={qtyOf(i.id)} onAdd={() => onAdd(i.id, 1)} onLess={() => onAdd(i.id, -1)} onLook={() => setLook({ item: i, cat: c.name })} />)}
          </div>
        </section>
      ))}

      {/* library photos carry their author and licence (CC BY / BY-SA): off the pictures, all named here and on the dish */}
      {credited.length > 0 && (
        <details className="mt-2 text-[12.5px] text-[var(--color-label-2)]" data-photo-credits>
          <summary className="min-h-11 inline-flex items-center cursor-pointer font-semibold">Photos are illustrative · credits</summary>
          <ul className="pb-3 space-y-1.5">{credited.map((i) => <li key={i.id} className="break-words" data-photo-credit><b className="font-semibold text-[var(--color-label)]">{i.name}</b> — {credit(i.image_credit!)}</li>)}</ul>
        </details>)}

      <DishSheet look={look} sells={look ? sells(look.item) : false} qty={look ? qtyOf(look.item.id) : 0} onClose={() => setLook(null)}
        onAdd={() => { if (!look) return; onAdd(look.item.id, 1); setLook(null); }} onStep={(n) => { if (look) onAdd(look.item.id, n); }} />
    </div>
  );
}

/** The categories, pinned: the one being read is lit and kept in the middle; the magnifier appears once the search box has
 *  scrolled away. One category needs no rail. */
function Rail({ groups, box, onSearch }: { groups: Group[]; box: React.RefObject<HTMLDivElement | null>; onSearch: () => void }) {
  const [on, setOn] = useState<string | null>(null); const [far, setFar] = useState(false);
  const row = useRef<HTMLDivElement>(null); const held = useRef(0);
  const ids = groups.map((g) => g.id).join(",");
  const lit = on && groups.some((g) => g.id === on) ? on : groups[0]?.id ?? null;
  useEffect(() => {
    const seen = new Set<string>(); const order = ids.split(",").filter(Boolean);
    /* the band just under the rail: whichever section crosses it first is the one being read */
    const io = new IntersectionObserver((es) => {
      for (const e of es) { const id = (e.target as HTMLElement).dataset.menuSection!; if (e.isIntersecting) seen.add(id); else seen.delete(id); }
      if (Date.now() < held.current) return;
      const now = order.find((id) => seen.has(id)); if (now) setOn(now);
    }, { rootMargin: `-${RAIL + 24}px 0px -65% 0px` });
    for (const id of order) { const el = document.getElementById(`cat-${id}`); if (el) io.observe(el); }
    return () => io.disconnect();
  }, [ids]);
  useEffect(() => {
    if (!box.current) return;
    const io = new IntersectionObserver(([e]) => setFar(!e.isIntersecting && e.boundingClientRect.top < 0)); io.observe(box.current);
    return () => io.disconnect();
  }, [box]);
  useEffect(() => {   // the lit one to the middle of the rail — the rail's own scroll, never the page's
    const r = row.current, c = lit ? r?.querySelector<HTMLElement>(`[data-cat="${lit}"]`) : null; if (!r || !c) return;
    r.scrollTo({ left: c.offsetLeft - (r.clientWidth - c.offsetWidth) / 2, behavior: still() ? "auto" : "smooth" });
  }, [lit]);
  if (groups.length < 2 && !far) return <div className="h-3" />;
  const go = (id: string) => { const el = document.getElementById(`cat-${id}`); if (!el) return; held.current = Date.now() + 900; setOn(id); goTo(el.getBoundingClientRect().top + window.scrollY - RAIL); };
  return (
    <nav aria-label="Menu sections" data-menu-rail className={cn("sticky top-0 z-30 -mx-5 mt-2 bg-[var(--color-bg)] flex items-center h-[62px]", far && "shadow-[0_12px_14px_-14px_rgb(0_0_0/.35)]")}>
      {far && <button type="button" onClick={onSearch} aria-label="Search dishes" className="shrink-0 ml-3 h-11 w-11 rounded-full grid place-items-center bg-[var(--color-bg-2)] border border-[var(--color-separator)]" data-rail-search><Search size={18} /></button>}
      <div ref={row} className={cn("relative flex-1 min-w-0 flex gap-2 overflow-x-auto overscroll-x-contain px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", far && "[mask-image:linear-gradient(90deg,transparent,#000_18px)]")}>
        {groups.map((g) => { const pic = g.items.find((i) => i.image_url)?.image_url; const Icon = glyphFor(g.items[0].name, g.name); const at = g.id === lit; return (
          <button key={g.id} type="button" onClick={() => go(g.id)} aria-current={at || undefined} data-cat={g.id}
            className={cn("shrink-0 h-11 pl-1.5 pr-4 rounded-full inline-flex items-center gap-2 text-[14px] font-bold whitespace-nowrap border transition-colors", at ? "bg-[var(--color-label)] text-[var(--color-on-label)] border-transparent" : "bg-[var(--color-bg-2)] text-[var(--color-label)] border-[var(--color-separator)]")}>
            {pic ? <DishImage src={pic} w={120} className="h-8 w-8 rounded-full object-cover bg-[var(--color-fill)]" />
              : <span className="h-8 w-8 rounded-full grid place-items-center bg-[var(--color-green-2)] text-[var(--color-green)]" aria-hidden><Icon size={17} /></span>}
            {g.name}
          </button>); })}
      </div>
    </nav>
  );
}

/** The Indian food mark: a green square with a dot is vegetarian, a red one with a triangle is not. */
export const FoodMark = ({ veg }: { veg: boolean }) => (
  <span role="img" aria-label={veg ? "Vegetarian" : "Non-vegetarian"} className="h-[15px] w-[15px] shrink-0 rounded-[3px] border-[1.5px] grid place-items-center bg-[var(--color-bg-2)]" style={{ borderColor: veg ? "var(--color-green)" : "var(--color-red)" }}>
    {veg ? <span className="h-[7px] w-[7px] rounded-full bg-[var(--color-green)]" /> : <span className="h-0 w-0 border-x-[4px] border-x-transparent border-b-[7px] border-b-[var(--color-red)]" />}
  </span>
);

/** + on a dish, or − n + once it is in the basket (2026-10-27, the owner: "no ADD — only a plus icon is enough"): a 44px
 *  round key in the tint, ringed in the card's colour, riding the photo's corner; the stepper sits centred under the photo.
 *  A dish that asks a question (a size, add-ons) opens the chooser on its own — it is never added blind. */
function AddControl({ name, qty, onAdd, onLess, custom }: { name: string; qty: number; onAdd: () => void; onLess: () => void; custom: boolean }) {
  return qty ? (
    <div className="flex items-center h-11 rounded-full bg-[var(--color-tint)] text-[var(--color-on-tint)] ring-[3px] ring-[var(--color-bg-2)]" data-dish-stepper>
      <button type="button" onClick={onLess} className="h-11 w-11 grid place-items-center rounded-full active:scale-90 transition" aria-label={`One less ${name}`}><Minus size={17} strokeWidth={2.8} /></button>
      <span className="num w-5 text-center font-extrabold text-[15px]" aria-live="polite">{qty}</span>
      <button type="button" onClick={onAdd} className="h-11 w-11 grid place-items-center rounded-full active:scale-90 transition" aria-label={`One more ${name}`}><Plus size={17} strokeWidth={2.8} /></button>
    </div>
  ) : (
    <button type="button" onClick={onAdd} aria-label={`Add ${name}${custom ? " — choose options" : ""}`} data-dish-add
      className="h-11 w-11 rounded-full grid place-items-center bg-[var(--color-tint)] text-[var(--color-on-tint)] ring-[3px] ring-[var(--color-bg-2)] active:scale-90 hover:brightness-110 transition">
      <Plus size={22} strokeWidth={2.8} aria-hidden />
    </button>
  );
}

const asksOf = (i: Item) => [(i.variants?.length ?? 0) > 1 ? `${i.variants!.length} sizes` : null, (i.addon_groups?.length ?? 0) > 0 ? "add-ons" : null].filter(Boolean).join(" · ") || "Options";
const Price = ({ i, big }: { i: Item; big?: boolean }) => { const tp = tilePrice(i); return (
  <span className="inline-flex items-baseline gap-1">
    {tp.from && <span className="text-[11.5px] font-semibold text-[var(--color-label-2)]">from</span>}
    <span className={cn("num font-bold text-[var(--color-label)]", big ? "text-[24px]" : "text-[17px]")} data-dish-price>{formatINR(tp.price, { whole: true })}</span>
  </span>); };

/** A dish (2026-10-27; cleaner 2026-12-27): the food mark, the name on two lines at most, a line or two about it, the price;
 *  always a picture on the right — the photo, or the dish's drawn plate — with + on its corner. The whole card opens the
 *  dish (the name's button stretched over it); + and the options chip sit above that. */
function DishCard({ i, cat, sells, qty, onAdd, onLess, onLook }: { i: Item; cat: string; sells: boolean; qty: number; onAdd: () => void; onLess: () => void; onLook: () => void }) {
  const custom = hasOptions(i);
  return (
    <article className={cn("relative flex gap-3 rounded-[24px] bg-[var(--color-bg-2)] p-3 ring-1 ring-[var(--color-separator)]", qty > 0 && "!ring-2 !ring-[var(--color-tint)]", !sells && "opacity-60")} data-dish-row>
      <div className="flex-1 min-w-0 flex flex-col pl-1 pt-0.5">
        <div className="flex items-center gap-1.5 min-h-5"><FoodMark veg={i.is_veg} />
          {i.is_combo && <span className="h-5 px-2 rounded-full text-[10.5px] font-bold uppercase tracking-wide bg-[var(--color-violet-2)] text-[var(--color-violet)] inline-flex items-center">Combo</span>}</div>
        {/* a div, not an h3: headings take the condensed display face, and a dish name reads better in the body face */}
        <div role="heading" aria-level={3} className="mt-1 text-[16px] font-bold leading-snug text-[var(--color-label)]">
          <button type="button" onClick={onLook} className="!min-h-0 !min-w-0 text-left line-clamp-2 break-words after:absolute after:inset-0 after:rounded-[24px] after:content-['']" data-dish-open>{i.name}</button></div>
        {i.is_combo && (i.components?.length ?? 0) > 0 ? <p className="mt-1 text-[13px] leading-snug text-[var(--color-label-2)] line-clamp-2">{i.components!.map((c) => `${c.qty}× ${c.name}`).join(", ")}</p>
          : i.description && <p className="mt-1 text-[13px] leading-snug text-[var(--color-label-2)] line-clamp-2">{i.description}</p>}
        <div className="mt-auto pt-2 flex items-center gap-x-2 gap-y-1 flex-wrap min-w-0">
          <Price i={i} />
          {/* what a dish with choices asks — a 44px target by its ::before */}
          {custom && sells && <button type="button" onClick={onAdd} aria-label={`Choose ${asksOf(i)} for ${i.name}`} className="relative z-10 h-7 px-2.5 rounded-full inline-flex items-center gap-1 text-[11.5px] font-bold bg-[var(--color-fill)] text-[var(--color-label-2)] max-w-full before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']" data-dish-options><SlidersHorizontal size={12} aria-hidden className="shrink-0" /><span className="truncate">{asksOf(i)}</span></button>}
        </div>
      </div>
      <div className="relative shrink-0 w-[112px] sm:w-[124px] pb-2.5 self-start">
        {i.image_url
          ? <DishImage src={i.image_url} w={330} alt={i.name} className={cn("h-[112px] sm:h-[124px] w-full rounded-[18px] object-cover bg-[var(--color-fill)]", !sells && "grayscale")} data-dish-photo />
          : <DishArt name={i.name} category={cat} veg={i.is_veg} dim={!sells} className="h-[112px] sm:h-[124px] w-full rounded-[18px]" />}
        {!sells ? <div className="absolute bottom-1 inset-x-0 flex justify-center"><span className="pill pill-served" data-not-sold={i.available ? "online" : "out"}>{i.available ? "not online" : "sold out"}</span></div>
          : <div className={cn("absolute z-10 bottom-0 flex", qty ? "inset-x-0 justify-center" : "-right-0.5")}><AddControl name={i.name} qty={qty} onAdd={onAdd} onLess={onLess} custom={custom} /></div>}
      </div>
    </article>
  );
}

/** One dish, large: its picture, everything said about it, who took the photo, and one key to add it (or choose its size). */
function DishSheet({ look, sells, qty, onClose, onAdd, onStep }: { look: { item: Item; cat: string } | null; sells: boolean; qty: number; onClose: () => void; onAdd: () => void; onStep: (n: number) => void }) {
  const i = look?.item; const custom = i ? hasOptions(i) : false;
  return (
    <Sheet open={!!i} onClose={onClose} title={i?.name ?? ""}>
      {i && <div className="space-y-4" data-dish-sheet>
        {i.image_url ? <DishImage src={i.image_url} w={800} alt={i.name} className="w-full aspect-[4/3] max-h-[38dvh] rounded-[22px] object-cover bg-[var(--color-fill)]" />
          : <DishArt name={i.name} category={look!.cat} veg={i.is_veg} className="w-full aspect-[2/1] max-h-[30dvh] rounded-[22px]" />}
        <div className="flex items-center justify-between gap-3"><Price i={i} big /><span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--color-label-2)]"><FoodMark veg={i.is_veg} />{i.is_veg ? "Veg" : "Non-veg"}</span></div>
        {i.description && <p className="text-[15px] leading-relaxed text-[var(--color-label-2)] break-words">{i.description}</p>}
        {i.is_combo && (i.components?.length ?? 0) > 0 && <p className="text-[14px] text-[var(--color-label-2)]">Comes with {i.components!.map((c) => `${c.qty}× ${c.name}`).join(", ")}</p>}
        {i.image_url && i.image_credit && <p className="text-[11.5px] text-[var(--color-label-3)] break-words" data-photo-credit>Illustrative · {credit(i.image_credit)}</p>}
        <div>{!sells ? <p className="h-14 rounded-[18px] grid place-items-center bg-[var(--color-fill)] text-[15px] font-semibold text-[var(--color-label-2)]">{i.available ? "Not sold online" : "Sold out"}</p>
          : qty > 0 && !custom ? (
            <div className="h-14 rounded-[18px] flex items-center justify-between bg-[var(--color-tint)] text-[var(--color-on-tint)]">
              <button type="button" onClick={() => onStep(-1)} aria-label={`One less ${i.name}`} className="h-14 w-20 grid place-items-center"><Minus size={20} strokeWidth={2.8} /></button>
              <span className="num text-[18px] font-extrabold" aria-live="polite">{qty}</span>
              <button type="button" onClick={() => onStep(1)} aria-label={`One more ${i.name}`} className="h-14 w-20 grid place-items-center"><Plus size={20} strokeWidth={2.8} /></button>
            </div>)
          : <button type="button" onClick={onAdd} className="w-full h-14 rounded-[18px] inline-flex items-center justify-center gap-2 bg-[var(--color-tint)] text-[var(--color-on-tint)] text-[16px] font-bold active:scale-[.985] transition" data-dish-sheet-add>{custom ? <SlidersHorizontal size={18} aria-hidden /> : <Plus size={20} strokeWidth={2.8} aria-hidden />}{custom ? "Choose options" : "Add to order"}</button>}</div>
      </div>}
    </Sheet>
  );
}
