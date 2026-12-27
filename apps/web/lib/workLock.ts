/**
 * The work area (0256): staff work within it, the owner anywhere, a manager outside only when the owner allows it. The database
 * decides and refuses (`_work_level`, `_request_gate`); this is what the screens share — the words, the paths that stay open,
 * and the same sum for a device with no internet, which has only its own GPS to go by.
 */
export type WorkLevel = "all" | "view" | "check" | "outside" | "punch";
export type WorkState = { lock: "off" | "watch" | "on"; level: WorkLevel; radius: number; distance: number | null; again: boolean };
export type Place = { lat: number; lng: number; radius: number };

/** Nothing of the property's opens at these. "view" opens everything and changes nothing. */
export const isLockedLevel = (l: WorkLevel | null | undefined) => l === "check" || l === "outside" || l === "punch";
/** The database's refusal (code PT403), wherever it surfaces. */
export const isWorkLocked = (msg: string | null | undefined) => /^work is locked:/i.test((msg ?? "").trim());

/** A person's own pages, open anywhere: `_work_open` lets what they ask through. */
const OPEN = new Set(["home", "me", "attendance", "chat", "help", "about", "account"]);
export const openWhenLocked = (path: string) => OPEN.has(path.split(/[/?#]/)[1] ?? "");

export function metres(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = (d: number) => (d * Math.PI) / 180;
  const x = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(x))));
}
/** One reading against the place — work_here's rule: the phone's own doubt is given it, up to 150 m; a rough one says nothing. */
export function judge(p: Place, lat: number, lng: number, accuracy: number): "in" | "out" | "unsure" {
  const d = metres(p.lat, p.lng, lat, lng), acc = Math.max(0, accuracy || 0);
  if (acc <= 500 && d - Math.min(acc, 150) <= p.radius) return "in";
  return d - acc > p.radius ? "out" : "unsure";
}

export const far = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${m} m`);

const fits = (lat: number, lng: number) => (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? { lat: +lat.toFixed(6), lng: +lng.toFixed(6) } : null);
/** A place out of what an owner pastes: a Google Maps link, or "12.97, 77.59". The pin (!3d…!4d…) before the map's middle (@…). */
export function placeFromText(text: string): { lat: number; lng: number } | null {
  let t = text.trim(); try { t = decodeURIComponent(t); } catch { /* as typed */ }
  const n = "(-?\\d{1,3}\\.\\d+)";
  for (const re of [new RegExp(`!3d${n}!4d${n}`), new RegExp(`[?&/](?:q|query|ll|destination|daddr|center)=(?:loc:)?${n},\\s*\\+?${n}`), new RegExp(`/(?:search|place)/${n},\\s*\\+?${n}`), new RegExp(`@${n},${n}`), new RegExp(`^${n}\\s*[, ]\\s*${n}$`)]) {
    const m = re.exec(t); if (m) return fits(Number(m[1]), Number(m[2]));
  }
  return null;
}
/** Google's short share links, which carry no place until they are followed. Only these hosts are ever asked. */
export function isShortMapLink(text: string): boolean {
  try { const u = new URL(text.trim()); return u.protocol === "https:" && (u.hostname === "maps.app.goo.gl" || (u.hostname === "goo.gl" && u.pathname.startsWith("/maps/"))); } catch { return false; }
}

/** The cookie that says "this browser is the property's own computer" (work_devices). httpOnly. */
export const WORK_COOKIE = "df-work";
