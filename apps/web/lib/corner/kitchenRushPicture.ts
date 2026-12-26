"use client";
/**
 * A dish's picture for the two menu games (look, T6/T7): the property's own photo through `cornerPhoto()` (a kept copy, the network, or
 * nothing when offline and not kept), and the drawn dish of `plateFor()` when there is no photo, it fails to load, or the phone is
 * offline without a copy. Lives here (not in `art/`, which may import nothing but itself) and is shared by Kitchen Rush and Menu Master.
 */
import { useEffect, useState } from "react";
import { cornerPhoto } from "./photos";
import { dish as drawnDish, plateFor } from "./art/food";
import { svgDataUrl } from "./art/svg";

/** The drawn stand-in for a dish: the same dish for the same name on every phone. */
export const drawnDishUrl = (name: string, category?: string | null): string => svgDataUrl(drawnDish(plateFor(name, category)).svg);

/** `src` is the photo (object URL or network URL) or null; call `onError` from the `<img>` so a broken photo becomes the drawn dish. */
export function useDishPicture(photo: string | null | undefined): { src: string | null; onError: () => void } {
  const [src, setSrc] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    let live = true;
    setBroken(false);
    if (!photo) { setSrc(null); return; }
    void cornerPhoto(photo).then((u) => { if (live) setSrc(u); }).catch(() => { if (live) setSrc(null); });
    return () => { live = false; };
  }, [photo]);
  return { src: broken ? null : src, onError: () => setBroken(true) };
}
