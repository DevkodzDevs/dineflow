import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { secureCookie } from "./secure";

import { cache } from "react";
/** One client per request, shared by every server component that asks.
 *
 *  `db.retry: false`, `db.timeout` (2026-12-20, the owner: "when the database is down everything must still work"). The
 *  client retries every read that gets a 503 three times, 1 + 2 + 4 s apart; a page reads several things one after another,
 *  so with the database down the kitchen took 38.5 s to open (dbdown.mjs, local staging) — the device's copy of it waited
 *  behind a server that could not draw it. Now a 503 fails at once: a screen kept on the device opens from it (sw.js), any other
 *  shows the card that reloads itself (ErrorRecovery). The timeout only frees the server from a database that hangs — the
 *  device has stopped waiting long before (12 s for a page, 15 s for a write). */
export const createClient = cache(async function createClient() {
  const [store, h] = await Promise.all([cookies(), headers()]);
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    ...secureCookie(h.get("x-forwarded-proto")),
    db: { retry: false, timeout: 40000 },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (all: { name: string; value: string; options?: Record<string, unknown> }[]) => { try { all.forEach(({ name, value, options }) => store.set(name, value, options as never)); } catch { /* server components cannot set cookies; middleware does */ } },
    },
  });
});
