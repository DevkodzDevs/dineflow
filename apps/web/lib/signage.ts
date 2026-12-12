/**
 * Signage (0218) — the property's own pictures and videos playing on its TVs, in a loop. The parts that are arithmetic or
 * shapes, kept here so the settings page, the TV and the tests share one copy. See docs/sections/signage.md.
 */

export type SignKind = "image" | "video" | "audio";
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
/** A time on one TV's week (0219): days a bit each (Monday 1 … Sunday 64), from and to in minutes after midnight, India
 *  time; `end` before `start` runs past midnight into the next day. In that time the TV plays `playlist_id`. */
export type Slot = { id?: string; days: number; start: number; end: number; playlist_id: string };
export type SignScreen = {
  id: string; name: string; key: string; playlist_id: string | null; orientation: Orientation; last_seen_at: string | null; slots: Slot[];
  /** Sound (0229) — absent from an answer older than 0229. `music_id` is the music loop it plays; `seq` counts the Remote's presses;
   *  `now` is what the TV last reported, taken at `now_at`; `topic` is the private Realtime channel the Remote joins. */
  music_id?: string | null; video_sound?: boolean; volume?: number; playing?: boolean; seq?: number;
  now?: NowPlaying | null; now_at?: string | null; topic?: string;
};
/** signage_board(): the whole settings page. `music` is absent from an answer older than 0229. */
export type SignBoard = { screens: SignScreen[]; playlists: Loop[]; media: SignMedia[]; used: number; cap: number; at: string; music?: MusicLoop[] };

// ─────────────────────────── music (0229) ───────────────────────────

/** What a music loop does at the end of its songs: go round again, stay on the one song, or stop (Play once). */
export type RepeatMode = "all" | "one" | "off";
/** A music loop as the page reads it. `items` are media ids (kind audio), in order — a media id identifies a song everywhere. */
export type MusicLoop = { id: string; name: string; shuffle: boolean; repeat: RepeatMode; crossfade: number; updated_at: string; items: string[] };
/** A song as the TV plays it. `id` is the media id. */
export type FeedTrack = { id: string; kind: "audio"; path: string; mime: string; bytes: number; duration_ms: number | null; name: string };
/** A music loop as the TV plays it. */
export type FeedMusic = { id: string; name: string; shuffle: boolean; repeat: RepeatMode; crossfade: number; items: FeedTrack[] };
/** What the Remote may ask of a TV (signage_remote). `state` only reads; `skip` and `show` act on pictures and videos. */
export type RemoteOp = "state" | "play" | "pause" | "volume" | "next" | "prev" | "jump" | "seek" | "skip" | "show";
/** The last command the Remote sent: `seq` is the TV's press counter, `item` a media id (jump, show), `value` a volume or seconds. */
export type RemoteCmd = { seq: number; op: RemoteOp; item: string | null; value: number | null; at: string };
/** What the TV should be doing about sound: play or pause, the volume (0–100), and the last command. */
export type RemoteState = { seq: number; playing: boolean; volume: number; cmd: RemoteCmd | null };
/** What the TV says it is doing. `blocked`: the browser refused sound until a tap. `video`: a sound video has the music paused. */
export type NowState = "playing" | "paused" | "blocked" | "ended" | "video" | "idle";
/** The TV's report (signage_now). `pos` and `dur` are seconds; `vol_fixed`: the device's volume cannot be set from the page
 *  (iOS); `line`: the TV has joined its Realtime channel. */
export type NowPlaying = { state: NowState; item: string | null; pos: number; dur: number | null; vol_fixed?: boolean; line?: boolean };

/** What the TV plays (signage_feed). A picture's `seconds` is already the item's own or the loop's. */
export type FeedItem = { id: string; kind: SignKind; path: string; mime: string; bytes: number; seconds: number; duration_ms: number | null };
export type FeedPlaylist = { id: string; name: string; loop: boolean; transition: Transition; fit: Fit; seconds: number };
/** A loop as the TV plays it. */
export type FeedLoop = { playlist: FeedPlaylist | null; items: FeedItem[] };
export type SignFeed = {
  version: string; name: string; logo: string | null;
  screen: { id: string; name: string; orientation: Orientation; video_sound?: boolean };
  /** The TV's own loop — what it plays outside its times. */
  playlist: FeedPlaylist | null;
  items: FeedItem[];
  /** Its times (0219) and every other loop they name. Absent from a feed older than 0219. */
  slots?: Slot[]; loops?: FeedLoop[];
  /** Sound (0229), absent from a feed older than 0229. `music`: the TV's music loop, null when none. `remote`: null when the TV
   *  has no sound set. `rt`: the private Realtime channel to join, only when the TV has sound and Realtime is on. */
  music?: FeedMusic | null; remote?: RemoteState | null; rt?: { topic: string; private: boolean } | null;
  at: string;
};
/** The TV asks with the version it has; nothing changed answers this (with the Remote's state when the TV has sound). */
export type FeedSame = { same: true; at: string; remote?: RemoteState };

export const SIGNAGE_BUCKET = "signage";
export const SIGN_FILE_MAX = 52428800;                 // the bucket's limit, and Supabase Free's for any one file
export const SIGN_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm",
  "audio/mpeg", "audio/mp4", "audio/aac", "audio/ogg", "audio/wav", "audio/webm"] as const;
export const SIGN_ACCEPT = `${SIGN_MIMES.join(",")},.mp3,.m4a,.aac,.ogg,.oga,.wav`;   // the extensions too: some browsers name a song's type oddly or not at all
export const SIGN_POLL_MS = 30000;                     // a change in Settings reaches the TV within this
export const SIGN_POLL_FAST_MS = 10000;                // a TV whose Remote line is wanted but not joined asks this often
export const CMD_FRESH_MS = 60000;                     // a Remote press older than this is stale: a TV waking up does not replay it
export const TOPIC_RE = /^sgn:[0-9a-f]{32}$/;          // a TV's private Realtime channel (_signage_topic in 0229)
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

/** What kind a file is, or null when a TV cannot show or play it. */
export const kindOf = (mime: string): SignKind | null =>
  (SIGN_MIMES as readonly string[]).includes(mime) ? (mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "image") : null;

const MIME_ALIASES: Record<string, string> = {
  "audio/x-m4a": "audio/mp4", "audio/m4a": "audio/mp4",
  "audio/mp3": "audio/mpeg", "audio/mpeg3": "audio/mpeg", "audio/x-mpeg": "audio/mpeg",
  "audio/x-wav": "audio/wav", "audio/wave": "audio/wav", "audio/vnd.wave": "audio/wav",
  "audio/vnd.dlna.adts": "audio/aac", "audio/x-aac": "audio/aac",
  "audio/opus": "audio/ogg", "image/jpg": "image/jpeg",
};
const MIME_BY_EXT: Record<string, string> = {
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", wav: "audio/wav",
  webm: "video/webm", mp4: "video/mp4", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
};
/** The bucket's name for a file's type: a browser's other names for the same thing are mapped to it (Chrome says audio/x-m4a for
 *  a .m4a, which the bucket refuses); a type that is empty or application/octet-stream is decided by the file's extension
 *  (a .webm with no type is a video); parameters ("; codecs=…") are dropped; anything else comes back lowercased as given. */
export function canonicalMime(name: string, type: string): string {
  const t = (type ?? "").split(";")[0].trim().toLowerCase();
  if (!t || t === "application/octet-stream") {
    const ext = /\.([A-Za-z0-9]+)$/.exec((name ?? "").trim())?.[1]?.toLowerCase() ?? "";
    return MIME_BY_EXT[ext] ?? t;
  }
  return MIME_ALIASES[t] ?? t;
}

/** A song's name for a list: without its extension or a leading track number ("01 - ", "01. ", "1_"), underscores as spaces.
 *  Never empty: the file's own name, then "Song". */
export function songTitle(name: string): string {
  const raw = (name ?? "").trim();
  const t = raw.replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/^\d{1,3}\s*[-._)]+\s*/, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  return t || raw || "Song";
}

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

// ─────────────────────────── schedules (0219) ───────────────────────────

export const WEEK_MIN = 7 * 1440;
export const SLOTS_MAX = 24;
const IST_MS = 330 * 60 * 1000;                         // India has one zone and no summer time
export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const EVERY_DAY = 127, WEEKDAYS = 31, WEEKEND = 96;

/** The minute of the week in India at `ms` (Monday 00:00 = 0). */
export function weekMinuteIST(ms: number): number {
  const d = new Date(ms + IST_MS);
  return ((d.getUTCDay() + 6) % 7) * 1440 + d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** A time's stretches of the week, [from, to) in minutes from Monday 00:00 — one per day ticked; past midnight it runs
 *  into the next day, and past Sunday midnight it carries on from Monday 00:00 (the database splits it the same way). */
export function slotSpans(s: Pick<Slot, "days" | "start" | "end">): [number, number][] {
  const len = (((s.end - s.start) % 1440) + 1440) % 1440;
  const out: [number, number][] = [];
  if (!len) return out;
  for (let d = 0; d < 7; d++) {
    if (!((s.days >> d) & 1)) continue;
    const lo = d * 1440 + s.start, hi = lo + len;
    if (hi <= WEEK_MIN) out.push([lo, hi]);
    else { out.push([lo, WEEK_MIN]); out.push([0, hi - WEEK_MIN]); }
  }
  return out;
}

/** The first two times (1-based, as the database counts them) that share a minute of the week, or null. */
export function overlapOf(slots: Pick<Slot, "days" | "start" | "end">[]): [number, number] | null {
  const spans = slots.map(slotSpans);
  for (let a = 0; a < slots.length; a++)
    for (let b = a + 1; b < slots.length; b++)
      if (spans[a].some(([lo1, hi1]) => spans[b].some(([lo2, hi2]) => lo1 < hi2 && lo2 < hi1))) return [a + 1, b + 1];
  return null;
}

/** The time playing at a minute of the week, or null (the TV's own loop then). */
export function slotAt<T extends Pick<Slot, "days" | "start" | "end">>(slots: T[], weekMinute: number): T | null {
  for (const s of slots) if (slotSpans(s).some(([lo, hi]) => weekMinute >= lo && weekMinute < hi)) return s;
  return null;
}

/** What the TV plays at `ms`: a time's loop when one covers that minute (and its loop came with the feed), else its own. */
export function loopAt(feed: Pick<SignFeed, "playlist" | "items" | "slots" | "loops">, ms: number): FeedLoop & { slot: Slot | null } {
  const own = { playlist: feed.playlist, items: feed.items, slot: null };
  const s = slotAt(feed.slots ?? [], weekMinuteIST(ms));
  if (!s) return own;
  if (s.playlist_id === feed.playlist?.id) return { ...own, slot: s };
  const l = (feed.loops ?? []).find((x) => x.playlist?.id === s.playlist_id);
  return l ? { playlist: l.playlist, items: l.items, slot: s } : own;
}

/** "07:30" ⇄ 450 — the value of an <input type="time">. */
export const toHM = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export function fromHM(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim()); if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

/** 7:00 am, 12:30 pm, 12:00 am — how a time is read out in India. */
export function fmtClock(min: number): string {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** Every day · Mon–Fri · Sat, Sun · Mon, Wed, Fri · Tue–Thu, Sat — runs of three or more days are joined with a dash. */
export function daysLabel(days: number): string {
  if ((days & EVERY_DAY) === EVERY_DAY) return "Every day";
  const on = DAY_NAMES.map((_, d) => ((days >> d) & 1) === 1);
  const parts: string[] = [];
  for (let d = 0; d < 7; ) {
    if (!on[d]) { d++; continue; }
    let e = d; while (e + 1 < 7 && on[e + 1]) e++;
    if (e - d >= 2) parts.push(`${DAY_NAMES[d]}–${DAY_NAMES[e]}`);
    else for (let k = d; k <= e; k++) parts.push(DAY_NAMES[k]);
    d = e + 1;
  }
  return parts.join(", ");
}

/** "Mon–Fri · 7:00 am – 11:00 am" (past midnight: "… – 2:00 am next day"). */
export const slotLabel = (s: Pick<Slot, "days" | "start" | "end">) =>
  `${daysLabel(s.days)} · ${fmtClock(s.start)} – ${fmtClock(s.end)}${s.end < s.start ? " next day" : ""}`;

// ─────────────────────────── music (0229) ───────────────────────────

/** A string to a 32-bit number (FNV-1a) — the seed a TV's shuffle starts from. */
export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** A small seeded random number generator (mulberry32): the same seed gives the same run of numbers in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A shuffled order of 0 … n-1: the same for the same seed, so a TV that reloads goes on in the same order. `first`, when it
 *  is one of them, is put at the front (the song that was playing). */
export function shuffleOrder(n: number, seed: number, first?: number): number[] {
  const len = Math.max(0, Math.floor(n)); const a = Array.from({ length: len }, (_, i) => i);
  const rnd = mulberry32(seed);
  for (let i = len - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (first !== undefined && Number.isInteger(first) && first >= 0 && first < len) { a.splice(a.indexOf(first), 1); a.unshift(first); }
  return a;
}

/** The order a music loop plays in: as listed, or shuffled by the seed (with `first` in front). */
export const musicOrder = (n: number, shuffle: boolean, seed: number, first?: number): number[] =>
  shuffle ? shuffleOrder(n, seed, first) : Array.from({ length: Math.max(0, Math.floor(n)) }, (_, i) => i);

/** The place in the order after `pos` of `n`. A song that ends by itself: Repeat one stays, Repeat all goes round, Play once
 *  (off) returns -1 after the last. The Remote's Next (`manual`) always moves on, and goes round. n = 0: -1. */
export function nextTrack(pos: number, n: number, repeat: RepeatMode, manual: boolean): number {
  if (n <= 0) return -1;
  if (manual) return (pos + 1) % n;
  if (repeat === "one") return pos;
  if (pos + 1 < n) return pos + 1;
  return repeat === "all" ? 0 : -1;
}

/** The place Previous goes to: the same song again when it is more than three seconds in, else the one before it
 *  (the first goes round to the last). n = 0: -1. */
export function prevTrack(pos: number, n: number, positionMs: number): number {
  if (n <= 0) return -1;
  if (positionMs > 3000) return pos;
  return (pos - 1 + n) % n;
}

/** Whether a Remote command is for the TV to act on: newer than the last it applied, and sent under a minute ago by the
 *  server's clock (an unreadable time is stale). */
export function freshCmd(cmd: RemoteCmd | null | undefined, lastSeq: number, serverNowMs: number): boolean {
  if (!cmd || !(cmd.seq > lastSeq)) return false;
  const t = Date.parse(cmd.at);
  return Number.isFinite(t) && serverNowMs - t < CMD_FRESH_MS;
}

/** The volume slider (0–100) as the audio element's gain: squared, so the low half of the slider is not nearly all of the loudness. */
export const volumeToGain = (v: number): number => { const c = Math.min(100, Math.max(0, Number.isFinite(v) ? v : 0)) / 100; return c * c; };

/** A crossfade's gain at `t` (0 … 1 through the fade): rising for "in", falling for "out"; `t` outside 0 … 1 is held at its end. */
export function fadeGain(t: number, dir: "in" | "out"): number {
  const c = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  return dir === "in" ? c : 1 - c;
}

/** Where the song is now, in seconds, for the Remote's bar: the TV's last report plus the time since (both by the server's
 *  clock) while it is playing, never past the song's length; otherwise the reported position. No report: 0. */
export function progressAt(now: NowPlaying | null | undefined, nowAtMs: number, serverNowMs: number): number {
  if (!now) return 0;
  if (now.state !== "playing") return now.pos;
  const p = now.pos + Math.max(0, (serverNowMs - nowAtMs) / 1000);
  if (!Number.isFinite(p)) return now.pos;
  return now.dur != null && now.dur >= 0 ? Math.min(now.dur, p) : p;
}

/** A music loop's length in seconds, for the page: the songs' lengths added up (a song without a length counts 0), rounded. */
export function musicSeconds(ids: string[], media: Map<string, Pick<SignMedia, "duration_ms">>): number {
  let ms = 0;
  for (const id of ids) ms += media.get(id)?.duration_ms ?? 0;
  return Math.round(ms / 1000);
}
