"use client";
import { useEffect, useState } from "react";
import { Bot, Check } from "lucide-react";
import { cn } from "@/components/ui";
import { useFeature } from "@/components/shell/Features";
import { RobotWeather } from "@/components/shell/RobotWeather";
import { OUTFITS, PET_DEFAULT, PET_EVENT, readPet, setPet, type Dress, type PetPace, type PetPrefs, type PetSize } from "@/lib/petRobot";
import { PREFS, type ReplyPref } from "@/lib/madz/commands";
import { readReply, REPLY_EVENT, REPLY_LABEL, setReply } from "@/lib/madz/reply";
import { setVoice, VOICE_EVENT, voiceOn } from "@/lib/madz/voice";

const SIZES: { key: PetSize; label: string }[] = [{ key: "small", label: "Small" }, { key: "medium", label: "Medium" }];
const PACES: { key: PetPace; label: string }[] = [{ key: "calm", label: "Calm" }, { key: "normal", label: "Normal" }, { key: "lively", label: "Lively" }];
const VOICES: { key: "on" | "off"; label: string }[] = [{ key: "on", label: "Speaks" }, { key: "off", label: "Silent" }];
const REPLIES: { key: ReplyPref; label: string }[] = PREFS.map((k) => ({ key: k, label: REPLY_LABEL[k].short }));

/** A picture card for one dress (or Auto). */
function DressCard({ k, label, where, on, onPick }: { k: Dress; label: string; where: string; on: boolean; onPick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} data-pet-dress={k}
      className={cn("min-w-0 flex flex-col items-center text-center rounded-[16px] p-1.5 pb-2 border transition-colors",
        on ? "border-[var(--color-tint)] bg-[color-mix(in_srgb,var(--color-tint)_8%,var(--color-bg-2))]" : "border-[var(--color-separator)] bg-[var(--color-bg-2)] hover:bg-[var(--color-fill)]")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed 240×288 picture from public/, nothing to optimise */}
      <img src={`/robot/dress-${k}.webp?v=1`} alt="" width={240} height={288} loading="lazy" decoding="async" draggable={false}
        className="block w-full max-w-[84px] aspect-[5/6] object-contain pointer-events-none select-none" />
      <span className="mt-1 flex items-center justify-center gap-1 min-w-0 w-full">
        <span className="text-[13px] leading-tight font-bold truncate">{label}</span>
        {on && <Check size={13} strokeWidth={3} className="shrink-0 text-[var(--color-tint)]" aria-hidden />}
      </span>
      <span className="mt-0.5 block text-[11.5px] leading-tight text-[var(--color-label-2)] line-clamp-2">{where}</span>
    </button>
  );
}

/** Two or three choices in a row, the same look as the idle screen's. */
function Seg<T extends string>({ label, items, value, onPick, data }: { label: string; items: { key: T; label: string }[]; value: T; onPick: (v: T) => void; data: string }) {
  return (
    <div className="grid gap-1 rounded-[16px] bg-[var(--color-fill)] p-1" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
      {items.map((it) => { const on = it.key === value; return (
        <button key={it.key} type="button" role="radio" aria-checked={on} onClick={() => onPick(it.key)} {...{ [`data-pet-${data}`]: it.key }}
          className={cn("min-w-0 min-h-11 rounded-[12px] px-1 text-[13px] font-bold whitespace-nowrap transition-colors", on ? "bg-[var(--color-bg-2)] text-[var(--color-label)] shadow-sm" : "text-[var(--color-label-2)] hover:text-[var(--color-label)]")}>
          {it.label}
        </button>); })}
    </div>
  );
}

/**
 * Robot controls (the `pet-robot` add-on, lib/petRobot.ts): on Settings → Appearance and My profile → This device. Drawn only
 * while the property has the add-on. Everything is for this device: on or off, the dress (Auto, one of five work dresses or
 * one of four hero suits, each with its picture), its size on work screens, how lively it is, and the language Madz answers
 * in when you talk to it (lib/madz/reply.ts, 2026-12-24) and whether it answers aloud — here only, no longer in the bubble; and, with the weather add-on, whether it feels the weather (RobotWeather.tsx).
 * Changes apply at once.
 */
export function RobotControls() {
  const allowed = useFeature("pet-robot");
  const [p, setP] = useState<PetPrefs>(PET_DEFAULT);
  const [reply, setReplyState] = useState<ReplyPref>("auto");
  const [voice, setVoiceState] = useState<"on" | "off">("on");
  useEffect(() => { const sync = () => setVoiceState(voiceOn() ? "on" : "off"); sync(); window.addEventListener(VOICE_EVENT, sync); return () => window.removeEventListener(VOICE_EVENT, sync); }, []);
  useEffect(() => { const sync = () => setP(readPet()); sync(); window.addEventListener(PET_EVENT, sync); return () => window.removeEventListener(PET_EVENT, sync); }, []);
  useEffect(() => { const sync = () => setReplyState(readReply()); sync(); window.addEventListener(REPLY_EVENT, sync); return () => window.removeEventListener(REPLY_EVENT, sync); }, []);
  if (!allowed) return null;
  const set = (q: Partial<PetPrefs>) => setPet({ ...p, ...q });
  const work = OUTFITS.filter((o) => !o.hero), heroes = OUTFITS.filter((o) => o.hero);
  return (
    <div className="mt-6" data-robot-controls>
      <label className="flex items-center gap-3 rounded-2xl border border-[var(--color-separator)] p-3 min-h-[60px] cursor-pointer">
        <span className="h-9 w-9 shrink-0 rounded-xl grid place-items-center bg-[var(--color-fill)] text-[var(--color-label-2)]" aria-hidden><Bot size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">Pet robot</span>
          <span className="block text-[12.5px] text-steel">{p.on ? "On this device · it never blocks or changes anything" : "A little robot that walks your screens, dressed for each job"}</span>
        </span>
        <button type="button" role="switch" aria-checked={p.on} data-on={p.on ? "true" : "false"} className="switch shrink-0" onClick={() => set({ on: !p.on })} aria-label="Pet robot" data-pet-switch />
      </label>
      {p.on && (
        <div className="mt-3 space-y-4" data-pet-options>
          <div>
            <div className="mb-1 text-[13px] font-semibold text-[var(--color-label-2)]">Dress</div>
            <p className="mb-2 text-[12px] text-steel">Auto changes its dress to suit each screen. Pick one to keep it on everywhere.</p>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2" role="radiogroup" aria-label="Dress">
              <DressCard k="auto" label="Auto" where="Suits each screen" on={p.dress === "auto"} onPick={() => set({ dress: "auto" })} />
              {work.map((o) => <DressCard key={o.key} k={o.key} label={o.label} where={o.where} on={p.dress === o.key} onPick={() => set({ dress: o.key })} />)}
            </div>
            <div className="mt-3 mb-1 text-[13px] font-semibold text-[var(--color-label-2)]">Hero suits</div>
            <p className="mb-2 text-[12px] text-steel">On Auto it puts one on for the idle screen, a different one each time.</p>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2" role="radiogroup" aria-label="Hero suit">
              {heroes.map((o) => <DressCard key={o.key} k={o.key} label={o.label} where={o.where} on={p.dress === o.key} onPick={() => set({ dress: o.key })} />)}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <div className="mb-1 text-[13px] font-semibold text-[var(--color-label-2)]">Size on work screens</div>
              <p className="mb-2 text-[12px] text-steel">The idle screen always shows it big.</p>
              <Seg label="Size on work screens" items={SIZES} value={p.size} onPick={(v) => set({ size: v })} data="size" />
            </div>
            <div className="min-w-0">
              <div className="mb-1 text-[13px] font-semibold text-[var(--color-label-2)]">How lively</div>
              <p className="mb-2 text-[12px] text-steel">How often it picks something new to do.</p>
              <Seg label="How lively" items={PACES} value={p.pace} onPick={(v) => set({ pace: v })} data="pace" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <div className="mb-1 text-[13px] font-semibold text-[var(--color-label-2)]">Madz replies in</div>
            <p className="mb-2 text-[12px] text-steel">Double-tap the robot to talk to it, double-tap again to stop. Auto answers in the language you ask in; Mix is Tamil with the English words kept.</p>
            <Seg label="Madz replies in" items={REPLIES} value={reply} onPick={(v) => { setReply(v); setReplyState(v); }} data="reply" />
          </div>
          <div className="min-w-0">
            <div className="mb-1 text-[13px] font-semibold text-[var(--color-label-2)]">Madz’s voice</div>
            <p className="mb-2 text-[12px] text-steel">Speaks its answers aloud, or only shows them.</p>
            <Seg label="Madz's voice" items={VOICES} value={voice} onPick={(v) => { setVoice(v === "on"); setVoiceState(v); }} data="voice" />
          </div>
          </div>
          <RobotWeather on={p.weather} onPick={(weather) => set({ weather })} from={p.sky} onFrom={(sky) => set({ sky })} />
        </div>
      )}
    </div>
  );
}
