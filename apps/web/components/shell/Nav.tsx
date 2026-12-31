"use client";
import Link from "next/link";
import { useNavPath } from "./useNavPath";
import { ProfileCard } from "./ProfileCard";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LogOut, ShieldCheck, Menu, Fingerprint, ChevronDown, PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import { ICON_LOOKS, chosenSidebar, currentSidebar, defaultSidebar, toggleFold } from "@/lib/sidebar";
import { cn, Sheet, FlapMini } from "../ui";
import type { Role, PropertyType, Membership } from "@dineflow/shared";
import { ROLE_LABEL, PROPERTY_LABEL, modulesFor } from "@dineflow/shared";
import { barFor } from "@/lib/bar";
import { rowsFor, freshFor, endFor, myDayFor, isOn, menuGroups, subLinksFor, subOn, type Section, type SubLink } from "./sections";
import { useSupportUnread } from "@/components/support/useUnread";
import { useChatUnread } from "@/lib/chat";
import { useEmber } from "./useEmber";
import { EmberClock } from "./EmberClock";

/** A menu row; `badge` is a count that wants attention (a red dot on the icon, the number beside the label);
 *  `subs` (Ember only, 0186) the screens that hang under it as a drop-down. */
type NavItem = Section & { badge?: number; hint?: string; subs?: SubLink[] };
/** Ember's drop-downs: which rows the person opened or closed by hand (the row you are on opens by itself). */
type Folds = { opened: Record<string, boolean>; toggle: (key: string, open: boolean) => void };

/** One titled block of the menu. Declared here, not inside Sidebar: a component created during
 *  render is a new type every time, which unmounts and rebuilds the whole menu on each pass. */
/* Every menu link is prefetch={false} (2026-10-29, measured): Next prefetched each link on screen the moment a page
   loaded — ~18 requests at once, each a server render and database reads, and for these per-request screens they
   fetch nothing the tap can use (see the loading.tsx note). IntentPrefetch takes the real prefetch: a finger touching
   a link, a mouse resting on one, and the warm-up of the main screens once the page is idle. */
function Group({ title, items, path, className, folds }: { title?: string; items: NavItem[]; path: string; className?: string; folds?: Folds }) {
  if (!items.length) return null;
  return (
    /* .nav-group under its .nav-head: the heading carries the group's dividing line, running to the right (globals.css,
       the sidebar block); on the icon looks the heading is hidden and a hairline under the group says where it ends */
    <div className={cn("nav-group", className)}>
      {title && <div className="nav-head rail-hide" data-nav-head><span className="min-w-0 truncate">{title}</span></div>}
      {items.map(({ key, href, label, Icon, badge, hint, subs }) => {
        const active = isOn(path, href);
        const row = (
          <Link prefetch={false} key={key} href={href} title={hint ?? label} data-active={active ? "true" : undefined} data-help={key === "help" ? "" : undefined} className={cn("relative flex items-center gap-3 px-3 h-[42px] [@media(pointer:coarse)]:h-11 rounded-[12px] text-[14px] font-medium transition-colors", active ? "text-white" : "text-white/60 hover:bg-white/[.06] hover:text-white", subs && "nav-fold-link")}>
            {active && <span className="absolute inset-0 rounded-[10px] bg-white/[.12] ring-1 ring-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/.12)]" />}
            {active && <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r bg-[var(--color-tint)] shadow-[0_0_14px_color-mix(in_srgb,var(--color-tint)_80%,transparent)]" />}
            <span className="relative shrink-0"><Icon size={17} strokeWidth={active ? 2.2 : 1.8} />{badge ? <span className="absolute -top-1 -right-1.5 h-2.5 w-2.5 rounded-full bg-[var(--color-red)] ring-2 ring-[#121216]" aria-hidden /> : null}</span>
            <span className="relative rail-hide nav-label flex-1 min-w-0 truncate">{label}</span>
            {badge ? <span className="relative rail-hide shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--color-red)] text-white text-[11px] font-bold grid place-items-center num">{badge}</span> : null}
          </Link>
        );
        if (!subs || !folds) return row;
        /* Ember (0186): the row folds — its screens hang under it in a dark tray. It opens by itself while you are on one of
           them, and the chevron (a button beside the link, never inside it) opens or closes it by hand. */
        const on = subOn(path, subs);
        const open = folds.opened[key] ?? (active || on !== null);
        return (
          <div key={key} className="nav-fold" data-open={open ? "" : undefined} data-fold={key}>
            <div className="nav-fold-row relative">
              {row}
              <button type="button" className="nav-fold-btn rail-hide" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} ${label} screens`} onClick={() => folds.toggle(key, !open)}><ChevronDown size={14} /></button>
            </div>
            {open && (
              <div className="nav-sub rail-hide" data-nav-sub>
                {subs.map((s) => <Link prefetch={false} key={s.key} href={s.href} className="nav-sub-row" data-active={on === s.key ? "true" : undefined} aria-current={on === s.key ? "page" : undefined}>{s.label}</Link>)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** useLayoutEffect runs before paint, which is what stops the menu flicking; on the server there is
 *  no paint to be early for, and React warns if it is called there, so fall back to useEffect. */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The menu is taller than the rail on most screens, so it scrolls — and its scrollbar is hidden,
 *  which makes any jump feel like the menu moved on its own. A fresh page load starts it back at
 *  the top and hides whichever row you just picked. Put it back where it was before the first
 *  paint, and only nudge it if the selected row is actually out of sight. */
function useKeepMenuInPlace(path: string) {
  const ref = useRef<HTMLElement | null>(null);
  const loaded = useRef(false);
  useBeforePaint(() => {
    const el = ref.current; if (!el) return;
    /* A phone has no sidebar (display: none below 768px), and measuring it there still forced a layout of
       the whole new screen inside the commit, before its first paint — ~50 ms on a mid-range phone, on
       every tap of the tab bar (a CPU profile of Control room → Orders, 2026-10-13). matchMedia costs no
       layout. */
    if (!matchMedia("(min-width: 768px)").matches) return;
    const nudge = () => {
      const row = el.querySelector<HTMLElement>('a[data-active="true"]');
      if (!row) return;
      const r = row.getBoundingClientRect(), box = el.getBoundingClientRect();
      // "nearest" leaves a row that is already on screen exactly where it is, rather than
      // pulling it to the top; it only moves the menu when the row is genuinely out of sight
      if (r.top < box.top || r.bottom > box.bottom) row.scrollIntoView({ block: "nearest" });
    };
    if (!loaded.current) {
      // a fresh page load: put the menu back before the first paint, so it does not flick
      loaded.current = true;
      try {
        const saved = Number(sessionStorage.getItem("df-menu-scroll") ?? "");
        if (Number.isFinite(saved) && saved > 0) el.scrollTop = saved;
      } catch { /* private windows and blocked storage: the menu simply starts at the top */ }
      nudge();
      return;
    }
    // moving between screens: the menu stayed where it was, so the new row is checked after the new
    // screen has painted rather than holding that paint up
    let t: ReturnType<typeof setTimeout> | undefined;
    const raf = requestAnimationFrame(() => { t = setTimeout(nudge, 0); });
    return () => { cancelAnimationFrame(raf); if (t) clearTimeout(t); };
  }, [path]);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const remember = () => { try { sessionStorage.setItem("df-menu-scroll", String(el.scrollTop)); } catch {} };
    el.addEventListener("scroll", remember, { passive: true });
    return () => el.removeEventListener("scroll", remember);
  }, []);
  return ref;
}

/** Fold or open the menu (2026-11-29, the owner: "a collapse option and an open option on the left bar"): the same toggleFold
 *  and stored look as the switch in Settings → Appearance, so the two never disagree. A cross-fade carries the change where the
 *  browser can (view transitions; people who ask for less motion get none — the reduced-motion block in globals.css). */
function foldMenu() {
  const d = document as Document & { startViewTransition?: (change: () => void) => unknown };
  if (typeof d.startViewTransition === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches) d.startViewTransition(() => toggleFold());
  else toggleFold();
}

type Props = { name: string; role: Role; dept?: string | null; restaurant: string; type: PropertyType; membership: Membership | "none"; daysLeft: number; isAdmin: boolean; enabled?: string[] | null; allowed?: string[] | null; logo?: string | null; accountHref?: string | null; attend?: boolean; grants?: string[] | null; features?: readonly string[] | null; ember?: boolean; /** where this person lands (layout landingFor) — the logo goes there */ home?: string };

export function Sidebar({ name, role, dept = null, restaurant, type, membership, daysLeft, isAdmin, enabled, allowed: personal, logo, accountHref, attend, grants = null, features = null, ember: emberAtFirst = false, home }: Props) {
  const path = useNavPath();   // lights the tapped item at once (useNavPath.ts)
  const navRef = useKeepMenuInPlace(path);
  /* Ember (0186): the menu changes shape — rows with screens of their own fold into drop-downs, the rows that lived inside
     another's module (Join by QR, the Order board, the Tables screen) move under it, and a clock sits under the menu. The
     server passes the cookie's answer so the first paint is right; useEmber follows the theme menu after that. */
  const ember = useEmber(emberAtFirst);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  useEffect(() => { setOpened({}); }, [path]);   // a new screen: the row you are on opens, the rest fold back
  const folds: Folds = { opened, toggle: (key, open) => setOpened((o) => ({ ...o, [key]: open })) };
  /* The drawer. On an iPad or a tablet (768–1279) the menu is an icon rail; the hamburger at its
     top opens the whole menu over the page, labels and all, without moving the page underneath.
     Picking a screen, the scrim, or Escape closes it. Above 1279 the full menu is always out and
     the hamburger is not drawn. */
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    // the drawer belongs to the icon looks: any other look (a resize past 1280 on the default, or a new choice) closes it
    const wide = () => { if (!ICON_LOOKS.includes(currentSidebar())) setOpen(false); };
    window.addEventListener("keydown", esc); window.addEventListener("resize", wide); window.addEventListener("df-sidebar", wide);
    return () => { window.removeEventListener("keydown", esc); window.removeEventListener("resize", wide); window.removeEventListener("df-sidebar", wide); };
  }, [open]);
  /* The look (lib/sidebar.ts). With no choice on this device the default follows the width — rail under 1280, the full
     menu from 1280 — so a window dragged across 1280, or an iPad turned, still gets its own; a choice holds at any width.
     The fold and Menu style keys left the sidebar (2026-10-30, the owner: "remove the Expand menu section — only in
     Settings"): both live in SidebarPicker (Settings → Appearance, My profile → This device). The fold came back on
     2026-11-29 as the collapse key in the menu's head (not a row of its own) — the owner: "a collapse option and an open
     option on the left bar"; the Menu style picker stays in Settings. */
  useEffect(() => {
    const sync = () => { if (!chosenSidebar()) document.documentElement.setAttribute("data-sidebar", defaultSidebar(window.innerWidth)); };
    sync(); window.addEventListener("resize", sync); window.addEventListener("df-sidebar", sync);
    return () => { window.removeEventListener("resize", sync); window.removeEventListener("df-sidebar", sync); };
  }, []);
  /* folded or not: names the key for a screen reader (which icon shows is CSS, from html[data-sidebar], so the first paint is
     right before this runs). Ctrl/⌘ B folds and opens it from anywhere but a text field. */
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    const read = () => setFolded(ICON_LOOKS.includes(currentSidebar()));
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "b") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (!matchMedia("(min-width: 768px)").matches) return;   // a phone has no sidebar
      e.preventDefault(); foldMenu();
    };
    read(); window.addEventListener("df-sidebar", read); window.addEventListener("resize", read); window.addEventListener("keydown", key);
    return () => { window.removeEventListener("df-sidebar", read); window.removeEventListener("resize", read); window.removeEventListener("keydown", key); };
  }, []);
  const mods = modulesFor(type, role, enabled, personal);
  const allowed = rowsFor(mods, role, grants, features);
  const unread = useSupportUnread(path, endFor(role, features).some((i) => i.key === "help"));
  /* 0213: Chat — unread messages and unseen announcements as a count on its row */
  const chatN = useChatUnread(path, endFor(role, features).some((i) => i.key === "chat"));
  const chatCount = chatN.dm + chatN.announce;
  /* the menu under its headings (menuGroups, sections.ts — 2026-10-21) */
  const groups = menuGroups([...allowed, ...freshFor(role, dept, features)], myDayFor(role) ? [myDayFor(role)!] : []);
  /* the menu's last group (2026-10-20): the property's Settings (the owner), the person's own settings (/me —
     "Settings" for everyone else, "My profile" for the owner), Feedback & complaints (the owner reads it as Staff
     feedback) and, for the owner alone, Help & support — a red dot while a reply from DineFlow is unread */
  const end: NavItem[] = [
    ...allowed.filter((i) => i.key === "settings"),
    ...endFor(role, features).map((i): NavItem => i.key === "help" ? { ...i, badge: unread, hint: unread ? `Help & support · ${unread} new repl${unread === 1 ? "y" : "ies"}` : undefined }
      : i.key === "chat" ? { ...i, badge: chatCount, hint: chatCount ? `Chat · ${chatCount} new` : undefined } : i),
  ];
  /* Ember's drop-downs (sections.ts, subLinksFor): a row that lives inside another's module leaves its own place and hangs
     under that row; a row with screens under its route carries them. Any other theme: the groups exactly as before. */
  const fold = (items: NavItem[]): NavItem[] => {
    if (!ember) return items;
    const parents = new Set([...groups.flatMap((g) => g.items), ...end].map((i) => i.key));
    return items.filter((i) => !(i.mod && parents.has(i.mod))).map((i) => { const subs = subLinksFor(i, allowed, { role, features }); return subs.length ? { ...i, subs } : i; });
  };
  const who = (
    <>
      <span className="h-9 w-9 shrink-0 rounded-full bg-[var(--color-tint)] text-white grid place-items-center font-display text-[17px] leading-none">{name.slice(0, 1)}</span>
      <span className="rail-hide min-w-0 flex-1">
        <span className="block text-[13px] font-semibold text-white truncate leading-tight">{name}</span>
        <span className="block text-[11px] text-white/50 truncate leading-tight">{ROLE_LABEL[role]}{membership !== "none" && <> · <span className={cn(membership === "trial" ? "text-[var(--color-orange)]" : membership === "expired" ? "text-[var(--color-red)]" : "text-[var(--color-tint)]")}>{membership === "trial" ? `trial · ${daysLeft}d` : membership === "expired" ? "expired" : `${daysLeft}d left`}</span></>}</span>
      </span>
    </>
  );
  return (
    <>
    <aside data-open={open ? "true" : undefined} className="hidden md:flex md:flex-col w-[256px] shrink-0 ink-panel sticky top-0 self-start h-dvh px-4 py-6 overflow-hidden">
      {/* ☰ that turns into ✕ while the menu is open (2026-10-30, the owner: "the hamburger should change into a cross"): three
          lines — the outer two swing to the cross, the middle one fades. A second tap closes, as do the scrim and Escape. */}
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"} title={open ? "Close menu" : "Menu"} data-menu-toggle
        className={cn("rail-only shrink-0 grid place-items-center transition-[background-color,color,box-shadow,transform] duration-200 active:scale-95",
          /* open (2026-10-30, the owner: "compact, perfect placing"): the ✕ leaves the rail's top and sits at the end of the
             property's row as a round glass key, so the drawer's head is one line — name on the left, close on the right */
          open ? "absolute right-4 top-6 z-[1] h-10 w-10 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 rounded-full text-white bg-white/[.10] shadow-[inset_0_0_0_1px_rgb(255_255_255/.14),0_6px_18px_-8px_rgb(0_0_0/.6)] backdrop-blur-md hover:bg-white/[.16]"
            : "mb-4 h-11 w-11 rounded-xl text-white/75 bg-white/[.06] hover:bg-white/10 hover:text-white")}>
        <span aria-hidden className="relative block h-[14px] w-[18px]">
          <span className={cn("absolute inset-x-0 top-0 h-[2px] rounded-full bg-current transition-transform duration-300 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none", open && "translate-y-[6px] rotate-45")} />
          <span className={cn("absolute inset-x-0 top-[6px] h-[2px] rounded-full bg-current transition-[opacity,scale] duration-200 motion-reduce:transition-none", open && "opacity-0 scale-x-0")} />
          <span className={cn("absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-current transition-transform duration-300 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none", open && "-translate-y-[6px] -rotate-45")} />
        </span>
      </button>
      {/* the collapse key (2026-11-29): at the end of the property row on the open looks; on a folded laptop or desktop
          (1280 and up) the open key tops the rail in the hamburger's place. Tablets keep the hamburger and its drawer. Where it
          shows, which icon, and its size are all CSS (globals.css, "the collapse key"). */}
      {!open && (
        <button type="button" onClick={foldMenu} className="nav-collapse" data-nav-collapse aria-expanded={!folded} aria-keyshortcuts="Control+B"
          aria-label={folded ? "Open the menu" : "Collapse the menu"} title={folded ? "Open the menu (Ctrl B)" : "Collapse the menu (Ctrl B)"}>
          <PanelLeftClose size={17} strokeWidth={1.9} className="nc-shut" aria-hidden />
          <PanelLeftOpen size={20} strokeWidth={1.9} className="nc-open" aria-hidden />
        </button>
      )}
      <Link prefetch={false} href={home ?? (myDayFor(role) ? "/home" : "/dashboard")} className={cn("nav-brand px-2 flex items-center gap-2.5 min-w-0 min-h-10 [@media(pointer:coarse)]:min-h-11", open && "pr-14")}>
        {/* Ember (0186): the letter is a bigger orange key, sized by the theme's CSS (.ember-key), so it carries none of the
            !important utilities — an important utility in Tailwind's layer outranks an important rule outside it */}
        {/* eslint-disable-next-line @next/next/no-img-element -- the property's uploaded logo, any host; next/image would need every host listed */}
        {logo ? <img src={logo} alt="" className="h-9 w-9 shrink-0 object-contain" /> : <span className={ember ? "flip xs ember-key shrink-0" : "flip xs !min-w-9 !h-9 !text-[19px] !rounded-[10px] shrink-0"}><span className="flip-face">{restaurant.slice(0, 1)}</span></span>}
        <div className="min-w-0"><div className="font-display text-[17px] leading-tight text-white tracking-wide rail-hide truncate">{restaurant}</div><div className="rail-hide text-[11px] text-white/55 mt-0.5 truncate">{PROPERTY_LABEL[type]}</div></div>
      </Link>
      <nav ref={navRef} className="mt-7 flex-1 min-h-0 overflow-y-auto [scrollbar-width:none] -mx-1 px-1 sidebar-scroll">
        {/* staff: My day first (their landing); the owner and managers: the control room */}
        {/* every group under a heading (2026-10-28, the owner: "proper headings and proper separation") — the first group
            (My day / Control room, Tomorrow, Scan) and the last had none */}
        {groups.map((g, i) => <Group key={g.title ?? `top-${i}`} title={g.title ?? (i === 0 ? "Overview" : undefined)} items={fold(g.items)} path={path} folds={ember ? folds : undefined} />)}
        {/* the last group: Settings, the person's own settings, Feedback & complaints (and the owner's Help & support), straight after the rest and scrolling with them */}
        <Group title="Account & help" items={fold(end)} path={path} folds={ember ? folds : undefined} />
      </nav>
      {/* Ember (0186): the LED clock between the menu and the foot — only this theme draws it */}
      {ember && <EmberClock />}
      {/* the foot: who you are, and the way out — kept short (owner, 2026-10-13). Settings and Help & support
          are the menu's last group above; installing is the top bar's download button. */}
      <div className="mt-auto pt-3">
        {/* only when the owner has turned on a way to punch from one's own phone (fingerprint or selfie) */}
        {attend && <Link prefetch={false} href="/attendance" title="My attendance" className={cn("mb-2 flex items-center gap-3 h-[42px] [@media(pointer:coarse)]:h-11 px-3 rounded-[12px] text-[14px] font-medium transition-colors", path.startsWith("/attendance") ? "bg-white/[.12] text-white" : "text-white/60 hover:bg-white/[.06] hover:text-white")}><Fingerprint size={17} className="shrink-0" /><span className="rail-hide">My attendance</span></Link>}
        {/* on the icon looks it stays, as a key with the shield (2026-11-29: folded, the master had no way back to Master control) */}
        {isAdmin && <Link prefetch={false} href="/admin" title="Master control" className="nav-master mb-2 flex items-center gap-2 h-9 px-3 rounded-xl bg-white/[.06] text-[12px] font-semibold text-white/80 hover:bg-white/10 hover:text-white transition"><ShieldCheck size={14} className="shrink-0" /><span className="rail-hide">Master control</span></Link>}
        {/* p-[7px] plus the 1px border puts the card at exactly 52px across — the width the rail
            leaves once it collapses, so the avatar alone still sits square inside it */}
        <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[.04] p-[7px]">
          {accountHref
            ? <Link prefetch={false} href={accountHref} title={`${name} · settings`} className="flex items-center gap-2.5 min-w-0 flex-1 rounded-xl transition hover:brightness-125 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11">{who}</Link>
            : <span className="flex items-center gap-2.5 min-w-0 flex-1">{who}</span>}
          <form action="/logout" method="post" className="rail-hide shrink-0">
            <button title="Sign out" aria-label="Sign out" className="h-8 w-8 grid place-items-center rounded-lg text-white/45 hover:bg-white/10 hover:text-white transition"><LogOut size={15} /></button>
          </form>
        </div>
      </div>
    </aside>
    {/* holds the rail's 76px in the row while the open drawer floats over the page */}
    <div aria-hidden className="nav-spacer" />
    {open && <div className="nav-scrim" onClick={() => setOpen(false)} aria-hidden />}
    </>
  );
}

/** The four a phone keeps in reach, by kind of property; the rest live under More. Only modules
 *  this person may open are used, and the gaps fill from the menu's own order. */
const PIN_KEY = "df-bar-pins";

type MoreProps = { role: Role; type: PropertyType; dept?: string | null; enabled?: string[] | null; allowed?: string[] | null; name: string; membership: Membership | "none"; daysLeft: number; isAdmin: boolean; accountHref?: string | null; lateKots?: number; attend?: boolean; grants?: string[] | null; features?: readonly string[] | null };

/* a count on a tab stays a red pill: a flap tile cannot be read at 18px (2026-10-20, design-system.md "Flap numbers") */
const count = (n: number) => n > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--color-red)] text-white text-[10px] font-bold grid place-items-center ring-2 ring-[var(--color-bg-2)] num" data-tab-count={n}>{n > 99 ? "99+" : n}</span>;
/* A tab's icon. Declared here, not inside BottomNav: a component made during render is a new type every render, so
   React remounted every icon on each re-render of the bar (2026-10-22, the tab-bar full-reload hunt, useNavPath.ts). */
/* The capsule's slot (2026-10-22, the owner's picture): a 60×48 place for the icon (narrower only on the smallest phones); the open one gets the soft pill
   behind it (`.tab-pill`, globals.css). Every icon is in the ink colour — the pill alone says which is open, as in the
   picture. A press shrinks the icon (CSS, no animation library in the tap's way). */
function TabSlot({ active, children }: { active: boolean; children: React.ReactNode }) {
  return (
    <span className="relative h-12 w-[min(60px,100%)] grid place-items-center" aria-hidden>
      {active && <span className="tab-pill df-thumb absolute inset-0 rounded-full" data-tab-pill />}
      <span className="relative grid place-items-center transition-transform duration-150 group-active/tab:scale-[.88]">{children}</span>
    </span>
  );
}
function TabIcon({ active, Icon, n }: { active: boolean; Icon: LucideIcon; n: number }) {
  return <TabSlot active={active}><Icon size={26} strokeWidth={active ? 2.25 : 2} />{count(n)}</TabSlot>;
}

/**
 * The phone's navigation: four sections and More. It used to be one sideways-scrolling strip of
 * every section — five fitted, nothing said it scrolled, so most of the app looked missing — and a
 * phone had no way to sign out at all. More opens every section this person can use, grouped the
 * way the sidebar groups them, with the account, Master control and Sign out at the foot.
 */
export function BottomNav({ role, type, dept = null, enabled, allowed: personal, name, membership, daysLeft, isAdmin, accountHref, lateKots = 0, attend, grants = null, features = null }: MoreProps) {
  const path = useNavPath();   // lights the tapped item at once (useNavPath.ts)
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [path]);
  const mods = modulesFor(type, role, enabled, personal);
  const allowed = rowsFor(mods, role, grants, features);
  /* The bar's four: the person's own pins if they set any on this device (Square lets staff pin the
     applets they use most), else what their role does all day, else the property's default. */
  const [pins, setPins] = useState<string[] | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(PIN_KEY) ?? "null"); if (Array.isArray(v)) setPins(v.filter((x) => typeof x === "string")); } catch { /* none saved */ } }, []);
  useEffect(() => { if (!open) setEditing(false); }, [open]);
  /* The sheet opened at its top every time, so after choosing a section far down the list (Manage,
     Insights & control) and coming back to More, the one you were on was below the fold — it looked lost.
     On open, the sheet's own scroller brings the current section to the middle. Only that scroller
     moves; scrollIntoView would also nudge the page behind it. */
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      const box = sheetRef.current?.closest(".sheet-body") as HTMLElement | null;
      const cur = sheetRef.current?.querySelector('[aria-current="page"]') as HTMLElement | null;
      if (!box || !cur) return;
      const b = box.getBoundingClientRect(), c = cur.getBoundingClientRect();
      if (c.top >= b.top + (sheetRef.current?.querySelector("[data-menu-codes]")?.clientHeight ?? 0) + 8 && c.bottom <= b.bottom - 8) return;
      box.scrollTo({ top: box.scrollTop + (c.top - b.top) - (b.height - c.height) / 2, behavior: "smooth" });
    }, 80);
    return () => clearTimeout(t);
  }, [open]);
  const savePins = (v: string[] | null) => { setPins(v); try { if (v) localStorage.setItem(PIN_KEY, JSON.stringify(v)); else localStorage.removeItem(PIN_KEY); } catch { /* fine */ } };
  const fresh = freshFor(role, dept, features);
  // the Cleaning and Work boards are no modules, but they are the day of the people who clean and fix: the bar may carry them (lib/bar.ts)
  const onBar = [...allowed, ...fresh.filter((i) => i.key === "cleaning" || i.key === "work")];
  /* A screen inside another section (Join by QR, the Order board) goes on the bar only when pinned — it never
     fills a gap by itself. */
  const fills = onBar.filter((i) => !i.mod || (pins ?? []).includes(i.key));
  const primary = barFor(role, type, fills.map((i) => i.key), pins, dept).map((k) => fills.find((i) => i.key === k)!);
  /* what the bar shows: staff keep My day in the first place (2026-10-20), then three of their own */
  const myDay = myDayFor(role);
  const full = myDay ? [myDay, ...primary.filter((i) => i.key !== "home").slice(0, 3)] : primary;
  const bar = full;
  /* What the person chose — not what the bar shows. When fewer than four are pinned the bar fills the
     gaps from the menu; counting those fillers as pins made a newly pinned section push itself out. */
  const pinned = pins ? pins.filter((k) => onBar.some((i) => i.key === k)) : primary.map((i) => i.key);
  const togglePin = (k: string) => {
    const cur = pinned;
    if (cur.includes(k)) { if (cur.length > 1) savePins(cur.filter((x) => x !== k)); }
    else savePins(cur.length >= 4 ? [...cur.slice(0, 3), k] : [...cur, k]);
  };
  /* what needs attention, as a count on its section: tickets over 15 minutes in the kitchen */
  const badge = (key: string) => (key === "kitchen" && lateKots > 0 ? lateKots : 0);
  const rest = allowed.filter((i) => !bar.includes(i));
  const onMore = rest.some((i) => isOn(path, i.href)) || fresh.some((i) => isOn(path, i.href)) || endFor(role, features).some((i) => isOn(path, i.href));
  const unread = useSupportUnread(path, endFor(role, features).some((i) => i.key === "help"));
  const owner = role === "owner";
  const moreBadge = rest.reduce((n, i) => n + badge(i.key), 0) + (owner ? unread : 0);
  /* the foot's links: the menu's last group less the one the account row already is (/settings or /me) */
  const foot = endFor(role, features).filter((i) => i.href !== accountHref);
  const codes = allowed.filter((i) => i.key === "table-qr" || i.key === "room-qr");
  /* the same headings as the sidebar (menuGroups); a "fresh" link already on the bar is not repeated here */
  const groups = menuGroups([...allowed, ...fresh.filter((i) => !bar.some((p) => p.key === i.key))], myDay ? [myDay] : []);
  /* The bar (2026-10-22, the owner's picture, "exactly"): a floating capsule (`nav.tabbar`, globals.css) of icons only —
     four sections, More, and the person's avatar in a ring at the end (their settings, or My profile, as the top bar's
     avatar). The names are each slot's aria-label and title. It replaced "Lift" (2026-10-21: the open icon lifted out of
     a docked bar in a green circle, labels under every icon). */
  const tab = "group/tab relative flex-1 min-w-0 h-full grid place-items-center text-[var(--color-label)]";
  const slot = ({ key, href, label, Icon }: Section) => { const active = isOn(path, href); return (
    <Link prefetch={false} key={key} href={href} aria-current={active ? "page" : undefined} aria-label={label} title={label} className={tab} data-tab={key}>
      <TabIcon active={active} Icon={Icon} n={badge(key)} />
    </Link>); };
  const moreOn = open || onMore;
  const meHref = accountHref ?? "/me";
  const meOn = !open && isOn(path, meHref);
  const [card, setCard] = useState(false);
  return (
    <>
      <nav aria-label="Sections" className="tabbar md:hidden fixed z-30" data-tabbar>
        <div className="flex h-full items-center">
          {bar.map(slot)}
          <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} aria-label="More" title="More" className={tab} data-tab="more">
            <TabIcon active={moreOn} Icon={Menu} n={moreBadge} />
          </button>
          {/* the avatar opens the profile card (2026-10-23), as the top bar's does; Edit my profile and Settings are in it */}
          <button type="button" onClick={() => setCard(true)} aria-haspopup="dialog" aria-label={`${name} · your profile`} title={name} className={tab} data-tab="me">
            <TabSlot active={meOn || card}>
              <span className="h-[34px] w-[34px] rounded-full grid place-items-center bg-[var(--color-tint)] text-[var(--color-on-tint)] font-display text-[16px] leading-none ring-[2.5px] ring-[var(--color-label)]">{name.slice(0, 1)}</span>
            </TabSlot>
          </button>
        </div>
      </nav>

      <ProfileCard open={card} onClose={() => setCard(false)} accountHref={accountHref} />
      <Sheet open={open} onClose={() => setOpen(false)} title="Menu">
        <div className="space-y-5" ref={sheetRef} data-more>
          {/* the guests' codes, held at the top while the list scrolls (2026-12-27): the sheet opens scrolled to the section you
              are on, which put them out of sight — one tap, wherever you are */}
          {codes.length > 0 && !editing && (
            <div className="sticky -top-4 z-10 -mx-5 sm:-mx-6 -mt-4 px-5 sm:px-6 pt-4 pb-3 flex gap-2 bg-[var(--color-bg-2)] border-b border-[var(--color-separator)]" data-menu-codes>
              {codes.map(({ key, href, label, Icon }) => (
                <Link prefetch={false} key={key} href={href} aria-current={isOn(path, href) ? "page" : undefined}
                  className={cn("flex-1 min-w-0 h-12 rounded-2xl px-3 inline-flex items-center justify-center gap-2 text-[14px] font-bold transition-colors", isOn(path, href) ? "bg-[var(--color-tint)] text-[var(--color-on-tint)]" : "bg-[color-mix(in_srgb,var(--color-tint)_14%,var(--color-bg-2))] text-[var(--color-tint)]")}><Icon size={18} aria-hidden /><span className="truncate">{label}</span></Link>))}
            </div>)}
          <div className={cn("flex items-center gap-2 rounded-2xl p-2.5 pl-3.5", editing ? "bg-[var(--color-green-2)]" : "bg-[var(--color-fill)]")}>
            <span className="flex-1 min-w-0 text-[12.5px] leading-snug">{editing ? <><b>Tap to pin</b> · max 4</> : <>Your bar: <b>{bar.map((i) => i.label).join(" · ")}</b></>}</span>
            {editing && pins && <button type="button" onClick={() => savePins(null)} className="h-10 px-3 rounded-xl text-[12.5px] font-semibold text-[var(--color-label-2)] hover:text-[var(--color-label)]">Reset</button>}
            <button type="button" onClick={() => setEditing((v) => !v)} aria-pressed={editing}
              className={cn("h-10 px-3.5 rounded-xl text-[13px] font-semibold shrink-0 transition-colors", editing ? "bg-[var(--color-tint)] text-[var(--color-on-tint)]" : "bg-[var(--color-bg-2)] text-[var(--color-label)] shadow-[0_1px_2px_rgb(0_0_0/.15)]")}>{editing ? "Done" : "Edit bar"}</button>
          </div>
          {(editing ? groups : groups.map((g) => ({ ...g, items: g.items.filter((i) => !codes.includes(i)) })).filter((g) => g.items.length > 0)).map((g) => (
            <section key={g.title ?? "top"}>
              {g.title && <div className="text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--color-label-3)] mb-2">{g.title}</div>}
              <div className="grid grid-cols-3 gap-2">
                {g.items.map(({ key, href, label, Icon }) => {
                  const active = isOn(path, href);
                  if (editing) {
                    const on = pinned.includes(key);
                    return (
                      <button key={key} type="button" onClick={() => togglePin(key)} aria-pressed={on}
                        className={cn("menu-tile relative min-w-0 min-h-[76px] rounded-2xl p-2.5 flex flex-col items-center justify-center gap-1.5 text-center text-[12px] font-semibold leading-tight transition-colors",
                          on ? "bg-[color-mix(in_srgb,var(--color-tint)_14%,transparent)] text-[var(--color-tint)] ring-2 ring-[var(--color-tint)]" : "bg-[var(--color-fill)] text-[var(--color-label)] border border-dashed border-[var(--color-label-3)]")}>
                        <span className={cn("absolute top-1.5 right-1.5 h-5 w-5 rounded-full grid place-items-center text-[10px] font-bold num", on ? "bg-[var(--color-tint)] text-[var(--color-on-tint)]" : "bg-[var(--color-bg-2)] text-[var(--color-label-3)]")}>{on ? pinned.indexOf(key) + 1 : "+"}</span>
                        <Icon size={20} /><span className="line-clamp-2">{label}</span>
                      </button>
                    );
                  }
                  return (
                    <Link prefetch={false} key={key} href={href} aria-current={active ? "page" : undefined}
                      className={cn("menu-tile min-w-0 min-h-[76px] rounded-2xl p-2.5 flex flex-col items-center justify-center gap-1.5 text-center text-[12px] font-semibold leading-tight transition-colors",
                        active ? "bg-[color-mix(in_srgb,var(--color-tint)_14%,transparent)] text-[var(--color-tint)] ring-1 ring-[color-mix(in_srgb,var(--color-tint)_40%,transparent)]" : "bg-[var(--color-fill)] text-[var(--color-label)] hover:bg-[var(--color-fill-2)]")}>
                      <span className="relative"><Icon size={20} strokeWidth={active ? 2.3 : 1.9} />{count(badge(key))}</span><span className="line-clamp-2">{label}</span>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}

          <div className="pt-4 border-t border-[var(--color-separator)] space-y-2">
            {(() => {
              const who = (
                <>
                  <span className="h-10 w-10 shrink-0 rounded-full bg-[var(--color-tint)] text-[var(--color-on-tint)] grid place-items-center font-display text-[17px]">{name.slice(0, 1)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold truncate">{name}</span>
                    <span className="block text-xs text-[var(--color-label-2)] truncate">{ROLE_LABEL[role]}{membership !== "none" && <> · <span className={cn(membership === "trial" ? "text-[var(--color-orange)]" : membership === "expired" ? "text-[var(--color-red)]" : "text-[var(--color-tint)]")}>{membership === "trial" ? `trial · ${daysLeft}d` : membership === "expired" ? "expired" : `${daysLeft}d left`}</span></>}</span>
                  </span>
                </>
              );
              return accountHref
                ? <Link prefetch={false} href={accountHref} className="flex items-center gap-3 rounded-2xl p-2.5 bg-[var(--color-fill)] hover:bg-[var(--color-fill-2)] transition-colors">{who}<span className="text-xs text-[var(--color-label-2)] shrink-0">Settings</span></Link>
                : <div className="flex items-center gap-3 rounded-2xl p-2.5 bg-[var(--color-fill)]">{who}</div>;
            })()}
            {foot.map(({ key, href, label, Icon }) => (
              <Link prefetch={false} key={key} href={href} aria-current={isOn(path, href) ? "page" : undefined} className="flex items-center gap-3 h-12 px-3.5 rounded-2xl bg-[var(--color-fill)] text-[14px] font-semibold hover:bg-[var(--color-fill-2)] transition-colors" data-help={key === "help" ? "" : undefined} data-end={key}>
                <Icon size={17} /> {label}
                {key === "help" && unread > 0 && <span className="ml-auto inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--color-red)]"><FlapMini value={unread} say={`${unread} new`} />new</span>}
              </Link>))}
            {attend && <Link prefetch={false} href="/attendance" className="flex items-center gap-3 h-12 px-3.5 rounded-2xl bg-[var(--color-fill)] text-[14px] font-semibold hover:bg-[var(--color-fill-2)] transition-colors"><Fingerprint size={17} /> My attendance</Link>}
            {isAdmin && <Link prefetch={false} href="/admin" className="flex items-center gap-3 h-12 px-3.5 rounded-2xl bg-[var(--color-fill)] text-[14px] font-semibold hover:bg-[var(--color-fill-2)] transition-colors"><ShieldCheck size={17} /> Master control</Link>}
            <form action="/logout" method="post">
              <button className="w-full flex items-center justify-center gap-2 h-12 rounded-2xl bg-[var(--color-red-2)] text-[var(--color-red)] text-[15px] font-semibold hover:brightness-110 transition"><LogOut size={17} /> Sign out</button>
            </form>
          </div>
        </div>
      </Sheet>
    </>
  );
}
