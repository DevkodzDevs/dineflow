"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { ArrowDown, ChevronLeft, BellRing, Check, CheckCheck, Clock, Crown, Megaphone, MessageCircle, RotateCw, Search, SendHorizontal, Trash2, Users, X } from "lucide-react";
import { ROLE_LABEL, type Role } from "@dineflow/shared";
import { Button, Sheet, ask, cn, useToast } from "@/components/ui";
import { getClient } from "@/lib/supabase/lazy";
import { fmtDate, fmtTime, todayIST } from "@/lib/format";
import { liveFilter } from "@/lib/liveScope";
import { useLiveScope } from "@/components/shell/LiveScope";
import { useNotify } from "@/components/shell/Notifier";
import { hueOf } from "@/app/(app)/me/MeClient";
import { isTopThree, preview, setChatUnread, setOpenChat } from "@/lib/chat";
import { pushEvent } from "@/lib/pushClient";

/* ── the data chat_board() answers (0213) ──────────────────────────────────────────────────────────────────────────── */
export type Person = {
  id: string; name: string; role: string; position_title: string | null; avatar_tone: string | null; rank: number;
  last_body: string | null; last_at: string | null; last_mine: boolean | null; last_read: string | null; unread: number;
};
export type Announcement = {
  id: string; author_id: string | null; author_name: string; author_role: string; body: string; created_at: string; seen: boolean; seen_n: number;
};
export type Board = { me: { id: string; rank: number }; people: Person[]; audience: number; announcements: Announcement[] };
type Msg = { id: string; from_id: string; to_id: string; body: string; created_at: string; read_at: string | null; client_id: string | null; state?: "sending" | "failed" };
type Reader = { id: string; name: string; role: string; read_at: string | null };

const PAGE = 60;
const NEWS = "news";
const dayOf = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
const yesterday = () => new Date(Date.now() + 5.5 * 3600e3 - 864e5).toISOString().slice(0, 10);
const dayLabel = (iso: string) => { const d = dayOf(iso); return d === todayIST() ? "Today" : d === yesterday() ? "Yesterday" : fmtDate(iso); };
const when = (iso: string | null) => (!iso ? "" : dayOf(iso) === todayIST() ? fmtTime(iso) : dayOf(iso) === yesterday() ? "Yesterday" : fmtDate(iso));
const roleName = (r: string) => ROLE_LABEL[r as Role] ?? r;
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
const COLS = "id, from_id, to_id, body, created_at, read_at, client_id";

/* Each person their own colour, the same on every device: the one they chose in My profile, else one picked from their name. */
const HUES = ["var(--color-blue)", "var(--color-violet)", "var(--color-cyan)", "var(--color-green)", "var(--color-orange)", "var(--color-red)"];
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
const hueFor = (name: string, tone: string | null) => (tone ? hueOf(tone, null) : HUES[hash(name) % HUES.length]);

/** A person's circle — their colour, their initials, and a small crown for the top three (who can announce). */
function Avatar({ name, tone, size = 48, top = false }: { name: string; tone: string | null; size?: number; top?: boolean }) {
  const hue = hueFor(name, tone);
  return (
    <span aria-hidden className="relative shrink-0 rounded-full grid place-items-center font-semibold tracking-tight"
      style={{ width: size, height: size, fontSize: size * 0.36, background: `color-mix(in srgb, ${hue} 24%, var(--color-bg-2))`, color: hue,
        boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${hue} 30%, transparent)` }}>
      {initials(name)}
      {/* the crown keeps to the circle's size: 18 px on a 40+ circle, 14 px on a small one (it covered the initials at 30) */}
      {top && <span className={cn("absolute -bottom-0.5 -right-0.5 rounded-full grid place-items-center bg-[var(--color-orange)] text-[var(--color-on-label)] ring-2 ring-[var(--color-bg)]", size >= 40 ? "h-[18px] w-[18px]" : "h-[14px] w-[14px]")} data-avatar-crown><Crown size={size >= 40 ? 10 : 8} strokeWidth={2.6} /></span>}
    </span>
  );
}

/* A conversation on a phone (below md) is a screen of its own, like a messaging app: the pane leaves the page and covers
   it — the top bar, the tab bar and the Assist button stay under it — sized to the visible part of the screen, so the
   message box rides above the keyboard (visualViewport). The page behind does not scroll; pull-to-refresh is off in it. */
const PANE = "card h-full flex flex-col min-h-0 overflow-hidden !p-0 max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:z-[60] max-md:h-[100dvh] max-md:!rounded-none max-md:!border-0 max-md:!shadow-none max-md:!bg-[var(--color-bg)]";
function useFullScreenOnPhone(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const mq = matchMedia("(max-width: 767.98px)"); const vv = window.visualViewport; const html = document.documentElement;
    const fit = () => {
      if (!mq.matches) { el.style.height = ""; el.style.top = ""; html.style.overflow = ""; return; }
      el.style.height = `${Math.round(vv?.height ?? window.innerHeight)}px`; el.style.top = `${Math.round(vv?.offsetTop ?? 0)}px`; html.style.overflow = "hidden";
    };
    fit();
    vv?.addEventListener("resize", fit); vv?.addEventListener("scroll", fit); mq.addEventListener("change", fit);
    return () => { vv?.removeEventListener("resize", fit); vv?.removeEventListener("scroll", fit); mq.removeEventListener("change", fit); html.style.overflow = ""; };
  }, [ref]);
}
/* The spacing system (2026-12-02, the owner: "perfect alignment, spacing and placing"): every edge 16 px in (G), every head
   row 64 px (the list's search row and a conversation's header meet on one line in the two panes), every row's circle 48 px
   with its words 12 px after it, gaps of 4 / 8 / 12. Below lg the back key takes the head's first 44 px, its circle 12 px in. */
const G = "px-4";
const HEAD = "flex items-center gap-3 h-16 shrink-0 pl-4 pr-4 max-lg:pl-2 border-b border-[var(--color-separator)] max-md:h-[calc(64px+env(safe-area-inset-top))] max-md:pt-[env(safe-area-inset-top)] max-md:bg-[color-mix(in_srgb,var(--color-bg-2)_70%,var(--color-bg))]";
/** Back to the list (2026-12-02, the owner: "make it compact"): a round arrow, no word — a 36 px circle in a 44 px tap — and,
 *  like a phone's messaging app, how many messages wait in the other chats (and unseen announcements) on its shoulder. */
function ListKey({ onBack, waiting = 0 }: { onBack: () => void; waiting?: number }) {
  const label = waiting ? `All chats — ${waiting} waiting` : "All chats";
  return (
    <button type="button" onClick={onBack} aria-label={label} title={label} className="group/lk lg:hidden relative h-11 w-11 -mr-1 shrink-0 grid place-items-center rounded-full" data-chat-list-key>
      <span className="h-9 w-9 rounded-full grid place-items-center bg-[var(--color-fill)] text-[var(--color-label)] transition group-hover/lk:bg-[var(--color-fill-2)] group-active/lk:scale-90">
        <ChevronLeft size={21} strokeWidth={2.5} className="-translate-x-px" aria-hidden />
      </span>
      {waiting > 0 && <span className="absolute top-0 -right-0.5 num h-[18px] min-w-[18px] px-1 rounded-full bg-[var(--color-tint)] text-[var(--color-on-tint)] text-[10.5px] font-bold leading-none grid place-items-center ring-2 ring-[var(--color-bg)]" data-chat-list-key-count>{waiting > 99 ? "99+" : waiting}</span>}
    </button>
  );
}

/** One-tap answers for a busy floor (2026-12-02, the phone's design pass): tap one and it is sent. */
const QUICK = ["OK 👍", "Coming", "On my way", "Done ✅", "Call me", "Thank you 🙏"];

/** The role under a name — the top three in the announcement's tint, so a glance shows who can announce. */
function RoleTag({ role, title }: { role: string; title?: string | null }) {
  const top = isTopThree(role);
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11.5px] font-semibold truncate", top ? "text-[var(--color-orange)]" : "text-[var(--color-label-2)]")} data-top-three={top || undefined}>
      {title || roleName(role)}
    </span>
  );
}

export function ChatClient({ board, error, me, role, place = "", myName = "" }: { board: Board | null; error: string | null; me: string; role: string; place?: string; myName?: string }) {
  const toast = useToast();
  const notify = useNotify();
  const rid = useLiveScope();
  const canAnnounce = isTopThree(role);
  const [people, setPeople] = useState<Person[]>(board?.people ?? []);
  const [news, setNews] = useState<Announcement[]>(board?.announcements ?? []);
  const audience = board?.audience ?? people.length;
  /* The open conversation is the address's `?with=` (a person's id, or "news"): a reload, the bell's link and the phone's
     own Back all agree with the screen. The top bar's Back stays the only Back (back.test.ts). */
  const sp = useSearchParams();
  const want = sp.get("with");
  const openId = want === NEWS || (want && people.some((p) => p.id === want)) ? want : null;
  /* what was new when the announcements were opened — still marked NEW for this visit after they are counted as seen */
  const [freshNews, setFreshNews] = useState<Set<string>>(new Set());
  const [threads, setThreads] = useState<Record<string, Msg[]>>({});
  const [more, setMore] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const live = useRef({ openId, people });
  live.current = { openId, people };

  const unseenNews = news.filter((a) => !a.seen).length;
  const person = openId && openId !== NEWS ? people.find((p) => p.id === openId) ?? null : null;

  /* Choosing changes the address without a server render (Next keeps useSearchParams in step with the history calls). On a
     phone or a tablet, opening a conversation from the list is a step of its own — the phone's back gesture closes it and
     shows the list again; on a wide screen, where both panes show, a choice replaces the last. */
  const pushed = useRef(false);
  const choose = useCallback((id: string | null) => {
    const u = new URL(window.location.href);
    if (id) u.searchParams.set("with", id); else u.searchParams.delete("with");
    if (!id && pushed.current) { pushed.current = false; window.history.back(); return; }
    const narrow = !matchMedia("(min-width: 1024px)").matches;
    if (id && narrow && !live.current.openId) { window.history.pushState(null, "", u.toString()); pushed.current = true; }
    else window.history.replaceState(null, "", u.toString());
  }, []);
  useEffect(() => { const pop = () => { pushed.current = false; }; window.addEventListener("popstate", pop); return () => window.removeEventListener("popstate", pop); }, []);
  useEffect(() => { setOpenChat(openId); return () => setOpenChat(null); }, [openId]);

  /* the count in the top bar and the menu: this screen knows it exactly */
  useEffect(() => {
    setChatUnread({ dm: people.reduce((n, p) => n + p.unread, 0), announce: news.filter((a) => !a.seen && a.author_id !== me).length });
  }, [people, news, me]);

  /* ── reading ─────────────────────────────────────────────────────────────────────────────────────────────────────── */
  const reloadBoard = useCallback(async () => {
    try {
      const c = await getClient(); const { data } = await c.rpc("chat_board");
      if (!data) return;
      const b = data as Board; setPeople(b.people); setNews(b.announcements);
    } catch { /* offline: the next return to the front */ }
  }, []);

  const markRead = useCallback(async (peer: string) => {
    setPeople((ps) => ps.map((p) => (p.id === peer && p.unread ? { ...p, unread: 0 } : p)));
    try { const c = await getClient(); await c.rpc("chat_read", { p_peer: peer }); } catch { /* the next open marks them */ }
  }, []);

  const loadThread = useCallback(async (peer: string, before?: string) => {
    const c = await getClient();
    let qy = c.from("chat_messages").select(COLS)
      .or(`and(from_id.eq.${me},to_id.eq.${peer}),and(from_id.eq.${peer},to_id.eq.${me})`)
      .order("created_at", { ascending: false }).limit(PAGE);
    if (before) qy = qy.lt("created_at", before);
    const { data, error: e } = await qy;
    if (e) { toast(e.message, "err"); return; }
    const got = ((data ?? []) as Msg[]).reverse();
    setMore((m) => ({ ...m, [peer]: got.length === PAGE }));
    setThreads((t) => {
      if (!before) { const pending = (t[peer] ?? []).filter((m) => m.state); return { ...t, [peer]: [...got, ...pending.filter((p) => !got.some((g) => g.client_id && g.client_id === p.client_id))] }; }
      return { ...t, [peer]: [...got, ...(t[peer] ?? [])] };
    });
  }, [me, toast]);

  /* opening a conversation: read it (the first time, or again after the app was away) and mark what came in as read */
  useEffect(() => {
    if (!openId || openId === NEWS) return;
    let on = true;
    setLoading(!threads[openId]);
    void loadThread(openId).finally(() => { if (on) setLoading(false); });
    void markRead(openId);
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened person; `threads` is only the cache
  }, [openId, loadThread, markRead]);

  /* opening the announcements: what was unseen is counted as seen now, and stays marked NEW until the next visit */
  useEffect(() => {
    if (openId !== NEWS) return;
    const ids = news.filter((a) => !a.seen).map((a) => a.id);
    if (!ids.length) return;
    setFreshNews((f) => new Set([...f, ...ids]));
    setNews((ns) => ns.map((a) => (ids.includes(a.id) ? { ...a, seen: true } : a)));
    void getClient().then((c) => c.rpc("chat_announce_seen", { p_ids: ids })).catch(() => {});
  }, [openId, news]);

  /* ── live: messages to me, my own from another device, "seen" on mine, new announcements ──────────────────────────── */
  useEffect(() => {
    let sb: SupabaseClient | null = null, ch: RealtimeChannel | null = null, gone = false;
    const upsert = (m: Msg) => {
      const peer = m.from_id === me ? m.to_id : m.from_id;
      setThreads((t) => {
        const list = t[peer]; if (!list) return t;
        const i = list.findIndex((x) => x.id === m.id || (!!m.client_id && x.client_id === m.client_id));
        const next = i >= 0 ? list.map((x, k) => (k === i ? { ...m } : x)) : [...list, m];
        return { ...t, [peer]: next };
      });
      setPeople((ps) => {
        const p = ps.find((x) => x.id === peer); if (!p) { void reloadBoard(); return ps; }
        const open = live.current.openId === peer && document.visibilityState === "visible";
        const row: Person = { ...p, last_body: m.body, last_at: m.created_at, last_mine: m.from_id === me, last_read: m.read_at,
          unread: m.from_id !== me && !open ? p.unread + 1 : p.unread };
        return [row, ...ps.filter((x) => x.id !== peer)];
      });
    };
    const t = setTimeout(() => void (async () => {
      const c = await getClient(); if (gone) return;
      sb = c; ch = c.channel("df-chat-screen");
      ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `to_id=eq.${me}` }, (e) => {
        const m = e.new as Msg; upsert(m);
        if (live.current.openId === m.from_id && document.visibilityState === "visible") void markRead(m.from_id);
      });
      ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `from_id=eq.${me}` }, (e) => upsert(e.new as Msg));
      ch.on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_messages", filter: `from_id=eq.${me}` }, (e) => {
        const m = e.new as Msg; const peer = m.to_id;
        setThreads((t2) => (t2[peer] ? { ...t2, [peer]: t2[peer].map((x) => (x.id === m.id ? { ...x, read_at: m.read_at } : x)) } : t2));
        setPeople((ps) => ps.map((p) => (p.id === peer && p.last_mine ? { ...p, last_read: m.read_at ?? p.last_read } : p)));
      });
      ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_announcements", ...liveFilter("chat_announcements", rid) }, (e) => {
        const a = e.new as Omit<Announcement, "seen" | "seen_n">;
        const mine = a.author_id === me;
        setNews((ns) => (ns.some((x) => x.id === a.id) ? ns : [{ ...a, seen: mine, seen_n: 0 }, ...ns]));
      });
      ch.subscribe();
    })(), 300);
    /* back to the front after the phone slept: what came in meanwhile, read again */
    const back = () => { if (document.visibilityState !== "visible") return; void reloadBoard(); const o = live.current.openId; if (o && o !== NEWS) { void loadThread(o); void markRead(o); } };
    document.addEventListener("visibilitychange", back);
    return () => { gone = true; clearTimeout(t); document.removeEventListener("visibilitychange", back); if (sb && ch) void sb.removeChannel(ch); };
  }, [me, rid, markRead, loadThread, reloadBoard]);

  /* ── writing ─────────────────────────────────────────────────────────────────────────────────────────────────────── */
  const send = useCallback(async (peer: string, body: string, retry?: Msg) => {
    const text = body.trim(); if (!text) return;
    const cid = retry?.client_id ?? crypto.randomUUID();
    const now = new Date().toISOString();
    const temp: Msg = retry ? { ...retry, state: "sending" } : { id: `tmp-${cid}`, from_id: me, to_id: peer, body: text, created_at: now, read_at: null, client_id: cid, state: "sending" };
    setThreads((t) => ({ ...t, [peer]: retry ? (t[peer] ?? []).map((x) => (x.client_id === cid ? temp : x)) : [...(t[peer] ?? []), temp] }));
    setPeople((ps) => { const p = ps.find((x) => x.id === peer); return p ? [{ ...p, last_body: text, last_at: now, last_mine: true, last_read: null }, ...ps.filter((x) => x.id !== peer)] : ps; });
    try {
      const c = await getClient();
      const { data, error: e } = await c.rpc("chat_send", { p_to: peer, p_body: text, p_client_id: cid });
      if (e) throw new Error(e.message);
      const r = data as { id: string; created_at: string };
      void pushEvent("chat", r.id);   // a closed app on the other side hears it (Web Push, 2026-12-17); the server checks it is mine and fresh
      setThreads((t) => ({ ...t, [peer]: (t[peer] ?? []).map((x) => (x.client_id === cid ? { ...x, id: r.id, created_at: r.created_at, state: undefined } : x)) }));
    } catch (e) {
      setThreads((t) => ({ ...t, [peer]: (t[peer] ?? []).map((x) => (x.client_id === cid && x.state ? { ...x, state: "failed" } : x)) }));
      toast(e instanceof Error && e.message && !/fetch|network/i.test(e.message) ? e.message : "Not sent — no connection. Tap the message to try again.", "err");
    }
  }, [me, toast]);

  if (error || !board) {
    const off = /switched off/i.test(error ?? "");
    return (
      <div className="card p-8 text-center max-w-[560px] mx-auto" data-chat-error>
        <MessageCircle className="mx-auto mb-3 text-[var(--color-label-3)]" size={36} aria-hidden />
        <p className="text-[17px] font-semibold">{off ? "Chat is switched off for this property" : "Chat is for the people of this property"}</p>
        <p className="mt-1 text-[14px] text-[var(--color-label-2)]">{off ? "Master control turns it on (Access → Add-ons)." : error ?? "It could not be opened just now."}</p>
      </div>
    );
  }

  const list = (
    <ChatList people={people} q={q} setQ={setQ} openId={openId} onOpen={choose} news={news} unseenNews={unseenNews} place={place}
      nudge={<BuzzNudge notify={notify} />} />
  );
  const pane = openId === NEWS
    ? <NewsPane news={news} fresh={freshNews} me={me} myName={myName} role={role} canAnnounce={canAnnounce} audience={audience} onBack={() => choose(null)} waiting={people.reduce((n, p) => n + p.unread, 0)}
        onAdded={(a) => setNews((ns) => (ns.some((x) => x.id === a.id) ? ns : [a, ...ns]))} onRemoved={(id) => setNews((ns) => ns.filter((x) => x.id !== id))} />
    : person
      ? <ThreadPane person={person} me={me} msgs={threads[person.id] ?? []} loading={loading} more={!!more[person.id]} waiting={people.reduce((n, p) => n + (p.id === person.id ? 0 : p.unread), 0) + unseenNews}
          onEarlier={() => { const first = (threads[person.id] ?? []).find((m) => !m.state); if (first) void loadThread(person.id, first.created_at); }}
          onSend={(body) => send(person.id, body)} onRetry={(m) => send(person.id, m.body, m)} onBack={() => choose(null)} />
      : <Welcome unseen={unseenNews} onNews={() => choose(NEWS)} people={people.length} />;

  return (
    // a phone: the list flows with the page (a conversation covers the screen, PANE); from md: one box, the list beside it
    <div className="chat-shell grid gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] md:h-[calc(100dvh-372px)] md:min-h-[400px]" data-chat data-open={openId ?? undefined}>
      <div className={cn("min-w-0 min-h-0", openId && "max-lg:hidden")}>{list}</div>
      <div className={cn("min-w-0 min-h-0", !openId && "max-lg:hidden")}>{pane}</div>
    </div>
  );
}

/* ── the list: the announcements pinned on top, then everyone, the latest conversation first ─────────────────────────── */
function ChatList({ people, q, setQ, openId, onOpen, news, unseenNews, nudge, place }: {
  people: Person[]; q: string; setQ: (v: string) => void; openId: string | null; onOpen: (id: string) => void; news: Announcement[]; unseenNews: number; nudge: ReactNode; place: string;
}) {
  const shown = useMemo(() => { const k = q.trim().toLowerCase(); return k ? people.filter((p) => `${p.name} ${roleName(p.role)} ${p.position_title ?? ""}`.toLowerCase().includes(k)) : people; }, [people, q]);
  const latest = news[0];
  const unread = people.reduce((n, p) => n + p.unread, 0);
  return (
    <div className="card h-full flex flex-col min-h-0 overflow-hidden !p-0 max-md:overflow-visible max-md:-mx-4 max-md:-mt-4 max-md:!rounded-none max-md:!border-0 max-md:!shadow-none max-md:!bg-transparent" data-chat-list>
      {/* a phone: the list's own heading, in place of the page's big title — 16 px in, like everything below it */}
      <div className={cn("md:hidden pt-5 pb-3 flex items-end gap-3", G)} data-chat-list-head>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[32px] leading-[1.05]">Chats</h1>
          <p className="mt-1 text-[13px] leading-5 text-[var(--color-label-2)] truncate">{place ? `${place} · ` : ""}{people.length + 1} people · only this property</p>
        </div>
        {unread > 0 && <span className="mb-0.5 shrink-0 num h-7 px-3 rounded-full bg-[var(--color-tint)] text-[var(--color-on-tint)] text-[12.5px] font-bold grid place-items-center" data-chat-list-unread>{unread} unread</span>}
      </div>
      {/* the search row: 64 px on a laptop and a tablet — the same line as a conversation's header beside it */}
      <div className="shrink-0 px-2 md:h-16 md:flex md:items-center md:border-b md:border-[var(--color-separator)] max-md:pb-1" data-chat-search-row>
        <label className="flex-1 flex items-center gap-2.5 h-11 pl-2 pr-1 rounded-2xl bg-[var(--color-fill)] text-[var(--color-label-2)] focus-within:ring-2 focus-within:ring-[var(--color-tint)]">
          <Search size={16} className="shrink-0" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" aria-label="Search people" data-chat-search
            className="flex-1 min-w-0 !h-full !min-h-0 !py-0 !border-0 !bg-transparent !shadow-none !ring-0 !px-0 outline-none text-[15px] text-[var(--color-label)] placeholder:text-[var(--color-label-3)]" />
          {q && <button type="button" onClick={() => setQ("")} aria-label="Clear the search" className="h-9 w-9 grid place-items-center rounded-full hover:bg-[var(--color-fill-2)]"><X size={15} /></button>}
        </label>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain max-md:overflow-visible px-2 pt-2 pb-2">
        {/* the announcements: the first row, the same shape as a person's (a 48 px square where the circle is), in the
            attention tint while one is unseen */}
        <button type="button" onClick={() => onOpen(NEWS)} aria-current={openId === NEWS ? "true" : undefined} data-chat-news-row data-unseen={unseenNews || undefined}
          className={cn(ROW,
            unseenNews ? "ring-1 ring-inset ring-[color-mix(in_srgb,var(--color-orange)_50%,transparent)] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--color-orange)_18%,var(--color-bg)),color-mix(in_srgb,var(--color-orange)_6%,var(--color-bg)))]"
              : "bg-[var(--color-bg-2)] hover:bg-[var(--color-fill)]",
            openId === NEWS && "ring-2 ring-inset ring-[var(--color-orange)]")}>
          <span className={cn("relative h-12 w-12 shrink-0 rounded-[15px] grid place-items-center", unseenNews ? "bg-[var(--color-orange)] text-[var(--color-on-label)]" : "bg-[var(--color-orange-2)] text-[var(--color-orange)]")}>
            <Megaphone size={21} aria-hidden />
            {unseenNews > 0 && <span className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-[var(--color-red)] ring-2 ring-[var(--color-bg)] animate-pulse motion-reduce:animate-none" aria-hidden />}
          </span>
          <RowText
            title={<span className="font-semibold">Announcements</span>}
            side={unseenNews > 0 ? <span className="num h-5 px-2 rounded-full bg-[var(--color-orange)] text-[var(--color-on-label)] text-[11px] font-bold grid place-items-center" data-chat-news-count>{unseenNews} new</span> : <span className="num">{latest ? when(latest.created_at) : ""}</span>}
            line={<span className={unseenNews ? "text-[var(--color-label)] font-medium" : undefined}>{latest ? `${latest.author_name}: ${preview(latest.body, 70)}` : "From the owner, managers and supervisors"}</span>} />
        </button>
        {nudge}
        <p className="px-2 pt-4 pb-1.5 text-[11px] leading-4 font-bold uppercase tracking-[.08em] text-[var(--color-label-3)]">People · {people.length}</p>
        {shown.length === 0 && <p className="px-2 py-6 text-center text-[14px] text-[var(--color-label-2)]">{people.length ? "Nobody by that name." : "Nobody else has a login at this property yet. Staff → Add staff."}</p>}
        <ul className="space-y-0.5">
          {shown.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onOpen(p.id)} aria-current={openId === p.id ? "true" : undefined} data-chat-person={p.id} data-unread={p.unread || undefined}
                className={cn(ROW, "hover:bg-[var(--color-fill)] active:bg-[var(--color-fill-2)]", openId === p.id && "bg-[var(--color-fill)]")}>
                <Avatar name={p.name} tone={p.avatar_tone} size={48} top={isTopThree(p.role)} />
                <RowText
                  title={<span className={p.unread ? "font-bold" : "font-semibold"}>{p.name}</span>}
                  side={<span className={cn("num", p.unread && "text-[var(--color-tint)] font-semibold")}>{when(p.last_at)}</span>}
                  line={p.last_body
                    ? <span className={cn("inline-flex items-center gap-1 min-w-0 max-w-full", p.unread && "text-[var(--color-label)] font-medium")}>
                        {p.last_mine && (p.last_read ? <CheckCheck size={15} className="shrink-0 text-[var(--color-tint)]" aria-label="Seen" /> : <Check size={15} className="shrink-0 text-[var(--color-label-3)]" aria-label="Sent" />)}
                        <span className="truncate">{preview(p.last_body, 80)}</span>
                      </span>
                    : <RoleTag role={p.role} title={p.position_title} />}
                  badge={p.unread > 0 ? <span className="num h-5 min-w-5 px-1.5 rounded-full bg-[var(--color-tint)] text-[var(--color-on-tint)] text-[11px] font-bold grid place-items-center" data-chat-unread>{p.unread}</span> : null} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** A list row's shape: 72 px, rounded, its background 8 px in and its content 16 px in, a 48 px circle then 12 px. */
const ROW = "w-full text-left flex items-center gap-3 h-[72px] px-2 rounded-2xl transition-colors";
/** A list row's words: the title and its time on one baseline, the line under it with its count — the same columns in
 *  every row, the announcements' included. */
function RowText({ title, side, line, badge }: { title: ReactNode; side: ReactNode; line: ReactNode; badge?: ReactNode }) {
  return (
    <span className="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
      <span className="flex items-baseline gap-2 min-w-0">
        <span className="text-[15.5px] leading-[22px] truncate min-w-0">{title}</span>
        <span className="ml-auto shrink-0 text-[11.5px] leading-[22px] text-[var(--color-label-3)]">{side}</span>
      </span>
      <span className="flex items-center gap-2 min-w-0 h-5">
        <span className="text-[13.5px] leading-5 text-[var(--color-label-2)] truncate flex-1 min-w-0">{line}</span>
        {badge && <span className="shrink-0">{badge}</span>}
      </span>
    </span>
  );
}

/** "Buzz me even in the background" — the phone's own notifications, which carry the vibration when DineFlow is not in
 *  front. Shown until this device allows them (or the browser cannot). */
function BuzzNudge({ notify }: { notify: ReturnType<typeof useNotify> }) {
  const [perm, setPerm] = useState<NotificationPermission | "unsupported" | null>(null);
  const [off, setOff] = useState(true);
  useEffect(() => {
    setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    try { setOff(localStorage.getItem("df-chat-nudge") === "off"); } catch { setOff(false); }
  }, []);
  const prefs = notify?.prefs;
  if (off || !prefs || perm === null || perm === "unsupported" || perm === "denied" || (perm === "granted" && prefs.system && prefs.on && prefs.kinds.chat && prefs.kinds.announce)) return null;
  const hide = () => { setOff(true); try { localStorage.setItem("df-chat-nudge", "off"); } catch { /* private mode */ } };
  const turnOn = async () => {
    const r = perm === "granted" ? "granted" : await Notification.requestPermission(); setPerm(r);
    if (r === "granted") notify?.setPrefs({ ...prefs, on: true, system: true, kinds: { ...prefs.kinds, chat: true, announce: true } });
  };
  return (
    // the row's shape: the bell in the 48 px column, the words on the names' line, two short lines, then its two buttons
    // the whole row is the "Turn on" button (the words had ~120 px beside a separate key in the laptop's list and were cut)
    <div className="mt-1 flex items-center rounded-2xl bg-[var(--color-blue-2)]" data-chat-buzz-nudge>
      <button type="button" onClick={() => void turnOn()} className="flex-1 min-w-0 flex items-center gap-3 h-16 pl-2 pr-1 text-left rounded-2xl hover:bg-[color-mix(in_srgb,var(--color-blue)_8%,transparent)]" data-chat-buzz-on>
        <span className="h-12 w-12 shrink-0 rounded-full grid place-items-center bg-[color-mix(in_srgb,var(--color-blue)_16%,transparent)] text-[var(--color-blue)]"><BellRing size={19} aria-hidden /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-[13.5px] leading-5 font-semibold text-[var(--color-blue)] truncate">Turn on buzz</span>
          <span className="block text-[12px] leading-4 text-[var(--color-label-2)] truncate">Messages, even in the background</span>
        </span>
      </button>
      <button type="button" onClick={hide} aria-label="Not now" className="h-11 w-11 mr-1 shrink-0 grid place-items-center rounded-full text-[var(--color-label-2)] hover:bg-[var(--color-fill)]" data-chat-buzz-hide><X size={16} /></button>
    </div>
  );
}

function Welcome({ unseen, onNews, people }: { unseen: number; onNews: () => void; people: number }) {
  return (
    <div className="card h-full grid place-items-center text-center p-8" data-chat-welcome>
      <div className="max-w-[360px]">
        <span className="mx-auto mb-4 h-16 w-16 rounded-3xl grid place-items-center bg-[var(--color-fill)] text-[var(--color-label-2)]"><MessageCircle size={30} aria-hidden /></span>
        <p className="text-[19px] leading-7 font-semibold">Choose someone to chat with</p>
        <p className="mt-1 text-[14px] leading-5 text-[var(--color-label-2)]">{people} {people === 1 ? "person" : "people"} at this property. Each conversation is only between the two of you.</p>
        {unseen > 0 && <Button className="mt-6 !h-11" variant="tinted" onClick={onNews}><Megaphone size={16} /> {unseen} new announcement{unseen === 1 ? "" : "s"}</Button>}
      </div>
    </div>
  );
}

/* ── one conversation ───────────────────────────────────────────────────────────────────────────────────────────────── */
function ThreadPane({ person, me, msgs, loading, more, onEarlier, onSend, onRetry, onBack, waiting = 0 }: {
  waiting?: number; person: Person; me: string; msgs: Msg[]; loading: boolean; more: boolean; onEarlier: () => void; onSend: (body: string) => void; onRetry: (m: Msg) => void; onBack: () => void;
}) {
  const [text, setText] = useState("");
  const pane = useRef<HTMLElement>(null); useFullScreenOnPhone(pane);
  const scroller = useRef<HTMLDivElement>(null); const box = useRef<HTMLTextAreaElement>(null);
  const lastMsg = msgs[msgs.length - 1]; const last = lastMsg?.id;
  /* the newest message in view when the conversation opens and when one arrives — unless the reader scrolled up to read;
     then a "new message" pill takes them down */
  const pinned = useRef(true);
  const [below, setBelow] = useState(0);
  useEffect(() => { pinned.current = true; setBelow(0); }, [person.id]);
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    if (pinned.current) el.scrollTop = el.scrollHeight;
    else if (lastMsg && lastMsg.from_id !== me) setBelow((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on a new last message, not on every render of it
  }, [last, loading, person.id]);
  const down = () => { const el = scroller.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); pinned.current = true; setBelow(0); };
  const onScroll = () => { const el = scroller.current; if (!el) return; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; if (pinned.current) setBelow(0); };
  // scrollHeight leaves out the 1 px border on each side: + 2 keeps one line at exactly 44 px, the Send key's height
  const grow = () => { const el = box.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight + 2, 140)}px`; };
  const go = (quick?: string) => { const t = (quick ?? text).trim(); if (!t) return; onSend(t); if (!quick) setText(""); pinned.current = true; requestAnimationFrame(() => { grow(); if (!quick) box.current?.focus(); }); };
  const keys = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // a keyboard: Enter sends, Shift + Enter a new line; a phone's Enter is a new line (the send key is beside it)
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !matchMedia("(pointer: coarse)").matches) { e.preventDefault(); go(); }
  };
  /* a run of messages from one person within three minutes reads as one block: tight, the tail on its last bubble only */
  const near = (a?: Msg, b?: Msg) => !!a && !!b && a.from_id === b.from_id && dayOf(a.created_at) === dayOf(b.created_at) && Math.abs(new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) < 180e3;
  const first = person.name.split(" ")[0];
  return (
    <section ref={pane} className={PANE} data-chat-thread={person.id} data-no-gesture aria-label={`Chat with ${person.name}`}>
      <header className={HEAD}>
        <ListKey onBack={onBack} waiting={waiting} />
        <Avatar name={person.name} tone={person.avatar_tone} size={40} top={isTopThree(person.role)} />
        {/* the name and the role: 22 + 18 = 40 px, the circle's height — they sit centred on it */}
        <div className="min-w-0 flex-1 flex flex-col justify-center">
          <p className="text-[16px] leading-[22px] font-semibold truncate">{person.name}</p>
          <span className="leading-[18px] flex min-w-0"><RoleTag role={person.role} title={person.position_title} /></span>
        </div>
      </header>
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div ref={scroller} onScroll={onScroll} className={cn("flex-1 min-h-0 overflow-y-auto overscroll-contain py-4 bg-[var(--color-bg-2)]", G)} data-chat-messages
          style={{ backgroundImage: "radial-gradient(color-mix(in srgb, var(--color-label) 5%, transparent) 1px, transparent 1.4px)", backgroundSize: "20px 20px" }}>
          {more && <div className="flex justify-center pb-4"><Button size="sm" variant="gray" className="!h-11 !px-4" onClick={onEarlier} data-chat-earlier>Earlier messages</Button></div>}
          {loading && !msgs.length && <div className="space-y-3" aria-label="Loading">{[0, 1, 2].map((k) => <div key={k} className={cn("shimmer h-11 rounded-[20px] w-2/3", k % 2 && "ml-auto")} />)}</div>}
          {!loading && !msgs.length && (
            <div className="h-full grid place-items-center text-center" data-chat-empty>
              <div className="flex flex-col items-center">
                <Avatar name={person.name} tone={person.avatar_tone} size={72} top={isTopThree(person.role)} />
                <p className="mt-3 text-[17px] leading-6 font-semibold">{person.name}</p>
                <p className="mt-0.5 text-[13px] leading-5 text-[var(--color-label-2)]">{person.position_title || roleName(person.role)} · only the two of you see this chat</p>
                <p className="mt-4 text-[14px] leading-5 text-[var(--color-label-2)]">Say hello to {first} 👋</p>
              </div>
            </div>
          )}
          {msgs.map((m, i) => {
            const mine = m.from_id === me; const prev = msgs[i - 1]; const next = msgs[i + 1];
            const head = !prev || dayOf(prev.created_at) !== dayOf(m.created_at);
            const joinUp = !head && near(prev, m); const joinDown = near(m, next);
            /* the rhythm: 3 px inside a run, 12 px between runs, 16 px before a new day (none above the first) */
            return (
              <div key={m.client_id ?? m.id} className={i === 0 ? "" : head ? "mt-4" : joinUp ? "mt-[3px]" : "mt-3"}>
                {head && <div className="flex justify-center pb-3 sticky top-0 z-[1]"><span className="h-6 px-3 inline-flex items-center text-[11.5px] font-semibold text-[var(--color-label-2)] rounded-full bg-[color-mix(in_srgb,var(--color-bg)_88%,transparent)] border border-[var(--color-separator)] backdrop-blur-sm">{dayLabel(m.created_at)}</span></div>}
                <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div role={m.state === "failed" ? "button" : undefined} tabIndex={m.state === "failed" ? 0 : undefined}
                    onClick={m.state === "failed" ? () => onRetry(m) : undefined} onKeyDown={m.state === "failed" ? (e) => { if (e.key === "Enter") onRetry(m); } : undefined}
                    className={cn("max-w-[min(80%,560px)] rounded-[20px] pl-3.5 pr-3 py-2 text-[15.5px] leading-[22px] whitespace-pre-wrap break-words shadow-[0_1px_1.5px_rgb(0_0_0/.12)]",
                      mine ? "bg-[var(--color-tint)] text-[var(--color-on-tint)]" : "bg-[var(--color-bg)] border border-[var(--color-separator)]",
                      mine ? cn(joinUp && "rounded-tr-[8px]", joinDown ? "rounded-br-[8px]" : "rounded-br-[4px]") : cn(joinUp && "rounded-tl-[8px]", joinDown ? "rounded-bl-[8px]" : "rounded-bl-[4px]"),
                      m.state === "failed" && "opacity-70 cursor-pointer")} data-chat-msg={mine ? "mine" : "theirs"} data-state={m.state}>
                    {m.body}
                    {/* the time and the ticks float at the end of the last line, on its baseline, as in every messaging app */}
                    <span className={cn("float-right ml-3 h-[22px] -mb-1 translate-y-[6px] inline-flex items-end gap-0.5 text-[10.5px] num leading-none", mine ? "opacity-85" : "text-[var(--color-label-3)]")}>
                      {fmtTime(m.created_at)}
                      {mine && (m.state === "sending" ? <Clock size={12} aria-label="Sending" />
                        : m.state === "failed" ? <><RotateCw size={12} aria-hidden /> Not sent · tap to retry</>
                        : m.read_at ? <CheckCheck size={14} aria-label="Seen" data-chat-seen /> : <Check size={14} aria-label="Sent" />)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {below > 0 && (
          <button type="button" onClick={down} className="absolute bottom-4 left-1/2 -translate-x-1/2 h-11 pl-3.5 pr-4 rounded-full inline-flex items-center gap-1.5 bg-[var(--color-tint)] text-[var(--color-on-tint)] text-[13.5px] font-semibold shadow-[var(--shadow-pop)]" data-chat-jump>
            <ArrowDown size={16} aria-hidden /> {below} new message{below === 1 ? "" : "s"}
          </button>
        )}
      </div>
      {/* the foot: one line above it, one 16 px edge for the answers and the box, 12 px of air top and bottom */}
      <div className="shrink-0 border-t border-[var(--color-separator)] pt-3 pb-3 max-md:pb-[max(12px,env(safe-area-inset-bottom))] space-y-2" data-chat-foot>
        {/* one-tap answers while the box is empty — a waiter with a tray in one hand; they scroll edge to edge, starting 16 px in */}
        {!text && (
          <div className={cn("flex gap-2 overflow-x-auto scroll-px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", G)} data-chat-quick>
            {QUICK.map((w) => <button key={w} type="button" onClick={() => go(w)} className="shrink-0 h-11 px-4 rounded-full border border-[var(--color-separator)] bg-[var(--color-bg-2)] text-[14px] leading-5 font-medium hover:bg-[var(--color-fill)] active:scale-[.97] transition">{w}</button>)}
          </div>
        )}
        {/* the box and Send are both 44 px: one line of 22 px + 2 × 10 px + a 1 px border each side */}
        <form onSubmit={(e) => { e.preventDefault(); go(); }} className={cn("flex items-end gap-2", G)}>
          <textarea ref={box} value={text} rows={1} maxLength={2000} onChange={(e) => { setText(e.target.value); grow(); }} onKeyDown={keys}
            placeholder={`Message ${first}`} aria-label={`Message to ${person.name}`} data-chat-input enterKeyHint="send"
            className="flex-1 min-w-0 block resize-none h-11 !min-h-11 !rounded-[22px] !border !border-[var(--color-separator)] !bg-[var(--color-bg-2)] !px-4 !py-[10px] text-[16px] leading-[22px] outline-none max-h-[140px] placeholder:text-[var(--color-label-3)] focus:!border-[var(--color-tint)]" />
          <button type="submit" disabled={!text.trim()} aria-label="Send" data-chat-send
            className="h-11 w-11 shrink-0 rounded-full grid place-items-center bg-[var(--color-tint)] text-[var(--color-on-tint)] shadow-[0_4px_12px_-4px_var(--color-tint)] disabled:opacity-35 disabled:shadow-none transition active:scale-95"><SendHorizontal size={19} className="translate-x-[1px]" /></button>
        </form>
      </div>
    </section>
  );
}

/* ── the announcements: the top three write, everyone reads; new ones highlighted, "Seen by" for the top three ─────────── */
function NewsPane({ news, fresh, me, myName = "", role, canAnnounce, audience, onBack, onAdded, onRemoved, waiting = 0 }: {
  waiting?: number; myName?: string; news: Announcement[]; fresh: Set<string>; me: string; role: string; canAnnounce: boolean; audience: number; onBack: () => void;
  onAdded: (a: Announcement) => void; onRemoved: (id: string) => void;
}) {
  const toast = useToast();
  const pane = useRef<HTMLElement>(null); useFullScreenOnPhone(pane);
  const [text, setText] = useState(""); const [busy, setBusy] = useState(false);
  const [readers, setReaders] = useState<{ a: Announcement; list: Reader[] | null } | null>(null);
  const post = async () => {
    const body = text.trim(); if (!body) return;
    if (!(await ask({ title: "Send this announcement?", body: `Everyone at this property (${audience} ${audience === 1 ? "person" : "people"}) sees it highlighted, and their phones buzz.`, ok: "Announce", icon: "ask", tone: "go" }))) return;
    setBusy(true);
    try {
      const c = await getClient(); const { data, error } = await c.rpc("chat_announce", { p_body: body });
      if (error) { toast(error.message, "err"); return; }
      void pushEvent("announce", data as string);   // everyone at the property, closed apps too
      onAdded({ id: data as string, author_id: me, author_name: myName || "You", author_role: role, body, created_at: new Date().toISOString(), seen: true, seen_n: 0 });
      setText(""); toast("Announced to everyone");
    } catch { toast("Not sent — no connection", "err"); } finally { setBusy(false); }
  };
  const remove = async (a: Announcement) => {
    if (!(await ask({ title: "Take this announcement down?", body: "It leaves everyone's Chat.", ok: "Take down", tone: "danger", icon: "trash" }))) return;
    const c = await getClient(); const { error } = await c.rpc("chat_announce_remove", { p_id: a.id });
    if (error) toast(error.message, "err"); else { onRemoved(a.id); toast("Taken down"); }
  };
  const seenBy = async (a: Announcement) => {
    setReaders({ a, list: null });
    const c = await getClient(); const { data, error } = await c.rpc("chat_announce_readers", { p_id: a.id });
    if (error) { toast(error.message, "err"); setReaders(null); return; }
    setReaders({ a, list: (data ?? []) as Reader[] });
  };
  return (
    <section ref={pane} className={PANE} data-chat-news data-no-gesture aria-label="Announcements">
      <header className={HEAD}>
        <ListKey onBack={onBack} waiting={waiting} />
        <span className="h-10 w-10 shrink-0 rounded-[13px] grid place-items-center bg-[var(--color-orange)] text-[var(--color-on-label)] shadow-[0_6px_16px_-6px_var(--color-orange)]"><Megaphone size={19} aria-hidden /></span>
        <div className="min-w-0 flex-1 flex flex-col justify-center">
          <p className="text-[16px] leading-[22px] font-semibold truncate">Announcements</p>
          <p className="text-[12px] leading-[18px] text-[var(--color-label-2)] truncate">From the owner, managers and supervisors · to everyone</p>
        </div>
      </header>
      <div className={cn("flex-1 min-h-0 overflow-y-auto overscroll-contain py-4 space-y-3 bg-[var(--color-bg-2)] max-md:pb-[max(16px,env(safe-area-inset-bottom))]", G)}>
        {canAnnounce && (
          <form onSubmit={(e) => { e.preventDefault(); void post(); }} className="rounded-[20px] border border-dashed border-[color-mix(in_srgb,var(--color-orange)_50%,transparent)] bg-[var(--color-bg)] p-4" data-chat-announce-form>
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} placeholder="Tell everyone at the property…" aria-label="The announcement" data-chat-announce-input
              className="block w-full resize-y !rounded-[14px] !border !border-transparent !bg-[var(--color-fill)] !px-3.5 !py-3 text-[15px] leading-[22px] outline-none min-h-[92px] max-h-[240px] focus:!border-[var(--color-orange)] placeholder:text-[var(--color-label-3)]" />
            <div className="mt-3 flex items-center gap-3">
              <span className="text-[12.5px] leading-5 text-[var(--color-label-2)] flex items-center gap-1.5 min-w-0"><Users size={15} className="shrink-0" aria-hidden /> <span className="truncate">{audience} {audience === 1 ? "person" : "people"} · their phones buzz</span></span>
              <Button type="submit" size="sm" className="ml-auto !h-11 !px-4 !rounded-[14px] !bg-[var(--color-orange)] !text-[var(--color-on-label)]" loading={busy} disabled={!text.trim()} data-chat-announce-send><Megaphone size={15} /> Announce</Button>
            </div>
          </form>
        )}
        {news.length === 0 && <p className="text-center text-[14px] leading-5 text-[var(--color-label-2)] py-10">No announcements yet.{canAnnounce ? " Yours will reach everyone here." : ""}</p>}
        {news.map((a) => {
          const isNew = fresh.has(a.id) || !a.seen; const mine = a.author_id === me; const tools = canAnnounce || mine || role === "owner";
          return (
            /* one 1 px border always — a new one is marked by a ring outside it, so nothing inside moves by a pixel */
            <article key={a.id} className={cn("rounded-[20px] bg-[var(--color-bg)] border px-4 pt-4", tools ? "pb-1" : "pb-4",
              isNew ? "border-[var(--color-orange)] ring-4 ring-[color-mix(in_srgb,var(--color-orange)_16%,transparent)]" : "border-[var(--color-separator)]")}
              data-chat-announcement={a.id} data-new={isNew || undefined}>
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={a.author_name} tone={null} size={36} top />
                <div className="min-w-0 flex-1 flex flex-col justify-center">
                  <span className="text-[14px] leading-5 font-semibold truncate">{mine ? "You" : a.author_name}</span>
                  <span className="text-[12px] leading-4 truncate"><span className="font-semibold text-[var(--color-orange)]">{roleName(a.author_role)}</span><span className="text-[var(--color-label-3)] num"> · {dayLabel(a.created_at)}, {fmtTime(a.created_at)}</span></span>
                </div>
                {isNew && <span className="shrink-0 h-6 px-2 inline-flex items-center text-[10.5px] font-bold uppercase tracking-[.06em] rounded-lg bg-[var(--color-orange)] text-[var(--color-on-label)]" data-chat-new>New</span>}
              </div>
              <p className="mt-3 text-[15.5px] leading-6 whitespace-pre-wrap break-words">{a.body}</p>
              {tools && (
                <div className="mt-3 flex items-center gap-2 border-t border-[var(--color-separator)] h-12">
                  {canAnnounce && <button type="button" onClick={() => void seenBy(a)} className="h-11 px-2 -ml-2 rounded-xl text-[13.5px] font-semibold text-[var(--color-tint)] hover:bg-[var(--color-fill)] inline-flex items-center gap-1.5" data-chat-seen-by>
                    <CheckCheck size={16} aria-hidden /> Seen by {a.seen_n} of {Math.max(audience, a.seen_n)}</button>}
                  {(mine || role === "owner") && <button type="button" onClick={() => void remove(a)} aria-label="Take this announcement down" className="ml-auto -mr-2.5 h-11 w-11 grid place-items-center rounded-full text-[var(--color-label-2)] hover:bg-[var(--color-fill)] hover:text-[var(--color-red)]" data-chat-announce-remove><Trash2 size={16} /></button>}
                </div>
              )}
            </article>
          );
        })}
      </div>
      <Sheet open={!!readers} onClose={() => setReaders(null)} title="Who has seen it">
        {readers && (readers.list === null ? <div className="space-y-2">{[0, 1, 2].map((k) => <div key={k} className="shimmer h-12 rounded-xl" />)}</div> : (
          <div data-chat-readers>
            <p className="text-[13px] text-[var(--color-label-2)] mb-3 line-clamp-2">“{preview(readers.a.body, 120)}”</p>
            {(["seen", "not"] as const).map((k) => { const l = readers.list!.filter((r) => (k === "seen" ? !!r.read_at : !r.read_at)); return l.length ? (
              <div key={k} className="mb-4">
                <p className="text-[11px] font-bold uppercase tracking-[.08em] text-[var(--color-label-2)] mb-1.5">{k === "seen" ? `Seen · ${l.length}` : `Not yet · ${l.length}`}</p>
                <ul className="divide-y divide-[var(--color-separator)]">
                  {l.map((r) => <li key={r.id} className="flex items-center gap-3 h-[60px]">
                    <Avatar name={r.name} tone={null} size={36} top={isTopThree(r.role)} />
                    <span className="min-w-0 flex-1"><span className="block text-[14.5px] leading-5 font-medium truncate">{r.name}</span><span className="block text-[12px] leading-4 text-[var(--color-label-2)]">{roleName(r.role)}</span></span>
                    <span className="text-[12px] leading-4 text-[var(--color-label-3)] num shrink-0">{r.read_at ? `${dayLabel(r.read_at)}, ${fmtTime(r.read_at)}` : "—"}</span>
                  </li>)}
                </ul>
              </div>) : null; })}
          </div>
        ))}
      </Sheet>
    </section>
  );
}
