/**
 * The idle screen's drawn picture, Restaurant, live in letters (2026-12-21 — lib/idleScreen.ts says why). DineFlow's own
 * art: no video, nothing to download, so it plays offline. The picture is a function of a point on the screen and the
 * time; it lays itself out again for the screen's shape — on a tall phone the handi shrinks towards the counter and its
 * steam rises the full height — so nothing is squeezed or cropped. (Calm night was drawn here too until it became a
 * painting, 2026-12-21 — lib/idlePaintings.ts.)
 *
 * Coordinates: X runs from -half to +half (half = width / height / 2), Y from 0 at the top to 1 at the bottom, both in
 * units of the screen's height. The colours are the pictures' own, not the theme's tokens: they are art, like a photo, and
 * look the same in every theme (a canvas cannot read CSS variables per letter anyway).
 */
/** The picture drawn here (the two paintings are lib/idlePaintings.ts). */
export type DrawnPicture = "kitchen";

type Cell = { b: number; p: number; c: string | null };
type Scene = (X: number, Y: number, t: number, half: number, o: Cell, i: number, j: number) => void;

export function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number) => (vnoise(x, y) * 0.5 + vnoise(x * 2.03, y * 2.03) * 0.25 + vnoise(x * 4.01, y * 4.01) * 0.125) / 0.875;
function sstep(a: number, b: number, x: number): number { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }

type Palette = { bg: string; cols: [number, number, number][] };
const PALETTES: Record<DrawnPicture, Palette> = {
  kitchen: { bg: "#070504", cols: [[232, 232, 236], [205, 150, 72], [255, 222, 150], [255, 128, 36], [255, 214, 110], [128, 80, 44], [255, 196, 110], [96, 84, 72], [140, 82, 58], [96, 150, 255]] },
};
/** The picture's background, for the overlay behind the canvas before its first frame. */
export const idleBackground = (p: DrawnPicture) => PALETTES[p].bg;

/** Restaurant: a brass handi on the flame — steam curling up, warm lamps swaying over a brick wall, sparks rising. */
const kitchenScene: Scene = (X, Y, t, half, o) => {
  const s = Math.max(0.62, Math.min(1, half / 0.42)), base = 0.84, ls = s;
  const lampsAt = half > 0.6 ? [-0.78, -0.44, 0.44, 0.78] : [-0.6, 0.6];
  const lampY0 = half < 0.5 ? 0.13 : 0.17;
  let glow = 0;
  for (let k = 0; k < lampsAt.length; k++) {
    const sw = 0.012 * Math.sin(t * 0.55 + k * 1.7);
    const lx0 = lampsAt[k] * half, ly = lampY0 + 0.025 * (k % 2), lx = lx0 + sw, top = ly - 0.05 * ls;
    if (Y < top) {
      const xc = lx0 + sw * (Y / top);
      if (Math.abs(X - xc) < 0.0045) { o.p = 7; o.b = 0.45; o.c = "|"; return; }
    } else if (Y < ly) {
      const hw = (0.014 + (Y - top) / ls * 1.05) * ls, dxl = X - lx;
      if (Math.abs(dxl) < hw) {
        o.p = 1; o.b = 0.5 + 0.3 * (1 - Math.abs(dxl) / hw);
        o.c = Y > ly - 0.007 * ls ? "=" : Math.abs(dxl) > hw - 0.012 * ls ? (dxl < 0 ? "/" : "\\") : "#"; return;
      }
    }
    const bx = (X - lx) / ls, by = (Y - (ly + 0.014 * ls)) / ls, d2 = bx * bx + by * by;
    if (d2 < 0.0003) { o.p = 4; o.b = 1; o.c = d2 < 0.00012 ? "@" : "o"; return; }
    if (by > 0 && d2 < 0.0035) { o.p = 6; o.b = 0.55 * (1 - d2 / 0.0035); o.c = "."; return; }
    glow += 0.55 * Math.exp(-d2 / 0.02) * (0.92 + 0.08 * Math.sin(t * 3 + k));
  }
  // the pot, its flame and the sparks are drawn in landscape units, shrunk towards the counter on a tall screen
  const Xl = X / s, Yl = base - (base - Y) / s;
  for (let k = 0; k < 6; k++) {
    const ph = (t * 0.22 + hash2(k, 7)) % 1;
    const side = k % 2 ? 1 : -1;
    const ex = side * (0.17 + 0.07 * hash2(k, 8)) + 0.02 * Math.sin(t * 2 + k);
    const ey = 0.8 - ph * 0.32;
    const dx = Xl - ex, dy = Yl - ey;
    if (dx * dx + dy * dy < 0.00005 / s) { o.p = 3; o.b = 1 - ph; o.c = "."; return; }
  }
  if (Yl > 0.482 && Yl < 0.506 && Math.abs(Xl) < 0.15) { o.p = 2; o.b = 0.8 + 0.2 * Math.sin(Xl * 40 + t); o.c = "="; return; }
  const Y0 = 0.506, Y1 = 0.78;
  if (Yl >= Y0 && Yl <= Y1) {
    const tt = (Yl - Y0) / (Y1 - Y0);
    const hw = 0.12 + 0.095 * Math.pow(Math.sin(Math.PI * tt), 0.8);
    if (Math.abs(Xl) < hw) {
      const u = Xl / hw;
      let b = 0.22 + 0.6 * Math.max(0, 1 - Math.abs(u + 0.35) * 0.95);
      b += 0.25 * sstep(0.7, 1, tt) * (0.7 + 0.3 * Math.sin(t * 7 + Xl * 30));
      o.p = 1; o.b = b;
      if (Math.abs(tt - 0.24) < 0.025) { o.p = 2; o.b = 0.75; o.c = "-"; return; }
      if (Math.abs(u + 0.47) < 0.07 && tt > 0.3 && tt < 0.62) { o.p = 2; o.b = 1; o.c = "|"; return; }
      return;
    }
  }
  if (Yl > 0.78 && Yl < 0.836 && Math.abs(Xl) < 0.16) {
    const hgt = (Yl - 0.78) / 0.056;
    if (hgt > 0.82) { o.p = 9; o.b = 0.55 + 0.2 * vnoise(Xl * 60, t * 4); o.c = "-"; return; }
    const it = fbm(Xl * 22 + 4, Yl * 30 + t * 4.5) * (0.35 + hgt) * (1 - Math.abs(Xl) / 0.16) * 1.6;
    if (it > 0.3) { o.p = it > 0.62 ? 4 : 3; o.b = Math.min(1, it); o.c = it > 0.62 ? "^" : "*"; return; }
  }
  if (Y > base) {
    if (Y < base + 0.014) { o.p = 2; o.b = 0.45; o.c = "="; return; }
    const g = vnoise(X * 2.5 + 1, Y * 60);
    o.p = 5; o.b = 0.1 + 0.16 * g + 0.3 * Math.exp(-(X * X) / (0.02 * s * s)) * sstep(1, base + 0.01, Y); o.c = g > 0.55 ? "-" : g > 0.3 ? "_" : "."; return;
  }
  // steam rises from the rim all the way up the screen, whatever its shape
  const rimY = base - (base - 0.49) * s;
  if (Y < rimY) {
    const rise = rimY - Y, span = rimY;
    const cx = (0.03 * Math.sin(Y * 6 + t * 0.6) + 0.45 * (vnoise(Y * 2.2 - t * 0.18, 3.3) - 0.5) * rise) * Math.sqrt(s);
    const wdt = (0.06 + rise * 0.3) * s;
    const e = Math.exp(-((X - cx) * (X - cx)) / (wdt * wdt));
    if (e > 0.04) {
      const n = fbm(X * 9 + 2.2 * vnoise(Y * 3 - t * 0.3, X * 2 + 1), Y * 7 + t * 0.7);
      const dens = e * sstep(0.38 + 0.08 * rise / span, 0.74, n) * Math.min(1, rise * 18) * (1 - sstep(span * 0.45, span * 0.98, rise));
      if (dens > 0.05) { o.p = 0; o.b = 0.16 + dens * 0.75; o.c = dens > 0.45 ? "~" : dens > 0.22 ? ":" : "."; return; }
    }
  }
  if (glow > 0.03) {
    const row = Math.floor(Y / 0.06), fy = Y / 0.06 - row;
    const bxv = X / 0.15 + (row % 2) * 0.5, fx = bxv - Math.floor(bxv);
    if ((fy < 0.12 || fx < 0.035) && glow > 0.1) { o.p = 8; o.b = glow * 0.42; o.c = fy < 0.12 ? "_" : "|"; return; }
    if (vnoise(X * 40, Y * 40) > 0.6) { o.p = 6; o.b = glow * 0.18; o.c = "."; }
  }
};

const SCENES: Record<DrawnPicture, Scene> = { kitchen: kitchenScene };
const RAMP = " .:-=+*#%@";
/** About 5,200 letters on any screen, so a phone is as detailed as a till; 6–18 px each. */
export function letterSize(w: number, h: number): number { return Math.max(6, Math.min(18, Math.sqrt((w * h) / (0.62 * 5200)))); }

/**
 * One frame as letters: calls `put(x, y, letter, colourKey)` for every lit cell (the colour key is palette × 6 shades).
 * Pure — the unit tests count what it draws without a canvas.
 */
export function eachLetter(picture: DrawnPicture, w: number, h: number, t: number, put: (x: number, y: number, ch: string, key: number) => void): void {
  const scene = SCENES[picture];
  const ch = letterSize(w, h), cw = ch * 0.62;
  const cols = Math.ceil(w / cw), rows = Math.ceil(h / ch), half = w / h / 2;
  const o: Cell = { b: 0, p: 0, c: null };
  for (let j = 0; j < rows; j++) {
    const Y = ((j + 0.5) * ch) / h;
    for (let i = 0; i < cols; i++) {
      const X = ((i + 0.5) * cw - w / 2) / h;
      o.b = 0; o.p = 0; o.c = null;
      scene(X, Y, t, half, o, i, j);
      if (!(o.b >= 0.05)) continue;
      const b = o.b > 1 ? 1 : o.b;
      put(i * cw, j * ch, o.c || RAMP[Math.min(RAMP.length - 1, 1 + Math.floor(b * (RAMP.length - 1)))], o.p * 6 + Math.min(5, Math.floor(b * 6)));
    }
  }
}

/** Draw one frame on a canvas of w × h CSS pixels (the caller sizes the canvas for the device's pixels). */
export function drawIdle(ctx: CanvasRenderingContext2D, picture: DrawnPicture, w: number, h: number, dpr: number, t: number): void {
  const pal = PALETTES[picture];
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, w, h);
  ctx.font = `${letterSize(w, h)}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.textBaseline = "top";
  const buckets = new Map<number, (number | string)[]>();
  eachLetter(picture, w, h, t, (x, y, c, key) => { let a = buckets.get(key); if (!a) { a = []; buckets.set(key, a); } a.push(x, y, c); });
  buckets.forEach((a, key) => {
    const [r, g, b] = pal.cols[Math.floor(key / 6)], lv = ((key % 6) + 1) / 6;
    ctx.fillStyle = `rgba(${r},${g},${b},${(0.22 + 0.78 * lv).toFixed(3)})`;
    for (let k = 0; k < a.length; k += 3) ctx.fillText(a[k + 2] as string, a[k] as number, a[k + 1] as number);
  });
}
