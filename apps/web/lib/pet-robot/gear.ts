/** What the robot wears and carries in each weather: cut, woven and hung in code, so there is nothing to download. */
import * as THREE from "three";
import type { Sky } from "@/lib/weather/sky";
const TAU = Math.PI * 2, PI = Math.PI, { sin, cos, abs, min, max, floor, sqrt, exp } = Math;
const fr = (v: number) => v - floor(v), mix = (a: number, b: number, k: number) => a + (b - a) * k, cl = (v: number, a = 0, b = 1) => min(b, max(a, v));
const ss = (a: number, b: number, v: number) => { const k = cl((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const h2 = (x: number, y: number) => fr(sin(x * 127.1 + y * 311.7) * 43758.5453);
/** the same for whole numbers, with no sine in it: this one runs millions of times */
const hi = (x: number, y: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** value noise that repeats every p cells, so a cloth can tile */
const noise = (x: number, y: number, p: number) => { const i = floor(x), j = floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), m = (n: number) => ((n % p) + p) % p; return mix(mix(hi(m(i), m(j)), hi(m(i + 1), m(j)), u), mix(hi(m(i), m(j + 1)), hi(m(i + 1), m(j + 1)), u), v); };
const fbm = (u: number, v: number, p: number) => noise(u * p, v * p, p) * 0.55 + noise(u * p * 2, v * p * 2, p * 2) * 0.3 + noise(u * p * 4, v * p * 4, p * 4) * 0.15;
const srgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

/* ---- cloth, straw, wood: a height and a colour for every point, turned into two small pictures ---- */
type H = (u: number, v: number) => number; type Col = (u: number, v: number, h: number) => number[];
/** cloth is worked out a few rows at a time, between two pictures, so nothing on the screen ever waits for it */
const jobs: Generator<void, THREE.Texture[]>[] = [];
function stuff(n: number, deep: number, hf: H, cf: Col, ru = 1, rv = 1) {
  const hs = new Float32Array(n * n), nm = new Uint8Array(n * n * 4), cm = new Uint8Array(n * n * 4);
  const t = (d: Uint8Array<ArrayBuffer>, s: boolean) => { const x = new THREE.DataTexture(d, n, n); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(ru, rv); x.magFilter = THREE.LinearFilter; x.minFilter = THREE.LinearMipmapLinearFilter; x.generateMipmaps = true; x.anisotropy = 4; if (s) x.colorSpace = THREE.SRGBColorSpace; return x; };
  const map = t(cm, true), normalMap = t(nm, false);
  jobs.push((function* () {
    for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) hs[j * n + i] = hf((i + 0.5) / n, (j + 0.5) / n); if (j % 4 === 3) yield; }
    for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) {
      const k = j * n + i, dx = (hs[j * n + ((i + 1) % n)] - hs[j * n + ((i + n - 1) % n)]) * deep, dy = (hs[((j + 1) % n) * n + i] - hs[((j + n - 1) % n) * n + i]) * deep, L = 1 / sqrt(dx * dx + dy * dy + 1);
      nm[k * 4] = (-dx * L * 0.5 + 0.5) * 255; nm[k * 4 + 1] = (-dy * L * 0.5 + 0.5) * 255; nm[k * 4 + 2] = (L * 0.5 + 0.5) * 255; nm[k * 4 + 3] = 255;
      const c = cf((i + 0.5) / n, (j + 0.5) / n, hs[k]); cm[k * 4] = cl(c[0], 0, 255); cm[k * 4 + 1] = cl(c[1], 0, 255); cm[k * 4 + 2] = cl(c[2], 0, 255); cm[k * 4 + 3] = 255;
    } if (j % 4 === 3) yield; }
    map.needsUpdate = normalMap.needsUpdate = true; return [map, normalMap];
  })());
  return { map, normalMap };
}
const shade = (c: number, k: number) => srgb(c).map((v) => v * k);
/** one loop of knitting is a V: two slanting legs */
const knitH = (u: number, v: number, c: number, r: number) => { const x = fr(u * c) * 2, s = x < 1 ? x : 2 - x, l = fr(x), y = fr(v * r + s * 0.62); return sin(PI * l) ** 0.7 * (0.35 + 0.65 * sin(PI * y) ** 0.6); };
const beads = (() => { const d: number[][] = []; for (let i = 0; i < 95; i++) d.push([h2(i, 1), h2(i, 2), 0.004 + 0.011 * h2(i, 3) ** 3]); return d; })();
const beadH = (u: number, v: number) => { let h = 0; for (const [x, y, r] of beads) { let b = abs(v - y); if (b > 0.5) b = 1 - b; if (b > r) continue; let a = abs(u - x); if (a > 0.5) a = 1 - a; const q = (a * a + b * b) / (r * r); if (q < 1) h = max(h, sqrt(1 - q) * r * 26); } return h; };

/* ---- surfaces: a sheet of points that can be moved every frame ---- */
type P3 = (u: number, v: number, o: number[]) => void;
class Sheet {
  g = new THREE.BufferGeometry(); p: Float32Array; private o = [0, 0, 0];
  constructor(public nu: number, public nv: number, public ring: boolean, f?: P3) {
    const W = nu + 1, n = W * (nv + 1), uv = new Float32Array(n * 2), ix: number[] = []; this.p = new Float32Array(n * 3);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { uv[(j * W + i) * 2] = i / nu; uv[(j * W + i) * 2 + 1] = j / nv; if (i < nu && j < nv) { const a = j * W + i; ix.push(a, a + 1, a + W + 1, a, a + W + 1, a + W); } }
    this.g.setAttribute("position", new THREE.BufferAttribute(this.p, 3)); this.g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); this.g.setIndex(ix); if (f) this.set(f);
  }
  set(f: P3) {
    const { nu, nv, p, o } = this, W = nu + 1; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { f(i / nu, j / nv, o); p.set(o, (j * W + i) * 3); }
    this.g.attributes.position.needsUpdate = true; this.g.computeVertexNormals();
    if (this.ring) { const n = this.g.attributes.normal as THREE.BufferAttribute; for (let j = 0; j <= nv; j++) { const a = j * W, b = a + nu, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), L = 1 / (Math.hypot(x, y, z) || 1); n.setXYZ(a, x * L, y * L, z * L); n.setXYZ(b, x * L, y * L, z * L); } }
  }
}
const lathe = (pts: number[][], n = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const tube = (pts: number[][], r: number, n = 24, closed = false, s = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)), closed), n, r, s, closed);

export type Kind = "rain" | "shirt" | "jacket" | "knit" | "cardi" | "parka";
const KIND: Record<Sky, Kind | null> = { off: null, rain: "rain", storm: "rain", sun: "shirt", wind: "jacket", mist: "knit", night: "cardi", snow: "parka" };
/** slow to leave, slow to arrive: no jerk at either end */
const glide = (p: number) => p * p * p * (p * (p * 6 - 15) + 10);
/** a thing kept behind the back: the hand goes there, takes it, brings it round */
export const take = (k: number) => ({ reach: ss(0, 0.26, k) * (1 - ss(0.4, 0.74, k)), item: ss(0.24, 0.42, k), pose: ss(0.38, 1, k) });
export type Now = { since: number; t: number; dt: number; sky: Sky; on: boolean; gust: number; ax: number; ay: number; reduce: boolean };

export type Bench = { ms: number; upload: (t: THREE.Texture) => void; warm: () => Promise<unknown> };
export function makeGear(bench: Bench) {
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.frustumCulled = false; return o; };
  const std = (color: number, o: object = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide, ...o });
  const phy = (o: object) => new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, roughness: 0.8, ...o });
  const wool = (s: object, sheen: number) => phy({ ...s, roughness: 0.95, sheen: 0.32, sheenRoughness: 0.6, sheenColor: new THREE.Color(sheen), normalScale: new THREE.Vector2(1.15, 1.15) });
  const steel = std(0xc9ced4, { metalness: 1, roughness: 0.24 }), brass = std(0xb98a3c, { metalness: 1, roughness: 0.3 }), iron = std(0x4a5157, { metalness: 0.9, roughness: 0.42 });
  const woodT = stuff(128, 2, (u, v) => fbm(u, v * 0.25, 16) + 0.3 * sin(u * TAU * 5 + 3 * noise(u * 4, v * 4, 4)), (u, v, h) => shade(0x8a5630, 0.7 + 0.5 * h)), wood = phy({ ...woodT, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const caneT = stuff(64, 1.5, (u, v) => fbm(u, v * 0.2, 16), (u, v, h) => shade(0xc79a55, 0.75 + 0.45 * h)), cane = std(0xffffff, { ...caneT, roughness: 0.6 });
  const rig = new THREE.Group(); /* in the robot's own space */
  const once = <T>(f: () => T) => { let v: T | null = null; return () => (v ??= f()); };

  /* ---- umbrella: eight sewn panels pulled tight over steel ribs ---- */
  const mkBrolly = () => {
    const all = new THREE.Group(), canopy = new THREE.Group(), R0 = 2.3, TH = 1.03;
    const cloth = stuff(256, 1.4, (u, v) => 0.1 * (fr(u * 64) > 0.5 === fr(v * 64) > 0.5 ? 1 : 0) + beadH(u, v) + 0.5 * fbm(u, v, 6), (u, v, h) => { const line = v > 0.86 && v < 0.9 ? 1 : 0, k = 0.86 + 0.2 * fbm(u, v, 5); return line ? shade(0xe9dfc4, k) : shade(0x0b7046, k * (0.94 + 0.08 * min(1, h))); });
    const fab = phy({ ...cloth, roughness: 0.52, clearcoat: 0.55, clearcoatRoughness: 0.22, emissive: 0x0a3b27, emissiveIntensity: 0.18, normalScale: new THREE.Vector2(0.7, 0.7) }), hem = std(0xe4d9bd, { roughness: 0.8 });
    const at = (ph: number, b: number, a: number, out = 0) => { const s = sin(PI * a), th = TH * b * (1 - 0.055 * s * b), r = R0 * (1 - 0.055 * s * ss(0.05, 0.8, b)) + out; return [r * sin(th) * cos(ph), r * cos(th) - R0 + 0.05 * b * b * b * -1, r * sin(th) * sin(ph)]; };
    const rim: number[][] = [];
    for (let i = 0; i < 8; i++) {
      canopy.add(mesh(new Sheet(8, 12, false, (u, v, o) => { const q = at((i + u) / 8 * TAU, max(0.004, v), u); o[0] = q[0]; o[1] = q[1]; o[2] = q[2]; }).g, fab));
      for (let k = 0; k < 6; k++) rim.push(at((i + k / 6) / 8 * TAU, 1, k / 6));
      const ph = i / 8 * TAU, rib: number[][] = []; for (let k = 0; k <= 8; k++) rib.push(at(ph, 0.02 + k / 8 * 1.0, 0, -0.03)); canopy.add(mesh(tube(rib, 0.018, 16, false, 5), steel));
      canopy.add(mesh(tube([[0.05, -0.95, 0], at(0, 0.52, 0, -0.05)].map(([x, y]) => [x * cos(ph), y, x * sin(ph)]), 0.014, 2, false, 5), steel));
      const tip = at(ph, 1, 0); canopy.add(mesh(new THREE.SphereGeometry(0.042, 10, 8), steel, tip[0] * 1.012, tip[1] - 0.02, tip[2] * 1.012));
    }
    canopy.add(mesh(tube(rim, 0.02, 160, true, 5), hem), mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.12, 14), iron, 0, -0.95, 0), mesh(lathe([[0, 0.38], [0.022, 0.36], [0.03, 0.12], [0.07, 0.08], [0.16, 0.0], [0.19, -0.03]], 20), iron));
    const shaft = mesh(new THREE.CylinderGeometry(0.038, 0.038, 1, 12), steel), crook = mesh(tube([[0, 0.42, 0], [0, 0.1, 0], [0, -0.32, 0], [0.05, -0.5, 0], [0.19, -0.57, 0], [0.33, -0.5, 0], [0.37, -0.36, 0]], 0.066, 40, false, 12), wood), cap = mesh(new THREE.SphereGeometry(0.067, 12, 8), brass, 0.37, -0.36, 0), ring = mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.07, 14), brass, 0, 0.42, 0);
    const grip = new THREE.Group(); grip.add(crook, cap, ring); all.add(canopy, shaft, grip); rig.add(all); return { all, canopy, shaft, grip, tips: Array.from({ length: 8 }, (_, i) => at(i / 8 * TAU, 1, 0)) };
  };
  /* ---- visiri: a pleated palm-leaf hand fan with a sewn cloth edge ---- */
  const mkFan = () => {
    const g = new THREE.Group(), N = 30, leaf = stuff(256, 2, (u, v) => 0.6 * fbm(u, v * 0.12, 32) + 0.3 * abs(sin(u * PI * 60)), (u, v, h) => { const k = 0.72 + 0.5 * h + 0.1 * sin(v * 40), c = srgb(0xcaa050), y = ss(0.55, 0, v) * 0.35; return [c[0] * k * (1 - y * 0.4), c[1] * k, c[2] * k * (1 - y)]; });
    const m = phy({ ...leaf, roughness: 0.72, sheen: 0.25, sheenColor: new THREE.Color(0xffe2a0) }), edge = std(0xa8322a, { roughness: 0.9 }), RR = (a: number) => 0.72 * (1 + 0.05 * cos(a));
    const pt = (a: number, r: number) => { const k = r * RR(a); return [sin(a) * k, cos(a) * k * 1.06, 0.045 * r * (fr(a / TAU * N) < 0.5 ? 1 : -1) * 0.7 + 0.06 * r * r]; };
    g.add(mesh(new Sheet(N * 4, 6, true, (u, v, o) => { const q = pt(u * TAU, 0.03 + 0.97 * v); o[0] = q[0]; o[1] = q[1] + 0.95; o[2] = q[2]; }).g, m));
    const e: number[][] = []; for (let i = 0; i < 90; i++) { const q = pt(i / 90 * TAU, 1); e.push([q[0], q[1] + 0.95, 0.06]); } g.add(mesh(tube(e, 0.036, 180, true, 6), edge));
    g.add(mesh(tube([[0, 1.5, 0.05], [0, 0.95, 0.085], [0, 0.3, 0.07], [0, -0.42, 0]], 0.042, 24, false, 9), cane), mesh(tube([[0, 1.5, 0.02], [0, 0.95, 0.0], [0, 0.3, 0.02]], 0.03, 12, false, 7), cane)); for (let i = 0; i < 4; i++) { const t = mesh(new THREE.TorusGeometry(0.052, 0.014, 6, 14), edge, 0, 0.2 - i * 0.026, 0.05); t.rotation.x = PI / 2; g.add(t); } rig.add(g); return g;
  };
  /* ---- filter coffee: a steel tumbler in its davara ---- */
  const mkCup = () => {
    const g = new THREE.Group(), br = stuff(128, 0.8, (u, v) => noise(u * 2, v * 64, 64), (u, v, h) => shade(0xd4d8dc, 0.9 + 0.15 * h)), m = std(0xffffff, { ...br, metalness: 1, roughness: 0.27 });
    const foam = stuff(128, 1.5, (u, v) => fbm(u, v, 12) + 0.6 * beadH(u, v), (u, v, h) => { const k = ss(0.35, 0.75, fbm(u, v, 6)); return [mix(120, 214, k), mix(72, 168, k), mix(38, 118, k)].map((c) => c * (0.9 + 0.15 * h)); });
    g.add(mesh(lathe([[0, -0.3], [0.19, -0.3], [0.2, -0.28], [0.24, 0.24], [0.29, 0.29], [0.3, 0.305], [0.285, 0.31], [0.225, 0.25], [0.2, 0.0]], 44), m), mesh(new THREE.CircleGeometry(0.222, 32).rotateX(-PI / 2), std(0xffffff, { ...foam, roughness: 0.55 }), 0, 0.19, 0));
    g.add(mesh(lathe([[0, -0.38], [0.24, -0.38], [0.31, -0.34], [0.35, -0.2], [0.36, -0.1], [0.43, -0.075], [0.435, -0.06], [0.35, -0.08], [0.33, -0.2], [0.29, -0.32]], 44), m)); rig.add(g); return g;
  };
  /* ---- a hurricane lantern ---- */
  const flameM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } }, vertexShader: "varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: "varying vec2 u; uniform float t; void main(){ float y=u.y, x=(u.x-0.5)*2.0+sin(y*5.0-t*7.0)*0.10*y+sin(y*9.0-t*13.0)*0.05*y; float w=0.62*sqrt(max(0.0,y+0.03))*pow(max(0.0,1.0-y),0.7)*1.55; float d=smoothstep(w,w*0.25,abs(x)); vec3 c=mix(vec3(1.0,0.45,0.08),vec3(1.0,0.9,0.55),d*(1.0-y*0.6)); c=mix(vec3(0.2,0.35,1.0),c,smoothstep(0.0,0.16,y)); gl_FragColor=vec4(c*1.25,d); }" });
  const mkLamp = () => {
    const g = new THREE.Group(), red = phy({ color: 0x8f2b1c, metalness: 0.55, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 }), glass = phy({ color: 0xfff1d0, transparent: true, opacity: 0.16, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false, emissive: 0xffa53c, emissiveIntensity: 0.55 });
    g.add(mesh(tube([[-0.36, -0.52, 0], [-0.33, -0.2, 0], [0, 0.0, 0], [0.33, -0.2, 0], [0.36, -0.52, 0]], 0.017, 30, false, 6), steel));
    g.add(mesh(lathe([[0, -1.36], [0.33, -1.36], [0.37, -1.33], [0.37, -1.2], [0.3, -1.14], [0.17, -1.12], [0.17, -1.05], [0.21, -1.04], [0.21, -1.0], [0.1, -0.98], [0.06, -0.94]], 40), red), mesh(lathe([[0, -0.18], [0.09, -0.19], [0.11, -0.24], [0.2, -0.28], [0.21, -0.33], [0.13, -0.35], [0.13, -0.42], [0.24, -0.46], [0.24, -0.5]], 40), red), mesh(lathe([[0.17, -1.02], [0.27, -0.88], [0.285, -0.76], [0.24, -0.62], [0.17, -0.5]], 40), glass));
    for (const s of [-1, 1]) g.add(mesh(tube([[s * 0.33, -1.25, 0], [s * 0.41, -1.05, 0], [s * 0.4, -0.7, 0], [s * 0.34, -0.42, 0], [s * 0.16, -0.31, 0]], 0.03, 24, false, 8), red));
    for (const y of [-0.9, -0.66]) { const r = mesh(new THREE.TorusGeometry(0.295, 0.011, 6, 40), steel, 0, y, 0); r.rotation.x = PI / 2; g.add(r); } const flame = mesh(new THREE.PlaneGeometry(0.2, 0.34), flameM, 0, -0.78, 0); flame.renderOrder = 3; g.add(flame); rig.add(g); return { g, flame };
  };

  /* ---- for the head ---- */
  const mkShades = () => {
    const g = new THREE.Group(), fm = phy({ color: 0x0c0705, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 }), lens = phy({ color: 0x0a1216, metalness: 0.75, roughness: 0.06, transparent: true, opacity: 0.93, clearcoat: 1, clearcoatRoughness: 0.02 });
    const rr = (k: number) => { const s = new THREE.Shape(), n = 40; for (let i = 0; i <= n; i++) { const a = i / n * TAU, c = cos(a), d = sin(a), x = Math.sign(c) * abs(c) ** 0.62 * 0.43 * k, y = Math.sign(d) * abs(d) ** 0.62 * 0.33 * k * (1 + 0.07 * c); if (i) s.lineTo(x, y); else s.moveTo(x, y); } return s; };
    for (const s of [-1, 1]) { const one = new THREE.Group(), f = rr(1.05); f.holes.push(rr(0.94)); one.add(mesh(new THREE.ExtrudeGeometry(f, { depth: 0.04, bevelEnabled: true, bevelSize: 0.016, bevelThickness: 0.022, bevelSegments: 4, curveSegments: 10 }), fm), mesh(new Sheet(16, 12, false, (u, v, o) => { const a = u * TAU, r = v, c = cos(a), d = sin(a); o[0] = Math.sign(c) * abs(c) ** 0.62 * 0.42 * r; o[1] = Math.sign(d) * abs(d) ** 0.62 * 0.32 * r * (1 + 0.07 * c); o[2] = 0.05 + 0.07 * (1 - r * r); }).g, lens)); one.scale.x = s; one.position.set(s * 0.53, -0.14, 1.17); one.rotation.y = s * 0.3; g.add(one, mesh(tube([[s * 0.96, 0.03, 1.02], [s * 1.12, 0.03, 0.7], [s * 1.2, 0.0, 0.2]], 0.04, 14, false, 8), fm)); }
    g.add(mesh(tube([[-0.13, -0.05, 1.29], [0, 0.01, 1.33], [0.13, -0.05, 1.29]], 0.042, 12, false, 8), fm)); return g;
  };
  const mkHat = () => {
    const g = new THREE.Group(), straw = stuff(256, 1.5, (u, v) => { const r = v * 26, k = floor(r), f = fr(r); return sin(PI * f) ** 0.6 * (0.45 + 0.55 * abs(sin(PI * (u * 96 + (k % 2 ? f : -f) * 0.8 + k * 0.5)))); }, (u, v, h) => { const k = 0.55 + 0.5 * h + 0.18 * (noise(u * 96, v * 26, 96) - 0.5), a = srgb(0xd0a558); return [a[0] * k, a[1] * k, a[2] * k * 0.96]; }), m = phy({ ...straw, roughness: 0.78, sheen: 0.3, sheenColor: new THREE.Color(0xffe9b8) });
    const prof = [[0.02, 1.36], [0.34, 1.35], [0.66, 1.27], [0.88, 1.08], [0.97, 0.86], [1.0, 0.7], [1.06, 0.63], [1.2, 0.6], [1.4, 0.57], [1.58, 0.55], [1.72, 0.56]], P = (v: number) => { const x = v * (prof.length - 1), i = min(prof.length - 2, floor(x)), f = x - i, a = prof[max(0, i - 1)], b = prof[i], c = prof[i + 1], d = prof[min(prof.length - 1, i + 2)]; return [0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)); };
    const at = (u: number, v: number) => { const [r, y] = P(v), a = u * TAU, br = ss(0.6, 1, v); return [cos(a) * r * 1.03, y + br * (0.075 * sin(a * 2 + 0.7) + 0.035 * sin(a * 5 + 1.3)) - (1 - ss(0, 0.4, v)) * 0.1 * exp(-((cos(a) * r) ** 2) * 14), sin(a) * r * 0.99]; };
    g.add(mesh(new Sheet(96, 40, true, (u, v, o) => { const q = at(u, v); o[0] = q[0]; o[1] = q[1]; o[2] = q[2]; }).g, m)); const e: number[][] = []; for (let i = 0; i < 60; i++) e.push(at(i / 60, 1)); g.add(mesh(tube(e, 0.03, 160, true, 6), std(0xcaa15c, { roughness: 0.85 })));
    const rib = stuff(64, 1.2, (u, v) => abs(sin(v * PI * 20)), (u, v, h) => shade(v > 0.42 && v < 0.58 ? 0xe9dcc0 : 0x1f3f66, 0.8 + 0.25 * h)); g.add(mesh(new Sheet(64, 4, true, (u, v, o) => { const a = u * TAU, r = mix(1.03, 0.995, v) + 0.012 * sin(PI * v); o[0] = cos(a) * r * 1.03; o[1] = mix(0.67, 0.9, v); o[2] = sin(a) * r; }).g, std(0xffffff, { ...rib, roughness: 0.65 }))); g.position.set(0, 0.02, -0.06); g.rotation.x = -0.09; const w = new THREE.Group(); w.add(g); return w;
  };
  const yarn = (c: number, c2: number | null, cols: number, rows: number, n = 256) => stuff(n, 3.2, (u, v) => knitH(u, v, cols, rows) + 0.12 * noise(u * 128, v * 128, 128), (u, v, h) => { const q = c2 != null && fr(v * 2) > 0.72 ? c2 : c, k = 0.5 + 0.55 * h + 0.16 * (noise(u * 64, v * 64, 64) - 0.5); return shade(q, k); });
  const fluff = (n: number, r: number, l: number, c: number) => { const pos = new Float32Array(n * 9), nor = new Float32Array(n * 9), col = new Float32Array(n * 9), a = new THREE.Vector3(), s = new THREE.Vector3(), t = new THREE.Vector3(), q = new THREE.Color(); for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, k = i * 2.39996, e = sqrt(1 - y * y); a.set(cos(k) * e, y, sin(k) * e); s.set(h2(i, 5) - 0.5, h2(i, 6) - 0.5, h2(i, 7) - 0.5).cross(a).normalize().multiplyScalar(0.017); const L = r + l * (0.55 + 0.45 * h2(i, 8)); t.copy(a).multiplyScalar(L).add(new THREE.Vector3(h2(i, 9) - 0.5, h2(i, 10) - 0.75, h2(i, 11) - 0.5).multiplyScalar(l * 0.55)); const b = a.clone().multiplyScalar(r * 0.7); pos.set([b.x - s.x, b.y - s.y, b.z - s.z, b.x + s.x, b.y + s.y, b.z + s.z, t.x, t.y, t.z], i * 9); for (let j = 0; j < 3; j++) { nor.set([a.x, a.y, a.z], i * 9 + j * 3); q.set(c).multiplyScalar(j === 2 ? 1.05 : 0.5); col.set([q.r, q.g, q.b], i * 9 + j * 3); } } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); return g; };
  const furM = std(0xffffff, { vertexColors: true, roughness: 1 });
  const ruff = (n: number, R0: number, r: number, l: number) => { const g = fluff(n, r, l, 0xe9dfc8), p = g.attributes.position as THREE.BufferAttribute, nn = g.attributes.normal as THREE.BufferAttribute; for (let i = 0; i < n; i++) { const a = i * 2.39996 * 7.13, c = cos(a), s = sin(a); for (let j = 0; j < 3; j++) { const k = i * 3 + j, x = p.getX(k), y = p.getY(k), z = p.getZ(k), q = nn.getX(k), w = nn.getZ(k); p.setXYZ(k, c * (R0 + x) - s * z, y, s * (R0 + x) + c * z); nn.setXYZ(k, c * q - s * w, nn.getY(k), s * q + c * w); } } return g; };
  const snowM = phy({ color: 0xf4f9ff, roughness: 0.95, sheen: 0.6, sheenColor: new THREE.Color(0xcfe4ff), emissive: 0x8fb2dd, emissiveIntensity: 0.14 });
  /** a soft heap: thick in the middle, gone at a ragged edge */
  const heap = (rx: number, rz: number, h: number, seed: number) => mesh(new Sheet(36, 9, true, (u, v, o) => { const a = u * TAU, e = 1 + 0.16 * sin(a * 3 + seed) + 0.1 * sin(a * 7 + seed * 3), q = v; o[0] = cos(a) * rx * q * e; o[2] = sin(a) * rz * q * e; o[1] = h * sqrt(max(0, 1 - q * q)) * (1 + 0.14 * sin(o[0] * 13 + seed) * cos(o[2] * 11)) - q * q * h * 0.35; }).g, snowM);
  const mkSnow = () => { const top = new THREE.Group(), s = [0, 1].map(() => new THREE.Group()), a = heap(0.62, 0.6, 0.2, 1), b = heap(0.17, 0.17, 0.1, 4), rim = [0.9, 2.2, 3.9, 5.4].map((t, i) => { const h = heap(0.3, 0.1, 0.07, i); h.position.set(cos(t) * 1.13, 0.86, sin(t) * 1.12); h.rotation.y = -t + PI / 2; return h; }); a.position.set(0, 1.42, -0.14); b.position.set(0, 1.93, -0.16); top.add(a, b, ...rim); s.forEach((g, i) => { const h = heap(0.24, 0.25, 0.1, 7 + i); g.add(h); rig.add(g); }); return { top, s }; };
  const woolA = once(() => { const s = yarn(0xa93f0c, null, 16, 20); return s; });
  const mkCap = () => {
    const g = new THREE.Group(), t = woolA(), top = { map: t.map.clone(), normalMap: t.normalMap.clone() }, cuff = { map: t.map.clone(), normalMap: t.normalMap.clone() }; for (const x of [top.map, top.normalMap]) x.repeat.set(5, 1.6); for (const x of [cuff.map, cuff.normalMap]) x.repeat.set(6, 0.5);
    const RIB = 34, m = wool(top, 0xffb27a), mc = wool(cuff, 0xffb27a);
    const dome = new Sheet(RIB * 4, 16, true, (u, v, o) => { const a = u * TAU, th = 0.03 + v * 1.13, r = 1.17 * (1 + 0.02 * abs(sin(a * RIB / 2)) * ss(0, 0.3, v)), f = 0.03 * sin(a * 3 + v * 6) * (1 - v); o[0] = r * sin(th) * cos(a) * 1.03; o[1] = r * cos(th) * 1.24 + 0.1 + f; o[2] = r * sin(th) * sin(a) * 1.02 - (1 - v) * 0.12; });
    const roll = new Sheet(RIB * 4, 14, true, (u, v, o) => { const a = u * TAU, b = v * TAU, k = 0.022 * abs(sin(a * RIB / 2)), rr = 1.08 + (0.09 + k) * cos(b), y = 0.19 * Math.sign(sin(b)) * abs(sin(b)) ** 0.7; o[0] = rr * cos(a) * 1.02; o[1] = 0.66 + y * 1.15 + 0.018 * sin(a * 4 + 1); o[2] = rr * sin(a) * 1.01; });
    const pom = new THREE.Group(); pom.add(mesh(new THREE.SphereGeometry(0.2, 14, 10), std(0x8d7c60, { roughness: 1 })), mesh(fluff(2600, 0.2, 0.15, 0xe2d2ae), std(0xffffff, { vertexColors: true, roughness: 1 }))); pom.position.set(0, 1.66, -0.12); g.add(mesh(dome.g, m), mesh(roll.g, mc), pom); g.position.z = -0.06; const w = new THREE.Group(); w.add(g); return { w, pom };
  };

  /* ---- the scarf hangs, swings and streams: two strips of points with weight ---- */
  const SEG = 11;
  const mkScarf = () => {
    const t = yarn(0xa93f0c, 0xeadbb8, 16, 24), neckT = { map: woolA().map.clone(), normalMap: woolA().normalMap.clone() }; for (const x of [neckT.map, neckT.normalMap]) x.repeat.set(5, 0.9); for (const x of [t.map, t.normalMap]) x.repeat.set(0.9, 2.2);
    const m = wool(t, 0xffb27a), mn = wool(neckT, 0xffb27a), neck = new THREE.Group();
    const wrap = (y: number, r: number, k: number, tilt: number, ph: number) => { const s = mesh(new Sheet(72, 14, true, (u, v, o) => { const a = u * TAU, b = v * TAU, f = 1 + 0.13 * sin(a * 7 + ph) * sin(b + 1) + 0.07 * sin(a * 13 + ph * 2), rr = r + k * f * cos(b) * 0.85; o[0] = rr * cos(a) * 1.12; o[1] = y + k * f * sin(b) + 0.03 * sin(a * 2 + ph); o[2] = rr * sin(a) * 1.02; }).g, mn); s.rotation.z = tilt; return s; };
    neck.add(wrap(0.1, 0.57, 0.17, 0.07, 0.3), wrap(-0.08, 0.63, 0.18, -0.08, 2.1)); { const k = mesh(new THREE.SphereGeometry(0.21, 24, 16), mn, 0.34, -0.1, 0.68); k.scale.set(1, 0.9, 0.7); neck.add(k); }
    const strip = (len: number, off: number) => { const sheet = new Sheet(12, SEG - 1, true), o = mesh(sheet.g, m), fr0 = new THREE.Group(), fm = std(0xa93f0c, { roughness: 1 }), fm2 = std(0xeadbb8, { roughness: 1 }); for (let i = 0; i < 9; i++) fr0.add(mesh(tube([[-0.2 + i * 0.05, 0.02, 0], [-0.205 + i * 0.051 + 0.012 * sin(i * 3), -0.1, 0.012 * cos(i * 5)], [-0.21 + i * 0.0525, -0.21 - 0.02 * h2(i, 3), 0]], 0.0165, 5, false, 5), i % 2 ? fm : fm2)); rig.add(o, fr0); const p: THREE.Vector3[] = [], q: THREE.Vector3[] = []; for (let i = 0; i < SEG; i++) { p.push(new THREE.Vector3(0, -i * 0.1, 0)); q.push(p[i].clone()); } return { sheet, o, fr0, p, q, len: len / (SEG - 1), off, fresh: true }; };
    return { neck, tails: [strip(1.45, 0), strip(1.05, 1)] };
  };

  /* ---- clothes: a body cut from the neck to the hem, sleeves that follow the arm and crease at the elbow ---- */
  type Cut = { len: number; hem: number; slim: number; sleeve: number; sr: number; m: THREE.Material; ms?: THREE.Material; trim: THREE.Material; collar: "roll" | "camp" | "stand" | "shawl"; flap: number; under: number };
  const cuts: Partial<Record<Kind, Cut>> = {};
  const rep = (s: { map: THREE.Texture; normalMap: THREE.Texture }, u: number, v: number) => { const o = { map: s.map.clone(), normalMap: s.normalMap.clone() }; o.map.repeat.set(u, v); o.normalMap.repeat.set(u, v); return o; };
  function cut(k: Kind): Cut {
    if (cuts[k]) return cuts[k]!; let c: Cut;
    if (k === "rain") { const s = stuff(256, 1.9, (u, v) => { const n = fbm(u, v, 5); return 0.9 * (1 - abs(2 * n - 1)) ** 3 + 0.5 * fbm(u, v, 3) + 0.8 * beadH(u, v); }, (u, v, h) => shade(0xe08e00, 0.86 + 0.12 * min(1, h))), p = { roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.12 }; c = { len: -0.36, hem: 0.17, slim: 1, sleeve: 0.93, sr: 1.04, m: phy({ ...rep(s, 2, 1), ...p }), ms: phy({ ...rep(s, 1, 1), ...p }), trim: phy({ color: 0xb87400, ...p }), collar: "roll", flap: 0.012, under: 0 }; }
    else if (k === "shirt") {
      const leaf = (u: number, v: number) => { let a = 0; for (let i = 0; i < 9; i++) { let x = u - h2(i, 21), y = v - h2(i, 22); x -= Math.round(x); y -= Math.round(y); const r = h2(i, 23) * TAU, X = x * cos(r) + y * sin(r), Y = -x * sin(r) + y * cos(r); if (abs(Y) < 0.16) { const w = 0.062 * (1 - (Y / 0.16) ** 2) * (0.45 + 0.55 * abs(sin(Y * 95 + abs(X) * 70))); if (abs(X) < w && abs(X) > 0.003) a = 1 + (i % 3); } } return a; };
      const s = stuff(256, 1.0, (u, v) => 0.3 * (fr(u * 90) > 0.5 === fr(v * 90) > 0.5 ? 1 : 0) + 0.9 * fbm(u, v, 4), (u, v, h) => { const l = leaf(u, v), k = 0.9 + 0.12 * h; return shade(l === 1 ? 0x0f6b5c : l === 2 ? 0xc9532a : l === 3 ? 0x3f7f38 : 0xd2c29a, k); }); c = { len: -0.06, hem: 0.07, slim: 1, sleeve: 0.47, sr: 1.16, m: phy({ ...rep(s, 2, 1), roughness: 0.92 }), ms: phy({ ...rep(s, 1, 0.6), roughness: 0.92 }), trim: std(0xd6c8a6, { roughness: 0.9 }), collar: "camp", flap: 0.02, under: 0 };
    } else if (k === "jacket") { const s = stuff(256, 1.6, (u, v) => { const n = fbm(u, v, 7); return 1.1 * (1 - abs(2 * n - 1)) ** 2 + 0.06 * (fr(u * 128) > 0.5 === fr(v * 128) > 0.5 ? 1 : 0); }, (u, v, h) => shade(v > 0.62 ? 0xc44a12 : v > 0.585 ? 0xd9ceb4 : 0x0c4f66, 0.9 + 0.14 * h)), s2 = stuff(256, 2.6, (u, v) => { const n = fbm(u, v, 5); return 1.1 * (1 - abs(2 * n - 1)) ** 2; }, (u, v, h) => shade(0x0c4f66, 0.9 + 0.14 * h)), p = { roughness: 0.58, clearcoat: 0.12, clearcoatRoughness: 0.5 }; c = { len: -0.1, hem: 0.05, slim: 1.02, sleeve: 0.95, sr: 1.08, m: phy({ ...rep(s, 1, 1), ...p }), ms: phy({ ...rep(s2, 1, 1.4), ...p }), trim: std(0x0a3646, { roughness: 0.85 }), collar: "stand", flap: 0.05, under: 0 }; }
    else if (k === "parka") { const f = (n: number) => stuff(256, 2.4, (u, v) => { const q = fbm(u, v, 6), y = fr(v * n); return 0.9 * (1 - abs(2 * q - 1)) ** 2 + 0.8 * exp(-((min(y, 1 - y)) ** 2) * 900) * (0.5 + 0.5 * sin(u * TAU * 40)); }, (u, v, h) => { const y = fr(v * n), k = min(y, 1 - y); return shade(0x2f6592, 0.62 + 0.34 * ss(0, 0.2, k) + 0.08 * h); }), p = { roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4 }; c = { len: -0.24, hem: 0.05, slim: 1.05, sleeve: 0.93, sr: 1.24, m: phy({ ...rep(f(1), 2, 7), ...p }), ms: phy({ ...rep(f(1), 1, 6), ...p }), trim: std(0x1d4263, { roughness: 0.7 }), collar: "stand", flap: 0.006, under: 0 }; }
    else { const nk = k === "knit", base = nk ? 0xcdbb93 : 0x5e1526, X = (u: number) => fr(u * 2) - 0.5; const s = stuff(256, 2.6, (u, v) => { const x = X(u), a = v * TAU * 3, s1 = sin(a) * 0.13, g = (d: number) => exp(-d * d * 190); const cab = nk ? 1.7 * max(g(x - s1) * (0.75 + 0.25 * cos(a)), g(x + s1) * (0.75 - 0.25 * cos(a))) + 0.5 * exp(-((abs(x) - 0.3) ** 2) * 1400) : 0.35 * sin(u * TAU * 24) ** 2; return cab + 0.5 * knitH(u, v, 44, 48); }, (u, v, h) => shade(base, 0.62 + 0.27 * h + 0.12 * (noise(u * 128, v * 128, 128) - 0.5))); const sh = nk ? 0xfff3d8 : 0xd98a9a; c = { len: nk ? -0.12 : -0.2, hem: 0.03, slim: 1.045, sleeve: 0.92, sr: 1.16, m: wool(rep(s, 3, 1.2), sh), ms: wool(rep(s, 1, 1.1), sh), trim: wool(rep(yarn(base, null, 16, 20), 6, 0.5), sh), collar: nk ? "roll" : "shawl", flap: 0.008, under: 0 }; }
    return (cuts[k] = c);
  }
  const blank = std(0xffffff), coat = new THREE.Group();
  const layer = () => { const body = new Sheet(44, 26, true), arm = [new Sheet(14, 30, true), new Sheet(14, 30, true)], hem = new Sheet(44, 5, true), collar = new Sheet(44, 9, true), cuff = [new Sheet(14, 5, true), new Sheet(14, 5, true)], bodyM = mesh(body.g, blank), hemM = mesh(hem.g, blank), collarM = mesh(collar.g, blank), armM = arm.map((a) => mesh(a.g, blank)), cuffM = cuff.map((a) => mesh(a.g, blank)); coat.add(bodyM, hemM, collarM); rig.add(...armM, ...cuffM); return { body, arm, hem, collar, cuff, bodyM, hemM, collarM, armM, cuffM, all: [bodyM, hemM, collarM, ...armM, ...cuffM] }; };
  type Layer = ReturnType<typeof layer>; const worn = layer(), over = layer();
  const PR = [[1.09, 0.4, 0.37], [1.02, 0.49, 0.44], [0.93, 0.575, 0.515], [0.78, 0.65, 0.58], [0.6, 0.69, 0.615], [0.4, 0.705, 0.63], [0.2, 0.7, 0.625], [0.0, 0.695, 0.62], [-0.2, 0.72, 0.64], [-0.4, 0.74, 0.66]];
  const prof = (y: number) => { let i = 0; while (i < PR.length - 2 && PR[i + 1][0] > y) i++; const a = PR[i], b = PR[i + 1], k = cl((a[0] - y) / (a[0] - b[0])); return [mix(a[1], b[1], k), mix(a[2], b[2], k)]; };
  /* small things sewn on the front, one set a garment */
  const front: Partial<Record<Kind, THREE.Group>> = {};
  const onBody = (c: Cut, th: number, y: number, out: number) => { const [a, b] = prof(y), f = c.slim * (1 + c.hem * ss(0.2, -0.4, y)); return [sin(th) * (a * f + out), y, cos(th) * (b * f + out)]; };
  const patch = (c: Cut, t0: number, t1: number, y0: number, y1: number, out: number, m: THREE.Material) => mesh(new Sheet(10, 8, false, (u, v, o) => { const e = min(1, min(u, 1 - u, v, 1 - v) * 9) ** 0.5, q = onBody(c, mix(t0, t1, u), mix(y0, y1, v), 0.004 + out * e); o[0] = q[0]; o[1] = q[1]; o[2] = q[2]; }).g, m);
  function trims(k: Kind) {
    if (front[k]) return front[k]!; const g = new THREE.Group(), c = cut(k); front[k] = g; coat.add(g); const line = (y0: number, y1: number, th: number, out: number, r: number, m: THREE.Material) => { const p: number[][] = []; for (let i = 0; i <= 10; i++) p.push(onBody(c, th, mix(y0, y1, i / 10), out)); g.add(mesh(tube(p, r, 30, false, 6), m)); };
    const btn = (y: number, m: THREE.Material, r: number) => { const q = onBody(c, 0.0, y, 0.04), b = mesh(lathe([[0, 0.02], [r * 0.6, 0.016], [r, 0.022], [r, 0], [0, 0]], 20), m, q[0], q[1], q[2]); b.rotation.x = PI / 2; g.add(b); };
    if (k === "rain") { g.add(patch(c, -0.13, 0.13, -0.35, 1.0, 0.03, c.m)); for (const y of [0.84, 0.5, 0.16]) { const q = onBody(c, 0, y, 0.075), t = mesh(new THREE.CapsuleGeometry(0.036, 0.13, 4, 10), wood, q[0], q[1], q[2]); t.rotation.z = PI / 2; g.add(t); for (const s of [-1, 1]) { const e: number[][] = []; for (let i = 0; i <= 6; i++) e.push(onBody(c, s * mix(0.02, 0.27, i / 6), y + 0.016 * sin(i / 6 * PI), 0.05)); g.add(mesh(tube(e, 0.013, 14, false, 5), std(0x4a3420, { roughness: 1 }))); } } for (const s of [-1, 1]) g.add(patch(c, s * 0.42, s * 0.88, -0.14, 0.1, 0.022, c.m), patch(c, s * 0.4, s * 0.9, 0.06, 0.16, 0.045, c.trim)); }
    if (k === "shirt") { g.add(patch(c, -0.07, 0.07, -0.05, 0.86, 0.014, c.trim)); for (const y of [0.7, 0.46, 0.22, 0.0]) btn(y, phy({ color: 0xc9a27a, roughness: 0.3, clearcoat: 0.8 }), 0.032); g.add(patch(c, 0.42, 0.78, 0.52, 0.76, 0.014, c.m)); }
    if (k === "jacket") { line(-0.08, 1.02, 0, 0.02, 0.02, steel); const q = onBody(c, 0, 0.93, 0.05); g.add(mesh(new THREE.CapsuleGeometry(0.018, 0.1, 3, 8), steel, q[0], q[1] - 0.06, q[2])); for (const s of [-1, 1]) line(0.02, 0.24, s * 0.7, 0.012, 0.011, steel); }
    if (k === "parka") { line(-0.2, 0.98, 0, 0.055, 0.02, brass); const q = onBody(c, 0, 0.86, 0.09); g.add(mesh(new THREE.CapsuleGeometry(0.02, 0.1, 3, 8), brass, q[0], q[1], q[2])); for (const s of [-1, 1]) g.add(patch(c, s * 0.46, s * 0.92, -0.12, 0.13, 0.05, c.m)); }
    if (k === "cardi") { g.add(patch(c, -0.1, 0.1, -0.18, 0.62, 0.035, c.trim)); for (const y of [0.42, 0.2, -0.02]) btn(y, brass, 0.045); for (const s of [-1, 1]) g.add(patch(c, s * 0.42, s * 0.85, -0.1, 0.14, 0.025, c.ms!)); }
    /* a piece is drawn on from its top edge as the cloth comes down; a button simply closes */
    g.children.forEach((o) => { const m = o as THREE.Mesh; m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox!; o.userData = o.position.lengthSq() > 0.01 ? { y: o.position.y } : { a: b.max.y, b: b.min.y }; });
    return g;
  }
  /* boots and mittens */
  const mkBoot = (snow: boolean) => { const m = snow ? phy({ color: 0x7a4a28, roughness: 0.62, clearcoat: 0.15 }) : phy({ color: 0x17694a, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }), sole = std(0xd9cfae, { roughness: 0.9 }), g = new THREE.Group(); g.add(mesh(new Sheet(32, 22, true, (u, v, o) => { const a = u * TAU, s = sin(a), c = cos(a), top = ss(0.42, 0.72, v), y = v < 0.42 ? -0.28 + 0.3 * sin(v / 0.42 * PI / 2) : 0.02 + (v - 0.42) / 0.58 * 0.36, rb = v < 0.42 ? cos(v / 0.42 * PI / 2 * 0.72) : cos(PI / 2 * 0.72), rx = mix(mix(0.27, 0.4, cl(rb)), 0.345, top), zf = mix(mix(0.3, 0.54, cl((rb - 0.42) / 0.58)), 0.345, top), z0 = mix(0.09, 0, top), cr = 0.007 * sin(v * 46) * top * ss(1, 0.8, v); o[0] = c * (rx + cr); o[1] = y; o[2] = z0 * (1 - top) + s * (s > 0 ? zf + cr : mix(0.4, 0.345, top) + cr); }).g, m)); const e = mesh(new THREE.TorusGeometry(0.348, 0.026, 8, 36), m, 0, 0.37, 0); e.rotation.x = PI / 2; const so = mesh(new THREE.CylinderGeometry(1, 0.98, 0.075, 40), sole, 0, -0.295, 0.13); so.scale.set(0.425, 1, 0.53); g.add(e, so); if (snow) { const w = mesh(ruff(620, 0.345, 0.07, 0.11), furM); w.position.y = 0.36; g.add(w); } return g; };
  const mkMitt = (s: number) => { const t = woolA(), y = { map: t.map.clone(), normalMap: t.normalMap.clone() }; for (const x of [y.map, y.normalMap]) x.repeat.set(2, 1.4); const m = wool(y, 0xffb27a), g = new THREE.Group(); g.add(mesh(new Sheet(24, 18, true, (u, v, o) => { const a = u * TAU, k = v < 0.22 ? 0.2 + 0.02 * abs(sin(a * 8)) : 0.2 + 0.055 * sin((v - 0.22) / 0.78 * PI * 0.62), e = v > 0.62 ? sqrt(max(0, 1 - ((v - 0.62) / 0.38) ** 2)) : 1; o[0] = cos(a) * k * e * 0.82; o[1] = 0.06 - v * 0.62; o[2] = sin(a) * k * e * 1.12; }).g, m)); const th = mesh(new THREE.CapsuleGeometry(0.075, 0.13, 6, 14), m, s * -0.05, -0.26, 0.24); th.rotation.x = -0.55; g.add(th); return g; };

  /* ---- made the first time a weather needs them ---- */
  const get = { brolly: once(mkBrolly), fan: once(mkFan), cup: once(mkCup), lamp: once(mkLamp), shades: once(mkShades), hat: once(mkHat), cap: once(mkCap), scarf: once(mkScarf), boots: once(() => [mkBoot(false), mkBoot(false)]), fur: once(() => [mkBoot(true), mkBoot(true)]), ruff: once(() => { const m = mesh(ruff(2600, 0.6, 0.1, 0.17), furM); m.scale.set(1.08, 1, 0.98); m.position.y = 1.07; return m; }), snow: once(mkSnow), mitts: once(() => [mkMitt(1), mkMitt(-1)]) };
  type Made = { [K in keyof typeof get]?: ReturnType<(typeof get)[K]> }; const made: Made = {};
  const need = <K extends keyof typeof get>(k: K) => { if (!made[k]) { (made as Record<string, unknown>)[k] = get[k](); fit(); } return made[k] as ReturnType<(typeof get)[K]>; };
  const K = { brolly: 0, fan: 0, cup: 0, lamp: 0, shades: 0, hat: 0, cap: 0, scarf: 0, boots: 0, fur: 0, ruff: 0, mitts: 0, coat: 0, over: 0 }, P = { ...K };
  /* when each thing goes on after the weather turns, when it comes off, and how long the move takes */
  type Key = keyof typeof K; const HANDS: Key[] = ["brolly", "fan", "cup", "lamp"];
  const ON: Record<Key, number> = { coat: 0.35, over: 0.35, boots: 1.35, fur: 1.5, brolly: 1.05, scarf: 1.7, ruff: 1.35, cap: 1.95, hat: 1.5, mitts: 2.7, shades: 2.6, fan: 2.7, cup: 3.3, lamp: 1.5 }, OFF: Record<Key, number> = { coat: 0.45, over: 0.45, boots: 0.5, fur: 0.5, brolly: 0, scarf: 0.4, ruff: 0.1, cap: 0.25, hat: 0.35, mitts: 0.1, shades: 0, fan: 0, cup: 0, lamp: 0 };
  const LONG: Record<Key, number> = { coat: 1.5, over: 1.6, boots: 1.1, fur: 1.1, brolly: 1.7, scarf: 1.2, ruff: 0.8, cap: 1.15, hat: 1.15, mitts: 0.95, shades: 0.7, fan: 1.35, cup: 1.35, lamp: 1.35 };
  let kind: Kind | null = null, next: Kind | null = null, white = 0;
  let find: (n: string) => THREE.Object3D | undefined = () => undefined, inner: THREE.Object3D | null = null;
  let under: THREE.Object3D[] = [], shoes: THREE.Object3D[] = [], hands: THREE.Object3D[] = [], veil: THREE.Material[] = [], crown: THREE.Object3D[] = [], mast: THREE.Object3D[] = [];
  /** put everything on the bones of the outfit it wears now */
  function fit() { find("Torso")?.add(coat); const h = find("Head"); for (const o of [made.shades, made.hat, made.cap?.w, made.snow?.top]) if (o) h?.add(o); if (made.ruff) coat.add(made.ruff); if (made.scarf) find("Neck")?.add(made.scarf.neck); ["L", "R"].forEach((s, i) => { if (made.boots) find("Foot_" + s)?.add(made.boots[i]); if (made.fur) find("Foot_" + s)?.add(made.fur[i]); if (made.mitts) find("Hand_" + s)?.add(made.mitts[i]); }); }
  function dress(f: typeof find, into: THREE.Object3D) {
    show(true, true, true, true, true); for (const o of mast) o.scale.y = 1; find = f; inner = into; into.add(rig); under = []; shoes = []; hands = []; crown = []; mast = [];
    const root = f("Madz") || into; root.traverse((o) => { const n = o.name; for (let p = o.parent, d = 0; p && d < 4; p = p.parent, d++) if (/^(Torso|Shoulder_[LR]|Elbow_[LR]|Elbow_[LR]_half)$/.test(p.name) && d === 0 && (o as THREE.Mesh).isMesh && !/Joint_black|Satin_black/.test(n)) under.push(o); if (/^(Suit|Hero_suit|Sleeve_[LR]|Shoulder_seam_[LR]|Sleeve_stripe_[LR]|Sleeve_lining|Cuff|Cape_|Cloth_|Shoulder_[LR]_half$|Socket)/.test(n) || (o.parent === f("Torso") && (o as THREE.Mesh).isMesh !== true && /suit|coat|jacket|shirt|apron|dress|top/i.test(n))) under.push(o); if (/^(Shoe(_2)?|Boot_(shaft|trim).*)$/.test(n)) shoes.push(o); if (/^HandShape_[LR]$/.test(n)) hands.push(o); if (n === "Antenna") mast.push(o); if (/^(Goggle.*|Strap.*|Chef_hat|Cap)$/i.test(n)) crown.push(o); });
    veil = []; const seen = new Map<THREE.Material, THREE.Material>(); root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !/^(Cape_|Cloth_)/.test(o.name) || Array.isArray(m.material)) return; let c = seen.get(m.material); if (!c) { c = m.material.clone(); seen.set(m.material, c); veil.push(c); } m.material = c; });
    if (made.scarf) made.scarf.tails.forEach((t) => (t.fresh = true)); fit();
  }
  /* layers, not visible: the engine writes visible itself */
  const lay = (l: THREE.Object3D[], on: boolean) => { for (const o of l) o.traverse((m) => m.layers.set(on ? 0 : 7)); }, now4 = [true, true, true, true, true];
  const show = (...w: boolean[]) => { [under, shoes, hands, crown, mast].forEach((l, i) => { if (now4[i] !== w[i]) { now4[i] = w[i]; lay(l, w[i]); } }); };
  const spot = (n: string, x: number, y: number, z: number, out: THREE.Vector3) => { const o = find(n); if (o && inner) { o.updateWorldMatrix(true, false); out.set(x, y, z); o.localToWorld(out); inner.worldToLocal(out); } return out; };

  /* the moving parts */
  const S0 = new THREE.Vector3(), E0 = new THREE.Vector3(), W0 = new THREE.Vector3(), T0 = new THREE.Vector3(), a1 = new THREE.Vector3(), a2 = new THREE.Vector3(), tn = new THREE.Vector3(), nx = new THREE.Vector3(), bx = new THREE.Vector3(), ref = new THREE.Vector3(), pt = new THREE.Vector3(), qi = new THREE.Quaternion(), gv = new THREE.Vector3(), wv = new THREE.Vector3(), q1 = new THREE.Vector3(), q2 = new THREE.Vector3(), c0 = new THREE.Vector3();
  const bez = (t: number, o: THREE.Vector3) => { /* shoulder, elbow, wrist, with the corner rounded off */ const k = 0.3; if (t < 0.5 - k / 2) return o.lerpVectors(S0, E0, t / 0.5); if (t > 0.5 + k / 2) return o.lerpVectors(E0, W0, (t - 0.5) / 0.5); const u = (t - 0.5 + k / 2) / k; a1.lerpVectors(S0, E0, 1 - k); a2.lerpVectors(E0, W0, k); return o.set(0, 0, 0).addScaledVector(a1, (1 - u) * (1 - u)).addScaledVector(E0, 2 * u * (1 - u)).addScaledVector(a2, u * u); };
  const bend = { x: 0, vx: 0, z: 0, vz: 0, l: 0, vl: 0, f: 0, vf: 0, p: 0, vp: 0 };
  const spring = (p: "x" | "z" | "l" | "f" | "p", v: "vx" | "vz" | "vl" | "vf" | "vp", push: number, k: number, d: number, dt: number) => { bend[v] += (push - bend[p] * k - bend[v] * d) * dt; bend[p] = cl(bend[p] + bend[v] * dt, -1, 1); };
  /** one garment: k of it is on; what lies above `from` (0 neck, 1 hem) is already under the next one */
  function garment(L: Layer, kd: Kind, k: number, w: Now, from: number, lift: number, fromArm: number): [number, number] {
    const c = cut(kd), tr = trims(kd), t = w.t, blow = w.sky === "wind" ? w.gust : w.sky === "storm" ? 0.3 : 0.06, fl = c.flap * blow, busy = k * (1 - k) * 4, rise = ss(0, 0.14, k), puff = kd === "parka" ? 1 : 0; for (const o of L.all) o.visible = true; tr.visible = true;
    L.bodyM.material = c.m; L.hemM.material = L.collarM.material = c.trim; for (const o of L.armM) o.material = c.ms || c.m; for (const o of L.cuffM) o.material = c.trim;
    /* while it is pulled down the cloth bunches: soft rolls that travel ahead of the hem and flatten */
    const low = mix(1.03, c.len, k), top = min(1.075, from), bunch = (y: number) => busy * (0.05 * exp(-(((y - low) * 3.2) ** 2)) * (1 + 0.55 * sin(y * 46 + t * 2)) + 0.012 * sin(y * 27)) + lift;
    const at = (th: number, y: number, out: number, o: number[]) => { const [a, b] = prof(y), s = ss(0.35, -0.4, y), f = c.slim * (1 + c.hem * ss(0.2, -0.4, y)), fold = s * c.hem * 0.09 * sin(th * 9 + 1.3) + fl * sin(th * 4 - t * 11 + y * 8) * (0.35 + s) + fl * 0.5 * sin(th * 7 + t * 17 + y * 5) + bunch(y) + (puff ? 0.052 * sqrt(abs(sin((y + 0.02) * 15))) * ss(1.06, 0.92, y) : 0); o[0] = sin(th) * (a * f + out + fold) + s * bend.x * 0.24; o[1] = y + busy * 0.02 * sin(th * 3 + 1); o[2] = cos(th) * (b * f + out + fold) + s * bend.z * 0.24; };
    L.body.set((u, v, o) => at(u * TAU + PI, mix(top, low, v), 0, o));
    const flat = kd === "rain" || kd === "shirt"; L.hem.set((u, v, o) => { const a = v * TAU; at(u * TAU + PI, low + (kd === "rain" ? 0.012 : 0.05) * rise * sin(a), (flat ? 0.008 : 0.028) * rise * cos(a) + 0.004, o); });
    const shp = c.collar; L.collarM.visible = from > 1; if (from > 1) L.collar.set((u, v, o) => {
      const a = v * TAU, th = u * TAU + PI, fw = max(0, cos(th)); let r = 0, y = 0;
      if (shp === "roll") { r = 0.085 * cos(a) + (kd === "rain" ? 0.07 * max(0, -cos(th)) : 0); y = 1.045 + 0.1 * sin(a) + (kd === "rain" ? 0.03 * max(0, -cos(th)) : 0); }
      else if (shp === "stand") { r = 0.03 * cos(a) + 0.035; y = 1.08 + 0.12 * sin(a); }
      else { const dn = fw ** 7 * (shp === "shawl" ? 0.42 : 0.2); r = 0.045 * cos(a) + 0.03 + dn * 0.02; y = 1.03 - dn + (0.075 + 0.05 * fw) * sin(a); }
      r *= rise; y = mix(1.0, y, rise); at(th, min(1.07, y), r, o); o[1] = y;
    });
    /* the trims follow the cloth: a pocket is uncovered from its top, a button is done up last */
    for (const o of tr.children) { const d = o.userData; if (d.y !== undefined) { const q = from > 1 ? ss(d.y + 0.02, d.y - 0.16, low) * ss(0.7 + 0.18 * (1 - d.y), 0.8 + 0.18 * (1 - d.y), k) : +(d.y < from - 0.03); o.visible = q > 0.02; o.scale.setScalar(max(0.01, q)); } else { const a = min(d.a, from), b = max(d.b, low), full = d.a - d.b, q = (a - b) / full; o.visible = q > 0.02; o.scale.y = max(0.01, q); o.position.y = a - d.a * o.scale.y; } }
    const up = c.sleeve * mix(0.03, 1, k);
    [["L", 1], ["R", -1]].forEach(([s, sg], i) => {
      spot("Shoulder_" + s, 0, 0, 0, S0); spot("Elbow_" + s, 0, 0, 0, E0); spot("Elbow_" + s, 0, -0.4, 0, W0); spot("Torso", 0, 0.74, 0, T0); S0.lerp(T0, 0.17); spot("Torso", -sg, 1.0, -1, ref).sub(T0).normalize();
      const crook = cl(1 - tn.subVectors(E0, S0).normalize().dot(nx.subVectors(W0, E0).normalize()), 0, 1); c0.subVectors(W0, E0).normalize().sub(tn).normalize(); /* towards the inside of the elbow */
      const start = min(fromArm, up - 0.01); let last = -1, f = 0, cap = 1, sz = 0, near = 0, bun = 0; const ring = (v: number, u: number, extra: number, o: number[]) => {
        if (v !== last) { last = v; f = min(0.97, mix(start, up, v)); bez(f, pt); bez(max(0, f - 0.03), q1); bez(f + 0.03, q2); tn.subVectors(q2, q1).normalize();
        nx.copy(ref).addScaledVector(tn, -ref.dot(tn)).normalize(); bx.crossVectors(tn, nx);
        const vs = start > 0 ? 1 : v; cap = (vs < 0.13 ? sqrt(max(0, 1 - (1 - vs / 0.13) ** 2)) : 1) * (0.55 + 0.45 * rise); sz = c.sr * mix(0.262, kd === "shirt" ? 0.262 : 0.225, ss(0.1, 0.9, start > 0 ? f / c.sleeve : v)); near = exp(-((f - 0.5) ** 2) * 46); bun = busy * 0.032 * exp(-(((f - up) * 5) ** 2)) * (1 + 0.6 * sin(f * 70)) + lift + (puff ? 0.034 * sqrt(abs(sin(f * 22))) * ss(0, 0.12, f) : 0); pt.addScaledVector(tn, vs < 0.13 ? -(1 - cap) * 0.12 : 0); }
        const a = u * TAU, ca = cos(a), sa = sin(a);
        const inside = c0.x * (nx.x * ca + bx.x * sa) + c0.y * (nx.y * ca + bx.y * sa) + c0.z * (nx.z * ca + bx.z * sa);
        const cre = crook * near * 0.036 * sin(f * 92) * (0.4 + max(0, inside)) - crook * near * 0.05 * max(0, inside) + 0.008 * sin(f * 30 + a * 2) + fl * 0.7 * sin(a * 3 + f * 16 - t * 15), r = (sz + cre + extra + bun) * cap;
        o[0] = pt.x + (nx.x * ca + bx.x * sa) * r; o[1] = pt.y + (nx.y * ca + bx.y * sa) * r; o[2] = pt.z + (nx.z * ca + bx.z * sa) * r;
      };
      L.arm[i].set((u, v, o) => ring(v, u, 0, o)); L.cuff[i].set((u, v, o) => { const a = v * TAU; ring(1 - (0.045 - 0.05 * sin(a)) * rise, u, (0.012 + (kd === "shirt" ? 0.008 : 0.022) * cos(a)) * rise, o); }); void sg;
    });
    return [low, up];
  }
  const hide = (L: Layer) => { for (const o of L.all) o.visible = false; };
  function clothes(w: Now) {
    for (const g in front) front[g as Kind]!.visible = false; if (made.ruff) made.ruff.visible = false;
    if (!kind || K.coat < 0.004) { hide(worn); hide(over); return; }
    let line = 2, arms = 0; if (next && K.over > 0.004) { const [a, b] = garment(over, next, K.over, w, 2, 0.02 * (1 - ss(0.8, 1, K.over)), 0); line = a + 0.03; arms = max(0, b - 0.03); } else hide(over);
    if (line > cut(kind).len + 0.04) garment(worn, kind, K.coat, w, line, 0, arms); else { hide(worn); if (kind !== next) trims(kind).visible = false; if (next) trims(next).visible = true; }
  }
  function scarf(w: Now) {
    const s = made.scarf; if (!s) return; const on = K.scarf > 0.02; const wound = ss(0, 0.6, K.scarf), down = 0.12 + 0.88 * ss(0.4, 1, K.scarf); s.neck.visible = on; s.neck.scale.setScalar(0.55 + 0.45 * wound); s.neck.rotation.y = (1 - wound) * -2.4; for (const t of s.tails) { t.o.visible = t.fr0.visible = K.scarf > 0.4; t.fr0.scale.setScalar(ss(0.4, 0.62, K.scarf) || 0.01); } if (!on || !inner) return;
    inner.getWorldQuaternion(qi).invert(); gv.set(0, -1, 0).applyQuaternion(qi).multiplyScalar(11); const dt = min(0.033, w.dt), n = 3, h = dt / n;
    for (const T of s.tails) {
      spot("Neck", T.off ? 0.24 : 0.4, T.off ? -0.12 : -0.14, T.off ? 0.72 : 0.76, pt); const { p, q } = T; if (T.fresh) { T.fresh = false; for (let i = 0; i < SEG; i++) { p[i].copy(pt); p[i].y -= i * T.len * down; q[i].copy(p[i]); } }
      for (let k = 0; k < (w.reduce ? 1 : n); k++) {
        for (let i = 1; i < SEG; i++) { const g = w.sky === "wind" && w.on ? 0.34 + 0.66 * w.gust : 0.03, tm = w.t + k * h, f = i / SEG; wv.set(g * (15 + 5 * sin(tm * 6.1 - f * 5 + T.off)) - w.ax, g * (5.5 + 9 * sin(tm * 7.3 - f * 7 + T.off * 2)) - w.ay, g * 5 * sin(tm * 5.2 - f * 4)).applyQuaternion(qi).add(gv); const x = p[i], o = q[i], d = 0.985 - 0.012 * g; a1.copy(x); x.x += (x.x - o.x) * d + wv.x * h * h * 3; x.y += (x.y - o.y) * d + wv.y * h * h * 3; x.z += (x.z - o.z) * d + wv.z * h * h * 3; o.copy(a1); }
        p[0].copy(pt); spot("Torso", 0, 0.45, 0, T0);
        for (let r = 0; r < 5; r++) for (let i = 1; i < SEG; i++) { a1.subVectors(p[i], p[i - 1]); const L = a1.length() || 1e-4, e = (L - T.len * down) / L; if (i === 1) p[i].addScaledVector(a1, -e); else { p[i].addScaledVector(a1, -e * 0.5); p[i - 1].addScaledVector(a1, e * 0.5); } const dx = p[i].x - T0.x, dz = p[i].z - T0.z, m = Math.hypot(dx / 0.8, dz / 0.75); if (m < 1 && p[i].y > T0.y - 1.1) { const g = 1 / (m || 0.01); p[i].x = T0.x + dx * g; p[i].z = T0.z + dz * g; } }
      }
      T.sheet.set((u, v, o) => { const f = v * (SEG - 1), i = min(SEG - 2, floor(f)), k = f - i; pt.lerpVectors(p[i], p[i + 1], k); tn.subVectors(p[min(SEG - 1, i + 1)], p[max(0, i - 1)]).normalize(); nx.set(1, 0, 0); if (abs(tn.x) > 0.55) nx.lerp(gv, -0.09 * (abs(tn.x) - 0.55) / 0.45).normalize(); nx.addScaledVector(tn, -nx.dot(tn)).normalize(); bx.crossVectors(nx, tn); const a = u * TAU, wd = 0.235 * ss(0.34, 0.6, K.scarf) * (0.62 + 0.38 * ss(0, 0.25, v)), cx = Math.sign(cos(a)) * abs(cos(a)) ** 0.5 * wd, cz = sin(a) * 0.052 + 0.03 * sin(cx * 12 + v * 9 + T.off) * v; o[0] = pt.x + nx.x * cx + bx.x * cz; o[1] = pt.y + nx.y * cx + bx.y * cz; o[2] = pt.z + nx.z * cx + bx.z * cz; if (v === 1 && u === 0) { T.fr0.position.copy(pt); ref.copy(tn).negate(); a2.crossVectors(nx, ref); m4.makeBasis(nx, ref, a2); T.fr0.quaternion.setFromRotationMatrix(m4); } });
    }
  }
  const covered = [false, false];
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion();

  const hr = new THREE.Vector3(), hl = new THREE.Vector3(), A = new THREE.Vector3(), dv = new THREE.Vector3(), upV = new THREE.Vector3(0, 1, 0), qa = new THREE.Quaternion(), out = { open: 0, lamp: null as THREE.Vector3 | null, tips: [] as THREE.Vector3[], cup: null as THREE.Vector3 | null }, lampW = new THREE.Vector3(), cupW = new THREE.Vector3(), tipW = Array.from({ length: 8 }, () => new THREE.Vector3());
  const thin = () => { for (const m of veil) if (!m.transparent) { m.transparent = true; m.needsUpdate = true; } };
  /** everything a weather needs, made ahead: true when it can all be put on without a wait */
  const NEEDS: Record<Sky, (keyof typeof get)[]> = { off: [], rain: ["brolly", "boots"], storm: ["brolly", "boots"], sun: ["hat", "shades", "fan"], wind: ["scarf"], mist: ["scarf", "cap", "mitts", "cup"], night: ["lamp"], snow: ["fur", "ruff", "scarf", "cap", "mitts", "snow"] };
  const done = new Set<Sky>(["off"]); let warming: Sky | null = null, up: THREE.Texture[] = [];
  function ready(s: Sky, budget: number) {
    if (done.has(s)) return true; const end = performance.now() + budget;
    while (performance.now() < end) {
      if (up.length) { bench.upload(up.pop()!); return false; }
      if (jobs.length) { const j = jobs[0].next(); if (j.done) { jobs.shift(); up = j.value; } continue; }
      const k = NEEDS[s].find((n) => !made[n]); if (k) { need(k); return false; }
      const g = KIND[s]; if (g && !front[g]) { cut(g); trims(g).visible = false; continue; }
      if (warming === null) { thin(); warming = s; const f = () => { done.add(s); warming = null; }; void Promise.race([bench.warm(), new Promise((r) => setTimeout(r, 9000))]).then(f, f); } return false;
    }
    return false;
  }
  /** springs first, so the arms know how far each thing is out */
  function step(w: Now) {
    const s = w.sky, on = s !== "off", wet = s === "rain" || s === "storm", cold = s === "mist" || s === "snow";
    const want: Record<Key, boolean> = { brolly: wet, fan: s === "sun", cup: s === "mist", lamp: s === "night", shades: s === "sun", hat: s === "sun", cap: cold, scarf: cold || s === "wind", boots: wet, fur: s === "snow", ruff: s === "snow", mitts: cold, coat: false, over: false };
    const go = KIND[s]; let coatUp = false, overUp = false, quick = 1;
    if (!kind && go) kind = go; if (kind) cut(kind);
    if (kind && go === kind) coatUp = true; else if (kind && go) { if (P.coat < 0.35 && !next) { if (P.coat < 0.01) { kind = go; coatUp = true; } } else { coatUp = true; if (!next || P.over < 0.01) next = go; if (next === go) overUp = true; else { overUp = P.over > 0.5; quick = 2; } } }
    want.coat = coatUp; want.over = overUp;
    for (const k of Object.keys(K) as Key[]) {
      if (want[k] && k !== "coat" && k !== "over" && w.since >= ON[k] - 0.3) need(k as keyof typeof get);
      if (w.reduce) { P[k] = K[k] = +want[k]; continue; }
      let dir = want[k] ? (w.since >= ON[k] || P[k] > 0.5 ? 1 : 0) : w.since >= OFF[k] || P[k] < 0.5 ? -1.25 : 0;
      if (dir > 0 && HANDS.includes(k) && HANDS.some((h) => h !== k && P[h] > 0.02)) dir = 0; if (dir > 0 && ((k === "hat" && P.cap > 0.02) || (k === "cap" && P.hat > 0.02) || (k === "boots" && P.fur > 0.02) || (k === "fur" && P.boots > 0.02))) dir = 0;
      if (dir < 0 && k === "hat" && P.shades > 0.3) dir = 0; if (dir > 0 && k === "shades" && P.hat < 0.9) dir = 0;
      P[k] = cl(P[k] + (dir * w.dt * (k === "over" || k === "coat" ? quick : 1)) / LONG[k]); const g = glide(P[k]); K[k] += (g - K[k]) * min(1, w.dt * 22); if (abs(g - K[k]) < 0.0008) K[k] = g;
    }
    if (w.reduce) { kind = go; K.coat = +!!go; next = null; K.over = P.over = 0; }
    else if (next && P.over >= 1 && K.over > 0.998) { kind = next; next = null; P.over = K.over = 0; P.coat = K.coat = 1; } else if (next && P.over <= 0 && K.over < 0.002) next = null; else if (kind && !go && K.coat < 0.004) kind = null;
    if (s === "snow") need("snow"); white = cl(white + (s === "snow" && w.since > 4 ? w.dt / 26 : -w.dt / 1.6));
    const wd = s === "wind" && on ? w.gust : s === "storm" ? 0.25 : 0; spring("x", "vx", -w.ax * 1.1 + wd * 24 + wd * 9 * sin(w.t * 5), 42, 5, w.dt); spring("z", "vz", w.ay * 0.7, 42, 5, w.dt); spring("l", "vl", -w.ax * 1.5 + sin(w.t * 1.3) * 0.9, 21, 1.5, w.dt); spring("f", "vf", 0, 30, 4, w.dt); spring("p", "vp", -w.ax * 1.6, 90, 6, w.dt);
  }
  /** after the arms are in place */
  function place(w: Now, sip: number, wave: number) {
    if (!inner) return; const t = w.t; for (const m of veil) { m.opacity = kind ? 1 - ss(0.45, 0.9, K.coat) : 1; if (kind) thin(); } const lid = max(K.hat, K.cap), tuck = 1 - max(ss(0.3, 0.7, lid), ss(0.05, 0.4, K.brolly)); for (const o of mast) o.scale.y = max(0.02, tuck); show(!(K.coat > 0.93 && kind), true, K.mitts < 0.8, lid < 0.86, tuck > 0.03);
    clothes(w); scarf(w); spot("Hand_R", K.cup > 0.5 ? 0 : 0.07, K.cup > 0.5 ? -0.28 : -0.36, 0.05, hr); spot("Hand_L", 0, -0.28, 0.04, hl); out.tips.length = 0; out.open = 0; out.lamp = out.cup = null;
    const b = made.brolly; if (b) { b.all.visible = K.brolly > 0.02; if (b.all.visible) {
      const storm = w.sky === "storm" ? 1 : 0, sway = sin(t * 1.7) * 0.05 + sin(t * 2.9 + 1) * 0.03 + storm * (sin(t * 6.3) * 0.05 + sin(t * 9.7) * 0.03) + bend.x * 0.25; spot("Head", 0, 0, 0, A); A.x += -0.5 + sway; A.y += 2.2 + 0.03 * sin(t * 2.3); A.z += 0.2; dv.subVectors(A, hr); const tk = take(K.brolly), L = dv.length() * (0.42 + 0.58 * ss(0.3, 0.75, K.brolly)); dv.normalize();
      qa.setFromUnitVectors(upV, dv); b.shaft.quaternion.copy(qa); b.shaft.scale.y = L; b.shaft.position.copy(hr).addScaledVector(dv, L / 2); b.grip.position.copy(hr).addScaledVector(dv, 0.05); b.grip.quaternion.copy(qa); b.canopy.position.copy(hr).addScaledVector(dv, L); b.canopy.quaternion.copy(qa).slerp(q0, 0.55); b.canopy.rotateY(0.35 + 0.35 * sin(t * 0.31)); b.all.visible = tk.item > 0.02; b.all.scale.setScalar(1); const op = ss(0.6, 0.94, K.brolly), o = op + 0.07 * sin(op * PI) * op, br = 1 + storm * 0.025 * sin(t * 11); out.open = op; { const g = max(0.01, tk.item); b.canopy.scale.set((0.09 + 0.91 * o) * br * g, ((1.75 - 0.75 * o) / br) * g, (0.09 + 0.91 * o) * br * g); b.grip.scale.setScalar(g); b.shaft.scale.x = b.shaft.scale.z = g; }
      if (o > 0.8) { b.canopy.updateWorldMatrix(true, false); b.tips.forEach((q, i) => out.tips.push(b.canopy.localToWorld(tipW[i].set(q[0], q[1], q[2])))); } } }
    const f = made.fan; if (f) { const i = take(K.fan).item; f.visible = i > 0.02; f.position.copy(hr); f.position.x -= 0.02; f.rotation.set(0.12 + wave * 0.12, wave * 0.9 + 0.35, 0.62 + wave * 0.3); f.scale.setScalar(max(0.01, i)); }
    const c = made.cup; if (c) { const q = take(K.cup), both = ss(0.45, 0.9, K.cup); c.visible = q.item > 0.02; c.position.copy(hr).lerp(A.addVectors(hr, hl).multiplyScalar(0.5), both); c.position.z += 0.12; c.position.y += 0.12; c.rotation.x = -sip * 0.9; c.scale.setScalar(max(0.01, q.item * 1.02)); if (c.visible) { out.cup = c.getWorldPosition(cupW); } }
    const l = made.lamp; if (l) { const i = take(K.lamp).item; l.g.visible = i > 0.02; l.g.position.copy(hr); l.g.position.y -= 0.02; l.g.rotation.set(bend.z * 0.4 + sin(t * 1.1) * 0.03, 0.25 + 0.1 * sin(t * 0.6), bend.l * 0.9); l.g.scale.setScalar(max(0.01, i * 1.02)); flameM.uniforms.t.value = t; l.flame.scale.set(1, 1 + 0.07 * sin(t * 11) + 0.05 * sin(t * 17.3), 1); l.flame.rotation.y = -l.g.rotation.y; if (l.g.visible) out.lamp = l.flame.getWorldPosition(lampW); }
    /* a hat comes up from behind, over the crown, and is set down with a small press */
    const don = (o: THREE.Object3D, k: number) => { o.visible = k > 0.02; if (!o.visible) return; const e = cl(k), a = (1 - e) * (1 - e), b = 2 * e * (1 - e), press = 0.035 * sin(ss(0.86, 1, k) * PI); o.position.set(-0.35 * a - 0.95 * b, -1.5 * a + 2.3 * b - press, -1.25 * a - 0.55 * b); o.scale.setScalar(max(0.01, 0.35 + 0.65 * ss(0, 0.5, k)) * ss(0, 0.12, k) || 0.01); o.rotation.set(-0.9 * (1 - ss(0.35, 1, k)), 0, 0.75 * (1 - ss(0.4, 0.98, k))); };
    const g = made.shades; if (g) { const e = ss(0, 1, K.shades); g.visible = K.shades > 0.02; g.position.set(0, 0.62 * (1 - e), -0.42 * (1 - e)); g.rotation.x = -0.2 * (1 - e); g.scale.setScalar(0.62 + 0.38 * e); }
    const h = made.hat; if (h) { don(h, K.hat); h.rotation.z += bend.p * 0.1 * K.hat; }
    const cp = made.cap; if (cp) { don(cp.w, K.cap); cp.pom.position.x = bend.p * 0.5; cp.pom.rotation.z = -bend.p; }
    /* one foot, then the other: the boot is drawn up from the sole */
    const boot = (l: THREE.Group[] | undefined, k: number) => l?.forEach((x, i) => { const q = cl(k * 1.7 - i * 0.7), y = 0.06 + 0.94 * ss(0.12, 1, q), z = 0.5 + 0.5 * ss(0, 0.3, q); x.visible = q > 0.01; x.scale.set(z, y, z); x.position.y = -0.33 * (1 - y); if (q > 0.7) covered[i] = true; }); covered[0] = covered[1] = false; boot(made.boots, K.boots); boot(made.fur, K.fur);
    shoes.forEach((o) => { let p: THREE.Object3D | null = o; while (p && !/^Foot_[LR]$/.test(p.name)) p = p.parent; const c1 = p ? covered[p.name === "Foot_L" ? 0 : 1] : covered[0] && covered[1]; if (o.userData.under !== c1) { o.userData.under = c1; lay([o], !c1); } });
    made.mitts?.forEach((x, i) => { const q = cl(K.mitts * 1.6 - i * 0.6), e = ss(0, 1, q); x.visible = q > 0.02; x.position.y = -0.34 * (1 - e); x.scale.setScalar(1.12 * (0.55 + 0.45 * e) * ss(0, 0.25, q) || 0.01); });
    const rf = made.ruff; if (rf) { rf.visible = K.ruff > 0.02 && K.coat > 0.5; rf.scale.set(1.08 * (0.72 + 0.28 * K.ruff), 0.4 + 0.6 * K.ruff, 0.98 * (0.72 + 0.28 * K.ruff)); }
    const sn = made.snow; if (sn) { const e = ss(0, 1, white); sn.top.visible = e > 0.02 && K.cap > 0.9; sn.top.children.forEach((o, i) => { const q = ss(i * 0.08, 0.6 + i * 0.08, e); o.scale.set(max(0.01, 0.35 + 0.65 * q), max(0.01, q), max(0.01, 0.35 + 0.65 * q)); }); sn.s.forEach((o, i) => { const n = i ? "R" : "L"; o.visible = e > 0.02 && K.coat > 0.9; spot("Shoulder_" + n, 0, 0, 0, A); spot("Torso", 0, 0.74, 0, T0); A.lerp(T0, 0.14); o.position.copy(A); o.position.y += 0.29; o.rotation.z = (i ? 1 : -1) * 0.34; o.scale.set(0.5 + 0.5 * e, max(0.01, e), 0.5 + 0.5 * e); }); }
  }
  return { K, P, ready, step, place, dress, out, get white() { return white; }, shed: () => { white = 0; }, get busy() { return Object.values(K).some((v) => v > 0.004); } };
}
