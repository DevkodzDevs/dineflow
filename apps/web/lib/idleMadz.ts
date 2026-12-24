/**
 * Madz's own idle screen (2026-12-24, the owner: "the robot has an idle screen of its own — set a good background for that
 * one"; the four idle pictures and the sign-in page stay as they are). A clock, the robot, and behind them a small tiled
 * restaurant on a wet stone courtyard at dusk: coconut palms, a string of bulbs, a temple tower on the hills, a kolam at the
 * door. Our own 3-D scene, rendered once for this in two shapes (lib/idle-art/madz-*.webp) — no one else's art, and nothing
 * is rendered in 3-D here. What moves is stamped on top: the bulbs brighten one after another, the lamps and their light on
 * the wet stones breathe, the chimney steams, the stars twinkle, fireflies wander.
 *
 * components/shell/IdleScreen.tsx loads this file only when this screen is chosen. The robot is not drawn here: it is the
 * same one as everywhere (components/shell/PetRobot.tsx), on its layer above.
 */
import madzWide from "./idle-art/madz-wide.webp";
import madzTall from "./idle-art/madz-tall.webp";
import { canvasOf, crop, ctx2d, glow, meteor, type Crop, type Kind, type Pt } from "./idlePaintings";
import { hash2 } from "./idleScenes";

const srcOf = (m: string | { src: string }) => (typeof m === "string" ? m : m.src);
const SRC: Record<Kind, string> = { wide: srcOf(madzWide), tall: srcOf(madzTall) };
const IMG = new Map<Kind, HTMLImageElement>();
/** The picture, once it has loaded (the first call starts it); a failed load is tried again on the next call. */
function image(kind: Kind): HTMLImageElement | null {
  let im = IMG.get(kind);
  if (!im) { im = new Image(); im.decoding = "async"; im.onerror = () => IMG.delete(kind); im.src = SRC[kind]; IMG.set(kind, im); }
  return im.complete && im.naturalWidth > 0 ? im : null;
}
/** Both shapes, fetched when the screen is chosen, so they are on the device (and kept for offline) before they are needed. */
export function preloadMadz() { image("wide"); image("tall"); }

// where the bulbs, the three lamps, their light on the stones and the chimney fall, worked out from the camera the scene was
// rendered with; [x, y] fractions of each picture. focus: the middle of what a narrower screen keeps
const PLACES: Record<Kind, { bulbs: number[][]; lamps: number[][]; floor: number[][]; chimney: number[]; ground: number; focus: number }> = {
  wide: {
    bulbs: [[0.5197, 0.2951], [0.4881, 0.3206], [0.4554, 0.3413], [0.4214, 0.3568], [0.3861, 0.3669], [0.3495, 0.3711], [0.3116, 0.3692], [0.2724, 0.3609], [0.2318, 0.3457], [0.1898, 0.3232],
      [0.5547, 0.2947], [0.5855, 0.3191], [0.6172, 0.3385], [0.6497, 0.3526], [0.6831, 0.3612], [0.7173, 0.364], [0.7524, 0.3607], [0.7882, 0.3513], [0.8249, 0.3353], [0.8623, 0.3126]],
    lamps: [[0.4304, 0.5191], [0.5419, 0.5191], [0.6533, 0.5191]], floor: [[0.4283, 0.93], [0.5432, 0.93], [0.658, 0.93]], chimney: [0.6558, 0.3256], ground: 0.72, focus: 0.53,
  },
  tall: {
    bulbs: [[0.5017, 0.4036], [0.4341, 0.421], [0.364, 0.4352], [0.2914, 0.4459], [0.2163, 0.4529], [0.1388, 0.4561], [0.0589, 0.4552], [0.5763, 0.4032], [0.6411, 0.4198], [0.7077, 0.4331],
      [0.7759, 0.4428], [0.8457, 0.4487], [0.9171, 0.4509], [0.9899, 0.449]],
    lamps: [[0.308, 0.5552], [0.5444, 0.5552], [0.7808, 0.5552]], floor: [[0.2993, 0.835], [0.5464, 0.835], [0.7936, 0.835]], chimney: [0.7983, 0.4217], ground: 0.7, focus: 0.53,
  },
};
type Pic = Crop & { base: HTMLCanvasElement; at: (p: number[]) => [number, number]; unit: number; stars: Pt[] };

/** Once per picture: its stars — small cool points with dark sky all round them (the bulbs are warm, so they are not taken). */
const SKY = new Map<HTMLImageElement, Pt[]>();
function skyStars(img: HTMLImageElement): Pt[] {
  const had = SKY.get(img); if (had) return had;
  const iw = img.naturalWidth, ih = img.naturalHeight, c = canvasOf(iw, ih), cx = ctx2d(c, true); cx.drawImage(img, 0, 0);
  const d = cx.getImageData(0, 0, iw, Math.round(ih * 0.4)).data, end = Math.round(ih * 0.4) - 8, out: Pt[] = [];
  const lum = (x: number, y: number) => { const q = (y * iw + x) * 4; return (d[q] + d[q + 1] + d[q + 2]) / 765; };
  for (let y = 8; y < end; y++) for (let x = 8; x < iw - 8; x++) {
    const q = (y * iw + x) * 4; if (d[q + 2] < 135 || d[q + 2] < d[q]) continue;
    const L = lum(x, y); if (L < lum(x - 1, y) || L < lum(x + 1, y) || L < lum(x, y - 1) || L < lum(x, y + 1)) continue;
    let near = 0; for (let a = 0; a < 8; a++) near = Math.max(near, lum(x + Math.round(Math.cos(a * Math.PI / 4) * 7), y + Math.round(Math.sin(a * Math.PI / 4) * 7)));
    if (near > L * 0.6 || out.some((s) => Math.abs(s.x * iw - x) < 5 && Math.abs(s.y * ih - y) < 5)) continue;
    out.push({ x: x / iw, y: y / ih, b: Math.min(1, L * 1.2) });
  }
  SKY.set(img, out); return out;
}

function build(img: HTMLImageElement, kind: Kind, w: number, h: number, scale: number): Pic {
  const c = crop(img, kind, w, h, scale, PLACES[kind].focus), { W, H, sx, sy, sw, sh } = c, iw = img.naturalWidth, ih = img.naturalHeight;
  const base = canvasOf(W, H), bc = ctx2d(base); bc.imageSmoothingQuality = "high"; bc.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  const at = (p: number[]): [number, number] => [(p[0] * iw - sx) / sw * W, (p[1] * ih - sy) / sh * H];
  return { ...c, base, at, unit: H / sh * ih / 1000, stars: skyStars(img).map((s) => { const [x, y] = at([s.x, s.y]); return { x, y, b: s.b }; }).filter((s) => s.x > -4 && s.x < W + 4 && s.y > -4) };
}

function paint(ctx: CanvasRenderingContext2D, P: Pic, t: number) {
  const { W, H, unit: u } = P, m = PLACES[P.kind], z = 1.012 + 0.01 * Math.sin(t * Math.PI * 2 / 48);
  ctx.setTransform(z, 0, 0, z, W * 0.5 * (1 - z), H * 0.5 * (1 - z));
  ctx.drawImage(P.base, 0, 0);
  // the chimney's steam: soft puffs that rise, lean with the breeze and thin out
  const steam = glow("steam", "196,176,206"), [chx, chy] = P.at(m.chimney);
  for (let k = 0; k < 7; k++) {
    const p = (t * 0.075 + k / 7) % 1, r = (13 + 46 * p) * u;
    ctx.globalAlpha = 0.34 * Math.sin(Math.PI * Math.min(1, p * 1.15)) * (1 - p * 0.5);
    ctx.drawImage(steam, chx + (26 * p * p + 7 * Math.sin(t * 0.5 + k * 2)) * u - r, chy - 128 * p * u - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = "lighter";
  const warm = glow("lamp", "255,176,92"), star = glow("star", "225,232,255");
  const lit = (x: number, y: number, rx: number, ry: number, a: number) => { ctx.globalAlpha = a; ctx.drawImage(warm, x - rx, y - ry, rx * 2, ry * 2); };
  // the bulbs brighten one after another, the lamps breathe, and their light moves with them on the wet stones
  m.bulbs.forEach((b, k) => { const [x, y] = P.at(b), s = 0.5 + 0.5 * Math.sin(t * 1.5 - k * 0.62), r = (17 + 15 * s) * u; lit(x, y, r, r, 0.28 + 0.6 * s * s); });
  m.lamps.forEach((l, k) => {
    const s = 0.5 + 0.5 * Math.sin(t * 0.9 + k * 1.9) * (0.8 + 0.2 * Math.sin(t * 5.3 + k)), [x, y] = P.at(l), [fx, fy] = P.at(m.floor[k]);
    lit(x, y, (74 + 16 * s) * u, (74 + 16 * s) * u, 0.12 + 0.2 * s);
    for (let i = 0; i < 3; i++) lit(fx + Math.sin(t * (0.8 + i * 0.3) + k * 2 + i) * 9 * u, fy + (i - 1) * 24 * u, (34 + 10 * s) * u, 13 * u, 0.1 + 0.2 * (0.5 + 0.5 * Math.sin(t * 1.7 + k + i * 2.1)));
  });
  // the stars twinkle
  for (let k = 0; k < P.stars.length; k++) {
    const s = P.stars[k], tw = 0.5 + 0.5 * Math.sin(t * (0.6 + 2 * hash2(k, 3)) + k * 1.7), r = (3 + 6 * s.b) * u;
    ctx.globalAlpha = s.b * tw * tw * tw; ctx.drawImage(star, s.x - r, s.y - r, r * 2, r * 2);
  }
  // fireflies among the plants and over the courtyard
  const fly = glow("fly", "255,200,90"), n = Math.round(12 + 12 * Math.min(1, W * H / 2000000)), gy = P.at([0, m.ground])[1];
  for (let k = 0; k < n; k++) {
    const b = Math.max(0, Math.sin(t * (0.45 + 0.6 * hash2(k, 64)) + k * 4.1)), bb = b * b * b; if (bb < 0.02) continue;
    const x = (hash2(k, 62) + 0.04 * Math.sin(t * 0.21 * (0.6 + hash2(k, 61)) + k)) * W, y = gy + (hash2(k, 63) - 0.55) * 0.42 * (H - gy + 200 * u) + 14 * u * Math.sin(t * 0.4 + k * 2), r = (4 + 8 * bb) * u;
    ctx.globalAlpha = bb; ctx.drawImage(fly, x - r, y - r, r * 2, r * 2);
  }
  // a shooting star now and then, between the palms
  const me = meteor(t * 0.7);
  if (me) {
    const hx = (0.42 + 0.3 * (me.x0 - 0.15) + me.dx * 0.5 * me.p) * W, hy = (me.y0 * 0.6 + me.dy * 0.5 * me.p) * H, tx = hx - me.dx * W * 0.16, ty = hy - me.dy * H * 0.16;
    const lg = ctx.createLinearGradient(tx, ty, hx, hy); lg.addColorStop(0, "rgba(220,230,255,0)"); lg.addColorStop(1, `rgba(240,245,255,${(0.8 * me.a).toFixed(3)})`);
    ctx.globalAlpha = 1; ctx.strokeStyle = lg; ctx.lineWidth = Math.max(1, 1.5 * u); ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
}

export type MadzState = { pic: Pic | null; key: string };
export const newMadzState = (): MadzState => ({ pic: null, key: "" });
/** Draws the courtyard at second `t` on a canvas already sized w × h CSS pixels at `scale`; false while it is loading (nothing drawn). */
export function drawMadz(ctx: CanvasRenderingContext2D, st: MadzState, w: number, h: number, scale: number, t: number): boolean {
  const kind: Kind = w / h < 1 ? "tall" : "wide", img = image(kind);
  if (!img) return false;
  const key = `${kind}:${Math.round(w * scale)}x${Math.round(h * scale)}`;
  if (!st.pic || st.key !== key) { st.pic = build(img, kind, w, h, scale); st.key = key; }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  paint(ctx, st.pic, t);
  return true;
}
