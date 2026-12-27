"use client";
import { useEffect, useState } from "react";
import { MapPin, X } from "lucide-react";
import { PlacePicker } from "./PlacePicker";

/** The owner's first page while the property has no location (0256): a new sign-up, a property made for them, a new outlet. */
export function PlaceCard({ rid, property }: { rid: string; property: string }) {
  const key = `df-place-later:${rid}`;
  const [show, setShow] = useState(false);
  useEffect(() => { try { setShow(Number(localStorage.getItem(key) ?? 0) < Date.now()); } catch { setShow(true); } }, [key]);
  if (!show) return null;
  return (
    <section className="feather relative mb-4 p-5" data-place-card>
      <div className="mb-4 flex items-start gap-3 pr-11">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--color-fill)] text-[var(--color-tint)]"><MapPin size={18} aria-hidden /></span>
        <div className="min-w-0"><h2 className="text-base font-semibold">Where is {property}?</h2><p className="mt-0.5 text-[13px] text-[var(--color-label-2)]">Set it once. Then you can let staff work only near the property.</p></div>
      </div>
      <button type="button" aria-label="Not now" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full text-[var(--color-label-2)] hover:bg-[var(--color-fill)]" onClick={() => { try { localStorage.setItem(key, String(Date.now() + 7 * 86400000)); } catch { /* private mode */ } setShow(false); }} data-place-later><X size={18} aria-hidden /></button>
      <PlacePicker was={null} onSaved={() => setShow(false)} />
    </section>
  );
}
