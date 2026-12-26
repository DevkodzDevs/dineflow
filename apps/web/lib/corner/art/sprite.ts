/**
 * Sprites for the canvas games (look, T2): an SVG piece rasterised once into an off-screen canvas at device-pixel size, then copied
 * with `drawImage` every frame. Re-made only when the size changes (a resize), never per frame.
 *
 * Browser only, and nothing here touches the DOM at import time (vitest runs in node): the DOM is reached inside `loadSprite`.
 * Side capped at 1024 device px so a big monitor cannot ask for a huge bitmap. App code never reads pixels back.
 */
import { svgDataUrl, type Piece } from "./svg";

/** The largest side of a sprite, in device pixels. */
export const MAX_SPRITE_SIDE = 1024;

/** The bitmap size for a sprite shown `cssW × cssH` CSS pixels wide at `dpr`: rounded up, at least 1, never over `MAX_SPRITE_SIDE` on a side (kept in proportion). */
export function spriteSize(cssW: number, cssH: number, dpr: number): { w: number; h: number; scale: number } {
  const d = Math.max(0.5, dpr || 1);
  let w = Math.max(1, cssW * d), h = Math.max(1, cssH * d);
  const k = Math.min(1, MAX_SPRITE_SIDE / Math.max(w, h));
  w *= k; h *= k;
  return { w: Math.max(1, Math.ceil(w)), h: Math.max(1, Math.ceil(h)), scale: k * d };
}

/**
 * The part of a `sw × sh` source that covers a `dw × dh` box (like CSS `object-fit: cover`), centred by default.
 * `ax`, `ay` in 0…1 slide the crop (0 = keep the left / top edge, 1 = the right / bottom).
 */
export function coverRect(sw: number, sh: number, dw: number, dh: number, ax = 0.5, ay = 0.5): { sx: number; sy: number; sw: number; sh: number } {
  if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return { sx: 0, sy: 0, sw: Math.max(0, sw), sh: Math.max(0, sh) };
  const k = Math.max(dw / sw, dh / sh);
  const cw = dw / k, ch = dh / k;
  return { sx: (sw - cw) * Math.min(1, Math.max(0, ax)), sy: (sh - ch) * Math.min(1, Math.max(0, ay)), sw: cw, sh: ch };
}

/** Draw a sprite or image into the box `x, y, w, h`, cover-fitted (cropped, not stretched). */
export function drawCover(ctx: CanvasRenderingContext2D, src: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number, ax = 0.5, ay = 0.5): void {
  const r = coverRect(src.width, src.height, w, h, ax, ay);
  ctx.drawImage(src, r.sx, r.sy, r.sw, r.sh, x, y, w, h);
}

const cache = new Map<string, Promise<HTMLCanvasElement>>();

/**
 * The piece (or any complete SVG string) as a canvas of `cssW × cssH` CSS pixels at `dpr`, made once per size. Resolves when the
 * image has decoded; rejects if the browser cannot decode it (draw plain shapes meanwhile and on failure). A failed attempt is not cached.
 */
export function loadSprite(art: Piece | string, cssW: number, cssH: number, dpr: number): Promise<HTMLCanvasElement> {
  const svg = typeof art === "string" ? art : art.svg;
  const { w, h } = spriteSize(cssW, cssH, dpr);
  const key = `${w}x${h}|${svg}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const made = new Promise<HTMLCanvasElement>((resolve, reject) => {
    if (typeof document === "undefined") { reject(new Error("no document")); return; }
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d");
      if (!ctx) { reject(new Error("no 2d context")); return; }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(c);
    };
    img.onerror = () => reject(new Error("sprite decode failed"));
    img.src = svgDataUrl(svg);
  });
  cache.set(key, made);
  made.catch(() => { cache.delete(key); });
  return made;
}

/** Forget every sprite (a resize that changed the sizes: the old canvases are dropped so the browser can free them). */
export function clearSprites(): void { cache.clear(); }
