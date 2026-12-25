/**
 * The weather in the app (2026-12-25 — the `pet-weather` add-on, packages/shared/src/features.ts): from what the forecast
 * says over the property to one of seven skies the robot feels (lib/pet-robot/weather.ts), and when to show it. Pure: the
 * forecast is fetched in met.ts on the server, the robot and the settings only read this.
 */
export const SKIES = ["rain", "storm", "sun", "wind", "mist", "night", "snow"] as const;
/** "off": an ordinary sky, nothing to show */
export type Sky = (typeof SKIES)[number] | "off";
export const isSky = (v: unknown): v is Sky => v === "off" || (typeof v === "string" && (SKIES as readonly string[]).includes(v));
export const SKY_LABEL: Record<Exclude<Sky, "off">, string> = { rain: "Rain", storm: "Thunder", sun: "Hot sun", wind: "Wind", mist: "Cold mist", night: "Clear night", snow: "Snow" };

export type Reading = { symbol: string; temp: number; wind: number; hour: number };
/** what /api/weather answers: the sky, or why there is none */
export type WeatherNow = { sky: Sky; temp: number; words: string } | { off: "place" | "source" | "later"; mine?: boolean };

/**
 * `symbol` is MET Norway's (https://github.com/metno/weathericons — "lightrainshowers_day"; two of theirs are spelt with a double s),
 * `temp` °C, `wind` m/s, `hour` in India (0–23). What falls wins over what blows, and that over how warm it is.
 */
export function skyFrom({ symbol, temp, wind, hour }: Reading): Sky {
  const [name, part] = symbol.toLowerCase().split("_"), night = part ? part !== "day" : hour >= 19 || hour < 6;
  if (name.includes("thunder")) return "storm";
  if (/snow|sleet/.test(name)) return "snow";
  if (name.includes("rain")) return "rain";
  if (wind >= 8) return "wind";
  if (name === "fog" || temp <= 17) return "mist";
  if (!/^(clearsky|fair|partlycloudy)$/.test(name)) return "off";
  if (night) return "night";
  return temp >= 31 ? "sun" : "off";
}

const WORDS: [RegExp, string][] = [[/thunder/, "Thunder"], [/sleet/, "Sleet"], [/heavysnow/, "Heavy snow"], [/lights?snow/, "Light snow"], [/snow/, "Snow"], [/heavyrain/, "Heavy rain"], [/lightrain/, "Light rain"], [/rain/, "Rain"],
  [/fog/, "Fog"], [/partlycloudy/, "Partly cloudy"], [/cloudy/, "Cloudy"], [/fair/, "Fair"], [/clearsky/, "Clear"]];
export const wordsFor = (symbol: string): string => WORDS.find(([re]) => re.test(symbol))?.[1] ?? "Ordinary weather";

/** On a work screen the weather comes, stays this long and eases off; the same sky comes back only after the rest. */
export const STAY = 75_000, REST = 40 * 60_000;
export type Shown = { sky: Sky; at: number } | null;
/** should this sky be shown now? A new one at once, the same one after its rest. */
export const due = (last: Shown, sky: Sky, now: number): boolean => sky !== "off" && (!last || last.sky !== sky || now - last.at >= REST || now < last.at);
export function parseShown(raw: string | null): Shown {
  try { const v = JSON.parse(raw || "null") as { sky?: unknown; at?: unknown } | null; return v && isSky(v.sky) && typeof v.at === "number" && Number.isFinite(v.at) ? { sky: v.sky, at: v.at } : null; } catch { return null; }
}
