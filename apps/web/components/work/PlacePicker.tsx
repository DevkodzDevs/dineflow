"use client";
import { useState, useTransition } from "react";
import { Link2, MapPin } from "lucide-react";
import { Button, ask, cn } from "@/components/ui";
import { reach } from "@/lib/reach";
import { savePlace, readPlace } from "@/app/(app)/settings/workActions";

/**
 * Where the property is (0256): one tap at the property, or a Google Maps link pasted from anywhere. Nothing is kept until the
 * owner has said yes to the place found. Used in Settings → Attendance and on the owner's first page while it is not set.
 */
export function PlacePicker({ was, onSaved }: { was: { lat: number; lng: number } | null; onSaved?: (p: { lat: number; lng: number }) => void }) {
  const [text, setText] = useState(""), [found, setFound] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null), [finding, setFinding] = useState(false), [pending, start] = useTransition();
  const here = () => {
    setMsg(null); if (!navigator.geolocation) return setMsg("This browser cannot share a location. Paste a Google Maps link instead.");
    setFinding(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setFinding(false); setFound({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), accuracy: Math.round(p.coords.accuracy) }); },
      (e) => { setFinding(false); setMsg(e.code === 1 ? "Location is blocked for this site. Allow it, or paste a Google Maps link." : "Could not find this device. Paste a Google Maps link instead."); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };
  const read = () => start(async () => { setMsg(null); const r = await reach(() => readPlace(text)); if ("error" in r && r.error) setMsg(r.error); else if ("lat" in r) setFound(r); });
  const save = async () => {                      // asked before the transition: inside one the box would never be drawn
    if (!found) return; setMsg(null);
    if (was && !(await ask({ title: "Move the property's location?", body: "Staff will be able to work only around the new place.", ok: "Move it", tone: "go" }))) return;
    start(async () => {
      const r = await reach(() => savePlace(found.lat, found.lng));
      if (r.error) return setMsg(r.error);
      const p = { lat: found.lat, lng: found.lng }; setFound(null); setText(""); onSaved?.(p);
    });
  };
  return (
    <div className="space-y-3" data-place-picker>
      <Button type="button" variant={was ? "outline" : "primary"} className="w-full sm:w-auto" loading={finding} disabled={pending} onClick={here} data-place-here><MapPin size={16} aria-hidden /> I&apos;m at the property — use this location</Button>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) read(); }}>
        <label className="min-w-0 flex-1"><span className="sr-only">Google Maps link</span><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Or paste a Google Maps link" autoComplete="off" data-place-link /></label>
        <Button variant="gray" loading={pending && !found} disabled={!text.trim() || pending} data-place-read><Link2 size={16} aria-hidden /> Find</Button>
      </form>
      {found && <div className="rounded-2xl border border-[var(--color-separator)] p-4" data-place-found>
        <div className="flex items-center gap-2 text-[14px] font-semibold"><MapPin size={16} className="shrink-0 text-[var(--color-green)]" aria-hidden /><span className="num min-w-0 truncate">{found.lat}, {found.lng}</span></div>
        {found.accuracy != null && <p className={cn("mt-1 text-[12.5px]", found.accuracy > 150 ? "font-semibold text-[var(--color-red)]" : "text-[var(--color-label-2)]")}>{found.accuracy > 150 ? `This device is only sure within ${found.accuracy} m. A Google Maps link is better.` : `Sure within ${found.accuracy} m`}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={`https://www.google.com/maps?q=${found.lat},${found.lng}`} target="_blank" rel="noreferrer" className="btn btn-gray inline-flex min-h-11 items-center px-4 text-[14px] font-semibold">See it on the map</a>
          <Button type="button" loading={pending} onClick={() => void save()} data-place-save>This is right</Button>
        </div>
      </div>}
      {msg && <p role="alert" className="text-[13.5px] font-semibold text-[var(--color-red)]" data-place-msg>{msg}</p>}
    </div>
  );
}
