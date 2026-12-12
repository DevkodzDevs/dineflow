"use client";
import { ArrowDown, ArrowUp, Music, Save, Trash2 } from "lucide-react";
import { Field, Segmented, Switch, cn } from "@/components/ui";
import { fmtLength, musicSeconds, songTitle, type MusicLoop, type RepeatMode, type SignMedia } from "@/lib/signage";

/**
 * One music loop being edited (0229): its name, Shuffle, Repeat, and its songs in playing order. The draft lives in the page
 * (so "Add to music" from the library reaches it); Save sends the whole loop at once. See docs/sections/signage.md.
 */
export type MDraft = { name: string; shuffle: boolean; repeat: RepeatMode; items: string[] };
export const toMDraft = (m: MusicLoop): MDraft => ({ name: m.name, shuffle: m.shuffle, repeat: m.repeat, items: [...m.items] });
export const mSig = (d: MDraft) => JSON.stringify([d.name.trim(), d.shuffle, d.repeat, d.items]);

const iconBtn = "h-11 w-11 shrink-0 rounded-xl grid place-items-center bg-[var(--color-fill-2)] text-[var(--color-label)] hover:bg-[var(--color-fill)] active:scale-95 transition disabled:opacity-40";

export function MusicLoopEditor({ loop, draft, dirty, saving, media, set, onSave, onRemove }: {
  loop: MusicLoop; draft: MDraft; dirty: boolean; saving: boolean; media: Map<string, SignMedia>;
  set: (fn: (d: MDraft) => MDraft) => void; onSave: () => void; onRemove: () => void;
}) {
  const n = draft.items.length;
  const total = musicSeconds(draft.items, media);
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= n) return;
    set((d) => { const items = [...d.items]; const [it] = items.splice(from, 1); items.splice(to, 0, it); return { ...d, items }; });
  };

  return (
    <div className="mt-4 space-y-4" data-music-editor={loop.id}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="Music loop name"><input value={draft.name} maxLength={60} onChange={(e) => set((d) => ({ ...d, name: e.target.value }))} className="!min-h-11" data-music-name /></Field>
        <Field label="Repeat" hint="Off plays the songs once, then stops.">
          <div data-music-repeat={draft.repeat}>
            <Segmented className="w-full [&>button]:flex-1 [&>button]:min-w-0 [&>button]:!px-2" value={draft.repeat} onChange={(v) => set((d) => ({ ...d, repeat: v }))}
              options={[{ value: "all", label: "All" }, { value: "one", label: "One" }, { value: "off", label: "Off" }]} />
          </div>
        </Field>
        <div className="min-h-11 flex items-center" data-music-shuffle={draft.shuffle ? "on" : "off"}>
          <Switch on={draft.shuffle} onChange={(v) => set((d) => ({ ...d, shuffle: v }))} label="Shuffle" />
        </div>
      </div>

      {n === 0
        ? <p className="rounded-2xl bg-[var(--color-fill)] px-4 py-5 text-[14px] text-steel text-center">This music loop is empty. Use Add to music on a song in the library.</p>
        : (
          <ol className="space-y-2" aria-label="Songs in this music loop">
            {draft.items.map((id, i) => {
              const m = media.get(id);
              return (
                <li key={id} data-music-item={id} data-index={i} className="rounded-2xl bg-[var(--color-fill)] p-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="w-5 shrink-0 text-center text-[13px] font-extrabold text-steel">{i + 1}</span>
                  <span className="h-11 w-11 shrink-0 rounded-xl grid place-items-center bg-[var(--color-fill-2)] text-[var(--color-label-2)]"><Music size={18} aria-hidden /></span>
                  <div className="min-w-0 flex-1 basis-32">
                    <div className="truncate text-[13.5px] font-bold" title={m?.name}>{m ? songTitle(m.name) : "Missing song"}</div>
                    <div className="text-[12.5px] text-steel">{m?.duration_ms ? fmtLength(m.duration_ms / 1000) : "Length unknown"}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)} className={iconBtn} data-music-up><ArrowUp size={18} aria-hidden /></button>
                    <button type="button" aria-label="Move down" disabled={i === n - 1} onClick={() => move(i, i + 1)} className={iconBtn} data-music-down><ArrowDown size={18} aria-hidden /></button>
                    <button type="button" aria-label="Take out of the music loop" onClick={() => set((d) => ({ ...d, items: d.items.filter((x) => x !== id) }))} className={cn(iconBtn, "text-[var(--color-red)]")} data-music-remove-item><Trash2 size={18} aria-hidden /></button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--color-separator)] pt-3">
        <div className="min-w-0 flex-1 basis-40 text-[13.5px]">
          <span className="font-bold">{n === 1 ? "1 song" : `${n} songs`}</span><span className="text-steel"> · {fmtLength(total)} long</span>
          {dirty && <span className="ml-2 inline-flex items-center gap-1.5 font-bold text-[var(--color-orange)]" data-unsaved><span className="h-2 w-2 rounded-full bg-[var(--color-orange)]" aria-hidden />Unsaved changes</span>}
        </div>
        <button type="button" onClick={onRemove} className="svc-btn quiet sm !px-4 !text-[var(--color-red)]" data-delete-music><Trash2 size={16} aria-hidden /> Delete music loop</button>
        <button type="button" disabled={!dirty || saving} onClick={onSave} className="svc-btn go sm !px-5" data-save-music><Save size={16} aria-hidden /> {saving ? "Saving…" : "Save music loop"}</button>
      </div>
    </div>
  );
}
