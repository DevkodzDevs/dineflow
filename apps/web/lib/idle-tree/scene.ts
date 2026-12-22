/**
 * Autumn tree — the drawing (WebGL1). Takes the points from lib/idle-tree/build.ts (built in the worker) and plays a 21 s
 * loop of three shots: wide from the front, close (on a wide screen an orbit round the whole tree, on a tall one a rise
 * from under the crown), and straight down tilting back. The leaves sway with a slow gust that travels across the crown;
 * leaves fall; a faint breeze flows round the tree.
 *
 * Kept light for a till: drawn at no more than 2 device pixels per CSS pixel, and if frames run slow the resolution steps
 * down by itself (to 1). `stop()` frees every buffer and texture and gives the context back, so nothing stays on the GPU
 * after the idle screen closes. Returns null when the device has no WebGL fit to use (the idle screen then shows a
 * painting instead).
 */
import type { TreeData } from "./build";

const CYCLE = 21, CUT1 = 4.5, CUT2 = 13;
type V3 = [number, number, number];

/* the sway byte: 0 still, 1–127 a twig (sways by height), 128–255 a leaf of the red tree (also by its distance out) */
const VS_PTS = `attribute vec3 aP; attribute vec4 aC; uniform mat4 uVP; uniform float uPx, uDpr, uFade, uGain, uT; varying vec3 vC; varying float vL;
void main(){
  float a = aC.a, leaf = step(0.5, a), sw = (leaf > 0.5 ? (a - 0.5) * 2.0 : a * 2.0) * clamp(aP.y / 11.0, 0.0, 1.3);
  float ph = aP.x * 0.31 + aP.z * 0.27 + aP.y * 0.18, gust = 0.6 + 0.4 * sin(uT * 0.4 - aP.x * 0.16 - aP.z * 0.08), rad = leaf > 0.5 ? clamp(length(aP.xz) / 2.5, 0.35, 1.25) : 1.0; sw *= rad;
  vec3 q = aP;
  q.x += sw * gust * (0.16 * sin(uT * 0.85 + ph) + 0.07);
  q.z += sw * gust * 0.08 * sin(uT * 0.7 + ph * 1.4 + 1.7);
  q.y += sw * 0.025 * sin(uT * 1.1 + ph * 1.9);
  float fl = fract(sin(dot(aP, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  q += leaf * sw * 0.006 * vec3(sin(uT * 2.2 + fl * 40.0), sin(uT * 1.9 + fl * 23.0), cos(uT * 2.0 + fl * 31.0));
  vec4 p = uVP * vec4(q, 1.0); gl_Position = p; float d = p.w;
  float s0 = clamp(0.011 * uPx / max(d, 0.05), max(1.0, floor(uDpr * 0.9 + 0.5)), 2.0 * uDpr);
  gl_PointSize = d < 0.6 ? 0.0 : floor(s0 * (1.0 + 0.45 * leaf) + 0.5 + leaf); vL = leaf * step(3.5, gl_PointSize);
  vC = aC.rgb * uGain * uFade * smoothstep(95.0, 40.0, d); }`;
/* falling leaves, on closed-form clocks */
const VS_FALL = `attribute vec4 aA; attribute vec4 aB; attribute vec2 aE; uniform mat4 uVP; uniform float uPx, uDpr, uFade, uGain, uT; varying vec3 vC; varying float vL;
void main(){ float per = aB.y, ph = aA.w, life = fract(uT / per + ph), tt = life * per;
  float y = max(aA.y - tt * aB.x, 0.12), fallT = (aA.y - 0.12) / aB.x, air = min(tt, fallT);
  vec3 p = vec3(aA.x + air + sin(air * 1.1 + ph * 30.0) * 0.5 + 0.01 * air * air, y + 0.05 * sin(air * 2.2 + ph * 9.0), aA.z + cos(air * 1.3 + ph * 20.0) * 0.45);
  vec4 q = uVP * vec4(p, 1.0); gl_Position = q; float d = max(q.w, 0.05);
  float fade = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.82, 1.0, life));
  float spin = 0.85 + 0.15 * abs(sin(air * 1.6 + ph * 17.0));
  gl_PointSize = q.w < 0.6 ? 0.0 : floor(clamp(0.028 * uPx / d, 1.5 * uDpr, 5.0 * uDpr) * (0.6 + 0.4 * spin) + 0.5);
  vC = vec3(aB.z, aB.w, aE.x) * uGain * uFade * fade * spin * 1.2 * smoothstep(95.0, 40.0, d); vL = 1.0; }`;
const VS_WIND = `attribute vec3 aP; attribute float aK; uniform mat4 uVP; uniform float uFade, uPx, uDpr; varying vec3 vC;
void main(){ vec4 p = uVP * vec4(aP, 1.0); gl_Position = p; float d = max(p.w, 0.05), k = fract(aK) * 2.0, head = floor(aK) / 5.0;
  gl_PointSize = p.w < 0.6 ? 0.0 : clamp(0.045 * uPx / d, 1.7 * uDpr, 5.0 * uDpr) * (0.5 + 0.5 * head);
  vC = vec3(0.75, 0.84, 1.0) * 0.7 * k * uFade * smoothstep(70.0, 25.0, p.w) * smoothstep(0.6, 2.5, p.w); }`;
const VS_LN = `attribute vec3 aP; attribute vec3 aC; uniform mat4 uVP; uniform float uGain, uFade; varying vec3 vC;
void main(){ vec4 p = uVP * vec4(aP, 1.0); gl_Position = p; vC = aC * uGain * uFade * smoothstep(60.0, 20.0, p.w) * smoothstep(0.8, 3.0, p.w); }`;
const FS_COL = `precision mediump float; varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }`;
const FS_PTS = `precision mediump float; varying vec3 vC; varying float vL; void main(){ if (vL > 0.5 && length(gl_PointCoord - 0.5) > 0.5) discard; gl_FragColor = vec4(vC, 1.0); }`;
const VS_SPK = `attribute vec4 aA; attribute vec4 aB; uniform mat4 uVP; uniform float uPx, uDpr, uFade, uT; varying vec3 vC;
void main(){ float f = fract(uT * aB.w + aA.w); vec3 p = aA.xyz + aB.xyz * (f - 0.5) * 2.0;
  vec4 q = uVP * vec4(p, 1.0); gl_Position = q; float d = max(q.w, 0.05);
  float tw = 0.55 + 0.45 * sin(uT * 9.0 + aA.w * 61.0);
  gl_PointSize = q.w < 0.05 ? 0.0 : clamp(0.16 * uPx / d, 2.2 * uDpr, 7.0 * uDpr) * (0.7 + 0.3 * tw);
  vC = vec3(1.0, 0.97, 0.92) * 0.9 * sqrt(sin(f * 3.14159)) * tw * uFade * smoothstep(110.0, 40.0, d); }`;
const FS_SPK = `precision mediump float; varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC * smoothstep(0.5, 0.12, r), 1.0); }`;
const VS_Q = `attribute vec2 aQ; varying vec2 vU; void main(){ vU = aQ * 0.5 + 0.5; gl_Position = vec4(aQ, 0.0, 1.0); }`;
/* tone map first (light piles past 1 in a float buffer), then the bright part feeds the glow */
const TM = `vec3 tm(vec3 c){ return vec3(1.0) - exp(-c * 1.15); }`;
const FS_BRIGHT = `precision mediump float; varying vec2 vU; uniform sampler2D uT; uniform vec2 uPx; uniform float uRaw; ${TM}
void main(){ vec3 c = (texture2D(uT, vU + uPx * vec2(-1.0,-1.0)).rgb + texture2D(uT, vU + uPx * vec2(1.0,-1.0)).rgb + texture2D(uT, vU + uPx * vec2(-1.0,1.0)).rgb + texture2D(uT, vU + uPx * vec2(1.0,1.0)).rgb) * 0.25;
  if (uRaw > 0.5) c = tm(c);
  float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.5, 0.95, l), 1.0); }`;
const FS_BLUR = `precision mediump float; varying vec2 vU; uniform sampler2D uT; uniform vec2 uDir;
void main(){ vec3 s = texture2D(uT, vU).rgb * 0.227;
  s += (texture2D(uT, vU + uDir * 1.385).rgb + texture2D(uT, vU - uDir * 1.385).rgb) * 0.316;
  s += (texture2D(uT, vU + uDir * 3.231).rgb + texture2D(uT, vU - uDir * 3.231).rgb) * 0.070;
  gl_FragColor = vec4(s, 1.0); }`;
/* brightness-only sharpening after the tone map (so a dot keeps its colour), a little more colour, glow, vignette */
const FS_COMP = `precision mediump float; varying vec2 vU; uniform sampler2D uS, uB1, uB2; uniform float uBloom, uTime; uniform vec2 uPx; ${TM}
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 c0 = texture2D(uS, vU).rgb, nb = (texture2D(uS, vU + vec2(uPx.x, 0.0)).rgb + texture2D(uS, vU - vec2(uPx.x, 0.0)).rgb + texture2D(uS, vU + vec2(0.0, uPx.y)).rgb + texture2D(uS, vU - vec2(0.0, uPx.y)).rgb) * 0.25;
  vec3 a = tm(c0), W3 = vec3(0.3, 0.55, 0.15);
  float la = dot(a, W3), lb = dot(tm(nb), W3);
  vec3 c = a * clamp(1.0 + (la - lb) * 0.7 / max(la, 0.03), 0.55, 1.6);
  float L = dot(c, W3); c = max(mix(vec3(L), c, 1.12), 0.0);
  c = c * c * (3.0 - 2.0 * c) * 0.3 + c * 0.7;
  c += (texture2D(uB1, vU).rgb * 0.7 + texture2D(uB2, vU).rgb * 0.9) * uBloom;
  float vig = smoothstep(1.0, 0.3, length((vU - 0.5) * vec2(1.0, 0.9)));
  c *= mix(0.38, 1.0, vig);
  c += (h(vU * 917.0 + uTime) - 0.5) * 0.004;
  gl_FragColor = vec4(c, 1.0); }`;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function viewProj(eye: V3, at: V3, fovY: number, aspect: number) {
  const f = norm(sub(at, eye)), s = norm(cross(f, [0, 1, 0])), u = cross(s, f);
  const fo = 1 / Math.tan((fovY * Math.PI) / 360), n = 0.05, fa = 300;
  const A = (fa + n) / (n - fa), B = (2 * fa * n) / (n - fa);
  const V = [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1];
  const P = [fo / aspect, 0, 0, 0, 0, fo, 0, 0, 0, 0, A, -1, 0, 0, B, 0];
  const M = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let v = 0; for (let k = 0; k < 4; k++) v += P[k * 4 + r] * V[c * 4 + k]; M[c * 4 + r] = v; }
  return { M, fo };
}
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/* steady speed through a shot, easing only at its ends, which the cut hides */
const glide = (k: number) => k * 0.84 + 0.16 * (k * k * (3 - 2 * k));

/** Where the camera is at time t (s); `wide` for a screen wider than tall. Exported for the tests. */
export function treeShot(t: number, wide: boolean) {
  const c = ((t % CYCLE) + CYCLE) % CYCLE;
  let eye: V3, at: V3, fov: number;
  if (c < CUT1) {
    const g = glide(c / CUT1), az = 0.15 - 0.2 * g, rad = 44 - 7 * g;
    eye = [Math.sin(az) * rad, 15.8 - 2.2 * g, Math.cos(az) * rad]; at = [0, 6.6, 0]; fov = wide ? 42 : 50;
  } else if (c < CUT2) {
    const k = (c - CUT1) / (CUT2 - CUT1), g = glide(k), e = ease(k * 1.05 - 0.05);
    if (wide) { const az = 0.75 - 1.1 * g, rad = 18.5 - 2.0 * e; eye = [Math.sin(az) * rad, 2.4 + 3.2 * e, Math.cos(az) * rad]; at = [0, 7.9 + 0.3 * e, 0]; fov = 56; }
    else { const az = 0.5 - 0.5 * g, rad = 11.5 + 6.0 * e, off = 1.3 * (1 - 0.7 * e); eye = [Math.sin(az) * rad, 1.9 + 4.6 * e, Math.cos(az) * rad]; at = [Math.cos(az) * off, 4.7 + 3.5 * e, -Math.sin(az) * off]; fov = 66; }
  } else {
    const k = (c - CUT2) / (CYCLE - CUT2), tilt = ease((k - 0.18) / 0.82), az = 0.35 - k * 0.5, pol = 0.02 + tilt * 0.95, dist = 43 - tilt * 6;
    eye = [Math.sin(pol) * Math.sin(az) * dist, Math.cos(pol) * dist + 4, Math.sin(pol) * Math.cos(az) * dist];
    at = [0, 4 + tilt * 2.5, 0]; fov = wide ? 44 : 50;
  }
  eye = [eye[0] + Math.sin(t * 0.5) * 0.0125, eye[1] + Math.sin(t * 0.4 + 1) * 0.01, eye[2] + Math.sin(t * 0.35 + 2) * 0.0075];   // a slow drift, no shake
  const dc = Math.min(Math.abs(c - CUT1), Math.abs(c - CUT2), c, CYCLE - c);
  return { eye, at, fov, fade: 0.08 + 0.92 * ease(dc / 0.28) };
}

export type TreeScene = { stop: () => void };

/** Start drawing on `canvas` (a fresh one: its context becomes WebGL). `still`: one frame only (less motion). */
export function startTreeScene(canvas: HTMLCanvasElement, D: TreeData, opts: { still?: boolean; from?: number } = {}): TreeScene | null {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const made: { buf: WebGLBuffer[]; tex: WebGLTexture[]; fb: WebGLFramebuffer[]; rb: WebGLRenderbuffer[]; prog: WebGLProgram[] } = { buf: [], tex: [], fb: [], rb: [], prog: [] };
  const prog = (vs: string, fs: string) => {
    const sh = (type: number, src: string) => { const o = gl.createShader(type)!; gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || "shader"); return o; };
    const p = gl.createProgram()!; const a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, a); gl.attachShader(p, b);
    gl.bindAttribLocation(p, 0, vs.includes("aQ;") ? "aQ" : vs.includes("attribute vec4 aA") ? "aA" : "aP");
    gl.linkProgram(p); gl.deleteShader(a); gl.deleteShader(b);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link");
    made.prog.push(p); return p;
  };
  const buf = (arr: BufferSource | number, usage: number = gl.STATIC_DRAW) => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); if (typeof arr === "number") gl.bufferData(gl.ARRAY_BUFFER, arr, usage); else gl.bufferData(gl.ARRAY_BUFFER, arr, usage); made.buf.push(b); return b; };

  let pPts: WebGLProgram, pLn: WebGLProgram, pFall: WebGLProgram, pWind: WebGLProgram, pSpk: WebGLProgram, pBright: WebGLProgram, pBlur: WebGLProgram, pComp: WebGLProgram;
  try {
    pPts = prog(VS_PTS, FS_PTS); pLn = prog(VS_LN, FS_COL); pFall = prog(VS_FALL, FS_PTS); pWind = prog(VS_WIND, FS_SPK); pSpk = prog(VS_SPK, FS_SPK);
    pBright = prog(VS_Q, FS_BRIGHT); pBlur = prog(VS_Q, FS_BLUR); pComp = prog(VS_Q, FS_COMP);
  } catch { gl.getExtension("WEBGL_lose_context")?.loseContext(); return null; }
  const bP = buf(D.P), bC = buf(D.C), bL = buf(D.Ln), bS = buf(D.S), bFa = buf(D.Fa), bQd = buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  const WN = D.Wp.length / 4, SEGS = 5, wArr = new Float32Array(WN * SEGS * 4), bW = buf(wArr.byteLength, gl.DYNAMIC_DRAW);

  /* a float buffer lets light pile up past white before the tone map; 8-bit where the device has none */
  const hf = gl.getExtension("OES_texture_half_float"); gl.getExtension("EXT_color_buffer_half_float");
  const lin = gl.getExtension("OES_texture_half_float_linear");
  type Target = { tex: WebGLTexture; fb: WebGLFramebuffer; rb: WebGLRenderbuffer | null; w: number; h: number; fl: boolean };
  const target = (fl: boolean, depth: boolean): Target => {
    const t: Target = { tex: gl.createTexture()!, fb: gl.createFramebuffer()!, rb: depth ? gl.createRenderbuffer()! : null, w: 0, h: 0, fl };
    made.tex.push(t.tex); made.fb.push(t.fb); if (t.rb) made.rb.push(t.rb); return t;
  };
  const size = (T: Target, w: number, h: number) => {
    if (T.w === w && T.h === h) return;
    T.w = w; T.h = h;
    gl.bindTexture(gl.TEXTURE_2D, T.tex);
    const type = T.fl && hf ? hf.HALF_FLOAT_OES : gl.UNSIGNED_BYTE, filt = type === gl.UNSIGNED_BYTE || lin ? gl.LINEAR : gl.NEAREST;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.tex, 0);
    if (T.rb) { gl.bindRenderbuffer(gl.RENDERBUFFER, T.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.rb); }
    if (T.fl && type !== gl.UNSIGNED_BYTE && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { T.fl = false; T.w = 0; size(T, w, h); }
  };
  const tScene = target(true, true), tA = target(false, false), tB = target(false, false), tC = target(false, false), tD = target(false, false);
  const U = (p: WebGLProgram, nm: string) => gl.getUniformLocation(p, nm);
  const attr = (p: WebGLProgram, name: string, b: WebGLBuffer, sz: number, type: number = gl.FLOAT, normd = false, stride = 0, off = 0) => {
    const a = gl.getAttribLocation(p, name); if (a < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, sz, type, normd, stride, off);
  };
  const clearAttrs = () => { for (let i = 0; i < 6; i++) gl.disableVertexAttribArray(i); };
  const bind = (T: Target | null) => { gl.bindFramebuffer(gl.FRAMEBUFFER, T ? T.fb : null); gl.viewport(0, 0, T ? T.w : canvas.width, T ? T.h : canvas.height); };
  const quad = (p: WebGLProgram) => { clearAttrs(); attr(p, "aQ", bQd, 2); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  const tex = (unit: number, T: Target) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, T.tex); };
  const blur = (src: Target, tmp: Target, scale: number) => {
    gl.useProgram(pBlur);
    bind(tmp); tex(0, src); gl.uniform1i(U(pBlur, "uT"), 0); gl.uniform2f(U(pBlur, "uDir"), scale / src.w, 0); quad(pBlur);
    bind(src); tex(0, tmp); gl.uniform2f(U(pBlur, "uDir"), 0, scale / src.h); quad(pBlur);
  };

  /* the breeze: each mote rides its streamline at its own speed, a five-dot streak whose tail fades */
  const FL = D.FL, FLo = D.FLo, Wp = D.Wp, A: V3 = [0, 0, 0];
  const along = (k: number, s: number, out: V3) => {
    const a = FLo[k * 2], b = FLo[k * 2 + 1], f = s / 0.15, i = Math.floor(f), u = f - i, j = Math.min(a + i, b - 2) * 3;
    out[0] = FL[j] + (FL[j + 3] - FL[j]) * u; out[1] = FL[j + 1] + (FL[j + 4] - FL[j + 1]) * u; out[2] = FL[j + 2] + (FL[j + 5] - FL[j + 2]) * u;
  };

  let raf = 0, live = true, scale = Math.min(window.devicePixelRatio || 1, 2), slow = 0, last = 0;
  const t0 = performance.now() - (opts.from ?? 0) * 1000;
  const frame = (now: number) => {
    if (!live) return;
    if (gl.isContextLost()) return;
    /* too slow for this device: fewer pixels (2 → 1.5 → 1 → 0.75), never fewer points or frames */
    if (last && !opts.still) { const dt = now - last; slow = dt > 26 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45 && scale > 0.75) { scale = Math.max(0.75, scale - 0.5); slow = 0; } }
    last = now;
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
    const W = Math.max(1, Math.round(w * scale)), Hh = Math.max(1, Math.round(h * scale));
    if (canvas.width !== W || canvas.height !== Hh) { canvas.width = W; canvas.height = Hh; }
    size(tScene, W, Hh); size(tA, W >> 2 || 1, Hh >> 2 || 1); size(tB, W >> 2 || 1, Hh >> 2 || 1); size(tC, W >> 3 || 1, Hh >> 3 || 1); size(tD, W >> 3 || 1, Hh >> 3 || 1);
    const t = (now - t0) / 1000, S = treeShot(t, w > h * 1.05);
    const { M, fo } = viewProj(S.eye, S.at, S.fov, w / h), pxf = (Hh * fo) / 2, gain = 1.3;

    bind(tScene); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.useProgram(pPts);
    gl.uniformMatrix4fv(U(pPts, "uVP"), false, M); gl.uniform1f(U(pPts, "uPx"), pxf); gl.uniform1f(U(pPts, "uDpr"), scale);
    gl.uniform1f(U(pPts, "uFade"), S.fade); gl.uniform1f(U(pPts, "uGain"), gain); gl.uniform1f(U(pPts, "uT"), t);
    clearAttrs(); attr(pPts, "aP", bP, 3); attr(pPts, "aC", bC, 4, gl.UNSIGNED_BYTE, true); gl.drawArrays(gl.POINTS, 0, D.n);
    gl.useProgram(pLn); gl.uniformMatrix4fv(U(pLn, "uVP"), false, M); gl.uniform1f(U(pLn, "uGain"), gain); gl.uniform1f(U(pLn, "uFade"), S.fade);
    clearAttrs(); attr(pLn, "aP", bL, 3, gl.FLOAT, false, 24, 0); attr(pLn, "aC", bL, 3, gl.FLOAT, false, 24, 12); gl.drawArrays(gl.LINES, 0, D.nLn);
    gl.useProgram(pFall); gl.uniformMatrix4fv(U(pFall, "uVP"), false, M); gl.uniform1f(U(pFall, "uPx"), pxf); gl.uniform1f(U(pFall, "uDpr"), scale);
    gl.uniform1f(U(pFall, "uFade"), S.fade); gl.uniform1f(U(pFall, "uGain"), gain); gl.uniform1f(U(pFall, "uT"), t);
    clearAttrs(); attr(pFall, "aA", bFa, 4, gl.FLOAT, false, 40, 0); attr(pFall, "aB", bFa, 4, gl.FLOAT, false, 40, 16); attr(pFall, "aE", bFa, 2, gl.FLOAT, false, 40, 32); gl.drawArrays(gl.POINTS, 0, D.nFa);

    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    let o = 0;
    for (let i = 0; i < WN; i++) {
      const k = Wp[i * 4], L = (FLo[k * 2 + 1] - FLo[k * 2] - 2) * 0.15; if (L < 4) continue;
      const head = (t * Wp[i * 4 + 2] + Wp[i * 4 + 1] * L) % L, br = Wp[i * 4 + 3] * Math.min(1, head / 4, (L - head) / 4);
      for (let j = 0; j < SEGS; j++) {
        const s1 = head - j * 0.055; if (s1 < 0) break;
        along(k, s1, A);
        wArr[o++] = A[0]; wArr[o++] = A[1]; wArr[o++] = A[2]; wArr[o++] = SEGS - j + Math.min(0.499, 0.49 * br * (1 - (0.8 * j) / SEGS));
      }
    }
    gl.useProgram(pWind); gl.uniformMatrix4fv(U(pWind, "uVP"), false, M); gl.uniform1f(U(pWind, "uFade"), S.fade); gl.uniform1f(U(pWind, "uPx"), pxf); gl.uniform1f(U(pWind, "uDpr"), scale);
    gl.bindBuffer(gl.ARRAY_BUFFER, bW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, wArr.subarray(0, o));
    clearAttrs(); attr(pWind, "aP", bW, 3, gl.FLOAT, false, 16, 0); attr(pWind, "aK", bW, 1, gl.FLOAT, false, 16, 12); gl.drawArrays(gl.POINTS, 0, o / 4);
    gl.useProgram(pSpk);
    gl.uniformMatrix4fv(U(pSpk, "uVP"), false, M); gl.uniform1f(U(pSpk, "uPx"), pxf); gl.uniform1f(U(pSpk, "uDpr"), scale);
    gl.uniform1f(U(pSpk, "uFade"), S.fade); gl.uniform1f(U(pSpk, "uT"), t);
    clearAttrs(); attr(pSpk, "aA", bS, 4, gl.FLOAT, false, 32, 0); attr(pSpk, "aB", bS, 4, gl.FLOAT, false, 32, 16); gl.drawArrays(gl.POINTS, 0, D.nS);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true);

    gl.useProgram(pBright); bind(tA); tex(0, tScene); gl.uniform1i(U(pBright, "uT"), 0); gl.uniform2f(U(pBright, "uPx"), 1 / W, 1 / Hh); gl.uniform1f(U(pBright, "uRaw"), 1); quad(pBright);
    blur(tA, tB, 1); blur(tA, tB, 2);
    gl.useProgram(pBright); bind(tC); tex(0, tA); gl.uniform2f(U(pBright, "uPx"), 1 / tA.w, 1 / tA.h); gl.uniform1f(U(pBright, "uRaw"), 0); quad(pBright);
    blur(tC, tD, 1.5); blur(tC, tD, 3);
    gl.useProgram(pComp); bind(null);
    tex(0, tScene); tex(1, tA); tex(2, tC);
    gl.uniform1i(U(pComp, "uS"), 0); gl.uniform1i(U(pComp, "uB1"), 1); gl.uniform1i(U(pComp, "uB2"), 2);
    gl.uniform2f(U(pComp, "uPx"), 1 / W, 1 / Hh); gl.uniform1f(U(pComp, "uBloom"), 0.14); gl.uniform1f(U(pComp, "uTime"), t % 10);
    quad(pComp);
    if (!opts.still) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      live = false; cancelAnimationFrame(raf);
      if (!gl.isContextLost()) {
        for (const b of made.buf) gl.deleteBuffer(b);
        for (const t of made.tex) gl.deleteTexture(t);
        for (const f of made.fb) gl.deleteFramebuffer(f);
        for (const r of made.rb) gl.deleteRenderbuffer(r);
        for (const p of made.prog) gl.deleteProgram(p);
      }
      gl.getExtension("WEBGL_lose_context")?.loseContext();   // hand the GPU memory back now, not at the next collection
    },
  };
}
