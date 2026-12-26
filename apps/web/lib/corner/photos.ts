/**
 * Dish thumbnails for the Staff corner's games (Kitchen Rush's pass) — kept on the device so a game can start with no line.
 *
 * - Up to 24 small thumbnails live in Cache Storage under `df-corner-v1` (the service worker's clean-up leaves `df-corner*` alone).
 * - A response is stored only when it is readable (`basic` / `cors`): an opaque response costs megabytes of quota in Chrome,
 *   so a photo that cannot be read is shown from the network but never kept.
 * - Offline and not kept → `null`, and the game draws a plate instead.
 * - Nothing here throws: a missing Cache Storage, a full quota or a failed fetch all end in the network URL or `null`.
 */
import { photoAt } from "@/lib/dishPhotos";
import type { CornerDish } from "@/lib/corner";

export const CORNER_CACHE = "df-corner-v1";
export const MAX_KEPT = 24;
/** A pass tile is ~100 CSS px wide: one 200 px step serves 2× screens. */
const THUMB_W = 200;

const objectUrls = new Map<string, string>();      // thumb url → object URL (one per photo, for the life of the page)
const inflight = new Map<string, Promise<string | null>>();

const online = () => typeof navigator === "undefined" || navigator.onLine !== false;
const hasCache = () => typeof caches !== "undefined" && typeof caches.open === "function";

async function toObjectUrl(thumb: string, r: Response): Promise<string | null> {
  try {
    const blob = await r.blob();
    if (!blob.size) return null;
    const u = URL.createObjectURL(blob);
    objectUrls.set(thumb, u);
    return u;
  } catch { return null; }
}

async function resolve(thumb: string): Promise<string | null> {
  const known = objectUrls.get(thumb);
  if (known) return known;

  let cache: Cache | null = null;
  if (hasCache()) { try { cache = await caches.open(CORNER_CACHE); } catch { cache = null; } }

  if (cache) {
    try {
      const hit = await cache.match(thumb);
      if (hit) { const u = await toObjectUrl(thumb, hit); if (u) return u; }
    } catch { /* fall through to the network */ }
  }

  if (!online()) return null;                      // not kept and no line: the caller draws a plate

  try {
    const r = await fetch(thumb, { mode: "cors" });
    if (!r.ok || r.type === "opaque" || r.type === "opaqueredirect") return thumb;   // shown from the network, never kept
    if (cache) {
      try {
        const kept = (await cache.keys()).length;
        if (kept < MAX_KEPT) await cache.put(thumb, r.clone());
      } catch { /* quota */ }
    }
    return (await toObjectUrl(thumb, r)) ?? thumb;
  } catch {
    // cross-origin without CORS headers, or the line dropped mid-way
    return online() ? thumb : null;
  }
}

/** The picture for one dish: an object URL (kept copy), the network URL, or `null` (offline and not kept — draw the plate). */
export function cornerPhoto(url: string | null | undefined): Promise<string | null> {
  if (!url) return Promise.resolve(null);
  if (url.startsWith("data:") || url.startsWith("blob:")) return Promise.resolve(url);
  const thumb = photoAt(url, THUMB_W);
  const known = objectUrls.get(thumb);
  if (known) return Promise.resolve(known);
  let p = inflight.get(thumb);
  if (!p) {
    p = resolve(thumb).finally(() => { inflight.delete(thumb); });
    inflight.set(thumb, p);
  }
  return p;
}

/** The same photo at the size of Menu Master's big plate: shown from the network once it has arrived, never kept (the thumbnail is what works offline). */
const BIG_W = 500;
export function loadBigPhoto(url: string | null | undefined): Promise<string | null> {
  if (!url || typeof Image === "undefined" || !online()) return Promise.resolve(null);
  const big = photoAt(url, BIG_W);
  if (big === photoAt(url, THUMB_W) || (navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData) return Promise.resolve(null);
  return new Promise((done) => {
    const im = new Image();
    im.decoding = "async";
    im.onload = () => done(big);
    im.onerror = () => done(null);
    im.src = big;
  });
}

/** Keep up to 24 of this menu's thumbnails while there is a line. Three at a time; never throws. */
export async function warmPhotos(menu: readonly Pick<CornerDish, "photo">[]): Promise<void> {
  if (!online() || !hasCache()) return;
  const urls = Array.from(new Set(menu.map((d) => d.photo).filter((u): u is string => !!u))).slice(0, MAX_KEPT);
  let i = 0;
  const worker = async () => {
    while (i < urls.length) {
      const u = urls[i++];
      if (!online()) return;
      try { await cornerPhoto(u); } catch { /* next one */ }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}
