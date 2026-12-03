"use client";
/**
 * Chat (0213) on the client: the count of what is waiting (the top bar's chat key, the menu row, the phone's More), and
 * which conversation is open on this screen right now — so the bell does not ring for a message the person is already
 * reading.
 *
 * One small store for the whole app, not a context: the Notifier (which hears the messages) and the top bar / the menu
 * (which show the count) sit in different branches, and the Chat screen resets it. `chat_unread()` is asked once a
 * screen has settled (lib/idle.ts) and whenever the app comes back to the front; a message or an announcement heard live
 * adds one (`bumpChat`), opening a conversation takes its share off (`setChatUnread`).
 */
import { useEffect, useSyncExternalStore } from "react";
import { getClient } from "@/lib/supabase/lazy";
import { whenSettled } from "@/lib/idle";

export type ChatUnread = { dm: number; announce: number };
let state: ChatUnread = { dm: 0, announce: 0 };
const subs = new Set<() => void>();
const emit = () => { for (const f of subs) f(); };

export function setChatUnread(next: ChatUnread | ((s: ChatUnread) => ChatUnread)) {
  const v = typeof next === "function" ? next(state) : next;
  const clean = { dm: Math.max(0, v.dm | 0), announce: Math.max(0, v.announce | 0) };
  if (clean.dm === state.dm && clean.announce === state.announce) return;
  state = clean; emit();
}
/** One more waiting — heard live by the Notifier. */
export const bumpChat = (kind: "dm" | "announce") => setChatUnread((s) => ({ ...s, [kind]: s[kind] + 1 }));

const SERVER: ChatUnread = { dm: 0, announce: 0 };
let lastAsk = 0;
/** The count, kept fresh: asked on each new screen (after it settles) and when the app comes back to the front. */
export function useChatUnread(path: string, on = true): ChatUnread {
  const v = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => SERVER);
  useEffect(() => {
    if (!on) return;
    let live = true;
    // the top bar's key and the menu's row both ask on the same screen — one call between them
    const ask = () => { if (Date.now() - lastAsk < 2000) return; lastAsk = Date.now(); void getClient()
      .then((c) => c.rpc("chat_unread"))
      .then(({ data }) => { if (live && data && typeof data === "object") setChatUnread(data as ChatUnread); })
      .catch(() => { /* offline: the live events and the next screen */ }); };
    const cancel = whenSettled(ask, 900);
    const back = () => { if (document.visibilityState === "visible") ask(); };
    document.addEventListener("visibilitychange", back);
    return () => { live = false; cancel(); document.removeEventListener("visibilitychange", back); };
  }, [path, on]);
  return on ? v : SERVER;
}

/** The conversation open on this screen ("news" for the announcements), or null. */
let openPeer: string | null = null;
export const setOpenChat = (id: string | null) => { openPeer = id; };
/** Is this person's conversation in front of the reader right now? Then a new message needs no ring. */
export const isChatOpen = (id: string) => openPeer === id && typeof document !== "undefined" && document.visibilityState === "visible";

/** A short line for a message preview (the list, the bell, the phone's notification). */
export const preview = (body: string, n = 90) => { const one = body.replace(/\s+/g, " ").trim(); return one.length > n ? `${one.slice(0, n - 1)}…` : one; };

/** The top three levels (role_rank ≥ 60 in the database): only they announce, and their name carries a mark. */
export const TOP_THREE = ["owner", "manager", "supervisor"] as const;
export const isTopThree = (role: string | null | undefined) => !!role && (TOP_THREE as readonly string[]).includes(role);
