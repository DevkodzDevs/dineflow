/**
 * Autumn tree — the scene's points (2026-12-23, the owner approved it as an artifact: "perfect, push it — but performance
 * must not take a hit"). Our own point cloud in the manner of a LiDAR scan: one red tree in a pale clearing, grey
 * branch-outline trees round it, scan lines on the ground, a few falling leaves and a breeze. Built once per showing in a
 * worker (lib/idle-tree/worker.ts) so the page never waits on it; drawn by lib/idle-tree/scene.ts.
 *
 * `q` is the point budget (0.3–0.7): every count scales with it. Pure — no DOM, no randomness from outside (seeded), so
 * the same `q` gives the same scene.
 */
type V3 = [number, number, number];
export type TreeData = {
  /** positions x,y,z per point */ P: Float32Array<ArrayBuffer>;
  /** colour r,g,b + sway byte per point: 0 still, 1–127 a twig, 128–255 a leaf of the red tree */ C: Uint8Array<ArrayBuffer>;
  n: number;
  /** scan lines: x,y,z,r,g,b per end */ Ln: Float32Array<ArrayBuffer>; nLn: number;
  /** sparkles: x,y,z,phase, vx,vy,vz,speed */ S: Float32Array<ArrayBuffer>; nS: number;
  /** falling leaves: x,y,z,phase, speed,period,r,g, b,rand */ Fa: Float32Array<ArrayBuffer>; nFa: number;
  /** breeze streamlines (x,y,z per step) and each line's [start, end] */ FL: Float32Array<ArrayBuffer>; FLo: Int32Array<ArrayBuffer>;
  /** wind motes: line, phase, speed, brightness */ Wp: Float32Array<ArrayBuffer>;
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (x: number, z: number) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const sm = (a: number) => a * a * (3 - 2 * a);
const vn = (x: number, z: number) => {
  const xi = Math.floor(x), zi = Math.floor(z), xf = sm(x - xi), zf = sm(z - zi);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * xf + (c - a) * zf + (a - b - c + d) * xf * zf;
};
const fbm = (x: number, z: number) => vn(x, z) * 0.55 + vn(x * 2.1 + 5.2, z * 2.1 + 1.3) * 0.3 + vn(x * 4.3 + 9.1, z * 4.3 + 7.7) * 0.15;
const vn3 = (x: number, y: number, z: number) => (vn(x + y * 0.71, z - y * 0.37) + vn(x * 1.3 - 3.1 + y, z * 1.3 + y * 0.9)) * 0.5;
const LIGHT: V3 = (() => { const l = [0.55, 0.65, 0.5], n = Math.hypot(l[0], l[1], l[2]); return [l[0] / n, l[1] / n, l[2] / n] as V3; })();

/* ground height from a grid built once */
const GN = 470, GS = 0.2, G0 = -47;
function groundFn() {
  const rawY = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    // rough humps round the clearing, kept off the patch in front of the close shot so its scan lines lie flat
    const cam = Math.max(0, Math.cos(Math.atan2(z, x) - Math.atan2(12, 4.2))), keep = 1 - 0.9 * Math.pow(cam, 6);
    const hump = Math.max(0, fbm(x * 0.42 + 7, z * 0.42 - 3) - 0.42) * 3.2 * Math.min(1, Math.max(0, (r - 4.5) / 4)) * keep;
    return (fbm(x * 0.12, z * 0.12) - 0.5) * 1.2 * Math.min(1, r / 14) + (fbm(x * 0.9, z * 0.9) - 0.5) * 0.3 + 0.25 * Math.exp(-(r * r) / 8) + hump;
  };
  const G = new Float32Array(GN * GN);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) G[j * GN + i] = rawY(G0 + i * GS, G0 + j * GS);
  return (x: number, z: number) => {
    const fx = Math.min(GN - 1.001, Math.max(0, (x - G0) / GS)), fz = Math.min(GN - 1.001, Math.max(0, (z - G0) / GS));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * GN + i;
    return G[k] * (1 - u) * (1 - v) + G[k + 1] * u * (1 - v) + G[k + GN] * (1 - u) * v + G[k + GN + 1] * u * v;
  };
}

/** The tree is 16.5 high; its crown's radius at height fraction u. */
export const TREE_H = 16.5;
const crownR = (u: number) => 3.3 * Math.pow(Math.sin(Math.min(1, u * 1.0 + 0.1) * Math.PI), 0.62) * (1 - 0.18 * u);

type TreeOpts = { leafA: number; twigA: number; bark: V3; jit: number; leaf: ((x: number, y: number, z: number) => V3) | null; tip?: number; leafFrom: number; leafR: number; clump?: number; depth: number; droop: number; lift: number; extra: number };

export function buildTree(Q: number): TreeData {
  const R = rng(23), groundY = groundFn();
  const MAX = Math.floor(4300000 * Q);
  const P = new Float32Array(MAX * 3), C = new Uint8Array(MAX * 4);
  let n = 0, SWA = 0;
  const put = (x: number, y: number, z: number, r: number, g: number, b: number) => {
    if (n >= MAX) return;
    const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
    if (mx < 0.09 && R() < 0.85) return;
    P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z;
    C[n * 4] = r > 1 ? 255 : r * 255; C[n * 4 + 1] = g > 1 ? 255 : g * 255; C[n * 4 + 2] = b > 1 ? 255 : b * 255; C[n * 4 + 3] = SWA; n++;
  };
  const gauss = () => { let u = 0; for (let i = 0; i < 4; i++) u += R(); return (u - 2) / 0.577; };
  const N = (k: number) => Math.max(1, Math.round(k * Q));
  const prob = (k: number) => R() < k * Q;

  // ---- ground
  const groundCol = (x: number, z: number, k: number): V3 => {
    const r = Math.hypot(x, z), e = 0.2;
    const nx = groundY(x - e, z) - groundY(x + e, z), nz = groundY(x, z - e) - groundY(x, z + e), ny = 2 * e;
    const nl = Math.hypot(nx, ny, nz), lit = Math.max(0, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / nl);
    const q4 = (r / 5.2) * (r / 5.2), near = Math.exp(-q4 * q4), mid = Math.exp(-(r * r) / 220);
    const v = (0.025 + 0.15 * mid + 0.8 * near) * (0.15 + 1.5 * Math.pow(lit, 3)) * k;
    const bl = Math.min(1, near * 1.3);
    return [v * (0.8 - 0.22 * bl), v * (0.8 - 0.05 * bl), v * (0.8 + 0.28 * bl)];
  };
  /* dots on a sunflower spiral: even, scan-like spacing */
  const spiral = (M: number, rad: (u: number) => number, fn: (x: number, z: number) => void) => {
    for (let i = 0; i < M; i++) {
      const u = (i + 0.5) / M, r = rad(u), sp = rad(Math.min(1, u + 1 / M)) - r + 0.004;
      const a = i * 2.399963 + ((R() - 0.5) * 0.6 * Math.max(sp, 0.01)) / Math.max(r, 0.05);
      fn(Math.cos(a) * r, Math.sin(a) * r);
    }
  };
  spiral(N(430000), (u) => Math.pow(u, 0.62) * 40, (x, z) => {
    x += (R() - 0.5) * 0.03; z += (R() - 0.5) * 0.03;
    const c = groundCol(x, z, 0.92 + 0.14 * R()); put(x, groundY(x, z), z, c[0], c[1], c[2]);
  });
  { // scan rings round a scanner just behind the close shot's camera
    const sx = 5.5, sz = 13.5;
    for (let r = 0.6; r < 22; r *= 1.022) {
      const m = Math.floor((2 * Math.PI * r) / 0.024), a0 = R() * 6.28, fall = Math.exp(-r / 9);
      for (let i = 0; i < m; i++) {
        if (!prob(0.25 * fall + 0.04)) continue;
        const a = a0 + (i / m) * Math.PI * 2, x = sx + Math.cos(a) * r, z = sz + Math.sin(a) * r;
        if (Math.hypot(x, z) > 44) continue;
        const c = groundCol(x, z, 0.95 + 0.4 * R()); put(x, groundY(x, z) + 0.01, z, c[0], c[1], c[2]);
      }
    }
  }
  for (let b = 0; b < 14; b++) { // boulders round the clearing
    const a = R() * 6.283, d = 1.0 + Math.pow(R(), 0.8) * 4.5, cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    const rx = 0.15 + R() * 0.45, ry = rx * (0.25 + R() * 0.25), rz = rx * (0.7 + R() * 0.6), cy = groundY(cx, cz) + ry * 0.2;
    const m = N(rx * rz * 1600);
    for (let i = 0; i < m; i++) {
      let x = gauss(), y = Math.abs(gauss()), z = gauss(); const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      const bump = 1 + (vn(x * 4 + b, z * 4 - y * 3) - 0.5) * 0.35;
      const lit = Math.max(0, x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2]);
      const k = 0.6 * (0.1 + 1.1 * lit * lit) * (0.6 + 0.5 * R()) * (0.5 + 0.8 * Math.exp(-(d * d) / 30));
      put(cx + x * rx * bump, cy + y * ry * bump, cz + z * rz * bump, k * 0.82, k * 0.86, k * 1.0);
    }
  }
  spiral(N(260000), (u) => 3.3 * Math.sqrt(-2 * Math.log(1 - u * 0.9995)), (x, z) => { // the clearing, densest round the trunk
    x += (R() - 0.5) * 0.02; z += (R() - 0.5) * 0.02;
    const c = groundCol(x, z, 0.9 + 0.12 * R()); put(x, groundY(x, z), z, c[0], c[1], c[2]);
  });
  for (let i = 0; i < N(22000); i++) { // fallen leaves round the trunk
    const a = R() * 6.283, r = Math.abs(gauss()) * 1.8, x = Math.cos(a) * r, z = Math.sin(a) * r, k = 0.25 + 0.45 * R();
    put(x, groundY(x, z) + R() * 0.05, z, k * 1.0, k * 0.32, k * 0.2);
  }

  // ---- branches: segments drawn as threads of dots; leaves in clusters along the thin ones
  const seg = (x0: number, y0: number, z0: number, dx: number, dy: number, dz: number, len: number, rad: number, m: number, col: V3, jit: number) => {
    let ux = -dz, uz = dx; let ul = Math.hypot(ux, uz); if (ul < 1e-4) { ux = 1; uz = 0; ul = 1; } ux /= ul; uz /= ul;
    const vx = dy * uz, vy = dz * ux - dx * uz, vz = -dy * ux;
    for (let i = 0; i < m; i++) {
      const s = R(), a = R() * 6.283, rr = rad * (0.8 + 0.4 * R()) + jit * R(), ca = Math.cos(a), sa = Math.sin(a);
      const nx = ux * ca + vx * sa, ny = vy * sa, nz = uz * ca + vz * sa;
      const lit = 0.35 + 0.9 * Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
      const k = lit * (0.85 + 0.3 * R());
      put(x0 + dx * len * s + nx * rr, y0 + dy * len * s + ny * rr, z0 + dz * len * s + nz * rr, col[0] * k, col[1] * k, col[2] * k);
    }
  };
  const turn = (dx: number, dy: number, dz: number, ang: number, droop: number, up: number): V3 => {
    let ux = -dz, uz = dx; let ul = Math.hypot(ux, uz); if (ul < 1e-4) { ux = 1; uz = 0; ul = 1; } ux /= ul; uz /= ul;
    const vx = dy * uz, vy = dz * ux - dx * uz, vz = -dy * ux;
    const az = R() * 6.283, s = Math.sin(ang), c = Math.cos(ang);
    const x = dx * c + (ux * Math.cos(az) + vx * Math.sin(az)) * s, y = dy * c + vy * Math.sin(az) * s - droop + up, z = dz * c + (uz * Math.cos(az) + vz * Math.sin(az)) * s;
    const l = Math.hypot(x, y, z); return [x / l, y / l, z / l];
  };
  const tree = (o: TreeOpts) => {
    const segs: number[] = []; // x y z dx dy dz len rad leafy
    const grow = (x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, rad: number, depth: number) => {
      const bend = turn(dx, dy, dz, 0.12 + R() * 0.15, o.droop * 0.5, 0);   // a gently bent limb in two pieces
      const mx = x + dx * len * 0.5, my = y + dy * len * 0.5, mz = z + dz * len * 0.5;
      const leafy = depth >= o.leafFrom ? 1 : 0;
      segs.push(x, y, z, dx, dy, dz, len * 0.5, rad, leafy * 0.5, mx, my, mz, bend[0], bend[1], bend[2], len * 0.5, rad * 0.85, leafy);
      if (depth >= o.depth) return;
      const kids = 2 + (R() < o.extra ? 1 : 0);
      for (let i = 0; i < kids; i++) {
        const d = turn(bend[0], bend[1], bend[2], 0.3 + R() * 0.55, o.droop, o.lift);
        const f = i === 0 ? 1 : 0.35 + 0.6 * R();
        grow(mx + bend[0] * len * 0.5 * f, my + bend[1] * len * 0.5 * f, mz + bend[2] * len * 0.5 * f, d[0], d[1], d[2], len * (0.62 + 0.16 * R()), rad * 0.62, depth + 1);
      }
    };
    /* a fixed number of dots shared out over the pieces: bark by length and thickness, leaves by length on the thin ones */
    const emit = (barkN: number, leafN: number) => {
      let wb = 0, wl = 0;
      for (let i = 0; i < segs.length; i += 9) { wb += segs[i + 6] * (0.25 + segs[i + 7] * 16); wl += segs[i + 6] * segs[i + 8]; }
      for (let i = 0; i < segs.length; i += 9) {
        const x0 = segs[i], y0 = segs[i + 1], z0 = segs[i + 2], dx = segs[i + 3], dy = segs[i + 4], dz = segs[i + 5], len = segs[i + 6], rad = segs[i + 7];
        const fb = (barkN * len * (0.25 + rad * 16)) / wb, mb = Math.floor(fb) + (R() < fb % 1 ? 1 : 0);
        SWA = segs[i + 8] ? o.twigA : 0;
        seg(x0, y0, z0, dx, dy, dz, len, rad, mb, o.bark, o.jit);
        SWA = 0;
        if (!segs[i + 8] || !o.leaf) continue;
        SWA = o.leafA;
        const fl = (leafN * len * segs[i + 8]) / wl, ml = Math.floor(fl) + (R() < fl % 1 ? 1 : 0);
        const nc = Math.max(1, Math.round(len / (o.clump || 0.13)));
        for (let q = 0; q < nc; q++) {
          const s = (q + 0.1 + 0.8 * R()) / nc, rc = o.leafR * (o.clump ? 0.5 + 0.4 * R() : 0.32 + 0.55 * R()), sp = o.clump ? 1.4 : 2.2;
          const px = x0 + dx * len * s + (R() - 0.5) * rc * sp, py = y0 + dy * len * s - rc * 0.25 + (R() - 0.5) * rc, pz = z0 + dz * len * s + (R() - 0.5) * rc * sp;
          const base = o.leaf(px, py, pz), mq = Math.floor(ml / nc) + (R() < (ml / nc) % 1 ? 1 : 0);
          for (let j = 0; j < mq; j++) {
            let qx = gauss(), qy = gauss(), qz = gauss(); const ql = Math.hypot(qx, qy, qz) || 1; qx /= ql; qy /= ql; qz /= ql;
            const w = vn(qx * 2.6 + q * 1.7, qz * 2.6 + qy * 2.2 + px);
            const rr = rc * (R() < (o.clump ? 0.12 : 0.3) ? 0.35 + 0.5 * R() : 0.85 + 0.15 * R()) * (o.clump ? 0.78 + 0.44 * w : 0.55 + 0.9 * w);
            const lit = Math.max(0, qx * LIGHT[0] + qy * LIGHT[1] + qz * LIGHT[2]);
            const k = (0.38 + 0.9 * lit * Math.sqrt(lit)) * (0.94 + 0.12 * R());
            const tp = o.tip ? lit * lit * lit * o.tip : 0, hi = Math.max(base[0], 0.3);   // lit tips warm to amber
            put(px + qx * rr, py + qy * rr * 0.62, pz + qz * rr, (base[0] + (1.05 * hi - base[0]) * tp) * k, (base[1] + (0.62 * hi - base[1]) * tp) * k, (base[2] + (0.4 * hi - base[2]) * tp) * k);
          }
        }
        SWA = 0;
      }
    };
    return { grow, emit };
  };

  // ---- the red tree: a straight trunk, a leader to the top, limbs in tiers all the way up
  const H = TREE_H;
  const RED: V3 = [0.92, 0.25, 0.16], ORANGE: V3 = [0.92, 0.46, 0.22], PINK: V3 = [0.78, 0.45, 0.48], LAV: V3 = [0.66, 0.64, 0.8], DARKRED: V3 = [0.48, 0.18, 0.15];
  const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const redLeaf = (x: number, y: number, z: number): V3 => {
    const f = vn3(x * 0.55 + 11, y * 0.55, z * 0.55 - 4), g = vn3(x * 1.7 - 2, y * 1.7 + 5, z * 1.7);
    let c = f < 0.42 ? mix(DARKRED, RED, f / 0.42) : f < 0.6 ? mix(RED, ORANGE, (f - 0.42) / 0.18) : mix(ORANGE, PINK, Math.min(0.45, (f - 0.6) / 0.25));
    const rl = Math.hypot(x, z) || 1, side = (x / rl) * LIGHT[0] + (z / rl) * LIGHT[2];
    const lit = Math.max(0, side) * Math.min(1, rl / 1.8), wob = vn3(x * 0.9 - 7, y * 0.9 + 2, z * 0.9);
    c = mix(c, LAV, Math.min(0.16, Math.max(0, lit * 0.3 + (wob - 0.5) * 0.3)));
    const k = 1.3 * (0.62 + 0.42 * g) * (0.6 + 0.55 * Math.max(lit, 0.25)) * (0.92 + 0.16 * R());
    return [c[0] * k, c[1] * k, c[2] * k];
  };
  const T = tree({ leafA: 255, twigA: 70, bark: [0.46, 0.36, 0.32], jit: 0.006, leaf: redLeaf, tip: 0.4, leafFrom: 3, leafR: 0.3, clump: 0.34, depth: 5, droop: 0.1, lift: 0.04, extra: 0.4 });
  for (let i = 0; i < N(90000); i++) { // trunk: warm brown with vertical streaks
    const y = -0.3 + R() * (H - 0.6), u = y / H, rr = (0.36 - 0.3 * u) * (0.92 + 0.16 * R()), a = R() * 6.283;
    const st = 0.55 + 0.6 * vn(a * 3.2, y * 0.6), lit = 0.3 + 0.8 * Math.max(0, Math.cos(a) * LIGHT[0] + Math.sin(a) * LIGHT[2]);
    const k = 0.6 * st * lit * (0.7 + 0.5 * R()) * (y < 6 ? 1 : 0.3);
    put(Math.cos(a) * rr + 0.1 * u, y, Math.sin(a) * rr + 0.05 * u, k * 0.75, k * 0.42, k * 0.3);
  }
  let limb = 0;
  for (let y = 2.2; y < H - 0.3; y += 0.24 + R() * 0.12) { // limbs on the golden angle, so no side is left bare
    const u = (y - 2.6) / (H - 2.6), a = limb++ * 2.39996 + (R() - 0.5) * 0.5, cr = Math.max(1.0, crownR(Math.max(0, u)));
    const up = -0.22 + 0.6 * Math.max(0, u) + (R() - 0.5) * 0.2, l = Math.hypot(0.9, up);
    T.grow(0.1 * Math.max(0, u), y, 0.05 * Math.max(0, u), (Math.cos(a) * 0.9) / l, up / l, (Math.sin(a) * 0.9) / l, cr * (0.55 + 0.18 * R()), 0.07 * (1 - 0.5 * Math.max(0, u)), 1);
  }
  T.emit(N(250000), N(200000));

  // ---- the forest round it: grey branch outlines, dull leaves, darker with distance
  const greyLeaf = (k0: number, tint: V3) => (x: number, y: number, z: number): V3 => { const g = vn3(x * 0.8, y * 0.8, z * 0.8), k = k0 * 1.3 * (0.3 + 0.9 * g) * (0.75 + 0.5 * R()); return [k * tint[0], k * tint[1], k * tint[2]]; };
  const place = (x: number, z: number, h: number, k: number, tint: V3, big: boolean) => {
    const y0 = groundY(x, z);
    const F = tree({ leafA: 80, twigA: 40, bark: [0.44 * k, 0.44 * k, 0.48 * k], jit: 0.006, leaf: greyLeaf(0.13 * k, tint), leafFrom: 3, leafR: 0.4, depth: 5, droop: 0.06 + R() * 0.12, lift: 0.0, extra: 0.3 });
    for (let i = 0; i < N((2500 * h) / 10); i++) { const y = R() * h * 0.7, a = R() * 6.283, rr = 0.2 * (1 - y / h) + 0.04; const v = k * (0.12 + 0.25 * R()); put(x + Math.cos(a) * rr, y0 + y, z + Math.sin(a) * rr, v * 0.6, v * 0.58, v * 0.56); }
    const limbs = big ? 11 : 6 + Math.floor(R() * 4);
    for (let j = 0; j < limbs; j++) {
      const u = R(), a = R() * 6.283, up = 0.15 + R() * 0.8, l = Math.hypot(1, up);
      F.grow(x, y0 + h * (0.3 + 0.55 * u), z, Math.cos(a) / l, up / l, Math.sin(a) / l, (big ? 2.6 : 1.6) + R() * 2.2, 0.05, 1);
    }
    F.emit(N(big ? 24000 : 6000), N(big ? 18000 : 3000));
  };
  const TINTS: V3[] = [[0.95, 0.66, 0.42], [0.85, 0.5, 0.38], [0.78, 0.74, 0.5], [0.74, 0.74, 0.78]];
  const NEAR: V3[] = [[-5.5, -7, 12], [1.5, -9.5, 14], [6.5, -6.5, 11], [-1.5, -13, 13], [9, -11, 12], [-9, -10, 11], [-8, -3, 10], [8.5, -2, 9], [3.5, -11.5, 13], [-3, -8.5, 12], [5, -15, 14], [-6.5, -15, 13]];
  for (const [x, z, h] of NEAR) place(x * 1.3, z * 1.3, h * 0.85, 0.36, TINTS[Math.floor(R() * 4)], true);
  for (let i = 0; i < 18; i++) {
    const a = R() * 6.283, d = 20 + Math.pow(R(), 0.8) * 22;
    place(Math.cos(a) * d, Math.sin(a) * d, 5 + R() * 10, (0.3 + 0.25 * R()) * Math.exp(-(d - 11) / 26), TINTS[Math.floor(R() * 4)], false);
  }
  for (let i = 0; i < 70; i++) { // shrubs: rough low clumps
    const a = R() * 6.283, d = 4.5 + Math.pow(R(), 0.8) * 36, x = Math.cos(a) * d, z = Math.sin(a) * d, y0 = groundY(x, z);
    const k = (0.35 + 0.35 * R()) * Math.exp(-(d - 4) / 20), s = 0.6 + R() * 1.6, tint = TINTS[Math.floor(R() * 4)];
    for (let j = 0; j < N(700 * s); j++) {
      const qx = gauss(), qy = Math.abs(gauss()), qz = gauss(); const l = Math.hypot(qx, qy, qz) || 1; const rr = s * (0.85 + 0.25 * R()) * (0.8 + 0.4 * vn(qx * 2 + i, qz * 2));
      const px = x + (qx / l) * rr, py = y0 + (qy / l) * rr * 0.55, pz = z + (qz / l) * rr;
      const g = vn3(px * 1.3, py * 1.3, pz * 1.3), lit = Math.max(0, (qx / l) * LIGHT[0] + (qy / l) * LIGHT[1] + (qz / l) * LIGHT[2]);
      const v = k * (0.05 + 0.75 * g * Math.pow(lit, 1.6) + 0.06 * R()); put(px, py, pz, v * tint[0], v * tint[1], v * tint[2]);
    }
  }

  // scan lines drawn as thin lines: rings round a scanner, broken where something shadowed them
  const Ln: number[] = [];
  { const sx = -10, sz = 21;
    for (let r = 6; r < 40; r *= 1.02) {
      const m = Math.floor((2 * Math.PI * r) / 0.16), a0 = R() * 6.28;
      let on = R() < 0.6;
      for (let i = 0; i < m; i++) {
        if (R() < 0.04) on = !on;
        if (!on) continue;
        const a1 = a0 + (i / m) * 6.2832, a2 = a0 + ((i + 1) / m) * 6.2832;
        const x1 = sx + Math.cos(a1) * r, z1 = sz + Math.sin(a1) * r, x2 = sx + Math.cos(a2) * r, z2 = sz + Math.sin(a2) * r;
        if (Math.hypot(x1, z1) > 42) continue;
        const c = groundCol(x1, z1, 1.1 * Math.exp(-(r - 6) / 10) + 0.18);
        Ln.push(x1, groundY(x1, z1) + 0.015, z1, c[0], c[1], c[2], x2, groundY(x2, z2) + 0.015, z2, c[0], c[1], c[2]);
      }
    }
  }
  // sparkles drifting over the near ground
  const S: number[] = [];
  for (let i = 0; i < 220; i++) {
    const lane = Math.floor(R() * 12), cx = (lane / 11 - 0.5) * 36 + (R() - 0.5) * 4, z = 14 + Math.pow(R(), 0.6) * 34, x = cx + (z - 20) * 0.25;
    const ang = -2.3 + lane * 0.04 + (R() - 0.5) * 0.3, sp = 1.2 + R() * 2.2;
    S.push(x, groundY(x, z) + 0.35 + R() * 0.5, z, R(), Math.cos(ang) * sp, 0, Math.sin(ang) * sp, 0.05 + R() * 0.09);
  }
  // falling leaves: each drops from the crown, drifts with the wind and lands, on its own clock
  const Fa: number[] = [], LEAF: V3[] = [[0.9, 0.26, 0.15], [0.92, 0.45, 0.2], [0.7, 0.2, 0.15], [0.8, 0.42, 0.42]];
  for (let i = 0; i < 90; i++) {
    const y = 3 + R() * 12, u = (y - 2.6) / (H - 2.6), a = R() * 6.283, rr = crownR(Math.max(0, u)) * (0.5 + 0.5 * R());
    const v = 0.7 + 0.6 * R(), per = y / v + 2 + R() * 2, col = LEAF[Math.floor(R() * 4)];
    Fa.push(Math.cos(a) * rr, y, Math.sin(a) * rr, R(), v, per, col[0], col[1], col[2], R());
  }
  // the breeze: streamlines from the left, parted by the crown (flow round a cylinder) and lifted over it
  const flow = (x: number, y: number, z: number): V3 => {
    const u = (y - 2.6) / (H - 2.6), A = y < 1.2 ? 0.5 : u < 0 ? 1.2 : Math.max(1.0, crownR(Math.min(1, u)) + 0.7), A2 = A * A, r2 = Math.max(x * x + z * z, A2 * 1.01), r4 = r2 * r2;
    const rr = Math.sqrt(r2), sw = 1.1 * (A / rr) * Math.exp(-(rr - A) / 5), near = Math.exp(-((rr - A) * (rr - A)) / 10);
    return [1 - (A2 * (x * x - z * z)) / r4 - (sw * z) / rr + 0.18 * Math.sin(x * 0.21 + y * 0.4), 0.3 * near + 0.07 * Math.sin(x * 0.33 + z * 0.19 + y), (-2 * A2 * x * z) / r4 + (sw * x) / rr + 0.22 * Math.sin(x * 0.17 + z * 0.29)];
  };
  const FL: number[] = [], FLo: number[] = [], ST = 0.15;
  for (let k = 0; k < 90; k++) {
    let x = -26, z = (R() - 0.5) * 22, y = 0.5 + Math.pow(R(), 1.2) * 13;
    if (Math.abs(z) < 1.2 && y < H) z += z < 0 ? -1.2 : 1.2;
    FLo.push(FL.length / 3);
    for (let i = 0; i < 520 && x < 26 && y < 22; i++) {
      FL.push(x * 0.82 - z * 0.57, y + groundY(x, z) * Math.exp(-y / 2), x * 0.57 + z * 0.82);
      const f = flow(x, y, z), l = Math.hypot(f[0], f[1], f[2]) || 1; x += (f[0] / l) * ST; y += (f[1] / l) * ST; z += (f[2] / l) * ST;
    }
    FLo.push(FL.length / 3);
  }
  const Wp: number[] = [];
  for (let i = 0; i < 170; i++) Wp.push(Math.floor(R() * 90), R(), 2.2 + R() * 2.2, 0.45 + R() * 0.55);

  return {
    P: P.slice(0, n * 3), C: C.slice(0, n * 4), n,   // copies the exact size, so the big scratch arrays are let go
    Ln: new Float32Array(Ln), nLn: Ln.length / 6, S: new Float32Array(S), nS: S.length / 8,
    Fa: new Float32Array(Fa), nFa: Fa.length / 10, FL: new Float32Array(FL), FLo: new Int32Array(FLo), Wp: new Float32Array(Wp),
  };
}
