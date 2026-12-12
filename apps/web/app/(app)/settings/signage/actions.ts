"use server";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { SIGNAGE_BUCKET, SIGN_FILE_MAX, kindOf, safeFileName, type SignBoard, type SignMedia, type Loop, type SignScreen, type Slot, type Transition, type Fit, type Orientation, type MusicLoop, type RepeatMode, type RemoteOp, type RemoteState, type NowPlaying } from "@/lib/signage";

/**
 * Settings → Signage (0218). Every write is a signage_* function that checks the caller itself (owner or manager of this
 * property, the add-on on). A file goes from the browser straight to the bucket on a signed address (a server action's
 * body stops at 2 MB) and is then registered with `signageMediaAdd`, which reads its size and type from the stored object.
 * Nothing here revalidates the page: the page keeps its own state (a server re-render after each click would reset it).
 */
type Err = { error: string };
const fail = (e: { message: string } | null, fallback: string): Err => ({
  error: e?.message ? (/schema cache|does not exist|Could not find the function/i.test(e.message) ? "Signage is not on this database yet. It arrives with the next update." : e.message.replace(/^./, (c) => c.toUpperCase())) : fallback,
});

export async function signageBoard(): Promise<{ ok: true; board: SignBoard } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_board");
  if (error) return fail(error, "Could not read the TV screens.");
  return { ok: true, board: data as SignBoard };
}

/** A signed address to send one file to this property's folder. */
export async function signageUploadUrl(name: string, bytes: number, mime: string): Promise<{ ok: true; path: string; token: string } | Err> {
  if (!kindOf(mime)) return { error: "Only pictures (JPG, PNG, WebP, GIF), videos (MP4, WebM) and songs (MP3, M4A, AAC, OGG, WAV) can go on a TV." };
  if (!Number.isFinite(bytes) || bytes <= 0) return { error: "That file could not be read." };
  if (bytes > SIGN_FILE_MAX) return { error: `That file is ${(bytes / 1048576).toFixed(1)} MB — a file is 50 MB at most.` };
  const session = await requireSession();
  const s = await createClient();
  const path = `${session.restaurant.id}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}-${safeFileName(name)}`;
  const signed = await s.storage.from(SIGNAGE_BUCKET).createSignedUploadUrl(path);
  if (signed.error || !signed.data) return fail(signed.error, "The file could not be sent.");
  return { ok: true, path, token: signed.data.token };
}

/** Register a file the browser has sent. Refused (over the property's space, a wrong type): the object is removed. */
export async function signageMediaAdd(path: string, name: string, width: number | null, height: number | null, durationMs: number | null): Promise<{ ok: true; media: SignMedia } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_media_add", {
    p_path: path, p_name: name.slice(0, 120),
    p_width: width ? Math.round(width) : null, p_height: height ? Math.round(height) : null, p_duration_ms: durationMs ? Math.round(durationMs) : null,
  });
  if (error) { await s.storage.from(SIGNAGE_BUCKET).remove([path]).catch(() => null); return fail(error, "Could not keep the file."); }
  return { ok: true, media: data as SignMedia };
}

/** Remove a file from the library and every loop; then from the bucket. */
export async function signageMediaRemove(id: string): Promise<{ ok: true } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_media_remove", { p_id: id });
  if (error) return fail(error, "Could not remove the file.");
  const path = (data as { path?: string } | null)?.path;
  if (path) await s.storage.from(SIGNAGE_BUCKET).remove([path]).catch(() => null);
  return { ok: true };
}

export async function signageLoopSave(loop: { id: string | null; name: string; loop: boolean; transition: Transition; fit: Fit; seconds: number; items: { media_id: string; seconds: number | null }[] }): Promise<{ ok: true; loop: Loop } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_playlist_save", {
    p_id: loop.id, p_name: loop.name, p_loop: loop.loop, p_transition: loop.transition, p_fit: loop.fit, p_seconds: Math.round(loop.seconds),
    p_items: loop.items.map((i) => ({ media_id: i.media_id, seconds: i.seconds == null ? null : Math.round(i.seconds) })),
  });
  if (error) return fail(error, "Could not save the loop.");
  return { ok: true, loop: data as Loop };
}

export async function signageLoopRemove(id: string): Promise<{ ok: true } | Err> {
  const s = await createClient();
  const { error } = await s.rpc("signage_playlist_remove", { p_id: id });
  if (error) return fail(error, "Could not remove the loop.");
  return { ok: true };
}

export async function signageScreenSave(screen: { id: string | null; name: string; playlist_id: string | null; orientation: Orientation }): Promise<{ ok: true; screen: Omit<SignScreen, "slots"> } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_screen_save", { p_id: screen.id, p_name: screen.name, p_playlist_id: screen.playlist_id, p_orientation: screen.orientation });
  if (error) return fail(error, "Could not save the TV.");
  return { ok: true, screen: data as Omit<SignScreen, "slots"> };   // the page keeps the TV's times (a new TV has none)
}

/** One TV's times, saved whole (0219): [{days, start, end, playlist_id}] in order. Answers them as saved. */
export async function signageScreenSchedule(screenId: string, slots: Slot[]): Promise<{ ok: true; slots: Slot[] } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_screen_schedule", {
    p_screen: screenId,
    p_slots: slots.map(({ days, start, end, playlist_id }) => ({ days, start, end, playlist_id })),
  });
  if (error) return fail(error, "Could not save the times.");
  return { ok: true, slots: data as Slot[] };
}

/** A new link for one TV — the old one stops at once. */
export async function signageScreenRotate(id: string): Promise<{ ok: true; key: string } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_screen_rotate", { p_id: id });
  if (error) return fail(error, "Could not make a new link.");
  return { ok: true, key: data as string };
}

export async function signageScreenRemove(id: string): Promise<{ ok: true } | Err> {
  const s = await createClient();
  const { error } = await s.rpc("signage_screen_remove", { p_id: id });
  if (error) return fail(error, "Could not remove the TV.");
  return { ok: true };
}

/* ── music (0229) ─────────────────────────────────────────────────────────────────────────────── */

/** A file's new name in the library (pictures, videos and songs alike). */
export async function signageMediaRename(id: string, name: string): Promise<{ ok: true; id: string; name: string } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_media_rename", { p_id: id, p_name: name.slice(0, 120) });
  if (error) return fail(error, "Could not rename the file.");
  const d = data as { id: string; name: string };
  return { ok: true, id: d.id, name: d.name };
}

/** A music loop made (id null) or changed, whole: its songs are media ids in playing order. Answers it as saved. */
export async function signageMusicSave(id: string | null, name: string, shuffle: boolean, repeat: RepeatMode, crossfade: number, items: string[]): Promise<{ ok: true; music: MusicLoop } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_music_save", {
    p_id: id, p_name: name, p_shuffle: shuffle, p_repeat: repeat, p_crossfade: Math.min(12, Math.max(0, Math.round(crossfade))), p_items: items,
  });
  if (error) return fail(error, "Could not save the music loop.");
  return { ok: true, music: data as MusicLoop };
}

export async function signageMusicRemove(id: string): Promise<{ ok: true } | Err> {
  const s = await createClient();
  const { error } = await s.rpc("signage_music_remove", { p_id: id });
  if (error) return fail(error, "Could not remove the music loop.");
  return { ok: true };
}

/** Shuffle and Repeat only (null keeps the value) — the Remote's two buttons. Answers the loop as saved. */
export async function signageMusicMode(id: string, shuffle: boolean | null, repeat: RepeatMode | null): Promise<{ ok: true; music: MusicLoop } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_music_mode", { p_id: id, p_shuffle: shuffle, p_repeat: repeat });
  if (error) return fail(error, "Could not change the music.");
  return { ok: true, music: data as MusicLoop };
}

/** The music a TV plays (null: none) and whether its videos play with sound. */
export async function signageScreenSound(id: string, musicId: string | null, videoSound: boolean): Promise<{ ok: true; sound: { music_id: string | null; video_sound: boolean; volume: number; playing: boolean; seq: number; topic: string } } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_screen_sound", { p_id: id, p_music_id: musicId, p_video_sound: videoSound });
  if (error) return fail(error, "Could not save the sound.");
  return { ok: true, sound: data as { music_id: string | null; video_sound: boolean; volume: number; playing: boolean; seq: number; topic: string } };
}

/** What the Remote gets back from signage_remote: the TV's state, what it last reported and the line to listen on. */
export type RemoteAnswer = RemoteState & { now: NowPlaying | null; now_at: string | null; topic: string; at: string };

/** One press of the Remote — the fallback path. The Remote itself calls signage_remote straight from the browser (faster);
 *  this one is for when that fails. The database checks the caller. */
export async function signageRemote(screenId: string, op: RemoteOp, item?: string | null, value?: number | null): Promise<{ ok: true; state: RemoteAnswer } | Err> {
  const s = await createClient();
  const { data, error } = await s.rpc("signage_remote", { p_screen: screenId, p_op: op, p_item: item ?? null, p_value: value == null ? null : Math.round(value) });
  if (error) return fail(error, "The Remote could not reach the TV.");
  return { ok: true, state: data as RemoteAnswer };
}
