import "server-only";
import { fmtHour, readForecast, roundPlace, type Forecast } from "./forecast";
import { skyFrom, wordsFor, type WeatherNow } from "./sky";

/**
 * The real weather over a property, from the Norwegian Meteorological Institute (MET Norway): free also for commercial use, CC BY 4.0,
 * so the settings carry its credit line. Its terms (https://docs.api.met.no/doc/TermsOfService): say who asks, with a website or an
 * email (`WEATHER_CONTACT`; without it nothing is ever asked and the weather stays off), at most four decimals (we send two,
 * about a kilometre), never again before the answer's own Expires, then with If-Modified-Since. Nothing about the property but
 * that rounded spot leaves the server.
 */
const URL_ = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
type Kept = { until: number; modified: string | null; data: Forecast | null };
const kept = new Map<string, Kept>(), asking = new Map<string, Promise<Kept>>();

async function ask(key: string, contact: string): Promise<Kept> {
  const old = kept.get(key), now = Date.now(), [lat, lon] = key.split(",");
  const again = (min: number): Kept => ({ until: now + min * 60_000, modified: old?.modified ?? null, data: old?.data ?? null });
  let out: Kept;
  try {
    const r = await fetch(`${URL_}?lat=${lat}&lon=${lon}`, { cache: "no-store", signal: AbortSignal.timeout(5000), headers: { "User-Agent": `DineFlow/1.0 ${contact}`, ...(old?.modified && old.data ? { "If-Modified-Since": old.modified } : {}) } });
    const said = Date.parse(r.headers.get("expires") ?? ""), until = Math.min(now + 2 * 3600_000, Math.max(now + 5 * 60_000, Number.isFinite(said) ? said : now + 30 * 60_000));
    if (r.status === 304 && old) out = { ...old, until };
    else if (r.ok) { const data = readForecast(await r.json()); out = data ? { until, modified: r.headers.get("last-modified"), data } : again(30); }
    else { console.error("weather: the forecast service answered", r.status); out = again(r.status === 429 || r.status === 403 ? 60 : 15); }
  } catch { out = again(10); }
  if (kept.size > 500) kept.clear();
  kept.set(key, out);
  return out;
}

export async function weatherAt(lat: unknown, lng: unknown, now = Date.now()): Promise<WeatherNow> {
  const key = roundPlace(lat, lng), contact = process.env.WEATHER_CONTACT?.trim();
  if (!contact) return { off: "source" };
  if (!key) return { off: "place" };
  let k = kept.get(key);
  if (!k || k.until <= now) {
    let p = asking.get(key);
    if (!p) { p = ask(key, contact).finally(() => asking.delete(key)); asking.set(key, p); }
    k = await p;
  }
  const at = k.data?.filter((s) => s.at <= now + 5 * 60_000).at(-1);
  if (!at || now - at.at > 3 * 3600_000) return { off: "later" };
  return { sky: skyFrom({ ...at, hour: fmtHour(now) }), temp: Math.round(at.temp), words: wordsFor(at.symbol) };
}
