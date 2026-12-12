"use client";
/* eslint-disable @next/next/no-img-element -- the property's own pictures sit on the Supabase storage host; a plain img/video keeps this page free of next/image remote patterns */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Tv, Copy, ExternalLink, RefreshCw, QrCode, Trash2, Plus, ArrowUp, ArrowDown, GripVertical, Upload, Play, Pause, Film, Image as ImageIcon, Music, RotateCcw, Save, SlidersHorizontal } from "lucide-react";
import { Card, Empty, Field, Segmented, Select, Sheet, Switch, ask, cn, useToast } from "@/components/ui";
import { QR } from "@/components/QR";
import {
  FITS, ORIENTATIONS, SIGN_ACCEPT, SIGN_FILE_MAX, TRANSITIONS,
  canonicalMime, fitWithin, fmtLength, fmtSize, holdMs, kindOf, loopSeconds, mediaUrl, nextIndex, screenStatus, songTitle,
  DAY_NAMES, EVERY_DAY, SLOTS_MAX, WEEKDAYS, WEEKEND, fromHM, overlapOf, slotAt, slotLabel, toHM, weekMinuteIST,
  type Fit, type Loop, type MusicLoop, type Orientation, type SignBoard, type SignMedia, type SignScreen, type Slot, type Transition,
} from "@/lib/signage";
import {
  signageLoopRemove, signageLoopSave, signageMediaAdd, signageMediaRemove, signageMusicRemove, signageMusicSave, signageScreenRemove, signageScreenRotate, signageScreenSave, signageScreenSchedule,
  signageScreenSound, signageUploadUrl,
} from "./actions";
import { MusicLoopEditor, mSig, toMDraft, type MDraft } from "./MusicLoopEditor";
import { RemotePanel } from "./RemotePanel";

/**
 * Settings → TV signage (0218). Three areas: the TVs (a link each, which loop it plays, which way it is mounted, and — 0229 — its
 * music, its video sound and its Remote), the loops (the order the files play in, forever or once; music loops hold songs) and the
 * library (the pictures, videos and songs the property has sent).
 * The whole board lives in this component's state and is updated from each action's answer — nothing here refreshes the page.
 * See docs/sections/signage.md.
 */

/* ── small shapes and helpers ───────────────────────────────────────────────────────────────── */
type DItem = { k: string; media_id: string; seconds: number | null };
/** A loop as it is being edited. `seconds` is "" while the box is empty. */
type Draft = { name: string; loop: boolean; transition: Transition; fit: Fit; seconds: number | ""; items: DItem[] };
type Job = { id: number; name: string; state: "sending" | "done" | "error"; text: string };

let keyCount = 0;
const newKey = () => `i${++keyCount}`;
const toDraft = (l: Loop): Draft => ({ name: l.name, loop: l.loop, transition: l.transition, fit: l.fit, seconds: l.seconds, items: l.items.map((i) => ({ k: i.id ?? newKey(), media_id: i.media_id, seconds: i.seconds })) });
const sig = (d: Draft) => JSON.stringify([d.name.trim(), d.loop, d.transition, d.fit, d.seconds, d.items.map((i) => [i.media_id, i.seconds])]);
const seenFmt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const fmtSeen = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : seenFmt.format(d); };
const okSeconds = (n: number | null | "") => n !== "" && n !== null && Number.isFinite(Number(n)) && Number(n) >= 2 && Number(n) <= 600;
const tvLink = (base: string, s: SignScreen) => `${base}/screen/tv/${s.key}`;

/** A picture is shrunk to what a TV can show before it is sent (GIFs go as they are). Never throws: a file it cannot read goes as it is. */
async function prepareImage(file: File): Promise<{ blob: Blob; name: string; mime: string; w: number | null; h: number | null }> {
  const asIs = (w: number | null, h: number | null) => ({ blob: file as Blob, name: file.name, mime: file.type, w, h });
  let bmp: ImageBitmap | null = null;
  try { bmp = await createImageBitmap(file); } catch { bmp = null; }
  if (!bmp) return asIs(null, null);
  const w0 = bmp.width, h0 = bmp.height, fit = fitWithin(w0, h0);
  if (file.type === "image/gif" || !fit.scaled) { bmp.close(); return asIs(w0, h0); }
  const canvas = document.createElement("canvas"); canvas.width = fit.w; canvas.height = fit.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) { bmp.close(); return asIs(w0, h0); }
  ctx.drawImage(bmp, 0, 0, fit.w, fit.h); bmp.close();
  const toBlob = (type: string) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.86));
  let mime = "image/webp", ext = "webp";
  let blob = await toBlob(mime);
  if (!blob || blob.type !== mime) { mime = "image/jpeg"; ext = "jpg"; blob = await toBlob(mime); }
  if (!blob || blob.type !== mime) return asIs(w0, h0);
  return { blob, name: `${file.name.replace(/\.[^.]+$/, "") || "picture"}.${ext}`, mime, w: fit.w, h: fit.h };
}

/** A video's size and length, read by the browser from the file itself. Nulls when it cannot (8 s). */
function readVideo(file: File): Promise<{ w: number | null; h: number | null; ms: number | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file); const v = document.createElement("video");
    let done = false;
    const end = (r: { w: number | null; h: number | null; ms: number | null }) => { if (done) return; done = true; clearTimeout(timer); v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); resolve(r); };
    const timer = setTimeout(() => end({ w: null, h: null, ms: null }), 8000);
    v.preload = "metadata"; v.muted = true;
    v.onloadedmetadata = () => end({ w: v.videoWidth || null, h: v.videoHeight || null, ms: Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration * 1000) : null });
    v.onerror = () => end({ w: null, h: null, ms: null });
    v.src = url;
  });
}

/** A song's length, read by the browser from the file itself. Null when it cannot (8 s). */
function readAudio(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file); const a = document.createElement("audio");
    let done = false;
    const end = (ms: number | null) => { if (done) return; done = true; clearTimeout(timer); a.removeAttribute("src"); a.load(); URL.revokeObjectURL(url); resolve(ms); };
    const timer = setTimeout(() => end(null), 8000);
    a.preload = "metadata";
    a.onloadedmetadata = () => end(Number.isFinite(a.duration) && a.duration > 0 ? Math.round(a.duration * 1000) : null);
    a.onerror = () => end(null);
    a.src = url;
  });
}

/** A 16:9 picture of a file: the picture itself, or a video's first moments. */
function Thumb({ m, storage, className }: { m: SignMedia; storage: string; className?: string }) {
  const url = mediaUrl(storage, m.path);
  return (
    <div className={cn("relative aspect-video w-full overflow-hidden rounded-xl bg-[var(--color-fill-2)]", className)}>
      {m.kind === "video"
        ? <video src={`${url}#t=0.5`} muted preload="metadata" playsInline className="h-full w-full object-cover" />
        : <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />}
    </div>
  );
}

const KindBadge = ({ m, seconds }: { m: SignMedia; seconds?: number | null }) => (
  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-fill-2)] px-2.5 py-0.5 text-[12.5px] font-bold text-[var(--color-label-2)]">
    {m.kind === "video" ? <Film size={13} aria-hidden /> : m.kind === "audio" ? <Music size={13} aria-hidden /> : <ImageIcon size={13} aria-hidden />}
    {m.kind === "video" ? (m.duration_ms ? `Video · ${fmtLength(m.duration_ms / 1000)}` : "Video")
      : m.kind === "audio" ? (m.duration_ms ? `Song · ${fmtLength(m.duration_ms / 1000)}` : "Song")
      : (seconds ? `Picture · ${seconds} s` : "Picture")}
  </span>
);

const iconBtn = "h-11 w-11 shrink-0 rounded-xl grid place-items-center bg-[var(--color-fill-2)] text-[var(--color-label)] hover:bg-[var(--color-fill)] active:scale-95 transition disabled:opacity-40";

/* ── the page ───────────────────────────────────────────────────────────────────────────────── */
export function SignageClient({ base, storage, initial, error, openRemote = null }: { base: string; storage: string; initial: SignBoard | null; error: string | null; openRemote?: string | null }) {
  if (!initial) return <Card className="max-w-[720px]" data-signage-error><p className="text-[15px]">{error ?? "Could not read the TV screens."}</p></Card>;
  return <Board base={base} storage={storage} initial={initial} openRemote={openRemote} />;
}

/** A TV added now has the defaults the database gave it: no music, video sound off, volume 70, playing. */
const SOUND_DEFAULTS = { music_id: null, video_sound: false, volume: 70, playing: true, seq: 0, now: null, now_at: null } as const;
type LibFilter = "all" | "visual" | "songs";

function Board({ base, storage, initial, openRemote }: { base: string; storage: string; initial: SignBoard; openRemote: string | null }) {
  const toast = useToast();
  const [screens, setScreens] = useState<SignScreen[]>(initial.screens);
  const [loops, setLoops] = useState<Loop[]>(initial.playlists);
  const [media, setMedia] = useState<SignMedia[]>(initial.media);
  const [used, setUsed] = useState(initial.used);
  const cap = initial.cap;
  const [sel, setSel] = useState<string | null>(initial.playlists[0]?.id ?? null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(initial.playlists.map((l) => [l.id, toDraft(l)])));
  const [saving, setSaving] = useState(false);
  const [busyNew, setBusyNew] = useState<"tv" | "loop" | "music" | null>(null);
  const [preview, setPreview] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [dropOver, setDropOver] = useState(false);
  const [now, setNow] = useState(() => Date.parse(initial.at) || 0);
  // music (0229): the music loops, the one being edited and its draft, the page's mode, the library's filter, the song being previewed
  const [music, setMusic] = useState<MusicLoop[]>(initial.music ?? []);
  const [musicSel, setMusicSel] = useState<string | null>(initial.music?.[0]?.id ?? null);
  const [mDrafts, setMDrafts] = useState<Record<string, MDraft>>(() => Object.fromEntries((initial.music ?? []).map((m) => [m.id, toMDraft(m)])));
  const [mode, setMode] = useState<"loops" | "music">("loops");
  const [mSaving, setMSaving] = useState(false);
  const [filter, setFilter] = useState<LibFilter>("all");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewOn, setPreviewOn] = useState(false);
  const audioEl = useRef<HTMLAudioElement>(null);

  // the status dots: re-read every 30 s (the TV asks for its feed about that often)
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  const mediaMap = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);
  const loop = loops.find((l) => l.id === sel) ?? null;
  const draft = loop ? drafts[loop.id] ?? null : null;
  const dirtyOf = (l: Loop) => { const d = drafts[l.id]; return !!d && sig(d) !== sig(toDraft(l)); };
  const setDraft = (id: string, fn: (d: Draft) => Draft) => setDrafts((p) => (p[id] ? { ...p, [id]: fn(p[id]) } : p));
  const mLoop = music.find((m) => m.id === musicSel) ?? null;
  const mDraft = mLoop ? mDrafts[mLoop.id] ?? null : null;
  const mDirtyOf = (m: MusicLoop) => { const d = mDrafts[m.id]; return !!d && mSig(d) !== mSig(toMDraft(m)); };
  const setMDraft = (id: string, fn: (d: MDraft) => MDraft) => setMDrafts((p) => (p[id] ? { ...p, [id]: fn(p[id]) } : p));
  const patchScreen = (id: string, patch: Partial<SignScreen>) => setScreens((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  /** A music loop as the database saved it (Save, or the Remote's Shuffle / Repeat): the list and its draft follow. */
  const takeMusic = (m: MusicLoop, keepDraft: boolean) => {
    setMusic((l) => (l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? m : x)) : [...l, m]));
    setMDrafts((p) => ({ ...p, [m.id]: keepDraft && p[m.id] ? { ...p[m.id], shuffle: m.shuffle, repeat: m.repeat } : toMDraft(m) }));
  };

  /* ── TVs ── */
  const addTv = async () => {
    setBusyNew("tv");
    const r = await signageScreenSave({ id: null, name: `TV ${screens.length + 1}`, playlist_id: loops[0]?.id ?? null, orientation: "landscape" });
    setBusyNew(null);
    if ("error" in r) { toast(r.error, "err"); return; }
    setScreens((s) => [...s, { ...SOUND_DEFAULTS, ...r.screen, slots: [] }]); toast("TV added");
  };

  /* ── loops ── */
  const newLoop = async () => {
    setBusyNew("loop");
    const r = await signageLoopSave({ id: null, name: "New loop", loop: true, transition: "fade", fit: "cover", seconds: 8, items: [] });
    setBusyNew(null);
    if ("error" in r) { toast(r.error, "err"); return; }
    setLoops((l) => [...l, r.loop]); setDrafts((p) => ({ ...p, [r.loop.id]: toDraft(r.loop) })); setSel(r.loop.id);
  };
  const saveLoop = async () => {
    if (!loop || !draft) return;
    if (!okSeconds(draft.seconds)) { toast("A picture stays between 2 and 600 seconds", "err"); return; }
    if (draft.items.some((i) => i.seconds !== null && !okSeconds(i.seconds))) { toast("A picture's own seconds are between 2 and 600 — or leave it empty", "err"); return; }
    setSaving(true);
    const r = await signageLoopSave({
      id: loop.id, name: draft.name.trim() || "Loop", loop: draft.loop, transition: draft.transition, fit: draft.fit, seconds: Number(draft.seconds),
      items: draft.items.map((i) => ({ media_id: i.media_id, seconds: mediaMap.get(i.media_id)?.kind === "video" ? null : i.seconds })),
    });
    setSaving(false);
    if ("error" in r) { toast(r.error, "err"); return; }
    setLoops((l) => l.map((x) => (x.id === r.loop.id ? r.loop : x))); setDrafts((p) => ({ ...p, [r.loop.id]: toDraft(r.loop) }));
    toast("Loop saved");
  };
  const removeLoop = async () => {
    if (!loop) return;
    if (!(await ask({ title: `Delete “${loop.name}”?`, body: "A TV that plays it shows nothing until you pick another loop for it.", ok: "Delete", tone: "danger", icon: "trash" }))) return;
    const r = await signageLoopRemove(loop.id);
    if ("error" in r) { toast(r.error, "err"); return; }
    const rest = loops.filter((l) => l.id !== loop.id);
    setLoops(rest); setDrafts((p) => { const n = { ...p }; delete n[loop.id]; return n; });
    // the database drops this loop's times with it (cascade); mirror that here
    setScreens((s) => s.map((x) => ({ ...x, playlist_id: x.playlist_id === loop.id ? null : x.playlist_id, slots: x.slots.filter((k) => k.playlist_id !== loop.id) })));
    setSel(rest[0]?.id ?? null); toast("Loop deleted");
  };
  const addToLoop = (mediaId: string) => {
    if (!loop) { toast("Make a loop first", "err"); return; }
    if ((draft?.items.length ?? 0) >= 100) { toast("A loop holds 100 items at most", "err"); return; }
    setDraft(loop.id, (d) => ({ ...d, items: [...d.items, { k: newKey(), media_id: mediaId, seconds: null }] }));
    toast("Added to the loop");
  };

  /* ── music loops ── */
  const newMusic = async () => {
    setBusyNew("music");
    const r = await signageMusicSave(null, "New music loop", false, "all", 0, []);
    setBusyNew(null);
    if ("error" in r) { toast(r.error, "err"); return; }
    takeMusic(r.music, false); setMusicSel(r.music.id);
  };
  const saveMusic = async () => {
    if (!mLoop || !mDraft) return;
    setMSaving(true);
    const r = await signageMusicSave(mLoop.id, mDraft.name.trim() || "Music", mDraft.shuffle, mDraft.repeat, mLoop.crossfade, mDraft.items);
    setMSaving(false);
    if ("error" in r) { toast(r.error, "err"); return; }
    takeMusic(r.music, false); toast("Music loop saved");
  };
  const removeMusic = async () => {
    if (!mLoop) return;
    if (!(await ask({ title: `Delete “${mLoop.name}”?`, body: "A TV that plays it has no music until you pick another loop for it.", ok: "Delete", tone: "danger", icon: "trash" }))) return;
    const r = await signageMusicRemove(mLoop.id);
    if ("error" in r) { toast(r.error, "err"); return; }
    const rest = music.filter((m) => m.id !== mLoop.id);
    setMusic(rest); setMDrafts((p) => { const n = { ...p }; delete n[mLoop.id]; return n; });
    setScreens((l) => l.map((x) => (x.music_id === mLoop.id ? { ...x, music_id: null } : x)));
    setMusicSel(rest[0]?.id ?? null); toast("Music loop deleted");
  };
  const addToMusic = (mediaId: string) => {
    if (!mLoop || !mDraft) { toast("Make a music loop first", "err"); return; }
    if (mDraft.items.includes(mediaId)) { toast("That song is already in this music loop", "err"); return; }
    if (mDraft.items.length >= 100) { toast("A music loop holds 100 songs at most", "err"); return; }
    setMDraft(mLoop.id, (d) => ({ ...d, items: [...d.items, mediaId] }));
    setMode("music"); toast(`Added to ${mLoop.name}`);
  };

  /* ── a song's preview: one shared audio element ── */
  const togglePreview = (m: SignMedia) => {
    const a = audioEl.current; if (!a) return;
    if (previewId === m.id && previewOn) { a.pause(); return; }
    if (previewId !== m.id) { a.src = mediaUrl(storage, m.path); setPreviewId(m.id); }
    void a.play().catch(() => { setPreviewOn(false); toast("This browser could not play the song", "err"); });
  };
  const stopPreview = () => { const a = audioEl.current; if (a) { a.pause(); a.removeAttribute("src"); a.load(); } setPreviewId(null); setPreviewOn(false); };
  useEffect(() => { const a = audioEl.current; return () => { a?.pause(); }; }, []);

  /* ── library ── */
  const removeMedia = async (m: SignMedia) => {
    if (!(await ask({ title: `Delete “${m.name}”?`, body: "It also leaves every loop it is in.", ok: "Delete", tone: "danger", icon: "trash" }))) return;
    const r = await signageMediaRemove(m.id);
    if ("error" in r) { toast(r.error, "err"); return; }
    if (previewId === m.id) stopPreview();
    setMedia((l) => l.filter((x) => x.id !== m.id)); setUsed((u) => Math.max(0, u - m.bytes));
    setMusic((ls) => ls.map((l) => ({ ...l, items: l.items.filter((i) => i !== m.id) })));
    setMDrafts((p) => Object.fromEntries(Object.entries(p).map(([id, d]) => [id, { ...d, items: d.items.filter((i) => i !== m.id) }])));
    setLoops((ls) => ls.map((l) => ({ ...l, items: l.items.filter((i) => i.media_id !== m.id) })));
    setDrafts((p) => Object.fromEntries(Object.entries(p).map(([id, d]) => [id, { ...d, items: d.items.filter((i) => i.media_id !== m.id) }])));
    toast("File deleted");
  };

  const mirror = useRef({ used, count: media.length }); mirror.current = { used, count: media.length };
  const jobSeq = useRef(0); const chain = useRef<Promise<void>>(Promise.resolve());
  const upload = (files: File[]) => {
    if (!files.length) return;
    chain.current = chain.current.then(async () => {
      const { createClient } = await import("@/lib/supabase/client"); const sb = createClient();
      for (const f of files) {
        const id = ++jobSeq.current;
        setJobs((j) => [...j, { id, name: f.name, state: "sending", text: "Sending…" }]);
        const fail = (text: string) => { setJobs((j) => j.map((x) => (x.id === id ? { ...x, state: "error", text } : x))); toast(`${f.name}: ${text}`, "err"); };
        try {
          // the bucket's name for the type: Chrome says audio/x-m4a for a .m4a, which the bucket refuses
          const kind = kindOf(canonicalMime(f.name, f.type));
          if (!kind) { fail("Only pictures (JPG, PNG, WebP, GIF), videos (MP4, WebM) and songs (MP3, M4A, AAC, OGG, WAV) can go on a TV."); continue; }
          if (f.size > SIGN_FILE_MAX) { fail(`${fmtSize(f.size)} — a file is 50 MB at most.`); continue; }
          if (mirror.current.count >= 300) { fail("The library holds 300 files at most — remove some first."); continue; }
          if (mirror.current.used + f.size > cap) { fail("The TV library is full — remove something first."); continue; }
          let blob: Blob = f, name = f.name, mime = canonicalMime(f.name, f.type), w: number | null = null, h: number | null = null, ms: number | null = null;
          if (kind === "image") { const p = await prepareImage(f); blob = p.blob; name = p.name; mime = canonicalMime(p.name, p.mime); w = p.w; h = p.h; }
          else if (kind === "audio") { ms = await readAudio(f); }
          else {
            const v = await readVideo(f); w = v.w; h = v.h; ms = v.ms;
            if (!document.createElement("video").canPlayType(f.type)) toast("This TV browser may not play this video — MP4 (H.264) plays everywhere", "info");
          }
          const a = await signageUploadUrl(name, blob.size, mime);
          if ("error" in a) { fail(a.error); continue; }
          // storage-js types a Blob upload by the Blob itself, not by contentType — so the body carries the bucket's name for its type
          const body = blob.type === mime ? blob : blob.slice(0, blob.size, mime);
          const up = await sb.storage.from("signage").uploadToSignedUrl(a.path, a.token, body, { contentType: mime, cacheControl: "31536000" });
          if (up.error) { fail(up.error.message); continue; }
          const r = await signageMediaAdd(a.path, f.name, w, h, ms);
          if ("error" in r) { fail(r.error); continue; }
          mirror.current = { used: mirror.current.used + r.media.bytes, count: mirror.current.count + 1 };
          setMedia((l) => [r.media, ...l]); setUsed((u) => u + r.media.bytes);
          setJobs((j) => j.map((x) => (x.id === id ? { ...x, state: "done", text: "Done" } : x)));
        } catch (e) { fail(e instanceof Error ? e.message : "The file could not be sent."); }
      }
      setTimeout(() => setJobs((j) => j.filter((x) => x.state === "error")), 2500);
    });
  };

  const shown = useMemo(() => media.filter((m) => (filter === "songs" ? m.kind === "audio" : filter === "visual" ? m.kind !== "audio" : true)), [media, filter]);
  const pct = cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 0;
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-4 max-w-[1500px]" data-signage>
      {/* A · TVs */}
      <Card className="min-w-0" data-signage-tvs>
        <div className="flex flex-wrap items-center gap-3">
          <span className="h-11 w-11 shrink-0 rounded-xl grid place-items-center bg-[var(--color-fill)]"><Tv size={20} aria-hidden /></span>
          <div className="min-w-0 flex-1"><div className="text-[17px] font-extrabold">TVs</div>
            <p className="text-[13.5px] text-steel mt-0.5">One link for each TV. Pick the loop it plays, and the music.</p></div>
          <button type="button" disabled={busyNew === "tv"} onClick={() => void addTv()} className="svc-btn go sm !px-4" data-add-tv><Plus size={16} aria-hidden /> Add TV</button>
        </div>
        <div className="mt-4 grid grid-cols-1 xl:grid-cols-2 gap-3">
          {screens.map((s) => (
            <ScreenCard key={s.id} s={s} base={base} loops={loops} music={music} media={mediaMap} now={now} openRemote={openRemote === s.id}
              onUpdate={(n) => setScreens((l) => l.map((x) => (x.id === n.id ? n : x)))} onPatch={(p) => patchScreen(s.id, p)} onMusic={(m) => takeMusic(m, true)}
              onGone={(id) => setScreens((l) => l.filter((x) => x.id !== id))} />
          ))}
        </div>
        {screens.length === 0 && <p className="mt-3 text-[14px] text-steel">No TV yet. Add one to get its link.</p>}
        <p className="mt-3 text-[12.5px] text-steel">Open the link on the TV&apos;s browser, then tap the screen once for full screen.</p>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4 items-start">
        {/* B · loops */}
        <Card className="min-w-0" data-signage-loops>
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1 basis-48">
              <div className="text-[17px] font-extrabold">Loops</div>
              <p className="text-[13.5px] text-steel mt-0.5">{mode === "music" ? "The order your songs play in." : "The order your pictures and videos play in."}</p>
            </div>
            <div data-signage-mode={mode} className="min-w-0 max-w-full">
              <Segmented value={mode} onChange={setMode} options={[{ value: "loops", label: "Pictures & videos" }, { value: "music", label: "Music" }]} />
            </div>
          </div>
          {mode === "loops" ? (
            <>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Loops">
                {loops.map((l) => (
                  <button key={l.id} type="button" aria-pressed={sel === l.id} data-signage-loop={l.id} onClick={() => setSel(l.id)}
                    className={cn("!min-h-11 max-w-full rounded-full px-4 text-[13.5px] font-extrabold inline-flex items-center gap-2", sel === l.id ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "bg-[var(--color-fill)]")}>
                    <span className="truncate max-w-[40vw] sm:max-w-[220px]">{drafts[l.id]?.name || l.name}</span>
                    {dirtyOf(l) && <span className="h-2 w-2 rounded-full shrink-0 bg-[var(--color-orange)]" aria-label="Unsaved changes" />}
                  </button>
                ))}
                <button type="button" disabled={busyNew === "loop"} onClick={() => void newLoop()} className="svc-btn quiet sm !px-4" data-new-loop><Plus size={16} aria-hidden /> New loop</button>
              </div>

              {loop && draft
                ? <LoopEditor key={loop.id} loop={loop} draft={draft} dirty={dirtyOf(loop)} saving={saving} media={mediaMap} storage={storage}
                    set={(fn) => setDraft(loop.id, fn)} onSave={() => void saveLoop()} onRemove={() => void removeLoop()} onPreview={() => setPreview(true)} />
                : <p className="mt-4 text-[14px] text-steel">No loop yet. Make one to start.</p>}
            </>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Music loops">
                {music.map((m) => (
                  <button key={m.id} type="button" aria-pressed={musicSel === m.id} data-music-loop={m.id} onClick={() => setMusicSel(m.id)}
                    className={cn("!min-h-11 max-w-full rounded-full px-4 text-[13.5px] font-extrabold inline-flex items-center gap-2", musicSel === m.id ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "bg-[var(--color-fill)]")}>
                    <Music size={14} aria-hidden className="shrink-0" />
                    <span className="truncate max-w-[40vw] sm:max-w-[220px]">{mDrafts[m.id]?.name || m.name}</span>
                    {mDirtyOf(m) && <span className="h-2 w-2 rounded-full shrink-0 bg-[var(--color-orange)]" aria-label="Unsaved changes" />}
                  </button>
                ))}
                <button type="button" disabled={busyNew === "music"} onClick={() => void newMusic()} className="svc-btn quiet sm !px-4" data-new-music><Plus size={16} aria-hidden /> New music loop</button>
              </div>

              {mLoop && mDraft
                ? <MusicLoopEditor key={mLoop.id} loop={mLoop} draft={mDraft} dirty={mDirtyOf(mLoop)} saving={mSaving} media={mediaMap}
                    set={(fn) => setMDraft(mLoop.id, fn)} onSave={() => void saveMusic()} onRemove={() => void removeMusic()} />
                : <p className="mt-4 text-[14px] text-steel">No music loop yet. Make one, then add songs from the library.</p>}
            </>
          )}
        </Card>

        {/* C · library */}
        <Card className={cn("min-w-0 transition-shadow", dropOver && "ring-2 ring-[var(--color-tint)]")} data-signage-library
          onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDropOver(true); } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropOver(false); }}
          onDrop={(e) => { if (!e.dataTransfer.files?.length) return; e.preventDefault(); setDropOver(false); upload([...e.dataTransfer.files]); }}>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1 basis-40"><div className="text-[17px] font-extrabold">Library</div>
              <p className="text-[13.5px] text-steel mt-0.5">300 files at most · 50 MB a file</p></div>
            <button type="button" onClick={() => fileInput.current?.click()} className="svc-btn go sm !px-4" data-upload-button><Upload size={16} aria-hidden /> Upload</button>
            <input ref={fileInput} type="file" multiple accept={SIGN_ACCEPT} className="hidden" tabIndex={-1} aria-label="Pictures, videos and songs" data-signage-upload
              onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ""; upload(list); }} />
          </div>
          <p className="mt-2 text-[12.5px] text-steel" data-licence-line>Play only music you are allowed to play in public.</p>
          <div className="mt-3" data-signage-space>
            <div className="flex items-baseline justify-between gap-2 text-[13px]"><span className="font-bold">{fmtSize(used)} of {fmtSize(cap)}</span><span className="text-steel">{pct}% used</span></div>
            <div className="mt-1.5 h-2 rounded-full overflow-hidden bg-[var(--color-fill)]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Space used">
              <div className="h-full rounded-full bg-[var(--color-tint)]" style={{ width: `${pct}%` }} />
            </div>
          </div>

          {jobs.length > 0 && (
            <ul className="mt-3 space-y-1.5" data-signage-jobs>
              {jobs.map((j) => (
                <li key={j.id} className="flex items-center gap-2 rounded-xl bg-[var(--color-fill)] px-3 py-2 text-[13px] min-w-0">
                  <span className="truncate min-w-0 flex-1 font-semibold">{j.name}</span>
                  <span className={cn("shrink-0 max-w-[55%] text-right", j.state === "error" ? "text-[var(--color-red)]" : j.state === "done" ? "text-[var(--color-green)]" : "text-steel")}>{j.text}</span>
                </li>
              ))}
            </ul>
          )}

          {media.length > 0 && (
            <div className="mt-3" data-signage-filter={filter}>
              <Segmented className="w-full [&>button]:flex-1 [&>button]:min-w-0 [&>button]:!px-2" value={filter} onChange={setFilter}
                options={[{ value: "all", label: "All" }, { value: "visual", label: "Pictures & videos" }, { value: "songs", label: "Songs" }]} />
            </div>
          )}
          {media.length === 0
            ? <div className="mt-4"><Empty icon="list" title="No pictures, videos or songs yet" hint="Upload pictures or videos — offers, today's specials, your ads — or songs for the TV's music." /></div>
            : shown.length === 0
              ? <p className="mt-4 text-[14px] text-steel text-center" data-signage-filter-empty>{filter === "songs" ? "No songs yet. Upload MP3, M4A, AAC, OGG or WAV files." : "No pictures or videos yet."}</p>
              : (
              <ul className="mt-4 grid grid-cols-2 2xl:grid-cols-3 gap-3" aria-label="Files">
                {shown.map((m) => (
                  <li key={m.id} className="min-w-0 rounded-2xl bg-[var(--color-fill)] p-2 flex flex-col gap-2" data-signage-media={m.id} data-kind={m.kind}>
                    <div className="relative">
                      {m.kind === "audio"
                        ? (
                          <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[var(--color-fill-2)] grid place-items-center">
                            <Music size={30} aria-hidden className="text-[var(--color-label-3)]" />
                            <button type="button" aria-label={previewId === m.id && previewOn ? `Pause ${songTitle(m.name)}` : `Play ${songTitle(m.name)}`} aria-pressed={previewId === m.id && previewOn}
                              onClick={() => togglePreview(m)} data-song-preview={m.id}
                              className={cn(iconBtn, "absolute left-1 bottom-1 !bg-[var(--color-bg-2)]", previewId === m.id && previewOn && "!bg-[var(--color-tint)] !text-white")}>
                              {previewId === m.id && previewOn ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
                            </button>
                          </div>
                        )
                        : <Thumb m={m} storage={storage} />}
                      <button type="button" aria-label={`Delete ${m.name}`} onClick={() => void removeMedia(m)} className={cn(iconBtn, "absolute right-1 top-1 !bg-[var(--color-bg-2)]")}><Trash2 size={17} aria-hidden /></button>
                    </div>
                    <div className="min-w-0 px-0.5">
                      <div className="truncate text-[13.5px] font-bold" title={m.name}>{m.kind === "audio" ? songTitle(m.name) : m.name}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1"><KindBadge m={m} /><span className="text-[12.5px] text-steel">{fmtSize(m.bytes)}</span></div>
                    </div>
                    {m.kind === "audio"
                      ? <button type="button" disabled={!mLoop} onClick={() => addToMusic(m.id)} className="svc-btn quiet sm w-full !px-2 !bg-[var(--color-fill-2)]" data-add-to-music><Plus size={16} aria-hidden /> Add to music</button>
                      : <button type="button" disabled={!loop} onClick={() => addToLoop(m.id)} className="svc-btn quiet sm w-full !px-2 !bg-[var(--color-fill-2)]" data-add-to-loop><Plus size={16} aria-hidden /> Add to loop</button>}
                  </li>
                ))}
              </ul>
            )}
          <audio ref={audioEl} preload="none" className="hidden" onPlay={() => setPreviewOn(true)} onPause={() => setPreviewOn(false)} onEnded={() => setPreviewOn(false)}
            onError={() => { if (previewId) { setPreviewOn(false); toast("This browser could not play the song", "err"); } }} />
        </Card>
      </div>

      <Sheet open={preview && !!loop && !!draft} onClose={() => setPreview(false)} title="Preview" wide>
        {loop && draft && preview && (
          <Preview storage={storage} loop={draft.loop} transition={draft.transition} fit={draft.fit} seconds={okSeconds(draft.seconds) ? Number(draft.seconds) : 8}
            items={draft.items.flatMap((i) => { const m = mediaMap.get(i.media_id); return m ? [{ m, seconds: i.seconds }] : []; })} />
        )}
      </Sheet>
    </div>
  );
}

/* ── one TV ─────────────────────────────────────────────────────────────────────────────────── */
function ScreenCard({ s, base, loops, music, media, now, openRemote, onUpdate, onPatch, onMusic, onGone }: {
  s: SignScreen; base: string; loops: Loop[]; music: MusicLoop[]; media: Map<string, SignMedia>; now: number; openRemote: boolean;
  onUpdate: (s: SignScreen) => void; onPatch: (p: Partial<SignScreen>) => void; onMusic: (m: MusicLoop) => void; onGone: (id: string) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(s.name);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState(false);
  const [remote, setRemote] = useState(false);
  useEffect(() => setName(s.name), [s.name]);
  const hasSound = !!s.music_id || !!s.video_sound;
  useEffect(() => { if (openRemote && hasSound) setRemote(true); }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- ?remote=<id>: open once on load
  const link = tvLink(base, s);
  const st = screenStatus(s.last_seen_at, now);
  const [ed, setEd] = useState<number | "new" | null>(null);   // which time the sheet edits
  const loopName = (id: string | null) => loops.find((l) => l.id === id)?.name ?? "Nothing";
  const nowSlot = slotAt(s.slots, weekMinuteIST(now));
  const nowName = loopName(nowSlot ? nowSlot.playlist_id : s.playlist_id);
  const saveSlots = async (list: Slot[]): Promise<boolean> => {
    setBusy(true); const r = await signageScreenSchedule(s.id, list); setBusy(false);
    if ("error" in r) { toast(r.error, "err"); return false; }
    onUpdate({ ...s, slots: r.slots }); return true;
  };

  const save = async (patch: { name?: string; playlist_id?: string | null; orientation?: Orientation }) => {
    setBusy(true);
    const r = await signageScreenSave({
      id: s.id, name: patch.name ?? s.name, orientation: patch.orientation ?? s.orientation,
      playlist_id: patch.playlist_id === undefined ? s.playlist_id : patch.playlist_id,
    });
    setBusy(false);
    if ("error" in r) { toast(r.error, "err"); setName(s.name); return; }
    onUpdate({ ...s, ...r.screen });   // keep this TV's times: the save answer does not carry them
  };
  /** The TV's music and video sound, saved together (the answer carries the sound keys, not the TV's times — merge). */
  const saveSound = async (patch: { music_id?: string | null; video_sound?: boolean }) => {
    setBusy(true);
    const r = await signageScreenSound(s.id, patch.music_id === undefined ? s.music_id ?? null : patch.music_id, patch.video_sound ?? s.video_sound ?? false);
    setBusy(false);
    if ("error" in r) { toast(r.error, "err"); return; }
    onUpdate({ ...s, ...r.sound });
    toast("Sound saved");
  };
  const nowItem = st === "online" && s.now?.item ? media.get(s.now.item) : undefined;
  const song = nowItem?.kind === "audio" ? nowItem : undefined;
  const commitName = () => { const n = name.trim(); if (!n) { setName(s.name); return; } if (n !== s.name) void save({ name: n }); };
  const copy = () => { void navigator.clipboard?.writeText(link).then(() => toast("Link copied")); };
  const rotate = async () => {
    if (!(await ask({ title: "Make a new link?", body: "The TV on the old link stops. Open the new link on it.", ok: "New link", tone: "danger", icon: "alert" }))) return;
    setBusy(true); const r = await signageScreenRotate(s.id); setBusy(false);
    if ("error" in r) { toast(r.error, "err"); return; }
    onUpdate({ ...s, key: r.key, last_seen_at: null, now: null, now_at: null, topic: undefined }); toast("New link made");   // the Remote's line follows the key: it is read again when the Remote opens
  };
  const remove = async () => {
    if (!(await ask({ title: `Remove “${s.name}”?`, body: "Its link stops working.", ok: "Remove", tone: "danger", icon: "trash" }))) return;
    setBusy(true); const r = await signageScreenRemove(s.id); setBusy(false);
    if ("error" in r) { toast(r.error, "err"); return; }
    onGone(s.id); toast("TV removed");
  };

  return (
    <div className="min-w-0 rounded-2xl bg-[var(--color-fill)] p-3.5" data-signage-screen={s.id} data-status={st}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input value={name} maxLength={60} aria-label="TV name" onChange={(e) => setName(e.target.value)} onBlur={commitName} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          className="!min-h-11 min-w-0 flex-1 basis-40 font-bold" data-screen-name />
        <span className="inline-flex items-center gap-2 text-[13px] font-semibold min-w-0" data-screen-status>
          <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", st === "never" && "bg-[var(--color-label-3)]")}
            style={st === "online" ? { background: "var(--color-green)" } : st === "offline" ? { background: "var(--color-red)" } : undefined} aria-hidden />
          <span className={cn("min-w-0", st === "online" && "text-[var(--color-green)]")}>
            {st === "online" ? "Online" : st === "offline" ? `Offline · last seen ${fmtSeen(s.last_seen_at ?? "")}` : "Not opened yet"}
          </span>
        </span>
        <span className="basis-full min-w-0 text-[12.5px] text-steel" data-now-playing>Now playing: {nowName}</span>
      </div>
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Plays">
          <Select value={s.playlist_id ?? ""} disabled={busy} onChange={(v) => void save({ playlist_id: v || null })}
            options={[{ value: "", label: "Nothing" }, ...loops.map((l) => ({ value: l.id, label: l.name }))]} />
        </Field>
        <Field label="Mounted" hint={s.orientation === "landscape" ? undefined : "Upside down on the TV? Pick the other portrait."}>
          <Select value={s.orientation} disabled={busy} onChange={(v) => void save({ orientation: v as Orientation })} options={ORIENTATIONS.map((o) => ({ value: o.key, label: o.label }))} />
        </Field>
      </div>
      <div className="mt-3 min-w-0 rounded-2xl bg-[var(--color-bg-2)] p-3" data-screen-sound>
        <div className="text-[13.5px] font-extrabold">Sound</div>
        <div className="mt-2 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-3 items-end">
          <Field label="Music">
            <div data-screen-music={s.music_id ?? ""}>
              <Select value={s.music_id ?? ""} disabled={busy} onChange={(v) => void saveSound({ music_id: v || null })}
                options={[{ value: "", label: "None" }, ...music.map((m) => ({ value: m.id, label: m.name }))]} />
            </div>
          </Field>
          <Field label="Video sound">
            <div className="min-h-11 flex items-center" data-screen-video-sound={s.video_sound ? "on" : "off"}>
              <Switch on={!!s.video_sound} onChange={(v) => { if (!busy) void saveSound({ video_sound: v }); }} name="Video sound" />
            </div>
          </Field>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" disabled={!hasSound} onClick={() => setRemote(true)} className="svc-btn go sm !px-4" data-remote-open><SlidersHorizontal size={16} aria-hidden /> Remote</button>
          {!hasSound && <span className="min-w-0 text-[12.5px] text-steel" data-remote-hint>Pick music or turn video sound on to use the Remote.</span>}
          {song && <span className="min-w-0 flex-1 basis-40 truncate text-[12.5px] text-steel" data-now-song>Song: {songTitle(song.name)}</span>}
        </div>
      </div>
      <div className="mt-3 min-w-0" data-screen-times>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1 basis-40 text-[13.5px] font-extrabold">Times</div>
          <button type="button" disabled={busy || s.slots.length >= SLOTS_MAX} onClick={() => setEd("new")} className="svc-btn quiet sm !px-4 !bg-[var(--color-fill-2)]" data-add-slot><Plus size={16} aria-hidden /> Add time</button>
        </div>
        {s.slots.length === 0
          ? <p className="mt-1.5 text-[13px] text-steel">Plays its loop all day. Add a time to play another loop at set hours — breakfast in the morning, dinner at night.</p>
          : (
            <ul className="mt-2 space-y-2">
              {s.slots.map((k, i) => (
                <li key={k.id ?? i} className="flex items-center gap-2 min-w-0" data-slot={k.id ?? i}>
                  <button type="button" onClick={() => setEd(i)} className="min-h-11 min-w-0 flex-1 rounded-xl bg-[var(--color-bg-2)] px-3 py-1.5 text-left">
                    <span className="block truncate text-[13.5px] font-bold">{loopName(k.playlist_id)}</span>
                    <span className="block text-[12.5px] text-steel">{slotLabel(k)}</span>
                  </button>
                  <button type="button" aria-label="Remove this time" disabled={busy} onClick={() => void saveSlots(s.slots.filter((_, j) => j !== i)).then((ok) => { if (ok) toast("Times saved"); })} className={cn(iconBtn, "text-[var(--color-red)]")}><Trash2 size={17} aria-hidden /></button>
                </li>
              ))}
            </ul>
          )}
        {s.slots.length > 0 && <p className="mt-2 text-[13px] text-steel">Other times: {loopName(s.playlist_id)}</p>}
      </div>
      <div className="mt-3 rounded-2xl bg-[var(--color-bg-2)] px-4 py-3 text-[13.5px] font-semibold break-all" data-screen-link>{link}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="svc-btn go sm !px-4" onClick={copy}><Copy size={16} aria-hidden /> Copy link</button>
        <a href={link} target="_blank" rel="noreferrer" className="svc-btn quiet sm !px-4 !bg-[var(--color-fill-2)]"><ExternalLink size={16} aria-hidden /> Open</a>
        <button type="button" className="svc-btn quiet sm !px-4 !bg-[var(--color-fill-2)]" onClick={() => setQr(true)}><QrCode size={16} aria-hidden /> QR</button>
        <button type="button" disabled={busy} className="svc-btn quiet sm !px-4 !bg-[var(--color-fill-2)]" onClick={() => void rotate()} data-rotate-screen><RefreshCw size={16} aria-hidden /> New link</button>
        <button type="button" disabled={busy} className="svc-btn quiet sm !px-4 !bg-[var(--color-fill-2)] !text-[var(--color-red)]" onClick={() => void remove()} data-remove-screen><Trash2 size={16} aria-hidden /> Remove</button>
      </div>
      <Sheet open={ed !== null} onClose={() => setEd(null)} title={ed === "new" ? "Add a time" : "Change this time"}>
        {ed !== null && (
          <SlotEditor key={String(ed)} slot={ed === "new" ? null : s.slots[ed] ?? null} loops={loops} own={s.playlist_id} busy={busy}
            onSave={async (k) => {
              const list = ed === "new" ? [...s.slots, k] : s.slots.map((x, j) => (j === ed ? k : x));
              if (overlapOf(list)) { toast("This overlaps another time on this TV", "err"); return; }
              if (await saveSlots(list)) { setEd(null); toast("Times saved"); }
            }}
            onRemove={ed === "new" ? undefined : async () => { if (await saveSlots(s.slots.filter((_, j) => j !== ed))) { setEd(null); toast("Times saved"); } }} />
        )}
      </Sheet>
      <Sheet open={remote} onClose={() => setRemote(false)} title={`Remote — ${s.name}`}>
        {remote && <RemotePanel screen={s} music={music.find((m) => m.id === s.music_id) ?? null} media={media} onPatch={onPatch} onMusic={onMusic} />}
      </Sheet>
      <Sheet open={qr} onClose={() => setQr(false)} title="Scan to open on the TV">
        <div className="flex flex-col items-center gap-3 pb-2">
          <div className="rounded-2xl bg-[var(--color-bg-2)] p-3 shadow-[0_0_0_1px_var(--color-separator)]"><QR value={link} size={220} /></div>
          <p className="text-[13.5px] text-steel text-center">Point the phone at the TV, then send the page to it.</p>
          <div className="w-full rounded-2xl bg-[var(--color-fill)] px-4 py-3 text-[13px] font-semibold break-all">{link}</div>
        </div>
      </Sheet>
    </div>
  );
}

/* ── one time of one TV ─────────────────────────────────────────────────────────────────────── */
function SlotEditor({ slot, loops, own, busy, onSave, onRemove }: { slot: Slot | null; loops: Loop[]; own: string | null; busy: boolean; onSave: (s: Slot) => void; onRemove?: () => void }) {
  const toast = useToast();
  const [pl, setPl] = useState(slot?.playlist_id ?? (loops.find((l) => l.id !== own) ?? loops[0])?.id ?? "");
  const [days, setDays] = useState(slot?.days ?? EVERY_DAY);
  const [from, setFrom] = useState(toHM(slot?.start ?? 420));
  const [to, setTo] = useState(toHM(slot?.end ?? 660));
  const a = fromHM(from), b = fromHM(to);
  const save = () => {
    if (a === null || b === null) { toast("Pick the hours", "err"); return; }
    if (a === b) { toast("From and to cannot be the same", "err"); return; }
    if (!days) { toast("Pick at least one day", "err"); return; }
    if (!pl) { toast("Make a loop first", "err"); return; }
    onSave({ ...(slot?.id ? { id: slot.id } : {}), days, start: a, end: b, playlist_id: pl });
  };
  const chip = (on: boolean) => cn("min-h-11 rounded-full px-4 text-[13.5px] font-extrabold", on ? "bg-[var(--color-tint)] text-white" : "bg-[var(--color-fill-2)]");
  return (
    <div className="space-y-4 pb-2" data-slot-editor>
      <Field label="Loop"><div data-slot-loop><Select value={pl} onChange={setPl} options={loops.map((l) => ({ value: l.id, label: l.name }))} /></div></Field>
      <Field label="Days">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={chip(days === EVERY_DAY)} onClick={() => setDays(EVERY_DAY)}>Every day</button>
            <button type="button" className={chip(days === WEEKDAYS)} onClick={() => setDays(WEEKDAYS)}>Mon–Fri</button>
            <button type="button" className={chip(days === WEEKEND)} onClick={() => setDays(WEEKEND)}>Sat &amp; Sun</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {DAY_NAMES.map((n, d) => {
              const on = ((days >> d) & 1) === 1;
              return <button key={n} type="button" aria-pressed={on} data-day={d} onClick={() => setDays((x) => x ^ (1 << d))} className={cn("h-11 min-w-11 rounded-xl px-2 text-[13px] font-extrabold", on ? "bg-[var(--color-tint)] text-white" : "bg-[var(--color-fill-2)]")}>{n}</button>;
            })}
          </div>
        </div>
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
        <Field label="From"><input type="time" step={60} value={from} onChange={(e) => setFrom(e.target.value)} className="!min-h-11 min-w-0" data-slot-from /></Field>
        <Field label="To" hint={a !== null && b !== null && b < a ? "Ends the next day" : undefined}><input type="time" step={60} value={to} onChange={(e) => setTo(e.target.value)} className="!min-h-11 min-w-0" data-slot-to /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {onRemove && <button type="button" disabled={busy} onClick={onRemove} className="svc-btn quiet sm !px-4 !text-[var(--color-red)]"><Trash2 size={16} aria-hidden /> Remove this time</button>}
        <button type="button" disabled={busy} onClick={save} className="svc-btn go sm !px-5 ml-auto" data-save-slot><Save size={16} aria-hidden /> Save</button>
      </div>
    </div>
  );
}

/* ── the selected loop ──────────────────────────────────────────────────────────────────────── */
function LoopEditor({ loop, draft, dirty, saving, media, storage, set, onSave, onRemove, onPreview }: {
  loop: Loop; draft: Draft; dirty: boolean; saving: boolean; media: Map<string, SignMedia>; storage: string;
  set: (fn: (d: Draft) => Draft) => void; onSave: () => void; onRemove: () => void; onPreview: () => void;
}) {
  const [drag, setDrag] = useState<{ from: number | null; over: number | null }>({ from: null, over: null });
  const secs = okSeconds(draft.seconds) ? Number(draft.seconds) : 8;
  const total = loopSeconds(draft.items, media, secs);
  const n = draft.items.length;
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= n) return;
    set((d) => { const items = [...d.items]; const [it] = items.splice(from, 1); items.splice(to, 0, it); return { ...d, items }; });
  };
  const patchItem = (k: string, seconds: number | null) => set((d) => ({ ...d, items: d.items.map((i) => (i.k === k ? { ...i, seconds } : i)) }));

  return (
    <div className="mt-4 space-y-4" data-signage-editor={loop.id}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="Loop name"><input value={draft.name} maxLength={60} onChange={(e) => set((d) => ({ ...d, name: e.target.value }))} className="!min-h-11" data-loop-name /></Field>
        <Field label="When it reaches the end">
          <div data-loop-mode={draft.loop ? "loop" : "once"}>
            <Segmented className="w-full [&>button]:flex-1 [&>button]:min-w-0 [&>button]:!px-2" value={draft.loop ? "loop" : "once"} onChange={(v) => set((d) => ({ ...d, loop: v === "loop" }))}
              options={[{ value: "loop", label: "Loop forever" }, { value: "once", label: "Play once" }]} />
          </div>
        </Field>
        <Field label="Change picture with">
          <div data-loop-transition={draft.transition}>
            <Segmented className="w-full [&>button]:flex-1 [&>button]:min-w-0 [&>button]:!px-2" value={draft.transition} onChange={(v) => set((d) => ({ ...d, transition: v }))}
              options={TRANSITIONS.map((t) => ({ value: t.key, label: t.label }))} />
          </div>
        </Field>
        <Field label="Picture size">
          <div data-loop-fit={draft.fit}>
            <Segmented className="w-full [&>button]:flex-1 [&>button]:min-w-0 [&>button]:!px-2" value={draft.fit} onChange={(v) => set((d) => ({ ...d, fit: v }))}
              options={FITS.map((f) => ({ value: f.key, label: f.label }))} />
          </div>
        </Field>
        <Field label="Each picture shows for (seconds)" hint="From 2 to 600.">
          <input type="number" inputMode="numeric" min={2} max={600} step={1} value={draft.seconds} className="!min-h-11 num" data-loop-seconds
            onChange={(e) => set((d) => ({ ...d, seconds: e.target.value === "" ? "" : Math.round(Number(e.target.value)) }))} />
        </Field>
      </div>

      {n === 0
        ? <p className="rounded-2xl bg-[var(--color-fill)] px-4 py-5 text-[14px] text-steel text-center">This loop is empty. Use Add to loop on a file in the library.</p>
        : (
          <ol className="space-y-2" aria-label="Items in this loop">
            {draft.items.map((it, i) => {
              const m = media.get(it.media_id);
              return (
                <li key={it.k} data-signage-item={it.media_id} data-index={i}
                  onDragOver={(e) => { if (drag.from === null) return; e.preventDefault(); if (drag.over !== i) setDrag((d) => ({ ...d, over: i })); }}
                  onDrop={(e) => { if (drag.from === null) return; e.preventDefault(); move(drag.from, i); setDrag({ from: null, over: null }); }}
                  className={cn("rounded-2xl bg-[var(--color-fill)] p-2.5 flex flex-wrap items-center gap-x-3 gap-y-2", drag.from !== null && drag.over === i && drag.from !== i && "ring-2 ring-[var(--color-tint)]", drag.from === i && "opacity-50")}>
                  <span draggable aria-hidden title="Drag to move"
                    onDragStart={(e) => { setDrag({ from: i, over: i }); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); const row = e.currentTarget.closest("li"); if (row) e.dataTransfer.setDragImage(row, 24, 24); }}
                    onDragEnd={() => setDrag({ from: null, over: null })}
                    className="hidden [@media(pointer:fine)]:grid h-11 w-6 shrink-0 place-items-center cursor-grab text-[var(--color-label-3)]"><GripVertical size={18} /></span>
                  <span className="w-5 shrink-0 text-center text-[13px] font-extrabold text-steel">{i + 1}</span>
                  <div className="w-24 sm:w-28 shrink-0">{m ? <Thumb m={m} storage={storage} /> : <div className="aspect-video rounded-xl bg-[var(--color-fill-2)]" />}</div>
                  <div className="min-w-0 flex-1 basis-32">
                    <div className="truncate text-[13.5px] font-bold" title={m?.name}>{m?.name ?? "Missing file"}</div>
                    {m && <div className="mt-1"><KindBadge m={m} seconds={it.seconds ?? secs} /></div>}
                    {m?.kind === "image" && (
                      <input type="number" inputMode="numeric" min={2} max={600} step={1} value={it.seconds ?? ""} placeholder={`${secs}`} aria-label="Seconds for this picture"
                        onChange={(e) => patchItem(it.k, e.target.value === "" ? null : Math.round(Number(e.target.value)))} className="mt-1.5 !min-h-11 !w-28 num" data-item-seconds />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)} className={iconBtn} data-move-up><ArrowUp size={18} aria-hidden /></button>
                    <button type="button" aria-label="Move down" disabled={i === n - 1} onClick={() => move(i, i + 1)} className={iconBtn} data-move-down><ArrowDown size={18} aria-hidden /></button>
                    <button type="button" aria-label="Take out of the loop" onClick={() => set((d) => ({ ...d, items: d.items.filter((x) => x.k !== it.k) }))} className={cn(iconBtn, "text-[var(--color-red)]")} data-remove-item><Trash2 size={18} aria-hidden /></button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--color-separator)] pt-3">
        <div className="min-w-0 flex-1 basis-40 text-[13.5px]">
          <span className="font-bold">{n === 1 ? "1 item" : `${n} items`}</span><span className="text-steel"> · {fmtLength(total)} long</span>
          {dirty && <span className="ml-2 font-bold text-[var(--color-orange)]" data-unsaved>Unsaved changes</span>}
        </div>
        <button type="button" disabled={n === 0} onClick={onPreview} className="svc-btn quiet sm !px-4" data-preview-loop><Play size={16} aria-hidden /> Preview</button>
        <button type="button" onClick={onRemove} className="svc-btn quiet sm !px-4 !text-[var(--color-red)]" data-delete-loop><Trash2 size={16} aria-hidden /> Delete loop</button>
        <button type="button" disabled={!dirty || saving} onClick={onSave} className="svc-btn go sm !px-5" data-save-loop><Save size={16} aria-hidden /> {saving ? "Saving…" : "Save loop"}</button>
      </div>
    </div>
  );
}

/* ── preview: the loop played in the page, a rough copy of what the TV does ───────────────────── */
function Preview({ items, loop, transition, fit, seconds, storage }: { items: { m: SignMedia; seconds: number | null }[]; loop: boolean; transition: Transition; fit: Fit; seconds: number; storage: string }) {
  const [pos, setPos] = useState({ i: 0, t: 0, done: false });
  const n = items.length;
  const cur = items[Math.min(pos.i, Math.max(0, n - 1))];
  const advance = useCallback(() => setPos((p) => { const nx = nextIndex(p.i, n, loop); return nx < 0 ? { ...p, done: true } : { i: nx, t: p.t + 1, done: false }; }), [n, loop]);
  const hold = cur ? holdMs({ kind: cur.m.kind, seconds: cur.seconds ?? seconds, duration_ms: cur.m.duration_ms }) : 0;
  useEffect(() => {
    if (pos.done || !hold) return;
    const t = setTimeout(advance, hold);
    return () => clearTimeout(t);
  }, [pos.t, pos.done, hold, advance]);

  if (!cur) return <p className="py-6 text-center text-[14px] text-steel">Nothing in this loop yet.</p>;
  const url = mediaUrl(storage, cur.m.path);
  const fitCls = fit === "cover" ? "object-cover" : "object-contain";
  const dur = transition === "none" ? 0 : 0.5;
  return (
    <div className="space-y-3" data-signage-preview>
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl" style={{ background: "black" }}>
        <AnimatePresence initial={false}>
          <motion.div key={pos.t} className="absolute inset-0"
            initial={transition === "slide" ? { x: "100%" } : transition === "fade" ? { opacity: 0 } : false}
            animate={{ x: 0, opacity: 1 }} exit={transition === "slide" ? { x: "-100%" } : { opacity: 0 }} transition={{ duration: dur, ease: "easeInOut" }}>
            {cur.m.kind === "video"
              ? <video src={url} autoPlay muted playsInline onEnded={advance} onError={advance} className={cn("h-full w-full", fitCls)} />
              : <img src={url} alt="" className={cn("h-full w-full", fitCls)} />}
          </motion.div>
        </AnimatePresence>
        {pos.done && (
          <div className="absolute inset-0 z-10 grid place-items-center" style={{ background: "color-mix(in srgb, black 70%, transparent)" }}>
            <button type="button" onClick={() => setPos((p) => ({ i: 0, t: p.t + 1, done: false }))} className="svc-btn go sm !px-5"><RotateCcw size={16} aria-hidden /> Play again</button>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 text-[13.5px]">
        <span className="font-bold">{pos.done ? "Finished" : `${Math.min(pos.i + 1, n)} of ${n}`}</span>
        <span className="text-steel">{loop ? "Loops forever" : "Plays once"}</span>
      </div>
    </div>
  );
}
