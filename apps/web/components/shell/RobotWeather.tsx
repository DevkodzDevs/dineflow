"use client";
import { useEffect, useState } from "react";
import { cn } from "@/components/ui";
import { useFeature } from "@/components/shell/Features";
import { PET_SKY } from "@/lib/petRobot";
import { SKIES, SKY_LABEL, type Sky, type WeatherNow } from "@/lib/weather/sky";

const WHY = { place: "Set the property’s location (Settings → Attendance) and it follows the real sky.", source: "The weather service is not connected yet. You can still see each one below.", later: "No forecast just now. It asks again by itself." } as const;

/**
 * The robot and the weather, in the robot's settings (2026-12-25): on or off for this device, what the sky says now, and one tap to see
 * each weather. Drawn only while the property has the pet-weather add-on. The credit line is a condition of the free forecast.
 */
export function RobotWeather({ on, onPick }: { on: boolean; onPick: (v: boolean) => void }) {
  const allowed = useFeature("pet-weather");
  const [now, setNow] = useState<WeatherNow | null>(null);
  const [seen, setSeen] = useState<Sky | null>(null);
  useEffect(() => {
    if (!allowed || !on) return;
    let gone = false;
    fetch("/api/weather", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((v: WeatherNow | null) => { if (!gone) setNow(v ?? { off: "later" }); }).catch(() => { if (!gone) setNow({ off: "later" }); });
    return () => { gone = true; };
  }, [allowed, on]);
  if (!allowed) return null;
  return (
    <div data-pet-weather>
      <label className="flex min-h-11 items-center gap-3 cursor-pointer">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-[var(--color-label-2)]">Feels the weather</span>
          <span className="block text-[12px] text-steel" data-weather-now>
            {!on ? "Off on this device." : !now ? "Dresses for the weather outside, for a minute at a time." : "sky" in now ? `Outside now: ${now.words.toLowerCase()}, ${now.temp}°. ${now.sky === "off" ? "An ordinary sky, nothing to dress for." : "It dresses for it, for a minute at a time."}` : WHY[now.off]}
          </span>
        </span>
        <button type="button" role="switch" aria-checked={on} data-on={on ? "true" : "false"} className="switch shrink-0" onClick={() => onPick(!on)} aria-label="Feels the weather" data-weather-switch />
      </label>
      {on && <>
        <div className="mt-2 grid grid-cols-4 sm:grid-cols-7 gap-1 rounded-[16px] bg-[var(--color-fill)] p-1" role="group" aria-label="See a weather now">
          {SKIES.map((k) => (
            <button key={k} type="button" data-weather-see={k} onClick={() => { setSeen(k); window.dispatchEvent(new CustomEvent(PET_SKY, { detail: k })); }}
              className={cn("min-w-0 min-h-11 rounded-[12px] px-1 text-[13px] font-bold whitespace-nowrap transition-colors", seen === k ? "bg-[var(--color-bg-2)] text-[var(--color-label)] shadow-sm" : "text-[var(--color-label-2)] hover:text-[var(--color-label)]")}>
              {SKY_LABEL[k]}
            </button>))}
        </div>
        <p className="mt-2 text-[12px] text-steel">Tap one to see it now. Real weather: <a className="underline" href="https://www.met.no/en" target="_blank" rel="noreferrer">MET Norway</a>, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
      </>}
    </div>
  );
}
