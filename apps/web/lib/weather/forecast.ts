/** Reading MET Norway's answer (lib/weather/met.ts asks for it). Pure, so it is tested without the network. */
export type Step = { at: number; symbol: string; temp: number; wind: number };
export type Forecast = Step[];

/** Where the property is: the place its owner set (0086, also the selfie punch's), else the older one from Neighbours (0007). */
export function placeOf(r: { attend_lat?: unknown; attend_lng?: unknown; lat?: unknown; lng?: unknown }): [unknown, unknown] {
  return r.attend_lat != null && r.attend_lng != null ? [r.attend_lat, r.attend_lng] : [r.lat, r.lng];
}

/** "lat,lng" to two decimals (about a kilometre), or null when the property has no usable place */
export function roundPlace(lat: unknown, lng: unknown): string | null {
  if (lat === null || lat === undefined || lng === null || lng === undefined || lat === "" || lng === "") return null;
  const a = Number(lat), b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180 || (a === 0 && b === 0)) return null;
  return `${a.toFixed(2)},${b.toFixed(2)}`;
}
/** the hour in India, 0–23 */
export const fmtHour = (now: number): number => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(now));

type Raw = { properties?: { timeseries?: { time?: string; data?: { instant?: { details?: { air_temperature?: number; wind_speed?: number } }; next_1_hours?: { summary?: { symbol_code?: string } }; next_6_hours?: { summary?: { symbol_code?: string } } } }[] } };
/** the first day of steps; null when it is not a forecast */
export function readForecast(v: unknown): Forecast | null {
  const rows = (v as Raw | null)?.properties?.timeseries;
  if (!Array.isArray(rows)) return null;
  const out: Forecast = [];
  for (const r of rows.slice(0, 24)) {
    const at = Date.parse(r?.time ?? ""), d = r?.data, temp = d?.instant?.details?.air_temperature, wind = d?.instant?.details?.wind_speed ?? 0, symbol = d?.next_1_hours?.summary?.symbol_code ?? d?.next_6_hours?.summary?.symbol_code;
    if (Number.isFinite(at) && typeof temp === "number" && typeof wind === "number" && typeof symbol === "string") out.push({ at, symbol, temp, wind });
  }
  return out.length ? out : null;
}
