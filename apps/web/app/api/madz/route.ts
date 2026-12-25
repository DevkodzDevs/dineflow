import { NextResponse } from "next/server";
import { allow } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";
import { requireSession, featureOn } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { isPref, replyLang, type Lang } from "@/lib/madz/commands";
import { understand } from "@/lib/madz/understand";
import { mayOpen } from "@/lib/madz/may";
import { modulesOf } from "@/lib/assist/data";
import { deptOf } from "@/components/shell/sections";
import { aiPick } from "@/lib/madz/ai";
import { run } from "@/lib/madz/run";
import { voiceReady } from "@/lib/madz/eleven";

/**
 * Madz (2026-12-23): the pet robot takes one spoken or typed request and carries it out — lib/madz/. The everyday asks are
 * understood by plain rules (no model, no cost); the rest go to the model only when the property has AI help and the
 * server has a working key, and the model can only choose one of the same commands. Every command runs with the person's
 * own sign-in and role.
 */
export const dynamic = "force-dynamic";

/** Asked once when Madz starts listening: does this server have the real voice (and ears for a browser without its own)? */
export async function GET() {
  const session = await requireSession();
  return NextResponse.json({ voice: featureOn(session, "pet-robot") && voiceReady() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const session = await requireSession();
  if (!featureOn(session, "pet-robot")) return NextResponse.json({ say: "Madz isn't switched on for this property.", tone: "err" }, { status: 403 });
  if (!allow(`madz:${session.profile.id ?? session.restaurant.id}`, 40, 10 * 60_000)) return NextResponse.json({ say: "That's a lot of asks in a short while. Give me a few minutes.", tone: "err" }, { status: 429 });
  const body = (await req.json().catch(() => ({}))) as { text?: unknown; lang?: unknown; path?: unknown };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  /* the language the person picked (English, Tamil, Mix), or on Auto the language it was asked in (2026-12-24) */
  const lang: Lang = replyLang(isPref(body.lang) ? body.lang : "auto", text);
  if (!text) return NextResponse.json({ say: "I didn't hear anything. Try again?", tone: "info" });
  if (text.length > 300) return NextResponse.json({ say: "That's too long for me. Say it in one short sentence.", tone: "err" }, { status: 413 });

  const p = session.profile, may = mayOpen({ modules: modulesOf(session), role: p.role, dept: deptOf(p.role, p.department ?? null, p.position ?? null), grants: p.grants ?? null, features: session.features });
  let cmd = understand(text, typeof body.path === "string" ? body.path.slice(0, 120) : ""), by: "rules" | "ai" = "rules";
  if (cmd.k === "unknown" && aiEnabled() && featureOn(session, "ai")) { cmd = await aiPick(text); by = "ai"; }
  try {
    const reply = await run(cmd, { s: await createClient(), session, lang, may });
    return NextResponse.json({ ...reply, lang, cmd: cmd.k, by }, { headers: { "cache-control": "no-store" } });
  } catch {
    const en = "Something went wrong on my side. Check the screen and try again.";
    return NextResponse.json({ say: lang === "ta" ? "என் பக்கம் ஏதோ தவறு நடந்துடுச்சு. திரையைப் பார்த்துட்டு மறுபடி முயற்சி பண்ணுங்க." : lang === "mix" ? "என் பக்கம் ஏதோ தப்பு ஆயிடுச்சு. Screen-ஐ பாத்துட்டு மறுபடி try பண்ணுங்க." : en, en, tone: "err", lang, cmd: cmd.k, by }, { status: 500 });
  }
}
