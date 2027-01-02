"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Building2, KeyRound, ShieldCheck, FlaskConical, LifeBuoy, PackageOpen, Workflow, Database, FolderOpen, ShieldAlert, ClipboardCheck, ArrowUpCircle, LogOut, PanelLeftClose, PanelLeftOpen, Menu, X } from "lucide-react";
import { cn } from "@/components/ui";
import s from "./AdminNav.module.css";

/**
 * Master control's menu, a left sidebar (2026-11-29, the owner: "the top tabs as a left menu — ultra modern, simple, compact,
 * with collapse and open"). It was a row of ten tabs across the top (three to a row on a phone). Now:
 * - from 768px a rail at the left: the brand, the sections in three groups, then who is signed in, sign out and **fold** —
 *   folded it is icons only (76px), the word shown beside the icon on hover or focus and Support's count a red dot. The
 *   choice is the `df-admin-rail` cookie (1 folded, 0 open), read by the layout so the first paint is already right; with
 *   no choice it is open from 1280px and folded on an iPad (AdminNav.module.css).
 * - under 768px a slim bar (the section you are on, the menu key) and the same menu as a drawer.
 * The rail and the drawer are divs, not <aside>: the app's own sidebar rules (globals.css) style every `aside.ink-panel` — under
 * 1280px they forced this rail to the app's 76px icon rail, so "open" could not open it on an iPad (caught by adminnav84.mjs).
 * Support carries a red count while a property's latest word is unread.
 */
type Key = "properties" | "keys" | "compliance" | "support" | "testing" | "security" | "flow-tests" | "team-tests" | "updates" | "app-files" | "data" | "files";
type Item = { key: Key; href: string; label: string; Icon: typeof Building2 };
const GROUPS: { title: string; items: Item[] }[] = [
  { title: "Estate", items: [
    { key: "properties", href: "/admin", label: "Properties", Icon: Building2 },
    { key: "keys", href: "/admin?tab=keys", label: "Keys", Icon: KeyRound },
    { key: "compliance", href: "/admin/compliance", label: "Compliance", Icon: ShieldCheck },
    { key: "support", href: "/admin/support", label: "Support", Icon: LifeBuoy },
  ] },
  { title: "Checks", items: [
    { key: "testing", href: "/admin/testing", label: "Testing", Icon: FlaskConical },
    // 2026-11-02: the testing flow run by itself — the whole app, a menu heading, a flow or one page (lib/flowtest)
    { key: "flow-tests", href: "/admin/flow-tests", label: "Flow tests", Icon: Workflow },
    // 0267: people test from a link (/test/<token>); what they find and the report come here
    { key: "team-tests", href: "/admin/team-tests", label: "Team tests", Icon: ClipboardCheck },
    { key: "security", href: "/admin/security", label: "Security", Icon: ShieldAlert },
  ] },
  { title: "Storage", items: [
    // 2026-11-30: a new version waits here; Update now backs the data up and puts it live; Revert goes back (lib/release)
    { key: "updates", href: "/admin/updates", label: "Updates", Icon: ArrowUpCircle },
    // 0128: the Android and Windows app files every install screen offers — uploaded here, no deploy
    { key: "app-files", href: "/admin/app-files", label: "App files", Icon: PackageOpen },
    // 0172: storage, backups, restore, server health, clean-up, the off-site copy and the plans — the owner: "our own data storage"
    { key: "data", href: "/admin/data", label: "Data", Icon: Database },
    // 0192: Master control's own folders and files, and the backup kept of every deleted property
    { key: "files", href: "/admin/files", label: "Files", Icon: FolderOpen },
  ] },
];
const ALL = GROUPS.flatMap((g) => g.items);
const COOKIE = "df-admin-rail";

function current(path: string, tab: string | null): Key | null {
  for (const k of ["flow-tests", "team-tests", "support", "testing", "compliance", "updates", "app-files", "data", "files", "security"] as const) if (path.startsWith(`/admin/${k}`)) return k;
  if (path === "/admin") return tab === "keys" ? "keys" : "properties";
  return null;
}

function Brand() {
  return (
    <div className={s.brand}>
      <span className={cn(s.mark, "bg-champagne text-on-label")}><ShieldCheck size={18} /></span>
      <span className={s.brandText}><b>DineFlow</b><span>Master control</span></span>
    </div>
  );
}

function List({ at, support, onPick, onTip }: { at: Key | null; support: number; onPick?: () => void; onTip?: (label: string | null, el?: HTMLElement) => void }) {
  return (
    <nav aria-label="Master control" className={s.list}>
      {GROUPS.map((g) => (
        <div key={g.title} className={s.group}>
          <div className={s.head}>{g.title}</div>
          {g.items.map(({ key, href, label, Icon }) => (
            <Link key={key} href={href} prefetch={false} aria-current={at === key ? "page" : undefined} aria-label={label} data-admin-nav={key} className={s.item}
              onClick={onPick} onMouseEnter={(e) => onTip?.(label, e.currentTarget)} onMouseLeave={() => onTip?.(null)} onFocus={(e) => onTip?.(label, e.currentTarget)} onBlur={() => onTip?.(null)}>
              <span className={s.icon}><Icon size={18} strokeWidth={at === key ? 2.2 : 1.8} aria-hidden />{key === "support" && support > 0 && <i className={s.dot} aria-hidden />}</span>
              <span className={s.label}>{label}</span>
              {key === "support" && support > 0 && <span className={cn(s.count, "num")} data-support-badge>{support}</span>}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

function SignOut({ email }: { email: string }) {
  return (
    <form action="/logout" method="post" className={s.who}>
      <span title={email}>{email}</span>
      <button className={s.key} title="Sign out" aria-label="Sign out"><LogOut size={16} /></button>
    </form>
  );
}

export function AdminNav({ support = 0, email, folded: initial }: { support?: number; email: string; folded: "1" | "0" | null }) {
  const path = usePathname(); const q = useSearchParams();
  const at = current(path, q.get("tab"));
  const [folded, setFolded] = useState<"1" | "0" | null>(initial);
  const [open, setOpen] = useState(false);
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  // folded as drawn: the cookie's choice, or the width's default when there is none (an iPad folds) — read from the rail itself
  const [narrow, setNarrow] = useState(initial === "1");
  useEffect(() => {
    const el = rail.current; if (!el) return;
    const ro = new ResizeObserver(() => { const w = el.getBoundingClientRect().width; if (w > 0) setNarrow(w < 120); });
    ro.observe(el); return () => ro.disconnect();
  }, []);

  // the drawer closes on a new screen and on Escape
  useEffect(() => { setOpen(false); setTip(null); }, [path, q]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc);
  }, [open]);

  const isFolded = () => (rail.current?.getBoundingClientRect().width ?? 248) < 120;
  const toggle = () => {
    const next = isFolded() ? "0" : "1";
    document.cookie = `${COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    setFolded(next); setTip(null);
  };
  const showTip = (label: string | null, el?: HTMLElement) => {
    if (!label || !el || !isFolded()) { setTip(null); return; }
    const r = el.getBoundingClientRect(); const rr = rail.current!.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2, left: rr.right + 8 });
  };
  const here = ALL.find((i) => i.key === at)?.label ?? "Master control";

  return (
    <>
      {/* the phone: the section you are on, and the menu */}
      <div className={cn(s.bar, "ink-panel")} data-admin-bar>
        <span className={cn(s.mark, "bg-champagne text-on-label")} aria-hidden><ShieldCheck size={17} /></span>
        <div className={s.barTitle}><span>Master control</span><b>{here}</b></div>
        <button type="button" className={s.menuKey} onClick={() => setOpen(true)} aria-label="Open the menu" aria-expanded={open} data-admin-menu>
          <Menu size={20} />{support > 0 && <i className={s.dot} aria-hidden />}
        </button>
      </div>
      {open && (
        <>
          <div className={s.scrim} onClick={() => setOpen(false)} aria-hidden />
          <div className={cn(s.drawer, "ink-panel")} role="dialog" aria-modal="true" aria-label="Master control menu" data-admin-drawer>
            <div className={s.drawerHead}><Brand /><button type="button" className={cn(s.key, s.close)} onClick={() => setOpen(false)} aria-label="Close the menu"><X size={18} /></button></div>
            <List at={at} support={support} onPick={() => setOpen(false)} />
            <div className={s.foot}><SignOut email={email} /></div>
          </div>
        </>
      )}

      {/* iPad and up: the rail */}
      <div ref={rail} role="complementary" aria-label="Master control menu" className={cn(s.rail, "ink-panel")} data-folded={folded ?? undefined} data-admin-rail>
        <Brand />
        <List at={at} support={support} onTip={showTip} />
        <div className={s.foot}>
          <SignOut email={email} />
          <button type="button" className={cn(s.item, s.muted)} onClick={toggle} data-admin-fold
            aria-label={narrow ? "Open the menu" : "Fold the menu"} aria-expanded={!narrow} onMouseEnter={(e) => showTip(isFolded() ? "Open the menu" : null, e.currentTarget)} onMouseLeave={() => setTip(null)}>
            <span className={s.icon}>{narrow ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}</span>
            <span className={s.label}>Fold menu</span>
          </button>
        </div>
      </div>
      {tip && <div className={s.tip} style={{ top: tip.top, left: tip.left }} role="tooltip">{tip.label}</div>}
    </>
  );
}
