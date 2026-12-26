"use client";
import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { setPropertyPlace } from "@/app/(app)/me/actions";
import { Button, cn } from "@/components/ui";
import { useFeature } from "@/components/shell/Features";
import { PET_SKY, type PetSkyFrom } from "@/lib/petRobot";
import { SEASON_LABEL, seasonAt, seasonSky } from "@/lib/weather/season";
import { SKIES, SKY_LABEL, type Sky, type WeatherNow } from "@/lib/weather/sky";

const FROM: [PetSkyFrom, string][] = [["real", "Real sky"], ["season", "By season"]];
const WHY = { place: "The owner can set where the property is, on this same screen. Then it follows the real sky.", source: "The weather service is not connected yet. You can still see each one below.", later: "No forecast just now. It asks again by itself." } as const;

/**
 * The robot and the weather, in the robot's settings (2026-12-25): on or off for this device, the real sky or one that suits the season, what the sky says now, and one tap to see
 * each weather. Drawn only while the property has the pet-weather add-on. The credit line is a condition of the free forecast.
 */
export function RobotWeather({ on, onPick, from, onFrom }: { on: boolean; onPick: (v: boolean) => void; from: PetSkyFrom; onFrom: (v: PetSkyFrom) => void }) {
  const allowed = useFeature("pet-weather");
  const [now, setNow] = useState<WeatherNow | null>(null);
  const [seen, setSeen] = useState<Sky | null>(null);
  const [finding, setFinding] = useState(false), [bad, setBad] = useState("");
  useEffect(() => {
    if (!allowed || !on || from !== "real") return;
    let gone = false;
    fetch("/api/weather", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((v: WeatherNow | null) => { if (!gone) setNow(v ?? { off: "later" }); }).catch(() => { if (!gone) setNow({ off: "later" }); });
    return () => { gone = true; };
  }, [allowed, on, from]);
  /* the owner, standing in the property: this device's place becomes the property's, and the robot shows the sky at once */
  const here = () => {
    setBad(""); setFinding(true);
    const fail = (t: string) => { setFinding(false); setBad(t); };
    if (!navigator.geolocation) return fail("This device cannot tell where it is.");
    navigator.geolocation.getCurrentPosition(async (p) => {
      try {
        const r = await setPropertyPlace(p.coords.latitude, p.coords.longitude);
        if (r.error) return fail(r.error);
        const a = await fetch("/api/weather", { cache: "no-store" }), v = (a.ok ? await a.json() : { off: "later" }) as WeatherNow;
        setNow(v); setFinding(false);
        if ("sky" in v && v.sky !== "off") window.dispatchEvent(new CustomEvent(PET_SKY, { detail: v.sky }));
      } catch { fail("Could not save. Check the internet and try again."); }
    }, (e) => fail(e.code === 1 ? "Location is blocked for this site. Allow it in the browser and try again." : "Could not find this device’s location. Try again."), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };
  if (!allowed) return null;
  const season = from === "season", t = Date.now();
  const pick = (k: PetSkyFrom) => { if (k === from) return; setSeen(null); onFrom(k); if (k === "season") window.dispatchEvent(new CustomEvent(PET_SKY, { detail: seasonSky(Date.now()) })); };
  const ask = on && !season && !!now && "off" in now && now.off === "place" && now.mine === true;
  return (
    <div data-pet-weather>
      <label className="flex min-h-11 items-center gap-3 cursor-pointer">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-[var(--color-label-2)]">Feels the weather</span>
          <span className="block text-[12px] text-steel" data-weather-now>
            {!on ? "Off on this device." : season ? `${SEASON_LABEL[seasonAt(t)]}: ${SKY_LABEL[seasonSky(t)].toLowerCase()} now. It changes by itself through the day.` : !now ? "Dresses for the weather outside, for a minute at a time." : "sky" in now ? `Outside now: ${now.words.toLowerCase()}, ${now.temp}°. ${now.sky === "off" ? "An ordinary sky, nothing to dress for." : "It dresses for it, for a minute at a time."}` : ask ? "Tell it once where the property is and it follows the real sky." : WHY[now.off]}
          </span>
        </span>
        <button type="button" role="switch" aria-checked={on} data-on={on ? "true" : "false"} className="switch shrink-0" onClick={() => onPick(!on)} aria-label="Feels the weather" data-weather-switch />
      </label>
      {on && <div className="mt-2 grid grid-cols-2 gap-1 rounded-[16px] bg-[var(--color-fill)] p-1" role="radiogroup" aria-label="Whose weather">
        {FROM.map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={from === k} data-weather-from={k} onClick={() => pick(k)}
            className={cn("min-w-0 min-h-11 rounded-[12px] px-2 text-[13px] font-bold transition-colors", from === k ? "bg-[var(--color-bg-2)] text-[var(--color-label)] shadow-sm" : "text-[var(--color-label-2)] hover:text-[var(--color-label)]")}>{label}</button>))}
      </div>}
      {ask && <Button type="button" variant="outline" className="mt-2 w-full sm:w-auto" loading={finding} onClick={here} data-weather-here><MapPin size={16} /> I am at the property: use this location</Button>}
      {ask && bad && <p role="alert" className="mt-2 text-[12px] font-semibold text-[var(--color-red)]">{bad}</p>}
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
