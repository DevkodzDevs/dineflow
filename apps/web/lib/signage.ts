/**
 * Signage (0218) — the property's own pictures and videos playing on its TVs, in a loop. The parts that are arithmetic or
 * shapes, kept here so the settings page, the TV and the tests share one copy. See docs/sections/signage.md.
 */

export type SignKind = "image" | "video";
export type Transition = "fade" | "slide" | "none";
export type Fit = "cover" | "contain";
export type Orientation = "landscape" | "portrait_left" | "portrait_right";

/** A file in the library (signage_media). `path` is the object's name in the public bucket `signage`. */
export type SignMedia = {
  id: string; kind: SignKind; name: string; path: string; bytes: number; mime: string;
  width: number | null; height: number | null; duration_ms: number | null; created_at: string;
};
/** One step of a loop: a file, and for a picture its own seconds (null: the loop's). */
export type LoopItem = { id?: string; media_id: string; seconds: number | null };
export type Loop = { id: string; name: string; loop: boolean; transition: Transition; fit: Fit; seconds: number; updated_at: string; items: LoopItem[] };
export type SignScreen = { id: string; name: string; key: string; playlist_id: string | null; orientation: Orientation; last_seen_at: string | null };
/** signage_board(): the whole settings page. */
export type SignBoard = { screens: SignScreen[]; playlists: Loop[]; media: SignMedia[]; used: number; cap: number; at: string };

/** What the TV plays (signage_feed). A picture's `seconds` is already the item's own or the loop's. */
export type FeedItem = { id: string; kind: SignKind; path: string; mime: string; bytes: number; seconds: number; duration_ms: number | null };
export type SignFeed = {
  version: string; name: string; logo: string | null;
  screen: { id: string; name: string; orientation: Orientation };
  playlist: { id: string; name: string; loop: boolean; transition: Transition; fit: Fit; seconds: number } | null;
  items: FeedItem[]; at: string;
};
/** The TV asks with the version it has; nothing changed answers this. */
export type FeedSame = { same: true; at: string };

export const SIGNAGE_BUCKET = "signage";
export const SIGN_FILE_MAX = 52428800;                 // the bucket's limit, and Supabase Free's for any one file
export const SIGN_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm"] as const;
export const SIGN_ACCEPT = SIGN_MIMES.join(",");
export const SIGN_POLL_MS = 30000;                     // a change in Settings reaches the TV within this
export const IMAGE_MAX_EDGE = 1920;                    // a picture is shrunk to this before it is sent: a TV is 1080p
export const ONLINE_MS = 2.5 * 60 * 1000;              // the feed notes last_seen at most once a minute; two misses = offline
export const KEY_RE = /^[0-9a-f]{16,64}$/;
export const TRANSITIONS: { key: Transition; label: string }[] = [{ key: "fade", label: "Fade" }, { key: "slide", label: "Slide" }, { key: "none", label: "None" }];
export const FITS: { key: Fit; label: string }[] = [{ key: "cover", label: "Fill the screen" }, { key: "contain", label: "Show whole picture" }];
export const ORIENTATIONS: { key: Orientation; label: string }[] = [
  { key: "landscape", label: "Landscape" }, { key: "portrait_left", label: "Portrait — picture turned left" }, { key: "portrait_right", label: "Portrait — picture turned right" },
];

/** The address anyone (a TV, a thumbnail) reads a file at. Each part of the path is encoded; the slashes stay. */
export const mediaUrl = (supabaseUrl: string, path: string) =>
  `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${SIGNAGE_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;

/** A name safe for the bucket: letters, digits, dot, dash, underscore; never empty. */
export const safeFileName = (name: string) => (name.normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+/, "").slice(0, 80) || "file");

/** What kind a file is, or null when a TV cannot show it. */
export const kindOf = (mime: string): SignKind | null =>
  (SIGN_MIMES as readonly string[]).includes(mime) ? (mime.startsWith("video/") ? "video" : "image") : null;

/** The next step after `i` of `n`: the first again when the loop repeats, -1 when a Play-once loop has ended. */
export function nextIndex(i: number, n: number, loop: boolean): number {
  if (n <= 0) return -1;
  if (i + 1 < n) return i + 1;
  return loop ? 0 : -1;
}

/** How long a step may run before the TV moves on regardless: a picture its seconds; a video its length and a margin
 *  (it normally ends itself — this only rescues a video that stalls or never says it ended), ten minutes when unknown. */
export function holdMs(item: Pick<FeedItem, "kind" | "seconds" | "duration_ms">): number {
  if (item.kind === "image") return Math.max(2, item.seconds) * 1000;
  return item.duration_ms && item.duration_ms > 0 ? item.duration_ms + 8000 : 10 * 60 * 1000;
}

/** A loop's total length in seconds, for the page: pictures by their seconds, videos by their length (unknown: 0). */
export function loopSeconds(items: LoopItem[], media: Map<string, SignMedia>, seconds: number): number {
  let s = 0;
  for (const it of items) {
    const m = media.get(it.media_id); if (!m) continue;
    s += m.kind === "video" ? Math.round((m.duration_ms ?? 0) / 1000) : (it.seconds ?? seconds);
  }
  return s;
}

/** The order to download a loop's files in: from the step about to play, round to the one before it. Each file once. */
export function downloadOrder<T extends { path: string }>(items: T[], from: number): T[] {
  const n = items.length; if (!n) return [];
  const out: T[] = []; const seen = new Set<string>();
  for (let k = 0; k < n; k++) { const it = items[(((from + k) % n) + n) % n]; if (!seen.has(it.path)) { seen.add(it.path); out.push(it); } }
  return out;
}

/** The kept files this TV no longer plays — to delete from the device, so its storage does not fill with old ads. */
export const staleKept = (kept: string[], wanted: string[]) => { const w = new Set(wanted); return kept.filter((u) => !w.has(u)); };

/** A TV mounted on its side: the page is drawn turned by this many degrees, its width and height swapped. */
export const turnFor = (o: Orientation): 0 | 90 | -90 => (o === "portrait_left" ? -90 : o === "portrait_right" ? 90 : 0);

/** Whether a TV has asked for its feed lately. */
export function screenStatus(lastSeen: string | null, now: number): "online" | "offline" | "never" {
  if (!lastSeen) return "never";
  const t = Date.parse(lastSeen);
  return Number.isFinite(t) && now - t < ONLINE_MS ? "online" : "offline";
}

/** A picture's size after shrinking to fit within `max` on its longer side (never enlarged). */
export function fitWithin(w: number, h: number, max = IMAGE_MAX_EDGE): { w: number; h: number; scaled: boolean } {
  if (!(w > 0 && h > 0)) return { w, h, scaled: false };
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k), scaled: k < 1 };
}

/** 12.3 MB / 840 KB — for the library and the space bar. */
export function fmtSize(bytes: number): string {
  if (!(bytes > 0)) return "0 KB";
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** 0:15, 2:05, 1:02:03 — a video's or a loop's length. */
export function fmtLength(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}
