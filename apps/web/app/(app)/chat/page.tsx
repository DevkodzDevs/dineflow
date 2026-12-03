import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { PageHeader } from "@/components/shell/PageHeader";
import { ChatClient, type Board } from "./ChatClient";

export const metadata = { title: "Chat" };
export const dynamic = "force-dynamic";

/**
 * Chat (0213) — the people of this property talk to each other, one to one, each pair its own history; the owner, the
 * managers and the supervisors also make announcements to everyone, shown highlighted until each person has seen them.
 * One call answers the whole screen (`chat_board`: everyone I can talk to with our last message and my unread count, and
 * the announcements with who has seen them); the conversations are read on the client as they open. `?with=<person id>`
 * opens one ("news": the announcements) — the bell's and the phone notification's links land there.
 */
export default async function ChatPage() {
  const [session, s] = await Promise.all([requireSession(), createClient()]);
  const { data, error } = await s.rpc("chat_board");
  return (
    <>
      {/* a phone has the list's own "Chats" heading instead (ChatList) — the big title took a fifth of the screen */}
      <div className="max-md:hidden"><PageHeader eyebrow={session.restaurant.name} title="Chat" sub="Only the people of this property" /></div>
      <ChatClient board={(data ?? null) as Board | null} error={error ? error.message : null} me={session.profile.id} role={session.profile.role} place={session.restaurant.name} myName={session.profile.full_name} />
    </>
  );
}
