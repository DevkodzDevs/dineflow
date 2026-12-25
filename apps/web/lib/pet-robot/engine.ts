/**
 * The pet robot's engine (the `pet-robot` add-on, 2026-12-23).
 *
 * It runs in a worker of its own and draws into the page's canvas from there (an OffscreenCanvas), so the app's thread never
 * waits for it: a slow robot frame cannot delay a tap, and a busy app cannot make the robot stutter. Where a device cannot
 * draw 3-D in a worker, the page loads this same file on its own thread instead, and then the robot steps aside for every
 * tap, key and busy moment, and drops to 30 frames a second if its own work grows (lib/pet-robot/host.ts).
 *
 * It never reads or touches the page. The page tells it where the text, buttons and cards are, where the finger is and
 * what just happened (types.ts); it answers only with short lines. Nine outfits, each its own file under public/robot/:
 * loaded the first time they are worn, made ready to draw before they show, at most four kept (two on a small device).
 *
 * Measured in the preview before it came into the app (4x slowed CPU, 30 s of taps): app frames over 20 ms 0.0% with the
 * robot in its worker (robot off: 0.0%); 0.6% on the page's thread. Eight minutes on: memory flat, 60 frames a second.
 */
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Outfit } from "@/lib/petRobot";
import type { Sky } from "@/lib/weather/sky";
import { makeWeather } from "./weather";
import type { EnginePort, PetEnv, PetMode, Perch, Look, ToEngine, ReactKind, PetStats } from "./types";

const inWorker = typeof document === "undefined";
type Pt = { x: number; y: number };
type Spot = Pt & { name?: string; b?: number };
type Rest = { MH: number; x: number; y: number; neck: THREE.Quaternion; eyes: THREE.Vector3[] };
type Air = { x0: number; x1: number; y0: number; y1: number };
type Mode = {
  size: (W: number, H: number) => number; floor: (W: number, H: number) => number; xr: (W: number, H: number, h: number) => [number, number];
  air: (W: number, H: number, h: number) => Air; perch?: boolean; walk: number; fly: number; nap: number; avoid?: boolean; come?: boolean;
  acts: Record<string, number>; wander: string; label: () => string; start: number; enter?: [string, number, string]; login?: boolean;
};
type FlameMesh = THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
type Jet = { g: THREE.Group; fl: THREE.Group; noz: THREE.Group; outerF: FlameMesh; core: FlameMesh; glow: THREE.Sprite; seed: number; acc: number; last: THREE.Vector3 | null; lean: THREE.Vector3; burst: number };

type Bone = { o: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 };
/** the joints the sleeping pose turns */
const BONES = ["Hips", "Hip_L", "Hip_R", "Knee_L", "Knee_R", "Shoulder_L", "Shoulder_R"];
/** the parts each outfit file measures once: kept beside the file, not on it */
const restOf = new WeakMap<GLTF, Rest>(), cullOf = new WeakMap<GLTF, THREE.Mesh[]>();
const textures = (mat: THREE.Material): THREE.Texture[] => {
  const out: THREE.Texture[] = [], bag = mat as unknown as Record<string, unknown>;
  for (const k in bag) { const v = bag[k] as THREE.Texture | null; if (v && (v as { isTexture?: boolean }).isTexture) out.push(v); }
  return out;
};
const mats = (m: THREE.Object3D): THREE.Material[] => { const x = (m as THREE.Mesh).material; return x ? ([] as THREE.Material[]).concat(x) : []; };

/** A meshopt decoder that hands each buffer to meshopt.worker.ts (the page's thread only — see the outfit loader below). */
function workerDecoder() {
  let w: Worker | null = null, id = 0;
  const waits = new Map<number, { res: (b: Uint8Array) => void; rej: (e: Error) => void }>();
  const failAll = (why: string) => { waits.forEach((x) => x.rej(new Error(why))); waits.clear(); };
  const get = () => {
    if (w) return w;
    w = new Worker(new URL("./meshopt.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<{ id: number; out?: Uint8Array; error?: string }>) => {
      const x = waits.get(e.data.id); if (!x) return; waits.delete(e.data.id);
      if (e.data.out) x.res(e.data.out); else x.rej(new Error(e.data.error || "unpack failed"));
    };
    w.onerror = (e) => { e.preventDefault(); failAll("unpacker stopped"); w?.terminate(); w = null; };
    return w;
  };
  return {
    supported: true, ready: Promise.resolve(),
    decodeGltfBufferAsync(count: number, stride: number, source: Uint8Array, mode: string, filter?: string): Promise<Uint8Array> {
      return new Promise((res, rej) => {
        const k = ++id; waits.set(k, { res, rej });
        const copy = source.slice();   // the file's own buffer stays here; the copy goes over
        try { get().postMessage({ id: k, count, stride, source: copy, mode, filter }, [copy.buffer]); } catch (e) { waits.delete(k); rej(e as Error); }
      });
    },
    dispose() { failAll("stopped"); w?.terminate(); w = null; },
  };
}

/** `decoder`: the real meshopt decoder, handed in by worker.ts only. Imported in this file it would compile its WebAssembly
    as soon as the module loads, which on the page's thread the CSP refuses (a logged error), so this file never imports it. */
export function boot(port: EnginePort, decoder?: typeof MeshoptDecoder) {
  /* what the page has told it */
  const S: PetEnv & { hold: number; look: Look; lid: boolean; rects: Float32Array; perches: Perch[]; roofs: Perch[] } = {
    mode: "orders", want: "waiter", psize: "small", pace: "normal", pet: true, vis: true, W: 800, H: 500, dpr: 1, pad: 0, left: 0, right: 0, reduce: false, files: {}, low: false,
    hold: 0, look: null, lid: false, rects: new Float32Array(0), perches: [], roofs: [],
  };
  let said = "", labelled = "", listening = false, skyNow: Sky = "off", skyLight = false;
  type Api = { weather: (k: Sky, l: boolean) => void; react: (k: ReactKind, x: number, y: number, l?: string) => void; mode: (k: PetMode) => void; enter: () => void; resize: (force?: boolean) => void; pace: () => void;
    wear: (o: Outfit, why?: string) => void; perform: (n: string) => void; visit: (x: number, y: number, id: number, l: string) => void; listen: (on: boolean) => void; ptr: (m: Extract<ToEngine, { t: "ptr" }>) => void; key: () => void; loop: () => void;
    stats: () => PetStats; kill: () => void; lose: () => void };
  let E: Api | null = null, unpacker: ReturnType<typeof workerDecoder> | null = null;
  const say = (t: string) => { if (t && t !== said) { said = t; port.post({ t: "say", s: t }); } };
  const label = (t: string) => { if (t !== labelled) { labelled = t; port.post({ t: "size", s: t }); } };

  port.on = (m) => {
    switch (m.t) {
      case "init": return init(m.canvas, m.s);
      case "dom": S.rects = m.rects; S.perches = m.perches; S.roofs = m.roofs || []; return;
      case "slide": for (const p of S.roofs) p.y += m.dy; return;
      case "look": S.look = m.v; S.lid = m.lid; return;
      case "view": S.W = m.W; S.H = m.H; S.dpr = m.dpr; S.pad = m.pad; S.left = m.left; S.right = m.right; E?.resize(m.force); return;
      case "vis": S.vis = m.v; E?.loop(); return;
      case "pet": S.pet = m.on; if (E) { if (m.on) E.enter(); E.loop(); } return;
      case "mode": S.mode = m.k; E?.mode(m.k); return;
      case "wear": S.want = m.o; E?.wear(m.o, m.why); return;
      case "psize": S.psize = m.v; E?.resize(); return;
      case "pace": S.pace = m.v; E?.pace(); return;
      case "react": E?.react(m.kind, m.x, m.y, m.label); return;
      case "perform": E?.perform(m.name); return;
      case "visit": if (E) E.visit(m.x, m.y, m.id, m.label); else port.post({ t: "arrived", id: m.id }); return;
      case "listen": listening = m.on; E?.listen(m.on); return;
      case "ptr": E?.ptr(m); return;
      case "key": E?.key(); return;
      case "weather": skyNow = m.k; skyLight = m.light; E?.weather(m.k, m.light); return;
      case "stats": port.post({ t: "stats", ...(E ? E.stats() : { st: "loading" as const }) }); return;
      /* the page asks it to step aside for a moment (a tap, a key, a busy app): nothing is updated or drawn until then */
      case "yield": S.hold = Math.max(S.hold, performance.now() + m.ms); return;
      case "kill": S.pet = false; unpacker?.dispose(); E?.kill(); if (inWorker) (self as unknown as { close: () => void }).close(); return;
      case "lose": E?.lose(); return;
    }
  };

  function init(canvas: HTMLCanvasElement | OffscreenCanvas, s: PetEnv) {
    Object.assign(S, s);
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); }
    catch { port.post({ t: "nogl" }); return; }
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); S.pet = false; port.post({ t: "lost" }); });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    const hemi = new THREE.HemisphereLight(0xfff4e0, 0x1a1f28, 0.5); scene.add(hemi);
    const keyL = new THREE.DirectionalLight(0xffffff, 1.5); keyL.position.set(-1.2, 2, 3); scene.add(keyL);
    const rim = new THREE.DirectionalLight(0xffcf86, 1.3); rim.position.set(2.5, 1.5, -2); scene.add(rim);
    scene.matrixWorldAutoUpdate = false; /* updated once a frame by the frame loop, before the hidden parts are skipped */
    const cam = new THREE.OrthographicCamera(0, 1, 0, -1, 1, 8000);
    cam.position.z = 4000;

    /* quality: sharp on a big screen without drawing millions of pixels; steps down by itself on a slow device */
    const Q = { work: 0, busy: false, tier: S.low ? 2 : 0, cap: false, n: 0, slow: 0, t0: 0, good: 0, down: 0, frames: 0, fps: 0, f0: 0, err: 0 };
    const pr = () => Math.max(0.75, Math.min(S.dpr, 2, Math.sqrt(3.2e6 / Math.max(1, S.W * S.H))) * [1, 0.8, 0.65, 0.65][Q.tier]);

    function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) => void) {
      let c: HTMLCanvasElement | OffscreenCanvas;
      if (typeof OffscreenCanvas !== "undefined") c = new OffscreenCanvas(w, h);
      else { c = document.createElement("canvas"); c.width = w; c.height = h; }
      const x = c.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
      if (x) draw(x);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    }
    const goldM = new THREE.MeshStandardMaterial({ color: 0xc99a45, metalness: 0.85, roughness: 0.32 });
    const darkM = new THREE.MeshStandardMaterial({ color: 0x15161b, metalness: 0.7, roughness: 0.35 });
    const glowTex = canvasTex(128, 128, (x) => { const r = x.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(255,236,190,1)"); r.addColorStop(0.25, "rgba(255,170,70,.55)"); r.addColorStop(1, "rgba(255,90,20,0)"); x.fillStyle = r; x.fillRect(0, 0, 128, 128); });
    const flameGeo = new THREE.CylinderGeometry(1, 0.12, 1, 28, 10, true); flameGeo.translate(0, -0.5, 0); /* top at 0, tip at -1 */
    const cupGeo = new THREE.CylinderGeometry(0.15, 0.2, 0.12, 32, 1, true), ringGeo = new THREE.TorusGeometry(0.2, 0.035, 12, 40);
    const flameMat = (c0: number, c1: number, c2: number, alpha: number, add: boolean) => new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uP: { value: 0 }, uA: { value: alpha }, c0: { value: new THREE.Color(c0) }, c1: { value: new THREE.Color(c1) }, c2: { value: new THREE.Color(c2) } },
      vertexShader: `uniform float uT; varying float vV; varying vec3 vN;
        void main() {
          vV = -position.y; vec3 p = position;
          p.xz *= 1.0 + 0.11 * sin(uT * 41.0 + vV * 9.0) + 0.06 * sin(uT * 67.0 - vV * 15.0);
          vN = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform float uT, uP, uA; uniform vec3 c0, c1, c2; varying float vV; varying vec3 vN;
        void main() {
          float v = clamp(vV, 0.0, 1.0);
          vec3 col = v < 0.3 ? mix(c0, c1, v / 0.3) : mix(c1, c2, (v - 0.3) / 0.7);
          float edge = pow(abs(vN.z), 1.4);
          float flick = 0.82 + 0.18 * sin(uT * 53.0 + v * 22.0);
          float a = uA * uP * (1.0 - smoothstep(0.45, 1.0, v)) * edge * flick;
          gl_FragColor = vec4(col, a);
        }`,
      transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

    /* sparks live in the scene (screen pixels), so they trail behind as the robot moves; one set for every outfit */
    const FX = (() => {
      const MAX = 180, pos = new Float32Array(MAX * 3), life = new Float32Array(MAX), size = new Float32Array(MAX);
      const vel = new Float32Array(MAX * 2), age = new Float32Array(MAX), max = new Float32Array(MAX).fill(1);
      const pg = new THREE.BufferGeometry();
      pg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); pg.setAttribute("aLife", new THREE.BufferAttribute(life, 1)); pg.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: { uPR: { value: 1 } },
        vertexShader: `attribute float aLife; attribute float aSize; uniform float uPR; varying float vL;
          void main() { vL = aLife; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uPR * (0.35 + 0.65 * aLife); }`,
        fragmentShader: `varying float vL;
          void main() { float r = length(gl_PointCoord - 0.5); if (r > 0.5 || vL <= 0.0) discard;
            float a = smoothstep(0.5, 0.0, r) * vL; vec3 c = mix(vec3(0.95, 0.3, 0.08), vec3(1.0, 0.88, 0.55), vL * vL);
            gl_FragColor = vec4(c * a, a); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Points(pg, mat); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
      let next = 0, alive = 0;
      const dirty = () => { pg.attributes.position.needsUpdate = true; pg.attributes.aLife.needsUpdate = true; pg.attributes.aSize.needsUpdate = true; };
      function spark(x: number, y: number, z: number, vx: number, vy: number, s: number, l: number) {
        const k = next; next = (next + 1) % MAX;
        pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; vel[k * 2] = vx; vel[k * 2 + 1] = vy; size[k] = s; age[k] = 0; max[k] = l; life[k] = 1; alive = MAX;
      }
      function update(dt: number) {
        if (!alive) return; /* nothing in the air: no work, no upload */
        let n = 0;
        for (let k = 0; k < MAX; k++) {
          if (life[k] <= 0) continue;
          age[k] += dt; life[k] = Math.max(0, 1 - age[k] / max[k]); if (life[k] > 0) n++;
          const d = Math.max(0, 1 - dt * 2.8); vel[k * 2] *= d; vel[k * 2 + 1] *= d;
          pos[k * 3] += vel[k * 2] * dt; pos[k * 3 + 1] += vel[k * 2 + 1] * dt;
        }
        alive = n; dirty();
      }
      function clear() { life.fill(0); age.fill(9); alive = 0; pg.attributes.aLife.needsUpdate = true; }
      /* a ring of sparks round the body: the change of outfit */
      function puff(x: number, y: number, z: number, px: number) {
        for (let i = 0; i < 34; i++) {
          const a = Math.random() * Math.PI * 2, sp = px * (2 + Math.random() * 2.5);
          spark(x + Math.cos(a) * px * 0.5, y + Math.sin(a) * px * 0.9, z + 50, Math.cos(a) * sp, Math.sin(a) * sp, px * (0.25 + Math.random() * 0.25), 0.45 + Math.random() * 0.4);
        }
      }
      return { spark, update, clear, puff, pr: (v: number) => { mat.uniforms.uPR.value = v; } };
    })();

    /* boosters: a jet under each shoe, only while it flies. The nozzle pops out of the sole; a layered flame (white-hot at
       the nozzle, gold, then orange, fading out) is turned every frame to point down the screen, leaning back against the
       way it moves; a warm glow; sparks that stream down and stay behind. */
    function boosters(N: (n: string) => THREE.Object3D | undefined) {
      const jets: Jet[] = [];
      ["Foot_L", "Foot_R"].forEach((name, i) => {
        const foot = N(name); if (!foot) return;
        const own = N(i ? "Jet_R" : "Jet_L"); if (own) own.visible = false; /* the model's own jet never shows; ours replaces it */
        const g = new THREE.Group(); g.position.set(0, -0.3, 0.06); foot.add(g);
        const noz = new THREE.Group(); g.add(noz);
        const cup = new THREE.Mesh(cupGeo, darkM); cup.position.y = -0.04; noz.add(cup);
        const ring = new THREE.Mesh(ringGeo, goldM); ring.rotation.x = Math.PI / 2; ring.position.y = -0.1; noz.add(ring);
        const fl = new THREE.Group(); fl.position.y = -0.1; g.add(fl);
        const outerF = new THREE.Mesh(flameGeo, flameMat(0xfff3d6, 0xffb23e, 0xff4a12, 0.95, false)); outerF.renderOrder = 2; fl.add(outerF);
        const core = new THREE.Mesh(flameGeo, flameMat(0xd8f0ff, 0xffffff, 0xffd27a, 0.9, true)); core.renderOrder = 3; fl.add(core);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); glow.position.y = -0.2; glow.renderOrder = 4; fl.add(glow);
        g.visible = false;
        jets.push({ g, fl, noz, outerF, core, glow, seed: i * 1.7, acc: 0, last: null, lean: new THREE.Vector3(), burst: 0 });
      });
      let P = 0, was = 0;
      const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), dn = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0), want = new THREE.Quaternion(), vv = new THREE.Vector3();
      /* target: 0 on the ground, 1 climbing, softer going down or hovering; px = screen pixels per model unit */
      function update(dt: number, target: number, now: number, px: number) {
        P += (target - P) * (1 - Math.exp(-dt * (target > P ? 10 : 5)));
        if (P < 0.004 && target === 0) P = 0;
        const on = P > 0.01, t = now / 1000;
        if (on && was <= 0.05 && target > 0) jets.forEach((j) => (j.burst = 1)); /* a puff on take-off */
        was = P;
        for (const j of jets) {
          j.g.visible = on; if (!on) { j.last = null; continue; }
          const f = 0.9 + 0.1 * Math.sin(t * 31 + j.seed) + 0.06 * Math.sin(t * 73 + j.seed * 3);
          j.noz.scale.set(1, Math.min(1, P * 3), 1);
          const L = 2.6 * (0.55 + 0.45 * P) * f;
          j.outerF.scale.set(0.3, L, 0.3); j.core.scale.set(0.15, L * 0.48, 0.15);
          j.outerF.material.uniforms.uT.value = j.core.material.uniforms.uT.value = t + j.seed;
          j.outerF.material.uniforms.uP.value = j.core.material.uniforms.uP.value = Math.min(1, P * 1.3);
          j.glow.scale.setScalar(1.7 * (0.7 + 0.3 * P) * f); j.glow.material.opacity = Math.min(1, P * 1.2);
          j.fl.getWorldPosition(wp);
          if (j.last && dt > 0) { vv.subVectors(wp, j.last).divideScalar(dt * px * 4); vv.z = 0; if (vv.length() > 0.6) vv.setLength(0.6); j.lean.lerp(vv, 1 - Math.exp(-dt * 6)); }
          j.last = (j.last || new THREE.Vector3()).copy(wp);
          dn.copy(DOWN).sub(j.lean).normalize();
          j.g.getWorldQuaternion(wq); want.setFromUnitVectors(DOWN, dn); j.fl.quaternion.copy(wq.invert().multiply(want));
          const n = j.burst ? 14 : 0; j.acc += dt * 55 * P;
          let k = Math.floor(j.acc) + n; j.acc -= Math.floor(j.acc); j.burst = 0;
          while (k-- > 0) {
            const sp = px * (n && k < n ? 1.2 : 2.4 + Math.random()) * (0.6 + 0.4 * P), sw = (Math.random() - 0.5) * (n && k < n ? 2.2 : 0.5);
            FX.spark(wp.x + dn.x * px * 0.35, wp.y + dn.y * px * 0.35, wp.z, (dn.x + sw) * sp, dn.y * sp, px * (0.16 + Math.random() * 0.14), 0.25 + Math.random() * 0.3);
          }
        }
      }
      function dispose() {
        for (const j of jets) { j.g.parent?.remove(j.g); j.outerF.material.dispose(); j.core.material.dispose(); j.glow.material.dispose(); }
      }
      return { update, dispose };
    }

    /* each outfit is its own robot file: loaded the first time a screen needs it, made ready to draw (textures sent to the
       graphics card, shaders built) before it ever shows, then kept, so a change of outfit is one smooth frame. Its geometry
       is packed (meshopt, a WebAssembly decoder): in the robot's own worker it is unpacked right here; on the page's thread
       the app's CSP will not compile WebAssembly, so a small worker of its own unpacks it (meshopt.worker.ts). The decoder's
       built-in helper workers are not used: they are made from its own source text, which the minifier breaks. */
    const mb = (n: number) => (n / 1048576).toFixed(1);
    unpacker = decoder ? null : workerDecoder();
    const loader = new GLTFLoader().setMeshoptDecoder(decoder || (unpacker as unknown as typeof MeshoptDecoder));
    const quiet = !inWorker && typeof requestIdleCallback === "function" ? (f: () => void) => requestIdleCallback(f, { timeout: 250 }) : (f: () => void) => setTimeout(f, 0);
    if (inWorker) loader.register((parser) => {
      /* a worker has no <img>: decode every picture as an ImageBitmap (browsers that would use <img> for it, like Safari, too) */
      if (!(parser.textureLoader as THREE.ImageBitmapLoader).isImageBitmapLoader) {
        const l = new THREE.ImageBitmapLoader(parser.options.manager);
        l.setRequestHeader((parser.options as { requestHeader?: Record<string, string> }).requestHeader || {}); parser.textureLoader = l;
      }
      return { name: "df_bitmaps" };
    });
    const cache: Partial<Record<Outfit, GLTF>> = {}, waiting: Partial<Record<Outfit, ((g: GLTF) => void)[] | null>> = {};
    /* nine outfits: at most four stay loaded; the one worn longest ago is let go (geometry, pictures and all), never the one
       on now or the one the page asked for, and it simply loads again if it is wanted later */
    const KEEP = S.low ? 2 : 4, kept: Outfit[] = [];
    function keep(o: Outfit) {
      const i = kept.indexOf(o); if (i >= 0) kept.splice(i, 1); kept.push(o);
      while (kept.length > KEEP) { const old = kept.find((k) => k !== o && k !== S.want); if (!old) break; kept.splice(kept.indexOf(old), 1); drop(old); }
    }
    function drop(o: Outfit) {
      const g = cache[o]; delete cache[o]; if (!g) return;
      const seen = new Set<object>();
      g.scene.traverse((m) => {
        const mesh = m as THREE.Mesh & THREE.SkinnedMesh;
        mesh.geometry?.dispose();
        if (mesh.isSkinnedMesh) mesh.skeleton?.dispose();
        for (const mat of mats(m)) {
          if (seen.has(mat)) continue; seen.add(mat);
          for (const v of textures(mat)) {
            if (seen.has(v)) continue; seen.add(v); v.dispose();
            const img = v.image as { close?: () => void } | null; img?.close?.();
          }
          mat.dispose();
        }
      });
    }
    function prepare(g: GLTF) {
      const tex = new Set<THREE.Texture>();
      g.scene.traverse((m) => {
        if (!(m as THREE.Mesh).isMesh) return; m.frustumCulled = false;
        for (const mat of mats(m)) textures(mat).forEach((t) => tex.add(t));
      });
      /* one picture per quiet moment, so no single frame carries all of them */
      const list = [...tex];
      const up = new Promise<void>((res) => { const step = () => { const t = list.shift(); if (!t) return res(); try { renderer.initTexture(t); } catch { /* drawn on first use */ } quiet(step); }; quiet(step); });
      return up.then(() => renderer.compileAsync(g.scene, cam, scene)).catch(() => undefined);
    }
    function getOutfit(o: Outfit, cb: (g: GLTF) => void) {
      const c = cache[o]; if (c) return cb(c);
      const w = waiting[o]; if (w) { w.push(cb); return; }
      const file = S.files[o]; if (!file) return;
      waiting[o] = [cb]; const first = !E;
      loader.load(file.url, (g) => { void prepare(g).then(() => { cache[o] = g; const ws = waiting[o] || []; waiting[o] = null; ws.forEach((f) => f(g)); }); },
        (e) => { if (first) port.post({ t: "load", s: e.total ? "Loading the robot… " + mb(e.loaded) + " of " + mb(e.total) + " MB" : "Loading the robot… " + mb(e.loaded) + " MB" }); },
        () => { waiting[o] = null; if (first) port.post(inWorker ? { t: "nogl" } : { t: "fail", s: "The robot file could not load." }); else say("The " + file.name + " outfit could not load"); }); /* in a worker, a first failure hands over to the page thread, which tries once more */
    }
    const o0 = S.want; getOutfit(o0, (g) => { build(g, o0); if (S.want !== o0) E?.wear(S.want); });

    /* ---- the robot and its brain ---- */
    function build(g0: GLTF, o0: Outfit) {
      const outer = new THREE.Group(), inner = new THREE.Group();
      outer.add(inner); scene.add(outer); outer.rotation.x = 0.26;
      /* soft shadow on the floor */
      const sh = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (x) => { const r = x.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(0,0,0,.55)"); r.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = r; x.fillRect(0, 0, 128, 128); }), transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.005; sh.renderOrder = -1; outer.add(sh);
      const qLook = new THREE.Quaternion(), eLook = new THREE.Euler(0, 0, 0, "YXZ");
      let moved = false;
      let WX: ReturnType<typeof makeWeather> | null = null;
      let shrink: THREE.Mesh[] = [], root: THREE.Object3D | null = null, mixer: THREE.AnimationMixer | null = null, acts: Record<string, THREE.AnimationAction> = {};
      let neck: THREE.Object3D | null = null, neckQ0 = new THREE.Quaternion(), eyes: THREE.Object3D[] = [], eyeP0: THREE.Vector3[] = [];
      let bones: Record<string, Bone> = {};
      let jets: ReturnType<typeof boosters> | null = null, MH = 1, wearing: Outfit = o0;
      let curA: THREE.AnimationAction | null = null, curName = "Standing", onDone: (() => void) | null = null;
      /* body height without the chef hat or cap, so every outfit stands the same size */
      function measure(r: THREE.Object3D) {
        const b = new THREE.Box3(), t = new THREE.Box3(); r.updateMatrixWorld(true);
        r.traverse((m) => {
          const mesh = m as THREE.Mesh; if (!mesh.isMesh) return;
          for (let p: THREE.Object3D | null = m; p; p = p.parent) if (p.name === "Chef_hat" || p.name === "Cap") return;
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          t.copy(mesh.geometry.boundingBox!).applyMatrix4(m.matrixWorld); b.union(t);
        });
        return b;
      }
      function wear(g: GLTF, o: Outfit) {
        if (root && mixer) { mixer.stopAllAction(); mixer.uncacheRoot(root); inner.remove(root); jets?.dispose(); }
        const r = g.scene; root = r; wearing = o; keep(o);
        const N = (n: string) => r.getObjectByName(n);
        let u = restOf.get(g);
        if (!u) {
          const box = measure(N("Hips") || r); /* the body only: the effect parts beside it (dust, notes, Z's) sit lower */
          u = { MH: box.max.y - box.min.y, x: -(box.min.x + box.max.x) / 2, y: -box.min.y, neck: (N("Neck")?.quaternion || new THREE.Quaternion()).clone(),
            eyes: [N("Eye_L"), N("Eye_R")].filter((e): e is THREE.Object3D => !!e).map((e) => e.position.clone()) };
          restOf.set(g, u);
        }
        MH = u.MH; r.position.set(u.x, u.y, 0); inner.add(r);
        sh.scale.setScalar(MH * 0.26);
        const mx = new THREE.AnimationMixer(r); mixer = mx; acts = {};
        g.animations.forEach((c) => { acts[c.name] = mx.clipAction(c); });
        mx.addEventListener("finished", (e) => { if (e.action === curA && onDone) { const d = onDone; onDone = null; d(); } });
        neck = N("Neck") || null; eyes = [N("Eye_L"), N("Eye_R")].filter((e): e is THREE.Object3D => !!e); neckQ0 = u.neck; eyeP0 = u.eyes;
        bones = {}; for (const k of BONES) { const o = N(k); if (o) bones[k] = { o, q: o.quaternion.clone(), p: o.position.clone() }; } moved = false;
        /* the parts a move can shrink to nothing: listed once per outfit, skipped while they are too small to see */
        let cl = cullOf.get(g); if (!cl) { cl = listShrinkable(r); cullOf.set(g, cl); } shrink = cl;
        jets = boosters(N); WX?.dress(N, inner, MH);
        curA = null; onDone = null; play(curName);
      }
      function play(name: string, o: { reps?: number; restart?: boolean; speed?: number; fade?: number; done?: (() => void) | null } = {}) {
        const a = acts[name]; if (!a) return;
        curName = name;
        if (a === curA && !o.reps && !o.restart) { a.timeScale = o.speed || 1; return; }
        a.reset(); a.timeScale = o.speed || 1;
        a.setLoop(THREE.LoopRepeat, o.reps || Infinity); a.clampWhenFinished = !!o.reps;
        a.setEffectiveWeight(1); a.play();
        if (curA && curA !== a) a.crossFadeFrom(curA, o.fade ?? 0.3, false);
        curA = a; onDone = o.reps ? (o.done || null) : null;
      }
      /* asleep it lies down or sits (2026-12-25, the owner: "it must never sleep standing"). The model has a sleepy clip but no
         lying one, so while that clip plays the body is laid on its side with the knees drawn up, or sat down with the legs
         out (over the edge, on a card), and stood up again as it wakes. The clip's own values are put back before each
         update: a clip writes only what changed, so without that every frame's turn would add to the last. */
      const nap = { k: 0, how: "lie" as "lie" | "sit", side: 1, perch: false }, qA = new THREE.Quaternion(), eA = new THREE.Euler();
      const unpose = () => { if (!moved) return; moved = false; for (const k in bones) { const b = bones[k]; b.o.quaternion.copy(b.q); b.o.position.copy(b.p); } };
      const bend = (k: string, x: number, y: number, z: number, w: number) => { const b = bones[k]; if (b) b.o.quaternion.slerp(qA.setFromEuler(eA.set(x, y, z)), w); };
      function repose(dt: number) {
        const sitting = !!WX?.sit && R.st === "idle", asleep = (curName === "Sleepy" || sitting) && !S.reduce;
        if (asleep && nap.k < 0.02) { nap.perch = !!R.perch && !onFloor(); nap.how = nap.perch || sitting || Math.random() < 0.35 ? "sit" : "lie"; nap.side = R.x > W() / 2 ? 1 : -1; }
        nap.k += ((asleep ? 1 : 0) - nap.k) * ease(dt * (asleep ? 3 : 8));
        if (nap.k < 0.004) { nap.k = 0; return; }
        moved = true; for (const k in bones) { const b = bones[k]; b.q.copy(b.o.quaternion); b.p.copy(b.o.position); }
        const w = nap.k, s = nap.side, hips = bones.Hips; if (!hips) return;
        const y0 = hips.p.y;
        if (nap.how === "lie") {
          bend("Hips", 0, 0, s * 1.36, w); hips.o.position.y = y0 + (0.87 - y0) * w; hips.o.position.x = hips.p.x + s * 0.45 * w;
          bend("Hip_L", -1.0, 0, 0, w); bend("Hip_R", -0.75, 0, 0, w); bend("Knee_L", 1.35, 0, 0, w); bend("Knee_R", 1.1, 0, 0, w);
          bend(s > 0 ? "Shoulder_L" : "Shoulder_R", -1.1, 0, 0, w);
        } else {
          hips.o.position.y = y0 + ((nap.perch ? 0.27 : 0.52) - y0) * w; bend("Hips", 0.06, 0, 0, w);
          bend("Hip_L", -1.42, 0.12, 0, w); bend("Hip_R", -1.42, -0.12, 0, w);
          const kn = nap.perch ? 1.35 : 0.12; bend("Knee_L", kn, 0, 0, w); bend("Knee_R", kn, 0, 0, w);
        }
      }
      wear(g0, o0);

      const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), rnd = (a: number, b: number) => a + Math.random() * (b - a);
      const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
      const ease = (k: number) => 1 - Math.exp(-k); /* the share of the way to go this frame, the same at any frame rate */
      const pickW = (w: Record<string, number>) => { const ks = Object.keys(w).filter((k) => w[k] > 0); let r = Math.random() * ks.reduce((s, k) => s + w[k], 0); for (const k of ks) { r -= w[k]; if (r <= 0) return k; } return ks[0]; };
      const loopy = (n: string) => ["Walking", "Running", "Flying", "Dancing", "Sleepy", "Standing", "Default"].includes(n);
      /* a work screen: small, along the bottom (above a phone's tab bar: `pad`), perching on the screen's cards */
      const work: Omit<Mode, "start"> = {
        size: (W, H) => clamp(H * (S.psize === "medium" ? 0.15 : 0.11), 40, 130),
        floor: (W, H) => H - 4 - S.pad, xr: (W, H, h) => [h * 0.45, W - h * 0.45],
        air: (W, H, h) => ({ x0: h * 0.5, x1: W - h * 0.5, y0: h + H * 0.05, y1: H - S.pad - h * 0.7 }),
        perch: true, walk: 0.55, fly: 1.4, nap: 60, avoid: true, come: true,
        acts: { walk: 3, perch: 3, hover: 1.2, run: 0.7, dance: 0.9, wave: 0.9, think: 0.9, wink: 0.9, jump: 0.8, point: 1.2, peek: 1.2, scan: 1.6, happy: 0.7, spin: 0.8, showoff: 0.5, stay: 0.4 },
        wander: "Walking along the bottom", label: () => (S.psize === "medium" ? "Medium · 15% of the screen" : "Small · 11% of the screen"),
      };
      const MODES: Record<PetMode, Mode> = {
        orders: { ...work, start: 0.58 }, dashboard: { ...work, start: 0.34 }, settings: { ...work, start: 0.72 },
        kitchen: { ...work, start: 0.5 }, rooms: { ...work, start: 0.4 }, staff: { ...work, start: 0.62 },
        "sign-in": { size: (W, H) => H * 0.6, floor: (W, H) => H * 0.95, xr: (W) => [W * 0.14, W * 0.36], air: (W, H, h) => ({ x0: W * 0.16, x1: W * 0.34, y0: h + H * 0.03, y1: H * 0.8 }),
          walk: 0.16, fly: 0.45, nap: 90, acts: { walk: 2, hover: 1.2, wave: 2, think: 1.5, wink: 1.5, scan: 2, happy: 1, jump: 0.6, spin: 0.6, stay: 0.6 },
          enter: ["Waving", 2, "Waving hello"], wander: "Keeping you company", label: () => "Big · 60% of the screen", login: true, start: 0.26 },
        idle: { size: (W, H) => H * 0.46, floor: (W, H) => H * 0.95, xr: (W) => [W * 0.3, W * 0.8], air: (W, H, h) => ({ x0: W * 0.5, x1: W * 0.82, y0: h + H * 0.03, y1: H * 0.8 }),
          walk: 0.18, fly: 0.45, nap: 70, acts: { walk: 2, hover: 2, dance: 2.5, wave: 1, wink: 1, jump: 1, happy: 1, excited: 1, scan: 1, think: 0.6, spin: 1, showoff: 1.5, stay: 0.5 },
          enter: ["Dancing", 2, "Dancing on the idle screen"], wander: "Strolling across the idle screen", label: () => "Big · 46% of the screen", start: 0.62 },
      };
      const LINES: Record<string, string> = { Wink: "Winking at you", Waving: "Waving hello", Thinking: "Thinking", Happy: "Feeling happy", Dancing: "Dancing", Flying: "Flying about", Excited: "Excited", Pointing: "Pointing", Surprised: "Surprised", Jumping: "Jumping", Sleepy: "Sleepy", Running: "Running", Walking: "Walking", Landing: "Landing", "Motion sequence": "Showing off", Standing: "Standing", Default: "Standing" };

      /* R: where it is and what it is doing. v: walking speed; F: the flight in progress; D: the drift of a hover */
      const R = { x: 0, y: 0, yaw: 0, h: 80, st: "idle", t: 2, tx: 0, ty: 0, kind: "", dest: "", run: false, perch: "", ly: 0, lp: 0, look: null as Pt | null, lookUntil: 0,
        scan: [] as (Pt & { t: number })[], queued: null as { name: string; msg?: string } | null, still: 0, v: 0, vx: 0, vy: 0, spin: 0,
        errand: null as { id: number; label: string } | null, tilt: 0 };
      const D = { x: 0, y: 0, ph: 0 };
      let F: { x0: number; y0: number; x1: number; y1: number; x2: number; y2: number; x3: number; y3: number; t: number; T: number } | null = null, bank = 0;
      let M: Mode = MODES.orders, P: Pt | null = null, lastMove = 0, lastIn = performance.now();
      const W = () => S.W, H = () => S.H;
      const fy = () => M.floor(W(), H());
      const onFloor = () => Math.abs(R.y - fy()) < 2;
      const grounded = () => R.st !== "fly" && R.st !== "hover";

      /* how lively: Calm waits longer between things and flies less; Lively is quicker and moves more */
      const PF = () => (S.pace === "calm" ? 2.6 : S.pace === "lively" ? 0.35 : 1);
      function stand(t?: number, why?: string) { R.st = "idle"; R.t = (t ?? rnd(0.7, 1.8)) * PF(); play("Standing"); if (why) say(why); }
      function perform(name: string, reps?: number, why?: string, after?: (() => void) | null, speed?: number) { R.st = "act"; play(name, { reps: reps || 1, restart: true, speed, done: after || (() => stand()) }); say(why || LINES[name] || name); }
      function goTo(p: Spot | null | undefined, kind: string, why?: string, run?: boolean) {
        if (!p) return stand(1);
        R.tx = p.x; R.ty = p.y; R.kind = kind; R.dest = p.name || ""; R.run = !!run;
        if (kind === "floor" && onFloor() && R.st !== "fly" && R.st !== "hover") {
          if (R.st !== "walk") R.v = 0;
          R.st = "walk"; play(run ? "Running" : "Walking", { speed: run ? 1.15 : 1.3, fade: 0.25 });
        } else if (R.errand && onFloor() && grounded() && Math.abs(p.y - fy()) < R.h * 0.6 && Math.abs(p.x - R.x) < R.h * 4.5) {
          R.st = "walk"; R.v = 0; R.ty = fy(); R.run = true; play("Running", { speed: 1.7, fade: 0.15 });   // close by: it runs there
        } else fly();
        if (why) say(why);
      }
      /* a flight is a smooth curve: up off the ground, over, and down onto the spot from above, easing in and out */
      function fly() {
        R.x += D.x; R.y += D.y; D.x = D.y = 0; /* start from where it shows, so nothing jumps */
        const x0 = R.x, y0 = R.y, x3 = R.tx, y3 = R.ty, d = Math.hypot(x3 - x0, y3 - y0);
        const lift = Math.min(H() * 0.22, d * 0.3 + R.h * 0.35), top = R.h * 1.05;
        const cy = (y: number) => Math.max(top, y);
        F = { x0, y0, x1: x0 + (x3 - x0) * 0.12, y1: cy(Math.min(y0, y3) - lift), x2: x3 - (x3 - x0) * 0.12, y2: cy(Math.min(y0, y3) - lift * 0.75), x3, y3, t: 0, T: 1 };
        F.T = R.errand ? clamp((d + lift * 1.4) / (M.fly * 2.6 * R.h), 0.6, 1.7) : clamp((d + lift * 1.4) / (M.fly * R.h), 0.9, 4.5);   // someone is waiting for the button
        if (R.st !== "fly") play("Flying", { fade: 0.35 });
        R.st = "fly"; R.perch = "";
      }
      const bez = (a: number, b: number, c: number, d: number, u: number) => { const v = 1 - u; return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d; };
      function arrive() {
        if (R.st === "walk") { if (R.errand) return pressIt(); if (R.queued) return doQueued(); return stand(undefined, M.login ? "Keeping you company" : "Watching the screen"); }
        F = null;
        if (R.errand) { R.perch = R.dest; return pressIt(); }
        if (R.kind === "hover") { R.st = "hover"; R.t = rnd(2, 4.5) * Math.min(1.3, Math.max(0.7, PF())); D.ph = Math.random() * 6; say("Flying about"); return; }
        R.perch = R.kind === "perch" ? R.dest || "a card" : "";
        /* touch down: a short landing, then on with the day */
        const then = () => {
          if (R.queued) return doQueued(); stand(rnd(0.8, 2), R.perch ? "Sitting on " + R.perch : "Landed on the floor");
        };
        R.st = "act"; play("Landing", { reps: 1, restart: true, speed: 2.2, fade: 0.2, done: then });
        say(R.perch ? "Landing on " + R.perch : "Landing");
      }
      /* the press (2026-12-25, the owner: "different, creative ways of clicking"): never the same way twice running. `at` is how far
         into the move the button goes down — the page presses it then, so the move and the button read as one. */
      const PRESSES: { clip: string; speed: number; at: number; spin?: number; line: string }[] = [
        { clip: "Pointing", speed: 1.3, at: 260, line: "Pressing " },
        { clip: "Jumping", speed: 1.5, at: 520, line: "Jumping on " },
        { clip: "Landing", speed: 1.6, at: 140, line: "Stamping on " },
        { clip: "Happy", speed: 1.3, at: 420, spin: 0.6, line: "A spin, and pressing " },
        { clip: "Excited", speed: 1.4, at: 320, line: "Pressing with both hands: " },
        { clip: "Wink", speed: 1.3, at: 300, line: "A wink, and pressing " },
      ];
      let lastPress = -1;
      function pressIt() {
        const e = R.errand; if (!e) return stand(1);
        R.errand = null;
        let i = Math.floor(Math.random() * PRESSES.length); if (i === lastPress) i = (i + 1) % PRESSES.length; lastPress = i;
        const p = PRESSES[i]; R.spin = p.spin ? 1.2 : 0;
        setTimeout(() => port.post({ t: "arrived", id: e.id }), p.at);
        perform(p.clip, 1, p.line + e.label, () => stand(rnd(2, 3)), p.speed);
      }
      function doQueued() { const q = R.queued!; R.queued = null; perform(q.name, loopy(q.name) ? 2 : 1, q.msg || LINES[q.name]); }

      /* how much of the screen a robot standing at (x, y) would cover: 0 = nothing under it, 1 = all text, buttons or cards.
         The page sends where its text, buttons and cards are, measured when it is idle; here it is only arithmetic. */
      function busy(x: number, y: number, h: number) {
        const r = S.rects, n4 = r.length; let hit = 0, n = 0;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
          const px = x + (i - 1) * h * 0.22, py = y - h * (0.1 + j * 0.27); n++;
          for (let k = 0; k < n4; k += 4) if (px >= r[k] && py >= r[k + 1] && px <= r[k] + r[k + 2] && py <= r[k + 1] + r[k + 3]) { hit++; break; }
        }
        return hit / n;
      }
      /* the clearest of a few tries; far from the finger when there is one */
      function pickClear(cands: Spot[], away: Pt | null, limit: number): Spot {
        const ok = cands.map((c) => ({ ...c, b: busy(c.x, c.y, R.h) }));
        let pool = ok.filter((c) => c.b <= limit);
        if (!pool.length) { const m = Math.min(...ok.map((c) => c.b)); pool = ok.filter((c) => c.b === m); }
        const far = pool.filter((c) => Math.hypot(c.x - R.x, c.y - R.y) > R.h * 1.2); if (far.length) pool = far;
        if (away) return pool.reduce((a, c) => (Math.hypot(c.x - away.x, c.y - away.y) > Math.hypot(a.x - away.x, a.y - away.y) ? c : a));
        return pool[Math.floor(Math.random() * pool.length)];
      }
      /** the part of the floor it uses: the ends of the bar it lives on, and not behind the round buttons in the corner */
      function span(): [number, number] {
        const [a, b] = M.xr(W(), H(), R.h); if (!M.perch) return [a, b];
        const x0 = Math.max(a, S.left + R.h * 0.4), x1 = Math.min(b, W() - S.right - R.h * 0.4);
        return x1 - x0 > R.h ? [x0, x1] : [a, b];
      }
      /** the floor rose or sank under it (a bar came or went): it hops to the new one, awake, and is pleased about it. In the
          air, it lands there instead. On a card clear of the bar, or on an errand for Madz: nothing to do. */
      function refloor(was: number) {
        const y = fy(), up = y < was, late = R.y > y + 1; if (Math.abs(R.y - y) < 2) return;
        if (S.reduce) { if (late || Math.abs(R.y - was) < 2) { const [x0, x1] = span(); R.y = y; R.x = clamp(R.x, x0, x1); R.perch = ""; } return; }
        if (R.errand) return;
        const [x0, x1] = span();
        if (R.st === "fly") { if (R.kind === "floor" || R.ty > y) goTo({ x: clamp(R.tx, x0, x1), y }, "floor"); return; }
        if (!late && Math.abs(R.y - was) >= 2) return;
        lastIn = performance.now(); R.spin = 0; R.scan = [];
        if (up && !listening && !R.queued) R.queued = { name: ["Waving", "Happy", "Dancing", "Excited"][Math.floor(Math.random() * 4)], msg: "Up on the bar" };
        goTo({ x: clamp(R.x + rnd(-1, 1) * R.h, x0, x1), y }, "floor", up ? "Hopping up onto the bar" : "Hopping back down");
      }
      function floorSpot(away: Pt | null, farFrom?: boolean) {
        const [x0, x1] = span(), y = fy(), c: Spot[] = [];
        for (let i = 0; i < 10; i++) c.push({ x: rnd(x0, x1), y });
        if (farFrom) { const f = c.filter((p) => Math.abs(p.x - R.x) > (x1 - x0) * 0.35); if (f.length) return pickClear(f, away, 0.1); }
        return pickClear(c, away, 0.1);
      }
      const perches = () => (M.perch ? S.perches : []);
      function perchSpot(away: Pt | null) {
        const c: Spot[] = [];
        const here = R.perch && !onFloor() ? R.perch : ""; /* sitting on a card: go to another one */
        perches().forEach((p) => {
          const y = p.y; if (here && p.name === here) return;
          if (y - R.h * (WX?.tall() ?? 1) < (WX?.busy() ? 62 : 6) || p.w < R.h * 0.9 || y > fy() - R.h * 0.5) return;
          const x0 = p.x + R.h * 0.3, x1 = p.x + p.w - R.h * 0.3;
          for (let i = 0; i < 4; i++) c.push({ x: x0 + (x1 - x0) * (i / 3), y, name: p.name });
        });
        if (!c.length) return null;
        const p = pickClear(c, away, 0.17);
        return p && (p.b ?? 1) <= 0.17 ? p : null;
      }
      function airSpot() {
        const a = M.air(W(), H(), R.h), c: Spot[] = [];
        for (let i = 0; i < 10; i++) { const y0 = WX?.busy() ? Math.max(a.y0, 62 + R.h * WX.tall()) : a.y0; c.push({ x: rnd(a.x0, a.x1), y: rnd(y0, Math.max(y0, a.y1)) }); }
        return pickClear(c, null, 0.1);
      }
      const someCard = () => { const ps = perches().filter((p) => p.y > 0 && p.y < H()); return ps.length ? ps[Math.floor(Math.random() * ps.length)] : null; };

      /* what it does next, when nothing is going on: always something, and never the same thing standing still for long */
      function next() {
        if (WX) WX.sit = false; const w: Record<string, number> = { ...(WX?.acts() ?? M.acts) };
        const tune = (ks: string[], f: number) => ks.forEach((x) => { if (w[x]) w[x] *= f; });
        if (S.pace === "calm") tune(["hover", "run", "showoff", "spin", "jump", "dance", "perch"], 0.4);
        else if (S.pace === "lively") tune(["walk", "hover", "perch", "run", "dance", "spin", "showoff"], 1.5);
        if (!onFloor()) { w.walk = 0; w.run = 0; w.down = 3; w.perch = (w.perch || 0) * 0.5; }
        if (!M.perch) { w.perch = 0; w.peek = 0; }
        const MOVES = ["walk", "down", "perch", "hover", "run"];
        if (R.still >= 2) Object.keys(w).forEach((x) => { if (!MOVES.includes(x)) w[x] = 0; });
        const k = pickW(w), now = performance.now();
        R.still = MOVES.includes(k) ? 0 : R.still + 1;
        switch (k) {
          case "walk": return goTo(floorSpot(P), "floor", M.wander);
          case "run": return goTo(floorSpot(P, true), "floor", "A quick run along the bottom", true);
          case "down": return goTo(floorSpot(P), "floor", "Flying back down to the floor");
          case "perch": { const up = onFloor(), p = perchSpot(P); return p ? goTo(p, "perch", (up ? "Flying up to sit on " : "Flying over to ") + p.name) : goTo(floorSpot(P), "floor", up ? M.wander : "Flying back down to the floor"); }
          case "hover": return goTo(airSpot(), "hover", "Taking off for a little flight");
          case "dance": return perform("Dancing", 2, "Dancing");
          case "wave": return perform("Waving", 1, "Waving at you");
          case "think": return perform("Thinking", 1, R.perch ? "Thinking about " + R.perch : "Thinking");
          case "wink": return perform("Wink", 1, "Winking at you");
          case "jump": return perform("Jumping", 1, "Jumping for fun");
          case "happy": return perform("Happy", 1, "Feeling happy");
          case "excited": return perform("Excited", 1, "Excited about something");
          case "showoff": return perform("Motion sequence", 1, "Showing off a few moves");
          case "spin": R.spin = 1.2; return perform("Happy", 1, "A happy spin");
          case "point": case "peek": {
            const c = someCard(); if (!c) return perform("Pointing", 1, "Pointing");
            R.look = { x: c.x + c.w / 2, y: c.y + c.h / 2 }; R.lookUntil = now + 3400;
            return k === "point" ? perform("Pointing", 1, "Pointing at " + c.name) : perform("Thinking", 1, "Reading " + c.name);
          }
          case "scan": { const y = R.y - R.h * 0.7; R.scan = [{ x: R.x - R.h * 4, y, t: now + 1000 }, { x: R.x + R.h * 4, y, t: now + 2100 }, { x: R.x, y: R.y - R.h * 3, t: now + 2900 }]; return stand(3, "Looking around"); }
          case "puddle": if (!onFloor()) return goTo(floorSpot(P), "floor"); setTimeout(() => WX?.burst(), 760); return perform("Jumping", 1, "Jumping in a puddle");
          case "catch": return perform(Math.random() < 0.5 ? "Jumping" : "Excited", 1, "Trying to catch a leaf");
          case "lookup": case "fanself": case "sipping": R.look = { x: R.x + R.h * (Math.random() - 0.5) * 2, y: R.y - R.h * (k === "lookup" ? 4 : 1.1) }; R.lookUntil = now + 3600; return stand(rnd(3.5, 5), { lookup: "Looking up at the sky", fanself: "Fanning itself", sipping: "Warming up with filter coffee" }[k]);
          case "snowcatch": WX?.play("flake"); R.look = { x: R.x + R.h * 0.5, y: R.y - R.h * 0.9 }; R.lookUntil = now + 4200; return stand(4.8, "Catching a snowflake");
          case "snowball": WX?.play("ball"); return stand(3.2, "Throwing a snowball");
          case "shake": WX?.play("shake"); return stand(2, "Shaking off the snow");
          case "sit": case "gaze": if (WX) WX.sit = true; if (k === "gaze") { R.look = { x: R.x + R.h * 1.5, y: R.y - R.h * 3 }; R.lookUntil = now + 8000; } return stand(rnd(6, 9), k === "gaze" ? "Sitting and watching the stars" : "Resting out of the sun");
          default: return stand();
        }
      }

      const REACT: Record<ReactKind, [string | null, string]> = { add: ["Happy", "Watching you add {l}"], send: ["Pointing", "Order sent to the kitchen"], paid: ["Excited", "Bill paid: cheering"], oops: ["Surprised", "Oops"],
        look: ["Thinking", "Looking at {l}"], login: ["Excited", "Signed in: welcome back!"], wake: ["Waving", "Good to see you"],
        ready: ["Happy", "Order up: {l} is ready"], checkin: ["Waving", "Welcoming the guest to {l}"], clockin: ["Happy", "{l} clocked in: have a good shift"], task: ["Happy", "Task done: {l}"], saved: ["Happy", "Done"] };
      /* Madz is listening (2026-12-24, the owner: "while I talk it must do nothing else, only listen — and when I start again it
         stops wherever it is"). On: it stops on the spot — standing on the floor or a card, or hovering where it was in the
         air — faces the person, its head a little to one side, and starts nothing by itself: no walk, no nap, no hop away from
         a finger, no cheer for a toast. An errand Madz sent it on (a button to press) still finishes. Off: on with its day. */
      function hold() {
        R.queued = null; R.scan = []; R.look = null; R.spin = 0; R.still = 0; R.yaw = wrap(R.yaw);
        if (R.errand) return;
        if (R.st === "fly" || R.st === "hover") {
          F = null; R.vx = R.vy = 0; R.perch = "";
          if (R.y - fy() > -2) { R.y = fy(); return stand(1, "Listening"); }
          if (R.st === "fly") D.ph = Math.random() * 6;
          R.st = "hover"; R.t = 1; say("Listening"); return;
        }
        R.v = 0; if (R.st !== "idle") play("Standing", { fade: 0.2 }); R.st = "idle"; R.t = 1; say("Listening");
      }
      function listen(on: boolean) {
        lastIn = performance.now(); if (S.reduce) return;
        if (on) return hold();
        if (R.st === "hover") R.t = 0.4; else if (R.st === "idle") R.t = Math.min(R.t, 0.6);
      }

      function react(kind: ReactKind, x: number, y: number, lbl?: string) {
        if (listening) return;
        lastIn = performance.now(); R.look = { x, y }; R.lookUntil = lastIn + 3500;
        if (S.reduce) return;
        const [clip, msg] = REACT[kind] || [null, ""], text = msg.replace("{l}", lbl || "");
        if (R.st === "nap") stand(1.5);
        if (!clip) { say(text); return; }
        if (!grounded()) { say(text); R.queued = { name: clip, msg: text }; return; }
        const far = M.come && Math.hypot(x - R.x, y - (R.y - R.h * 0.5)) > R.h * 3.2;
        R.spin = 0;
        perform(clip, 1, text, () => {
          if (kind === "paid") return perform("Dancing", 2, "A little dance for a paid bill");
          const s = x > R.x ? -1 : 1, [x0, x1] = span(), gx = clamp(x + s * R.h, x0, x1);
          if (far && Math.abs(gx - R.x) > R.h * 0.5) goTo({ x: gx, y: fy() }, "floor", "Coming over to watch");
          else stand(rnd(2, 3.5));
        });
      }

      function mode(k: PetMode) {
        const stay = listening && M.perch && (MODES[k] || MODES.orders).perch && R.y > 0 && !S.reduce, x0 = R.x, y0 = R.y;   // a new screen while it listens: it stays where it is
        M = MODES[k] || MODES.orders;
        R.h = M.size(W(), H()); R.x = W() * M.start; R.y = fy();
        if (R.errand) { port.post({ t: "arrived", id: R.errand.id }); R.errand = null; }
        R.yaw = 0; R.ly = R.lp = 0; R.look = null; R.scan = []; R.perch = ""; R.queued = null; R.v = R.vx = R.vy = 0; R.spin = 0; R.still = 0;
        D.x = D.y = 0; F = null; bank = 0; FX.clear(); lastIn = performance.now();
        showLabel();
        if (S.reduce) { play("Standing"); say("Motion is reduced on this device, so the robot stands still"); return; }
        if (stay) { R.x = x0; if (y0 < fy() - 2) { R.y = y0; R.st = "hover"; R.t = 1; play("Flying", { fade: 0.2 }); say("Listening"); } else stand(1, "Listening"); return; }
        if (M.enter) perform(M.enter[0], M.enter[1], M.enter[2]); else stand(1.2, M.wander);
      }
      function enter() {
        said = ""; labelled = "";
        mode(S.mode); if (S.reduce) return;
        const tx = R.x; R.x = -R.h; R.y = fy() - Math.min(R.h * 1.2, H() * 0.3);
        goTo({ x: tx, y: fy() }, "floor", "Flying in to say hello");
      }
      function showLabel() { const f = S.files[wearing]; label((f ? f.label + " · " : "") + M.label()); }

      /* the finger or mouse (it only listens: nothing on the screen is changed or stopped) */
      function ptr(m: Extract<ToEngine, { t: "ptr" }>) {
        const t = performance.now();
        if (m.k === "leave" || m.x == null || m.y == null) { P = null; return; }
        P = { x: m.x, y: m.y }; lastMove = t;
        if (m.k === "move") { if (m.mouse) lastIn = t; if (R.st === "nap") wake(); return; }
        lastIn = t;
        if (listening) return;   // the second half of the double tap that woke it, or a tap to stop: not a tickle
        if (R.st === "nap") { wake(); return; }
        if (!S.reduce && grounded() && Math.abs(m.x - R.x) < R.h * 0.3 && m.y < R.y && m.y > R.y - R.h) {
          R.spin = 0;
          perform("Wink", 1, "You tapped me", () => { if (!M.avoid) return stand(2); if (onFloor()) goTo(floorSpot(P), "floor", "Hopping out of your way", true); else { const p = perchSpot(P); goTo(p || floorSpot(P), p ? "perch" : "floor", "Flying out of your way"); } });
        }
      }
      function key() { lastIn = performance.now(); if (R.st === "nap") wake(); }
      function wake() { if (S.reduce || !S.pet) return; perform("Surprised", 1, "Woken up", () => stand(1.5, "Awake again")); }

      function aim(L: Look, dt: number) {
        let ty = 0, tp = 0;
        if (L === "away") { ty = R.x < W() / 2 ? -1.0 : 1.0; tp = -0.32; }
        else if (L) {
          const hx = R.x, hy = R.y - R.h * 0.6, Dd = R.h * 1.2;
          ty = clamp(wrap(Math.atan2(L.x - hx, Dd) - R.yaw), -1.05, 1.05);
          tp = clamp(Math.atan2(L.y - hy, Dd * 1.3), -0.45, 0.5);
        }
        const k = ease(dt * 7); R.ly += (ty - R.ly) * k; R.lp += (tp - R.lp) * k;
      }
      function turnTo(a: number, dt: number, rate: number) { R.yaw += wrap(a - R.yaw) * ease(dt * rate); }

      function tick(dt: number, now: number) {
        if (S.reduce) return;
        if (listening) lastIn = now;
        R.tilt += ((listening && R.st !== "fly" ? 0.2 : 0) - R.tilt) * ease(dt * 5);
        if (R.st === "idle" && (now - lastIn) / 1000 > M.nap) { R.st = "nap"; R.t = rnd(20, 40); play("Sleepy", { fade: 0.6 }); say("A short nap: nobody has touched the screen for " + M.nap + " s"); }
        if (R.st === "nap") { R.t -= dt; if (R.t <= 0) { lastIn = now; perform("Happy", 1, "Woke up by itself, carrying on"); } }
        if (R.scan.length && now > R.scan[0].t) R.scan.shift();
        let L: Look = null;
        if (R.st !== "nap") {
          if (listening && !R.errand) L = null;   // straight at the person
          else if (M.login) L = S.look;
          if (!L && R.look && now < R.lookUntil) L = R.look;
          if (!L && R.scan.length) L = R.scan[0];
          if (!L && P && now - lastMove < 4000) L = P;
        }
        if (R.st === "walk") {
          /* speeds up from a stand, slows into the stop; the steps keep time with the speed so the feet never slide */
          const dx = R.tx - R.x, d = Math.abs(dx), vmax = (R.errand ? 4 : R.run ? 1.15 : M.walk) * R.h, acc = vmax * 4;
          const want = Math.max(vmax * 0.2, Math.min(vmax, Math.sqrt(2 * acc * d)));
          R.v = Math.min(want, R.v + acc * dt);
          const step = R.v * dt;
          if (d <= Math.max(0.75, step)) { R.x = R.tx; R.v = 0; arrive(); }
          else {
            R.x += Math.sign(dx) * step; turnTo(Math.sign(dx) * 1.35, dt, 9);
            if (curA) curA.timeScale = (R.errand ? 1.7 : R.run ? 1.15 : 1.3) * clamp(R.v / vmax, 0.4, 1);
          }
        } else if (R.st === "fly" && F) {
          F.t += dt; const k = Math.min(1, F.t / F.T), u = k * k * (3 - 2 * k);
          const nx = bez(F.x0, F.x1, F.x2, F.x3, u), ny = bez(F.y0, F.y1, F.y2, F.y3, u), inv = 1 / Math.max(dt, 1e-3);
          R.vx = (nx - R.x) * inv; R.vy = (ny - R.y) * inv; R.x = nx; R.y = ny;
          turnTo(Math.abs(R.vx) > R.h * 0.25 && Math.abs(R.vx) > Math.abs(R.vy) * 0.35 ? Math.sign(R.vx) * 1.15 : 0, dt, 4);
          if (k >= 1) { R.vx = R.vy = 0; arrive(); }
        } else if (R.st === "idle" || R.st === "act") {
          if (R.spin > 0) { const s = Math.min(R.spin, dt); R.yaw += s * Math.PI * 2 / 1.2; R.spin -= s; if (R.spin <= 0) R.yaw = wrap(R.yaw); }
          else turnTo(L && L !== "away" ? clamp(Math.atan2(L.x - R.x, R.h * 1.7) * 0.75, -1.1, 1.1) : 0, dt, 3);
          if (R.st === "idle" && !listening) { R.t -= dt; if (R.t <= 0) next(); }
        } else if (R.st === "hover") {
          turnTo(0, dt, 2); if (!listening) R.t -= dt;
          else { /* caught half over an edge: it glides in, so its head and the listening doodle are all on the screen */
            const [x0, x1] = M.xr(W(), H(), R.h), k = ease(dt * 4);
            R.x += (clamp(R.x, x0 + R.h * 0.15, x1 - R.h * 0.15) - R.x) * k; R.y += (clamp(R.y, Math.min(fy(), R.h * 1.35), fy()) - R.y) * k;
          }
          if (R.t <= 0) {
            if (Math.random() < 0.25) return goTo(airSpot(), "hover", "Another loop in the air");
            const p = M.perch && Math.random() < 0.45 ? perchSpot(P) : null;
            goTo(p || floorSpot(P), p ? "perch" : "floor", p ? "Flying over to " + p.name : "Coming back down");
          }
        } else if (R.st === "nap") turnTo(0, dt, 2);
        if (!listening && M.avoid && P && now - lastMove < 1500 && (R.st === "idle" || R.st === "hover")) {
          if (Math.abs(P.x - R.x) < R.h * 0.8 && P.y > R.y - R.h * 1.15 && P.y < R.y + R.h * 0.2) {
            if (onFloor()) goTo(floorSpot(P), "floor", "Stepping out of your way", true);
            else { const p = Math.random() < 0.5 ? perchSpot(P) : null; goTo(p || floorSpot(P), p ? "perch" : "floor", "Flying out of your way"); }
          }
        }
        aim(L, dt);
        if (M.login && L && L !== "away" && S.lid) say("Reading your login id as you type");
        else if (M.login && L === "away") say("Looking away while you type the password");
      }

      /* pose and draw: the clip, then the head and eyes on top, the drift of a hover, a lean into each turn of a flight */
      function pose(dt: number, now: number) {
        if (neck) neck.quaternion.copy(neckQ0);
        eyes.forEach((e, i) => { if (eyeP0[i]) e.position.copy(eyeP0[i]); });
        WX?.unpose(); unpose(); mixer?.update(S.reduce ? 0 : dt); repose(dt);
        eLook.set(R.lp, R.ly, R.tilt); qLook.setFromEuler(eLook); neck?.quaternion.multiply(qLook);
        eyes.forEach((e) => { e.position.x += R.ly * 0.06; e.position.y -= R.lp * 0.05; });
        const t = now / 1000, hov = R.st === "hover";
        const dxT = hov && !listening ? Math.sin(t * 0.7 + D.ph) * R.h * 0.2 : 0, dyT = hov ? Math.sin(t * 1.3 + D.ph) * R.h * 0.06 : 0;
        const kd = ease(dt * 2.5); D.x += (dxT - D.x) * kd; D.y += (dyT - D.y) * kd;
        const bT = R.st === "fly" ? clamp(-R.vx / (R.h * 6), -0.26, 0.26) : hov ? clamp(-Math.cos(t * 0.7 + D.ph) * 0.06, -0.1, 0.1) : 0;
        bank += (bT - bank) * ease(dt * 4);
        const jt = R.st === "fly" ? (R.vy < -R.h * 0.15 ? 1 : 0.75) : hov ? 0.8 : 0;
        const shT = R.st === "fly" || hov ? 0 : 1; sh.material.opacity += (shT - sh.material.opacity) * ease(dt * 6);
        outer.position.set(R.x + D.x, -(R.y + D.y), 0); outer.scale.setScalar(R.h / MH); inner.rotation.y = R.yaw; outer.rotation.z = bank + (WX?.lean() ?? 0); inner.position.x = WX?.shiver() ?? 0; inner.position.y = WX?.sit && onFloor() && M.perch ? nap.k * 0.42 : inner.position.y * 0.8;
        outer.updateMatrixWorld(true); WX?.pose(dt); WX?.update(dt);
        outer.updateMatrixWorld(true);
        jets?.update(dt, S.reduce ? 0 : jt, now, R.h / MH);
        FX.update(dt);
      }

      let sw = 0, shh = 0, spr = 0, spad = 0;
      /* force: back from the background the graphics may have been let go or left at another size, whatever we last asked for */
      let due = false;
      /* The canvas changes shape only in the frame that draws into it (called right before render): resized on its own, as on a
         return before the drawing had started again, the old picture stood in the new shape — squashed — for half a second */
      function fit() { due = false; renderer.setPixelRatio(spr); renderer.setSize(sw, shh, false); FX.pr(renderer.getPixelRatio()); cam.right = sw; cam.bottom = -shh; cam.updateProjectionMatrix(); }
      function size(force?: boolean) {
        const w = W(), h = H(); R.h = M.size(w, h); showLabel();
        const p = pr(); if (!force && w === sw && h === shh && p === spr && S.pad === spad) return;
        const first = !sw, turned = w !== sw || h !== shh, shifted = turned || S.pad !== spad, was = fy() + (M.perch ? S.pad - spad : 0); sw = w; shh = h; spr = p; spad = S.pad;
        due = true; if (first) fit();
        if (!shifted) return;
        const [x0, x1] = M.xr(w, h, R.h); R.x = clamp(R.x, x0, x1);
        if (!turned) return refloor(was);
        if (!first && !onFloor()) { R.y = fy(); R.perch = ""; F = null; stand(1); }
      }

      /* the frame loop: it sleeps while the robot is off or out of sight, and steps its quality down on a slow device:
         fewer pixels first, then 30 frames a second */
      const raf = typeof requestAnimationFrame === "function" ? (f: FrameRequestCallback) => requestAnimationFrame(f) : (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 16);
      let toldW = 0, toldH = 0, toldAt = 0;   // the size last reported to the page (again every 2 s)
      let queued = false, last = 0, skip = false, half = false, beat = 0, stWas = "", stSince = 0, rescued = 0;
      function schedule() { if (!queued && S.pet && S.vis) { queued = true; raf(frame); } }
      function watch(gap: number, now: number) {
        Q.frames++; if (!Q.f0) Q.f0 = now; if (now - Q.f0 >= 1000) { Q.fps = Math.round(Q.frames * 1000 / (now - Q.f0)); Q.frames = 0; Q.f0 = now; }
        if (gap > 250) return;
        Q.n++; if (gap > (half ? 45 : 27)) Q.slow++;
        if (!Q.t0) Q.t0 = now; if (now - Q.t0 < 2000) return;
        const f = Q.slow / Q.n; Q.n = Q.slow = 0; Q.t0 = now;
        if (!inWorker) { const b = Q.busy ? Q.work > 3 : Q.work > 6; if (b !== Q.busy) { Q.busy = b; Q.cap = Q.tier >= 3 || Q.busy; return; } }
        if (f > 0.2 && Q.tier < 3) { Q.tier++; Q.good = 0; Q.down = now; }
        else if (f < 0.02 && Q.tier > 0 && ++Q.good >= 5 && now - Q.down > 20000) { Q.tier--; Q.good = 0; }
        else return;
        Q.cap = Q.tier >= 3 || Q.busy; size();
      }
      function listShrinkable(r: THREE.Object3D) {
        const l: THREE.Mesh[] = [];
        r.traverse((m) => {
          const mesh = m as THREE.Mesh & { isSkinnedMesh?: boolean };
          if (!mesh.isMesh || mesh.isSkinnedMesh || !m.visible) return;
          for (let p: THREE.Object3D | null = m; p; p = p.parent) if (p.name.startsWith("Jet_")) return; /* the model's own jets stay hidden */
          l.push(mesh);
        });
        return l;
      }
      function cull() {
        scene.updateMatrixWorld();
        if (!root) return;
        const ref = root.matrixWorld.getMaxScaleOnAxis() * 0.01;
        for (let i = 0; i < shrink.length; i++) { const m = shrink[i]; m.visible = m.matrixWorld.getMaxScaleOnAxis() > ref; }
      }
      function frame(now: number) {
        queued = false;
        if (!S.pet || !S.vis) { last = 0; return; }
        schedule();
        if (now < S.hold) { last = 0; return; } /* stepping aside for the app; carries on from where it was */
        half = Q.cap || (!WX?.busy() && (R.st === "nap" || (R.st === "idle" && !listening)));   // standing about or asleep: half the frames look the same and cost half
        if (half && (skip = !skip)) return;
        const gap = last ? now - last : 16.7; last = now;
        if (now - beat > 2000) { beat = now; port.post({ t: "beat" }); }
        if (R.st !== stWas) { stWas = R.st; stSince = now; }
        else if (listening) stSince = now;
        else if (now - stSince > 45000 && (R.st === "act" || R.st === "walk" || R.st === "fly" || R.st === "hover") && !S.reduce) {
          /* a move that never ended: back on its feet and carry on (never seen in testing; it is here so it can never stay stuck) */
          rescued++; stSince = now; D.x = D.y = 0; F = null; bank = 0; R.perch = ""; R.y = fy(); R.v = 0; outer.rotation.z = 0; stand(0.5, "Back on its feet");
        }
        watch(gap, now);
        const dt = Math.min(0.05, gap / 1000);
        const w0 = performance.now();
        try { tick(dt, now); pose(dt, now); cull(); if (due) fit(); renderer.render(scene, cam); if (sw !== toldW || shh !== toldH || now - toldAt > 2000) { toldW = sw; toldH = shh; toldAt = now; port.post({ t: "drawn", W: sw, H: shh }); } Q.work = Q.work * 0.9 + (performance.now() - w0) * 0.1; }
        catch (e) { /* never a stream of errors: after three, the robot stops and says so once */
          if (++Q.err === 1) port.post({ t: "err", s: String((e as Error)?.message || e) });
          if (Q.err >= 3) { S.pet = false; say("The robot stopped after an error"); }
        }
      }

      /* change outfit: the new robot file loads once (ready to draw before it shows), then swaps in place with a puff of sparks */
      let want: Outfit = wearing;
      function dressAs(o: Outfit, why?: string) {
        const file = S.files[o];
        if (!o || o === want || !file) return; want = o;
        if (!cache[o]) say("Getting changed into the " + file.name + " outfit…");
        getOutfit(o, (g) => {
          if (want !== o || wearing === o) return;
          wear(g, o); size();
          if (!S.reduce) FX.puff(R.x + D.x, -(R.y + D.y) + R.h * 0.5, 0, R.h / MH);
          const line = why || "Changed into the " + file.name + " outfit";
          if (S.reduce) { play("Standing"); say(line); return; }
          if (R.st === "nap") { play("Sleepy"); say(line); return; }
          if (R.st === "fly" || R.st === "hover") { play("Flying"); say(line); return; }
          if (listening && !R.errand) { play("Standing"); R.st = "idle"; return; }
          if (R.st === "walk") { play(R.run ? "Running" : "Walking", { speed: R.run ? 1.15 : 1.3 }); say(line); return; }
          perform("Happy", 1, line);
        });
      }
      /* Madz asked it to press something (lib/madz/press.ts): fly there, land with its feet at (x, y), point, and say so.
         Reduced motion, or not drawing: "arrived" at once, so the page never waits on the robot. */
      function visit(x: number, y: number, id: number, lbl: string) {
        lastIn = performance.now();
        if (S.reduce || !S.pet) { port.post({ t: "arrived", id }); return; }
        if (R.errand) port.post({ t: "arrived", id: R.errand.id });   // a newer errand replaces an unfinished one
        if (R.st === "nap") stand(0.2);
        R.queued = null; R.errand = { id, label: lbl }; R.spin = 0;
        const [x0, x1] = M.xr(W(), H(), R.h);
        goTo({ x: clamp(x, x0, x1), y: clamp(y, R.h * 1.05, H()), name: lbl }, "perch", "Going to " + lbl);
      }
      function performCmd(name: string) {
        lastIn = performance.now(); if (S.reduce || !acts[name]) return; /* only moves the model has */
        if (listening && (!grounded() || R.st === "walk" || name === "Flying" || name === "Walking" || name === "Running")) return; /* while it listens: a small gesture on the spot, never a trip */
        if (name === "Flying") return goTo(airSpot(), "hover", "Taking off");
        if (name === "Walking" || name === "Running") return goTo(floorSpot(null, true), "floor", name === "Running" ? "Running along the bottom" : "Walking along the bottom", name === "Running");
        if (!grounded()) { R.queued = { name }; return goTo(floorSpot(null), "floor", "Coming down first"); }
        R.spin = 0; perform(name, loopy(name) ? 2 : 1, LINES[name]);
      }
      function stats(): PetStats {
        const i = renderer.info.render;
        return { st: R.st, x: Math.round(R.x), y: Math.round(R.y), h: Math.round(R.h), wearing, kept: kept.join(","), rescued, low: S.low, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures, fps: Q.fps, work: +Q.work.toFixed(1), busy: Q.busy, tier: Q.tier, cap: Q.cap, pr: +renderer.getPixelRatio().toFixed(2), calls: i.calls, tris: i.triangles, said, worker: inWorker, listening };
      }

      function pace() {
        const t = { calm: "Calm: taking things slowly", normal: "Normal: busy as usual", lively: "Lively: always on the move" }[S.pace] || "";
        if (R.st === "idle") R.t = Math.min(R.t, 0.6);
        if (!S.reduce && (R.st === "idle" || R.st === "act")) perform(S.pace === "lively" ? "Excited" : S.pace === "calm" ? "Sleepy" : "Happy", 1, t, null, S.pace === "calm" ? 1.6 : 1);
        else say(t);
      }
      function kill() { try { renderer.dispose(); } catch { /* already gone */ } }
      function lose() { renderer.getContext().getExtension("WEBGL_lose_context")?.loseContext(); }
      WX = makeWeather({ scene, S, R, lights: { key: keyL, rim, hemi }, floor: fy, still: () => listening, big: () => !M.perch, much: () => [1, 0.85, 0.65, 0.5][Q.tier], bench: { ms: inWorker ? 8 : 3, upload: (t) => renderer.initTexture(t), warm: () => renderer.compileAsync(scene, cam) }, startle: () => { if (listening || !grounded() || R.st === "walk") return; perform("Surprised", 1, "Thunder!", () => stand(2)); } });
      { const r0 = root as unknown as THREE.Object3D; WX.dress((n) => r0.getObjectByName(n), inner, MH); }
      function weather(k: Sky, l: boolean) {
        const was = WX!.sky; WX!.set(k, l); if (k === was || S.reduce) return; WX!.sit = false; lastIn = performance.now();
        if (k === "off" || listening || !grounded() || R.errand) return; R.spin = 0;
        const [clip, line] = ({ rain: ["Surprised", "It's raining: raincoat and umbrella"], storm: ["Surprised", "A storm is coming"], sun: ["Happy", "What a sun: hat, shades and visiri"], wind: ["Surprised", "Hold on, it's windy"], mist: ["Thinking", "Brrr: sweater, scarf and hot coffee"], night: ["Happy", "A clear night: lantern lit"], snow: ["Happy", "Snow! Warm coat, wool cap and mittens"] } as Record<string, [string, string]>)[k];
        perform(clip, 1, line, () => (R.y - R.h * WX!.tall() < 62 && !onFloor() ? goTo(floorSpot(null), "floor") : stand(4.2)), 1.5);
      }
      E = { weather, react, mode, enter, resize: size, pace, wear: dressAs, perform: performCmd, visit, listen, ptr, key, loop: schedule, stats, kill, lose };
      port.post({ t: "ready" });
      size(); enter(); schedule(); if (skyNow !== "off") weather(skyNow, skyLight);
    }
  }
}
