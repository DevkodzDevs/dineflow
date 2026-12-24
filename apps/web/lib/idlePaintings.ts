/**
 * The idle screen's two paintings (2026-12-21, the owner: "this is too good … I need more motion", then "do the same for
 * calm"; both approved first as an artifact). DineFlow's own pictures, made for it — no one else's art:
 *  - **Crimson ronin**: an ancient red maple on the left, a samurai in a straw hat on the right facing it, a full moon. The
 *    leaves ripple as gusts pass, the cloak flaps, maple leaves fall, red mist drifts along the hills.
 *  - **Calm night**: a full moon over snowy peaks and a still lake, fireflies in the reeds. The water ripples and the moon's
 *    path glitters, stars twinkle, clouds and mist drift, fireflies blink and wander, a shooting star every 11 s.
 * Each comes in two styles: **paint** (the picture itself, brought to life) and **letters** (the picture as crisp small
 * letters, the painting faint underneath). The pictures ship inside the app (lib/idle-art, ~110–240 KB each, served from
 * /_next/static/ which the service worker keeps), so they play offline.
 *
 * Coordinates in the maps are fractions of each picture. The colours are the pictures' own, not theme tokens: they are art,
 * like a photo (lib/idleScenes.ts says the same of the drawn picture).
 */
import roninWide from "./idle-art/ronin-wide.webp";
import roninTall from "./idle-art/ronin-tall.webp";
import calmWide from "./idle-art/calm-wide.webp";
import { hash2 } from "./idleScenes";

export type Painting = "calm" | "ronin";
export type PaintStyle = "paint" | "letters";
type Kind = "wide" | "tall";
type Src = string | { src: string };
const srcOf = (m: Src) => (typeof m === "string" ? m : m.src);
const SRC: Record<Painting, Record<Kind, Src>> = {
  ronin: { wide: roninWide, tall: roninTall },
  calm: { wide: calmWide, tall: calmWide },   // one painting serves both shapes: a tall screen is cut around the moon
};
export const PAINTING_BG: Record<Painting, string> = { ronin: "#050203", calm: "#02030a" };

const IMG = new Map<string, HTMLImageElement>();
/** The picture, once it has loaded (starts loading it on the first call). */
function image(p: Painting, kind: Kind): HTMLImageElement | null {
  const src = srcOf(SRC[p][kind]);
  let im = IMG.get(src);
  if (!im) { im = new Image(); im.decoding = "async"; im.src = src; IMG.set(src, im); }
  return im.complete && im.naturalWidth ? im : null;
}
/** Fetch a painting ahead of time (both shapes), so it is on the device — and in the service worker's cache — before it is needed. */
export function preloadPainting(p: Painting) { image(p, "wide"); image(p, "tall"); }

const RAMP = " .,:;-~=+*ixzXYUO0QZ#%&8@";
const DENSE = "#%&8@$QZ0";
const FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const canvasOf = (W: number, H: number) => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
const ctx2d = (c: HTMLCanvasElement, read = false) => c.getContext("2d", read ? { willReadFrequently: true } : undefined) as CanvasRenderingContext2D;

/** The part of the picture that covers the screen, and how picture fractions map to screen pixels. */
type Crop = { kind: Kind; w: number; h: number; W: number; H: number; img: HTMLImageElement; sx: number; sy: number; sw: number; sh: number };

/** A letter as it is drawn: the letter, how bright (0..1) and its colour. */
type Glyph = { g: string; lum: number; red: boolean; col: string };
type Sampler = (gx: number, gy: number) => Glyph | null;
/** The letters layer: built once per screen size, then only the letters that move are written again. */
type Letters = {
  L: HTMLCanvasElement; lc: CanvasRenderingContext2D; sample: Sampler; cols: number; rows: number; cwd: number; chd: number;
  X: (i: number) => number; off: Int16Array;
};
/** Write one letter again — shifted (dx, dy in half letters), or as a flicker (`hot`) — unless it would look the same. */
function putter(T: Letters) {
  const { lc, cols, chd, X, off, sample } = T;
  return (id: number, dx: number, dy: number, hot: number, col?: string, glyph?: string) => {
    const key = hot ? 1000 + hot : dx * 16 + dy;
    if (off[id] === key) return;
    off[id] = key;
    const i = id % cols, j = (id - i) / cols, x = X(i);
    lc.clearRect(x, j * chd, X(i + 1) - x, chd);
    const k = sample(i * 2 + dx, j * 2 + dy);
    if (!k && !hot) return;
    lc.fillStyle = hot ? (col as string) : (k as Glyph).col;
    lc.fillText(hot ? (glyph || DENSE[Math.abs(hot) % DENSE.length]) : (k as Glyph).g, x, j * chd);
  };
}
/** Letter size: 5–10 CSS px, smaller on a narrow screen, so a phone keeps the detail; whole device pixels, never smoothed. */
function letterGrid(c: Crop) {
  const scale = c.W / c.w;
  const chd = Math.max(3, Math.round(Math.max(5, Math.min(10, c.h / 118, c.w / 66)) * scale));
  const cwd = chd * 0.6, cols = Math.ceil(c.W / cwd), rows = Math.ceil(c.H / chd);
  return { chd, cwd, cols, rows, X: (i: number) => Math.round(i * cwd) };
}
/** The picture read at twice the letter grid, so each letter knows its edges (| / - \ along a strong one). */
function sampler(c: Crop, cols: number, rows: number, tone: (R: number, G: number, B: number, lum: number) => { v: number; col: string; red: boolean } | null, edge: number, edgeMin: number, gamma: number): Sampler {
  const GW = cols * 2, GH = rows * 2, s = canvasOf(GW, GH), sc = ctx2d(s, true);
  sc.imageSmoothingQuality = "high";
  sc.drawImage(c.img, c.sx, c.sy, c.sw, c.sh, 0, 0, GW, GH);
  const px = sc.getImageData(0, 0, GW, GH).data, l = [0, 0, 0, 0];
  return (gx, gy) => {
    gx = Math.max(0, Math.min(GW - 2, gx)); gy = Math.max(0, Math.min(GH - 2, gy));
    let R = 0, G = 0, B = 0;
    for (let k = 0; k < 4; k++) {
      const q = ((gy + (k >> 1)) * GW + gx + (k & 1)) * 4;
      R += px[q]; G += px[q + 1]; B += px[q + 2]; l[k] = Math.max(px[q], px[q + 1], px[q + 2]) / 255;
    }
    R /= 4; G /= 4; B /= 4;
    const t = tone(R, G, B, Math.max(R, G, B) / 255);
    if (!t) return null;
    const gx2 = (l[1] + l[3]) - (l[0] + l[2]), gy2 = (l[2] + l[3]) - (l[0] + l[1]);
    let g: string;
    if (gx2 * gx2 + gy2 * gy2 > edge && t.v > edgeMin && !t.red) {
      const o = ((Math.atan2(gy2, gx2) * 4 / Math.PI) % 4 + 4) % 4;
      g = o < 0.5 || o >= 3.5 ? "|" : o < 1.5 ? "/" : o < 2.5 ? "-" : "\\";
    } else g = RAMP[Math.max(1, Math.min(RAMP.length - 1, Math.round(Math.pow(t.v, gamma) * (RAMP.length - 1))))];
    return { g, lum: t.v, red: t.red, col: t.col };
  };
}
function crop(img: HTMLImageElement, kind: Kind, w: number, h: number, scale: number, focus: number): Crop {
  const W = Math.round(w * scale), H = Math.round(h * scale);
  const iw = img.naturalWidth, ih = img.naturalHeight, sa = w / h, ia = iw / ih;
  let sx = 0, sy = 0, sw = iw, sh = ih;
  if (sa > ia) { sh = iw / sa; sy = (ih - sh) * 0.45; } else { sw = ih * sa; sx = Math.max(0, Math.min(iw - sw, focus * iw - sw / 2)); }
  return { kind, w, h, W, H, img, sx, sy, sw, sh };
}

/* ───────────────────────────── Crimson ronin ───────────────────────────── */

// where things are, as fractions of each picture: the canopy, the cloak (x0 is the shoulder), the moon [x, y, r], the horizon
const RONIN_MAP: Record<Kind, { canopy: number[]; cloak: number[]; moon: number[]; fog: number }> = {
  wide: { canopy: [0, 0, 0.84, 0.56], cloak: [0.765, 0.37, 1, 0.75], moon: [0.887, 0.142, 0.06], fog: 0.7 },
  tall: { canopy: [0, 0, 1, 0.53], cloak: [0.655, 0.505, 1, 0.75], moon: [0.81, 0.13, 0.15], fog: 0.71 },
};
type Layer = { layer: HTMLCanvasElement; x0: number; y0: number; x1: number; y1: number };
type RoninLetters = Letters & { canopy: number[]; cloak: number[]; grass: number[]; moon: number[]; fogRow: number };
type RoninPic = Crop & { base: HTMLCanvasElement; canopy: Layer | null; cloak: Layer | null; moon: { x: number; y: number; r: number }; fogY: number; letters: RoninLetters | null };

/** Built once per screen size: the picture cut to cover the screen, the canopy and the cloak lifted onto their own layers. */
function roninBuild(img: HTMLImageElement, kind: Kind, w: number, h: number, scale: number): RoninPic {
  // the samurai and the moon are on the right: a narrower screen keeps the right of the picture
  const W = Math.round(w * scale), H = Math.round(h * scale);
  const iw = img.naturalWidth, ih = img.naturalHeight, sa = w / h, ia = iw / ih;
  let sx = 0, sy = 0, sw = iw, sh = ih;
  if (sa > ia) { sh = iw / sa; sy = (ih - sh) / 2; } else { sw = ih * sa; sx = (iw - sw) * (kind === "wide" ? 0.86 : 0.72); }
  const X = (f: number) => Math.round((f * iw - sx) / sw * W), Y = (f: number) => Math.round((f * ih - sy) / sh * H);
  const base = canvasOf(W, H), bc = ctx2d(base, true);
  bc.imageSmoothingQuality = "high";
  bc.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  const m = RONIN_MAP[kind];
  const lift = (box: number[]): Layer | null => {
    const x0 = Math.max(0, X(box[0])), y0 = Math.max(0, Y(box[1])), x1 = Math.min(W, X(box[2])), y1 = Math.min(H, Y(box[3]));
    if (x1 - x0 < 2 || y1 - y0 < 2) return null;
    const src = bc.getImageData(x0, y0, x1 - x0, y1 - y0), d = src.data;
    const out = new ImageData(x1 - x0, y1 - y0), o = out.data;
    for (let q = 0; q < d.length; q += 4) {
      const R = d[q], G = d[q + 1], B = d[q + 2];
      const a = Math.max(0, Math.min(1, (R - Math.max(G, B) - 28) / 55));
      if (a <= 0) continue;
      o[q] = R; o[q + 1] = G; o[q + 2] = B; o[q + 3] = Math.round(a * 255);
      d[q] = Math.round(R * (1 - a) + 10 * a); d[q + 1] = Math.round(G * (1 - a) + 3 * a); d[q + 2] = Math.round(B * (1 - a) + 4 * a);
    }
    bc.putImageData(src, x0, y0);
    const layer = canvasOf(x1 - x0, y1 - y0); ctx2d(layer).putImageData(out, 0, 0);
    return { layer, x0, y0, x1, y1 };
  };
  const canopy = lift(m.canopy), cloak = lift(m.cloak);
  return {
    kind, w, h, W, H, img, sx, sy, sw, sh, base, canopy, cloak, letters: null,
    moon: { x: X(m.moon[0]), y: Y(m.moon[1]), r: m.moon[2] * iw / sw * W }, fogY: Y(m.fog),
  };
}

function roninLetters(P: RoninPic): RoninLetters {
  const { cols, rows, chd, cwd, X } = letterGrid(P);
  const sample = sampler(P, cols, rows, (R, G, B, lum) => {
    if (lum < 0.11) return null;
    const red = R > 60 && R > G * 1.6;
    const up = Math.min(3.2, 1 / Math.pow(lum, 0.7));
    const q = (v: number) => Math.min(255, Math.round(v * up / 12) * 12);
    return { v: lum, red: red && Math.max(R, G, B) > 90, col: red ? `rgb(${q(R)},${q(G * 0.75)},${q(B * 0.75)})` : `rgb(${q(R)},${q(G)},${q(B)})` };
  }, 0.35, 0.25, 0.7);
  const L = canvasOf(P.W, P.H), lc = ctx2d(L);
  lc.font = `${chd}px ${FONT}`; lc.textBaseline = "top";
  const iw = P.img.naturalWidth, ih = P.img.naturalHeight, m = RONIN_MAP[P.kind];
  const inBox = (fx: number, fy: number, b: number[]) => fx >= b[0] && fx <= b[2] && fy >= b[1] && fy <= b[3];
  const canopy: number[] = [], cloak: number[] = [], grass: number[] = [], moon: number[] = [];
  const grassY = m.fog + 0.09, mr = m.moon[2] * 1.05;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = sample(i * 2, j * 2); if (!k) continue;
    lc.fillStyle = k.col; lc.fillText(k.g, X(i), j * chd);
    const fx = (P.sx + (i + 0.5) / cols * P.sw) / iw, fy = (P.sy + (j + 0.5) / rows * P.sh) / ih, id = j * cols + i;
    if (k.red && inBox(fx, fy, m.cloak)) cloak.push(id, Math.round((fx - m.cloak[0]) / (m.cloak[2] - m.cloak[0]) * 1000));
    else if (k.red && inBox(fx, fy, m.canopy)) canopy.push(id);
    else if (Math.hypot((fx - m.moon[0]) * iw / ih, fy - m.moon[1]) < mr * iw / ih) moon.push(id);
    else if (fy > grassY && !inBox(fx, fy, m.cloak)) grass.push(id);
  }
  const fogRow = Math.round(((m.fog * ih - P.sy) / P.sh) * rows);
  return { L, lc, sample, cols, rows, cwd, chd, X, canopy, cloak, grass, moon, fogRow, off: new Int16Array(cols * rows) };
}

/** The wind: a gust every 7 s, rising and falling — its strength (0..1) and where its front is (0..1 across). */
function roninWind(t: number) {
  const ph = (t / 7) % 1, front = ph * 1.8 - 0.4;
  return { front, strength: Math.max(0, Math.sin(Math.min(1, ph / 0.75) * Math.PI)) };
}

function roninLettersFrame(ctx: CanvasRenderingContext2D, P: RoninPic, t: number) {
  if (!P.letters) P.letters = roninLetters(P);
  const T = P.letters, { cols, rows, chd, X } = T, put = putter(T);
  const W0 = roninWind(t), tick = Math.floor(t * 5);
  // the canopy sways all the time; the gust pushes a wave through it; leaf letters shimmer
  for (const id of T.canopy) {
    const i = id % cols, j = (id - i) / cols, fx = i / cols, fy = j / rows;
    const h = (i * 73856093 ^ j * 19349663 ^ tick * 83492791) >>> 0;
    if (h % 47 === 0) { put(id, 0, 0, 1 + (h >>> 8) % 9, (h >>> 4) % 3 ? "rgb(255,70,60)" : "rgb(255,150,140)"); continue; }
    const d = fx - W0.front + fy * 0.25, band = d > -0.16 && d < 0.05 ? Math.sin((d + 0.16) / 0.21 * Math.PI) : 0;
    const sway = Math.sin(t * 0.9 + fx * 9 + fy * 5) * 1.3 * (0.4 + fy);
    put(id, Math.round(sway - 5 * band * (0.4 + W0.strength)), Math.round(Math.sin(t * 0.7 + fx * 7) * 0.8 + 2 * band), 0);
  }
  // the cloak flaps hard, more the further from the shoulder, harder in a gust
  const cg = 1 + 0.6 * W0.strength;
  for (let n = 0; n < T.cloak.length; n += 2) {
    const id = T.cloak[n], p = T.cloak[n + 1] / 1000;
    put(id, Math.round((Math.sin(t * 2.1 + p * 4) * 1.6 + 1.2 * W0.strength) * p * cg),
      Math.round((Math.sin(t * 2.6 - p * 6) * 3.2 + Math.sin(t * 4.1 - p * 11) * 1.2) * p * cg), 0);
  }
  // the grass waves; the gust flattens it as it passes
  for (const id of T.grass) {
    const i = id % cols, j = (id - i) / cols, fx = i / cols;
    const d = fx - W0.front, band = d > -0.2 && d < 0.05 ? Math.sin((d + 0.2) / 0.25 * Math.PI) : 0;
    put(id, Math.round(Math.sin(t * 1.5 + i * 0.09 - j * 0.14) * 1.6 - 3 * band * W0.strength), 0, 0);
  }
  // the moon's letters twinkle
  for (const id of T.moon) {
    const h = ((id * 2654435761) ^ (Math.floor(t * 3) * 40503)) >>> 0;
    put(id, 0, 0, h % 23 === 0 ? 1 + (h >>> 7) % 9 : 0, "rgb(255,255,255)");
  }
  // the painting, barely there, so the black between the letters is not flat
  ctx.globalAlpha = 0.18; ctx.drawImage(P.img, P.sx, P.sy, P.sw, P.sh, 0, 0, P.W, P.H); ctx.globalAlpha = 1;
  ctx.drawImage(T.L, 0, 0);
  ctx.font = `${chd}px ${FONT}`; ctx.textBaseline = "top";
  const cell = (i: number, j: number, g: string, col: string) => {
    if (i < 0 || i >= cols || j < 0 || j >= rows) return;
    ctx.fillStyle = "#050203"; ctx.fillRect(X(i), j * chd, X(i + 1) - X(i), chd);
    ctx.fillStyle = col; ctx.fillText(g, X(i), j * chd);
  };
  // red mist drifts along the hills, as faint letters
  ctx.globalAlpha = 0.55;
  for (let j = T.fogRow - 3; j <= T.fogRow + 3; j++) {
    if (j < 0 || j >= rows) continue;
    const fall = 1 - Math.abs(j - T.fogRow) / 4;
    for (let i = 0; i < cols; i++) {
      const v = Math.sin(i * 0.11 - t * 0.6 + j * 0.7) + Math.sin(i * 0.037 - t * 0.35 + j) * 1.2 + Math.sin(i * 0.23 + t * 0.9) * 0.4;
      if (v * fall > 1.15) { ctx.fillStyle = v > 1.9 ? "rgb(220,70,70)" : "rgb(150,34,38)"; ctx.fillText(v > 1.7 ? "~" : "-", X(i), j * chd); }
    }
  }
  ctx.globalAlpha = 1;
  // wind streaks race across the sky while a gust blows
  if (W0.strength > 0.05) {
    ctx.globalAlpha = 0.5 * W0.strength;
    const ns = Math.round(rows / 9);
    for (let k = 0; k < ns; k++) {
      const len = 6 + Math.floor(hash2(k, 31) * 12), j = Math.floor(hash2(k, 17) * rows * 0.62);
      const x0 = Math.floor((((t * (0.5 + hash2(k, 5) * 0.4) + hash2(k, 9)) % 1.5) - 0.25) * cols);
      ctx.fillStyle = "rgb(225,225,232)";
      for (let q = 0; q < len; q++) ctx.fillText(q === len - 1 ? "~" : q > len - 4 ? "-" : "\u00b7", X(x0 + q), j * chd);
    }
    ctx.globalAlpha = 1;
  }
  // falling leaves with short trails, blown faster in a gust
  const n = Math.round(cols * rows / 190), push = W0.strength * 0.12;
  for (let k = 0; k < n; k++) {
    const sp = 0.025 + 0.03 * hash2(k, 701);
    const y = ((hash2(k, 602) + t * sp) % 1.1) - 0.05;
    const x = (hash2(k, 803) + t * sp * 0.8 + 0.03 * Math.sin(t * 1.3 + k) + push * (0.5 + hash2(k, 4))) % 1.05;
    const f = Math.sin(t * 3.4 + k * 1.7);
    const i = Math.floor(x * cols), j = Math.floor(y * rows);
    ctx.globalAlpha = 0.35; cell(i - 2, j - 1, ".", "rgb(170,24,30)");
    ctx.globalAlpha = 0.6; cell(i - 1, j, "'", "rgb(210,36,40)");
    ctx.globalAlpha = 1; cell(i, j, f > 0.55 ? "*" : f < -0.55 ? "x" : f > 0 ? "+" : "%", f > 0 ? "rgb(255,64,56)" : "rgb(205,30,34)");
  }
}

// a maple leaf: five pointed lobes (the middle three longest), small teeth, a stem
const LEAF: [number, number][] = (() => {
  const lobes: [number, number][] = [[-100, 0.6], [-50, 0.88], [0, 1], [50, 0.88], [100, 0.6]], pts: [number, number][] = [];
  const at = (deg: number, r: number) => { const a = (deg - 90) * Math.PI / 180; pts.push([Math.cos(a) * r, Math.sin(a) * r]); };
  at(-150, 0.22);
  lobes.forEach(([d, l], k) => {
    at(d - 16, l * 0.5); at(d - 9, l * 0.62); at(d - 7, l * 0.56); at(d, l); at(d + 7, l * 0.56); at(d + 9, l * 0.62); at(d + 16, l * 0.5);
    if (k < lobes.length - 1) at((d + lobes[k + 1][0]) / 2, l * 0.3);
  });
  at(150, 0.22);
  return pts;
})();
function leaf(ctx: CanvasRenderingContext2D, r: number, a: number, col: string) {
  ctx.rotate(a); ctx.fillStyle = col; ctx.beginPath();
  for (const [px, py] of LEAF) ctx.lineTo(px * r, py * r);
  ctx.closePath(); ctx.fill(); ctx.fillRect(-r * 0.05, r * 0.1, r * 0.1, r * 0.75);
}

function roninPaint(ctx: CanvasRenderingContext2D, P: RoninPic, t: number) {
  const { W, H } = P, u = W / 1000;
  // a slow breathing zoom on the whole scene
  const z = 1.025 + 0.02 * Math.sin(t * Math.PI * 2 / 48);
  ctx.setTransform(z, 0, 0, z, W * 0.45 * (1 - z), H * 0.55 * (1 - z));
  ctx.drawImage(P.base, 0, 0);
  const Wd = roninWind(t);
  // the canopy: rows of leaves sway sideways, and each gust runs through
  const cp = P.canopy;
  if (cp) {
    const hgt = cp.y1 - cp.y0, step = Math.max(3, Math.round(3 * u * 0.6));
    for (let y = 0; y < hgt; y += step) {
      const fy = y / hgt, gd = fy * 0.3 + 0.5 - Wd.front, g = Math.exp(-gd * gd / 0.02);
      const dx = (Math.sin(t * 0.9 + y * 0.018) * 2.4 + Math.sin(t * 2.1 + y * 0.05) * 0.9 + g * (5 + 5 * Wd.strength)) * u * (0.5 + 0.5 * (1 - fy));
      ctx.drawImage(cp.layer, 0, y, cp.layer.width, step, cp.x0 + dx, cp.y0 + y, cp.layer.width, step);
    }
  }
  // the cloak: columns ripple up and down, more the further from the shoulder
  const ck = P.cloak;
  if (ck) {
    const wid = ck.x1 - ck.x0, step = Math.max(2, Math.round(2 * u * 0.6));
    for (let x = 0; x < wid; x += step) {
      const p = x / wid;
      const dy = (Math.sin(t * 2.4 - p * 6) * 6.5 + Math.sin(t * 3.9 - p * 11) * 2.2) * u * p * (1 + 0.5 * Wd.strength);
      ctx.drawImage(ck.layer, x, 0, step, ck.layer.height, ck.x0 + x, ck.y0 + dy, step, ck.layer.height);
    }
  }
  // the moon glows softly
  const mo = P.moon, gl = 0.1 + 0.05 * Math.sin(t * 0.7);
  const mg = ctx.createRadialGradient(mo.x, mo.y, mo.r * 0.8, mo.x, mo.y, mo.r * 2.6);
  mg.addColorStop(0, `rgba(235,235,240,${gl})`); mg.addColorStop(1, "rgba(235,235,240,0)");
  ctx.fillStyle = mg; ctx.fillRect(mo.x - mo.r * 3, mo.y - mo.r * 3, mo.r * 6, mo.r * 6);
  // red mist drifts along the hills
  ctx.globalCompositeOperation = "lighter";
  for (let k = 0; k < 3; k++) {
    const fx = ((t * (0.012 + k * 0.005) + k * 0.37) % 1.4 - 0.2) * W, fy = P.fogY + (k - 1) * 18 * u, rr = (260 + k * 90) * u;
    const fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, rr);
    fg.addColorStop(0, "rgba(150,20,24,0.16)"); fg.addColorStop(1, "rgba(150,20,24,0)");
    ctx.save(); ctx.translate(fx, fy); ctx.scale(1, 0.22); ctx.translate(-fx, -fy);
    ctx.fillStyle = fg; ctx.fillRect(fx - rr, fy - rr, rr * 2, rr * 2); ctx.restore();
  }
  ctx.globalCompositeOperation = "source-over";
  // wind streaks race across the sky while a gust blows
  if (Wd.strength > 0.05) {
    ctx.lineCap = "round";
    for (let k = 0; k < 9; k++) {
      const y0 = hash2(k, 17) * H * 0.6, len = (120 + hash2(k, 31) * 220) * u;
      const x0 = (((t * (0.45 + hash2(k, 5) * 0.4) + hash2(k, 9)) % 1.5) - 0.25) * W;
      const lg = ctx.createLinearGradient(x0, 0, x0 + len, 0);
      lg.addColorStop(0, "rgba(230,230,236,0)"); lg.addColorStop(1, `rgba(230,230,236,${0.28 * Wd.strength})`);
      ctx.strokeStyle = lg; ctx.lineWidth = Math.max(1, 1.4 * u);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x0 + len * 0.5, y0 - 8 * u, x0 + len, y0 + 3 * u); ctx.stroke();
    }
  }
  // falling leaves, blown to the right, faster in a gust
  const n = Math.round(22 + 34 * Math.min(1, W * H / 2000000));
  for (let k = 0; k < n; k++) {
    const sp = 0.025 + 0.03 * hash2(k, 701);
    const y = ((hash2(k, 602) + t * sp) % 1.15) - 0.08;
    const x = (hash2(k, 803) + t * sp * 0.75 + 0.03 * Math.sin(t * 1.3 + k) + Wd.strength * 0.1 * (0.5 + hash2(k, 4))) % 1.1 - 0.05;
    const size = (5 + 7 * hash2(k, 904)) * u * (P.kind === "tall" ? 1.6 : 1);
    const turn = t * (1 + hash2(k, 11) * 2) + k, flat = 0.35 + 0.65 * Math.abs(Math.cos(turn * 0.8));
    ctx.save(); ctx.translate(x * W, y * H); ctx.scale(1, flat);
    leaf(ctx, size, turn, hash2(k, 5) > 0.4 ? "rgb(230,30,34)" : "rgb(170,14,22)");
    ctx.restore();
  }
}

/* ───────────────────────────── Calm night ───────────────────────────── */

// the moon [x, y, r of the width], the water line, the haze at the foot of the mountains, the moon's path on the water
// [x0, x1], and which part of the picture a narrower screen keeps (its middle, as a fraction across)
const CALM_MAP = { moon: [0.2188, 0.1389, 0.0367], water: 0.558, haze: 0.49, path: [0.185, 0.262], focus: { wide: 0.5, tall: 0.235 } };
type Pt = { x: number; y: number; b: number };
type CalmLetters = Letters & { water: number[]; path: number[]; moon: number[]; stars: { id: number; b: number }[]; flies: number[]; lit: Uint8Array; waterRow: number; hazeRow: number };
type CalmPic = Crop & { base: HTMLCanvasElement; moon: { x: number; y: number; r: number }; waterY: number; hazeY: number; stars: Pt[]; flies: Pt[]; glit: Pt[]; letters: CalmLetters | null };

/** Once per picture: its stars, fireflies and the bright bits of the moon's path, as fractions. */
const FEAT = new Map<HTMLImageElement, { stars: Pt[]; flies: Pt[]; glit: Pt[] }>();
function calmFeatures(img: HTMLImageElement) {
  const had = FEAT.get(img);
  if (had) return had;
  const iw = img.naturalWidth, ih = img.naturalHeight, c = canvasOf(iw, ih), cx = ctx2d(c, true);
  cx.drawImage(img, 0, 0);
  const d = cx.getImageData(0, 0, iw, ih).data, m = CALM_MAP;
  const lum = (x: number, y: number) => { const q = (y * iw + x) * 4; return Math.max(d[q], d[q + 1], d[q + 2]) / 255; };
  const ring = (x: number, y: number, r: number) => {
    let mx = 0;
    for (let a = 0; a < 12; a++) {
      const xx = Math.round(x + Math.cos(a * Math.PI / 6) * r), yy = Math.round(y + Math.sin(a * Math.PI / 6) * r);
      if (xx >= 0 && yy >= 0 && xx < iw && yy < ih) mx = Math.max(mx, lum(xx, yy));
    }
    return mx;
  };
  const stars: Pt[] = [], flies: (Pt & { px: number; py: number })[] = [], glit: Pt[] = [];
  const mx = m.moon[0] * iw, my = m.moon[1] * ih, mr = m.moon[2] * iw * 1.6;
  // stars: small bright points with dark all round them, above the mountains
  for (let y = 3; y < ih * 0.42; y++) for (let x = 3; x < iw - 3; x++) {
    const L = lum(x, y);
    if (L < 0.42 || Math.hypot(x - mx, y - my) < mr) continue;
    if (L < lum(x - 1, y) || L < lum(x + 1, y) || L < lum(x, y - 1) || L < lum(x, y + 1)) continue;
    if (ring(x, y, 3.5) > L * 0.55 || ring(x, y, 2.2) > L * 0.85) continue;
    stars.push({ x: x / iw, y: y / ih, b: Math.min(1, L) });
  }
  // fireflies: small warm yellow points in the lower half
  for (let y = Math.round(ih * 0.55); y < ih - 2; y++) for (let x = 2; x < iw - 2; x++) {
    const q = (y * iw + x) * 4, R = d[q], G = d[q + 1], B = d[q + 2];
    if (R < 170 || G < 110 || R - B < 80) continue;
    if (flies.some((p) => Math.abs(p.px - x) < 7 && Math.abs(p.py - y) < 7)) continue;
    flies.push({ px: x, py: y, x: x / iw, y: y / ih, b: 1 });
  }
  // the moon's path: bright bits of water below the moon
  for (let y = Math.round(m.water * ih) + 2; y < ih; y += 2) for (let x = Math.round(m.path[0] * iw); x < m.path[1] * iw; x += 2) {
    const L = lum(x, y);
    if (L > 0.5) glit.push({ x: x / iw, y: y / ih, b: L });
  }
  const f = { stars, flies, glit };
  FEAT.set(img, f);
  return f;
}

// soft round glows and wisps of cloud, made once and stamped where needed
const SPRITES = new Map<string, HTMLCanvasElement>();
function glow(name: string, rgb: string) {
  let s = SPRITES.get(name);
  if (s) return s;
  s = canvasOf(64, 64); const g = ctx2d(s), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.18, `rgba(${rgb},0.55)`); gr.addColorStop(0.5, `rgba(${rgb},0.12)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  SPRITES.set(name, s);
  return s;
}
function cloud(seed: number) {
  const key = `cloud${seed}`;
  let s = SPRITES.get(key);
  if (s) return s;
  s = canvasOf(640, 120); const g = ctx2d(s);
  for (let k = 0; k < 34; k++) {
    const p = hash2(k, seed), x = 60 + p * 520, y = 60 + (hash2(k, seed + 7) - 0.5) * 34 * Math.sin(p * Math.PI);
    const r = (14 + hash2(k, seed + 3) * 30) * (0.5 + Math.sin(p * Math.PI));
    g.save(); g.translate(x, y); g.scale(2.6, 0.55);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, "rgba(150,162,190,0.2)"); gr.addColorStop(1, "rgba(150,162,190,0)");
    g.fillStyle = gr; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
  }
  SPRITES.set(key, s);
  return s;
}

function calmBuild(img: HTMLImageElement, kind: Kind, w: number, h: number, scale: number): CalmPic {
  const c = crop(img, kind, w, h, scale, CALM_MAP.focus[kind]), { W, H, sx, sy, sw, sh } = c, m = CALM_MAP;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const X = (f: number) => (f * iw - sx) / sw * W, Y = (f: number) => (f * ih - sy) / sh * H;
  const base = canvasOf(W, H), bc = ctx2d(base);
  bc.imageSmoothingQuality = "high";
  bc.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  const F = calmFeatures(img), on = (p: Pt) => p.x >= -4 && p.x <= W + 4 && p.y >= -4 && p.y <= H + 4;
  const map = (list: Pt[]) => list.map((p) => ({ x: X(p.x), y: Y(p.y), b: p.b })).filter(on);
  return {
    ...c, base, letters: null, moon: { x: X(m.moon[0]), y: Y(m.moon[1]), r: m.moon[2] * iw / sw * W },
    waterY: Y(m.water), hazeY: Y(m.haze), stars: map(F.stars), flies: map(F.flies), glit: map(F.glit),
  };
}

/** The water's sideways sway at a height y on the screen, in screen pixels. */
function ripple(P: CalmPic, y: number, t: number, u: number) {
  const d = Math.max(0, (y - P.waterY) / (P.H - P.waterY));
  return (Math.sin(t * 1.15 + (y / u) * 0.42) * 1.2 + Math.sin(t * 0.6 - (y / u) * 0.11) * 0.9) * u * (0.3 + 1.1 * d);
}
/** The shooting star: one every 11 s, crossing in about a second; null between them. */
function meteor(t: number) {
  const k = Math.floor(t / 11), p = (t - k * 11) / 1.1;
  if (p > 1) return null;
  const dir = hash2(k, 4) > 0.5 ? 1 : -1;
  return { p, x0: 0.15 + hash2(k, 1) * 0.7, y0: 0.03 + hash2(k, 2) * 0.2, dx: dir * (0.22 + 0.1 * hash2(k, 6)), dy: 0.1 + 0.08 * hash2(k, 8), a: Math.sin(p * Math.PI) };
}

function calmPaint(ctx: CanvasRenderingContext2D, P: CalmPic, t: number) {
  const { W, H } = P, u = W / 1000, tall = P.kind === "tall";
  const z = 1.02 + 0.015 * Math.sin(t * Math.PI * 2 / 60);
  ctx.setTransform(z, 0, 0, z, W * 0.5 * (1 - z), H * 0.5 * (1 - z));
  ctx.drawImage(P.base, 0, 0);
  // the water ripples: thin rows of it slide sideways, more near the shore
  const wy = Math.floor(P.waterY), step = Math.max(2, Math.round(1.6 * u));
  for (let y = wy; y < H; y += step) ctx.drawImage(P.base, 0, y, W, step, ripple(P, y, t, u), y, W, step);
  ctx.globalCompositeOperation = "lighter";
  // the moon's path glitters: short bright dashes come and go on it
  const gs = Math.max(1, 0.9 * u);
  for (let k = 0; k < P.glit.length; k += 2) {
    const g = P.glit[k], s = Math.sin(t * (1.6 + 2.4 * hash2(k, 21)) + k * 2.3);
    if (s < 0.6) continue;
    const a = (s - 0.6) / 0.4 * 0.55 * g.b, len = (3 + 9 * hash2(k, 23)) * u;
    ctx.fillStyle = `rgba(235,242,255,${a.toFixed(3)})`;
    ctx.fillRect(g.x - len / 2 + ripple(P, g.y, t, u), g.y, len, gs);
  }
  // the stars twinkle, the brightest with a small cross now and then
  const sg = glow("star", "225,232,255");
  for (let k = 0; k < P.stars.length; k++) {
    const s = P.stars[k], tw = 0.5 + 0.5 * Math.sin(t * (0.7 + 2.3 * hash2(k, 3)) + k * 1.7);
    const r = (2 + 5 * s.b) * u * (tall ? 1.5 : 1);
    ctx.globalAlpha = Math.min(1, s.b * (0.1 + 0.9 * tw * tw * tw));
    ctx.drawImage(sg, s.x - r, s.y - r, r * 2, r * 2);
    if (s.b > 0.75 && tw > 0.93) {
      const L = r * 2.6 * (tw - 0.93) / 0.07;
      ctx.fillStyle = "rgba(235,240,255,0.7)";
      ctx.fillRect(s.x - L, s.y - gs / 2, L * 2, gs); ctx.fillRect(s.x - gs / 2, s.y - L, gs, L * 2);
    }
  }
  ctx.globalAlpha = 1;
  // the moon breathes a soft light
  const mo = P.moon, gl = 0.12 + 0.06 * Math.sin(t * 0.5);
  const mg = ctx.createRadialGradient(mo.x, mo.y, mo.r * 0.9, mo.x, mo.y, mo.r * 3.4);
  mg.addColorStop(0, `rgba(220,228,255,${gl})`); mg.addColorStop(1, "rgba(220,228,255,0)");
  ctx.fillStyle = mg; ctx.fillRect(mo.x - mo.r * 4, mo.y - mo.r * 4, mo.r * 8, mo.r * 8);
  // mist drifts over the water and along the foot of the mountains
  for (let k = 0; k < 7; k++) {
    const row = k < 4 ? P.waterY + (k - 1.5) * 9 * u : P.hazeY + (k - 5) * 10 * u;
    const dir = k % 2 ? -1 : 1, sp = 0.006 + 0.004 * hash2(k, 41);
    const fx = ((((dir * t * sp + hash2(k, 43)) % 1) + 1) % 1 * 1.6 - 0.3) * W, rr = (220 + 160 * hash2(k, 45)) * u * (tall ? 1.6 : 1);
    const fg = ctx.createRadialGradient(fx, row, 0, fx, row, rr);
    fg.addColorStop(0, `rgba(190,205,235,${k < 4 ? 0.1 : 0.07})`); fg.addColorStop(1, "rgba(190,205,235,0)");
    ctx.save(); ctx.translate(fx, row); ctx.scale(1, 0.16); ctx.translate(-fx, -row);
    ctx.fillStyle = fg; ctx.fillRect(fx - rr, row - rr, rr * 2, rr * 2); ctx.restore();
  }
  // the fireflies in the painting pulse; more drift among the reeds and blink
  const fg2 = glow("fly", "255,200,90");
  for (let k = 0; k < P.flies.length; k++) {
    const f = P.flies[k], b = Math.pow(0.5 + 0.5 * Math.sin(t * (0.9 + hash2(k, 51)) + k * 2.1), 2), r = (6 + 10 * b) * u * (tall ? 1.5 : 1);
    ctx.globalAlpha = 0.25 + 0.75 * b; ctx.drawImage(fg2, f.x - r, f.y - r, r * 2, r * 2);
  }
  const nf = Math.round(14 + 16 * Math.min(1, W * H / 2000000));
  for (let k = 0; k < nf; k++) {
    const sp = 0.6 + hash2(k, 61);
    const x = (hash2(k, 62) + 0.035 * Math.sin(t * 0.23 * sp + k) + 0.02 * Math.sin(t * 0.61 * sp + k * 3)) * W;
    const y = P.waterY + (0.25 + 0.72 * hash2(k, 63)) * (H - P.waterY) + 0.03 * H * Math.sin(t * 0.37 * sp + k * 2);
    const b = Math.max(0, Math.sin(t * (0.5 + 0.7 * hash2(k, 64)) + k * 4.1)), bb = b * b * b;
    if (bb < 0.02) continue;
    const r = (4 + 14 * bb) * u * (tall ? 1.6 : 1);
    ctx.globalAlpha = bb; ctx.drawImage(fg2, x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = `rgba(255,236,170,${bb.toFixed(3)})`; ctx.fillRect(x - gs, y - gs, gs * 2, gs * 2);
  }
  ctx.globalAlpha = 1;
  // a shooting star
  const me = meteor(t);
  if (me) {
    const hx = (me.x0 + me.dx * me.p) * W, hy = (me.y0 + me.dy * me.p) * H * (tall ? 0.6 : 1);
    const tx = hx - me.dx * W * 0.35, ty = hy - me.dy * H * 0.35 * (tall ? 0.6 : 1);
    const lg = ctx.createLinearGradient(tx, ty, hx, hy);
    lg.addColorStop(0, "rgba(220,230,255,0)"); lg.addColorStop(1, `rgba(240,245,255,${(0.85 * me.a).toFixed(3)})`);
    ctx.strokeStyle = lg; ctx.lineWidth = Math.max(1, 1.6 * u); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
    const r = 9 * u; ctx.globalAlpha = me.a; ctx.drawImage(sg, hx - r, hy - r, r * 2, r * 2); ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = "source-over";
  // thin clouds drift across the sky, veiling the moon as they pass it
  for (let k = 0; k < 4; k++) {
    const cw = (tall ? 900 : 560) * u * (0.8 + 0.4 * hash2(k, 71)), ch = cw * 120 / 640;
    const cx = ((t * (0.004 + 0.003 * hash2(k, 72)) + hash2(k, 73)) % 1 * 1.8 - 0.4) * W - cw / 2;
    const cy = (0.03 + 0.24 * hash2(k, 74)) * H * (tall ? 0.7 : 1);
    ctx.globalAlpha = 0.75; ctx.drawImage(cloud(k + 1), cx, cy, cw, ch);
  }
  ctx.globalAlpha = 1;
}

function calmLetters(P: CalmPic): CalmLetters {
  const { cols, rows, chd, cwd, X } = letterGrid(P);
  // the tone curve: the painting is mostly dark — below the deep sky's level a letter stays out (so the stars stand out),
  // above it the light is stretched so water, mist and snow read. A tall screen shows mostly sky, cloud and water (all
  // middle tones), which turn into a busy field of letters unless they are kept sparse (the owner, 2026-12-21: "phone
  // looks messy"); the wide picture has more shapes and keeps the softer curve.
  const C = P.kind === "tall" ? { th: 0.14, span: 0.44, min: 0.04, g: 1.6, c: 0.8, lo: 64, wh: 0.55 } : { th: 0.13, span: 0.47, min: 0.03, g: 0.8, c: 0.5, lo: 70, wh: 0.5 };
  const sample = sampler(P, cols, rows, (R, G, B, lum) => {
    const v = Math.min(1, (lum - C.th) / C.span);
    if (v <= C.min) return null;
    const vv = Math.pow(v, C.c), mx = Math.max(R, G, B, 1), val = C.lo + (255 - C.lo) * vv, wh = vv * vv * C.wh;
    const q = (c: number) => Math.min(255, Math.round(((c / mx) * (1 - wh) + wh) * val / 8) * 8);
    return { v, red: false, col: `rgb(${q(R)},${q(G)},${q(B)})` };
  }, 0.12, 0.3, C.g);
  const L = canvasOf(P.W, P.H), lc = ctx2d(L);
  lc.font = `${chd}px ${FONT}`; lc.textBaseline = "top";
  const iw = P.img.naturalWidth, ih = P.img.naturalHeight, m = CALM_MAP;
  const water: number[] = [], path: number[] = [], moon: number[] = [], lit = new Uint8Array(cols * rows);
  const mr = m.moon[2] * 1.05;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = sample(i * 2, j * 2); if (!k) continue;
    lc.fillStyle = k.col; lc.fillText(k.g, X(i), j * chd);
    const fx = (P.sx + (i + 0.5) / cols * P.sw) / iw, fy = (P.sy + (j + 0.5) / rows * P.sh) / ih, id = j * cols + i;
    lit[id] = Math.round(k.lum * 255);
    if (Math.hypot(fx - m.moon[0], (fy - m.moon[1]) * ih / iw) < mr) moon.push(id);
    else if (fy > m.water + 0.004) (fx > m.path[0] && fx < m.path[1] && k.lum > 0.4 ? path : water).push(id);
  }
  const cellOf = (p: Pt) => { const i = Math.floor(p.x / cwd), j = Math.floor(p.y / chd); return i >= 0 && i < cols && j >= 0 && j < rows ? j * cols + i : -1; };
  const stars: { id: number; b: number }[] = [], flies: number[] = [];
  P.stars.forEach((p) => { const id = cellOf(p); if (id >= 0 && !stars.some((q) => q.id === id)) stars.push({ id, b: p.b }); });
  P.flies.forEach((p) => { const id = cellOf(p); if (id >= 0) flies.push(id); });
  return {
    L, lc, sample, cols, rows, cwd, chd, X, water, path, moon, stars, flies, lit,
    waterRow: Math.round(P.waterY / chd), hazeRow: Math.round(P.hazeY / chd), off: new Int16Array(cols * rows),
  };
}

function calmLettersFrame(ctx: CanvasRenderingContext2D, P: CalmPic, t: number) {
  if (!P.letters) P.letters = calmLetters(P);
  const T = P.letters, { cols, rows, chd, X, waterRow } = T, put = putter(T);
  const deep = Math.max(1, rows - waterRow);
  const sway = (i: number, j: number) => Math.round((Math.sin(t * 1.2 + j * 0.85 + i * 0.012) * 1.1 + Math.sin(t * 0.65 - j * 0.3) * 0.7) * (0.45 + 1.3 * (j - waterRow) / deep));
  // the water sways, a little more near the shore
  for (const id of T.water) { const i = id % cols; put(id, sway(i, (id - i) / cols), 0, 0); }
  // the moon's path sparkles
  const tick = Math.floor(t * 7);
  for (const id of T.path) {
    const i = id % cols, h = ((id * 2654435761) ^ (tick * 40503)) >>> 0;
    if (h % 5 === 0) put(id, 0, 0, 1 + (h >>> 9) % 9, h % 3 ? "rgb(240,246,255)" : "rgb(190,210,255)");
    else put(id, sway(i, (id - i) / cols), 0, 0);
  }
  // the stars twinkle: bright, then faint, then gone for a moment
  for (let k = 0; k < T.stars.length; k++) {
    const s = T.stars[k], tw = 0.5 + 0.5 * Math.sin(t * (0.7 + 2.3 * hash2(k, 3)) + k * 1.7);
    if (tw > 0.82) put(s.id, 0, 0, tw > 0.95 ? 2 : 3, "rgb(240,244,255)", tw > 0.95 ? "*" : "+");
    else if (tw < 0.12) put(s.id, 0, 0, 4, "rgb(110,120,150)", ".");
    else put(s.id, 0, 0, 0);
  }
  // the moon's letters shimmer
  for (const id of T.moon) {
    const h = ((id * 2654435761) ^ (Math.floor(t * 3) * 40503)) >>> 0;
    put(id, 0, 0, h % 19 === 0 ? 1 + (h >>> 7) % 9 : 0, "rgb(255,255,255)");
  }
  // the painting's fireflies blink
  for (let k = 0; k < T.flies.length; k++) {
    const b = 0.5 + 0.5 * Math.sin(t * (0.9 + hash2(k, 51)) + k * 2.1);
    put(T.flies[k], 0, 0, b > 0.6 ? 5 : b < 0.2 ? 6 : 0, b > 0.6 ? "rgb(255,214,110)" : "rgb(90,70,30)", b > 0.6 ? "@" : ".");
  }
  ctx.globalAlpha = 0.24; ctx.drawImage(P.img, P.sx, P.sy, P.sw, P.sh, 0, 0, P.W, P.H); ctx.globalAlpha = 1;
  ctx.drawImage(T.L, 0, 0);
  ctx.font = `${chd}px ${FONT}`; ctx.textBaseline = "top";
  const cell = (i: number, j: number, g: string, col: string, bg?: boolean) => {
    if (i < 0 || i >= cols || j < 0 || j >= rows) return;
    if (bg) { ctx.fillStyle = "#02030a"; ctx.fillRect(X(i), j * chd, X(i + 1) - X(i), chd); }
    ctx.fillStyle = col; ctx.fillText(g, X(i), j * chd);
  };
  // thin clouds drift across the sky: they dim what they pass over (the moon too) and add a few faint wisps
  const tallL = P.kind === "tall";
  for (let k = 0; k < 4; k++) {
    const cw = cols * (tallL ? 0.32 : 0.16 + 0.1 * hash2(k, 71)), ch = Math.max(1.5, rows * (tallL ? 0.012 : 0.022));
    const cx = ((t * (0.004 + 0.003 * hash2(k, 72)) + hash2(k, 73)) % 1 * 1.8 - 0.4) * cols;
    const cy = (0.05 + 0.24 * hash2(k, 74)) * rows * (tallL ? 0.7 : 1);
    for (let j = Math.floor(cy - ch); j <= cy + ch; j++) for (let i = Math.floor(cx - cw); i <= cx + cw; i++) {
      const e = ((i - cx) / cw) ** 2 + ((j - cy) / ch) ** 2;
      if (e > 1) continue;
      const v = (1 - e) * (0.6 + 0.4 * Math.sin(i * 0.37 + j * 1.3 + k * 5));
      if (v < 0.2 || i < 0 || i >= cols || j < 0 || j >= rows) continue;
      if (T.lit[j * cols + i] > 70) { ctx.globalAlpha = Math.min(0.6, v * 0.75); ctx.fillStyle = "#02030a"; ctx.fillRect(X(i), j * chd, X(i + 1) - X(i), chd); continue; }
      if (Math.sin(i * 1.7 + j * 3.1 + k) < 0.1) continue;
      ctx.globalAlpha = Math.min(0.6, v * 0.8);
      cell(i, j, v > 0.6 ? "~" : "-", "rgb(132,146,178)");
    }
  }
  // mist drifts over the water and along the foot of the mountains
  ctx.globalAlpha = 0.5;
  for (const [row, spread, sp] of [[waterRow, 3, 0.55], [T.hazeRow, 2, -0.4]]) {
    for (let j = row - spread; j <= row + spread; j++) {
      if (j < 0 || j >= rows) continue;
      const fall = 1 - Math.abs(j - row) / (spread + 1);
      for (let i = 0; i < cols; i++) {
        const v = Math.sin(i * 0.09 - t * sp + j * 0.7) + Math.sin(i * 0.031 - t * sp * 0.6 + j) * 1.2 + Math.sin(i * 0.21 + t * 0.8) * 0.4;
        if (v * fall > 1.1) cell(i, j, v > 1.8 ? "~" : "-", v > 1.8 ? "rgb(214,224,245)" : "rgb(150,165,200)");
      }
    }
  }
  ctx.globalAlpha = 1;
  // fireflies wander among the reeds and blink, with a faint glow round them
  const nf = Math.round(cols * rows / 900);
  for (let k = 0; k < nf; k++) {
    const sp = 0.6 + hash2(k, 61);
    const x = (hash2(k, 62) + 0.035 * Math.sin(t * 0.23 * sp + k) + 0.02 * Math.sin(t * 0.61 * sp + k * 3)) * cols;
    const y = waterRow + (0.25 + 0.72 * hash2(k, 63)) * (rows - waterRow) + 0.03 * rows * Math.sin(t * 0.37 * sp + k * 2);
    const b = Math.max(0, Math.sin(t * (0.5 + 0.7 * hash2(k, 64)) + k * 4.1));
    if (b < 0.15) continue;
    const i = Math.floor(x), j = Math.floor(y);
    ctx.globalAlpha = 0.45 * b;
    cell(i - 1, j, ".", "rgb(255,190,80)"); cell(i + 1, j, ".", "rgb(255,190,80)"); cell(i, j - 1, "'", "rgb(255,190,80)"); cell(i, j + 1, ".", "rgb(255,190,80)");
    ctx.globalAlpha = Math.min(1, b * 1.2);
    cell(i, j, b > 0.7 ? "@" : b > 0.4 ? "o" : "*", "rgb(255,222,120)", true);
  }
  ctx.globalAlpha = 1;
  // a shooting star, as a streak of letters
  const me = meteor(t);
  if (me) {
    const hx = (me.x0 + me.dx * me.p) * cols, hy = (me.y0 + me.dy * me.p) * rows * (tallL ? 0.6 : 1);
    const n = 16, ddx = me.dx * cols * 0.35 / n, ddy = me.dy * rows * 0.35 * (tallL ? 0.6 : 1) / n;
    for (let q = n; q >= 0; q--) {
      ctx.globalAlpha = me.a * (0.15 + 0.85 * (1 - q / n));
      cell(Math.round(hx - ddx * q), Math.round(hy - ddy * q), q === 0 ? "@" : q < 3 ? "*" : q < 7 ? "+" : q < 11 ? "-" : ".", q < 3 ? "rgb(250,252,255)" : "rgb(200,212,240)", q < 2);
    }
    ctx.globalAlpha = 1;
  }
}

/* ───────────────────────────── drawing ───────────────────────────── */

/** What a canvas keeps between frames: the painting built for its size (rebuilt when the size or the picture changes). */
export type PaintState = { pic: (RoninPic | CalmPic) | null; key: string };
export const newPaintState = (): PaintState => ({ pic: null, key: "" });

/**
 * Draw one frame of a painting on a canvas of w × h CSS pixels whose backing store is `scale` device pixels per CSS pixel
 * (the caller sizes it). Returns false while the picture is still loading (the background is drawn; try the next frame).
 */
export function drawPainting(ctx: CanvasRenderingContext2D, st: PaintState, painting: Painting, style: PaintStyle, w: number, h: number, scale: number, t: number): boolean {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = PAINTING_BG[painting]; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const kind: Kind = w / h < 1 ? "tall" : "wide";
  const img = image(painting, kind);
  if (!img) return false;
  const key = `${painting}:${kind}:${Math.round(w * scale)}x${Math.round(h * scale)}`;
  if (!st.pic || st.key !== key) { st.pic = painting === "ronin" ? roninBuild(img, kind, w, h, scale) : calmBuild(img, kind, w, h, scale); st.key = key; }
  if (painting === "ronin") {
    const P = st.pic as RoninPic;
    if (style === "letters") roninLettersFrame(ctx, P, t); else roninPaint(ctx, P, t);
  } else {
    const P = st.pic as CalmPic;
    if (style === "letters") calmLettersFrame(ctx, P, t); else calmPaint(ctx, P, t);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  return true;
}

/* shared with Madz's own idle screen (lib/idleMadz.ts) */
export { canvasOf, crop, ctx2d, glow, meteor };
export type { Crop, Kind, Pt };
