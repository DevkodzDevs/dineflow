"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { cn } from "@/components/ui";
import { useChatUnread } from "@/lib/chat";

/**
 * The top bar's Chat key (0213), beside the bell, at every width — on a phone Chat is one tap away instead of inside
 * More. The red count is unread messages plus unseen announcements; while an announcement is waiting the key wears the
 * announcement's tint, so a glance tells "the management said something" from "someone wrote to me".
 */
export function ChatKey() {
  const path = usePathname();
  const { dm, announce } = useChatUnread(path);
  const n = dm + announce;
  const here = path.startsWith("/chat");
  const label = n ? `Chat — ${[dm ? `${dm} unread message${dm === 1 ? "" : "s"}` : "", announce ? `${announce} new announcement${announce === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ")}` : "Chat";
  return (
    <Link href="/chat" prefetch={false} aria-label={label} title={label} aria-current={here ? "page" : undefined} data-chat-key data-news={announce > 0 || undefined}
      className={cn("relative h-11 w-11 grid place-items-center rounded-full hover:bg-[var(--color-fill)]", here && "bg-[var(--color-fill)]",
        announce > 0 && "bg-[color-mix(in_srgb,var(--color-orange)_18%,transparent)] text-[var(--color-orange)]")}>
      <MessageCircle size={17} aria-hidden />
      {n > 0 && <span className={cn("absolute -top-0.5 -right-0.5 num h-4 min-w-4 px-1 rounded-full text-[10px] grid place-items-center",
        announce > 0 ? "bg-[var(--color-orange)] text-[var(--color-on-label)]" : "bg-chili text-white")} data-chat-count={n}>{n > 99 ? "99+" : n}</span>}
    </Link>
  );
}
