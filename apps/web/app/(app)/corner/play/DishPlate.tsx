"use client";
/**
 * A dish on its plate (look, 2026-12-26), for Kitchen Rush and Menu Master: a rendered china plate with the property's own photo in its well.
 * No photo (or it cannot be read): a stock photograph of the same kind of dish, else a covered plate — a steel cloche, never a guess.
 * `tilt` is the kitchen's view across the pass, `flat` is from above, `DishThumb` is the small round picture on a ticket or a list.
 */
import { memo, useEffect, useState } from "react";
import type { CornerDish } from "@/lib/corner";
import { cornerPhoto, loadBigPhoto } from "@/lib/corner/photos";
import { foodUrl, hasOwnPlate, sceneUrl, stockFood } from "@/lib/corner/art/pictures";
import s from "./DishPlate.module.css";

export type PlateDish = Pick<CornerDish, "name" | "veg" | "photo">;

/** `src` is null only while the photo is being looked up (an empty plate), and `own` / `covered` say what it sits on. */
type Picture = { src: string | null; own: boolean; covered: boolean; onError?: () => void };

function useDishPicture(dish: PlateDish, big: boolean): Picture {
  const { photo } = dish;
  // the answer carries the photo it is for, so a changed dish never shows the last one's picture
  const [got, setGot] = useState<{ photo: string; src: string | null } | null>(null);
  useEffect(() => {
    if (!photo) return;
    let live = true;
    let sharp = false;
    const put = (src: string | null) => { if (live) setGot({ photo, src }); };
    void cornerPhoto(photo).then((u) => { if (!sharp) put(u); }).catch(() => { if (!sharp) put(null); });
    if (big) void loadBigPhoto(photo).then((u) => { if (u) { sharp = true; put(u); } });
    return () => { live = false; };
  }, [photo, big]);

  if (photo && (!got || got.photo !== photo)) return { src: null, own: false, covered: false };
  if (photo && got?.src) return { src: got.src, own: false, covered: false, onError: () => setGot({ photo, src: null }) };
  const food = stockFood(dish.name, dish.veg);
  return food ? { src: foodUrl(food), own: hasOwnPlate(food), covered: false } : { src: null, own: false, covered: true };
}

/** A plate, as wide as its box. Decorative: the dish's name is always beside it in words. */
export const DishPlate = memo(function DishPlate({ name, veg, photo, view }: PlateDish & { view: "tilt" | "flat" }) {
  const p = useDishPicture({ name, veg, photo }, view === "flat");
  const tilt = view === "tilt";
  const under = p.covered ? (tilt ? "clocheT" : "cloche") : p.own ? (tilt ? "ownT" : "own") : tilt ? "plateT" : "plate";
  return (
    <span className={`${s.plate} ${tilt ? s.tilt : s.flat} ${p.own ? s.own : ""}`} aria-hidden data-plate={p.covered ? "covered" : p.src ? "photo" : "empty"}>
      {/* eslint-disable-next-line @next/next/no-img-element -- our own small render, already webp at the right size */}
      <img src={sceneUrl(under)} alt="" width={tilt ? 600 : 900} height={tilt ? 500 : 900} draggable={false} decoding="async" className={s.china} />
      {p.src && (
        <span className={s.food}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a kept thumbnail (object URL) or a small network one; next/image cannot take a blob */}
          <img src={p.src} alt="" draggable={false} decoding="async" onError={p.onError} />
        </span>
      )}
    </span>
  );
});

/** The small round picture of a dish. */
export const DishThumb = memo(function DishThumb({ name, veg, photo }: PlateDish) {
  const p = useDishPicture({ name, veg, photo }, false);
  const src = p.src ?? (p.covered ? sceneUrl("cloche") : null);
  return (
    <span className={`${s.thumb} ${p.covered ? s.thumbCovered : ""}`} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
      {src && <img src={src} alt="" draggable={false} decoding="async" onError={p.onError} />}
    </span>
  );
});
