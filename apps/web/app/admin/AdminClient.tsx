"use client";
import { MasterTwoStep } from "@/components/security/MasterTwoStep";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type FocusEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { Building2, Palmtree, UtensilsCrossed, KeyRound, Copy, Pause, Play, Clock, Search, MoreHorizontal } from "lucide-react";
import { Button, Sheet, Field, StatTile, cn, Pill, Waiting, ask } from "@/components/ui";
import { formatINR, PROPERTY_LABEL, type PropertyType } from "@dineflow/shared";
import { daysLeft } from "@/lib/format";
import { issueKey, setMembership, matchChain, setMasterPassword, createProperty, installEstate, resetPropertyPassword, deletePreview, deleteProperty, propertyDetail, setContactEmail, contactAvailable, type DeletePreview, type DeleteResult, type PropertyDetail } from "./actions";
import { Trash2 } from "lucide-react";
import { PropertyDetailView, CopyBtn } from "./PropertyDetail";
import { RowActions } from "./RowActions";
import { PropertyCards } from "./PropertyCards";
import cardStyles from "./PropertyCards.module.css";
import { LoginIdField } from "./LoginIdField";
import { OwnerEmailVerify, sameEmail } from "./OwnerEmailVerify";
import { PhoneField } from "@/components/PhoneField";
import { isMobile } from "@/lib/phone";
import { loginAddressProblem } from "@dineflow/shared";
import { Boxes } from "lucide-react";
import { Plus, UtensilsCrossed as UC, Building2 as B2, Palmtree as PT } from "lucide-react";
import { useRouter } from "next/navigation";
import { KeyRound as KeyIcon, X, Rows3, LayoutGrid } from "lucide-react";
import { ViewSwitch, useViewPref } from "@/components/ui/ViewSwitch";
import { MODULES_BY_TYPE, MODULE_GROUPS, ALWAYS_ON, PLAN_PRESETS, PROPERTY_FILTERS, FEATURE_GROUPS, featuresForType, featuresFor, type PlanPreset } from "@dineflow/shared";
import { DataTable } from "@/components/ui/DataTable";
import { setModules, setFeatures } from "./actions";
import { WebsitePlanPick } from "./WebsitePlans";
import type { WebsitePlan } from "@dineflow/shared";

/** A plan as the Access sheet needs it (0175): which kinds it covers and the add-ons it includes (null: the defaults). */
export type PlanLite = { key: string; label: string; property_types: string[]; is_active: boolean; features: string[] | null };
import styles from "./AdminToolbar.module.css";
import { copyText } from "@/lib/clipboard";

type T = { id: string; name: string; property_type: PropertyType; membership: string; trial_ends_at: string; membership_ends_at: string | null; plan: string | null; users: number; sales_today: number; sales_30d: number; open_orders: number; rooms: number; occupied_rooms: number; created_at: string };
type K = { code: string; plan: string; days: number; restaurant_id: string | null; redeemed_by: string | null; redeemed_at: string | null; created_at: string };
type L = { id: string; action: string; target: string | null; meta: Record<string, unknown>; created_at: string };
const STATUSES = [
  { v: "all", label: "All statuses", short: "All", dot: "var(--color-label-3)" },
  { v: "active", label: "Active", short: "Active", dot: "var(--color-tint)" },
  { v: "trial", label: "Trial", short: "Trial", dot: "var(--color-orange)" },
  { v: "expired", label: "Expired", short: "Expired", dot: "var(--color-red)" },
  { v: "box", label: "On a Box", short: "Box", dot: "var(--color-blue)" },
] as const;
/* both dropdowns close the same two ways: Escape back to the trigger, or focus leaving the popover */
const popover = {
  onKeyDown: (e: KeyboardEvent<HTMLDetailsElement>) => { if (e.key === "Escape" && e.currentTarget.open) { e.currentTarget.open = false; e.currentTarget.querySelector("summary")?.focus(); } },
  onBlur: (e: FocusEvent<HTMLDetailsElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.open = false; },
};
const shut = (e: { currentTarget: HTMLElement }) => { const d = e.currentTarget.closest("details"); if (d) d.open = false; };

const Icon = ({ t }: { t: PropertyType }) => (t === "hotel" ? <Building2 size={16} /> : t === "resort" ? <Palmtree size={16} /> : <UtensilsCrossed size={16} />);

export function AdminClient({ tenants, keys, log, tab, boxes = [], access = [], codes = [], chains = [], openError = null, defaultPassword = false, plans = [], websitePlans = [], websiteSubs = {} }: { websitePlans?: WebsitePlan[]; websiteSubs?: Record<string, string>; openError?: string | null; defaultPassword?: boolean; tenants: T[]; keys: K[]; log: L[]; tab: "properties" | "keys"; access?: { id: string; enabled_modules: string[] | null; enabled_features?: string[] | null }[]; codes?: { id: string; code: string | null }[]; chains?: { id: string; head: string }[]; boxes?: { restaurant_id: string; runs_on_box: boolean; last_seen: string | null; sales_today: number | null }[]; plans?: PlanLite[] }) {
  const codeOf = (id: string) => codes.find((c) => c.id === id)?.code ?? null;
  const [q, setQ] = useState(""); const [filter, setFilter] = useState("all");
  const [sel, setSel] = useState<T | null>(null); const [issued, setIssued] = useState<string | null>(null); const [err, setErr] = useState<string | null>(openError);  // /admin/open sends a refusal back as ?error=
  const [pending, start] = useTransition();
  const [sheet, setSheetState] = useState<"tenant" | "key" | "password" | "new" | "estate" | "access" | "delete" | "detail" | null>(null);
  const router = useRouter();
  const [mods, setMods] = useState<string[] | null>(null);   // the set being edited in the Access sheet
  const [feats, setFeats] = useState<string[] | null>(null);   // 0175: the add-ons being edited there (null: follow the plan)
  const [pw, setPw] = useState("");
  // off by default: a new property should open empty unless sample data is asked for
  const [np, setNp] = useState({ name: "", type: "resort" as "restaurant" | "hotel" | "resort", demo: false, email: "", owner: "", contact: "", phone: "" });
  const [phoneTaken, setPhoneTaken] = useState(false);   // 0196: the owner's phone already belongs to another account
  // 0195: the owner-email code that was verified, and for which address — Create property needs it for np.contact exactly
  const [ownerOk, setOwnerOk] = useState<{ id: string; email: string } | null>(null);
  const ownerVerified = !!ownerOk && sameEmail(ownerOk.email, np.contact);
  const [estate, setEstate] = useState<{ name: string; type: string; email: string; password: string | null }[] | null>(null);
  // shown once, straight after creating a property or resetting a password. Never readable again.
  const [creds, setCreds] = useState<{ title: string; email: string; password: string; code?: string | null } | null>(null);
  // the delete confirmation: what would be destroyed, and the name the operator has to type back
  const [del, setDel] = useState<(DeletePreview & { id: string }) | null>(null);
  const [delText, setDelText] = useState("");
  const [delDone, setDelDone] = useState<DeleteResult | null>(null);   // 0192: where the backup went, shown after the delete
  const [detail, setDetail] = useState<PropertyDetail | null>(null);   // the full-record dialog
  const [contact, setContact] = useState("");                          // editing where codes are sent
  const find = useRef<HTMLInputElement>(null);
  const match = (t: T) => filter === "all" || (filter === "box" ? boxes.some((b) => b.restaurant_id === t.id && b.runs_on_box)
    : filter === "expired" ? ["expired", "suspended"].includes(t.membership)
    : t.membership === filter || t.property_type === filter);
  const list = useMemo(() => tenants.filter((t) => match(t) && t.name.toLowerCase().includes(q.trim().toLowerCase())), [tenants, boxes, q, filter]);   // eslint-disable-line react-hooks/exhaustive-deps
  const onBox = (id: string) => boxes.some((b) => b.restaurant_id === id && b.runs_on_box);
  /* every chip carries its own count, so the split of the estate is readable without filtering first */
  const counts = useMemo(() => ({
    all: tenants.length,
    active: tenants.filter((t) => t.membership === "active").length,
    trial: tenants.filter((t) => t.membership === "trial").length,
    expired: tenants.filter((t) => ["expired", "suspended"].includes(t.membership)).length,
    box: tenants.filter((t) => onBox(t.id)).length,
  }), [tenants, boxes]);   // eslint-disable-line react-hooks/exhaustive-deps
  const filtered = q.trim() !== "" || filter !== "all";
  /* the estate as a table or as cards (2026-10-24, the owner: "desktop to iPad must be the table by default, with a
     card / table switch"). Unset, it follows the width — the table from 768px, cards below — in CSS, so the first paint
     is right; a choice is kept on this device (df-estate-view) and wins at every width. */
  /* 2026-10-25: the app's one ViewSwitch — a tap for this visit, the pin for this device's default (df-view:estate; a choice
     kept before under df-estate-view reads as pinned). Nothing chosen: CSS decides, table from 768px. */
  const lay = useViewPref("estate", ["table", "cards"] as const, { legacy: "df-estate-view" });
  const view = lay.chosen;
  const shown = view ?? (lay.wide === false ? "cards" : "table");
  /* "/" jumps to the find field the way it does in every other console */
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
      e.preventDefault(); find.current?.focus();
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  const mrr = tenants.filter((t) => t.membership === "active").reduce((s, t) => s + (t.plan === "yearly" ? 24999 / 12 : 2499), 0);
  const nameOf = (id: string | null) => tenants.find((t) => t.id === id)?.name ?? "—";
  const tone = (m: string) => (m === "active" ? "ready" : m === "trial" ? "gold" : "alert") as "ready" | "gold" | "alert";
  /* one property's Open and ⋯ menu — the same for the table row and the card */
  const rowActions = (t: T, fill?: boolean) => (
    <RowActions
      name={t.name} code={codeOf(t.id)} pending={pending}
      openId={t.id} fill={fill}
      onDetails={() => openDetail(t)}
      onAccess={() => { setSel(t); const a = access.find((x) => x.id === t.id); setMods(a?.enabled_modules ?? null); setFeats(a?.enabled_features ?? null); setErr(null); setSheet("access"); }}
      onManage={() => { setSel(t); setIssued(null); setErr(null); setSheet("tenant"); }}
      onDelete={() => { setSel(t); setErr(null); setDelText(""); setDel(null); setSheet("delete"); start(async () => { const p = await deletePreview(t.id); if ("error" in p) setErr(p.error!); else setDel({ ...(p as DeletePreview), id: t.id }); }); }}
    />);

  return (
    <div className="space-y-6">
      {openError && <p role="alert" className="rounded-2xl bg-[var(--color-red-2)] text-[var(--color-red)] text-sm font-semibold px-4 py-3" data-open-error>Could not open that property: {openError}</p>}
      {/* master_password_is_default (0098): the login still signs in with the password migration 0011 shipped with */}
      {defaultPassword && (
        <div role="alert" data-default-password className="rounded-2xl bg-[var(--color-red-2)] text-[var(--color-red)] px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="text-sm font-semibold sm:flex-1 min-w-0">Default password: anyone can sign in. Change it now.</p>
          <Button className="min-h-11 w-full sm:w-auto shrink-0" onClick={() => { setErr(null); setSheet("password"); }}><KeyIcon size={15} /> Change master password</Button>
        </div>
      )}
      {/* 0204: two-step sign-in for the master login, until it is on */}
      <MasterTwoStep />
      <div className="aurora"><div className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">Platform</div><h1 className="text-4xl">{tenants.length} properties <em>under control</em></h1></div>
      <div className={styles.stats} data-admin-stats>
        <StatTile label="Active memberships" value={String(tenants.filter((t) => t.membership === "active").length)} tone="good" />
        <StatTile label="On trial" value={String(tenants.filter((t) => t.membership === "trial").length)} sub={`${tenants.filter((t) => t.membership === "trial" && daysLeft(t.trial_ends_at) <= 2).length} expiring in 2 days`} delay={0.05} />
        <StatTile label="Expired / suspended" value={String(tenants.filter((t) => ["expired", "suspended"].includes(t.membership)).length)} tone={tenants.some((t) => t.membership === "expired") ? "alert" : undefined} delay={0.1} />
        <StatTile label="Est. MRR" value={formatINR(mrr)} delay={0.15} />
        <StatTile label="Clients' sales today" value={formatINR(tenants.reduce((s, t) => s + Number(t.sales_today), 0))} delay={0.2} />
      </div>

      <div className={styles.bar}>
      <section className={styles.panel} aria-label="Property management controls">
        <div className={styles.top}>
          <nav className={styles.tabs} aria-label="Master control sections">
            <Link href="/admin" aria-current={tab === "properties" ? "page" : undefined} className={cn(styles.tab, tab === "properties" && styles.active)}><Building2 size={15} aria-hidden="true" /><span className={styles.tabLabel}>Properties</span><span className={styles.count}>{tenants.length}</span></Link>
            <Link href="/admin?tab=keys" aria-current={tab === "keys" ? "page" : undefined} className={cn(styles.tab, tab === "keys" && styles.active)}><KeyRound size={15} aria-hidden="true" /><span className={styles.tabLabel}>Membership keys</span><span className={styles.count}>{keys.length}</span></Link>
          </nav>

          {tab === "properties" && <div className={styles.search}>
            <Search size={15} aria-hidden="true" />
            <input ref={find} aria-label="Find a property" placeholder="Find a property" value={q}
              onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { setQ(""); e.currentTarget.blur(); } }} />
            {q ? <button type="button" className={styles.clear} aria-label="Clear search" onClick={() => { setQ(""); find.current?.focus(); }}><X size={12} /></button>
               : <kbd className={styles.kbd} aria-hidden="true">/</kbd>}
          </div>}

          <div className={styles.actions}>
            <Button className={styles.action} onClick={() => { setErr(null); setSheet(tab === "properties" ? "new" : "key"); }}>
              {tab === "properties" ? <Plus size={15} /> : <KeyRound size={15} />}{tab === "properties" ? "New property" : "Issue key"}
            </Button>
            <details className={styles.pop} {...popover}>
              <summary className={styles.more} aria-haspopup="menu" aria-label="More actions" title="More actions"><MoreHorizontal size={18} /></summary>
              <div className={styles.menu} role="menu">
                <button type="button" role="menuitem" onClick={(e) => { setErr(null); setSheet(tab === "properties" ? "key" : "new"); shut(e); }}>{tab === "properties" ? <KeyRound size={15} /> : <Plus size={15} />}{tab === "properties" ? "Issue key" : "New property"}</button>
                <button type="button" role="menuitem" onClick={(e) => { setErr(null); setSheet("estate"); shut(e); }}><Boxes size={15} /> Sample estate</button>
                <button type="button" role="menuitem" className={styles.sep} onClick={(e) => { setErr(null); setSheet("password"); shut(e); }}><KeyIcon size={15} /> Change master password</button>
              </div>
            </details>
          </div>
        </div>

        {tab === "properties" && <div className={styles.filters}>
          <div className={styles.chips} role="group" aria-label="Filter properties by status">
            {STATUSES.map((s) => (
              <button key={s.v} type="button" aria-pressed={filter === s.v} aria-label={`${s.label}, ${counts[s.v]}`} style={{ "--chip": s.dot } as CSSProperties}
                className={cn(styles.chip, filter === s.v && styles.on)} onClick={() => setFilter(s.v)}>
                <span className={styles.dot} aria-hidden="true" /><span className={styles.long}>{s.label}</span><span className={styles.short} aria-hidden="true">{s.short}</span><span className={styles.chipCount}>{counts[s.v]}</span>
              </button>
            ))}
          </div>
          <div className={styles.meta}>
            <p className={styles.metaCount} aria-live="polite">{filtered ? <><b className="num">{list.length}</b> of {tenants.length} shown</> : <><b className="num">{tenants.length}</b> {tenants.length === 1 ? "property" : "properties"}</>}</p>
            {filtered && <button type="button" className={styles.reset} onClick={() => { setQ(""); setFilter("all"); }}><X size={12} aria-hidden="true" /> Clear</button>}
            <div data-estate-view><ViewSwitch label="Show properties as" data="estate" shown={shown} onPick={lay.pick} saved={lay.saved} onKeep={lay.keep}
              options={[{ v: "table", label: "Table", icon: Rows3, word: "Table" }, { v: "cards", label: "Cards", icon: LayoutGrid, word: "Cards" }]} /></div>
          </div>
        </div>}
      </section>
      </div>

      {tab === "properties" ? (<>
        {/* the toolbar above filters and searches both; with no choice made, CSS picks by width */}
        <div className={view === null ? cardStyles.onlyNarrow : undefined} hidden={view === "table"} data-estate-cards>
          <PropertyCards rows={list} codeOf={codeOf} onBox={onBox} actions={(t) => rowActions(t, true)}
            empty={filtered ? "No matches" : "No properties yet"} />
        </div>
        <div className={view === null ? cardStyles.onlyWide : undefined} hidden={view === "cards"} data-estate-table>
        <DataTable className={cardStyles.estateTable} rows={list as unknown as Record<string, unknown>[]} rowKey="id" pageSize={20}
          empty={filtered ? "No matches" : "No properties yet"}
          columns={[
            { key: "name", label: "Property", primary: true, render: (r) => { const t = r as unknown as T; return <div className="flex items-center gap-3"><span className="h-9 w-9 rounded-xl bg-[var(--color-fill)] grid place-items-center shrink-0"><Icon t={t.property_type} /></span><div className="min-w-0"><div className="font-semibold truncate">{t.name}</div><div className="text-xs text-steel truncate">{codeOf(t.id) ? <span className="num">{codeOf(t.id)}</span> : t.property_type}{boxes.find((b) => b.restaurant_id === t.id)?.runs_on_box ? " · on a Box" : ""}</div></div></div>; } },
            { key: "membership", label: "Membership", render: (r) => { const t = r as unknown as T; return <><Pill tone={tone(t.membership)}>{t.membership}</Pill><div className="text-xs text-steel mt-1 num">{t.membership === "trial" ? `${daysLeft(t.trial_ends_at)}d left` : t.membership_ends_at ? `${daysLeft(t.membership_ends_at)}d left` : ""}</div></>; } },
            { key: "sales_today", label: "Today", num: true, render: (r) => <span className="font-semibold">{formatINR(Number(r.sales_today))}</span> },
            { key: "sales_30d", label: "30 days", num: true, hideOnPhone: true, render: (r) => <span className="text-steel">{formatINR(Number(r.sales_30d))}</span> },
            { key: "open_orders", label: "Live", num: true, hideOnPhone: true, render: (r) => { const t = r as unknown as T; return <span className="text-steel">{t.open_orders} orders{t.rooms ? ` · ${t.occupied_rooms}/${t.rooms} rooms` : ""}</span>; } },
            { key: "users", label: "Users", num: true, hideOnPhone: true },
          ]}
          actions={(r) => rowActions(r as unknown as T)} />
        </div>
      </>) : (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_minmax(0,1fr)]">
          <div className="feather divide-y divide-line">
            {keys.length === 0 && <p className="p-6 text-sm text-steel">No keys issued yet.</p>}
            {keys.map((k) => (
              <div key={k.code} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="num font-semibold tracking-[0.15em]">{k.code}</span><Pill tone="gold">{k.plan}</Pill>
                <span className="text-steel flex-1 truncate">{k.restaurant_id ? `for ${nameOf(k.restaurant_id)}` : "any property"}</span>
                {k.redeemed_at ? <Pill tone="served">used · {nameOf(k.redeemed_by)}</Pill> : <button onClick={() => copyText(k.code)} className="text-steel hover:text-ink" aria-label="Copy"><Copy size={15} /></button>}
              </div>
            ))}
          </div>
          <div className="feather p-5"><div className="text-xs font-semibold uppercase tracking-wide text-steel mb-3">Audit log</div>
            <ul className="space-y-2 text-sm">{log.map((l) => <li key={l.id} className="flex gap-2"><span className="num text-xs text-steel w-24 shrink-0">{l.created_at.slice(5, 16).replace("T", " ")}</span><span><b>{l.action.replace("_", " ")}</b> {l.target ? nameOf(l.target) : ""} <span className="text-steel">{JSON.stringify(l.meta)}</span></span></li>)}</ul></div>
        </div>
      )}

      <Sheet open={sheet === "access" && !!sel} onClose={() => setSheet(null)} title={sel ? `Access · ${sel.name}` : ""} wide>
        {sel && <AccessPanel sel={sel} mods={mods} setMods={setMods} feats={feats} setFeats={setFeats} planRow={plans.find((p) => p.is_active && p.property_types.includes(sel.property_type)) ?? null} pending={pending} err={err}
          onSave={() => start(async () => {
            // modules and add-ons are two columns and two master-only calls; either refusal is shown, nothing closes on an error
            const [m, f] = await Promise.all([setModules(sel.id, mods), setFeatures(sel.id, feats)]);
            const bad = ("error" in m && m.error) || ("error" in f && f.error);
            if (bad) setErr(bad); else { setSheet(null); router.refresh(); }
          })}
          onCancel={() => setSheet(null)} access={access} />}
      </Sheet>
      <Sheet open={sheet === "tenant" && !!sel} onClose={() => { setSheet(null); setCreds(null); setDel(null); setDelText(""); setErr(null); }} title={sel?.name ?? ""}>
        {sel && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 text-sm"><div className="feather p-3"><div className="text-xs text-steel">Type</div><div className="font-semibold">{PROPERTY_LABEL[sel.property_type]}</div></div><div className="feather p-3"><div className="text-xs text-steel">Status</div><Pill tone={tone(sel.membership)}>{sel.membership}</Pill></div><div className="feather p-3"><div className="text-xs text-steel">30-day sales</div><div className="num font-semibold">{formatINR(Number(sel.sales_30d))}</div></div><div className="feather p-3"><div className="text-xs text-steel">Team</div><div className="num font-semibold">{sel.users} users</div></div></div>
            {/* 0185: which of the four website plans this property is on — it decides what its website can switch on */}
            {websitePlans.length > 0 && <WebsitePlanPick key={sel.id} restaurantId={sel.id} current={websiteSubs[sel.id] ?? "basic"} plans={websitePlans} />}
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-steel">Membership control</div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" disabled={pending} onClick={() => start(async () => { const r = await setMembership(sel.id, "trial", 7); if ("error" in r) setErr(r.error!); })}><Clock size={15} /> Extend trial +7d</Button>
                <Button variant="outline" disabled={pending} onClick={() => start(async () => { const r = await setMembership(sel.id, "active", 30); if ("error" in r) setErr(r.error!); })}><Play size={15} /> Activate 30d</Button>
                <Button variant="outline" disabled={pending} onClick={() => start(async () => { const r = await setMembership(sel.id, "active", 365); if ("error" in r) setErr(r.error!); })}><Play size={15} /> Activate 1 year</Button>
                {sel.membership === "suspended" ? <Button variant="outline" disabled={pending} onClick={() => start(async () => { await setMembership(sel.id, "active", null); })}>Unsuspend</Button>
                  : <Button variant="danger" disabled={pending} onClick={async () => { if (!(await ask({ title: `Suspend ${sel.name}?`, body: "Their team will be locked out immediately.", ok: "Suspend", tone: "danger", icon: "alert" }))) return; start(async () => { await setMembership(sel.id, "suspended", null); }); }}><Pause size={15} /> Suspend</Button>}
              </div>
              {(() => {
                // an outlet opened from another (0106): one tap gives it the same membership and end date as its chain's first outlet
                const head = chains.find((c) => c.id === sel.id)?.head; if (!head) return null;
                const first = tenants.find((t) => t.id === head);
                return <div className="feather p-3 flex flex-wrap items-center gap-x-3 gap-y-2" data-match-chain>
                  <div className="min-w-0 flex-1 text-sm">An outlet of <b>{first?.name ?? "another property"}</b>{first && <> — that one is <Pill tone={tone(first.membership)}>{first.membership}</Pill></>}</div>
                  <Button variant="outline" disabled={pending} onClick={() => start(async () => { const r = await matchChain(sel.id); if ("error" in r) setErr(r.error!); else { setErr(null); setSel({ ...sel, membership: r.result.membership as T["membership"] }); } })}>Match its chain</Button>
                </div>;
              })()}
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-steel">Issue a key</div>
              <div className="grid grid-cols-2 gap-2"><Button disabled={pending} onClick={() => start(async () => { const r = await issueKey("monthly", sel.id); if ("code" in r) setIssued(r.code!); else setErr(r.error!); })}>Monthly key</Button><Button disabled={pending} variant="ink" onClick={() => start(async () => { const r = await issueKey("yearly", sel.id); if ("code" in r) setIssued(r.code!); else setErr(r.error!); })}>Yearly key</Button></div>
              {issued && <div className="feather p-4 text-center"><div className="num text-2xl tracking-[0.2em] font-semibold">{issued}</div><button className="text-xs text-steel mt-1 underline" onClick={() => copyText(issued)}>Copy for owner</button></div>}
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-steel">Owner login</div>
              {creds ? (
                <div className="feather p-4 space-y-3">
                  <div><div className="text-[11px] uppercase tracking-wide text-steel">User ID</div><div className="num font-semibold break-all">{creds.email}</div></div>
                  <div><div className="text-[11px] uppercase tracking-wide text-steel">Temporary password</div><div className="num font-semibold">{creds.password}</div></div>
                  {/* one value per button — "Copy password" copies only the password (it used to copy "<id> / <password>",
                      which pasted whole into the sign-in Password box). "Copy both" is a separate, named choice. */}
                  <div className="flex flex-wrap gap-2">
                    <CopyBtn text={creds.password} label="Copy password" kind="password" />
                    <CopyBtn text={creds.email} label="Copy ID" kind="id" />
                    <CopyBtn text={`Login ID: ${creds.email}\nTemporary password: ${creds.password}`} label="Copy both" kind="both" />
                    <Button size="sm" variant="plain" onClick={() => setCreds(null)}>Hide</Button>
                  </div>
                  <p className="text-xs text-steel">Shown once</p>
                </div>
              ) : (
                <Button variant="outline" className="w-full" disabled={pending} onClick={() => start(async () => {
                  setErr(null);
                  const r = await resetPropertyPassword(sel.id);
                  if ("error" in r) setErr(r.error!); else setCreds({ title: "", email: r.login_email, password: r.temp_password });
                })}><KeyIcon size={15} /> New temporary password</Button>
              )}
              <Field label="Owner's real email" hint="For password resets">
                <input value={contact} onChange={(e) => setContact(e.target.value)} type="email" placeholder="priya@gmail.com" />
              </Field>
              <Button size="sm" variant="outline" disabled={pending || !contact.trim()} onClick={() => start(async () => {
                setErr(null);
                const r = await setContactEmail(sel.id, contact);
                if ("error" in r) setErr(r.error!); else { setContact(""); setErr(null); router.refresh(); }
              })}>Save this address</Button>
            </div>
            <div className="space-y-2 pt-1 border-t border-line">
              <div className="text-xs font-semibold uppercase tracking-wide text-chili">Danger zone</div>
              <Button variant="danger" className="w-full" disabled={pending} onClick={() => {
                setErr(null); setDelText(""); setDel(null); setSheet("delete");
                start(async () => { const p = await deletePreview(sel.id); if ("error" in p) setErr(p.error!); else setDel({ ...(p as DeletePreview), id: sel.id }); });
              }}><Trash2 size={15} /> Delete this property…</Button>
            </div>
            {err && <p className="text-sm text-chili">{err}</p>}
          </div>
        )}
      </Sheet>

      <Sheet open={sheet === "detail" && !!sel} onClose={() => { setSheet(null); setDetail(null); setErr(null); }} title={sel ? `${sel.name} · full record` : "Details"} wide>
        {err && <p className="text-sm text-chili mb-3">{err}</p>}
        {detail && sel ? <PropertyDetailView detail={detail} restaurantId={sel.id}
          onRefresh={() => { if (!sel) return; start(async () => { const r = await propertyDetail(sel.id); if (!("error" in r)) setDetail(r.detail); }); }} />
          : !err && <p className="text-sm text-steel">Loading the record…</p>}
      </Sheet>

      {/* One confirmation, reached either from the Delete button on the row or from Manage.
          The name has to be typed back: this wipes trading history, invoices and tax filings, and
          a mis-aimed click should not be able to do that. */}
      <Sheet open={sheet === "delete" && (!!sel || !!delDone)} onClose={() => { setSheet(null); setDel(null); setDelText(""); setErr(null); setDelDone(null); }} title={delDone ? "Deleted, backup kept" : sel ? `Delete ${sel.name}?` : "Delete"}>
        {delDone && (
          <div className="space-y-4" data-delete-done>
            <p className="text-sm"><b>{delDone.name}</b> is gone — its data and logins. Before it went, a backup was kept:</p>
            <div className="feather p-4 space-y-1 text-sm">
              <div className="text-xs font-semibold uppercase tracking-wide text-steel">File Manager → Deleted properties</div>
              <div className="font-semibold break-words" data-delete-folder>{delDone.backup.folder}</div>
              <div className="text-steel"><span className="num">{delDone.backup.tables}</span> tables · <span className="num">{delDone.backup.rows.toLocaleString("en-IN")}</span> rows · <span className="num">{delDone.backup.files}</span> stored file{delDone.backup.files === 1 ? "" : "s"} · <span className="num">{(delDone.backup.bytes / 1048576).toFixed(2)}</span> MB{delDone.backup.skipped ? ` · ${delDone.backup.skipped} file${delDone.backup.skipped === 1 ? "" : "s"} skipped` : ""}</div>
              <div className="text-steel">The same file is in Data → Backups as “Before delete”, where Restore can bring the rows back.</div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link href="/admin/files" className="btn btn-gray !h-12 inline-flex items-center justify-center gap-2">Open File Manager</Link>
              <Button onClick={() => { setSheet(null); setDelDone(null); }}>Done</Button>
            </div>
          </div>
        )}
        {sel && !delDone && (
          <div className="space-y-4">
            <p className="text-sm">Deletes <b>{sel.name}</b>, its data and logins. <b>Cannot be undone.</b></p>
            <p className="text-sm text-steel">First, a backup of every row and its stored files is kept in <b>File Manager → Deleted properties</b> (and listed in Data → Backups). If that backup cannot be made, nothing is deleted.</p>
            {!del ? <p className="text-sm text-steel">Counting…</p> : (<>
              <div className="feather p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-steel mb-2">What goes with it</div>
                <ul className="text-sm grid grid-cols-2 gap-x-4 gap-y-1">
                  {([["login", del.logins], ["menu item", del.menu_items], ["order", del.orders], ["bill", del.bills],
                     ["invoice", del.invoices], ["booking", del.bookings], ["guest", del.guests], ["room", del.rooms],
                     ["staff record", del.staff], ["tax document", del.tax_docs], ["tax filing", del.tax_filings],
                     ["sealed month", del.sealed_months]] as const).map(([label, n]) => (
                    <li key={label} className={n > 0 ? "" : "text-steel"}>
                      <span className="num font-semibold">{n}</span> {label}{n === 1 ? "" : "s"}
                    </li>
                  ))}
                </ul>
              </div>
              <Field label={`Type “${del.name}” to confirm`}>
                <input value={delText} onChange={(e) => setDelText(e.target.value)} placeholder={del.name} autoFocus autoComplete="off" />
              </Field>
            </>)}
            {err && <p className="text-sm text-chili">{err}</p>}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => { setSheet(null); setDel(null); setDelText(""); }}>Keep it</Button>
              <Button variant="danger" disabled={pending || !del || delText.trim().toLowerCase() !== del.name.trim().toLowerCase()}
                onClick={() => start(async () => {
                  setErr(null);
                  const r = await deleteProperty(sel.id, delText);
                  if ("error" in r) setErr(r.error!);
                  else { setDel(null); setDelText(""); setSel(null); setDelDone(r); router.refresh(); }
                })}><Trash2 size={15} /> Back up, then delete</Button>
            </div>
          </div>
        )}
      </Sheet>
      <Sheet open={sheet === "estate"} onClose={() => setSheet(null)} title="Load the sample estate" wide>
        {pending && <Waiting expect={60} line="Building sample estate" className="mb-4" />}
        <div className="space-y-4">
          {!estate ? (<>
            <p className="text-sm text-steel"><b>2 restaurants, 2 hotels, 2 resorts</b> · 60 days</p>
            <p className="text-xs text-steel">About a minute · safe to re-run</p>
            {err && <p className="text-sm text-chili">{err}</p>}
            <Button className="w-full" disabled={pending} onClick={() => start(async () => { const r = await installEstate(); if ("error" in r) setErr(r.error!); else setEstate(r.properties!); })}>{pending ? "Building…" : "Load the sample estate"}</Button>
          </>) : (<>
            <p className="text-sm text-mint font-semibold">Copy logins — shown once</p>
            <div className="feather overflow-hidden"><div className="table-wrap"><table className="w-full text-sm"><thead><tr><th className="text-left px-3 py-2">Property</th><th className="text-left px-3 py-2">Type</th><th className="text-left px-3 py-2">Email</th><th className="text-left px-3 py-2">Password</th></tr></thead>
              <tbody>{estate.map((p) => <tr key={p.email} className="border-t border-line"><td className="px-3 py-2 font-semibold">{p.name}</td><td className="px-3 py-2 capitalize text-steel">{p.type}</td><td className="px-3 py-2 num">{p.email}</td><td className="px-3 py-2 num">{p.password ?? <span className="text-steel">unchanged</span>}</td></tr>)}</tbody></table></div></div>
            <Button variant="outline" className="w-full" onClick={() => { copyText(estate.map((p) => `${p.name} (${p.type}) — ${p.email} / ${p.password ?? "(password unchanged)"}`).join("\n")); }}>Copy all logins</Button>
            <p className="text-xs text-steel">Remove before going live</p>
            <Button className="w-full" onClick={() => { setEstate(null); setSheet(null); }}>Done</Button>
          </>)}
        </div>
      </Sheet>
      <Sheet open={sheet === "new"} onClose={() => { setSheet(null); setCreds(null); }} title={creds ? "Owner's login" : "Create a property"}>
        <div className="space-y-4">
          {creds ? (<>
            <p className="text-sm text-steel">{creds.title} Password shown <b>once</b>.</p>
            <div className="feather p-4 space-y-3">
              {creds.code && <div><div className="text-[11px] uppercase tracking-wide text-steel">DineFlow code</div><div className="num text-lg font-semibold break-all">{creds.code}</div></div>}
              <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><div className="text-[11px] uppercase tracking-wide text-steel">User ID</div><div className="num text-lg font-semibold break-all">{creds.email}</div></div><CopyBtn text={creds.email} label="Copy ID" kind="id" /></div>
              <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><div className="text-[11px] uppercase tracking-wide text-steel">Temporary password</div><div className="num text-lg font-semibold break-all">{creds.password}</div></div><CopyBtn text={creds.password} label="Copy password" kind="password" /></div>
            </div>
            {/* everything in one message, for sending to the owner — a separate, named choice; the buttons above copy one value each */}
            <Button variant="outline" className="w-full" data-copy-both onClick={() => copyText([creds.code && `DineFlow code: ${creds.code}`, `User ID: ${creds.email}`, `Temporary password: ${creds.password}`].filter(Boolean).join("\n"))}><Copy size={15} /> Copy all (code, ID and password)</Button>
            <p className="text-xs text-steel">Changed at first sign-in</p>
            <Button className="w-full" onClick={() => { setCreds(null); setSheet(null); router.push("/dashboard"); }}>Done, open the property</Button>
          </>) : (<>
            <Field label="Property name"><input value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} placeholder="Kanyakumari Bay Resort" autoFocus /></Field>
            <Field label="Type"><div className="grid grid-cols-3 gap-2">
              {([["restaurant", "Restaurant", UC], ["hotel", "Hotel", B2], ["resort", "Resort", PT]] as const).map(([v, l, I]) => (
                <button key={v} type="button" onClick={() => setNp({ ...np, type: v })} className={cn("feather feather-lift flex flex-col items-center gap-1.5 py-3 text-xs font-semibold", np.type === v && "!border-saffron shadow-glow")}><I size={18} />{l}</button>
              ))}
            </div></Field>
            <Field label="Owner's name" hint="Optional · shown on bill"><input value={np.owner} onChange={(e) => setNp({ ...np, owner: e.target.value })} placeholder="Priya Kumar" /></Field>
            <LoginIdField value={np.email} onChange={(v) => setNp({ ...np, email: v })} name={np.name} type={np.type} ownerName={np.owner} />
            {/* 0195: the owner's real email is proved by an emailed code before the property can be created */}
            <OwnerEmailVerify email={np.contact} onEmail={(v) => setNp({ ...np, contact: v })} propertyName={np.name} verified={ownerOk} onVerified={setOwnerOk} />
            {/* 0196: the owner's phone — required, and never one another DineFlow account already has */}
            <PhoneField label="Owner's phone *" hint="10 digits · must not belong to another account" value={np.phone} required
              onValue={(v) => setNp({ ...np, phone: v })} check={(ph) => contactAvailable(null, ph)} onTaken={setPhoneTaken} />
            {/* sample data toggle — a proper switch instead of a bare checkbox */}
            <button type="button" onClick={() => setNp({ ...np, demo: !np.demo })}
              className={cn("w-full rounded-2xl border p-4 text-left transition-colors",
                np.demo ? "border-[var(--color-tint)] bg-[var(--color-green-2)]" : "border-[var(--color-separator)] hover:border-[var(--color-label-3)]")}>
              <div className="flex items-start gap-3">
                <span className={cn("mt-0.5 shrink-0 h-5 w-9 rounded-full transition-colors relative",
                  np.demo ? "bg-[var(--color-tint)]" : "bg-[var(--color-fill-2)]")}>
                  <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform",
                    np.demo ? "translate-x-4" : "translate-x-0.5")} />
                </span>
                <div className="min-w-0">
                  <div className={cn("text-sm font-semibold", np.demo && "text-[var(--color-tint)]")}>Add sample data</div>
                  <div className="text-xs text-steel mt-0.5 leading-relaxed">Menu, rooms, staff, printers</div>
                </div>
              </div>
            </button>
            {err && <p className="text-sm text-chili">{err}</p>}
            <Button className="w-full" data-create-property disabled={pending || !np.name || !ownerVerified || !isMobile(np.phone) || phoneTaken || !!loginAddressProblem(np.email)} onClick={() => start(async () => {
              if (!ownerOk || !ownerVerified) return;
              setErr(null);
              const r = await createProperty(np.name, np.type, np.demo, np.email, np.owner, np.contact, ownerOk.id, np.phone);
              if ("error" in r) setErr(r.error!);
              else { setCreds({ title: `${np.name} is ready.`, email: r.login_email, password: r.temp_password, code: r.code }); setNp({ name: "", type: "resort", demo: false, email: "", owner: "", contact: "", phone: "" }); setOwnerOk(null); setPhoneTaken(false); }
            })}>Create property and login</Button>
            {(!ownerVerified || !isMobile(np.phone)) && np.name && <p className="text-xs text-steel text-center -mt-1" data-create-blocked>{!ownerVerified ? "Verify the owner's email to create the property" : "Enter the owner's phone to create the property"}</p>}
          </>)}
        </div>
      </Sheet>
      <Sheet open={sheet === "password"} onClose={() => setSheet(null)} title="Change the master password">
        <div className="space-y-4">
          {/* never print the password the login shipped with: it is in the repository, so on screen it only helps whoever is looking */}
          <p className="text-sm text-steel">10+ characters, never reused</p>
          <input type="password" autoComplete="new-password" placeholder="New password (10+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} />
          {err && <p className="text-sm text-chili">{err}</p>}
          <Button className="w-full" disabled={pending || pw.length < 10} onClick={() => start(async () => { const r = await setMasterPassword(pw); if ("error" in r) setErr(r.error!); else { setPw(""); setSheet(null); alert("Password changed"); } })}>Save new password</Button>
        </div>
      </Sheet>
      <Sheet open={sheet === "key"} onClose={() => setSheet(null)} title="Issue membership key">
        <div className="space-y-4">
          <p className="text-sm text-steel">Works for any property</p>
          <div className="grid grid-cols-2 gap-2"><Button disabled={pending} onClick={() => start(async () => { const r = await issueKey("monthly", null); if ("code" in r) setIssued(r.code!); else setErr(r.error!); })}>Monthly · 30 days</Button><Button disabled={pending} variant="ink" onClick={() => start(async () => { const r = await issueKey("yearly", null); if ("code" in r) setIssued(r.code!); else setErr(r.error!); })}>Yearly · 365 days</Button></div>
          {issued && <div className="feather p-4 text-center"><div className="num text-2xl tracking-[0.2em] font-semibold">{issued}</div><button className="text-xs text-steel mt-1 underline" onClick={() => copyText(issued)}>Copy</button></div>}
          {err && <p className="text-sm text-chili">{err}</p>}
        </div>
      </Sheet>
    </div>
  );
  function setSheet(v: "tenant" | "key" | "password" | "new" | "estate" | "access" | "delete" | "detail" | null) { setSheetState(v); }
  /** open the full-record dialog for a property */
  function openDetail(t: T) {
    setSel(t); setErr(null); setDetail(null); setSheet("detail");
    start(async () => { const r = await propertyDetail(t.id); if ("error" in r) setErr(r.error!); else setDetail(r.detail); });
  }
}

/* ── Access panel: plan presets + per-module toggles, then the add-ons (0175) ──────────────────────── */
function AccessPanel({ sel, mods, setMods, feats, setFeats, planRow, pending, err, onSave, onCancel }: {
  sel: T; mods: string[] | null; setMods: (v: string[] | null) => void;
  feats: string[] | null; setFeats: (v: string[] | null) => void; planRow: PlanLite | null;
  pending: boolean; err: string | null; onSave: () => void; onCancel: () => void;
  access: { id: string; enabled_modules: string[] | null; enabled_features?: string[] | null }[];
}) {
  const [plan, setPlan] = useState<PlanPreset | "custom">(mods === null ? "all" : "custom");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const allowedByType = MODULES_BY_TYPE[sel.property_type];
  const all = mods === null;
  const on = (k: string) => all || (mods ?? []).includes(k) || (ALWAYS_ON as readonly string[]).includes(k);
  const count = all ? allowedByType.length : (mods ?? []).filter((k) => allowedByType.includes(k)).length + ALWAYS_ON.length;

  const toggle = (k: string) => {
    const base = all ? allowedByType.filter((x) => !(ALWAYS_ON as readonly string[]).includes(x)) : (mods ?? []);
    setMods(base.includes(k) ? base.filter((x) => x !== k) : [...base, k]);
    setPlan("custom");
  };

  const applyPlan = (p: PlanPreset) => {
    setPlan(p);
    if (p === "all" || p === "advanced") { setMods(null); return; }
    const preset = PLAN_PRESETS.find((x) => x.key === p);
    if (preset) setMods(preset.modules.filter((m) => allowedByType.includes(m)));
  };

  // filter modules by property type context
  const visibleGroups = MODULE_GROUPS.map((g) => {
    let keys = g.keys.filter((k) => allowedByType.includes(k.key));
    if (typeFilter === "restaurant") keys = keys.filter((k) => MODULES_BY_TYPE.restaurant.includes(k.key));
    else if (typeFilter === "hotel") keys = keys.filter((k) => MODULES_BY_TYPE.hotel.includes(k.key));
    else if (typeFilter === "resort") keys = keys.filter((k) => MODULES_BY_TYPE.resort.includes(k.key));
    return { ...g, keys };
  }).filter((g) => g.keys.length > 0);

  return (
    <div className="space-y-5">
      {/* plan presets */}
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-steel mb-3">Plan</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {PLAN_PRESETS.map((p) => (
            <button key={p.key} type="button" onClick={() => applyPlan(p.key)}
              className={cn("rounded-2xl border p-3 text-left transition-all",
                plan === p.key
                  ? "border-[var(--color-tint)] bg-[var(--color-green-2)] shadow-[0_0_0_1px_var(--color-tint)]"
                  : "border-[var(--color-separator)] hover:border-[var(--color-label-3)]")}>
              <div className="flex items-center gap-2">
                <span className={cn("h-4 w-4 rounded-full border-2 grid place-items-center shrink-0 transition-colors",
                  plan === p.key ? "border-[var(--color-tint)]" : "border-[var(--color-label-3)]")}>
                  {plan === p.key && <span className="h-2 w-2 rounded-full bg-[var(--color-tint)]" />}
                </span>
                <span className={cn("text-sm font-semibold", plan === p.key && "text-[var(--color-tint)]")}>{p.label}</span>
              </div>
              <div className="text-[11px] text-steel mt-1.5 leading-snug">{p.hint}</div>
            </button>
          ))}
        </div>
      </div>

      {/* type filter + count */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex gap-1 p-1 bg-[var(--color-fill)] rounded-xl">
          {PROPERTY_FILTERS.map((f) => (
            <button key={f.key} onClick={() => setTypeFilter(f.key)}
              className={cn("h-7 px-3 rounded-lg text-xs font-semibold transition-colors",
                typeFilter === f.key ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "text-steel hover:text-[var(--color-label)]")}>
              {f.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-steel ml-auto num">{count} of {allowedByType.length} on</span>
      </div>

      <p className="text-xs text-steel"><b>Dashboard</b> and <b>Settings</b> always on</p>

      {/* module toggles */}
      {visibleGroups.map((g) => (
        <div key={g.title}>
          <div className="text-xs font-semibold uppercase tracking-wide text-steel mb-2">{g.title}</div>
          <div className="rounded-2xl border border-[var(--color-separator)] divide-y divide-[var(--color-separator)]">
            {g.keys.map((k) => {
              const isOn = on(k.key);
              const locked = (ALWAYS_ON as readonly string[]).includes(k.key);
              return (
                <button key={k.key} type="button" disabled={locked}
                  onClick={() => !locked && toggle(k.key)}
                  className={cn("w-full flex items-center gap-3 px-4 py-3 text-left transition-colors",
                    !locked && "hover:bg-[var(--color-fill)]/50 cursor-pointer",
                    locked && "opacity-60 cursor-default")}>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium">{k.label}</div>
                    <div className="text-xs text-steel mt-0.5">{k.hint}</div>
                  </div>
                  <span className={cn("shrink-0 h-6 w-11 rounded-full relative transition-colors",
                    isOn ? "bg-[var(--color-tint)]" : "bg-[var(--color-fill-2)]")}>
                    <span className={cn("absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform",
                      isOn ? "translate-x-[22px]" : "translate-x-1")} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {/* the add-ons (0175): the property's own list, or its plan's */}
      <AddonsPanel type={sel.property_type} feats={feats} setFeats={setFeats} plan={planRow} />

      {/* actions */}
      {err && <p className="text-sm text-chili">{err}</p>}
      <div className="flex gap-2 sticky bottom-0 py-3 bg-[var(--color-bg-2)]">
        <Button className="flex-1" disabled={pending} onClick={onSave}>Save access</Button>
        <Button variant="gray" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

/* ── Add-ons (0175): everything the 2026-11-09 review called unwanted, each a switch ─────────────────────────────────────
   "Follow plan" is NULL in restaurants.enabled_features: the property gets its plan's list (or the defaults) and picks up
   new add-ons as they are added. "Custom" saves an explicit list for this property alone. The rows are the same toggles
   as the modules above, under the groups features.ts names; a sensitive one (ID card reading) says so. */
function AddonsPanel({ type, feats, setFeats, plan }: { type: PropertyType; feats: string[] | null; setFeats: (v: string[] | null) => void; plan: PlanLite | null }) {
  const all = featuresForType(type);
  const planList = featuresFor(type, null, plan?.features ?? null);   // what following the plan gives this kind of property
  const follow = feats === null;
  const current = follow ? planList : feats;
  const on = (k: string) => current.includes(k);
  const toggle = (k: string) => setFeats(current.includes(k) ? current.filter((x) => x !== k) : [...current, k]);
  const groups = FEATURE_GROUPS.map((g) => ({ title: g, items: all.filter((f) => f.group === g) })).filter((g) => g.items.length);
  const planName = plan ? plan.label : "the defaults";
  return (
    <div className="space-y-4 pt-2 border-t border-[var(--color-separator)]" data-addons>
      <div className="flex items-center gap-3 flex-wrap">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-steel">Add-ons</div>
          <div className="text-xs text-steel mt-0.5">{follow ? `Following ${planName}${plan && !plan.features ? " (the defaults)" : ""}` : "This property's own list"}</div>
        </div>
        <div className="flex gap-1 p-1 bg-[var(--color-fill)] rounded-xl ml-auto">
          <button type="button" onClick={() => setFeats(null)} data-addons-follow
            className={cn("h-7 px-3 rounded-lg text-xs font-semibold transition-colors", follow ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "text-steel hover:text-[var(--color-label)]")}>Follow plan</button>
          <button type="button" onClick={() => { if (follow) setFeats(planList); }} data-addons-custom
            className={cn("h-7 px-3 rounded-lg text-xs font-semibold transition-colors", !follow ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "text-steel hover:text-[var(--color-label)]")}>Custom</button>
        </div>
        <span className="text-xs text-steel num w-full sm:w-auto sm:ml-2">{current.filter((k) => all.some((f) => f.key === k)).length} of {all.length} on</span>
      </div>
      {groups.map((g) => (
        <div key={g.title}>
          <div className="text-xs font-semibold uppercase tracking-wide text-steel mb-2">{g.title}</div>
          <div className="rounded-2xl border border-[var(--color-separator)] divide-y divide-[var(--color-separator)]">
            {g.items.map((f) => {
              const isOn = on(f.key);
              return (
                <button key={f.key} type="button" onClick={() => toggle(f.key)} data-addon={f.key} aria-pressed={isOn}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--color-fill)]/50 cursor-pointer min-h-11">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium flex items-center gap-2 flex-wrap">{f.label}{f.sensitive && <Pill tone="gold">Personal data</Pill>}{f.kind === "screen" && <span className="text-[11px] text-steel font-normal">screen</span>}</div>
                    <div className="text-xs text-steel mt-0.5">{f.hint}</div>
                  </div>
                  <span className={cn("shrink-0 h-6 w-11 rounded-full relative transition-colors", isOn ? "bg-[var(--color-tint)]" : "bg-[var(--color-fill-2)]")}>
                    <span className={cn("absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform", isOn ? "translate-x-[22px]" : "translate-x-1")} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
