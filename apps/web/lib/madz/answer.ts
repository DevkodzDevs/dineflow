import "server-only";
import { allow } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";
import { featureOn, type Session } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { modulesOf } from "@/lib/assist/data";
import { deptOf } from "@/components/shell/sections";
import { replyLang, type Cmd, type Lang, type ReplyPref } from "./commands";
import { understand } from "./understand";
import { mayOpen } from "./may";
import { aiPick } from "./ai";
import { run } from "./run";

/** what only reads, or only names a button for the page to press: safe to work out before the page has said it wants it */
export const readsOnly = (k: Cmd["k"]) => k !== "create_tables" && k !== "join_tables" && k !== "unknown";
/** 40 asks in 10 minutes for one person, however they come in */
export const mayAsk = (session: Session) => allow(`madz:${session.profile.id ?? session.restaurant.id}`, 40, 10 * 60_000);

/** One ask, answered with the person's own sign-in and role: the rules first, the model only for what they do not know. */
export async function answerTo(session: Session, text: string, pref: ReplyPref, path: string, known?: Cmd) {
  const lang: Lang = replyLang(pref, text), p = session.profile;
  const may = mayOpen({ modules: modulesOf(session), role: p.role, dept: deptOf(p.role, p.department ?? null, p.position ?? null), grants: p.grants ?? null, features: session.features });
  let cmd = known ?? understand(text, path), by: "rules" | "ai" = "rules";
  if (cmd.k === "unknown" && aiEnabled() && featureOn(session, "ai")) { cmd = await aiPick(text); by = "ai"; }
  return { ...(await run(cmd, { s: await createClient(), session, lang, may })), lang, cmd: cmd.k, by };
}

/**
 * The answer sent back together with the words that were heard (2026-12-25, the owner: "it does not reply as soon as I say
 * it"): a phone whose browser cannot listen made one trip to have its words read and a second one to have them answered.
 * Only what reads: the page may still drop a sentence (it was wandering, or heard itself), so nothing may have been written.
 * Null = the page asks in the usual way.
 */
export async function answerAhead(session: Session, text: string, pref: ReplyPref, path: string) {
  try {
    const cmd = understand(text, path);
    if (!text || !readsOnly(cmd.k) || !mayAsk(session)) return null;
    return await answerTo(session, text, pref, path, cmd);
  } catch { return null; }
}
