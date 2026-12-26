/** The weather, felt by the robot and by the cards. Drawn in the robot's own canvas and thread: the page does nothing for it. */
import * as THREE from "three"; import { makeGear, take, type Bench } from "./gear";
import type { Sky } from "@/lib/weather/sky";
type Perch = import("./types").Perch;
type Ctx = { scene: THREE.Scene; S: { W: number; H: number; roofs: Perch[]; reduce: boolean }; R: { x: number; y: number; h: number; st: string; look: { x: number; y: number } | null; lookUntil: number };
  lights: { key: THREE.DirectionalLight; rim: THREE.DirectionalLight; hemi: THREE.HemisphereLight }; floor: () => number; still: () => boolean; startle: () => void; big: () => boolean; bench: Bench; much: () => number };
const rnd = (a: number, b: number) => a + Math.random() * (b - a), TAU = Math.PI * 2;

const hash = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
/** every drop, leaf, light and ring is one quad of one mesh: one draw call a layer */
class Quads {
  n = 0; mat: THREE.ShaderMaterial; a: Float32Array; b: Float32Array; c: Float32Array; g = new THREE.InstancedBufferGeometry(); m: THREE.Mesh; at: THREE.InstancedBufferAttribute[];
  constructor(public max: number, z: number, scene: THREE.Scene) {
    this.a = new Float32Array(max * 4); this.b = new Float32Array(max * 3); this.c = new Float32Array(max * 3);
    this.g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); this.g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = [new THREE.InstancedBufferAttribute(this.a, 4), new THREE.InstancedBufferAttribute(this.b, 3), new THREE.InstancedBufferAttribute(this.c, 3)];
    ["iA", "iB", "iC"].forEach((k, i) => { this.at[i].setUsage(THREE.DynamicDrawUsage); this.g.setAttribute(k, this.at[i]); });
    const mat = this.mat = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 iA; attribute vec3 iB, iC; varying vec2 u; varying vec3 col; varying float al; varying float sh; varying vec2 sp; varying float sd; varying vec2 wh;
        void main() { sp = iA.xy; wh = iA.zw; sd = iB.y > 12.5 && iB.y < 13.5 ? iB.x : fract(iA.w * 7.31 + iC.r * 13.7); u = position.xy; col = iC; al = iB.z; sh = iB.y; vec2 p = position.xy * iA.zw; float c = cos(iB.x), s = sin(iB.x);
          p = vec2(c * p.x - s * p.y, s * p.x + c * p.y); gl_Position = projectionMatrix * viewMatrix * vec4(iA.x + p.x, -iA.y + p.y, ${z.toFixed(1)}, 1.0); }`,
      fragmentShader: `varying vec2 u; varying vec3 col; varying float al; varying float sh; varying vec2 sp; varying float sd; varying vec2 wh; uniform float t;
        float hs(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.345); return fract(p.x*p.y); }
        float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y); }
        float fb(vec2 p){ return ns(p)*0.55+ns(p*2.03+7.1)*0.29+ns(p*4.1+3.3)*0.16; }
        void main() { float r = length(u), a = 0.0; vec3 c = col;
          if (sh < 0.5) a = exp(-u.x * u.x * 3.5) * smoothstep(1.0, -0.55, u.y) * smoothstep(-1.0, -0.86, u.y);                       // a falling streak, bright at its foot
          else if (sh < 1.5) { a = max(0.0, 1.0 - r); a *= a; }                                    // soft light
          else if (sh < 2.5) a = smoothstep(0.1, 0.0, abs(r - 0.86)) * (0.45 + 0.55 * smoothstep(0.6, -0.8, u.y));                             // a ring
          else if (sh < 3.5) { float y = u.y * 0.5 + 0.5, w = 0.62 * pow(sin(3.14159 * pow(clamp(y * 1.12 - 0.08, 0.0, 1.0), 0.72)), 1.15) * (1.0 - 0.45 * smoothstep(0.75, 1.0, y)); w *= 1.0 + 0.07 * sin(y * 58.0); float bx = u.x + 0.13 * sin(y * 2.6 + sd * 6.0) - 0.06, d = abs(bx); a = smoothstep(w + 0.05, w - 0.05, d); a = max(a, smoothstep(0.055, 0.015, d) * smoothstep(0.16, 0.1, y)); float vein = smoothstep(0.05, 0.0, d) + 0.55 * smoothstep(0.16, 0.0, abs(fract(y * 7.0 - d * 1.5) - 0.5)) * smoothstep(0.0, 0.1, d); float m = fb(vec2(bx, y) * 5.0 + sd * 20.0); c = mix(c, c * vec3(0.62, 0.42, 0.3), smoothstep(0.42, 0.8, m) * 0.75 + 0.5 * smoothstep(0.55, 1.0, d / max(w, 0.05))); c *= (bx > 0.0 ? 1.08 : 0.86); c += vein * 0.1; }   // a leaf
          else if (sh < 4.5) { float w = u.y < -0.2 ? sqrt(max(0.0, 0.64 - (u.y + 0.2) * (u.y + 0.2))) : 0.8 * pow(max(0.0, (1.0 - u.y) / 1.2), 1.5); float e = smoothstep(0.14, -0.14, abs(u.x) - w); float q = length((u + vec2(0.0, 0.2)) / vec2(0.8, 0.85)); float rimm = smoothstep(0.45, 1.0, q); vec3 base = mix(c * 1.12, c * 0.34, rimm); base = mix(base, c * 0.45, smoothstep(0.1, 0.7, u.y) * 0.5); base += 0.95 * smoothstep(0.24, 0.05, length(u - vec2(-0.27, 0.0))) + 0.35 * smoothstep(0.3, 0.0, length((u - vec2(0.16, -0.62)) * vec2(1.0, 2.0))); c = base; a = e * (0.5 + 0.5 * rimm + 0.5 * smoothstep(0.24, 0.05, length(u - vec2(-0.27, 0.0)))); }   // a hanging drop
          else if (sh < 5.5) { float x = 1.0 - u.x * u.x; a = x * x * max(0.0, 1.0 - abs(u.y)); }   // a glint along an edge
          else if (sh < 6.5) a = smoothstep(1.0, 0.6, r);                                           // a dot
          else if (sh > 7.5 && sh < 8.5) { vec2 q = u * vec2(1.0, 0.36); float n = fb(q * 2.2 + vec2(sp.x * 0.004 - t * 0.05, t * 0.03 + sd * 9.0)), m = fb(q * 4.6 + n * 1.6 + sd * 5.0 - vec2(t * 0.08, 0.0)); a = smoothstep(1.0, 0.1, r) * smoothstep(0.28, 0.85, n * 0.62 + m * 0.5) * 1.25; }   // drifting vapour
          else if (sh > 8.5 && sh < 9.5) { float w = 0.35 + 0.65 * (u.y * -0.5 + 0.5), x = u.x / w; a = exp(-x * x * 3.2) * smoothstep(1.0, 0.72, u.y) * smoothstep(-1.0, 0.7, u.y) * (0.6 + 0.4 * fb(vec2(u.x * 2.0 + sd * 9.0, t * 0.09))); a *= step(abs(u.x), 0.999) * smoothstep(1.0, 0.8, abs(u.x)); }   // a shaft of light
          else if (sh > 9.5 && sh < 10.5) { vec2 q = u * vec2(1.7, 1.0) * 3.4 + vec2(0.16 * sin(t * 0.5) + 0.05 * sin(t * 1.3), 0.12 * cos(t * 0.41)); float n = fb(q + 3.0) + 0.34 * ns(q * 3.1 + vec2(t * 0.12, 0.0)); a = smoothstep(0.62, 0.86, n) * smoothstep(1.0, 0.15, r); }   // light through leaves
          else if (sh > 13.5) { float an = atan(u.y, u.x), e = 0.62 + 0.07 * sin(an * 2.0 + sd * 40.0) + 0.035 * sin(an * 3.0 + sd * 90.0) + 0.05 * ns(u * 2.6 + sd * 30.0), soft = clamp(1.9 / wh.x, 0.24, 0.6) + 0.12 * smoothstep(4.0, 7.0, wh.x); a = smoothstep(e + soft, e - soft, r); c *= 0.9 + 0.16 * (u.y * 0.5 + 0.5); }   // a falling clump
          else if (sh > 12.5) { float x = u.x * wh.x + sp.x + sd * 41.0, e = min(1.0, (1.0 - abs(u.x)) * wh.x / 26.0), top = (0.62 * ns(vec2(x * 0.021, 3.0)) + 0.3 * ns(vec2(x * 0.063, 9.0)) + 0.08 * ns(vec2(x * 0.21, 5.0))) * 1.25 + 0.18; top = top * sqrt(e) * 2.0 - 1.0; float d = top - u.y; a = smoothstep(0.0, 2.2 / wh.y, d); c = mix(c * vec3(0.86, 0.9, 0.955), min(c * 1.1, vec3(1.0)), smoothstep(1.25, 0.0, d + 0.35 * ns(vec2(x * 0.05, u.y * 1.5)) - 0.1)); a *= smoothstep(-1.0, mix(-0.74, 0.1, step(420.0, wh.x)) + 0.3 * ns(vec2(x * 0.09, 1.0)), u.y); c += 0.2 * step(0.99, hs(floor(vec2(x, u.y * wh.y) / 1.6))) * (0.5 + 0.5 * sin(t * 2.0 + x)); }   // snow lying on an edge
          else if (sh > 11.5) { float an = atan(u.y, u.x); an = abs(mod(an, 1.0472) - 0.5236); vec2 q = r * vec2(cos(an), sin(an)); a = smoothstep(0.085, 0.03, q.y) * smoothstep(0.98, 0.9, r); for (int i = 0; i < 3; i++) { float b = 0.3 + 0.22 * float(i), l = 0.26 - 0.055 * float(i); a = max(a, smoothstep(0.06, 0.02, abs((q.x - b) * 0.82 - q.y * 0.57)) * smoothstep(l, l - 0.05, q.y)); } a = a * 0.95 + 0.4 * exp(-r * r * 5.0) * smoothstep(1.0, 0.7, r); }   // a flake
          else if (sh > 10.5) a = smoothstep(1.0, -0.4, -u.y);   // the sky itself, for one flash
          else { float k = max(0.0, 1.0 - r); a = k * k * 0.6 + smoothstep(0.12, 0.0, abs(u.x * u.y) * 6.0) * k * k; }   // a star
          gl_FragColor = vec4(min(c, 1.0), a * al); }` });
    this.m = new THREE.Mesh(this.g, mat); this.m.frustumCulled = false; this.m.renderOrder = z > 0 ? 9 : -5; scene.add(this.m);
  }
  add(x: number, y: number, w: number, h: number, rot: number, sh: number, al: number, c: number[]) {
    if (this.n >= this.max || al <= 0.004) return; const i = this.n++;
    this.a.set([x, y, w, h], i * 4); this.b.set([rot, sh, al], i * 3); this.c.set(c, i * 3);
  }
  flush() { this.g.instanceCount = this.n; this.m.visible = this.n > 0; for (const t of this.at) { t.clearUpdateRanges(); t.addUpdateRange(0, this.n * t.itemSize); t.needsUpdate = true; } this.n = 0; }
}

type Drop = { sl: number; z: number; x: number; y: number; v: number; l: number; g: number; near: boolean; a: number; top: number };
type Bit = { k: "ring" | "bead"; x: number; y: number; vx: number; vy: number; t: number; T: number; s: number; w?: boolean };
type Flake = { x: number; y: number; z: number; ph: number; s: number; r: number; g: number; b: number };
type Hang = { p: number; x: number; t: number; T: number; y: number; v: number; fall: boolean; g: number };
type Leaf = { x: number; y: number; vx: number; vy: number; r: number; s: number; ph: number; c: number; sit: number; spin: number };
type Fly = { x: number; y: number; ph: number; tx: number; ty: number; t: number };

export function makeWeather(C: Ctx) {
  const { S, R } = C, back = new Quads(420, -900, C.scene), front = new Quads(420, 900, C.scene);
  let sky: Sky = "off", light = false, level = 0, wet = 0, time = 0, since = 0, worn = 0;
  const drops: Drop[] = [], bits: Bit[] = [], hangs: Hang[] = [], leaves: Leaf[] = [], flies: Fly[] = [], puffs: { x: number; y: number; vx: number; vy: number; t: number; T: number; s: number }[] = [];
  let lx = 0, ly = 0, bolt = 0, nextBolt = 3, path: number[][] = [], star = 9, starAt = [0, 0, 1], breath = 0, gust = 0;
  const LV: Record<Sky, number> = { off: 0, rain: 0, storm: 0, sun: 0, wind: 0, mist: 0, night: 0, snow: 0 };
  const flakes: Flake[] = [], prints: { x: number; t: number; l: number }[] = [], marks: { x: number; y: number; t: number; s: number }[] = [];
  let pile = 0, act = "", actT = 0, lastPrint = 0, side = 1, ball: { x: number; y: number; vx: number; vy: number; ty: number; t: number } | null = null;
  const raining = () => sky === "rain" || sky === "storm", WIND = () => (sky === "storm" ? 0.3 : 0.13);
  const LEAF = [[0.86, 0.55, 0.16], [0.72, 0.3, 0.14], [0.45, 0.58, 0.24], [0.82, 0.66, 0.22]];
  const water = () => (light ? [0.22, 0.4, 0.62] : [0.74, 0.87, 1]);

  /* ---- the robot's body ---- */
  const gear = makeGear(C.bench), K = gear.K, glow = new THREE.PointLight(0xffa649, 0, 0, 0); C.scene.add(glow);
  let N: (n: string) => THREE.Object3D | undefined = () => undefined, MH = 1, pvx = 0, pvy = 0, px = 0, py = 0, ax = 0, ay = 0, sipT = 0, sipN = 3;
  const held: { o: THREE.Object3D; q: THREE.Quaternion }[] = [], qa = new THREE.Quaternion(), ea = new THREE.Euler();
  function dress(find: typeof N, into: THREE.Object3D, h: number) { held.length = 0; N = find; MH = h; gear.dress(find, into); }
  const bend = (n: string, x: number, y: number, z: number, w: number) => { const o = N(n); if (!o || w < 0.01) return; held.push({ o, q: o.quaternion.clone() }); o.quaternion.slerp(qa.setFromEuler(ea.set(x, y, z)), w); };
  /** put the arms back before the clip writes its own frame */
  const unpose = () => { while (held.length) { const h = held.pop()!; h.o.quaternion.copy(h.q); } };
  /** the arms and what they hold; called after the clip has posed the body and the body is in its place */
  function pose(dt: number) {
    const on = sky !== "off" && since > 0.55, t = time, u = R.h / MH || 1, lim = (v: number) => Math.min(1, v);
    if (dt > 0) { const vx = (R.x - px) / dt / u, vy = -(R.y - py) / dt / u; px = R.x; py = R.y; const c = (v: number) => Math.max(-16, Math.min(16, v)), k = Math.min(1, dt * 14); ax += (c((vx - pvx) / dt) - ax) * k; ay += (c((vy - pvy) / dt) - ay) * k; pvx = vx; pvy = vy; }
    if (S.reduce ? (gear.ready(sky, 400), true) : gear.ready(sky, C.bench.ms)) worn += dt; const now = { since: worn, t, dt, sky, on, gust: gustNow(), ax, ay, reduce: S.reduce }; gear.step(now);
    const slow = 0.5 + 0.5 * Math.sin(t * 0.37), bob = Math.sin(t * 1.7) * 0.05 + (sky === "storm" ? Math.sin(t * 6.3) * 0.05 : 0);
    dressing();
    const hold = (k: number) => { const q = take(k); bend("Shoulder_R", 0.62, 0, -0.34, q.reach); bend("Elbow_R", -0.95, 0, 0.5, q.reach); return q.pose; }, kB = hold(K.brolly), kF = hold(K.fan), kC = hold(K.cup), kL = hold(K.lamp);
    bend("Shoulder_R", -0.45 + bob, 0, -1.3 + bob * 0.6, kB); bend("Elbow_R", -1.3 - bob, 0, -0.55, kB);
    /* a wrist that leads and a fan that follows; quick for a while, then lazy */
    const fp = t * 5.4 + 1.2 * Math.sin(t * 0.6), fa = 0.55 + 0.45 * slow, w = Math.sin(fp) * fa, w2 = Math.sin(fp - 0.55) * fa;
    bend("Shoulder_R", -0.62 + w * 0.05, 0, -0.95, kF); bend("Elbow_R", -1.38 + w * 0.13, 0, -0.2 + w * 0.13, kF);
    /* a sip now and then: up, a pause, down, and a warm breath out */
    sipN -= dt; if (sipN < 0) { sipT = 0.001; sipN = rnd(6, 10); } if (sipT > 0) { sipT += dt; if (sipT > 2.6) sipT = 0; } const sm = (a: number, b: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); }, sip = S.reduce ? 0 : 0.55 * sm(0, 0.7, sipT) * (1 - sm(1.7, 2.5, sipT));
    for (const [s, z] of [["R", 0.62], ["L", -0.62]] as const) { bend("Shoulder_" + s, -0.95 - sip, 0, z * 0.45, kC); bend("Elbow_" + s, -1.2 - sip * 0.7, 0, z, kC); }
    bend("Shoulder_R", -1.35 + 0.06 * Math.sin(t * 0.8), 0, -0.35, kL); bend("Elbow_R", -0.5, 0, 0, kL);
    playing(dt);
    if (LV.wind > 0.02) { const g = 0.85 * LV.wind * sm(0.35, 1, gustNow()) * (K.scarf > 0.5 ? 1 : 0.2); bend("Shoulder_L", -2.5, 0, 0.25, g); bend("Elbow_L", -1.1, 0, 0, g); }
    const gr = lim(Math.max(take(K.brolly).item, take(K.fan).item, take(K.lamp).item)); if (gr > 0.05 && K.mitts < 0.4) { for (let i = 1; i < 5; i++) { bend(`Finger${i}A_R`, 0, 0, 1.15, gr); bend(`Finger${i}B_R`, 0, 0, 1.35, gr); } bend("Thumb_R", -0.2, 0, 1.0, gr); }
    gear.place(now, sip, S.reduce ? 0 : w2);
    const f = 1 + 0.07 * Math.sin(t * 11) + 0.05 * Math.sin(t * 17.3) + 0.04 * Math.sin(t * 5.1), L = gear.out.lamp; glow.intensity = K.lamp * 2.7 * f; if (L) { lx = L.x; ly = -L.y; glow.position.set(L.x, L.y, L.z + R.h * 0.42); }
    mood(dt);
  }
  /** the body helps: arms held out for the sleeves, a hand up for the hat, down for the boots */
  const bell = (k: number) => { const v = Math.sin(Math.PI * Math.min(1, Math.max(0, k))); return v * v * (3 - 2 * v); };
  function dressing() {
    const P = gear.P, on = Math.max(P.over > 0 && P.over < 1 ? bell(P.over) : 0, P.coat > 0 && P.coat < 1 ? bell(P.coat) : 0), a = Math.sin(time * 5) * 0.08;
    bend("Shoulder_R", -0.3 + a, 0, -0.95, on * 0.9); bend("Shoulder_L", -0.3 - a, 0, 0.95, on * 0.9); bend("Elbow_R", -0.55, 0, 0, on * 0.8); bend("Elbow_L", -0.55, 0, 0, on * 0.8); bend("Head", 0.2, Math.sin(time * 2.1) * 0.18, 0, on * 0.6);
    const lid = Math.max(P.hat, P.cap), h = bell((lid - 0.12) / 0.88) * (lid < 1 ? 1 : 0); bend("Shoulder_R", -2.5, 0, -0.3, h); bend("Elbow_R", -1.05, 0, 0.1, h); bend("Shoulder_L", -2.35, 0, 0.35, bell((lid - 0.45) / 0.55) * (lid < 1 ? 1 : 0)); bend("Elbow_L", -1.15, 0, -0.1, bell((lid - 0.45) / 0.55) * (lid < 1 ? 1 : 0));
    const f = Math.max(P.boots, P.fur), b = f < 1 ? 1 : 0, s1 = bell(f * 1.7) * b, s2 = bell(f * 1.7 - 0.7) * b; bend("Foot_L", -0.5, 0, 0, s1 * 0.8); bend("Foot_R", -0.5, 0, 0, s2 * 0.8); bend("Head", 0.34, 0, 0, Math.max(s1, s2) * 0.6);
    const sc = P.scarf < 1 ? bell(P.scarf) : 0; bend("Shoulder_L", -1.5 + a, 0, -0.35, sc * 0.9); bend("Elbow_L", -1.45, 0, -0.5 + a * 2, sc * 0.9); bend("Shoulder_R", -1.5 - a, 0, 0.35, sc * 0.9 * (lid > 0.05 && lid < 1 ? 0 : 1)); bend("Elbow_R", -1.45, 0, 0.5, sc * 0.9 * (lid > 0.05 && lid < 1 ? 0 : 1));
    const m = P.mitts < 1 ? bell(P.mitts) : 0; for (const [s, z] of [["R", 0.5], ["L", -0.5]] as const) { bend("Shoulder_" + s, -0.75, 0, z * 0.5, m * 0.85); bend("Elbow_" + s, -1.35 + a, 0, z, m * 0.85); }
  }
  /** the games of a snowy day: a flake on the mitten, a snowball, a good shake */
  const palm = new THREE.Vector3(), up01 = (a: number, b: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
  const handAt = () => { N("Hand_R")?.getWorldPosition(palm); return palm; };
  function playing(dt: number) {
    if (!act) return; const t = (actT += dt);
    if (act === "flake") { const w = up01(0, 0.8, t) * (1 - up01(3.7, 4.4, t)); bend("Shoulder_R", -1.25 + 0.04 * Math.sin(t * 2), 0, -0.15, w); bend("Elbow_R", -0.55, 0, 0.1, w); bend("Hand_R", 0, 0, 0, w); if (t > 4.5) act = ""; }
    else if (act === "ball") { const scoop = bell(t / 1.0), wind = up01(0.85, 1.4, t) * (1 - up01(1.42, 1.62, t)), fling = up01(1.42, 1.62, t) * (1 - up01(1.8, 2.5, t)); bend("Shoulder_R", -0.75, 0, 0.35, scoop); bend("Elbow_R", -1.3, 0, 0.5, scoop); bend("Shoulder_L", -0.75, 0, -0.35, scoop); bend("Elbow_L", -1.3, 0, -0.5, scoop); bend("Shoulder_R", -2.7, 0, -0.5, wind); bend("Elbow_R", -1.2, 0, 0, wind); bend("Shoulder_R", -1.1, 0, -0.1, fling); bend("Elbow_R", -0.15, 0, 0, fling);
      if (t > 1.5 && !ball && t < 1.8) { const p = handAt(), x = p.x, y = -p.y, far = S.roofs.filter((q) => Math.abs(q.x + q.w / 2 - x) > R.h && Math.abs(q.x + q.w / 2 - x) < S.W * 0.6 && q.y > 40), q = far[Math.floor(Math.random() * far.length)], tx = q ? q.x + q.w * rnd(0.3, 0.7) : x + (x < S.W / 2 ? 1 : -1) * R.h * 2.2, ty = q ? q.y - 2 : C.floor(), T = 0.75; ball = { x, y, vx: (tx - x) / T, vy: (ty - y) / T - 450 * T, ty, t: 0 }; } if (t > 2.6) act = ""; }
    else if (act === "shake") { if (t > 0.35 && gear.white > 0) { const n = Math.round(10 + 26 * gear.white); gear.shed(); for (let i = 0; i < n; i++) bits.push({ k: "bead", x: R.x + rnd(-0.3, 0.3) * R.h, y: R.y - R.h * rnd(0.6, 1.1), vx: rnd(-110, 110), vy: rnd(-120, 10), t: 0, T: rnd(0.6, 1.1), s: rnd(1, 2.8), w: true }); } if (t > 1.2) act = ""; }
  }
  /* the light on the robot is the light of the sky: colour and strength of the sun, the air and the edge */
  type Mood = [number, number, number, number, number, number, number]; const MOOD: Record<Sky, Mood> = { off: [0xffffff, 1.5, 0xffcf86, 1.3, 0xfff4e0, 0.5, 1], rain: [0xb9cde6, 1.05, 0x9fc0e8, 1.0, 0xc7d6e8, 0.6, 0.82], storm: [0x9fb6d6, 0.8, 0x8fb0e0, 0.9, 0x9fb2cc, 0.5, 0.66], sun: [0xffe2ae, 2.5, 0xffc061, 2.2, 0xffedc8, 0.75, 1.05], wind: [0xfff0da, 1.65, 0xffd9a0, 1.4, 0xe8eef2, 0.6, 0.98], mist: [0xe6edf4, 1.05, 0xcfe0f0, 1.1, 0xe4ebf2, 0.95, 1.0], night: [0x93abe6, 0.62, 0x7f9cf0, 1.5, 0x4a5f96, 0.45, 0.42], snow: [0xe2ecff, 1.4, 0xbcd8ff, 1.5, 0xdbe8fa, 0.8, 1.02] };
  const tc = new THREE.Color(), E = { env: 1 };
  function mood(dt: number) { const m = MOOD[sky], k = S.reduce ? 1 : Math.min(1, dt * 1.6), { key, rim, hemi } = C.lights, lift = light && sky === "night" ? 0.35 : 0; key.color.lerp(tc.set(m[0]), k); rim.color.lerp(tc.set(m[2]), k); hemi.color.lerp(tc.set(m[4]), k); E.env += (m[6] + lift - E.env) * k; C.scene.environmentIntensity = E.env + flash * 0.8; L0[0] += (m[1] - L0[0]) * k; L0[1] += (m[3] - L0[1]) * k; L0[2] += (m[5] - L0[2]) * k; key.intensity = L0[0] + flash * 3.2; rim.intensity = L0[1] + flash * 2; hemi.intensity = L0[2]; }
  const L0 = [1.5, 1.3, 0.5]; let flash = 0;
  const gustNow = () => Math.max(0, Math.min(1, 0.42 + 0.4 * Math.sin(time * 0.62) + 0.24 * Math.sin(time * 1.37 + 1) + 0.13 * Math.sin(time * 3.1)));
  /** a lean into the wind, a shiver in the cold: added to the body, never a move of its place */
  const lean = () => (S.reduce ? 0 : 0.17 * gustNow() * LV.wind), shiver = () => (S.reduce ? 0 : act === "shake" ? Math.sin(time * 34) * 0.07 * bell(actT / 1.2) : C.still() ? 0 : Math.sin(time * 46) * (0.02 * LV.mist + 0.011 * LV.snow) * Math.max(0, Math.sin(time * 0.9)));

  /* ---- the cards are roofs ---- */
  function ground(x: number, y: number, slant: number) {
    let g = C.floor(); for (const p of S.roofs) { if (p.y <= y + 2 || p.y >= g) continue; const at = x + slant * (p.y - y); if (at >= p.x + 3 && at <= p.x + p.w - 3) g = p.y; } return g;
  }
  const splash = (x: number, y: number, s: number, n = 2) => {
    if (bits.length > 130) return; bits.push({ k: "ring", x, y, vx: 0, vy: 0, t: 0, T: 0.42, s: 7 * s });
    for (let i = 0; i < n; i++) bits.push({ k: "bead", x, y: y - 1, vx: rnd(-46, 46) * s, vy: rnd(-95, -45) * s, t: 0, T: rnd(0.24, 0.38), s: rnd(0.9, 1.5) * s });
  };
  function burst() { const y = C.floor(); for (let i = 0; i < 26; i++) bits.push({ k: "bead", x: R.x + rnd(-0.2, 0.2) * R.h, y: y - 2, vx: rnd(-1.6, 1.6) * R.h, vy: rnd(-2.6, -1) * R.h, t: 0, T: rnd(0.4, 0.7), s: rnd(0.9, 2) }); for (let i = 0; i < 3; i++) bits.push({ k: "ring", x: R.x, y, vx: 0, vy: 0, t: -i * 0.1, T: 0.7, s: R.h * (0.35 + i * 0.16) }); }
  function newDrop(d: Drop | null, first: boolean): Drop {
    const near = Math.random() < 0.3, sl = WIND() * (0.55 + 0.9 * gustNow()) + rnd(-0.015, 0.015), o = d || ({} as Drop); o.near = near; o.sl = sl; o.z = near ? 1 : Math.random() ** 1.4;
    if (near && !C.big()) { o.x = R.x + rnd(-1.9, 1.9) * R.h; o.y = R.y - R.h * rnd(1.8, 2.7); for (const p of S.roofs) if (o.x > p.x && o.x < p.x + p.w && p.y + p.h < R.y - R.h * 1.35) o.y = Math.max(o.y, p.y + p.h); o.top = o.y; o.g = R.y < C.floor() - 4 && Math.abs(o.x - R.x) < R.h ? R.y : C.floor(); } else { o.near = false; o.x = rnd(-60, S.W + 10); o.y = o.top = first ? rnd(-S.H * 0.6, 0) : rnd(-90, -10); o.g = ground(o.x, o.y, sl); }
    o.v = (560 + 420 * o.z + rnd(-40, 40)) * (sky === "storm" ? 1.2 : 1); o.l = 7 + 13 * o.z + rnd(-1, 2); o.a = 0.2 + 0.5 * o.z; return o;
  }
  function rain(dt: number, up: boolean) {
    const want = up ? Math.round(Math.min(190, Math.max(56, S.W / 7)) * (sky === "storm" ? 1.4 : 1) * Math.min(1, 0.12 + since / 4.5) * (0.78 + 0.22 * Math.sin(time * 0.5)) * C.much()) : 0, c = water(), U = gear.out.open > 0.5, ux = R.x - R.h * 0.13, ur = R.h * 0.46, uy = gear.out.tips.length ? Math.min(...gear.out.tips.map((q) => -q.y)) - R.h * 0.2 : R.y - R.h * 1.12;
    if (drops.length < want) drops.push(newDrop(null, drops.length < want * 0.6)); if (drops.length < want) drops.push(newDrop(null, true));
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]; d.y += d.v * dt; d.x += d.v * d.sl * dt; let g = d.g, hit = false;
      if (U && Math.abs(d.x - ux) < ur) { const k = (d.x - ux) / ur, cy = uy + k * k * R.h * 0.2; if (d.top < cy && cy < g) { g = cy; hit = true; } }
      if (d.y >= g) { if (g < S.H + 4 && d.x > 0 && d.x < S.W && Math.random() < 0.8) splash(d.x, g, (hit ? 0.55 : 0.5) + 0.45 * d.z); if (up) newDrop(d, false); else drops.splice(i, 1); continue; }
      const fade = Math.min(1, (d.y - d.top) / 46) * d.a * (light ? 0.75 : 0.62); (d.near ? front : back).add(d.x, d.y - d.l, 0.55 + 0.5 * d.z, d.l, Math.atan(d.sl), 0, fade, c);
    }
    if (wet > 0.05 && R.y >= C.floor() - 3 && C.big()) { const m = 0.14 * wet; back.add(R.x, R.y + R.h * 0.1, R.h * 0.17, R.h * 0.13, 0, 1, m, [0.95, 0.66, 0.08]); back.add(R.x, R.y + R.h * 0.02, R.h * 0.2, R.h * 0.05, 0, 1, m, [0.1, 0.5, 0.34]); }
    /* water runs down the panels and leaves from the tip of every rib */
    if (U && up) for (const q of gear.out.tips) if (Math.random() < dt * (sky === "storm" ? 3 : 1.7)) hangs.push({ p: -1, x: q.x, t: 0, T: 0, y: -q.y, v: 20, fall: true, g: R.y });
    /* the water gathers along the foot of a card, hangs, and lets go */
    wet += ((up ? 1 : 0) - wet) * Math.min(1, dt * 0.7);
    if (up && hangs.length < Math.min(26, S.roofs.length * 2) && Math.random() < dt * 7 && S.roofs.length) { const p = Math.floor(Math.random() * S.roofs.length), q = S.roofs[p]; if (q.y + q.h < C.floor() - 14 && q.y + q.h > 0) hangs.push({ p, x: q.x + rnd(16, Math.max(17, q.w - 16)), t: 0, T: rnd(1.1, 2.4), y: q.y + q.h, v: 0, fall: false, g: 0 }); }
    for (let i = hangs.length - 1; i >= 0; i--) {
      const h = hangs[i], q = S.roofs[h.p]; h.t += dt;
      if (!h.fall) { if (!q) { hangs.splice(i, 1); continue; } h.y = q.y + q.h; const k = Math.min(1, h.t / h.T); back.add(h.x, h.y + 3.4 * k, 2.7 * k, 4.4 * k, 0, 4, 0.9, c); if (k >= 1) { h.fall = true; h.g = ground(h.x, h.y + 4, 0); } }
      else { h.v += 1400 * dt; h.y += h.v * dt; back.add(h.x, h.y, 2.3, 5, 0, 4, 0.85, c); if (h.y >= h.g) { splash(h.x, h.g, 0.75, 2); hangs.splice(i, 1); } }
    }
    if (wet > 0.02) S.roofs.forEach((p, i) => { const m = 0.5 + 0.5 * Math.sin(time * 0.9 + i * 1.7); back.add(p.x + p.w * (0.22 + 0.56 * m), p.y + 0.5, p.w * 0.24, 1.4, 0, 5, 0.6 * wet, c); });
  }
  function storm(dt: number) {
    nextBolt -= dt; bolt = Math.max(0, bolt - dt * 1.9); const age = 1 - bolt; flash = bolt > 0 ? Math.max(0, 1 - age * 5) + 0.45 * Math.max(0, 1 - Math.abs(age - 0.34) * 9) : 0;
    if (nextBolt <= 0) { nextBolt = rnd(8, 13); bolt = 1; const y = -8; let x = rnd(S.W * 0.3, S.W * 0.7); const g = ground(x, 0, 0), n = 22; path = []; const walk = (x0: number, y0: number, len: number, m: number, w: number, dx: number) => { let a = x0, b = y0; for (let i = 0; i < m; i++) { const p = a, q = b; a += rnd(-9, 9) + dx; b += len / m; path.push([p, q, a, b, w * (1 - 0.5 * i / m)]); if (w > 0.9 && Math.random() < 0.16 && i < m - 4) walk(a, b, len * rnd(0.12, 0.26), 6, 0.45, rnd(-7, 7)); } return a; }; x = walk(x, y, g - y, n, 1, rnd(-1.5, 1.5)); splash(x, g, 1.3, 5); C.startle(); }
    if (bolt > 0) { const a = Math.min(1, flash * 1.5), c = light ? [0.42, 0.45, 0.72] : [0.86, 0.91, 1]; back.add(S.W / 2, S.H * 0.3, S.W * 0.52, S.H * 0.32, 0, 11, flash * (light ? 0.16 : 0.13), light ? [1, 1, 1] : [0.72, 0.8, 1]);
      for (const [x0, y0, x1, y1, w] of path) { const L = Math.hypot(x1 - x0, y1 - y0) / 2, r = Math.atan2(-(y1 - y0), x1 - x0); back.add((x0 + x1) / 2, (y0 + y1) / 2, L * 1.25, 1.15 * w, r, 6, a * (0.5 + 0.5 * w), c); if (w > 0.6) back.add((x0 + x1) / 2, (y0 + y1) / 2, L * 3, 20 * w, r, 1, a * 0.13, c); }
      S.roofs.forEach((p) => back.add(p.x + p.w / 2, p.y, p.w * 0.55, 1.1, 0, 5, a * 0.8, c)); }
  }
  function sun() {
    const c = light ? [0.93, 0.62, 0.12] : [1, 0.78, 0.38], k = level;
    if (Math.random() < 0) return; S.roofs.forEach((p, i) => { const m = (time * 0.045 + i * 0.13) % 1.3 - 0.15; const x = p.x + p.w * m; if (x > p.x && x < p.x + p.w) { const e = Math.min(1, (x - p.x) / 60, (p.x + p.w - x) / 60); back.add(x, p.y + 0.5, Math.min(90, p.w * 0.3), 1.8, 0, 5, 0.95 * k * e, c); back.add(x, p.y, Math.min(70, p.w * 0.22), 15, 0, 1, 0.3 * k * e, c); } });
    for (let i = 0; i < 26; i++) { const s = (i * 0.618) % 1, y = S.H - ((time * (10 + s * 12) + i * 97) % (S.H + 40)), x = ((i * 173.3) % S.W) + Math.sin(time * 0.5 + i) * 22; back.add(x, y, 1.7 + s * 1.3, 1.7 + s * 1.3, 0, 1, 0.75 * k * (0.5 + 0.5 * Math.sin(time * 1.3 + i * 2)), c); }
    const D = Math.hypot(S.W, S.H);
    for (let i = 0; i < 4; i++) { const w = D * (0.05 + 0.028 * (i % 3)), x = S.W * (0.94 - i * 0.19) + Math.sin(time * 0.13 + i * 2) * 26, h = S.H * (0.62 + 0.1 * (i % 2)); back.add(x - h * 0.42, h * 0.72, w * 1.5, h, -0.5, 9, (light ? 0.34 : 0.055) * k * (0.6 + 0.4 * Math.sin(time * (0.3 + i * 0.07) + i * 1.9)), light ? [1, 0.9, 0.62] : c); }
    back.add(R.x, R.y - 1, R.h * 0.62, R.h * 0.06, 0, 1, (light ? 0.4 : 0.26) * k, c);
    if (K.fan > 0.6 && Math.random() < 0.012) bits.push({ k: "bead", x: R.x + R.h * 0.24, y: R.y - R.h * 0.9, vx: rnd(14, 34), vy: -30, t: 0, T: 0.7, s: R.h * 0.017 });
  }
  function wind(dt: number, on: boolean) {
    const want = on ? Math.round(Math.min(20, Math.max(11, S.W / 60))) : 0; gust = gustNow();
    if (leaves.length < want && Math.random() < dt * 5) leaves.push({ x: -20, y: rnd(0, S.H * 0.92), vx: rnd(120, 200), vy: 0, r: rnd(0, TAU), s: rnd(8, 14), ph: rnd(0, TAU), c: Math.floor(Math.random() * 4), sit: 0, spin: rnd(-3, 3) });
    for (let i = leaves.length - 1; i >= 0; i--) {
      const l = leaves[i]; if (!on) { l.sit = Math.min(l.sit, 0.05); l.vx += 900 * dt; }
      if (l.sit > 0) { l.sit -= dt; const f = Math.sin(time * 14 + l.ph) * 0.14 * gust; layer(l).add(l.x + 1.5, l.y + 2.4, l.s * 0.95, 2.6, 0, 1, light ? 0.5 : 0.6, [0, 0, 0]); layer(l).add(l.x, l.y - l.s * 0.18, l.s * 0.42, l.s, 1.45 + f * 1.3, 3, 1, LEAF[l.c]); if (l.sit > 0.2 && gust > 0.93 && Math.random() < dt * 3) l.sit = 0.1; if (l.sit <= 0) { l.vy = -120; l.vx = 150; } continue; }
      const y0 = l.y; l.vx += (rnd(150, 210) * (0.45 + 0.9 * gust) - l.vx) * dt * 1.6; l.vy += (42 + Math.sin(time * 2.2 + l.ph) * 75 - l.vy) * dt * 1.8; l.x += l.vx * dt; l.y += l.vy * dt; l.r += (l.spin + Math.sin(time * 3 + l.ph)) * dt;
      if (l.vy > 0) for (const p of S.roofs) if (y0 <= p.y - 2 && l.y >= p.y - 2 && l.x > p.x + 12 && l.x < p.x + p.w - 12 && Math.random() < 0.6) { l.y = p.y - 2; l.sit = rnd(1.6, 4); break; }
      if (l.y > C.floor() - 3) { l.y = C.floor() - 3; if (Math.random() < 0.25) l.sit = rnd(1, 3); else l.vy = -90; }
      if (l.x > S.W + 26 || (!on && level < 0.05)) { leaves.splice(i, 1); continue; }
      { const q = Math.cos(time * 2.3 + l.ph * 3), e = 0.72 + 0.4 * (0.5 + 0.5 * Math.sin(time * 2.3 + l.ph * 3 + 0.8)); layer(l).add(l.x, l.y, l.s * (0.12 + 0.62 * Math.abs(q)), l.s * (0.8 + 0.2 * Math.abs(Math.sin(time * 1.7 + l.ph))), l.r, 3, 1, LEAF[l.c].map((v) => v * e)); }
    }
    const c = light ? [0.35, 0.4, 0.45] : [0.8, 0.86, 0.92]; for (let i = 0; i < 6; i++) { const x = ((time * (210 + i * 34) + i * 377) % (S.W + 500)) - 250, y = ((i * 0.173 + 0.04) % 1) * S.H; back.add(x, y + Math.sin(x * 0.012 + i) * 7, 120, 0.8, Math.cos(x * 0.012 + i) * -0.08, 5, 0.2 * gust * level, c); }
  }
  const layer = (l: Leaf) => (l.ph > 3 ? front : back);
  const mw = new THREE.Vector3();
  function mist(dt: number) {
    const c = light ? [0.55, 0.62, 0.68] : [0.8, 0.86, 0.93], y = C.floor(), hh = R.h;
    for (let i = 0; i < 9; i++) { const w = hh * (2 + (i % 3) * 0.6), x = ((i * 0.137 * (S.W + 2 * w) + time * (7 + (i % 4) * 4)) % (S.W + 2 * w)) - w; (i % 2 ? front : back).add(x, y - hh * (0.03 + (i % 3) * 0.1), w * 1.25, hh * (0.34 + 0.1 * (i % 2)), 0, 8, (light ? 0.62 : 0.3) * level * (i % 2 ? 0.6 : 1), c); }
    S.roofs.forEach((p, i) => { if (i % 2) back.add(p.x + p.w * (0.5 + 0.28 * Math.sin(time * 0.22 + i)), p.y - 1, p.w * 0.46, 9, 0, 8, 0.32 * level, c); });
    breath -= dt; if (breath <= 0 && K.cap > 0.7 && !(sipT > 0 && sipT < 2.2)) { breath = rnd(2.8, 3.8); N("Mouth")?.getWorldPosition(mw); for (let i = 0; i < 4; i++) puffs.push({ x: mw.x, y: -mw.y, vx: hh * (mw.x - R.x > 0 ? 1 : -1) * rnd(0.02, 0.2), vy: -hh * rnd(-0.02, 0.06), t: -i * 0.1, T: 1.3, s: hh * 0.085 }); }
    const cup = gear.out.cup; if (cup && K.cup > 0.7 && Math.random() < dt * 7) puffs.push({ x: cup.x + rnd(-0.03, 0.03) * hh, y: -cup.y - hh * 0.07, vx: rnd(-0.02, 0.05) * hh, vy: -hh * rnd(0.16, 0.24), t: 0, T: 1.7, s: hh * 0.045 });
  }
  function snow(dt: number, on: boolean) {
    const want = on ? Math.round(Math.min(200, Math.max(76, S.W / 7)) * Math.min(1, 0.2 + since / 5) * C.much()) : 0, c = light ? [0.68, 0.76, 0.86] : [0.95, 0.975, 1], gu = gustNow() - 0.4, bankC = light ? [1, 1, 1] : [0.94, 0.965, 1];
    pile = Math.max(0, Math.min(1, pile + (on && since > 3 ? dt / 34 : on ? 0 : -dt / 2.6)));
    const fresh = (f: Flake | null, first: boolean) => { const o = f || ({} as Flake); o.z = Math.random() ** 1.7; o.x = rnd(-40, S.W + 40); o.y = first ? rnd(-S.H * 0.25, S.H * 0.8) : rnd(-60, -8); o.b = 0; o.ph = rnd(0, TAU); o.s = 1.1 + 2.6 * o.z + 2.8 * o.z ** 5 + rnd(0, 0.6); o.r = rnd(-0.7, 0.7); o.g = o.z > 0.72 || Math.random() < 0.55 ? C.floor() : ground(o.x, o.y, 0.1); return o; };
    for (let i = 0; i < 3; i++) if (flakes.length < want) flakes.push(fresh(null, flakes.length < want * 0.8));
    for (let i = flakes.length - 1; i >= 0; i--) {
      const f = flakes[i], v = 24 + 46 * f.z; f.y += v * (0.85 + 0.15 * Math.sin(time * 1.1 + f.ph)) * dt; f.x += (Math.sin(time * (0.7 + 0.25 * f.z) + f.ph) * 15 + Math.sin(time * 0.33 + f.ph * 2) * 9 + gu * 34 * (0.4 + f.z)) * dt;
      if (f.y >= f.g || f.x < -60 || f.x > S.W + 60) { if (on) fresh(f, false); else flakes.splice(i, 1); continue; }
      f.b += dt; const k = Math.min(1, f.b / 1.4, (f.g - f.y) / 14) * (on ? 1 : LV.snow), far = f.s > 4.6 ? 0.62 : 1; (f.z > 0.72 ? front : back).add(f.x, f.y, f.s * (0.86 + 0.14 * Math.cos(time * 1.3 + f.ph)), f.s, time * f.r + f.ph, 14, (0.45 + 0.5 * f.z) * k * far, c);
    }
    if (pile > 0.01) {
      const e = pile * (2 - pile), y = C.floor(); S.roofs.forEach((p) => { if (p.w < 46 || p.y < 4) return; const h = 1.4 + Math.min(8, p.h * 0.12 + 3) * e; if (light) back.add(p.x + p.w / 2, p.y - h * 0.5, p.w / 2 + 3, h * 1.7, 0, 5, 0.13 * Math.min(1, pile * 5), [0.4, 0.46, 0.55]); back.add(p.x + p.w / 2, p.y + 3 - h, p.w / 2, h, (p.s || 0) * TAU, 13, Math.min(1, pile * 6), bankC); });
      if (C.big()) { const h = 2 + R.h * 0.045 * e; back.add(S.W / 2, y + 3 - h, S.W / 2 + 40, h, 0, 13, Math.min(1, pile * 6), bankC); }
      /* steps pressed into the floor's snow */
      if (C.big() && R.y > y - 3 && Math.abs(R.x - lastPrint) > R.h * 0.17) { lastPrint = R.x; side = -side; prints.push({ x: R.x + side * R.h * 0.02, t: 0, l: side }); if (prints.length > 26) prints.shift(); }
    }
    for (let i = prints.length - 1; i >= 0; i--) { const p = prints[i]; p.t += dt * (on ? 1 : 6); if (p.t > 14) { prints.splice(i, 1); continue; } back.add(p.x, C.floor() - 1.5 + p.l * 1.2, R.h * 0.052, 2.4, 0, 6, 0.42 * pile * (1 - p.t / 14), light ? [0.46, 0.58, 0.76] : [0.4, 0.52, 0.72]); }
    /* a flake finds the open mitten, sits a moment, and is gone */
    if (act === "flake" && actT > 0.5) { const p = handAt(), k = up01(0.5, 2.3, actT), q = 1 - up01(3.0, 3.7, actT), hh = R.h; front.add(p.x + Math.sin(actT * 2.2) * hh * 0.1 * (1 - k), -p.y - hh * 0.06 - (1 - k) * hh * 0.85, hh * 0.052 * q, hh * 0.052 * q, actT * 0.7 * (1 - k), 12, 0.98 * q * up01(0.5, 0.9, actT), light ? [0.42, 0.58, 0.82] : [1, 1, 1]); }
    if (act === "ball" && actT > 0.4 && !ball && actT < 1.6) { const p = handAt(), z = R.h * 0.052 * up01(0.4, 1, actT); front.add(p.x, -p.y - z * 0.3, z, z, 0, 6, 1, [0.92, 0.96, 1]); }
    if (ball) { const b = ball; b.t += dt; b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; front.add(b.x, b.y, R.h * 0.052, R.h * 0.052, 0, 6, 1, light ? [0.74, 0.83, 0.95] : [0.95, 0.98, 1]); if (b.t > 0.74) { for (let i = 0; i < 18; i++) bits.push({ k: "bead", x: b.x, y: b.ty, vx: rnd(-150, 150) + b.vx * 0.12, vy: rnd(-190, -30), t: 0, T: rnd(0.4, 0.8), s: rnd(1, 3), w: true }); marks.push({ x: b.x, y: b.ty, t: 0, s: R.h * 0.12 }); ball = null; } }
    for (let i = marks.length - 1; i >= 0; i--) { const m = marks[i]; m.t += dt; if (m.t > 7) { marks.splice(i, 1); continue; } const h = R.h * 0.04 * up01(0, 0.15, m.t); back.add(m.x, m.y - h + 1.5, m.s, h, 0, 13, 1 - up01(5, 7, m.t), bankC); }
    breath -= on ? dt : 0; if (on && breath <= 0 && K.cap > 0.9) { breath = rnd(3, 4.2); N("Mouth")?.getWorldPosition(mw); for (let i = 0; i < 4; i++) puffs.push({ x: mw.x, y: -mw.y, vx: R.h * (mw.x - R.x > 0 ? 1 : -1) * rnd(0.02, 0.2), vy: -R.h * rnd(-0.02, 0.06), t: -i * 0.1, T: 1.3, s: R.h * 0.08 }); }
  }
  function night(dt: number) {
    const c = light ? [0.55, 0.52, 0.02] : [0.82, 0.95, 0.35], want = Math.min(16, Math.max(9, Math.round(S.W / 80)));
    while (flies.length < want) flies.push({ x: rnd(0, S.W), y: rnd(0, S.H), ph: rnd(0, TAU), tx: rnd(0, S.W), ty: rnd(0, S.H), t: 0 });
    flies.forEach((f, i) => { f.t -= dt; if (f.t <= 0) { f.t = rnd(3, 7); const p = i % 2 && S.roofs.length ? S.roofs[Math.floor(Math.random() * S.roofs.length)] : null; if (p) { f.tx = p.x + rnd(0.1, 0.9) * p.w; f.ty = p.y - 2; } else if (i % 4 === 0) { f.tx = R.x + rnd(-1.4, 1.4) * R.h; f.ty = R.y - rnd(0.3, 1.5) * R.h; } else { f.tx = rnd(0, S.W); f.ty = rnd(0, S.H); } }
      const e = Math.min(1, dt * 0.8); f.x += (f.tx - f.x) * e + Math.sin(time * 1.7 + f.ph) * 10 * dt; f.y += (f.ty - f.y) * e + Math.cos(time * 2.1 + f.ph) * 10 * dt; const bl = (time * (0.24 + 0.05 * Math.sin(f.ph * 5)) + f.ph) % 1, b = level * (0.05 + 0.95 * (bl < 0.1 ? bl / 0.1 : Math.exp(-(bl - 0.1) * 6))); front.add(f.x, f.y, 13, 13, 0, 1, 0.55 * b, c); front.add(f.x, f.y, 1.9, 1.9, 0, 6, b, light ? [0.8, 0.55, 0.05] : [1, 0.96, 0.72]); });
    const top = Math.min(S.H * 0.3, S.roofs.length ? Math.max(40, Math.min(...S.roofs.map((p) => (p.y > 30 ? p.y : 1e9)))) : S.H * 0.5), sc = light ? [0.35, 0.42, 0.66] : [0.92, 0.95, 1];
    for (let i = 0; i < 22; i++) back.add(hash(i) * S.W, hash(i + 40) * top, 4 + (i % 3) * 1.6, 4 + (i % 3) * 1.6, 0, 7, level * (0.25 + 0.6 * Math.abs(Math.sin(time * 0.7 + i * 1.9))), sc);
    star -= dt; if (star < 0) { star = rnd(6, 10); starAt = [rnd(0.25, 0.6) * S.W, rnd(0.1, 0.4) * top, 0]; } if (starAt[2] < 1) { starAt[2] += dt * 1.3; const k = starAt[2]; back.add(starAt[0] + k * 240, starAt[1] + k * 46, 46, 1.5, -0.19, 5, Math.sin(Math.min(1, k) * Math.PI) * 0.95, sc); }
    if (gear.out.lamp) { const f = 1 + 0.05 * Math.sin(time * 11) + 0.04 * Math.sin(time * 17.3), w = light ? [0.95, 0.6, 0.18] : [1, 0.62, 0.24]; back.add(lx, ly, R.h * 0.95 * f, R.h * 0.9 * f, 0, 1, 0.3 * K.lamp * f, w); front.add(lx, ly, R.h * 0.16 * f, R.h * 0.18 * f, 0, 1, 0.55 * K.lamp * f, [1, 0.8, 0.45]); back.add(lx, R.y, R.h * 0.8, R.h * 0.07, 0, 1, 0.55 * K.lamp * f, w); }
  }
  function update(dt: number) {
    time += dt; since += dt; for (const k of Object.keys(LV) as Sky[]) { LV[k] += ((k === sky && k !== "off" ? 1 : 0) - LV[k]) * Math.min(1, dt * 1.8); if (k !== sky && LV[k] < 0.004) LV[k] = 0; }
    back.mat.uniforms.t.value = front.mat.uniforms.t.value = time; if (sky !== "storm") flash = 0; if (S.reduce) { back.flush(); front.flush(); return; }
    rain(dt, raining()); if (sky === "storm") storm(dt); else if (bolt > 0) bolt = 0;
    if ((level = LV.sun)) sun(); level = LV.wind; if (level || leaves.length) wind(dt, sky === "wind"); if ((level = LV.mist)) mist(dt); if ((level = LV.night)) night(dt); if (LV.snow || flakes.length || pile > 0) snow(dt, sky === "snow");
    const c = water();
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t >= b.T) { bits.splice(i, 1); continue; } if (b.t < 0) continue; const k = b.t / b.T; if (b.k === "ring") front.add(b.x, b.y, b.s * (0.25 + k), b.s * (0.25 + k) * 0.3, 0, 2, 0.6 * (1 - k), c); else { b.vy += (b.w ? 330 : 520) * dt; b.x += b.vx * dt; b.y += b.vy * dt; front.add(b.x, b.y, b.s, b.s, 0, 6, 0.85 * (1 - k * k), b.w ? (light ? [0.6, 0.71, 0.88] : [0.95, 0.98, 1]) : c); } }
    const m = light ? [0.5, 0.56, 0.62] : [0.92, 0.95, 1];
    for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.t += dt; if (p.t >= p.T) { puffs.splice(i, 1); continue; } if (p.t < 0) continue; const k = p.t / p.T; p.x += p.vx * dt * (1 - k * 0.6); p.y += p.vy * dt; front.add(p.x, p.y, p.s * (0.6 + 1.9 * k), p.s * (0.8 + 2.3 * k), Math.sin(p.x * 0.05 + time) * 0.4, 8, 0.3 * Math.sin(Math.sqrt(k) * Math.PI), m); }
    back.flush(); front.flush();
  }
  const ACTS: Record<Sky, Record<string, number> | null> = { off: null,
    rain: { walk: 3, puddle: 2.6, lookup: 1.6, hover: 0.8, perch: 1.2, wave: 0.6 }, storm: { walk: 2.4, lookup: 2, puddle: 1 }, sun: { walk: 1.6, fanself: 3.4, wave: 0.7, sit: 1.6 },
    wind: { walk: 3, catch: 2, lookup: 1, stay: 1 }, mist: { sipping: 3.4, walk: 1.6, lookup: 0.6 }, night: { gaze: 3.4, perch: 2.6, walk: 1.4, lookup: 1.2 }, snow: { walk: 2.6, snowcatch: 2.4, snowball: 2, shake: 1.3, lookup: 1, perch: 0.8 } };
  return { set(k: Sky, l: boolean) { light = l; if (k !== sky) { sky = k; since = worn = 0; act = ""; nextBolt = 2.6; star = 2; } }, get sky() { return sky; }, acts: () => ACTS[sky], tall: () => (sky === "rain" || sky === "storm" ? 1.42 : sky === "sun" || sky === "mist" || sky === "snow" ? 1.22 : 1), play: (a: "flake" | "ball" | "shake") => { act = a; actT = 0; ball = null; }, probe: () => ({ K: { ...K }, P: { ...gear.P } }), update, pose, unpose, dress, lean, shiver, burst, busy: () => sky !== "off" || gear.busy || pile > 0 || drops.length + bits.length + leaves.length + flakes.length > 0 || Object.values(LV).some((v) => v > 0), sit: false };
}
