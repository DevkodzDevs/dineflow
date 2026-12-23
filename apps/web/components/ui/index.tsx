"use client";
import { clsx } from "clsx";
import { motion, AnimatePresence, useDragControls, useMotionValue, animate as animateValue } from "framer-motion";
import { X, Check, ChevronDown, Search, UtensilsCrossed, Package, Truck, Trash2, FileText, Wallet, HardHat, Users, MessageSquareHeart, Star, ClipboardList, Store, CalendarDays, Printer, Globe, LayoutGrid, ListChecks, BarChart3, Lock, Link2, Inbox, QrCode, ShoppingCart, Bike, ShieldCheck, ScrollText, type LucideIcon } from "lucide-react";
import { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";

export const cn = clsx;
export { snap, glide, settle, flipT, fast, enter, listV, itemV, pageV, sheetV, flipV, press, pressCard } from "@/lib/motion";
import { snap, glide, sheetV } from "@/lib/motion";
export { Flip, FlipClock, Loader, PageLoader, Countdown, Waiting, reducedMotion } from "./flip";
export { FlapShuffle, FlapSpell, FlapPercent, FlapClock, FlapMini, FlapBreathe, useNow } from "./Flap";
export { PasswordInput } from "./PasswordInput";
export { PhoneInput } from "./PhoneInput";
import { Loader } from "./flip";
import { FlapShuffle } from "./Flap";
/** The bar along the top while the next page is on its way, and a ring on any tap that has to wait (Busy.tsx). */
export { NavProgress } from "./Busy";
/** The app's own yes/no dialog — `await ask({ title, body, ok, tone })` instead of the browser's confirm() (Confirm.tsx). */
export { ask, askText, ConfirmHost, type AskOpts, type AskTextOpts } from "./Confirm";

/** kept as the old names so existing screens keep working; both now point at the shared springs */
export const spring = snap;
export const springSoft = glide;

/* ── haptic-ish press feedback (Vibration API on Android; no-op elsewhere) ─────────── */
export const tap = (ms = 8) => { try { if (typeof navigator !== "undefined" && "vibrate" in navigator && matchMedia("(pointer: coarse)").matches) navigator.vibrate(ms); } catch { /* ignore */ } };

/* ── Button: HIG styles. Old variant names map onto the new ones so nothing breaks. ─── */
type Variant = "primary" | "filled" | "ink" | "tinted" | "gray" | "ghost" | "plain" | "outline" | "danger";
export function Button({ variant = "primary", size = "md", className, loading, children, onClick, ...p }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; loading?: boolean }) {
  const v = variant === "primary" ? "filled" : variant === "ghost" ? "plain" : variant === "outline" ? "gray" : variant;
  return (
    <motion.button whileTap={{ scale: .96 }} transition={spring}
      className={cn("btn", `btn-${v}`, size === "sm" && "!h-10 !px-4 !text-[13px] !rounded-xl", size === "lg" && "!h-[52px] !px-7 !text-[16px] !rounded-[16px]", className)}
      onClick={(e) => { tap(); onClick?.(e); }} disabled={loading || p.disabled} {...(p as Record<string, unknown>)}>
      {loading ? <><Loader size="xs" tone="plain" className="!-my-1" /><span className="opacity-70">{children}</span></> : children}
    </motion.button>
  );
}

/* ── Flip: one number in a split-flap tile. When the value changes the face turns over. ────
   <Flip value={covers} label="covers" /> · size "md" | "sm" | "xs" · tone "live" | "alert"
   A plain number shows on at least two cards — 6 reads "06" — so a tile never sits on one lonely
   card next to two-card neighbours. pad={n} sets the width; pad={0} leaves the value alone. Only
   plain digits are padded: "2/12", "0%", "1.5" and "now" are shown exactly as given.   */
/* ── Flip: a split-flap tile. Each character is its own flap; when a character changes, the top half
   of the old one folds down and the bottom half of the new one falls in — digit by digit, so 19 → 20
   turns two flaps and 11 → 12 turns one. ─────────────────────────────────────────────────────── */
/** The chevron-down handle at the top of a pushed page — one tap goes back. */
export function DeckHandle({ href, onClick }: { href?: string; onClick?: () => void }) {
  const inner = <span className="deck-handle" aria-label="Back"><ChevronDown size={22} /></span>;
  return href ? <a href={href} onClick={() => tap()}>{inner}</a> : <button onClick={() => { tap(); onClick?.(); }}>{inner}</button>;
}

/** `rest` lets a screen mark its cards (`data-briefing`, `id`, `aria-*`) — a probe or an anchor needs the card, not a wrapper. */
export function Card({ className, children, lift, glow, ...rest }: { className?: string; children: ReactNode; lift?: boolean; glow?: boolean } & Omit<React.HTMLAttributes<HTMLDivElement>, "className" | "children">) {
  const onMove = (e: React.MouseEvent<HTMLDivElement>) => { if (!glow) return; const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`); e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`); };
  return <div {...rest} onMouseMove={onMove} className={cn("card p-5", lift && "feather-lift", glow && "spotlight", className)}>{children}</div>;
}

/* ── A card's footer strip ────────────────────────────────────────────────────────────────
   The card's actions along its foot, edge to edge: a hairline across, a tinted band, one equal
   section per action split by hairlines — the Menu card's footer, which the owner pointed at (Channels
   and Tax use this; Housekeeping keeps its own copy). Make it the card's last child, on a card with no
   padding of its own (`!p-0 overflow-hidden flex flex-col`, the content in a padded `flex-1` div), so
   it sits on the bottom edge however tall the row makes the card. A section is a button, or a link
   when it has `href` (`external` opens a new tab). Tones: `go` the main move on a soft green, `red`
   removes, `quiet` (the default) the rest. Up to four. The strip is its own @container: while a
   section would be under ~104px (26rem for four, 19.5rem for three, 13rem for two) it puts its icon
   over its word, 56px tall; wider, icon beside word, 44px. */
export type StripAction = { key: string; label: string; icon: ReactNode; tone?: "go" | "red" | "quiet"; onClick?: () => void; href?: string; external?: boolean; disabled?: boolean; aria?: string };
/* `go` lays its see-through green over the card colour, so it is the same soft green on a red
   (overdue) card as on a plain one — over the red wash alone it came out olive */
const STRIP_TONE = {
  go: "![background:linear-gradient(var(--color-green-2),var(--color-green-2)),var(--color-bg-2)] text-[var(--color-tint)] hover:brightness-110",
  red: "!bg-transparent text-[var(--color-red)] hover:!bg-[var(--color-red-2)]",
  quiet: "!bg-transparent text-[var(--color-label-2)] hover:!bg-[var(--color-fill)] hover:text-[var(--color-label)]",
} as const;
const STRIP_SIDE = ["",
  "@[6.5rem]:flex-row @[6.5rem]:gap-1.5 @[6.5rem]:h-11 @[6.5rem]:text-[12.5px]",
  "@[13rem]:flex-row @[13rem]:gap-1.5 @[13rem]:h-11 @[13rem]:text-[12.5px]",
  "@[19.5rem]:flex-row @[19.5rem]:gap-1.5 @[19.5rem]:h-11 @[19.5rem]:text-[12.5px]",
  "@[26rem]:flex-row @[26rem]:gap-1.5 @[26rem]:h-11 @[26rem]:text-[12.5px]"];
export function CardStrip({ actions, className, style, ...rest }: { actions: StripAction[] } & React.HTMLAttributes<HTMLDivElement>) {
  const n = actions.length;
  return (
    <div {...rest} className={cn("@container mt-auto grid border-t border-[var(--color-separator)] bg-[color-mix(in_srgb,var(--color-fill)_45%,transparent)] divide-x divide-[var(--color-separator)]", className)}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, ...style }}>
      {actions.map((a) => {
        const cls = cn("w-full min-w-0 inline-flex flex-col items-center justify-center gap-1 h-14 !min-h-0 !rounded-none px-1 text-[11.5px] font-semibold whitespace-nowrap transition-colors disabled:opacity-50 focus-visible:!outline-offset-[-3px] [&_svg]:w-[15px] [&_svg]:h-[15px] [&_svg]:shrink-0",
          STRIP_SIDE[Math.min(n, 4)], STRIP_TONE[a.tone ?? "quiet"]);
        const body = <>{a.icon}<span className="truncate max-w-full">{a.label}</span></>;
        return a.href
          ? <a key={a.key} href={a.href} target={a.external ? "_blank" : undefined} rel={a.external ? "noreferrer" : undefined} onClick={a.onClick} aria-label={a.aria} className={cls} data-act={a.key}>{body}</a>
          : <button key={a.key} type="button" onClick={a.onClick} disabled={a.disabled} aria-label={a.aria} className={cls} data-act={a.key}>{body}</button>;
      })}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  // the <label> is tied to its control — it was tied to nothing, so a screen reader announced 48 of the 50
  // inputs on the till, billing and front desk with no name. Only a plain input, select or textarea is given
  // an id; anything else (PasswordInput, a group of chips) keeps its own wiring.
  const auto = useId();
  const plain = isValidElement(children) && ((typeof children.type === "string" && ["input", "select", "textarea"].includes(children.type)) || !!(children.type as { fieldControl?: boolean }).fieldControl);   // PhoneInput too
  const id = plain ? ((children.props as { id?: string }).id ?? auto) : undefined;
  return <div className="space-y-1.5"><label htmlFor={id}>{label}</label>{plain ? cloneElement(children as ReactElement<{ id?: string }>, { id }) : children}{hint && <p className="footnote">{hint}</p>}</div>;
}

export function Pill({ tone, children }: { tone: "pending" | "preparing" | "ready" | "served" | "alert" | "gold" | "sky"; children: ReactNode }) {
  return <span className={cn("pill", `pill-${tone}`)}>{children}</span>;
}

/** What an empty list is of, as an icon name: a server page can pass it (a Lucide component cannot cross the boundary). */
export type EmptyIcon = "dish" | "pantry" | "purchase" | "supplier" | "waste" | "invoice" | "expense" | "labour" | "people" | "feedback"
  | "review" | "orders" | "online" | "outlet" | "calendar" | "printer" | "web" | "tables" | "list" | "chart" | "sealed" | "link" | "qr" | "inbox"
  | "shield" | "trail" | "search";   // 2026-11-29: Security's all-clear, the Audit trail, a search that matches nothing
type EmptyHueName = "tint" | "blue" | "orange" | "violet" | "cyan";
const EMPTY_ICON: Record<EmptyIcon, [LucideIcon, EmptyHueName]> = {
  dish: [UtensilsCrossed, "tint"], pantry: [Package, "orange"], purchase: [ShoppingCart, "orange"], supplier: [Truck, "orange"],
  waste: [Trash2, "orange"], invoice: [FileText, "blue"], expense: [Wallet, "orange"], labour: [HardHat, "cyan"], people: [Users, "violet"],
  feedback: [MessageSquareHeart, "violet"], review: [Star, "violet"], orders: [ClipboardList, "blue"], online: [Bike, "blue"],
  outlet: [Store, "tint"], calendar: [CalendarDays, "cyan"], printer: [Printer, "blue"], web: [Globe, "cyan"], tables: [LayoutGrid, "tint"],
  list: [ListChecks, "tint"], chart: [BarChart3, "violet"], sealed: [Lock, "blue"], link: [Link2, "cyan"], qr: [QrCode, "tint"], inbox: [Inbox, "tint"],
  shield: [ShieldCheck, "tint"], trail: [ScrollText, "violet"], search: [Search, "violet"],
};
const EMPTY_HUE: Record<EmptyHueName, [string, string]> = {
  tint: ["var(--color-tint)", "var(--color-green-2)"], blue: ["var(--color-blue)", "var(--color-blue-2)"],
  orange: ["var(--color-orange)", "var(--color-orange-2)"], violet: ["var(--color-violet)", "var(--color-violet-2)"], cyan: ["var(--color-cyan)", "var(--color-cyan-2)"],
};
/** the icon an empty list wears when the caller names none, read from its title (the 36 screens that use Empty) */
export function emptyIconFor(title: string): EmptyIcon {
  const t = title.toLowerCase();
  const rules: [RegExp, EmptyIcon][] = [
    [/invoice/, "invoice"], [/expense/, "expense"], [/labourer|labour/, "labour"], [/pantry|stock|ingredient/, "pantry"],
    [/purchase order|purchase/, "purchase"], [/supplier/, "supplier"], [/wastage|waste/, "waste"], [/dish|sold out|prep|menu/, "dish"],
    [/feedback/, "feedback"], [/review/, "review"], [/online|rider|delivery|cooking for/, "online"], [/channel/, "link"],
    [/outlet/, "outlet"], [/booking|reservation|for this day/, "calendar"], [/printer/, "printer"], [/web address/, "web"],
    [/table|board/, "tables"], [/checklist|list|sheet/, "list"], [/compare/, "chart"], [/sealed|month/, "sealed"],
    [/customer|guest|staff|nobody|standby/, "people"], [/order/, "orders"], [/print|qr/, "qr"],
  ];
  return rules.find(([re]) => re.test(t))?.[1] ?? "inbox";
}

/**
 * An empty list. On a phone it is exactly what it was (a card, a small tile, the title and hint). From `sm` up
 * (2026-10-24, the owner on an iPad: "the ◌ box doesn't look good — ultra modern, iPad and desktop only, don't disturb
 * the mobile version") the same card carries the section's icon on a tile inside a slowly turning dotted ring, a wash
 * of the section's hue with a fading dot grid, and a larger title. `icon` names it; left out, the title picks one.
 */
export function Empty({ title, hint, action, icon }: { title: string; hint: string; action?: ReactNode; icon?: EmptyIcon }) {
  const [Icon, hueName] = EMPTY_ICON[icon ?? emptyIconFor(title)]; const [hue, hue2] = EMPTY_HUE[hueName];
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={springSoft}
      style={{ ["--hue" as string]: hue, ["--hue-2" as string]: hue2 }} data-empty={icon ?? emptyIconFor(title)}
      className="card p-10 text-center sm:relative sm:overflow-hidden sm:px-8 sm:pt-12 sm:pb-12 isolate">
      {/* sm+: the hue wash and a dot grid that fades out from the top */}
      <span aria-hidden className="hidden sm:block absolute inset-0 -z-10 pointer-events-none"
        style={{ background: "radial-gradient(70% 85% at 50% 0%, color-mix(in srgb, var(--hue) 11%, transparent), transparent 72%)" }} />
      <span aria-hidden className="hidden sm:block absolute inset-0 -z-10 pointer-events-none opacity-70"
        style={{ backgroundImage: "radial-gradient(color-mix(in srgb, var(--hue) 22%, transparent) 1px, transparent 1.5px)", backgroundSize: "18px 18px",
          maskImage: "radial-gradient(60% 75% at 50% 0%, #000, transparent 80%)", WebkitMaskImage: "radial-gradient(60% 75% at 50% 0%, #000, transparent 80%)" }} />
      <div className="sm:hidden mx-auto h-12 w-12 rounded-2xl bg-[var(--color-fill)] grid place-items-center text-[var(--color-label-3)]">◌</div>
      <span aria-hidden className="hidden sm:grid relative mx-auto h-[104px] w-[104px] place-items-center">
        <span className="absolute inset-0 rounded-full border-2 border-dotted border-[color-mix(in_srgb,var(--hue)_40%,transparent)] animate-[spin_28s_linear_infinite] motion-reduce:animate-none" />
        <span className="absolute inset-[11px] rounded-full bg-[var(--hue-2)]" />
        <span className="absolute right-[9px] top-[13px] h-2.5 w-2.5 rounded-full bg-[var(--hue)] opacity-70" />
        <span className="relative h-14 w-14 rounded-[18px] grid place-items-center bg-[var(--color-bg-2)] text-[var(--hue)] shadow-[0_14px_28px_-16px_var(--hue),0_0_0_1px_color-mix(in_srgb,var(--hue)_20%,transparent)]">
          <Icon size={26} strokeWidth={2.1} aria-hidden />
        </span>
      </span>
      <h3 className="text-xl mt-4 sm:mt-5 sm:text-[23px] sm:leading-tight">{title}</h3>
      <p className="text-sm text-[var(--color-label-2)] mt-1 max-w-sm mx-auto sm:mt-2 sm:text-[14.5px] sm:leading-relaxed sm:max-w-md">{hint}</p>
      {action && <div className="mt-5 flex justify-center sm:mt-6">{action}</div>}
    </motion.div>
  );
}

/** A tile or section arriving: a quick rise, no blur (see `enter` in lib/motion.ts). A caller's stagger is
 *  kept but capped at 80 ms, so a row of tiles is all there within a quarter of a second. */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  // a CSS animation (df-rise in globals.css), not a motion component (2026-10-20): the same 8px / 160 ms rise, but the
  // browser runs it on its own — a screen of twelve tiles no longer mounts twelve animation controllers on every tap
  return <div className={cn("df-rise", className)} style={{ "--d": `${Math.round(Math.min(delay, 0.08) * 1000)}ms` } as React.CSSProperties}>{children}</div>;
}

/* ── Sheet: bottom sheet with grabber on phones, centred card on desktop ─────────────── */
/**
 * Every dialog in the app. It lives inside the *visible* part of the screen, not the layout
 * viewport: on an iPad the keyboard takes half the screen and Safari shifts the page to show the
 * field, and a dialog sized to 100dvh then had its title cut off above and its Save button below,
 * with the page showing undimmed under the scrim. Now the frame follows `visualViewport` (top and
 * height, on resize and scroll), the dialog's max height is that frame, and only its body scrolls —
 * the title and close stay put. The scrim reaches half a screen past each edge so a shifted page
 * never shows through, and the page behind is locked (html and body) while it is open.
 */
/**
 * The row of buttons a dialog ends with — Save, Save · Deactivate, Receive into the pantry — is its footer, and stays
 * in view at the foot of the dialog while the fields scroll under it (2026-10-21, the owner: "fixed header and footer
 * for all dialogs"). Found, not declared, so all 74 dialogs get it: from the body's last element down through each
 * last child, the first that is a button (or link-button) or a row made only of them. It must sit in a box at least
 * half the content's height, or sticky would only hold it while that small box is on screen. A dialog that ends with
 * something else — a hint, a picture — keeps its buttons in the flow. Marked `data-sheet-foot`; globals.css pins it.
 */
function markSheetFoot(body: HTMLElement) {
  const isAct = (e: Element) => e.matches("button, a.btn, a.svc-btn, a[role=button]");
  let foot: Element | null = null;
  for (let e: Element | null = body.lastElementChild, i = 0; e && i < 7 && !foot; e = e.lastElementChild, i++) {
    /* a list's last row is not the dialog's footer (2026-11-01, the owner's "Your orders ready": the last ticket's Served key
       was pinned as the foot, and the frosted bar behind it drew a pale box round the button, past the card's edge) */
    if (e.matches("li, [data-no-foot]")) break;
    if (isAct(e) || (e.children.length > 0 && [...e.children].every(isAct))) foot = e;
  }
  const big = foot?.parentElement && foot.parentElement.getBoundingClientRect().height >= body.scrollHeight * 0.5 - 40;
  body.querySelectorAll("[data-sheet-foot]").forEach((x) => { if (x !== foot || !big) x.removeAttribute("data-sheet-foot"); });
  if (foot && big && !foot.hasAttribute("data-sheet-foot")) foot.setAttribute("data-sheet-foot", "");
}

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  /* Drag down to close, without stealing the scroll (2026-10-22, the owner: "dragging down should close it, but not disturb
     the inner scroll"). The whole dialog used to be the drag handle, so a swipe meant to scroll a list moved the dialog
     instead. Now: the grabber and the header drag it (framer, started from there only); the body scrolls as a body; and
     only when the body is already at its top does a pull further down move the dialog (pullY, on the wrapper) and close
     it past 110px. A pull is a downward, mostly vertical move that starts at the top — a sideways swipe on a chip rail, an
     upward swipe, or a touch inside an inner list that has been scrolled leave the scroll alone. Touch events, not pointer
     events: the browser cancels pointer events once it takes a pan, and preventDefault needs a non-passive listener. */
  const dragControls = useDragControls();
  const pullY = useMotionValue(0);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const startHeaderDrag = (e: React.PointerEvent) => { if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return; dragControls.start(e); };
  useEffect(() => {
    if (!open) return;
    const el = body.current; if (!el) return;
    let y0 = 0, x0 = 0, t0 = 0, armed = false, pulling = false, dy = 0;
    const innerScrolled = (t: EventTarget | null) => {
      for (let n = t as HTMLElement | null; n && n !== el; n = n.parentElement) {
        const o = getComputedStyle(n).overflowY;
        if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight + 1 && n.scrollTop > 0) return true;
      }
      return false;
    };
    const start = (e: TouchEvent) => { const p = e.touches[0]; y0 = p.clientY; x0 = p.clientX; t0 = e.timeStamp; dy = 0; pulling = false; armed = e.touches.length === 1 && el.scrollTop <= 0 && !innerScrolled(e.target); };
    const move = (e: TouchEvent) => {
      if (!armed) return;
      const p = e.touches[0]; dy = p.clientY - y0; const dx = Math.abs(p.clientX - x0);
      if (!pulling) {
        if (dy > 8 && dy > dx * 1.5 && el.scrollTop <= 0) pulling = true;
        else { if (dy < -4 || dx > 10) armed = false; return; }
      }
      e.preventDefault();
      pullY.set(Math.max(0, dy) * 0.6);
    };
    const end = (e: TouchEvent) => {
      if (!pulling) { armed = false; return; }
      const speed = dy / Math.max(1, e.timeStamp - t0) * 1000;
      armed = pulling = false;
      if (dy * 0.6 > 110 || (speed > 700 && dy > 40)) closeRef.current();
      else animateValue(pullY, 0, { type: "spring", stiffness: 420, damping: 36 });
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
    return () => { el.removeEventListener("touchstart", start); el.removeEventListener("touchmove", move); el.removeEventListener("touchend", end); el.removeEventListener("touchcancel", end); pullY.set(0); };
  }, [open, pullY]);
  /* the footer is found again whenever what is in the dialog changes (a step, a line added, a field shown) */
  useEffect(() => {
    if (!open) return;
    let raf = 0, mo: MutationObserver | null = null;
    const run = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (body.current) markSheetFoot(body.current); }); };
    const start = requestAnimationFrame(() => { const el = body.current; if (!el) return; run(); mo = new MutationObserver(run); mo.observe(el, { childList: true, subtree: true }); });
    return () => { cancelAnimationFrame(start); cancelAnimationFrame(raf); mo?.disconnect(); };
  }, [open]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open, onClose]);
  /* On a touch screen nothing in a dialog takes focus by itself. A field marked autoFocus raised the
     keyboard the moment the dialog opened, before the person had seen it, and the frame below then
     shrank to the strip above the keyboard — on an iPad with a keyboard case, above the shortcuts
     bar, which Safari reports as ~200px taller than it is. "Edit ingredient" opened as a squeezed
     half-height box, its first label and its last field cut off, empty screen under it (2026-10-13).
     So the dialog opens at its own height and the keyboard comes when a field is tapped. This runs
     as a layout effect, after the fields' own autoFocus and still inside the tap that opened the
     dialog, so the keyboard never starts to rise. A mouse and a keyboard keep the cursor in the
     first field. */
  useLayoutEffect(() => {
    if (!open || !window.matchMedia("(pointer: coarse)").matches) return;
    const el = document.activeElement as HTMLElement | null;
    if (el && frame.current?.contains(el) && el.matches("input, textarea, select, [contenteditable]")) el.blur();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement, body = document.body;
    const before = [html.style.overflow, body.style.overflow];
    html.style.overflow = "hidden"; body.style.overflow = "hidden";
    const vv = window.visualViewport;
    const fit = () => { const el = frame.current; if (!el || !vv) return; el.style.top = `${vv.offsetTop}px`; el.style.height = `${vv.height}px`; };
    fit();
    vv?.addEventListener("resize", fit); vv?.addEventListener("scroll", fit);
    return () => { html.style.overflow = before[0]; body.style.overflow = before[1]; vv?.removeEventListener("resize", fit); vv?.removeEventListener("scroll", fit); };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div ref={frame} className="fixed inset-x-0 top-0 h-dvh z-50 flex items-end sm:items-center justify-center p-0 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="fixed inset-x-0 -top-[50vh] -bottom-[50vh] scrim" onClick={onClose} />
          {/* the pull layer: as tall as the frame, so the dialog's max height still measures against the screen; clicks pass through to the scrim */}
          <motion.div style={{ y: pullY }} className="relative w-full h-full flex items-end sm:items-center justify-center pointer-events-none">
          <motion.div role="dialog" aria-modal aria-label={title} variants={sheetV} initial="hidden" animate="show" exit="exit" drag="y" dragListener={false} dragControls={dragControls} dragDirectionLock dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: .55 }} onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 700) onClose(); }}
            className={cn("pointer-events-auto relative material-thick w-full max-h-[calc(100%-12px)] sm:max-h-full flex flex-col rounded-t-[28px] sm:rounded-[28px] shadow-[var(--shadow-pop)] overflow-hidden", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
            {/* the handle: a drag starts here (the grabber and the header), never in the scrolling body */}
            <div className="sm:hidden shrink-0 touch-none py-1 -my-1" onPointerDown={startHeaderDrag} data-sheet-grab><div className="grabber" /></div>
            <div onPointerDown={startHeaderDrag} className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 pt-3 pb-3 sm:pt-5 border-b border-[var(--color-separator)] max-sm:touch-none">
              <h2 className="text-[22px] font-display leading-tight min-w-0 truncate">{title}</h2>
              <button onClick={onClose} aria-label="Close" className="sheet-close shrink-0 h-10 w-10 rounded-full bg-[var(--color-fill)] grid place-items-center text-[var(--color-label-2)] hover:bg-[var(--color-fill-2)] active:scale-95 transition"><X size={17} strokeWidth={2.5} /></button>
            </div>
            {/* As tall as what is in it, and only when that is taller than the screen does it stop at the screen's edge
                and scroll inside (2026-10-20): `flex-auto` takes its content's height as its starting size, where
                `flex-1` (a 0% basis) leaves an engine to guess it in a column with no set height. */}
            <div ref={body} className="sheet-body flex-auto min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 pt-4 pb-[max(20px,env(safe-area-inset-bottom))]">{children}</div>
          </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Four characters is two flaps plus a sign — beyond that a flip row stops fitting in a card. */
const flappable = (v: string) => v.length <= 4 && /^[0-9]+([%/][0-9]*)?$/.test(v);

/**
 * The size a figure falls back to when its card is narrow. "₹1,09,917.00" at 34px is 174px of text
 * with no space in it to break at, and a stat card is 144px of content on a phone and 167px in a
 * five-across row — so it simply ran off the edge. Nothing in the demo data was long enough to show
 * it. Measured, the longest figure this app can produce ("₹1,23,45,678.90") lands at 128px, inside
 * both. A card with 14rem or more of room ignores this and sets the figure at 34px — see .stat-fig.
 */
const figureSize = (v: string) =>
  v.length > 13 ? "20px" : v.length > 10 ? "23px" : v.length > 7 ? "27px" : v.length > 5 ? "30px" : "34px";

/** A percentage ("15%", "72%") — the card's foot rule fills to it, so the figure is also a meter. */
const percentOf = (v: string) => { const m = /^(\d{1,3})%$/.exec(v); return m ? Math.min(100, Number(m[1])) : null; };

/** A figure's last days as one thin line, scaled to its own range; flat days draw a level line. Sits beside a StatTile's number. */
export function Spark({ values, className }: { values: number[]; className?: string }) {
  const max = Math.max(...values), min = Math.min(...values), span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - min) / span) * 24 - 2}`).join(" ");
  const up = values[values.length - 1] >= values[0];
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className={cn("stat-spark ml-3 h-7 flex-1 min-w-[48px] max-w-[120px] self-center", className)} aria-hidden data-spark={up ? "up" : "down"}>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function StatTile({ label, value, sub, tone, delay = 0, spark }: { label: string; value: string; sub?: string; tone?: "alert" | "good"; delay?: number; spark?: number[] }) {
  const pct = percentOf(value);
  return (
    <Reveal delay={delay}>
      {/* 2026-11-11: the card is three fixed slots — the label row, the number band, the foot — so a
          row of cards lines up at every edge whatever each one holds. Before, the caption stood
          beside the number when it fit and dropped under it when it did not, so on one row three
          cards read "[00] of 24 rooms" and the fourth "[15%]" over "0 comparable days": the same
          design, four alignments. The caption now always sits in the foot, under a hairline rule
          pinned to the card's bottom edge, and the band above it is the same height on every card. */}
      <div onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`); e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`); }}
        className="card spotlight feather-lift p-5 h-full relative @container flex flex-col stat-tile" data-tone={tone}>
        {/* The state as a status light, only when it is saying something: a plain tile once carried
            a dot at 12% white beside every label on fourteen screens, signalling nothing. */}
        <div className="flex items-center gap-2 min-w-0 min-h-5">   {/* 20px with or without the status light, so every card's number starts on the same line */}
          <div className="eyebrow min-w-0 flex-1 truncate">{label}</div>
          {/* A status light at the end of the label row: a soft halo with a solid core, centred on
              the label's line. It was an absolutely placed .stat-pip, but .pulse-dot (declared
              later) set position: relative, which dropped the alert dot into the flow, half over
              the label. */}
          {tone && <span aria-hidden className={cn("relative h-5 w-5 shrink-0 rounded-full grid place-items-center", tone === "alert" ? "bg-[color-mix(in_srgb,var(--color-red)_16%,transparent)] text-[var(--color-red)]" : "bg-[color-mix(in_srgb,var(--color-green)_16%,transparent)] text-[var(--color-green)]")}>
            <span className={cn("h-2 w-2 rounded-full bg-current", tone === "alert" && "pulse-dot")} />
          </span>}
        </div>
        {/* The number is the headline and gets the whole line. It was laid sideways for a while —
            number left, words right — which suited an 86px flap tile and punished a figure:
            "₹8,85,154.72" came out at 23px beside a three-line caption, a sum of money reading like
            a footnote. Stacked, a figure takes the full width at 34px wherever the card has the
            room (.stat-fig in globals.css decides, by the card's own width).

            A short count gets the split-flap treatment this whole design is named for — it is the
            same tile the control room and the kitchen use, so a number means the same thing on
            every screen. Money does not: "₹8,85,154.72" is twelve flaps and no card is that wide,
            so a figure stays a figure. Flaps count things; the display numeral states amounts. */}
        <div className="stat-body mt-3 flex items-center">
          {flappable(value)
            ? <div className="flip-stat shrink-0"><FlapShuffle value={value} size="sm" /></div>   /* shuffles and settles on a change (Flap.tsx) */
            /* the same band a tile occupies, so a row of cards lines up whether its numbers are
               counted or priced */
            : <div className="stat-fig shrink-0 flex items-center leading-none font-display num count-up tabular-nums"
                style={{ fontVariationSettings: '"opsz" 72', "--fig-narrow": figureSize(value) } as React.CSSProperties}>{value}</div>}
          {/* a sparkline of the figure's days beside it (2026-11-16): the trend at a glance, the number still the headline */}
          {spark && spark.length > 1 && <Spark values={spark} />}
        </div>
        {/* The foot: a hairline rule and the caption under it, pushed to the card's bottom edge so
            every card in a row ends the same way. A percentage fills the rule to its value — the
            number is also its own meter — and a toned card colours the fill. Every card has the foot,
            caption or not (the line is reserved), so the rules of a row sit on one line. */}
        {(
          <div className="stat-foot-slot">
            <span className="stat-rule" aria-hidden>{pct !== null && <i style={{ width: `${pct}%` }} />}</span>
            <div className="stat-cap">{sub}</div>
          </div>
        )}
      </div>
    </Reveal>
  );
}

/* ── Segmented control (iOS) ──────────────────────────────────────────────────────────── */
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  const id = useId();
  return (
    // the chosen thumb fades in where it is (df-thumb) instead of a shared-layout slide: layoutId made the animation
    // library measure the whole page on every screen with a switch on it (2026-10-20, a CPU profile of a tap)
    <div className={cn("segmented", className)} role="tablist" data-seg={id}>
      {options.map((o) => (
        <button key={o.value} role="tab" data-on={o.value === value} onClick={() => { tap(); onChange(o.value); }}>
          {o.value === value && <span className="thumb df-thumb -z-[1] absolute inset-0" style={{ position: "absolute", left: 0, right: 0 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ── Switch (iOS toggle) ──────────────────────────────────────────────────────────────── */
export function Switch({ on, onChange, label, name }: { on: boolean; onChange: (v: boolean) => void; label?: string; name?: string }) {
  const knob = <button type="button" role="switch" aria-checked={on} aria-label={label ? undefined : name} data-on={on} className="switch" onClick={() => { tap(12); onChange(!on); }} />;
  /* Without text of its own the switch is usually inside a row that is already a <label> — a label
     inside a label is invalid, and the outer one (the whole row, the real tap target) stops working
     as one. So it brings no label of its own then. */
  if (!label) return knob;
  return (
    <label className="inline-flex items-center gap-3 cursor-pointer select-none">
      {knob}
      {label && <span className="text-[15px]">{label}</span>}
    </label>
  );
}

/* ── Select: a real popover listbox with search, keyboard and spring. ──────────────────
   Drop-in for native <select>: <Select value onChange options /> */
export type Opt = { value: string; label: string; hint?: string; icon?: ReactNode };
export function Select({ value, onChange, options, placeholder = "Choose", searchable, className, disabled }: { value: string; onChange: (v: string) => void; options: Opt[]; placeholder?: string; searchable?: boolean; className?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(""); const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options;
  const cur = options.find((o) => o.value === value);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, []);
  const pick = (v: string) => { tap(); onChange(v); setOpen(false); setQ(""); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(shown.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter" && shown[active]) { e.preventDefault(); pick(shown[active].value); }
    else if (e.key === "Escape") setOpen(false);
  };
  return (
    <div ref={ref} className={cn("relative", className)} onKeyDown={key}>
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}
        className="w-full min-h-12 flex items-center gap-2 text-left rounded-[14px] bg-[var(--color-bg-3)] hover:bg-[var(--color-fill-2)] border-[.5px] border-transparent px-4 py-[11px] text-[16px] transition disabled:opacity-40 data-[open=true]:bg-[var(--color-bg-2)] data-[open=true]:border-[color-mix(in_srgb,var(--color-tint)_60%,transparent)] data-[open=true]:ring-4 data-[open=true]:ring-[color-mix(in_srgb,var(--color-tint)_18%,transparent)]" data-open={open}>
        {cur?.icon}<span className={cn("flex-1 truncate", !cur && "text-[var(--color-label-3)]")}>{cur?.label ?? placeholder}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring} className="h-[26px] w-[26px] rounded-full grid place-items-center bg-[var(--color-fill)] text-[var(--color-label-2)] shrink-0"><ChevronDown size={15} strokeWidth={2.5} /></motion.span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: .98 }} transition={spring}
            className="absolute z-40 mt-1.5 w-full min-w-[220px] popover !animate-none max-h-[min(340px,55dvh)] overflow-y-auto overscroll-contain" role="listbox">
            {searchable && <div className="flex items-center gap-2 px-2 pb-1.5 mb-1 border-b border-[var(--color-separator)]"><Search size={14} className="text-[var(--color-label-3)]" /><input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} placeholder="Search" className="!bg-transparent !p-1.5 !border-0 !shadow-none !rounded-none text-sm" /></div>}
            {shown.length === 0 && <div className="menu-item text-[var(--color-label-3)]">No matches</div>}
            {shown.map((o, i) => (
              <button key={o.value} type="button" role="option" aria-selected={o.value === value} data-active={i === active} onMouseEnter={() => setActive(i)} onClick={() => pick(o.value)} className="menu-item">
                {o.icon}<span className="flex-1 truncate">{o.label}{o.hint && <span className="block text-xs text-[var(--color-label-3)] font-normal">{o.hint}</span>}</span>
                {o.value === value && <Check size={15} strokeWidth={2.5} />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ── Inset grouped list (iOS Settings) ────────────────────────────────────────────────── */
export function Group({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return <div className={className}>{title && <div className="group-title">{title}</div>}<div className="group">{children}</div></div>;
}
export function Row({ icon, label, detail, right, onClick, href, chevron }: { icon?: ReactNode; label: ReactNode; detail?: ReactNode; right?: ReactNode; onClick?: () => void; href?: string; chevron?: boolean }) {
  const inner = <>
    {icon && <span className="h-8 w-8 rounded-[9px] bg-[var(--color-fill)] grid place-items-center text-[var(--color-label)] shrink-0">{icon}</span>}
    <span className="flex-1 min-w-0"><span className="block text-[15px] truncate">{label}</span>{detail && <span className="block text-[13px] text-[var(--color-label-2)] truncate">{detail}</span>}</span>
    {right && <span className="text-[15px] text-[var(--color-label-2)]">{right}</span>}
    {(chevron || href) && <ChevronDown size={16} className="chevron -rotate-90" />}
  </>;
  if (href) return <a href={href} className="row">{inner}</a>;
  return <div className={cn("row", onClick && "cursor-pointer")} onClick={onClick ? () => { tap(); onClick(); } : undefined}>{inner}</div>;
}

/* ── Toasts ───────────────────────────────────────────────────────────────────────────── */
type Toast = { id: number; text: string; tone?: "ok" | "err" | "info" };
const ToastCtx = createContext<(t: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
/** Every toast is also said on `window` (detail: { text, tone }) — the pet robot listens to cheer or look surprised. */
export const TOAST_EVENT = "df-toast";
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  /* one function for the provider's whole life (2026-12-17): it was made anew on every render, and the layout renders again after
     every action that revalidates — so an effect that lists `toast` ran again. Close shift reopened on the new, empty shift and
     lost the summary it had just shown; Chat dropped and re-made its live channel. */
  const push = useCallback((text: string, tone: Toast["tone"] = "ok") => { const id = Date.now() + Math.random(); setList((l) => [...l, { id, text, tone }]); setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 3200);
    window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { text, tone } })); }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed top-3 inset-x-0 z-[60] flex flex-col items-center gap-2 pointer-events-none px-4" role="status" aria-live="polite">
        <AnimatePresence>{list.map((t) => (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: -14, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10, scale: .96 }} transition={spring}
            className={cn("material-thick pointer-events-auto rounded-full px-4 py-2.5 text-sm font-semibold flex items-center gap-2 shadow-[var(--shadow-pop)]", t.tone === "err" && "!text-[var(--color-red)]")}>
            {t.tone === "ok" && <Check size={15} className="text-[var(--color-green)]" strokeWidth={3} />}{t.text}
          </motion.div>))}</AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export function Skeleton({ className }: { className?: string }) { return <div className={cn("shimmer h-4", className)} />; }
