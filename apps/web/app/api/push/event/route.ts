import { after } from "next/server";
import { caller, done, json, none, pushEnabled } from "@/lib/pushApi";
import { allow } from "@/lib/ratelimit";
import { pushAnnounce, pushChat } from "@/lib/pushEvents";

/**
 * Chat is written by the browser (the RPCs chat_send / chat_announce — one hop, no server step), so the browser says "this one
 * was sent" and the server checks it for itself, under the caller's own sign-in: the row must be readable by them (RLS), be
 * their own, be under five minutes old. Then the recipient(s) are pushed — once (the inbox refuses a second line for the same
 * message). Anything else — an id that is not theirs, an old one, a repeat — answers ok and pushes nothing.
 */
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fresh = (iso: string) => Date.now() - new Date(iso).getTime() < 5 * 60_000;
export async function POST(req: Request) {
  if (!pushEnabled()) return none(404);
  const c = await caller(req, { write: true }); if ("error" in c) return c.error;
  const b = await json<{ kind?: string; id?: string }>(req);
  if (!b || typeof b.id !== "string" || !UUID.test(b.id) || (b.kind !== "chat" && b.kind !== "announce")) return none(400);
  if (!allow(`push-event:${c.userId}`, 120, 60_000)) return none(429);
  if (b.kind === "chat") {
    const { data: m } = await c.s.from("chat_messages").select("id, restaurant_id, from_id, to_id, body, created_at").eq("id", b.id).maybeSingle();
    if (!m || m.from_id !== c.userId || !fresh(m.created_at as string)) return done();
    const { data: p } = await c.s.from("profiles").select("full_name, display_name").eq("id", c.userId).maybeSingle();
    const name = String((p as { display_name?: string; full_name?: string } | null)?.display_name || (p as { full_name?: string } | null)?.full_name || c.name || "Staff");
    const msg = m as { id: string; restaurant_id: string; from_id: string; to_id: string; body: string };
    after(async () => { try { await pushChat({ id: msg.id, rid: msg.restaurant_id, fromId: msg.from_id, toId: msg.to_id, fromName: name, body: msg.body }); } catch { /* never fails the send */ } });
    return done();
  }
  const { data: a } = await c.s.from("chat_announcements").select("id, restaurant_id, author_id, author_name, body, created_at").eq("id", b.id).maybeSingle();
  if (!a || a.author_id !== c.userId || !fresh(a.created_at as string)) return done();
  const ann = a as { id: string; restaurant_id: string; author_id: string; author_name: string; body: string };
  after(async () => { try { await pushAnnounce({ id: ann.id, rid: ann.restaurant_id, authorId: ann.author_id, authorName: ann.author_name, body: ann.body }); } catch { /* never fails the announcement */ } });
  return done();
}
