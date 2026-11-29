"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CornerDownLeft, Keyboard, Search } from "lucide-react";
import { Sheet, cn } from "../ui";
import { freshFor, endFor, myDayFor, rowsFor } from "./sections";
import { GO, FKEYS, BACK, screenFor } from "./keymap";
import type { Role } from "@dineflow/shared";

/**
 * The keyboard for the whole signed-in app (owner, 2026-10-15: "every Dining section by keyboard"; 2026-11-27: "keys and
 * shortcuts on almost every section, perfect and proper" — the F-keys of billing software, A for Add, Esc back, every list).
 * One listener; what each screen offers is in keymap.ts. Letters never fire while a person is typing in a field, while a
 * dialog is open (except Esc, which the dialog handles itself), or with Alt held. The F-keys type nothing, so they work from
 * a field too — that is the point of them at a counter — but never over a dialog.
 */
const typingIn = (t: EventTarget | null) => {
  const e = t as HTMLElement | null;
  return !!e && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || e.isContentEditable);
};
const visible = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
/** The first of these on screen that can be pressed. */
const firstLive = <T extends HTMLElement = HTMLElement>(sel: string | undefined | null) =>
  sel ? [...document.querySelectorAll<T>(sel)].find((x) => visible(x) && !(x as unknown as HTMLButtonElement).disabled && x.getAttribute("aria-disabled") !== "true") : undefined;
/** A field gets the cursor; anything else is pressed. */
const hit = (el: HTMLElement | undefined) => {
  if (!el) return false;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { (el as HTMLInputElement).focus(); (el as HTMLInputElement).select?.(); }
  else el.click();
  return true;
};
/** Where F3 looks when the screen names no search of its own. */
const ANY_SEARCH = "main [data-kbd-search], main input[type=search], main input[placeholder^='Search' i], main input[placeholder^='Find' i]";
/** F4: the guest or customer on this screen — the till's Guest, the bill's Guest toggle, the manual bill's Guest. */
const CUSTOMER = "[data-kbd-customer], button[data-guest], [data-bill-toggle='guest']";

export function Keys({ modules, role, dept = null, grants = null, features = null, manual = false }: { modules: string[]; role: Role; dept?: string | null; grants?: string[] | null; features?: readonly string[] | null; manual?: boolean }) {
  const path = usePathname(); const router = useRouter();
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const pendingG = useRef<number>(0);
  const orders = modules.includes("orders");
  // a G letter is offered only for a section in this person's own menu — the same answer the menu gives
  const reach = useMemo(() => new Set([
    ...rowsFor(modules, role, grants, features).map((s) => s.href), ...freshFor(role, dept, features).map((s) => s.href),
    ...endFor(role, features).map((s) => s.href), ...(orders ? ["/orders/new", "/tables"] : []),
  ]), [modules, role, dept, grants, features, orders]);
  const go = useMemo(() => GO.filter((g) => reach.has(g.href)), [reach]);
  const fkeys = useMemo(() => FKEYS.filter((f) => !f.need || (f.need === "orders" ? orders : manual)), [orders, manual]);
  const screen = screenFor(path);

  // a new screen starts with nothing highlighted
  useEffect(() => { document.querySelectorAll("[data-kbd-on]").forEach((e) => e.removeAttribute("data-kbd-on")); }, [path]);
  // the top bar's "Search…" opens Go to
  useEffect(() => { const o = () => setPalette(true); addEventListener("df-palette", o); return () => removeEventListener("df-palette", o); }, []);

  useEffect(() => {
    const items = () => (screen?.items ? [...document.querySelectorAll<HTMLElement>(screen.items)].filter(visible) : []);
    const current = (list: HTMLElement[]) => list.findIndex((e) => e.hasAttribute("data-kbd-on"));
    const light = (el: HTMLElement | undefined) => {
      document.querySelectorAll("[data-kbd-on]").forEach((e) => e.removeAttribute("data-kbd-on"));
      if (!el) return;
      el.setAttribute("data-kbd-on", "");
      el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" as ScrollBehavior });
    };
    /* the next item that way, by where things are on the screen — so a grid of dishes or tables moves the
       way it looks, and a single column simply goes up and down */
    const step = (dir: "up" | "down" | "left" | "right" | "next" | "prev") => {
      const list = items(); if (!list.length) return false;
      const i = current(list);
      if (i < 0) { light(dir === "up" || dir === "left" || dir === "prev" ? list[list.length - 1] : list[0]); return true; }
      if (dir === "next" || dir === "prev") { light(list[Math.min(list.length - 1, Math.max(0, i + (dir === "next" ? 1 : -1)))]); return true; }
      const a = list[i].getBoundingClientRect(); const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
      let best: HTMLElement | undefined, score = Infinity;
      for (const e of list) {
        if (e === list[i]) continue;
        const b = e.getBoundingClientRect(); const bx = b.left + b.width / 2, by = b.top + b.height / 2;
        const ok = dir === "down" ? b.top >= a.bottom - 4 : dir === "up" ? b.bottom <= a.top + 4 : dir === "right" ? bx > ax + 4 && Math.abs(by - ay) < a.height : bx < ax - 4 && Math.abs(by - ay) < a.height;
        if (!ok) continue;
        const s = dir === "down" || dir === "up" ? Math.abs(by - ay) * 4 + Math.abs(bx - ax) : Math.abs(bx - ax);
        if (s < score) { score = s; best = e; }
      }
      if (best) light(best);
      else if (dir === "left" || dir === "right") light(list[Math.min(list.length - 1, Math.max(0, i + (dir === "right" ? 1 : -1)))]);
      return true;
    };
    /* Enter on a highlighted item: the screen's `open` inside it — and if the screen names one that is not there, nothing (a
       key never falls through to a void or a strike); with no `open`, the item itself or its first link or button */
    const press = (el: HTMLElement) => {
      if (screen?.noOpen) return;
      if (screen?.open) { el.querySelector<HTMLElement>(screen.open)?.click(); return; }
      const t = el.matches("a[href], button") ? el : el.onclick || el.getAttribute("role") === "button" || el.tagName === "TR" ? el : el.querySelector<HTMLElement>("a[href], button:not([disabled])");
      t?.click();
    };
    /** Ctrl Enter / F10: the screen's main button */
    const primary = () => hit(firstLive("[data-kbd-primary]") ?? firstLive(screen?.save));
    const search = () => hit(firstLive<HTMLInputElement>(screen?.search) ?? firstLive<HTMLInputElement>(ANY_SEARCH));

    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      // Ctrl/⌘ K: Go to — from anywhere, even a field
      if ((e.ctrlKey || e.metaKey) && !e.altKey && k.toLowerCase() === "k") { e.preventDefault(); setHelp(false); setPalette((v) => !v); return; }
      if (e.defaultPrevented || e.altKey) return;
      const dialog = !!document.querySelector("[role=dialog]");

      // the F-keys — from a field too, never over a dialog. The till and the manual bill keep F7 and F10 for themselves.
      if (/^F([1-9]|10)$/.test(k) && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        // a held key repeats: one F8 filled full cash and its repeat pressed Mark paid — every F-key is one press, one act
        if (dialog || e.repeat) { if (e.repeat) e.preventDefault(); return; }
        const own = path === "/orders/new" || path === "/billing/manual";
        let done = false;
        if (k === "F1") { setPalette(false); setHelp(true); done = true; }
        else if (k === "F2" && orders) { if (path !== "/orders/new") router.push("/orders/new"); done = true; }
        else if (k === "F3") done = search();
        else if (k === "F4") done = hit(firstLive(CUSTOMER));
        else if (k === "F6" && manual) { if (path !== "/billing/manual") router.push("/billing/manual"); done = true; }
        // F8: Mark paid once the amounts cover the bill; before that, the whole bill as cash — a second F8 then marks it paid
        else if (k === "F8") done = hit(firstLive("[data-kbd-pay]") ?? firstLive("[data-kbd-fullcash]"));
        else if (k === "F9") done = hit(firstLive("[data-kbd-print]"));
        else if (k === "F10" && !own) done = primary();
        if (done || k === "F1" || k === "F3") e.preventDefault();   // F1 is the browser's help, F3 its find — ours on every screen
        return;
      }
      // Ctrl/⌘ Enter: the screen's main button, where it marks one (the till and the manual bill handle their own)
      if ((e.ctrlKey || e.metaKey) && k === "Enter") {
        if (e.repeat) return;
        if (!dialog && path !== "/orders/new" && path !== "/billing/manual" && primary()) e.preventDefault();
        return;
      }
      if (e.ctrlKey || e.metaKey || typingIn(e.target) || dialog) return;

      // G, then a letter within a second and a half
      if (pendingG.current && Date.now() - pendingG.current < 1500) {
        pendingG.current = 0;
        const g = go.find((x) => x.key === k.toLowerCase());
        if (g) { e.preventDefault(); router.push(g.href); }
        return;
      }
      if (k === "g" || k === "G") { pendingG.current = Date.now(); return; }
      if (k === "?") { e.preventDefault(); setHelp(true); return; }
      if ((k === "n" || k === "N") && orders && path !== "/orders/new") { e.preventDefault(); router.push("/orders/new"); return; }
      if (k === "/") { if (search()) e.preventDefault(); return; }
      if (k === "a" || k === "A") {
        if (hit(firstLive(screen?.add) ?? firstLive("main [data-kbd-new]"))) e.preventDefault();
        return;
      }
      if ((k === "[" || k === "]") && path === "/reservations") {
        const a = document.querySelector<HTMLElement>(`main [aria-label="${k === "[" ? "Previous day" : "Next day"}"]`);
        if (a) { e.preventDefault(); (a.closest("a") ?? a).click(); }
        return;
      }
      const on = items().find((x) => x.hasAttribute("data-kbd-on"));
      // Esc: let go of the highlight first; with nothing highlighted, a detail page goes back to its list
      if (k === "Escape") {
        if (on) { light(undefined); return; }
        const b = BACK.find((x) => x.match.test(path));
        if (b) { e.preventDefault(); router.push(b.to); }
        return;
      }
      if (!screen?.items) return;
      const dir = k === "ArrowDown" ? "down" : k === "ArrowUp" ? "up" : k === "ArrowLeft" ? "left" : k === "ArrowRight" ? "right" : k === "j" ? "next" : k === "k" ? "prev" : null;
      if (dir) { if (step(dir)) e.preventDefault(); return; }
      if (!on) return;
      if (k === "Enter") { e.preventDefault(); press(on); }
      else if ((k === "Backspace" || k === "Delete") && on.querySelector(".less")) { e.preventDefault(); on.querySelector<HTMLElement>(".less")!.click(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [screen, go, path, router, orders, manual]);

  return <>
    <GoTo open={palette} onClose={() => setPalette(false)} modules={modules} role={role} dept={dept} grants={grants} features={features} manual={manual} onHelp={() => { setPalette(false); setHelp(true); }} />
    <Sheet open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts">
      <div className="space-y-5" data-keys-help>
        {screen?.hints && <KeyList title={`On ${screen.title}`} rows={screen.hints} />}
        <KeyList title="Everywhere" rows={[["Ctrl K", "go to any section"], ...(orders ? [["N", "new order"] as [string, string]] : []), ["A", "add / new on this screen"], ["/", "search this screen"], ["Ctrl Enter", "the main button"], ["Ctrl B", "fold or open the menu"], ["?", "this list"], ["Esc", "close, let go, or back"]]} />
        <KeyList title="Billing keys" rows={fkeys.map((f) => [f.key, f.what])} cols />
        <KeyList title="Go to — press G, then" rows={go.map((g) => [g.key.toUpperCase(), g.label])} cols />
      </div>
    </Sheet>
  </>;
}

function KeyList({ title, rows, cols }: { title: string; rows: [string, string][]; cols?: boolean }) {
  return (
    <section>
      <div className="text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--color-label-3)] mb-2">{title}</div>
      <div className={cn("grid gap-x-6 gap-y-1.5", cols && "sm:grid-cols-2")}>
        {rows.map(([k, what]) => (
          <div key={k + what} className="flex items-center gap-3 min-h-8 text-[13.5px] min-w-0">
            <span className="flex gap-1 shrink-0 min-w-[5.5rem]">{k.split(" ").map((p, i) => <kbd key={i} className="kbd">{p}</kbd>)}</span>
            <span className="min-w-0 text-[var(--color-label-2)]">{what}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Ctrl/⌘ K — type a few letters of any section this person can open, ↑ ↓, Enter. */
function GoTo({ open, onClose, modules, role, dept, grants, features, manual, onHelp }: { open: boolean; onClose: () => void; modules: string[]; role: Role; dept: string | null; grants: string[] | null; features: readonly string[] | null; manual: boolean; onHelp: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState(""); const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const hintOf = (href: string) => { const g = GO.find((x) => x.href === href); return g ? `G ${g.key.toUpperCase()}` : ""; };
  const all = useMemo(() => [
    ...(modules.includes("orders") ? [{ href: "/orders/new", label: "New order", hint: "N" }] : []),
    ...(manual ? [{ href: "/billing/manual", label: "Manual bill", hint: "F6" }] : []),
    ...(myDayFor(role) ? [{ href: "/home", label: "My day", hint: "" }] : []),
    ...rowsFor(modules, role, grants, features).map((s) => ({ href: s.href, label: s.label, hint: hintOf(s.href) })),
    ...freshFor(role, dept, features).map((s) => ({ href: s.href, label: s.label, hint: hintOf(s.href) })),
    // the menu's last group: the person's own settings, Feedback & complaints, and the owner's Help & support (2026-10-20)
    ...endFor(role, features).map((s) => ({ href: s.href, label: s.label, hint: hintOf(s.href) })),
    { href: "#keys", label: "Keyboard shortcuts", hint: "?" },
  ].filter((x, n, a) => a.findIndex((y) => y.href === x.href) === n), [modules, role, dept, grants, features, manual]);
  const list = all.filter((x) => { const t = q.trim().toLowerCase(); return !t || x.label.toLowerCase().includes(t) || x.label.toLowerCase().split(/\s+/).map((w) => w[0]).join("").startsWith(t); });
  useEffect(() => { if (open) { setQ(""); setI(0); setTimeout(() => input.current?.focus(), 30); } }, [open]);
  useEffect(() => { setI(0); }, [q]);
  const pick = (x: { href: string }) => { onClose(); if (x.href === "#keys") onHelp(); else router.push(x.href); };
  return (
    <Sheet open={open} onClose={onClose} title="Go to">
      <div data-goto>
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-label-2)]" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search sections…" className="!pl-9" aria-label="Go to a section"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setI((n) => Math.min(list.length - 1, n + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setI((n) => Math.max(0, n - 1)); }
              else if (e.key === "Enter" && list[i]) { e.preventDefault(); pick(list[i]); }
            }} />
        </div>
        <ul className="mt-3 space-y-0.5 max-h-[50dvh] overflow-y-auto" role="listbox" aria-label="Sections">
          {list.map((x, n) => (
            <li key={x.href} role="option" aria-selected={n === i}>
              <button type="button" onClick={() => pick(x)} onMouseEnter={() => setI(n)}
                className={cn("w-full min-h-11 px-3 rounded-xl flex items-center gap-3 text-left text-[14px]", n === i ? "bg-[var(--color-fill-2)] font-semibold" : "hover:bg-[var(--color-fill)]")}>
                <span className="flex-1 min-w-0 truncate">{x.label}</span>
                {x.hint && <span className="flex gap-1 shrink-0">{x.hint.split(" ").map((p, k) => <kbd key={k} className="kbd">{p}</kbd>)}</span>}
                {n === i && <CornerDownLeft size={14} className="shrink-0 text-[var(--color-label-2)]" />}
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-[var(--color-label-2)]">Nothing called that.</li>}
        </ul>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-[var(--color-label-2)]"><Keyboard size={13} /> Press <kbd className="kbd">?</kbd> or <kbd className="kbd">F1</kbd> for every shortcut.</p>
      </div>
    </Sheet>
  );
}
