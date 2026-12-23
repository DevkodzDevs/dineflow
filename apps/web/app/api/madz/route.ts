import { NextResponse } from "next/server";
import { allow } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";
import { requireSession, featureOn } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { langOf, parse, type Lang } from "@/lib/madz/commands";
import { aiPick } from "@/lib/madz/ai";
import { run } from "@/lib/madz/run";

/**
 * Madz (2026-12-23): the pet robot takes one spoken or typed request and carries it out — lib/madz/. The everyday asks are
 * understood by plain rules (no model, no cost); the rest go to the model only when the property has AI help and the
 * server has a working key, and the model can only choose one of the same commands. Every command runs with the person's
 * own sign-in and role.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await requireSession();
  if (!featureOn(session, "pet-robot")) return NextResponse.json({ say: "Madz isn't switched on for this property.", tone: "err" }, { status: 403 });
  if (!allow(`madz:${session.profile.id ?? session.restaurant.id}`, 40, 10 * 60_000)) return NextResponse.json({ say: "That's a lot of asks in a short while. Give me a few minutes.", tone: "err" }, { status: 429 });
  const body = (await req.json().catch(() => ({}))) as { text?: unknown; lang?: unknown };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  /* answer in the language it was asked in: Tamil when the words are Tamil or Tanglish, or when it was heard in Tamil */
  const lang: Lang = body.lang === "ta" || langOf(text) === "ta" ? "ta" : "en";
  if (!text) return NextResponse.json({ say: "I didn't hear anything. Try again?", tone: "info" });
  if (text.length > 300) return NextResponse.json({ say: "That's too long for me. Say it in one short sentence.", tone: "err" }, { status: 413 });

  let cmd = parse(text), by: "rules" | "ai" = "rules";
  if (cmd.k === "unknown" && aiEnabled() && featureOn(session, "ai")) { cmd = await aiPick(text); by = "ai"; }
  try {
    const reply = await run(cmd, { s: await createClient(), session, lang });
    return NextResponse.json({ ...reply, cmd: cmd.k, by }, { headers: { "cache-control": "no-store" } });
  } catch {
    const en = "Something went wrong on my side. Check the screen and try again.";
    return NextResponse.json({ say: lang === "ta" ? "என் பக்கம் ஏதோ தப்பு ஆயிடுச்சு. Screen-ஐ பாத்துட்டு மறுபடி try பண்ணுங்க." : en, en, tone: "err", cmd: cmd.k, by }, { status: 500 });
  }
}
