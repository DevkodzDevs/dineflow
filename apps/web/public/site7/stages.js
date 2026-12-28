/* ============================================================
   The opening scene of each design. Each one returns its markup (html) and, with motion on,
   one paused timeline that the page scrubs while the scene is pinned (init).
   Shared below the scene: app.js. Helpers for the scene files are on window.SX; each design is in stages/<id>.js.
   ============================================================ */
(() => {
const STAGES = window.STAGES = {};
const I = (s, cls = '', alt = '') => `<img src="/site7/img/${s}" alt="${alt}"${cls ? ` class="${cls}"` : ''} decoding="async">`;
const B = (href, t, cls = 'gold') => `<a class="btn ${cls} mag" href="${href}"><span class="r"><span>${t}</span><span aria-hidden="true">${t}</span></span></a>`;
const sv = o => Object.entries(o).map(([k, v]) => `--${k}:${v}`).join(';');
const IN = { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' }, OUT = { autoAlpha: 0, y: -40, duration: 0.45, ease: 'power2.in' };
const hero = (o = {}) => `<div class="cz"><div class="c0">${o.tag || '<p class="tag fade" data-tagline></p>'}<h1 class="split" data-headline></h1>${o.lede === false ? '' : '<p class="lede fade" data-about></p>'}<div class="ctas fade">${o.ctas || B('#tables', 'Book a table') + B('#menu', 'See the menu', 'ghost')}</div></div></div>`;
const card = (K, n, s, o = {}) => `<div class="cp c${n}${o.cls ? ' ' + o.cls : ''}"${o.style ? ` style="${o.style}"` : ''}><p class="k"><span>${K.esc(s.k)}</span>${o.r ? `<span>${K.esc(o.r)}</span>` : ''}</p><h2>${K.headHTML(s.h)}</h2>${s.p ? `<p>${K.esc(s.p)}</p>` : ''}${o.btn || ''}</div>`;
const paint = (tl, K, at, c, d = 1) => tl.to(K.pin, { backgroundColor: c.bg, '--shc': c.shc || c.bg, '--cntb': c.fg, '--cntc': c.mu, color: c.fg, duration: d }, at);
const paint0 = (K, c) => gsap.set(K.pin, { backgroundColor: c.bg, '--shc': c.shc || c.bg, '--cntb': c.fg, '--cntc': c.mu, color: c.fg });
const pal = p => sv({ bg: p.bg, fg: p.fg, mu: p.mu, ac: p.ac, ai: p.ai || p.bg, ln: p.ln || 'rgba(255,255,255,.16)' });
const draw = el => { gsap.set(el, { strokeDasharray: 1, strokeDashoffset: 1 }); };

/* ---------- the property's own dishes in the scene (2026-12-28) ----------
   A scene never hard-codes dishes, words or copy: it reads them from the property's data (D = website_public)
   and only its decoration (smoke, flames, spices, sprinkles, beans) is the design's own stock.
   feature(D, n): up to n dishes to show, photos first, one per section before a second from the same section.
     each: { name, word, section, desc, price, veg, img, cut, ok }  (ok = has a photo)
   word(s, max): one short display word from a dish or section name.
   pic(m, kind, o): the dish picture. A cut-out (m.cut) floats free; an ordinary photo is framed as kind:
     'plate' round plate with rim and shadow · 'bowl' round with a thick rim · 'soft' round, feathered edge, no frame
     'card' upright rounded card · 'tile' square photo with a white border, a little turned · 'arch' arch-topped card
   closer(D, o): the closing card of the scene: the property's name, its line, Book a table and See the menu. */
const GENERIC = /^(the|a|an|our|house|special|classic|fresh|hot|cold|mini|big|veg|non|chef'?s?|signature|spicy|crispy|grilled|fried|baked|steamed|plain|masala)$/i;
const word = (s, max = 11) => {
  const ws = String(s || '').split(/[\s\-–&,()]+/).filter(Boolean);
  const pick = ws.find(w => w.length >= 3 && w.length <= max && !GENERIC.test(w)) || ws.find(w => w.length <= max) || (ws[0] || '').slice(0, max);
  return pick;
};
const feature = (D, n = 4) => {
  const secs = (D.menu || []).map(c => ({ name: c.name, items: c.items.map(m => ({ name: m.name, word: word(m.name), section: c.name, desc: m.description || '', price: m.price, veg: m.is_veg, img: m.image_url || null, cut: !!m.image_cut, ok: !!m.image_url })) }));
  const out = [], seen = new Set();
  for (let round = 0; out.length < n && round < 6; round++) for (const s of secs) {   // photos first, spread over the sections
    const m = s.items.filter(x => x.ok && !seen.has(x))[0]; if (m && out.length < n) { out.push(m); seen.add(m); }
  }
  for (const s of secs) for (const m of s.items) if (out.length < n && !seen.has(m)) { out.push(m); seen.add(m); } // then dishes without a photo
  return out;
};
const esc1 = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const pic = (m, kind = 'plate', o = {}) => {
  if (!m || !m.img) return o.empty || '';
  const alt = esc1(o.alt != null ? o.alt : m.name);
  if (m.cut) return `<img class="pc-cut${o.cls ? ' ' + o.cls : ''}" src="${esc1(m.img)}" alt="${alt}" decoding="async">`;
  return `<div class="ph ph-${kind}${o.cls ? ' ' + o.cls : ''}"${o.style ? ` style="${o.style}"` : ''}><img src="${esc1(m.img)}" alt="${alt}" decoding="async"></div>`;
};
const closer = (D, o = {}) => `<div class="cend${o.cls ? ' ' + o.cls : ''}" data-end><p class="k">${esc1(o.kicker || D.tagline || (D.cuisines || []).join(' · '))}</p><h2 class="en">${esc1(D.name)}</h2>${o.line !== false && (o.line || D.headline) ? `<p class="el">${esc1(o.line || D.headline)}</p>` : ''}<div class="ctas">${B('#tables', 'Book a table')}${B('#menu', 'See the menu', 'ghost')}</div></div>`;
window.SX = { STAGES, I, B, sv, IN, OUT, hero, card, paint, paint0, pal, draw, word, feature, pic, closer, esc1 };
})();

(() => {
const { STAGES, IN, OUT, hero, paint0, feature, pic, closer, esc1, word } = window.SX;
/* ===================== AGNI: the word behind the dish, a colour per chapter ===================== */

/* one giant word per chapter, from the property's own data */
const full = s => { // word() cuts a very long word: take the whole word then (fitWord shrinks it)
  const ws = String(s || '').split(/[\s\-–&,()]+/).filter(Boolean);
  let w = word(s);
  if (w.length < 4) w = ws.slice().sort((a, b) => b.length - a.length)[0] || w; // "All-day breakfast" → breakfast
  return ws.includes(w) ? w : (ws.find(x => x.startsWith(w)) || w);
};
/* ingredient tags: short parts of the dish's own description */
const tags = desc => {
  const out = [];
  for (let p of String(desc || '').split(/,|;|\.\s+|\s+and\s+|\s+&\s+/i)) {
    p = p.trim().replace(/[.!]+$/, '').replace(/^(and|with|a|an|the)\s+/i, '').replace(/\s+(on|in|with|off|to|from|for|of|over|by|at|under|until)\b.*$/i, '');
    if (!p || p.length < 3 || p.length > 17 || p.split(/\s+/).length > 3 || /^(straight|then|finished|made|served|just|so|all|it|two to|slow|cooked|one)\b/i.test(p)) continue;
    p = p[0].toUpperCase() + p.slice(1);
    if (!out.includes(p)) out.push(p);
    if (out.length === 4) break;
  }
  return out.length > 1 ? out : [];
};
const BG = ['#3a0d07', '#0d0604', '#0b2315'];
const plan = D => {
  const used = [];
  const uniq = (a, b) => { let w = a || b; if (used.includes(w.toLowerCase())) w = b || w; used.push(w.toLowerCase()); return w; };
  const F = feature(D, 3);
  const ch = F.map((m, i) => ({ m, i, w: uniq(full(m.section), full(m.name)) }));
  return { ch, last: full(D.name) };
};
const card = (K, c) => {
  const m = c.m, ws = String(m.name).trim().split(/\s+/), k = Math.ceil(ws.length / 2);
  const h = ws.length > 1 ? `${esc1(ws.slice(0, k).join(' '))} <em>${esc1(ws.slice(k).join(' '))}</em>` : esc1(m.name);
  return `<div class="cp c${c.i + 1}"><p class="k"><span>0${c.i + 1} — ${esc1(m.section)}</span>${m.price > 0 ? `<span>${K.inr(m.price)}</span>` : ''}</p><h2>${h}</h2>${m.desc ? `<p class="d">${esc1(m.desc)}</p>` : ''}</div>`;
};
const gw = (cls, text) => `<div class="gw ${cls}"><span class="gl">${esc1(text)}</span></div>`;
const WC = ['wm', 'wa', 'wi'], KIND = ['plate', 'bowl', 'plate'];
const SPOTS = [{ x: 7, y: 20 }, { x: 93, y: 39, l: 1 }, { x: 7, y: 66 }, { x: 93, y: 84, l: 1 }];
const dishBox = c => {
  const m = c.m;
  if (!m.ok) return '';
  const spots = c.i === 2 ? tags(m.desc).map((t, j) => `<div class="spot${SPOTS[j].l ? ' l' : ''}" style="--x:${SPOTS[j].x}%;--y:${SPOTS[j].y}%"><div class="sv"><span>${esc1(t)}</span></div></div>`).join('') : '';
  return `<div class="dpos p${c.i}${c.i ? '' : ' hero'}"${c.i ? ' data-sc' : ''}><div class="dish d${c.i}"><div class="sp">${pic(m, KIND[c.i])}${spots}</div></div></div>`;
};

STAGES.agni = {
  html: (D, K) => {
    const P = plan(D);
    const words = front => P.ch.filter(c => !front || c.i !== 1).map(c => gw(`${WC[c.i]} w${c.i}${front ? ' f' : ''}${c.m.ok ? '' : ' mid'}`, c.w)).join('') + gw(`wv we${front ? ' f' : ''}`, P.last);
    return `
  <div class="bgs" data-sc aria-hidden="true"><i class="bg b0"></i><i class="bg b1"></i><i class="bg b2"></i><i class="bg b3"></i></div>
  <div class="glows" data-sc aria-hidden="true"><i class="lt lh"></i><i class="lt l0"></i><i class="lt l1"></i><i class="lt l2"></i><i class="lt l3"></i></div>
  <div class="words" data-sc aria-hidden="true">${words(false)}</div>
  <div class="ovl smokeA" data-sc aria-hidden="true"></div>
  <div class="ovl flamesB" data-sc aria-hidden="true"></div>
  <svg class="ring" data-sc viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="50" rx="50" ry="50"/></svg>
  <div class="ings" data-sc aria-hidden="true"></div>
  <div class="words wf" data-sc aria-hidden="true">${words(true)}</div>
  ${P.ch.map(dishBox).join('')}
  <div class="ovl smokeC" data-sc aria-hidden="true"></div>
  <div class="vig" data-sc aria-hidden="true"></div>
  ${hero()}
  ${P.ch.map(c => card(K, c)).join('')}
  <div class="dim" data-sc aria-hidden="true"></div>
  ${closer(D)}`;
  },
  init(K) {
    const { pin, $, $$ } = K;
    const P = plan(K.D), CH = P.ch, mob0 = K.mob;
    const dpos = [0, 1, 2].map(i => $('.p' + i, pin)), dish = [0, 1, 2].map(i => $('.d' + i, pin)), cards = [1, 2, 3].map(i => $('.c' + i, pin));
    const c0 = $('.c0', pin), cend = $('.cend', pin), dim = $('.dim', pin), ringEl = $('.ring', pin), glows = $('.glows', pin), wordsBoxes = $$('.words', pin), has = i => !!dish[i];
    $$('.gw.wa .gl', pin).forEach(g => { g.innerHTML = `<span class="cl1"><span class="cl2">${g.innerHTML}</span></span>`; });
    $$('.gw:not(.wa) .gl', pin).forEach(g => K.splitChars(g, g.textContent.trim()));

    /* ---------- smoke and flames: the photo on black becomes its own light, so no blend mode on any frame ---------- */
    const srcs = [];
    const cutBlack = (box, src, w, mask, twice, aspect) => {
      const im = new Image(); im.decoding = 'async';
      im.onload = () => {
        const cv = document.createElement('canvas'); const own = w * im.naturalHeight / im.naturalWidth; cv.width = w; cv.height = Math.round(aspect ? Math.min(own, w / aspect) : own);
        const g = cv.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, cv.height - own, cv.width, own);
        if (twice) { g.save(); g.globalCompositeOperation = 'lighter'; g.translate(cv.width * 0.7, 0); g.scale(-1, 1); g.drawImage(im, 0, 0, cv.width, cv.height); g.restore(); }
        try {
          const d = g.getImageData(0, 0, cv.width, cv.height), px = d.data, W = cv.width, H = cv.height;
          for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
            let a = Math.max(px[i], px[i + 1], px[i + 2]);
            if (a) { const k = 255 / a; px[i] *= k; px[i + 1] *= k; px[i + 2] *= k; }
            px[i + 3] = a * mask(x / W, y / H);
          }
          g.putImageData(d, 0, 0); box.append(cv);
        } catch (e) { /* a picture from another origin: leave the overlay empty */ }
      };
      im.src = src; srcs.push(im); return im;
    };
    const side = x => Math.max(0, Math.min(1, x / 0.24, (1 - x) / 0.24));
    cutBlack($('.smokeA', pin), '/site7/img/smoke1.jpg', mob0 ? 560 : 900, side);
    cutBlack($('.smokeC', pin), '/site7/img/smoke3.jpg', mob0 ? 420 : 700, side, true);
    cutBlack($('.flamesB', pin), '/site7/img/flames.jpg', mob0 ? 640 : 960, (x, y) => Math.min(1, y * 1.6) * side(x * 0.9 + 0.05), false, K.W / (K.H * 0.52));

    /* ---------- the orbit of spices: each one drawn once, with its shadow, to a small canvas ---------- */
    const ING = [
      { src: 'chilli1.webp', w: 1100, h: 317, size: 0.36, a: 0.2, r: 1.2, rot: -18, rs: 0.12 },
      { src: 'anise1.webp', w: 760, h: 406, size: 0.25, a: 1.0, r: 1.06, rot: 12, rs: -0.25 },
      { src: 'garlic.webp', w: 748, h: 570, size: 0.19, a: 1.8, r: 1.22, rot: 0, rs: 0.18, mob: false },
      { src: 'tom1.webp', w: 760, h: 451, size: 0.27, a: 2.55, r: 1.12, rot: -8, rs: 0.08 },
      { src: 'cinnamon.webp', w: 712, h: 842, size: 0.16, a: 3.3, r: 1.24, rot: 20, rs: -0.2 },
      { src: 'chilli2.webp', w: 1100, h: 214, size: 0.32, a: 4.0, r: 1.12, rot: 24, rs: 0.16 },
      { src: 'corB.webp', w: 601, h: 743, size: 0.2, a: 4.8, r: 1.22, rot: -10, rs: -0.14 },
      { src: 'powder.webp', w: 711, h: 417, size: 0.23, a: 5.55, r: 1.08, rot: 0, rs: 0.06, mob: false }
    ].filter(o => !(mob0 && o.mob === false));
    const ingBox = $('.ings', pin);
    const drawIng = o => {
      if (!o.pw || !o.im.complete || !o.im.naturalWidth) return;
      const dpr = Math.min(devicePixelRatio || 1, 1.75), pad = 36, cv = o.el, g = cv.getContext('2d');
      const w = Math.round((o.pw + pad * 2) * dpr), h = Math.round((o.ph + pad * 2) * dpr);
      if (cv.width === w && cv.height === h && o.drawn) return;
      cv.width = w; cv.height = h; cv.style.width = o.pw + pad * 2 + 'px'; cv.style.height = o.ph + pad * 2 + 'px';
      g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 18 * dpr; g.shadowOffsetY = 15 * dpr;
      g.drawImage(o.im, pad * dpr, pad * dpr, o.pw * dpr, o.ph * dpr); o.drawn = true; o.pad = pad;
    };
    ING.forEach(o => { o.el = document.createElement('canvas'); o.el.className = 'ing'; o.el.width = o.el.height = 1; o.pad = 36; ingBox.append(o.el); o.im = new Image(); o.im.onload = () => drawIng(o); o.im.src = '/site7/img/' + o.src; });

    /* ---------- where everything sits: worked out from the real sizes, so no card ever covers a dish ---------- */
    const orb = { spread: 1, tilt: 0.34, spin: 0, alpha: 1, scale: 1, speed: 1 };
    const mv = { hp: 1, end: 0, intro: 0 };
    let DD = 0, POS = [], HERO = { x: 0, y: 0, s: 1 }, END = { x: 0, y: 0, s: 1 }, baseY = 0;
    const ratio = i => { const im = dish[i] && dish[i].querySelector('img.pc-cut'); return im && im.naturalWidth ? im.naturalHeight / im.naturalWidth : 1; };
    const sizeOf = i => { const w = dpos[i].offsetWidth; return { w, h: dish[i].querySelector('.sp').offsetHeight || w * ratio(i) }; };
    const fitWords = () => {
      const W = K.W, H = K.H, mob = K.mob;
      $$('.gw', pin).forEach(g => {
        const top = g.classList.contains('wa') && !g.classList.contains('mid');
        K.fitWord(g.firstElementChild, W * (top ? 0.84 : 0.92), H * (top ? (mob ? 0.13 : 0.22) : (mob ? 0.2 : 0.36)));
      });
    };
    const measure = () => {
      const W = K.W, H = K.H, mob = K.mob;
      DD = dpos[0] ? dpos[0].offsetWidth : Math.min(mob ? Math.min(W * 0.8, H * 0.44) : Math.min(W * 0.32, H * 0.6), 700);
      ING.forEach(o => { o.pw = DD * o.size * (mob ? 1.1 : 1); o.ph = o.pw * o.h / o.w; drawIng(o); });
      baseY = mob ? -0.1 * H : 0;
      pin.style.setProperty('--wat', Math.max(70, (mob ? 80 : Math.max(84, H * 0.1)) - baseY) + 'px'); // the top word starts under the nav
      /* each chapter's dish */
      POS = [0, 1, 2].map(i => {
        const r = { x: 0, y: baseY, s: 1 };
        if (!dish[i]) return r;
        const base = i ? 1 : 0.86, { w, h } = sizeOf(i), card = cards[i];
        const vis = i ? { w, h } : { w: Math.max(w, h), h: Math.max(w, h) }; // the first dish turns: it needs a square
        if (mob) {
          const top = 74, floor = card.offsetTop - 14;
          r.s = Math.min(1, (floor - top) / (vis.h * base));
          const half = vis.h * base * r.s / 2;
          const want = H / 2 + baseY + (i === 1 ? 0.05 * H : 0);
          r.y = Math.min(Math.max(want, top + half), floor - half) - H / 2;
        } else {
          const left = card.offsetLeft + card.offsetWidth + 24, right = W - 16;
          r.s = Math.min(1, (right - left) / (vis.w * base), (H - 100) / (vis.h * base));
          const hw = vis.w * base * r.s / 2, hh = vis.h * base * r.s / 2;
          const want = W / 2 + [0.04, 0.09, 0.17][i] * W;
          r.x = Math.min(Math.max(want, left + hw), right - hw) - W / 2;
          r.y = Math.min(Math.max(H / 2 + (i === 1 ? 0.07 * H : 0), 78 + hh), H - 14 - hh) - H / 2;
        }
        return r;
      });
      /* the hero: above the words on a phone, to their right on a wide screen */
      HERO = { x: 0, y: baseY, s: 1 };
      if (dish[0]) {
        const { w, h } = sizeOf(0), sq = Math.max(w, h);
        if (mob) {
          const top = 72, floor = c0.offsetTop - 6;
          HERO.s = Math.max(0.45, Math.min(1, (floor - top) / sq));
          const half = sq * HERO.s / 2;
          HERO.y = Math.max(top + half, Math.min(H * 0.36, floor - half)) - H / 2;
        } else {
          const left = c0.offsetLeft + c0.offsetWidth + 24;
          HERO.s = Math.min(1, (W - 16 - left) / sq);
          const half = sq * HERO.s / 2;
          HERO.x = Math.min(Math.max(W * 0.7, left + half), W - 16 - half) - W / 2; HERO.y = 0;
        }
      }
      /* the ending: dish on top, the closing card under it, both inside the screen */
      const top = mob ? 76 : 80, bot = mob ? 20 : 66, gap = mob ? 8 : 4;
      const chh = cend.offsetHeight;
      let O = 0; if (dish[0]) { const { w, h } = sizeOf(0); O = Math.max(w, h) * 0.88; }
      const room = H - top - bot - chh - gap;
      END = { x: 0, y: 0, s: O ? Math.max(0.3, Math.min(1, room / O)) : 1 };
      const spare = Math.max(0, room - O * END.s);
      END.y = top + spare / 2 + O * END.s / 2 - H / 2;
      const cTop = top + spare / 2 + O * END.s + (O ? gap : 0);
      cend.style.top = (O ? cTop : Math.max(top, (H - chh) / 2)) + 'px';
      dim.style.top = Math.max(0, (O ? cTop : H / 2 - chh / 2) - 110) + 'px';
      fitWords();
    };

    /* ---------- per frame: only the writes that change ---------- */
    const set = (el, k, v) => { const c = el._c || (el._c = {}); if (c[k] !== v) { c[k] = v; el.style[k] = v; } };
    const L = (a, b, k) => a + (b - a) * k;
    const n1 = v => Math.round(v * 10) / 10;
    let ang = 0, spin = 0;
    const turnEl = $('.d0 .sp img', pin);
    const tick = () => {
      const t = gsap.ticker.time, W = K.W, H = K.H, mob = K.mob, smx = K.mouse.x, smy = K.mouse.y, e = mv.end, hp = mv.hp;
      const a = POS[0] || { x: 0, y: 0, s: 1 };
      const x0 = L(L(a.x, HERO.x, hp), END.x, e), y0 = L(L(a.y, HERO.y, hp), END.y, e), s0 = L(L(a.s, HERO.s, hp), END.s, e);
      const mx = smx * -16, my = smy * -12;
      for (let i = 0; i < 3; i++) if (dpos[i]) {
        const x = i ? POS[i].x : x0, y = i ? POS[i].y : y0, s = i ? POS[i].s : s0;
        set(dpos[i], 'translate', `calc(-50% + ${n1(x + mx)}px) calc(-50% + ${n1(y + my)}px)`);
        set(dpos[i], 'scale', String(Math.round(s * 1000) / 1000));
      }
      const wy = L(baseY, END.y, e);
      set(wordsBoxes[0], 'transform', `translate3d(${n1(smx * 26)}px,${n1(wy + smy * 16)}px,0)`);
      set(wordsBoxes[1], 'transform', `translate3d(${n1(smx * 26)}px,${n1(wy + smy * 16)}px,0)`);
      set(glows, 'transform', `translate3d(${n1(x0)}px,${n1(y0)}px,0)`);
      ang += gsap.ticker.deltaRatio() / 60 * 0.14 * orb.speed;
      if (turnEl) { spin += gsap.ticker.deltaRatio() / 60 * (360 / 70) * (1 - e); set(turnEl, 'transform', `rotate(${n1(L(spin, Math.round(spin / 360) * 360, e))}deg)`); }
      const alpha = orb.alpha * mv.intro, spread = orb.spread + (1 - mv.intro) * 2.6;
      const cx = W / 2 + x0, cy = H / 2 + y0;
      const R = DD / 2 * s0, kx = (mob ? 1.04 : Math.min(Math.max(W / H, 1), 1.45)) * (1 - 0.3 * hp), rx = R * spread * kx, ry = R * spread * orb.tilt;
      if (ringEl.style.visibility !== 'hidden') set(ringEl, 'transform', `translate3d(${n1(cx)}px,${n1(cy)}px,0) scale(${(rx * 1.15 / 50).toFixed(2)},${(ry * 1.15 / 50).toFixed(2)})`);
      const hide = alpha < 0.01;
      set(ingBox, 'visibility', hide ? 'hidden' : 'visible');
      if (hide) return;
      for (const o of ING) {
        const th = o.a + orb.spin + ang, s = Math.sin(th), c = Math.cos(th);
        const dep = (s + 1) / 2, sc = (0.7 + 0.42 * dep) * orb.scale;
        const x = cx + c * rx * o.r + smx * -34 * (s + 1.4), y = cy + s * ry * o.r + Math.sin(t * 1.1 + o.a * 3) * 7 * orb.speed + smy * -22 * (s + 1.4);
        o.el.style.transform = `translate3d(${n1(x - o.pw / 2 - o.pad)}px,${n1(y - o.ph / 2 - o.pad)}px,0) rotate(${n1(o.rot + ang * o.rs * 157 + orb.spin * 40)}deg) scale(${sc.toFixed(3)})`;
        set(o.el, 'zIndex', s > 0 ? '5' : '2');
        set(o.el, 'opacity', (alpha * (0.55 + 0.45 * dep)).toFixed(2));
      }
    };

    /* slow idle turns: they run only while the scene is on screen */
    const idle = [];
    if (dish[1]) idle.push(gsap.fromTo('.d1 .sp', { rotation: -3 }, { rotation: 3, duration: 3.2, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    new IntersectionObserver(es => { const on = es[0].isIntersecting; idle.forEach(tw => tw.paused(!on)); pin.classList.toggle('off', !on); }, { rootMargin: '120px' }).observe(pin);
    $$('.dish img', pin).forEach(im => { if (!im.complete) im.addEventListener('load', measure, { once: true }); });
    document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => measure());

    gsap.set('.wm .ch, .wi .ch, .wv .ch', { yPercent: 112 });
    gsap.set('.cp, .p1 .dish, .p2 .dish, .ovl, .gw, .bgs .bg, .glows .lt:not(.lh), .dim', { autoAlpha: 0 });
    gsap.set('.wa .cl1', { yPercent: 101 }); gsap.set('.wa .cl2', { yPercent: -101 });
    paint0(K, { bg: '#120b07', fg: '#f4eadb', mu: '#b6a893', shc: '#080503' });

    /* ---------- the timeline: hero, one chapter per dish, the ending ---------- */
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    const orbTo = (from, to, dur, at, ease = 'power2.inOut') => tl.fromTo(orb, from, { ...to, duration: dur, ease, immediateRender: false }, at);
    const fade = (sel, to, dur, at) => tl.to(sel, { autoAlpha: to, duration: dur }, at);
    const labels = ['hero'], names = ['Scroll'], heat = [[0.25, 'ember']];
    const HEAT = [[0.7, 'spice'], [1.2, 'ember'], [0.3, 'gold']];
    const chapter = (c, name, h) => { labels.push(name); names.push(c); heat.push(h); };
    tl.addLabel('hero', 0).to('.c0', { autoAlpha: 0, y: -70, duration: 0.6, ease: 'power2.in' }, 0.25).fromTo(mv, { hp: 1 }, { hp: 0, duration: 1.3 }, 0.25);
    let T = 0, leave = null, orbit = { spread: 1.3, tilt: 0.56, scale: 1.18, spin: 0 };
    orbTo({ spread: 1, tilt: 0.34, scale: 1, spin: 0, alpha: 1 }, { ...orbit, alpha: 1 }, 1.3, 0.25);
    const away = { spread: 3.6, tilt: 0.56, scale: 1.7, spin: 1.8, alpha: 0 };
    const cardIn = (c, at) => tl.fromTo(cards[c], { y: 50 }, { ...IN, immediateRender: false }, at);
    for (const c of CH) {
      const i = c.i, m = c.m, gws = `.gw.w${i}`;
      let label, next;
      if (leave) leave(T);
      if (i === 0) {
        tl.set(gws, { autoAlpha: 1 }, 0.3);
        if (has(0)) tl.to('.d0', { rotation: 160, scale: 0.86, duration: 1.3 }, 0.25);
        fade('.b0', 1, 1.2, 0.3); fade('.l0', 1, 1.2, 0.3); fade('.lh', 0, 1.2, 0.3);
        tl.to(`${gws} .ch`, { yPercent: 0, stagger: 0.06, duration: 0.8, ease: 'expo.out' }, 0.8)
          .to('.ring', { autoAlpha: has(0) ? 1 : 0, duration: 0.5 }, 1.0);
        cardIn(0, 1.1);
        label = 1.9; next = 2.3;
        leave = S => {
          tl.to('.c1', OUT, S).to('.ring', { autoAlpha: 0, duration: 0.4 }, S)
            .to(`${gws} .ch`, { yPercent: -112, stagger: 0.04, duration: 0.6, ease: 'power3.in' }, S + 0.1).set(gws, { autoAlpha: 0 }, S + 1);
          if (has(0)) tl.to('.d0', { rotation: 330, scale: 0.4, yPercent: 40, autoAlpha: 0, duration: 0.9, ease: 'power3.in' }, S + 0.15);
          orbTo(orbit, away, 1.1, S + 0.1, 'power3.in'); orbit = away;
        };
      } else if (i === 1) {
        const S = T;
        /* the smoke passes before the dish lands, so nothing covers it once it is there */
        tl.fromTo('.smokeA', { autoAlpha: 0, xPercent: -45, scale: 1.25 }, { autoAlpha: 1, xPercent: 0, scale: 1, duration: 0.5, ease: 'power1.out', immediateRender: false }, S + 0.15)
          .to('.smokeA', { autoAlpha: 0, xPercent: 45, duration: 0.6, ease: 'power1.in' }, S + 0.65);
        fade('.b1', 1, 1, S + 0.3); fade('.l1', 1, 1, S + 0.3); fade('.l0', 0, 1, S + 0.3); fade('.lh', 0, 0.6, S + 0.3);
        tl.fromTo('.flamesB', { autoAlpha: 0, yPercent: 100 }, { autoAlpha: 0.72, yPercent: 0, duration: 1.1, ease: 'power2.out', immediateRender: false }, S + 0.6);
        if (has(1)) tl.fromTo('.p1 .dish', { autoAlpha: 0, yPercent: 60, scale: 0.6, rotation: -50 }, { autoAlpha: 1, yPercent: 0, scale: 1, rotation: 0, duration: 1.1, ease: 'expo.out', immediateRender: false }, S + 0.7);
        tl.set(gws, { autoAlpha: 1 }, S + 0.7)
          .fromTo('.wa .cl1', { yPercent: 101 }, { yPercent: 0, duration: 1, ease: 'expo.out', immediateRender: false }, S + 0.75)
          .fromTo('.wa .cl2', { yPercent: -101 }, { yPercent: 0, duration: 1, ease: 'expo.out', immediateRender: false }, S + 0.75)
          .fromTo('.wa .cl2', { scale: 1.2 }, { scale: 1, duration: 1.1, ease: 'expo.out', immediateRender: false }, S + 0.75);
        if (has(1)) tl.to('.p1 .dish', { rotation: 6, duration: 1.2, ease: 'none' }, S + 1.3);
        else { const ring = { spread: 1.5, tilt: 0.7, scale: 1.1, spin: 2.4 }; orbTo(orbit, { ...ring, alpha: 0.85 }, 1.1, S + 0.8, 'expo.out'); orbit = { ...ring, alpha: 0.85 }; }
        cardIn(1, S + 1.25);
        label = S + 1.9; next = S + 2.3;
        leave = X => {
          tl.to('.c2', OUT, X - 0.05).to('.flamesB', { autoAlpha: 0, yPercent: 100, duration: 0.9, ease: 'power2.in' }, X)
            .to('.wa .cl1', { yPercent: -101, duration: 0.7, ease: 'power3.in' }, X).to('.wa .cl2', { yPercent: 101, duration: 0.7, ease: 'power3.in' }, X).set(gws, { autoAlpha: 0 }, X + 0.75);
          if (has(1)) tl.to('.p1 .dish', { autoAlpha: 0, yPercent: 70, rotation: 50, scale: 0.7, duration: 0.9, ease: 'power3.in' }, X);
          else { orbTo(orbit, away, 0.9, X, 'power3.in'); orbit = away; }
        };
      } else {
        const S = T;
        tl.fromTo('.smokeC', { autoAlpha: 0, xPercent: 70, scale: 1.4 }, { autoAlpha: 1, xPercent: 0, scale: 1.1, duration: 0.8, ease: 'power2.out', immediateRender: false }, S + 0.05)
          .to('.smokeC', { autoAlpha: 0, xPercent: -60, scale: 1.3, duration: 0.9, ease: 'power2.in' }, S + 0.85);
        fade('.b2', 1, 1, S + 0.4); fade('.l2', 1, 1, S + 0.4); fade('.l1', 0, 1, S + 0.4); fade('.l0', 0, 0.6, S + 0.4);
        tl.set(gws, { autoAlpha: 1 }, S + 0.6).to(`${gws} .ch`, { yPercent: 0, stagger: 0.07, duration: 0.8, ease: 'expo.out' }, S + 0.7);
        if (has(2)) tl.fromTo('.p2 .dish', { autoAlpha: 0, rotation: -38, scale: 0.55, yPercent: 12 }, { autoAlpha: 1, rotation: -4, scale: 1, yPercent: 0, duration: 1.1, ease: 'expo.out', immediateRender: false }, S + 0.6);
        else { const ring = { spread: 1.5, tilt: 0.7, scale: 1.1, spin: 2.4 }; orbTo(orbit, { ...ring, alpha: 0.85 }, 1.1, S + 0.7, 'expo.out'); orbit = { ...ring, alpha: 0.85 }; }
        if ($('.spot', pin)) tl.fromTo('.spot .sv', { autoAlpha: 0, scale: 0.4 }, { autoAlpha: 1, scale: 1, stagger: 0.1, duration: 0.4, ease: 'back.out(2)' }, S + 1.25);
        cardIn(2, S + 1.2);
        label = S + 2.0; next = S + 2.4;
        leave = X => {
          if ($('.spot', pin)) tl.to('.spot .sv', { autoAlpha: 0, scale: 0.4, stagger: 0.03, duration: 0.25 }, X);
          tl.to('.c3', OUT, X).to(`${gws} .ch`, { yPercent: -112, stagger: 0.04, duration: 0.6, ease: 'power3.in' }, X).set(gws, { autoAlpha: 0 }, X + 0.95);
          if (has(2)) tl.to('.p2 .dish', { autoAlpha: 0, scale: 1.4, rotation: 10, duration: 0.9, ease: 'power3.in' }, X + 0.1);
        };
      }
      chapter(c.w, 'ch' + i, HEAT[i]); tl.addLabel('ch' + i, label); T = next;
    }
    /* the ending: the first dish comes back and settles, the spices calm and go, the closing card rises */
    if (leave) leave(T); else T = 0.6;
    fade('.b3', 1, 1, T + 0.2); fade('.l3', 1, 1, T + 0.2); fade('.l2', 0, 1, T + 0.2); fade('.l1', 0, 0.6, T + 0.2); fade('.l0', 0, 0.6, T + 0.2); fade('.lh', 0, 0.6, T + 0.2);
    if (has(0)) tl.fromTo('.d0', { autoAlpha: 0, rotation: -200, scale: 0.3, yPercent: 0 }, { autoAlpha: 1, rotation: 0, scale: 0.88, yPercent: 0, duration: 1.2, ease: 'expo.out', immediateRender: false }, T + 0.5);
    const home = { spread: 1.16, tilt: 0.42, scale: 1.02, spin: 3, alpha: 1 };
    orbTo(away, home, 1.1, T + 0.6, 'expo.out');
    tl.set('.gw.we', { autoAlpha: 1 }, T + 0.6).to('.we .ch', { yPercent: 0, stagger: 0.05, duration: 0.8, ease: 'expo.out' }, T + 0.7);
    orbTo(home, { spread: 1.45, tilt: 0.42, scale: 0.8, spin: 3.3, alpha: 0 }, 1.0, T + 1.7, 'power2.inOut');
    tl.fromTo(orb, { speed: 1 }, { speed: 0.1, duration: 1, immediateRender: false }, T + 1.5)
      .fromTo(mv, { end: 0 }, { end: 1, duration: 1.0, ease: 'power3.inOut', immediateRender: false }, T + 1.5);
    fade('.dim', 1, 0.8, T + 1.9);
    tl.fromTo('.cend', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, immediateRender: false }, T + 2.1)
      .fromTo('.cend > *', { y: 46, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.12, duration: 0.7, ease: 'expo.out', immediateRender: false }, T + 2.1)
      .addLabel('end', T + 3.2)
      .to({}, { duration: 0.6 }, T + 3.2);
    labels.push('end'); names.push('Visit'); heat.push([0.18, 'gold']);
    if (mob0) heat.forEach(h => { h[0] *= 0.45; });
    measure();
    return {
      tl, labels, names, heat,
      imgs: [...$$('.dish img', pin), ...ING.map(o => o.im), ...srcs], measure, tick,
      preIntro: () => { measure(); if (has(0)) gsap.set('.d0 .sp', { scale: 0.25, rotation: -260, autoAlpha: 0 }); },
      intro: () => {
        const it = gsap.timeline();
        if (has(0)) it.to('.d0 .sp', { scale: 1, rotation: 0, autoAlpha: 1, duration: 2.2, ease: 'expo.out' }, 0);
        return it.to(mv, { intro: 1, duration: 2.4, ease: 'expo.out' }, 0.1);
      }
    };
  }
};
})();

(() => {
const { STAGES, I, B, sv, hero, card, pal, feature, word, pic, closer, esc1 } = window.SX;
/* ===================== ROSSO: tomato red and cream; the dish floats and its ingredients are named =====================
   The dishes are the property's own (SX.feature): A = the hero dish (named by its ingredients, and it comes back to
   close), B = the masterpiece moment, C = the cream "tonight" chapter (only when it has a photo).
   Basil, tomato, chilli, garlic and pizza slices are the design's own decoration.
   Every dish is placed by layout(): it takes the space the text leaves free, so nothing overlaps or is cut. */
const RO_ING = [ // src, width (share of the dish), aspect, where it lands (dish widths from the centre), turn
  ['slice1.webp', 0.30, 1.18, -0.68, -0.16, -25], ['basil2.webp', 0.12, 0.40, -0.40, -0.50, -40], ['tom1.webp', 0.26, 1.69, 0.56, -0.42, 10],
  ['slice2.webp', 0.28, 1.26, 0.76, 0.14, 30], ['chilli2.webp', 0.34, 5.14, 0.40, 0.60, 22], ['garlic.webp', 0.17, 1.31, 0.02, 0.66, 0]
];
const LAB = [[-0.36, -0.30, 'l'], [0.36, -0.34, ''], [0.38, 0.28, ''], [-0.34, 0.34, 'l']]; // chip anchors, in dish widths

const short = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
/* ingredient tags: short parts of the dish's own description; none when the text does not split into them */
const parts = desc => {
  const out = String(desc || '').split(/[.!?;]/)[0].split(/\s*,\s*|\s+(?:and|with|&)\s+/i)
    .map(p => p.trim().replace(/^(?:and|with|in)\s+/i, '').replace(/^(?:an?|the)\s+/i, '').replace(/^(?:handful|pinch|dash|drizzle|lots?|plenty)\s+of\s+/i, ''))
    .filter(p => p.length > 2 && p.length <= 22 && p.split(/\s+/).length <= 3);
  return out.length < 2 ? [] : out.slice(0, 4);
};
const dishes = D => {
  const [a, b, c] = feature(D, 3);
  return { a, b, c: c && c.ok ? c : null };
};
const isPizza = m => !!m && /pizz/i.test(m.name + ' ' + m.section);
const bigWords = ({ a, b, c }) => {
  const used = new Set();
  return [a, b, c].map(m => {
    if (!m || !m.ok) return ''; // a dish with no photo already stands as its word on the ring
    let w = word(m.section);
    if (!w || used.has(w.toLowerCase())) w = word(m.name);
    used.add(w.toLowerCase());
    return w;
  });
};
const dishSlot = (m, cls, sc, at, alt) => !m || !m.ok ? '' : `<div class="slot ro-dish ${cls}${m.cut ? ' cut' : ''}${isPizza(m) ? ' round' : ''}"${sc ? ' data-sc' : ''} style="${sv(at)}"><div class="obj"><i class="ro-sh" aria-hidden="true"></i><div class="ro-spin">${pic(m, 'plate', { alt })}</div></div></div>`;
/* a dish with no photo: its word on a ring, so the chapter still has a centre */
const medal = (m, w, cls, sc, at) => `<div class="slot ro-dish ${cls} nophoto"${sc ? ' data-sc' : ''} style="${sv(at)}" aria-hidden="true"><div class="obj"><div class="ro-spin"><div class="ro-med"><b>${esc1(w)}</b></div></div></div></div>`;

STAGES.rosso = {
  html: (D, K) => {
    const d = dishes(D), { a, b, c } = d;
    const words = bigWords(d);
    const at = { x: '71%', y: '45%', w: 'min(40vw,62vh)', mx: '50%', my: '30%', mw: '76vw' };
    const about = (m, n, o = {}) => card(K, n, { k: m.section, h: m.name, p: m.desc }, { r: m.price != null ? K.inr(m.price) : '', cls: m.name.length > 24 ? 'long' : '', ...o });
    const labs = a ? parts(a.desc) : [];
    const sig = c || b || a;
    return `
  <div class="ro-glow" data-sc aria-hidden="true"></div>
  <div class="ro-dark" data-sc aria-hidden="true"></div>
  <div class="ro-cream" data-sc aria-hidden="true"></div>
  <div class="ro-script" data-sc aria-hidden="true">${words.map((w, i) => w ? `<span class="s${i + 1}">${esc1(w)}</span>` : '').join('')}</div>
  <div class="ro-rail" data-sc aria-hidden="true"><i class="on"></i>${'<i></i>'.repeat(1 + (b ? 1 : 0) + (c ? 1 : 0) + 1)}</div>
  <div class="ro-ings" data-sc aria-hidden="true">${RO_ING.map(r => `<img src="/site7/img/${/slice/.test(r[0]) && !isPizza(a) ? (r[0] === 'slice1.webp' ? 'basil2.webp' : 'tom1.webp') : r[0]}" alt="" class="ri" decoding="async">`).join('')}</div>
  ${a && a.ok ? dishSlot(a, 'ro-pz hero', false, at) : medal(a || {}, a ? a.word : word(D.name), 'ro-pz hero', false, at)}
  ${labs.length ? `<div class="ro-labs" data-sc aria-hidden="true">${labs.map((t, i) => `<span class="rl ${LAB[i][2]}"><i></i>${esc1(t)}</span>`).join('')}</div>` : ''}
  <div class="slot ro-b1" data-sc style="${sv({ x: '93%', y: '19%', w: 'min(7vw,90px)', mx: '91%', my: '12%', mw: '13vw' })}"><div class="obj">${I('basil2.webp')}</div></div>
  <div class="slot ro-b2" data-sc style="${sv({ x: '50%', y: '73%', w: 'min(5vw,70px)', mx: '8%', my: '44%', mw: '11vw' })}"><div class="obj">${I('basil2.webp')}</div></div>
  ${b ? (b.ok ? dishSlot(b, 'ro-pa', true, at) : medal(b, b.word, 'ro-pa', true, at)) : ''}
  ${c ? dishSlot(c, 'ro-mg', true, at) : ''}
  ${sig ? `<div class="ro-band" data-sc><div class="rb"><span class="k">${esc1(sig.section)}</span><b>${esc1(short(sig.name, 46))}</b>${sig.price != null ? `<span class="p">${K.inr(sig.price)}</span>` : ''}</div>${B('#menu', 'See the menu', 'ro-pill')}</div>` : ''}
  ${hero({ tag: '<p class="tag fade"><span class="ro-n">01 —</span> <span data-tagline></span></p>' })}
  ${a ? about(a, 1) : ''}${b ? about(b, 2) : ''}${c ? about(c, 3, { btn: B('#tables', 'Reserve a table'), style: pal({ bg: '#f3e8d6', fg: '#8c2a1f', mu: '#7d5a4c', ac: '#a8322a', ai: '#f6ecdc', ln: 'rgba(140,42,31,.18)' }) }) : ''}
  ${closer(D, { cls: 'ro-end' + (String(D.name).length > 28 ? ' long' : '') })}`;
  },
  init(K) {
    const { pin, $, $$ } = K;
    const d = dishes(K.D), { a, b, c } = d;
    const touch = matchMedia('(pointer: coarse)').matches;
    const el = { a: $('.ro-pz', pin), b: $('.ro-pa', pin), c: $('.ro-mg', pin), c0: $('.c0', pin), c1: $('.c1', pin), c2: $('.c2', pin), c3: $('.c3', pin), band: $('.ro-band', pin), labs: $('.ro-labs', pin), end: $('.cend', pin), dark: $('.ro-dark', pin), cream: $('.ro-cream', pin) };
    const ri = $$('.ri', pin), rl = $$('.rl', pin), words = $$('.ro-script span', pin);
    const s1 = $('.ro-script .s1', pin), s2 = $('.ro-script .s2', pin), s3 = $('.ro-script .s3', pin);
    const L = { ball: { x: 0, y: 0, s: 1 }, end: { x: 0, y: 0, s: 1 }, ing: RO_ING.map(() => ({ x: 0, y: 0 })) };

    /* ---------- where each dish goes: the room the text leaves free ---------- */
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
    const place = (e, p) => { if (!e) return; e.style.left = p.x + 'px'; e.style.top = p.y + 'px'; e.style.setProperty('--sw', p.s + 'px'); };
    const box = (x0, x1, y0, y1, max) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.round(Math.max(110, Math.min(x1 - x0, y1 - y0, max))) });
    const layout = () => {
      const W = K.W, H = K.H, mob = K.mob, pd = Math.min(80, Math.max(18, W * 0.05)), top = mob ? 80 : 92;
      const beside = cp => pd + (cp ? cp.offsetWidth : 0) + 40; // desktop: the dish starts right of the text
      const bandH = el.band && !mob ? el.band.offsetHeight : 0;
      // hero
      const hb = mob ? box(W * 0.06, W * 0.94, top, el.c0.offsetTop - 14, H * 0.48)
        : box(beside(el.c0), W - pd, top, H - bandH - 22, Math.min(H * 0.66, W * 0.42));
      place(el.a, hb);
      // chapter one: the dish among its ingredients, the tags around it (phones: a row of tags under it)
      let ball = hb, labH = 0;
      if (el.c1) {
        if (mob) {
          if (el.labs) { el.labs.style.width = (W - 24) + 'px'; labH = el.labs.offsetHeight + 12; }
          ball = box(W * 0.14, W * 0.86, top + 8, el.c1.offsetTop - 18 - labH, H * 0.44);
          if (el.labs) el.labs.style.top = Math.min(el.c1.offsetTop - labH - 4, ball.y + ball.s / 2 + 10) + 'px';
        } else {
          if (el.labs) el.labs.style.width = el.labs.style.top = '';
          ball = box(beside(el.c1) + 30, W - pd - 30, top + 34, H - 130, Math.min(H * 0.56, W * 0.36));
        }
      }
      L.ball = { x: ball.x - hb.x, y: ball.y - hb.y, s: ball.s / hb.s };
      const x0 = mob ? 0 : beside(el.c1) - 14, y1 = mob ? (el.labs ? parseFloat(el.labs.style.top) - 4 : el.c1.offsetTop - 8) : H - 92;
      RO_ING.forEach((r, i) => {
        const w = Math.round(r[1] * ball.s), h = w / r[2], e = ri[i];
        const rad = Math.abs(r[5]) * Math.PI / 180, bw = w * Math.cos(rad) + h * Math.sin(rad), bh = w * Math.sin(rad) + h * Math.cos(rad);
        e.style.width = w + 'px'; e.style.left = (ball.x - w / 2) + 'px'; e.style.top = (ball.y - h / 2) + 'px';
        L.ing[i] = {
          x: clamp(ball.x + r[3] * ball.s, x0 + bw / 2 + 4, W - bw / 2 - 6) - ball.x,
          y: clamp(ball.y + r[4] * ball.s, top - 6 + bh / 2, y1 - bh / 2) - ball.y
        };
      });
      if (!mob) rl.forEach((e, i) => {
        const left = LAB[i][2] === 'l', w = e.offsetWidth, x = ball.x + LAB[i][0] * ball.s;
        e.style.left = clamp(left ? x - w : x, beside(el.c1) - 10, W - w - 10) + 'px';
        e.style.top = clamp(ball.y + LAB[i][1] * ball.s - e.offsetHeight / 2, top, H - 130) + 'px';
      });
      else rl.forEach(e => { e.style.left = e.style.top = ''; });
      // the other two chapters: the dish beside (or above) its card
      for (const [dish, cp] of [[el.b, el.c2], [el.c, el.c3]]) {
        if (!dish || !cp) continue;
        place(dish, mob ? box(W * 0.07, W * 0.93, top, cp.offsetTop - 18, H * 0.52)
          : box(beside(cp), W - pd, top, H - 100, Math.min(H * 0.68, W * 0.44)));
      }
      // the giant words always fit the screen
      words.forEach(w => K.fitWord(w, W * 0.9, H * 0.56));
      // the ending: the hero dish centred, the closing card under it, both clear of the nav
      const bm = mob ? 18 : 30, gap = mob ? 14 : 20, eh = el.end.offsetHeight, room = H - top - bm;
      const s = Math.max(100, Math.min(room - eh - gap, W * 0.74, H * 0.46, 480));
      const y0 = top + Math.max(0, (room - eh - s - gap) / 2);
      el.end.style.top = (y0 + s + gap) + 'px';
      L.end = { x: W / 2 - hb.x, y: y0 + s / 2 - hb.y, s: s / hb.s };
    };
    layout();

    /* ---------- idle life, only while the hero dish is on screen ---------- */
    const idle = [];
    const spinner = el.a && el.a.classList.contains('cut') && el.a.classList.contains('round') ? $('.ro-spin > *', el.a) : null;
    if (spinner) idle.push(gsap.to(spinner, { rotation: 360, duration: 80, ease: 'none', repeat: -1 }));
    else if (el.a) idle.push(gsap.to($('.ro-spin > *', el.a), { y: -10, duration: 3.2, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    idle.push(gsap.to('.ro-b1 .obj img', { y: -14, rotation: 8, duration: 3, ease: 'sine.inOut', yoyo: true, repeat: -1 }),
      gsap.to('.ro-b2 .obj img', { y: 12, rotation: -10, duration: 3.6, ease: 'sine.inOut', yoyo: true, repeat: -1 }));

    /* ---------- the scrubbed timeline ---------- */
    const set = v => ({ '--shc': v.bg, '--cntb': v.fg, '--cntc': v.mu, color: v.fg });
    const RED = { bg: '#8c2a1f', fg: '#f6ecdc', mu: '#efc9b8' }, DEEP = { bg: '#6e1d15', fg: '#f6ecdc', mu: '#efc9b8' }, CREAM = { bg: '#f3e8d6', fg: '#8c2a1f', mu: '#7d5a4c' };
    gsap.set(pin, { backgroundColor: RED.bg, ...set(RED) });
    gsap.set(el.dark, { autoAlpha: 0 });
    gsap.set(el.cream, { y: 0, yPercent: 101, visibility: 'visible' });
    gsap.set(ri, { autoAlpha: 0, scale: 0.2 });
    gsap.set([...rl, el.c1, el.c2, el.c3, el.b, el.c].filter(Boolean), { autoAlpha: 0 });
    if (s2 || s3) gsap.set([s2, s3].filter(Boolean), { yPercent: 60, autoAlpha: 0 });
    // only a round cut-out pizza may turn far; a photo or another dish only tilts
    const turn = (e, deg) => e && e.classList.contains('cut') && e.classList.contains('round') ? deg : deg > 0 ? 7 : -7;
    const IN = { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' }, OUT = { autoAlpha: 0, y: -40, duration: 0.45, ease: 'power2.in' };
    const cardIn = (cp, at) => tl.fromTo(cp, { autoAlpha: 0, y: 50 }, IN, at);
    const wordSwap = (out, inn, at) => {
      if (out) tl.to(out, { yPercent: -60, autoAlpha: 0, duration: 0.6, ease: 'power3.in' }, at);
      if (inn) tl.to(inn, { yPercent: 0, autoAlpha: 1, duration: 0.9, ease: 'expo.out' }, at + 0.55);
    };
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    const labels = ['hero'], names = ['Scroll'], heat = [[0.22, 'flour']];
    tl.addLabel('hero', 0).to(el.c0, { autoAlpha: 0, y: -60, duration: 0.6, ease: 'power2.in' }, 0.2);
    if (el.band) tl.to(el.band, { yPercent: 130, autoAlpha: 0, duration: 0.7, ease: 'power3.in' }, 0.2);
    tl.to('.ro-b1, .ro-b2', { autoAlpha: 0, scale: 0.4, duration: 0.6 }, 0.25);
    let T = 0, cur = null, curWord = s1; // cur: the dish now on screen
    if (a && el.c1) {
      tl.to(el.a, { x: () => L.ball.x, y: () => L.ball.y, scale: () => L.ball.s, duration: 1.2 }, 0.3)
        .to($('.ro-spin', el.a), { rotation: turn(el.a, 120), duration: 1.4 }, 0.3)
        .fromTo(ri, { autoAlpha: 0, x: 0, y: 0, scale: 0.2, rotation: 0 }, { autoAlpha: 1, scale: 1, x: i => L.ing[i].x, y: i => L.ing[i].y, rotation: i => RO_ING[i][5], stagger: 0.06, duration: 1, ease: 'expo.out' }, 0.7);
      if (rl.length) tl.fromTo(rl, { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, stagger: 0.08, duration: 0.45, ease: 'back.out(2)' }, 1.2);
      cardIn(el.c1, 1.15).addLabel('ballet', 1.9);
      labels.push('ballet'); names.push(rl.length ? 'Ingredients' : short(word(a.name, 14), 16)); heat.push([0.4, 'flour']);
      cur = el.a; T = 2.3;
      tl.to(el.c1, OUT, T);
      if (rl.length) tl.to(rl, { autoAlpha: 0, duration: 0.3 }, T);
      tl.to(ri, { x: i => L.ing[i].x * 2.4, y: i => L.ing[i].y * 2.4, rotation: i => RO_ING[i][5] * 3, autoAlpha: 0, duration: 0.9, ease: 'power3.in' }, T + 0.1);
    }
    const leave = at => {
      if (!cur) return;
      tl.to($('.obj', cur), { yPercent: -90, scale: 0.5, autoAlpha: 0, duration: 0.8, ease: 'power3.in' }, at)
        .to($('.ro-spin', cur), { rotation: turn(cur, 260), duration: 0.8, ease: 'power3.in' }, at)
        .set(cur, { autoAlpha: 0 }, at + 0.82);
    };
    // the masterpiece: the second dish rises on a deeper red
    if (b && el.c2) {
      leave(T + 0.1);
      tl.to(el.dark, { autoAlpha: 1, duration: 0.9 }, T + 0.1).set(pin, set(DEEP), T + 0.5);
      wordSwap(curWord, s2, T + 0.1); curWord = s2;
      tl.set(el.b, { autoAlpha: 1 }, T + 0.45)
        .fromTo($('.obj', el.b), { yPercent: 110, scale: 0.7, autoAlpha: 0 }, { yPercent: 0, scale: 1, autoAlpha: 1, duration: 1.1, ease: 'expo.out', immediateRender: false }, T + 0.45)
        .fromTo($('.ro-spin', el.b), { rotation: turn(el.b, -40) }, { rotation: 0, duration: 1.1, ease: 'expo.out' }, T + 0.45);
      cardIn(el.c2, T + 0.95).addLabel('best', T + 1.7);
      labels.push('best'); names.push('Our best'); heat.push([0.28, 'gold']);
      cur = el.b; T += 2.15;
      tl.to(el.c2, OUT, T);
    }
    // the cream sheet comes up and the third dish drops onto it
    if (c && el.c3 && el.c) {
      leave(T + 0.05);
      tl.to(el.cream, { yPercent: 0, duration: 1, ease: 'power3.inOut' }, T + 0.15).set(pin, set(CREAM), T + 0.75);
      wordSwap(curWord, s3, T + 0.1); curWord = s3;
      tl.set(el.c, { autoAlpha: 1 }, T + 0.65)
        .fromTo($('.obj', el.c), { yPercent: -130, scale: 0.6, autoAlpha: 0 }, { yPercent: 0, scale: 1, autoAlpha: 1, duration: 1.2, ease: 'expo.out', immediateRender: false }, T + 0.65)
        .fromTo($('.ro-spin', el.c), { rotation: turn(el.c, -200) }, { rotation: 0, duration: 1.2, ease: 'expo.out' }, T + 0.65);
      cardIn(el.c3, T + 1.15).addLabel('table', T + 1.95);
      labels.push('table'); names.push(short(word(c.section, 14), 16)); heat.push([0.14, 'flour']);
      cur = el.c; T += 2.35;
      tl.to(el.c3, OUT, T);
    }
    // the ending: the hero dish comes back to the middle of the red, the closing card rises under it
    const ret = cur !== el.a;
    if (ret) leave(T + 0.05);
    else tl.to(ri, { autoAlpha: 0, duration: 0.3 }, T);
    if (curWord) tl.to(curWord, { autoAlpha: 0, duration: 0.5 }, T + 0.1);
    if (c && el.c) tl.to(el.cream, { yPercent: 101, duration: 0.9, ease: 'power3.inOut' }, T + 0.2);
    tl.to(el.dark, { autoAlpha: 0, duration: 0.6 }, T + 0.2).set(pin, set(RED), T + 0.6);
    if (ret && el.a) {
      // hidden while it is away, so it can jump to the end spot and arrive from below
      tl.set(el.a, { x: () => L.end.x, y: () => L.end.y, scale: () => L.end.s, autoAlpha: 1 }, T + 0.9)
        .set($('.ro-spin', el.a), { rotation: 0 }, T + 0.9)
        .fromTo($('.obj', el.a), { yPercent: 70, scale: 0.6, autoAlpha: 0 }, { yPercent: 0, scale: 1, autoAlpha: 1, duration: 1, ease: 'expo.out', immediateRender: false }, T + 0.9);
    } else if (el.a) {
      tl.to(el.a, { x: () => L.end.x, y: () => L.end.y, scale: () => L.end.s, duration: 1, ease: 'power3.inOut' }, T + 0.2)
        .to($('.ro-spin', el.a), { rotation: 0, duration: 1 }, T + 0.2);
    }
    tl.fromTo(el.end, { y: 90, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.8, ease: 'expo.out' }, T + 1.15)
      .addLabel('end', T + 2)
      .to({}, { duration: 0.6 }, T + 2);
    labels.push('end'); names.push('Visit'); heat.push([0.1, 'gold']);

    const rail = $$('.ro-rail i', pin), back = T + 0.8, gone = (b || c) ? 3.3 : 99;
    let live = true;
    return {
      tl, labels, names, heat,
      measure: layout,
      tick: () => { const t = tl.time(), on = t < gone || t > back; if (on !== live) { live = on; idle.forEach(x => x.paused(!on)); } },
      onChapter: i => rail.forEach((r, j) => r.classList.toggle('on', j === i)),
      preIntro: () => { if (el.a) gsap.set($('.obj', el.a), { scale: 0.3, autoAlpha: 0 }); if (el.a) gsap.set($('.ro-spin', el.a), { rotation: turn(el.a, -180) }); if (el.band) gsap.set(el.band, { yPercent: 110 }); gsap.set('.ro-b1 .obj, .ro-b2 .obj', { scale: 0 }); gsap.set('.ro-script', { autoAlpha: 0, yPercent: 20 }); },
      intro: () => {
        const it = gsap.timeline();
        if (el.a) it.to($('.obj', el.a), { scale: 1, autoAlpha: 1, duration: 2, ease: 'expo.out' }, 0).to($('.ro-spin', el.a), { rotation: 0, duration: 2, ease: 'expo.out' }, 0);
        if (el.band) it.to(el.band, { yPercent: 0, duration: 1.2, ease: 'expo.out' }, 0.5);
        return it.to('.ro-script', { autoAlpha: 1, yPercent: 0, duration: 1.6, ease: 'expo.out' }, 0.1)
          .to('.ro-b1 .obj, .ro-b2 .obj', { scale: 1, duration: 1.2, stagger: 0.15, ease: 'back.out(2)' }, 0.7);
      }
    };
  }
};
})();

(() => {
const { STAGES, I, B, sv, hero, card, pal, draw, feature, word, pic, closer } = window.SX;
/* ===================== CURRENT: cream paper over charcoal; a sauce stream flows into the bowl =====================
   The dishes are the property's own (SX.feature): A = the hero bowl, B = the second chapter (lifted up with
   chopsticks), B–D = the row of small cards. A comes back on the red panel, is named, and settles for the closer.
   Sauce stream, chillies, anise, ribbons, chopsticks and the two panels are the design's own decoration.
   Every dish is placed by layout(): it takes the space the text leaves free, so nothing overlaps or is cut. */
const short = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const RIB = ['M-40,150 C220,20 250,540 520,440 S820,190 740,330', 'M-40,190 C230,70 240,590 520,486 S850,226 776,350'];
const dishes = K => { const [a, b, c, d] = feature(K.D, 4); return { a, b, rest: [b, c, d].filter(Boolean) }; };
const dishSlot = (m, cls, o) => m && m.ok
  ? `<div class="slot cu-dish ${cls}${m.cut ? ' cut' : ''}"${o.sc === false ? '' : ' data-sc'} style="${sv(o.at)}"><div class="obj">${pic(m, 'bowl')}</div>${o.extra || ''}</div>` : '';
const ghost = (m, cls) => m && !m.ok ? `<div class="cu-word ${cls}" data-sc aria-hidden="true"><span>${window.SX.esc1(m.word)}</span></div>` : '';

STAGES.current = {
  html: (D, K) => {
    const { a, b, rest } = dishes(K);
    const fl = [['chilli1.webp', '86%', '22%', 'min(12vw,150px)', '84%', '12%', '24vw', -30], ['chilli2.webp', '54%', '17%', 'min(14vw,170px)', '18%', '13%', '24vw', 18], ['anise1.webp', '92%', '72%', 'min(6vw,78px)', '89%', '44%', '13vw', 0], ['chilli1.webp', '50%', '86%', 'min(8vw,110px)', '11%', '45%', '15vw', 64]];
    const mid = { x: '69%', y: '52%', w: 'min(40vw,64vh)', mx: '50%', my: '32%', mw: '72vw' };
    const about = (m, n, o) => card(K, n, { k: m.section, h: m.name, p: m.desc }, { r: m.price != null ? K.inr(m.price) : '', cls: m.name.length > 26 ? 'long' : '', ...o });
    return `
  <div class="cu-sun" data-sc aria-hidden="true"></div>
  ${a && a.ok ? '<svg class="cu-pour" data-sc aria-hidden="true"><path class="pd" pathLength="1"/><path class="pd fl" pathLength="1"/></svg>' : ''}
  ${fl.map((f, i) => `<div class="slot cu-ch cu-ch${i}" data-sc style="${sv({ x: f[1], y: f[2], w: f[3], mx: f[4], my: f[5], mw: f[6] })}"><div class="obj" style="rotate:${f[7]}deg">${I(f[0])}</div></div>`).join('')}
  ${ghost(a, 'cu-wh')}
  ${dishSlot(a, 'cu-a hero', { sc: false, at: { x: '69%', y: '54%', w: 'min(40vw,64vh)', mx: '50%', my: '30%', mw: '72vw' } })}
  ${b ? `<div class="cu-panel" data-sc>
    <svg class="cu-rib" aria-hidden="true"><defs><linearGradient id="cug" x1="0" x2="1"><stop offset="0" stop-color="#7a1a10"/><stop offset=".55" stop-color="#d23a2a"/><stop offset="1" stop-color="#f0a040"/></linearGradient></defs><path class="r1" pathLength="1"/><path class="r2" pathLength="1"/></svg>
    ${ghost(b, 'cu-wb')}
    ${dishSlot(b, 'cu-b', { at: mid, extra: '<div class="cu-stk" aria-hidden="true"><i></i><i></i></div>' })}
  </div>` : ''}
  <div class="cu-red" data-sc aria-hidden="true"></div>
  ${ghost(a, 'cu-wa')}
  ${dishSlot(a, 'cu-ret', { at: mid })}
  ${['chilli2.webp', 'anise1.webp', 'chilli1.webp'].map((f, i) => `<div class="slot cu-fly cu-fly${i}" data-sc style="${sv({ x: '62%', y: '45%', w: i === 1 ? 'min(9vw,80px)' : 'min(20vw,140px)', z: 9 })}"><div class="obj">${I(f)}</div></div>`).join('')}
  ${rest.length ? `<div class="cu-cards" data-sc>${rest.map(m => `<div class="cu-card${m.ok ? '' : ' bare'}">${m.ok ? `<div class="cu-ph">${pic(m, 'card')}</div>` : ''}<b>${K.esc(short(m.name, 44))}</b><span>${m.price != null ? K.inr(m.price) : ''}</span></div>`).join('')}</div>` : ''}
  ${hero({ ctas: B('#menu', 'Order now') + '<a class="cu-arrow mag" href="#menu" aria-label="See the menu"><span aria-hidden="true">→</span></a>' })}
  ${b ? about(b, 1, { style: pal({ bg: '#1d1b1a', fg: '#f3ece0', mu: '#b3a99e', ac: '#e0503a', ln: 'rgba(243,236,224,.16)' }) }) : ''}
  ${a ? about(a, 2, { btn: B('#tables', 'Book a table'), style: pal({ bg: '#8a1b14', fg: '#fff6ec', mu: '#f3cbbf', ac: '#fff6ec', ai: '#a3221a', ln: 'rgba(255,246,236,.2)' }) }) : ''}
  ${closer(D, { cls: 'cu-end' })}`;
  },
  init(K) {
    const { pin, $, $$ } = K;
    const { a, b } = dishes(K);
    const touch = matchMedia('(pointer: coarse)').matches;
    const el = { sun: $('.cu-sun', pin), pour: $('.cu-pour', pin), a: $('.cu-a', pin), b: $('.cu-b', pin), ret: $('.cu-ret', pin), flies: $$('.cu-fly', pin), row: $('.cu-cards', pin), c0: $('.c0', pin), c1: $('.c1', pin), c2: $('.c2', pin), end: $('.cend', pin), wh: $('.cu-wh', pin), wa: $('.cu-wa', pin), wb: $('.cu-wb', pin) };
    const panel = $('.cu-panel', pin), red = $('.cu-red', pin);
    const L = { fly: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], end: { x: 0, y: 0, s: 1 } };

    /* ---------- where each dish goes: the room the text leaves free ---------- */
    const place = (e, p) => { if (!e) return; e.style.left = p.x + 'px'; e.style.top = p.y + 'px'; e.style.setProperty('--sw', p.s + 'px'); };
    const box = (x0, x1, y0, y1, max) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.round(Math.max(110, Math.min(x1 - x0, y1 - y0, max))) });
    const fit = (w, p) => { if (!w) return; w.style.left = p.x + 'px'; w.style.top = p.y + 'px'; K.fitWord(w.firstElementChild, p.w, p.h); };
    const layout = () => {
      const W = K.W, H = K.H, mob = K.mob, pd = Math.min(80, Math.max(18, W * 0.05)), top = mob ? 76 : 88;
      const beside = c => pd + (c ? c.offsetWidth : 0) + 36; // desktop: the dish starts right of the text
      // hero
      const hb = mob ? box(W * 0.04, W * 0.96, top, el.c0.offsetTop - 10, H * 0.5)
        : box(beside(el.c0), W - pd * 0.6, top, H - 96, Math.min(H * 0.68, W * 0.42));
      place(el.a, hb);
      fit(el.wh, { x: hb.x, y: hb.y, w: hb.s * 0.92, h: hb.s * 0.4 });
      el.sun.style.left = hb.x + 'px'; el.sun.style.top = hb.y + 'px'; el.sun.style.width = hb.s * 1.34 + 'px';
      if (el.pour) {
        const { x, y, s } = hb, end = y - s * 0.2;
        el.pour.setAttribute('viewBox', `0 0 ${W} ${H}`);
        const d = `M${x - s * 0.06},-30 C${x - s * 0.1},${end * 0.35} ${x + s * 0.12},${end * 0.6} ${x + s * 0.01},${end}`;
        el.pour.querySelectorAll('path').forEach(p => p.setAttribute('d', d));
      }
      // the ribbon is drawn in screen pixels (from a 1000 × 600 sketch), so its draw-on reaches the end at any width
      $$('.cu-rib path', pin).forEach((r, i) => r.setAttribute('d', RIB[i].replace(/(-?\d+),(-?\d+)/g, (_, x, y) => `${(x * W / 1000).toFixed(1)},${(y * H / 600).toFixed(1)}`)));
      const rs = $('.cu-rib', pin); if (rs) rs.setAttribute('viewBox', `0 0 ${W} ${H}`);
      // second chapter: B beside (or above) its card
      if (b && el.c1) {
        const p = mob ? box(W * 0.11, W * 0.89, top, el.c1.offsetTop - 16, H * 0.56)
          : box(beside(el.c1), W - pd - 24, top, H - 112, H * 0.68);
        place(el.b, p);
        fit(el.wb, { x: p.x, y: p.y, w: mob ? W * 0.9 : W - beside(el.c1) - pd, h: H * 0.26 });
      }
      // third chapter: A comes back, with the row of small dishes under it
      let fire = { x: W / 2, y: H * 0.34, s: Math.min(W, H) * 0.5 };
      if (el.c2) {
        const rowH = el.row ? el.row.offsetHeight : 0;
        const low = mob ? el.c2.offsetTop - 14 : H - 112;
        const rowBottom = mob ? el.c2.offsetTop - 12 : H - Math.max(128, H * 0.12);
        const show = !!rowH && rowBottom - rowH - 14 - top >= (mob ? 150 : 200);
        const x0 = mob ? W * 0.06 : beside(el.c2), x1 = mob ? W * 0.94 : W - pd;
        fire = box(x0, x1, top, show ? rowBottom - rowH - 14 : low, mob ? H * 0.5 : H * 0.62);
        if (el.row) {
          el.row.classList.toggle('off', !show);
          el.row.style.top = (rowBottom - rowH) + 'px';
          el.row.style.left = Math.max(8, Math.min(W - el.row.offsetWidth - 8, (x0 + x1) / 2 - el.row.offsetWidth / 2)) + 'px';
        }
        fit(el.wa, { x: fire.x, y: fire.y, w: (x1 - x0) * 0.94, h: H * 0.24 });
      }
      place(el.ret, fire);
      // the chillies burst out around the returning bowl and stay inside the screen
      const FLY = [[-0.56, -0.34], [0.56, -0.38], [0.52, 0.34]];
      el.flies.forEach((f, i) => {
        place(f, { x: fire.x, y: fire.y, s: f.offsetWidth || 100 });
        const half = (f.offsetWidth || 100) / 2;
        const x = Math.max(half + 4, Math.min(W - half - 4, fire.x + FLY[i][0] * fire.s));
        const y = Math.max(top + 8, fire.y + FLY[i][1] * fire.s);
        L.fly[i] = { x: x - fire.x, y: y - fire.y };
      });
      // the ending: the bowl centred, the closing card under it, both clear of the nav and the counter
      const bm = mob ? 20 : (W < 1200 ? 118 : 44), gap = mob ? 14 : 22, eh = el.end.offsetHeight;
      const room = H - top - bm;
      const s = el.ret ? Math.max(100, Math.min(room - eh - gap, W * 0.78, H * 0.48, 500)) : 0;
      const y0 = top + Math.max(0, (room - eh - (s ? s + gap : 0)) / 2);
      el.end.style.top = (y0 + (s ? s + gap : 0)) + 'px';
      L.end = { x: W / 2 - fire.x, y: y0 + s / 2 - fire.y, s: s / fire.s || 1 };
    };
    layout();

    /* ---------- idle life, only while the hero is on screen ---------- */
    const idle = [];
    const pours = el.pour ? $$('path:not(.fl)', el.pour) : [], flows = el.pour ? $$('path.fl', el.pour) : [];
    pours.forEach(draw);
    if (flows.length && !touch) {
      gsap.set(flows, { strokeDasharray: '0.05 0.06', strokeDashoffset: 0, autoAlpha: 0 });
      idle.push(gsap.to(flows, { strokeDashoffset: -1.1, duration: 3, ease: 'none', repeat: -1 }));
    } else gsap.set(flows, { display: 'none' });
    $$('.cu-ch .obj', pin).forEach((o, i) => idle.push(gsap.to(o, { y: 16 + i * 4, rotation: '+=8', duration: 2.4 + i * 0.4, ease: 'sine.inOut', yoyo: true, repeat: -1 })));
    if (el.a) idle.push(gsap.to($('.obj', el.a), { y: -10, duration: 3, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    const rib = $$('.cu-rib path', pin);
    if (!touch) draw(rib); // phones keep the ribbon drawn: redrawing a full-screen path every frame is slow

    /* ---------- the scrubbed timeline ---------- */
    const set = c => ({ backgroundColor: c.bg, '--shc': c.bg, '--cntb': c.fg, '--cntc': c.mu, color: c.fg });
    gsap.set(pin, set({ bg: '#f2ebdd', fg: '#2a1c17', mu: '#6f5f55' }));
    if (panel) gsap.set(panel, { yPercent: 101 });
    gsap.set(red, { xPercent: 101 });
    gsap.set([el.c1, el.c2, el.ret, el.wa, el.row, ...el.flies].filter(Boolean), { autoAlpha: 0 });
    const heroStuff = [el.sun, el.pour, el.a, el.wh, ...$$('.cu-ch', pin)].filter(Boolean);
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    const labels = ['hero'], names = ['Scroll'], heat = [[0.18, 'flake']];
    tl.addLabel('hero', 0).to(el.c0, { autoAlpha: 0, y: -60, duration: 0.6, ease: 'power2.in' }, 0.2);
    if (el.pour) tl.to(el.pour, { autoAlpha: 0, duration: 0.4 }, 0.25);
    if (el.wh) tl.to(el.wh, { autoAlpha: 0, duration: 0.6 }, 0.3);
    if (el.a) tl.to(el.a, { y: () => -K.H * 0.06, scale: 0.9, duration: 1 }, 0.3);
    tl.to('.cu-ch', { y: () => K.H * 0.3, autoAlpha: 0, stagger: 0.05, duration: 0.8, ease: 'power2.in' }, 0.3);
    const chName = (m, other) => short(other && other.section === m.section ? word(m.name) : m.section, 16);
    let T = 0.6;
    if (b && el.c1) {
      tl.to(panel, { yPercent: 0, duration: 1, ease: 'power3.inOut' }, T)
        .set(pin, set({ bg: '#1d1b1a', fg: '#f3ece0', mu: '#a79d92' }), T + 0.35)
        .set(heroStuff, { autoAlpha: 0 }, T + 1.02);
      if (!touch) tl.to(rib, { strokeDashoffset: 0, duration: 1.2, stagger: 0.15, ease: 'power2.out' }, T + 0.4);
      if (el.b) {
        tl.fromTo($('.obj', el.b), { yPercent: 60, scale: 0.6, rotation: -30, autoAlpha: 0 }, { yPercent: 0, scale: 1, rotation: 0, autoAlpha: 1, duration: 1.1, ease: 'expo.out' }, T + 0.4)
          .fromTo($('.cu-stk', el.b), { xPercent: 260, yPercent: -40, autoAlpha: 0 }, { xPercent: 0, yPercent: 0, autoAlpha: 1, duration: 0.9, ease: 'expo.out' }, T + 0.8);
      }
      if (el.wb) tl.fromTo(el.wb.firstElementChild, { yPercent: 40, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 1, ease: 'expo.out' }, T + 0.5);
      tl.fromTo(el.c1, { y: 50, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.6, ease: 'power3.out' }, T + 0.85)
        .addLabel('flow', T + 1.7)
        .to(el.c1, { autoAlpha: 0, y: -40, duration: 0.45, ease: 'power2.in' }, T + 2.1);
      labels.push('flow'); names.push(chName(b, a)); heat.push([0.12, 'ember']);
      T += 2.2;
    }
    // the red panel wipes in from the right
    tl.to(red, { xPercent: 0, duration: 1, ease: 'power3.inOut' }, T)
      .set(pin, set({ bg: '#a3221a', fg: '#fff6ec', mu: '#f3c9bf' }), T + 0.5)
      .set([...heroStuff, panel].filter(Boolean), { autoAlpha: 0 }, T + 1.02);
    if (a && el.c2) {
      if (el.ret) tl.fromTo(el.ret, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 }, T + 0.35)
        .fromTo($('.obj', el.ret), { scale: 0.4, rotation: 120 }, { scale: 1, rotation: 0, duration: 1.2, ease: 'expo.out' }, T + 0.35);
      if (el.wa) tl.fromTo(el.wa, { autoAlpha: 0, scale: 0.8 }, { autoAlpha: 1, scale: 1, duration: 1, ease: 'expo.out' }, T + 0.45);
      tl.fromTo(el.flies, { autoAlpha: 0, x: 0, y: 0, scale: 0.3 }, { autoAlpha: 1, x: i => L.fly[i].x, y: i => L.fly[i].y, rotation: i => [-60, 40, 90][i], scale: 1, stagger: 0.07, duration: 1.1, ease: 'expo.out' }, T + 0.55);
      if (el.row) tl.set(el.row, { autoAlpha: 1 }, T + 0.7).fromTo(el.row.children, { y: 80, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.12, duration: 0.8, ease: 'expo.out' }, T + 0.7);
      tl.fromTo(el.c2, { y: 50, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.6, ease: 'power3.out' }, T + 0.9)
        .addLabel('fire', T + 1.75);
      labels.push('fire'); names.push(chName(a, b)); heat.push([0.3, 'ember']);
      // clear the table: the card, the row and the chillies leave, the bowl settles in the middle
      const E = T + 2.1;
      tl.to(el.c2, { autoAlpha: 0, y: -40, duration: 0.45, ease: 'power2.in' }, E)
        .to(el.flies, { autoAlpha: 0, scale: 0.5, x: i => L.fly[i].x * 1.5, y: i => L.fly[i].y * 1.5, duration: 0.6, ease: 'power2.in' }, E);
      if (el.row) tl.to(el.row, { autoAlpha: 0, y: 60, duration: 0.45, ease: 'power2.in' }, E);
      if (el.wa) tl.to(el.wa, { autoAlpha: 0, duration: 0.4 }, E);
      if (el.ret) tl.to(el.ret, { x: () => L.end.x, y: () => L.end.y, scale: () => L.end.s, duration: 1, ease: 'power3.inOut' }, E + 0.2);
      T = E + 0.55;
    } else T += 0.7;
    tl.fromTo(el.end, { y: 90, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.8, ease: 'expo.out' }, T)
      .addLabel('end', T + 0.85)
      .to({}, { duration: 0.6 }, T + 0.85);
    labels.push('end'); names.push('Visit'); heat.push([0.06, 'ember']);

    let live = true;
    return {
      tl, labels, names, heat,
      measure: layout,
      tick: () => { const on = tl.time() < 1.65; if (on !== live) { live = on; idle.forEach(t => t.paused(!on)); } },
      preIntro: () => { if (el.a) gsap.set($('.obj', el.a), { yPercent: 40, scale: 0.6, autoAlpha: 0 }); gsap.set('.cu-ch', { autoAlpha: 0, y: () => -K.H * 0.4 }); gsap.set(el.sun, { scale: 0.4, autoAlpha: 0 }); },
      intro: () => {
        const it = gsap.timeline().to(el.sun, { scale: 1, autoAlpha: 1, duration: 1.6, ease: 'expo.out' });
        if (el.a) it.to($('.obj', el.a), { yPercent: 0, scale: 1, autoAlpha: 1, duration: 1.6, ease: 'expo.out' }, 0.1);
        if (pours.length) it.to(pours, { strokeDashoffset: 0, duration: 1.2, ease: 'power2.inOut' }, 0.5);
        if (flows.length && !touch) it.to(flows, { autoAlpha: 1, duration: 0.4 }, 1.4);
        return it.to('.cu-ch', { autoAlpha: 1, y: 0, stagger: 0.1, duration: 1.4, ease: 'bounce.out' }, 0.4);
      }
    };
  }
};
})();

(() => {
const { STAGES, I, B, sv, hero, paint0, feature, pic, closer, esc1, word } = window.SX;
/* ===================== EMBER: coals, a giant thin name, ghost numerals; the dish turns over the fire =====================
   The dishes are the property's own (SX.feature): A = feature[0], dropped in and turned over the fire (the "skewer"),
   B = the second one, served as the platter and left on the table for the closer. Coals, flames, smoke and the rail
   icons are the design's own. A dish with no photo is shown as its word. Every dish is placed by layout(): it takes
   the room the text leaves free, so nothing overlaps or is cut. */
const ICONS = ['<path d="M12 3c1 3 4 5 4 9a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 0-8z"/>', '<path d="M5 19c8 0 14-6 14-14C11 5 5 11 5 19zm0 0 7-7"/>', '<path d="M4 9h16M6 9l1 10h10l1-10M9 9V6a3 3 0 0 1 6 0v3"/>'];
/* ingredient tags: short parts of the dish's own description */
const tags = desc => {
  const out = [];
  for (let p of String(desc || '').split(/,|;|\.\s+|\s+and\s+|\s+&\s+/i)) {
    p = p.trim().replace(/[.!]+$/, '').replace(/^(and|with|a|an|the)\s+/i, '').replace(/\s+(on|in|with|off|to|from|for|of|over|by|at|under|until)\b.*$/i, '');
    if (!p || p.length < 3 || p.length > 18 || p.split(/\s+/).length > 3 || /^(straight|then|finished|made|served|just|so|all|it|two to|slow|cooked|one)\b/i.test(p)) continue;
    p = p[0].toUpperCase() + p.slice(1);
    if (!out.includes(p)) out.push(p);
    if (out.length === 4) break;
  }
  return out.length > 1 ? out : [];
};
/* a long name is set on two lines of about the same length */
const lines = name => {
  const s = String(name || '').trim(), ws = s.split(/\s+/);
  if (s.length <= 13 || ws.length < 2) return [s];
  let best = null;
  for (let i = 1; i < ws.length; i++) { const a = ws.slice(0, i).join(' '), b = ws.slice(i).join(' '), m = Math.max(a.length, b.length); if (!best || m < best.m) best = { m, l: [a, b] }; }
  return best.l;
};
const dishes = D => { const [a, b] = feature(D, 2); return { a, b }; };
const slot = (m, cls, kind, at) => m ? `<div class="slot em-dish ${cls}${m.ok ? (m.cut ? ' cut' : ' shot') : ' bare'}"${cls.includes('hero') ? '' : ' data-sc'} style="${sv(at)}"><div class="obj">${m.ok ? pic(m, kind) : `<div class="em-word" aria-hidden="true"><span>${esc1(m.word)}</span></div>`}</div></div>` : '';
const card = (K, n, m, btn) => `<div class="cp c${n}${m.name.length > 24 ? ' long' : ''}"><p class="k"><span>${esc1(m.section)}</span>${m.price > 0 ? `<span>${K.inr(m.price)}</span>` : ''}</p><h2>${esc1(m.name)}</h2>${m.desc ? `<p class="d">${esc1(m.desc)}</p>` : ''}${btn}</div>`;

STAGES.ember = {
  html: (D, K) => {
    const { a, b } = dishes(D);
    const heroOf = b && b.ok ? 'b' : a && a.ok ? 'a' : ''; // the dish the page shows when motion is off
    const at = { x: '64%', y: '52%', w: 'min(44vw,70vh)', mx: '50%', my: '32%', mw: '82vw' };
    const tg = a ? tags(a.desc) : [];
    return `
  <div class="full em-coals" data-sc aria-hidden="true">${I('coals.jpg')}</div>
  <div class="em-dim" data-sc aria-hidden="true"></div>
  <div class="em-name" data-sc aria-hidden="true"><span>${lines(D.name).map(l => `<i>${esc1(l)}</i>`).join('')}</span></div>
  <div class="em-ghost" data-sc aria-hidden="true"><b>1</b><b>2</b><b>3</b></div>
  <div class="em-rail" data-sc aria-hidden="true">${ICONS.map((p, i) => `<svg viewBox="0 0 24 24"${i ? '' : ' class="on"'}>${p}</svg>`).join('')}</div>
  <div class="em-cap" data-sc aria-hidden="true"><span>Section</span> <b>01</b> <span class="t">/ Fire</span></div>
  <div class="em-fire" data-sc aria-hidden="true"></div>
  ${slot(a, 'em-a' + (heroOf === 'a' ? ' hero' : ''), 'plate', at)}
  <div class="em-smoke" data-sc aria-hidden="true"></div>
  ${slot(b, 'em-b' + (heroOf === 'b' ? ' hero' : ''), 'soft', at)}
  ${a ? `<div class="em-tags" data-sc><p>${esc1(a.name)}</p>${tg.length ? `<ul>${tg.map(t => `<li>${esc1(t)}</li>`).join('')}</ul>` : ''}</div>` : ''}
  ${hero({ lede: false, ctas: B('#tables', 'Book a table') + B('#menu', 'Discover the menu', 'ghost') })}
  ${a ? card(K, 1, a, B('#menu', 'See the menu', 'ghost')) : ''}
  ${b ? card(K, 3, b, B('#tables', 'Book a table')) : ''}
  ${closer(D, { cls: 'em-end' })}`;
  },
  init(K) {
    const { pin, $, $$ } = K;
    const { a, b } = dishes(K.D);
    const fine = matchMedia('(pointer: fine)').matches, mob0 = K.mob;
    const name = $('.em-name span', pin), nameBox = $('.em-name', pin), ghosts = $$('.em-ghost b', pin), rail = $$('.em-rail svg', pin);
    const el = { a: $('.em-a', pin), b: $('.em-b', pin), tags: $('.em-tags', pin), c0: $('.c0', pin), c1: $('.c1', pin), c3: $('.c3', pin), end: $('.cend', pin), fire: $('.em-fire', pin), smoke: $('.em-smoke', pin) };
    $$('.em-name i', pin).forEach(i => K.splitChars(i, i.textContent));
    const lastSlot = b && b.ok ? el.b : a && a.ok ? el.a : null; // the dish that stays on the table at the end
    const P = { a: { x: 0, y: 0, s: 1 }, char: { x: 0, y: 0, s: 1 }, b: { x: 0, y: 0, s: 1 }, end: { x: 0, y: 0, s: 1 }, name: 0 };

    /* ---------- smoke and flames: the photo on black becomes its own light once, so no blend mode or mask on any frame ---------- */
    const srcs = [];
    const cutBlack = (box, src, w, aspect, mask) => {
      const im = new Image(); im.decoding = 'async';
      im.onload = () => {
        const cv = document.createElement('canvas'), own = w * im.naturalHeight / im.naturalWidth;
        cv.width = w; cv.height = Math.round(Math.min(own, w / aspect));
        const g = cv.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, cv.height - own, w, own);
        try {
          const d = g.getImageData(0, 0, cv.width, cv.height), px = d.data, W = cv.width, H = cv.height;
          for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
            const v = Math.max(px[i], px[i + 1], px[i + 2]);
            if (v) { const k = 255 / v; px[i] *= k; px[i + 1] *= k; px[i + 2] *= k; }
            px[i + 3] = (v - 22) * 1.1 * mask(x / W, y / H); // the floor: a JPG black is never quite zero
          }
          g.putImageData(d, 0, 0); box.append(cv);
        } catch (e) { /* a picture from another origin: leave the overlay empty */ }
      };
      im.src = src; srcs.push(im);
    };
    const clamp = v => Math.max(0, Math.min(1, v));
    cutBlack(el.fire, '/site7/img/flames.jpg', mob0 ? 520 : 960, K.W / (K.H * 0.62), (x, y) => clamp(y / 0.55));
    cutBlack(el.smoke, '/site7/img/smoke3.jpg', mob0 ? 420 : 760, K.W / K.H, (x, y) => clamp(Math.min(x, 1 - x) / 0.3) * clamp(y / 0.15));

    /* ---------- where everything goes: the room the text leaves free ---------- */
    const box = (x0, x1, y0, y1, max) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.round(Math.max(110, Math.min(x1 - x0, y1 - y0, max))) });
    const place = (e, p) => {
      if (!e) return; e.style.left = p.x + 'px'; e.style.top = p.y + 'px'; e.style.setProperty('--sw', p.s + 'px');
      const w = e.querySelector('.em-word>span'); if (w) K.fitWord(w, p.s * 0.94, p.s * 0.34);
    };
    const layout = () => {
      const W = K.W, H = K.H, mob = K.mob, pd = Math.min(80, Math.max(18, W * 0.05)), top = mob ? 76 : 88;
      /* the giant name: in the upper part of the hero, then just under the nav as a watermark */
      const two = name.children.length > 1;
      K.fitWord(name, W * (mob ? 0.9 : 0.84), H * (two ? (mob ? 0.09 : 0.17) : (mob ? 0.15 : 0.3)));
      const nh = name.offsetHeight;
      const ny = Math.max(top, H * (mob ? 0.27 : 0.38) - nh / 2);
      nameBox.style.top = ny + 'px';
      P.name = top - 2 - ny;
      const beside = c => pd + (c ? c.offsetWidth : 0) + (mob ? 0 : W * 0.04) + 40; // desktop: the dish starts right of the card
      const room = c => mob ? box(W * 0.05, W * 0.95, top, (c ? c.offsetTop - 14 : H * 0.6), H * 0.56)
        : box(beside(c), W - pd, top, H - 72, Math.min(H * 0.74, W * 0.48));
      const pa = a ? room(el.c1) : null, pb = b ? room(el.c3) : null;
      if (a) {
        P.a = pa; place(el.a, pa);
        const th = el.tags.offsetHeight, bot = mob ? 28 : 76;
        el.tags.style.bottom = bot + 'px';
        const c = box(W * 0.04, W * 0.96, top, H - bot - th - 14, Math.min(H * 0.66, W * 0.9));
        P.char = { x: c.x - pa.x, y: c.y - pa.y, s: c.s / pa.s };
      }
      if (b) { P.b = pb; place(el.b, pb); }
      /* the ending: the dish centred, the closing card under it, both clear of the nav and the counter */
      /* a long single word shrinks to fit, it is never broken in two */
      const en = el.end.querySelector('.en'); en.style.fontSize = '';
      if (en.scrollWidth > en.clientWidth + 1) en.style.fontSize = Math.floor(parseFloat(getComputedStyle(en).fontSize) * en.clientWidth / en.scrollWidth * 0.97) + 'px';
      const bm = mob ? 24 : 64, gap = mob ? 12 : 18, eh = el.end.offsetHeight, free = H - top - bm;
      const s = lastSlot ? Math.max(90, Math.min(free - eh - gap, W * 0.8, H * 0.5, 520)) : 0;
      const y0 = top + Math.max(0, (free - eh - (s ? s + gap : 0)) / 2);
      el.end.style.top = (y0 + (s ? s + gap : 0)) + 'px';
      if (lastSlot) { const base = lastSlot === el.a ? pa : pb; P.end = { x: W / 2 - base.x, y: y0 + s / 2 - base.y, s: s / base.s }; }
    };
    if (!K.D.headline) el.c0.classList.add('em-noline'); // no headline filled in: the giant name already says it
    layout();

    /* slow breathing of the coals, only with a mouse and only while the scene is on screen */
    const idle = [];
    if (fine) idle.push(gsap.to('.em-coals img', { scale: 1.08, duration: 14, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true }));
    new IntersectionObserver(es => { pin.classList.toggle('off', !es[0].isIntersecting); }, { rootMargin: '120px' }).observe(pin);

    gsap.set(['.cp', '.em-dish', '.em-fire', '.em-smoke', '.em-tags'].flatMap(s => $$(s, pin)), { autoAlpha: 0 });
    gsap.set(ghosts, { autoAlpha: 0, xPercent: -20 });
    paint0(K, { bg: '#0e0c0b', fg: '#efe6d8', mu: '#a89c8c', shc: '#050403' });

    /* ---------- the scrubbed timeline: hero, one chapter per step the property can fill, the ending ---------- */
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    const labels = ['hero'], names = ['Scroll'], heat = [[0.6, 'ember']], caps = ['Fire'];
    const chapter = (label, at, nm, cap, h) => { tl.addLabel(label, at); labels.push(label); names.push(nm); caps.push(cap); heat.push(h); };
    const short = s => { s = String(s || ''); return s.length <= 16 ? s : word(s); };
    let n = 0; // ghost numeral and rail step
    const ghostIn = at => tl.to(ghosts[n], { autoAlpha: 1, xPercent: 0, duration: 0.8, ease: 'expo.out' }, at);
    const ghostOut = at => tl.to(ghosts[n++], { autoAlpha: 0, xPercent: -20, duration: 0.5 }, at);
    const cardIn = (c, at) => tl.fromTo(c, { autoAlpha: 0, y: 50 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' }, at);
    const cardOut = (c, at) => tl.to(c, { autoAlpha: 0, y: -40, duration: 0.45, ease: 'power2.in' }, at);
    const turns = m => m.ok && m.cut; // only a free cut-out spins; a photo or a word stays upright

    tl.addLabel('hero', 0)
      .to(el.c0, { autoAlpha: 0, y: 40, duration: 0.6, ease: 'power2.in' }, 0.2)
      .to(nameBox, { autoAlpha: 0.12, y: () => P.name, scale: 0.84, transformOrigin: '50% 0%', duration: 1.2 }, 0.3)
      .to('.em-coals', { autoAlpha: 0.3, duration: 1 }, 0.35);
    let T = 0.9;
    if (a) {
      const oa = $('.obj', el.a);
      ghostIn(0.6);
      tl.fromTo(el.a, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0.7)
        .fromTo(oa, { yPercent: -240, rotation: turns(a) ? -100 : 0 }, { yPercent: 0, rotation: 0, duration: 1.2, ease: 'expo.out' }, 0.7);
      cardIn(el.c1, 1.05);
      chapter('prep', 1.9, short(a.section), short(a.section), [0.5, 'spice']);
      /* over the coals: the card goes, the dish comes to the middle and turns, its ingredients are named */
      const S = 2.3;
      cardOut(el.c1, S); ghostOut(S);
      tl.fromTo(el.fire, { autoAlpha: 0, yPercent: 60 }, { autoAlpha: 0.92, yPercent: 0, duration: 1, ease: 'power2.out' }, S + 0.1)
        .to(el.a, { x: () => P.char.x, y: () => P.char.y, scale: () => P.char.s, duration: 1.1, ease: 'power3.inOut' }, S + 0.15)
        .to(oa, { rotation: turns(a) ? 24 : 0, duration: 1.9, ease: 'power1.inOut' }, S + 0.2)
        .fromTo(el.smoke, { autoAlpha: 0, xPercent: 50 }, { autoAlpha: 0.5, xPercent: 0, duration: 1.2, ease: 'power2.out' }, S + 0.4);
      ghostIn(S + 0.4);
      tl.fromTo(el.tags, { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' }, S + 0.85);
      chapter('char', S + 1.7, 'The char', 'Char', [1.1, 'ember']);
      T = S + 2.1;
      tl.to(el.tags, { autoAlpha: 0, y: -30, duration: 0.45, ease: 'power2.in' }, T)
        .to(el.fire, { autoAlpha: 0, yPercent: 60, duration: 0.9, ease: 'power2.in' }, T)
        .to(el.smoke, { autoAlpha: 0, xPercent: -50, duration: 0.9 }, T);
      ghostOut(T);
    }
    tl.to('.em-coals', { autoAlpha: 0.14, duration: 1 }, T + 0.2).to(pin, { backgroundColor: '#17110d', duration: 1 }, T + 0.2);
    if (b) {
      if (a) tl.to(el.a, { x: () => P.char.x + K.W, rotation: -12, duration: 0.8, ease: 'power3.in' }, T + 0.05).to(el.a, { autoAlpha: 0, duration: 0.25 }, T + 0.65);
      tl.fromTo(el.b, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, T + 0.4)
        .fromTo($('.obj', el.b), { yPercent: 80, scale: 0.7, rotation: turns(b) ? -25 : 0 }, { yPercent: 0, scale: 1, rotation: 0, duration: 1.2, ease: 'expo.out' }, T + 0.4);
      ghostIn(T + 0.5);
      cardIn(el.c3, T + 0.8);
      chapter('serve', T + 1.7, short(b.section === a.section ? b.word : b.section), 'Serve', [0.35, 'gold']);
      T += 2.1;
      cardOut(el.c3, T); ghostOut(T);
    } else T += 0.3;
    /* the ending: the table is cleared, the dish settles in the middle, the closing card rises */
    tl.to([nameBox, '.em-cap', '.em-rail'], { autoAlpha: 0, duration: 0.5 }, T)
      .to('.em-coals', { autoAlpha: 0.22, duration: 1 }, T + 0.3);
    if (a && !b && !lastSlot) tl.to(el.a, { autoAlpha: 0, duration: 0.5 }, T);
    if (b && lastSlot !== el.b) tl.to(el.b, { autoAlpha: 0, duration: 0.45 }, T);
    if (lastSlot) {
      if (b && lastSlot === el.a) tl.set(el.a, { x: () => P.end.x, y: () => P.end.y, scale: () => P.end.s, rotation: 0 }, T + 0.2)
        .fromTo(el.a, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, immediateRender: false }, T + 0.25);
      else tl.to(lastSlot, { x: () => P.end.x, y: () => P.end.y, scale: () => P.end.s, duration: 1, ease: 'power3.inOut' }, T + 0.2);
    }
    const rise = lastSlot && (lastSlot === el.b || !b) ? T + 0.6 : T + 0.25; // nothing to move first: no empty table in between
    tl.fromTo(el.end, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, rise)
      .fromTo($$(':scope > *', el.end), { autoAlpha: 0, y: 46 }, { autoAlpha: 1, y: 0, stagger: 0.1, duration: 0.7, ease: 'expo.out' }, rise)
      .addLabel('end', T + 1.6)
      .to({}, { duration: 0.6 }, T + 1.6);
    labels.push('end'); names.push('Visit'); caps.push('Visit'); heat.push([0.12, 'gold']);
    if (mob0) heat.forEach(h => { h[0] *= 0.45; });

    document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { layout(); ScrollTrigger.refresh(); });
    let on = null;
    return {
      tl, labels, names, heat, measure: layout,
      imgs: [...$$('img', pin), ...srcs],
      tick: () => { const want = tl.time() < 1.5; if (want !== on) { on = want; idle.forEach(t => t.paused(!want)); } },
      onChapter: i => { $('.em-cap b', pin).textContent = K.pad2(i + 1); $('.em-cap .t', pin).textContent = '/ ' + caps[i]; rail.forEach((r, j) => r.classList.toggle('on', j === Math.max(0, Math.min(i - 1, 2)))); },
      preIntro: () => { gsap.set('.em-coals img', { scale: 1.3 }); gsap.set('.em-name .ch', { yPercent: 110, autoAlpha: 0 }); gsap.set('.em-rail svg, .em-cap', { autoAlpha: 0, x: -20 }); },
      intro: () => gsap.timeline().to('.em-coals img', { scale: 1, duration: 2.6, ease: 'expo.out' }).to('.em-name .ch', { yPercent: 0, autoAlpha: 1, stagger: 0.06, duration: 1.4, ease: 'expo.out' }, 0.1).to('.em-rail svg, .em-cap', { autoAlpha: 1, x: 0, stagger: 0.08, duration: 1, ease: 'power3.out' }, 0.6)
    };
  }
};
})();

(() => {
const { STAGES, I, B, sv, hero, paint0, draw, feature, word, pic, closer, esc1 } = window.SX;
/* ===================== CHAR: black, giant condensed words; the food breaks through them =====================
   The dishes and words are the property's own (SX.feature): A = feature[0], dropped through the first word (its
   section) and held over the flames; B = the second one, served big; C and D sit beside it with their names.
   A drops back in for the closing card. Flames, smoke, drips and the sauce line are the design's own.
   A dish without a photo is carried by its word and card. layout() sizes every dish to the room the text leaves. */
const STOP = /^(from|the|and|of|our|a|an|for|on|in|to|with)$/i;
const secWord = s => { const ws = String(s || '').split(/[\s\-–&,()\/]+/).filter(w => w && !STOP.test(w)); const fit = ws.filter(w => w.length >= 3 && w.length <= 11); return fit[fit.length - 1] || word(s); };
/* a dish's own display word, passing over the ones that say nothing alone */
const dishWord = m => word(String(m.name).replace(/\b(mixed|special|house|with|plate|platter|and|of|the)\b/gi, ' ').trim() || m.name);
const words = D => {
  const [a, b, c, d] = feature(D, 4);
  const w1 = secWord(a ? a.section : (D.cuisines || [])[0] || D.name);
  const same = (x, y) => String(x).toLowerCase() === String(y).toLowerCase();
  let w2 = a ? dishWord(a) : '';
  if (same(w2, w1)) w2 = a.name.split(/\s+/).find(w => w.length >= 3 && !same(w, w1) && !STOP.test(w)) || w2;
  const w3 = b ? (b.section !== a.section ? secWord(b.section) : dishWord(b)) : '';
  return { a, b, side: [c, d].filter(m => m && m.ok), w1, w2, w3 };
};
const slot = (m, cls, extra = '', sc = true) => m && m.ok
  ? `<div class="slot ch-dish ${cls}${m.cut ? ' cut' : ' shot'}"${sc ? ' data-sc' : ''} style="${sv({ x: '50%', y: '47%', w: 'min(46vw,64vh)', mx: '50%', my: '36%', mw: '82vw' })}"><div class="obj"><div class="ch-sw">${pic(m, 'card')}${extra}</div></div></div>` : '';
const card = (K, n, m, btn = '') => `<div class="cp c${n}${m.name.length > 24 ? ' long' : ''}"><p class="k"><span>${esc1(m.section)}</span>${m.price > 0 ? `<span>${K.inr(m.price)}</span>` : ''}</p><h2>${esc1(m.name)}</h2>${m.desc ? `<p class="d">${esc1(m.desc)}</p>` : ''}${btn}</div>`;
const giant = (cls, w) => `<div class="ch-word ${cls}" data-sc aria-hidden="true"><span>${esc1(w)}</span></div>`;

STAGES.char = {
  html: (D, K) => {
    const { a, b, side, w1, w2, w3 } = words(D);
    const W1 = w1.toUpperCase(), cut = Math.ceil(W1.length / 2);
    const drips = [[12, 9], [27, 14], [41, 7], [58, 12], [71, 16], [86, 8]];
    const tahini = '<svg class="ch-tahini" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M30,50 C35,42 38,60 44,50 S52,40 57,52 S64,44 67,50 S71,47 72,52"/></svg>';
    return `
  <div class="ch-glow" data-sc aria-hidden="true"></div>
  ${a ? giant('ch-w2' + (a.ok ? '' : ' bare'), w2) : ''}
  <div class="ch-fire" data-sc aria-hidden="true"></div>
  <div class="ch-smoke" data-sc aria-hidden="true"></div>
  <div class="ch-word ch-w1" data-sc aria-hidden="true"><span class="ch-in"><span class="l">${esc1(W1.slice(0, cut))}</span><span class="r">${esc1(W1.slice(cut))}</span><svg class="ch-drips" viewBox="0 0 100 20" preserveAspectRatio="none">${drips.map(([x, h]) => `<path d="M${x - 1.6},0 L${x + 1.6},0 L${x + 1.2},${h - 1.5} Q${x},${h + 1.8} ${x - 1.2},${h - 1.5} Z"/>`).join('')}</svg></span></div>
  ${b ? giant('ch-w3', w3) : ''}
  ${b ? slot(b, 'ch-b', b.cut ? tahini : '') : ''}
  ${side.map((m, i) => `<div class="slot ch-dish ch-s ch-s${i}${m.cut ? ' cut' : ' shot'}" data-sc><div class="obj"><div class="ch-sw">${pic(m, 'card')}</div><p class="ch-nm"><span>${esc1(m.name)}</span>${m.price > 0 ? `<b>${K.inr(m.price)}</b>` : ''}</p></div></div>`).join('')}
  ${slot(a, 'ch-a hero', '', false)}
  ${a ? `<p class="ch-step" data-sc><b>${esc1(a.section)}</b><span>${esc1(a.name)}</span></p>` : ''}
  ${hero({ lede: false })}
  ${a ? card(K, 1, a) : ''}${b ? card(K, 2, b, B('#tables', 'Book a table')) : ''}
  ${closer(D, { cls: 'ch-end' })}`;
  },
  init(K) {
    const { pin, $, $$ } = K;
    const { a, b, w2, w3 } = words(K.D);
    const mob0 = K.mob;
    const el = { a: $('.ch-a', pin), b: $('.ch-b', pin), s: $$('.ch-s', pin), w1: $('.ch-w1', pin), w2: $('.ch-w2', pin), w3: $('.ch-w3', pin), c0: $('.c0', pin), c1: $('.c1', pin), c2: $('.c2', pin), end: $('.cend', pin), fire: $('.ch-fire', pin), smoke: $('.ch-smoke', pin), step: $('.ch-step', pin) };
    const P = { char: { x: 0, y: 0, s: 1 }, end: { x: 0, y: 0, s: 1 }, off: 0 };

    /* smoke and flames: a photo on black becomes its own light once, so no blend mode or mask on any frame */
    const srcs = [];
    const cutBlack = (box, src, w, aspect, mask) => {
      const im = new Image(); im.decoding = 'async';
      im.onload = () => {
        const cv = document.createElement('canvas'), own = w * im.naturalHeight / im.naturalWidth;
        cv.width = w; cv.height = Math.max(2, Math.round(Math.min(own, w / aspect)));
        const g = cv.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, cv.height - own, w, own);
        try {
          const d = g.getImageData(0, 0, cv.width, cv.height), px = d.data, W = cv.width, H = cv.height;
          for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
            const v = Math.max(px[i], px[i + 1], px[i + 2]);
            if (v) { const k = 255 / v; px[i] *= k; px[i + 1] *= k; px[i + 2] *= k; }
            px[i + 3] = (v - 16) * 1.07 * mask(x / W, y / H);
          }
          g.putImageData(d, 0, 0); box.append(cv);
        } catch (e) { /* another origin: the overlay stays empty */ }
      };
      im.src = src; srcs.push(im);
    };
    const clamp = v => Math.max(0, Math.min(1, v));
    cutBlack(el.fire, '/site7/img/flames.jpg', mob0 ? 520 : 960, K.W / (K.H * 0.8), (x, y) => clamp(y / 0.5));
    cutBlack(el.smoke, '/site7/img/smoke1.jpg', mob0 ? 420 : 760, K.W / K.H, (x, y) => clamp(Math.min(x, 1 - x) / 0.15) * clamp(Math.min(y, 1 - y) / 0.15));

    /* ---------- where everything goes: the room the text leaves free ---------- */
    const box = (x0, x1, y0, y1, max) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.round(Math.max(100, Math.min(x1 - x0, y1 - y0, max))) });
    const place = (e, p) => { if (!e) return; e.style.left = p.x + 'px'; e.style.top = p.y + 'px'; e.style.setProperty('--sw', p.s + 'px'); };
    const fit = (w, y) => { if (!w) return; w.style.top = y + 'px'; K.fitWord(w.firstElementChild, K.W * (w === el.w1 ? 0.86 : 0.92), K.H * (K.mob ? 0.2 : 0.46)); };
    const layout = () => {
      const W = K.W, H = K.H, mob = K.mob, pd = Math.min(80, Math.max(18, W * 0.05)), top = mob ? 76 : 88;
      const beside = c => pd + (c ? c.offsetWidth : 0) + 32; // desktop: dishes start right of the card
      P.off = H * 1.2;
      /* hero: centred, breaking the word, clear of the headline block */
      const hs = mob ? box(W * 0.05, W * 0.95, top, el.c0.offsetTop - 8, H * 0.54)
        : box(beside(el.c0) - 12, W - beside(el.c0) + 12, top - 8, H - 28, H * 0.76);
      place(el.a, hs);
      fit(el.w1, mob ? hs.y - hs.s * 0.12 : H * 0.42);
      /* over the flames */
      const ch = el.c1 && (mob ? box(W * 0.05, W * 0.95, top, el.c1.offsetTop - 12, H * 0.56) : box(beside(el.c1), W - pd, top, H - 80, H * 0.74));
      if (ch) { P.char = { x: ch.x - hs.x, y: ch.y - hs.y, s: ch.s / hs.s }; fit(el.w2, mob ? ch.y - ch.s * 0.22 : H * 0.42); }
      /* served: B big, C and D in a column beside it on a wide screen, in a row under it on a tall one */
      if (b && el.c2) {
        const x0 = mob ? W * 0.05 : beside(el.c2), x1 = mob ? W * 0.95 : W - pd, y0 = top, y1 = mob ? el.c2.offsetTop - 12 : H - 100;
        const aw = x1 - x0, ah = y1 - y0, n = el.s.length, capH = mob ? 40 : 48, wide = !mob && aw > ah * 0.9;
        let big, small = [];
        if (!n) big = box(x0, x1, y0, y1, H * 0.76);
        else if (wide) {
          const s = Math.min(aw * 0.3, (ah - n * capH - 16) / n, H * 0.3);
          const s2 = Math.min(aw - s - 36, ah, H * 0.76), left = x0 + (aw - s2 - s - 36) / 2;
          big = { x: left + s2 / 2, y: (y0 + y1) / 2, s: Math.round(s2) };
          const step = s + capH + 8, first = (y0 + y1) / 2 - (n * step - 8) / 2;
          for (let i = 0; i < n; i++) small.push({ x: left + s2 + 36 + s / 2, y: first + i * step + s / 2, s: Math.round(s) });
        } else {
          const s = Math.max(80, Math.min(aw * 0.4, ah * 0.3, H * 0.24)), s2 = Math.min(aw, ah - s - capH - 8, H * 0.56);
          const gy = y0 + Math.max(0, (ah - s2 - s - capH - 8) / 2);
          big = { x: (x0 + x1) / 2, y: gy + s2 / 2, s: Math.round(s2) };
          for (let i = 0; i < n; i++) small.push({ x: (x0 + x1) / 2 + (i - (n - 1) / 2) * (aw / 2), y: gy + s2 + 8 + s / 2, s: Math.round(s) });
        }
        place(el.b, big); el.s.forEach((e, i) => place(e, small[i]));
        fit(el.w3, big.y - (el.b ? big.s * 0.08 : 0));
      }
      /* the ending: A centred, the closing card under it, both clear of the nav and the counter */
      const en = el.end.querySelector('.en'); en.style.fontSize = '';
      if (en.scrollWidth > en.clientWidth + 1) en.style.fontSize = Math.floor(parseFloat(getComputedStyle(en).fontSize) * en.clientWidth / en.scrollWidth * 0.97) + 'px';
      const bm = mob ? 24 : 56, gap = mob ? 10 : 12, eh = el.end.offsetHeight, free = H - top - bm;
      const s = el.a ? Math.max(90, Math.min(free - eh - gap, W * 0.84, H * 0.52, 560)) : 0;
      const y0 = top + Math.max(0, (free - eh - (s ? s + gap : 0)) / 2);
      el.end.style.top = (y0 + (s ? s + gap : 0)) + 'px';
      P.end = { x: W / 2 - hs.x, y: y0 + s / 2 - hs.y, s: s / hs.s };
    };
    layout();

    /* the dish swings a little on its hook while it is up */
    const idle = el.a ? [gsap.to($('.ch-sw', el.a), { rotation: 2.2, transformOrigin: '50% 0%', duration: 2.6, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true })] : [];

    gsap.set(['.cp', '.ch-b', '.ch-s', '.ch-fire', '.ch-smoke', '.ch-w2', '.ch-w3'].flatMap(s => $$(s, pin)), { autoAlpha: 0 });
    const sauce = $('.ch-tahini path', pin); if (sauce) draw(sauce);
    paint0(K, { bg: '#0b0b0b', fg: '#f5f2ec', mu: '#9a958e', shc: '#000' });

    /* ---------- the scrubbed timeline: hero, a chapter per dish the property has, the ending ---------- */
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    const labels = ['hero'], names = ['Scroll'], heat = [[0.3, 'ember']];
    const chapter = (label, at, nm, h) => { tl.addLabel(label, at); labels.push(label); names.push(nm); heat.push(h); };
    const short = s => { s = String(s || ''); return s.length <= 14 ? s : s.slice(0, 13) + '…'; };
    tl.addLabel('hero', 0)
      .to([el.c0, el.step].filter(Boolean), { autoAlpha: 0, y: 40, duration: 0.6, ease: 'power2.in' }, 0.2)
      .to('.ch-w1 .l', { yPercent: 150, xPercent: -10, rotation: -18, duration: 1, ease: 'power3.in' }, 0.3)
      .to('.ch-w1 .r', { yPercent: 170, xPercent: 10, rotation: 22, duration: 1, ease: 'power3.in' }, 0.36)
      .to('.ch-drips', { autoAlpha: 0, duration: 0.3 }, 0.3)
      .to(el.w1, { autoAlpha: 0, duration: 0.4 }, 0.95);
    let T = 1;
    if (a) {
      tl.fromTo(el.w2, { autoAlpha: 0, scale: 1.25 }, { autoAlpha: 1, scale: 1, duration: 1, ease: 'expo.out' }, 0.55)
        .fromTo(el.smoke, { autoAlpha: 0, xPercent: -50 }, { autoAlpha: 0.6, xPercent: 0, duration: 1.2, ease: 'power2.out' }, 0.6)
        .fromTo(el.fire, { autoAlpha: 0, yPercent: 50 }, { autoAlpha: 1, yPercent: 0, duration: 1, ease: 'power2.out' }, 0.8);
      if (el.a) tl.to(el.a, { x: () => P.char.x, y: () => P.char.y, scale: () => P.char.s, duration: 1 }, 0.8);
      tl.fromTo(el.c1, { y: 50, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.6, ease: 'power3.out' }, 1.3);
      chapter('char', 2.1, short(w2), [1.4, 'ember']);
      T = 2.5;
      tl.to(el.c1, { autoAlpha: 0, y: -40, duration: 0.45, ease: 'power2.in' }, T)
        .to(el.fire, { autoAlpha: 0, yPercent: 40, duration: 0.8 }, T)
        .to(el.smoke, { autoAlpha: 0, xPercent: 50, duration: 0.9 }, T)
        .to(el.w2, { autoAlpha: 0, yPercent: -30, duration: 0.6 }, T);
    }
    if (b) {
      if (el.a) tl.to(el.a, { y: () => -P.off, rotation: 10, duration: 0.9, ease: 'power3.in' }, T + 0.1);
      T += 0.4;
      tl.fromTo(el.w3, { autoAlpha: 0, yPercent: 40 }, { autoAlpha: 1, yPercent: 0, duration: 0.9, ease: 'expo.out' }, T);
      if (el.b) tl.fromTo(el.b, { autoAlpha: 0, yPercent: 40, scale: 0.5, rotation: -30 }, { autoAlpha: 1, yPercent: 0, scale: 1, rotation: 0, duration: 1.1, ease: 'expo.out' }, T + 0.1);
      el.s.forEach((e, i) => tl.fromTo(e, { autoAlpha: 0, x: () => (i ? 1 : -1) * K.W * 0.4, rotation: i ? 50 : -50 }, { autoAlpha: 1, x: 0, rotation: 0, duration: 1.1, ease: 'expo.out' }, T + 0.3 + i * 0.08));
      if (sauce) tl.to(sauce, { strokeDashoffset: 0, duration: 0.9 }, T + 0.7);
      tl.fromTo(el.c2, { y: 50, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.6, ease: 'power3.out' }, T + 0.7);
      chapter('serve', T + 1.6, short(w3), [0.3, 'gold']);
      T += 2;
      tl.to(el.c2, { autoAlpha: 0, y: -40, duration: 0.45, ease: 'power2.in' }, T)
        .to(el.w3, { autoAlpha: 0, yPercent: -30, duration: 0.5 }, T);
      if (el.b) tl.to(el.b, { autoAlpha: 0, yPercent: 50, scale: 0.6, rotation: 20, duration: 0.55, ease: 'power3.in' }, T);
      el.s.forEach((e, i) => tl.to(e, { autoAlpha: 0, x: () => (i ? 1 : -1) * K.W * 0.4, rotation: i ? 40 : -40, duration: 0.55, ease: 'power3.in' }, T));
      T += 0.3;
    }
    /* the ending: the first dish comes back down to the middle, the closing card rises under it */
    if (el.a) {
      if (b) tl.fromTo(el.a, { x: () => P.end.x, y: () => -P.off, scale: () => P.end.s, rotation: -10 }, { x: () => P.end.x, y: () => P.end.y, scale: () => P.end.s, rotation: 0, duration: 1, ease: 'back.out(1.1)', immediateRender: false }, T);
      else tl.to(el.a, { x: () => P.end.x, y: () => P.end.y, scale: () => P.end.s, duration: 1, ease: 'power3.inOut' }, T);
    }
    const rise = T + (el.a ? 0.45 : 0.1);
    tl.fromTo(el.end, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, rise)
      .fromTo($$(':scope > *', el.end), { autoAlpha: 0, y: 46 }, { autoAlpha: 1, y: 0, stagger: 0.09, duration: 0.7, ease: 'expo.out' }, rise)
      .fromTo($('.en', el.end), { scale: 1.2 }, { scale: 1, duration: 0.8, ease: 'expo.out' }, rise + 0.09)
      .addLabel('end', rise + 1.1)
      .to({}, { duration: 0.6 }, rise + 1.1);
    labels.push('end'); names.push('Visit'); heat.push([0.1, 'gold']);
    if (mob0) heat.forEach(h => { h[0] *= 0.6; });

    document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { layout(); ScrollTrigger.refresh(); });
    let on = false;
    const swing = () => { const want = tl.time() < 2.4; if (want !== on) { on = want; idle.forEach(t => t.paused(!want)); } };
    return {
      tl, labels, names, heat, measure: layout,
      imgs: [...$$('img', pin), ...srcs],
      tick: swing,
      preIntro: () => { if (el.a) gsap.set($('.obj', el.a), { yPercent: -180 }); gsap.set('.ch-drips path', { scaleY: 0, transformOrigin: '50% 0%' }); gsap.set(el.w1, { autoAlpha: 0, scale: 1.1 }); },
      intro: () => {
        const it = gsap.timeline().to(el.w1, { autoAlpha: 1, scale: 1, duration: 1.2, ease: 'expo.out' });
        if (el.a) it.to($('.obj', el.a), { yPercent: 0, duration: 1.3, ease: 'bounce.out' }, 0.3).to('.ch-w1 .l', { xPercent: -7, duration: 1, ease: 'expo.out' }, 0.9).to('.ch-w1 .r', { xPercent: 7, duration: 1, ease: 'expo.out' }, 0.9);
        return it.to('.ch-drips path', { scaleY: 1, stagger: 0.08, duration: 1.6, ease: 'power2.out' }, 1.1);
      }
    };
  }
};
})();

(() => {
const { STAGES, I, B, sv, hero, pal, draw, feature, word, pic, closer, esc1 } = window.SX;
/* ===================== BERRY: blush to berry red, chunky letters, a syrup ribbon and a fruit burst =====================
   The dishes are the property's own (SX.feature): A = feature[0] (the cone moment, ribboned, and it comes back to close),
   B = feature[1] (the sundae), C = feature[2] (the explore moment: its section in giant letters and a burst).
   Strawberries, mint, the ribbon and the sprinkles are the design's own decoration. A dish with no photo stands as its
   word in a scoop-round badge. layout() places every dish in the room the text leaves free. */
const FRUIT = ['straw1.webp', 'straw3.webp', 'mint1.webp', 'straw2.webp', 'mint2.webp', 'straw4.webp'];
const RING = [[-0.66, -0.34], [0.68, -0.3], [-0.64, 0.34], [0.66, 0.36], [-0.08, -0.62], [-0.2, 0.62], [0.3, 0.6], [0.36, -0.6], [-0.78, 0]]; // burst places, in dish sizes
const RIB_B = '<path pathLength="1" d="M102,30 A52,8 0 0 0 -2,30 M100,53 A50,8 0 0 0 0,53 M84,78 A34,6 0 0 0 16,78"/>';
const RIB_F = '<path pathLength="1" d="M-2,30 C4,44 70,52 100,53 M0,53 C6,68 60,76 84,78 M16,78 C22,88 46,92 60,90"/>';
const rib = (side, d) => `<svg class="be-rib ${side}" viewBox="0 0 100 154" preserveAspectRatio="none" aria-hidden="true">${d}</svg>`;
const short = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
/* ingredient tags: short parts of the dish's own description */
const parts = desc => {
  const out = String(desc || '').split(/[.!?;]/)[0].split(/\s*,\s*|\s+(?:and|&)\s+/i)
    .map(p => p.trim().replace(/^(?:and|with)\s+/i, '').replace(/^(?:an?|the)\s+/i, ''))
    .filter(p => p.length > 2 && p.length <= 18 && p.split(/\s+/).length <= 3);
  return out.length < 2 ? [] : out.slice(0, 4).map(p => p[0].toUpperCase() + p.slice(1));
};
const dishes = D => { const all = feature(D, 7); return { a: all[0], b: all[1], c: all[2], more: all.slice(3).filter(m => m.ok) }; };
const art = (m, kind) => m.ok ? pic(m, kind) : `<div class="be-badge" aria-hidden="true" style="--n:${Math.max(7, String(m.word).length)}"><b>${esc1(m.word)}</b></div>`;
const kindOf = m => !m.ok ? 'badge' : m.cut ? 'cut' : 'shot';

STAGES.berry = {
  html: (D, K) => {
    const { a, b, c, more } = dishes(D);
    const F = [['straw1.webp', '85%', '19%', 'min(8vw,104px)', '88%', '10%', '17vw'], ['straw3.webp', '93%', '62%', 'min(5vw,66px)', '92%', '46%', '11vw'], ['straw2.webp', '55%', '80%', 'min(7vw,92px)', '10%', '42%', '14vw'], ['straw4.webp', '52%', '22%', 'min(4.5vw,60px)', '12%', '14%', '10vw'], ['mint1.webp', '79%', '84%', 'min(5vw,66px)', '84%', '42%', '11vw'], ['mint2.webp', '62%', '13%', 'min(5vw,64px)', '58%', '9%', '10vw']];
    const at = { x: '70%', y: '52%', w: 'min(30vw,46vh)', mx: '50%', my: '30%', mw: '56vw' };
    const INV = pal({ bg: '#8e2534', fg: '#fff5f2', mu: '#f6d0d4', ac: '#ffd1cf', ai: '#6e1a26', ln: 'rgba(255,245,242,.22)' });
    const INV2 = pal({ bg: '#a52f42', fg: '#fff5f2', mu: '#ffdfe0', ac: '#ffd1cf', ai: '#6e1a26', ln: 'rgba(255,245,242,.22)' });
    const PALE = pal({ bg: '#fff3ef', fg: '#6e1a26', mu: '#8d4b57', ac: '#b23a48', ai: '#fff5f2', ln: 'rgba(110,26,38,.16)' });
    const cp = (n, m, style, btn = '') => `<div class="cp c${n}${m.name.length > 24 ? ' long' : ''}" style="${style}"><p class="k"><span>${esc1(m.section)}</span>${m.price > 0 ? `<span>${K.inr(m.price)}</span>` : ''}</p><h2>${esc1(m.name)}</h2>${m.desc ? `<p class="d">${esc1(m.desc)}</p>` : ''}${btn}</div>`;
    const tags = (m, n) => { const t = m ? parts(m.desc) : []; return t.length ? `<div class="be-tags t${n}" data-sc aria-hidden="true">${t.map(x => `<span>${esc1(x)}</span>`).join('')}</div>` : ''; };
    const burst = [...more.slice(0, 3).map(m => `<div class="bb bb-d">${pic(m, 'tile', { alt: '' })}</div>`), ...FRUIT.slice(0, 9 - Math.min(3, more.length)).map(f => `<div class="bb"><img src="/site7/img/${f}" alt="" decoding="async"></div>`)];
    const big = !c ? '' : c.ok && [a, b].some(m => m && m.section === c.section) ? c.word : word(c.section, 12) || c.word;
    return `
  <div class="be-red" data-sc aria-hidden="true"></div>
  <div class="be-deep" data-sc aria-hidden="true"></div>
  <div class="be-glow" data-sc aria-hidden="true"></div>
  ${big ? `<div class="be-big${c.ok ? '' : ' solo'}" data-sc aria-hidden="true"><span>${esc1(big)}</span></div>` : ''}
  ${F.map(f => `<div class="slot be-f" data-sc style="${sv({ x: f[1], y: f[2], w: f[3], mx: f[4], my: f[5], mw: f[6] })}"><div class="obj">${I(f[0])}</div></div>`).join('')}
  ${a ? `<div class="slot be-dish be-a hero ${kindOf(a)}" style="${sv(at)}"><div class="obj"><div class="be-float">${rib('back', RIB_B)}${art(a, 'arch')}${rib('front', RIB_F)}</div></div></div>` : ''}
  ${b ? `<div class="slot be-dish be-b ${kindOf(b)}" data-sc style="${sv(at)}"><div class="obj">${art(b, 'tile')}</div></div>` : ''}
  <div class="be-burst" data-sc aria-hidden="true">${burst.join('')}</div>
  ${c && c.ok ? `<div class="slot be-dish be-c ${kindOf(c)}" data-sc style="${sv(at)}"><div class="obj">${pic(c, 'arch')}</div></div>` : ''}
  ${tags(a, 1)}${tags(b, 2)}
  <p class="be-line" data-sc><b>✿</b> <span data-tagline></span></p>
  ${hero({ ctas: B('#menu', 'Explore the flavours') + B('#tables', 'Book a table', 'ghost') })}
  ${a ? cp(1, a, INV) : ''}${b ? cp(2, b, INV2) : ''}${c ? cp(3, c, PALE, B('#menu', 'See the menu')) : ''}
  ${closer(D, { cls: 'be-end' + (String(D.name).length > 24 ? ' long' : '') })}`;
  },
  init(K) {
    const { pin, $, $$ } = K;
    const { a, b, c } = dishes(K.D);
    const el = { a: $('.be-a', pin), b: $('.be-b', pin), c: $('.be-c', pin), c0: $('.c0', pin), c1: $('.c1', pin), c2: $('.c2', pin), c3: $('.c3', pin), t1: $('.be-tags.t1', pin), t2: $('.be-tags.t2', pin), end: $('.cend', pin), red: $('.be-red', pin), deep: $('.be-deep', pin), big: $('.be-big', pin), glow: $('.be-glow', pin) };
    const bb = $$('.bb', pin), paths = $$('.be-rib path', pin), ribs = $$('.be-rib', pin), deco = $$('.be-f', pin);
    const L = { a1: { x: 0, y: 0, s: 1 }, end: { x: 0, y: 0, s: 1 }, bb: bb.map(() => ({ x: 0, y: 0 })) };

    /* ---------- places: the room the text leaves free ---------- */
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
    const ratio = e => { const p = $('.ph-arch', e); if (p) return 0.75; const i = $('img.pc-cut', e); if (i) return i.naturalHeight ? i.naturalWidth / i.naturalHeight : 0.66; return 1; };
    const fit = (e, x0, x1, y0, y1, max) => { const r = ratio(e), w = Math.round(Math.max(80, Math.min(x1 - x0, (y1 - y0) * r, max))); return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w, h: w / r }; };
    const place = (e, p) => { e.style.left = p.x + 'px'; e.style.top = p.y + 'px'; e.style.setProperty('--sw', p.w + 'px'); };
    const layout = () => {
      const W = K.W, H = K.H, mob = K.mob, pd = Math.min(80, Math.max(18, W * 0.05)), top = mob ? 82 : 96;
      const beside = cp => pd + (cp ? cp.offsetWidth : 0) + 44; // desktop: the dish starts right of the text
      // the room for a chapter: beside the card on a wide screen, above it (and above its tags) on a narrow one
      const room = (e, cp, tg) => {
        if (!mob) return fit(e, beside(cp) + (tg ? 70 : 20), W - pd - (tg ? 70 : 0), top + 26, H - 96, Math.min(W * 0.34, 520));
        let under = cp.offsetTop - 16;
        if (tg) { tg.style.width = (W - 24) + 'px'; tg.style.top = (under - tg.offsetHeight) + 'px'; under -= tg.offsetHeight + 14; }
        return fit(e, W * 0.1, W * 0.9, top + 12, under, Math.min(W * 0.78, 500));
      };
      const tagsAt = (tg, p) => {
        if (!tg) return;
        const chips = [...tg.children];
        if (mob) { chips.forEach(s => { s.style.left = s.style.top = ''; }); return; }
        tg.style.width = tg.style.top = '';
        const AT = [[-1, -0.24], [1, -0.32], [1, 0.22], [-1, 0.3]];
        chips.forEach((s, i) => {
          const w = s.offsetWidth, x = p.x + AT[i][0] * (p.w / 2 - 12) - (AT[i][0] < 0 ? w : 0);
          s.style.left = clamp(x, pd + el.c1.offsetWidth + 16, W - w - 12) + 'px';
          s.style.top = clamp(p.y + AT[i][1] * p.h - 17, top, H - 130) + 'px';
        });
      };
      let pa = null;
      if (el.a) {
        pa = mob ? fit(el.a, W * 0.1, W * 0.9, top + 8, el.c0.offsetTop - 18, Math.min(W * 0.72, 460)) : fit(el.a, beside(el.c0), W - pd, top + 6, H - 56, Math.min(W * 0.34, 540));
        place(el.a, pa);
        if (el.c1) { const p = room(el.a, el.c1, el.t1); L.a1 = { x: p.x - pa.x, y: p.y - pa.y, s: p.w / pa.w }; tagsAt(el.t1, p); }
      }
      if (el.b) { const p = room(el.b, el.c2, el.t2); place(el.b, p); tagsAt(el.t2, p); }
      if (el.c3) {
        // explore: the third dish (or the big word alone), the giant section name and the burst around it
        const x0 = mob ? 0 : beside(el.c3), x1 = mob ? W : W - pd, y0 = top, y1 = mob ? el.c3.offsetTop - 14 : H - 90;
        const cx = (x0 + x1) / 2;
        let p = { x: cx, y: (y0 + y1) / 2, w: Math.min(x1 - x0, y1 - y0) * 0.56 }; p.h = p.w;
        let bigH = 0;
        if (el.big) {
          const sp = el.big.firstElementChild;
          el.big.style.left = x0 + 'px'; el.big.style.width = (x1 - x0) + 'px';
          K.fitWord(sp, (x1 - x0) * 0.94, H * (mob ? 0.13 : 0.24));
          bigH = sp.offsetHeight;
          el.big.style.top = (el.c ? y0 + 8 : p.y - bigH / 2) + 'px';
        }
        if (el.c) { p = fit(el.c, x0 + (x1 - x0) * 0.2, x1 - (x1 - x0) * 0.2, y0 + 8 + bigH * 0.72, y1 - 14, Math.min(W * (mob ? 0.62 : 0.3), 460)); place(el.c, p); }
        const R = Math.max(p.w, p.h * 0.8);
        bb.forEach((e, i) => {
          const d = e.classList.contains('bb-d'), w = Math.round(d ? clamp(R * 0.34, 64, 150) : clamp(R * (i % 3 ? 0.17 : 0.24), 30, 110));
          e.style.width = w + 'px'; e.style.left = p.x + 'px'; e.style.top = p.y + 'px';
          L.bb[i] = { x: clamp(p.x + RING[i][0] * R, x0 + w / 2 + 8, x1 - w / 2 - 8) - p.x, y: clamp(p.y + RING[i][1] * Math.max(p.h, R), y0 + w * 0.8, y1 - w * 0.7) - p.y };
        });
        el.glow.style.setProperty('--gx', (p.x / W * 100) + '%');
      }
      // the ending: the first dish centred, the closing card under it, both clear of the nav
      const bm = mob ? 72 : 34, gap = mob ? 14 : 22, eh = el.end.offsetHeight, free = H - top - bm;
      let h = 0;
      if (pa) {
        const q = fit(el.a, W * 0.14, W * 0.86, 0, clamp(free - eh - gap, 90, Math.min(H * 0.48, 520)), 460);
        h = q.h;
        const y0 = top + Math.max(0, (free - eh - h - gap) / 2);
        L.end = { x: W / 2 - pa.x, y: y0 + h / 2 - pa.y, s: q.w / pa.w };
        el.end.style.top = (y0 + h + gap) + 'px';
      } else el.end.style.top = (top + Math.max(0, (free - eh) / 2)) + 'px';
    };
    layout();
    $$('.be-dish img', pin).forEach(i => { if (!i.complete) i.addEventListener('load', layout, { once: true }); });
    if (document.fonts) document.fonts.addEventListener('loadingdone', layout);

    /* ---------- idle life, only for what is on screen ---------- */
    const idleDeco = deco.map((s, i) => gsap.to($('.obj img', s), { y: (i % 2 ? 1 : -1) * (10 + i * 3), rotation: (i % 2 ? -1 : 1) * 12, duration: 2.4 + i * 0.35, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    const idleA = el.a ? [gsap.to($('.be-float', el.a), { y: -14, rotation: a.ok && a.cut ? 3 : 1.2, duration: 3, ease: 'sine.inOut', yoyo: true, repeat: -1 })] : [];

    /* ---------- the scrubbed timeline ---------- */
    const set = v => ({ '--shc': v.bg, '--cntb': v.fg, '--cntc': v.mu, color: v.fg });
    const PINK = { bg: '#f7dcd6', fg: '#6e1a26', mu: '#9a5560' }, RED = { bg: '#b23a48', fg: '#fff5f2', mu: '#f6d0d4' }, DEEP = { bg: '#8e2534', fg: '#fff5f2', mu: '#f0bfc3' };
    gsap.set(pin, { backgroundColor: PINK.bg, ...set(PINK) });
    gsap.set([el.red, el.deep, el.b, el.c, el.big, el.c1, el.c2, el.c3, ...bb].filter(Boolean), { autoAlpha: 0 });
    const chips = [el.t1, el.t2].map(t => t ? [...t.children] : []);
    if (chips[0].length + chips[1].length) gsap.set([...chips[0], ...chips[1]], { autoAlpha: 0, scale: 0.6 });
    if (paths.length) draw(paths);
    const IN = { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' }, OUT = { autoAlpha: 0, y: -40, duration: 0.45, ease: 'power2.in' };
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    const labels = ['hero'], names = ['Scroll'], heat = [0.22];
    const chapter = (label, name, at, h) => { tl.addLabel(label, at); labels.push(label); names.push(name); heat.push(h); };
    const secName = m => short(m.section, 18);
    const tagsIn = (i, at) => { if (chips[i].length) tl.to(chips[i], { autoAlpha: 1, scale: 1, stagger: 0.08, duration: 0.45, ease: 'back.out(2)' }, at); };
    const tagsOut = (i, at) => { if (chips[i].length) tl.to(chips[i], { autoAlpha: 0, duration: 0.3 }, at); };
    tl.addLabel('hero', 0).to(el.c0, { autoAlpha: 0, y: -50, duration: 0.6, ease: 'power2.in' }, 0.2)
      .to('.be-line', { autoAlpha: 0, duration: 0.4 }, 0.2)
      .to(deco, { scale: 1.3, autoAlpha: 0, stagger: 0.04, duration: 0.9 }, 0.3);
    let T = 0, away = 99; // away: when the first dish has left the screen
    const only = !b && !c; // one dish: it stays on screen and glides to its closing place
    if (a) {
      tl.to(el.a, { x: () => L.a1.x, y: () => L.a1.y, scale: () => L.a1.s, duration: 1.2 }, 0.3)
        .to(el.red, { autoAlpha: 1, duration: 0.9 }, 0.4).set(pin, set(RED), 0.75)
        .to('.be-rib.back path', { strokeDashoffset: 0, duration: 0.9 }, 0.8)
        .to('.be-rib.front path', { strokeDashoffset: 0, duration: 0.9 }, 1.05)
        .fromTo(el.c1, { autoAlpha: 0, y: 50 }, IN, 1.2);
      tagsIn(0, 1.35);
      chapter('scoop', secName(a), 2.1, 0.4);
      tl.to(el.c1, OUT, 2.5);
      tagsOut(0, 2.5);
      if (!only) {
        tl.to(ribs, { autoAlpha: 0, duration: 0.35 }, 2.5)
          .to($('.obj', el.a), { yPercent: -150, rotation: a.ok && a.cut ? 24 : 8, autoAlpha: 0, duration: 0.9, ease: 'power3.in' }, 2.6)
          .set(el.a, { autoAlpha: 0 }, 3.55);
        away = 3.6;
      }
      T = b ? 2.6 : only ? 2.8 : 3.1;
    }
    if (b) {
      tl.to(el.deep, { autoAlpha: 1, duration: 0.9 }, T).set(pin, set(DEEP), T + 0.4)
        .set(el.b, { autoAlpha: 1 }, T + 0.2)
        .fromTo($('.obj', el.b), { autoAlpha: 0, yPercent: 110, rotation: -24, scale: 0.6 }, { autoAlpha: 1, yPercent: 0, rotation: 0, scale: 1, duration: 1.2, ease: 'expo.out', immediateRender: false }, T + 0.2)
        .fromTo(el.c2, { autoAlpha: 0, y: 50 }, IN, T + 0.6);
      tagsIn(1, T + 0.8);
      chapter('storm', secName(b), T + 1.5, 0.45);
      T += 1.9;
      tl.to(el.c2, OUT, T);
      tagsOut(1, T);
      tl.to($('.obj', el.b), { scale: 0.3, autoAlpha: 0, rotation: 30, duration: 0.6, ease: 'power3.in' }, T)
        .set(el.b, { autoAlpha: 0 }, T + 0.65);
      T += 0.2;
    }
    if (c) {
      // explore: back to blush, the section name in giant letters, everything bursts out from the middle
      tl.to([el.red, el.deep], { autoAlpha: 0, duration: 0.8 }, T).set(pin, set(PINK), T + 0.4);
      if (el.big) tl.fromTo(el.big, { autoAlpha: 0, scale: 0.8 }, { autoAlpha: 1, scale: 1, duration: 0.9, ease: 'expo.out' }, T + 0.3);
      if (el.c) tl.set(el.c, { autoAlpha: 1 }, T + 0.4).fromTo($('.obj', el.c), { autoAlpha: 0, yPercent: 60, scale: 0.6, rotation: -16 }, { autoAlpha: 1, yPercent: 0, scale: 1, rotation: 0, duration: 1.1, ease: 'expo.out', immediateRender: false }, T + 0.4);
      tl.fromTo(bb, { autoAlpha: 0, scale: 0.1, x: 0, y: 0, rotation: 0 }, { autoAlpha: 1, scale: 1, x: i => L.bb[i].x, y: i => L.bb[i].y, rotation: i => (i % 2 ? 1 : -1) * (bb[i].classList.contains('bb-d') ? 7 : 32), stagger: 0.04, duration: 1, ease: 'expo.out', immediateRender: false }, T + 0.5)
        .fromTo(el.c3, { autoAlpha: 0, y: 50 }, IN, T + 0.8);
      chapter('burst', short(word(c.name, 14), 16), T + 1.8, 0.3);
      T += 2.2;
      tl.to(el.c3, OUT, T)
        .to(bb, { autoAlpha: 0, scale: 1.5, x: i => L.bb[i].x * 1.7, y: i => L.bb[i].y * 1.7, stagger: 0.02, duration: 0.7, ease: 'power2.in' }, T);
      if (el.c) tl.to($('.obj', el.c), { scale: 0.4, autoAlpha: 0, duration: 0.6, ease: 'power3.in' }, T).set(el.c, { autoAlpha: 0 }, T + 0.65);
      if (el.big) tl.to(el.big, { autoAlpha: 0, scale: 1.15, duration: 0.6 }, T + 0.1);
      T += 0.3;
    }
    // the ending: the first dish comes back to the middle, re-ribboned, and the closing card rises under it
    tl.to([el.red, el.deep], { autoAlpha: 0, duration: 0.6 }, T).set(pin, set(PINK), T + 0.3);
    const back = T + 0.3;
    if (a && only) tl.to(el.a, { x: () => L.end.x, y: () => L.end.y, scale: () => L.end.s, duration: 1, ease: 'power3.inOut' }, back);
    else if (a) {
      tl.set(el.a, { x: () => L.end.x, y: () => L.end.y, scale: () => L.end.s, autoAlpha: 1 }, back)
        .fromTo($('.obj', el.a), { yPercent: 60, scale: 0.6, rotation: -10, autoAlpha: 0 }, { yPercent: 0, scale: 1, rotation: 0, autoAlpha: 1, duration: 1, ease: 'expo.out', immediateRender: false }, back)
        .to(ribs, { autoAlpha: 1, duration: 0.6 }, back + 0.4);
    }
    tl.fromTo(el.end, { y: 90, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.8, ease: 'expo.out' }, back + 0.55);
    chapter('end', 'Visit', back + 1.4, 0.14);
    tl.to({}, { duration: 0.6 }, back + 1.4);

    let live = '';
    const soft = () => K.mob ? 0.45 : 1; // fewer sprinkles on a phone
    return {
      tl, labels, names, heat: heat.map(h => [h * soft(), 'sprinkle']), measure: layout,
      tick: () => {
        const t = tl.time(), d = t < 1.2, m = t < away || t > back, k = '' + d + m;
        if (k !== live) { live = k; idleDeco.forEach(x => x.paused(!d)); idleA.forEach(x => x.paused(!m)); }
      },
      preIntro: () => { if (el.a) gsap.set($('.obj', el.a), { yPercent: 50, scale: 0.5, rotation: -20, autoAlpha: 0 }); gsap.set('.be-f .obj', { scale: 0 }); },
      intro: () => {
        const it = gsap.timeline();
        if (el.a) it.to($('.obj', el.a), { yPercent: 0, scale: 1, rotation: 0, autoAlpha: 1, duration: 1.8, ease: 'elastic.out(1,0.6)' }, 0);
        return it.to('.be-f .obj', { scale: 1, stagger: 0.08, duration: 1.2, ease: 'back.out(2.4)' }, 0.4);
      }
    };
  }
};
})();

(() => {
const { STAGES, B, sv, hero, card, paint0, pal, feature, word, pic, closer, esc1 } = window.SX;
/* ===================== MELT: butter yellow waves, a round serif, ribbons of caramel and cream =====================
   The dishes are the property's own (SX.feature): A = the cup of the hero (it comes back to close), B = the cold
   moment on the chocolate sheet, C = the last dish under its giant word. Waves, ribbons and beans are the design's own.
   Every dish is placed by layout(): it takes the room the text leaves free, so nothing overlaps or is cut. */
const WAVE = y => `M0,${y} C240,${y - 60} 480,${y + 60} 720,${y} S1200,${y - 60} 1440,${y} S1920,${y + 60} 2160,${y} S2640,${y - 60} 2880,${y} V320 H0 Z`;
const RIB = [['r1', 'M-40,520 C200,580 250,330 480,320 S760,70 1040,110'], ['r2', 'M-40,470 C220,530 250,270 480,262 S770,20 1040,60']];
const LAB = [[-0.34, -0.26, 'l'], [0.34, -0.30, ''], [0.36, 0.20, ''], [-0.36, 0.24, 'l']]; // chip anchors, in dish widths

/* ingredient tags: short parts of the dish's own description; none when the text does not split into them */
const parts = desc => {
  const out = [];
  for (let p of String(desc || '').split(/[.!?;]/)[0].split(/\s*,\s*|\s+(?:and|with|&)\s+/i)) {
    p = p.trim().replace(/^(?:and|with|in)\s+/i, '').replace(/^(?:an?|the)\s+/i, '').replace(/\s+(?:over|on|in|from|for|by|at|under|until|to)\b.*$/i, '');
    if (p.length < 3 || p.length > 22 || p.split(/\s+/).length > 3) continue;
    p = p[0].toUpperCase() + p.slice(1);
    if (!out.includes(p)) out.push(p);
  }
  return out.length < 2 ? [] : out.slice(0, 4);
};
const short = s => { s = String(s || ''); return s.length <= 16 ? s : word(s, 14); };
const dishes = D => { const [a, b, c] = feature(D, 3); return { a, b, c }; };
/* a dish in its square box: a cut-out floats, an ordinary photo sits in an arch, no photo = its word on a cream disc */
const slot = (m, cls, at, label) => `<div class="slot me-dish ${cls}${m && m.ok ? (m.cut ? ' cut' : ' shot') : ' bare'}"${/hero/.test(cls) ? '' : ' data-sc'} style="${sv(at)}"><div class="obj"><div class="me-bob">${m && m.ok ? pic(m, 'arch') : `<div class="me-med" aria-hidden="true"><span>${esc1(label)}</span></div>`}</div></div></div>`;

STAGES.melt = {
  html: (D, K) => {
    const { a, b, c } = dishes(D);
    const CHOC = pal({ bg: '#4a2a1c', fg: '#fbf0dc', mu: '#dcc2a4', ac: '#f6e5b3', ai: '#3b2418', ln: 'rgba(251,240,220,.18)' });
    const at = { x: '70%', y: '50%', w: 'min(40vw,66vh)', mx: '50%', my: '30%', mw: '76vw' };
    const labs = a ? parts(a.desc) : [];
    const side = [...(D.cuisines || []).slice(0, 2), D.district].filter(Boolean).join(' · ');
    const about = (m, n, o = {}) => card(K, n, { k: m.section, h: m.name, p: m.desc }, { r: m.price > 0 ? K.inr(m.price) : '', cls: m.name.length > 24 ? 'long' : '', ...o });
    return `
  <div class="me-pink" data-sc aria-hidden="true"></div>
  <svg class="me-wv v1" data-sc viewBox="0 0 2880 320" preserveAspectRatio="none" aria-hidden="true"><path d="${WAVE(120)}"/></svg>
  <svg class="me-wv v2" data-sc viewBox="0 0 2880 320" preserveAspectRatio="none" aria-hidden="true"><path d="${WAVE(170)}"/></svg>
  <svg class="me-wv v3" data-sc viewBox="0 0 2880 320" preserveAspectRatio="none" aria-hidden="true"><path d="${WAVE(220)}"/></svg>
  ${side ? `<p class="me-side" data-sc aria-hidden="true">${esc1(side)}</p>` : ''}
  ${RIB.map(([k, d]) => `<div class="me-rib ${k}" data-sc aria-hidden="true"><div><svg viewBox="0 0 1000 600" preserveAspectRatio="none"><path d="${d}"/></svg></div></div>`).join('')}
  ${slot(a, 'me-cup hero', at, a ? a.word : word(D.name))}
  ${labs.length ? `<div class="me-labs" data-sc aria-hidden="true">${labs.map((t, i) => `<span class="me-lab ${LAB[i][2]}">${esc1(t)}</span>`).join('')}</div>` : ''}
  <div class="me-choc" data-sc aria-hidden="true"><svg viewBox="0 0 1440 80" preserveAspectRatio="none"><path d="M0,80 V44 C240,4 480,84 720,44 S1200,4 1440,44 V80 Z"/><path class="ln" d="M0,44 C240,4 480,84 720,44 S1200,4 1440,44"/></svg></div>
  ${b ? slot(b, 'me-cold', at, b.word) : ''}
  ${c ? `<div class="me-big" data-sc aria-hidden="true"><span>${esc1(c.word)}</span></div>` : ''}
  ${c && c.ok ? slot(c, 'me-mug', at, c.word) : ''}
  ${hero({ ctas: B('#menu', 'See the menu', 'ghost') + B('#tables', 'Book a table') })}
  ${a ? about(a, 1) : ''}${b ? about(b, 2, { style: CHOC }) : ''}${c ? about(c, 3, { style: CHOC, btn: B('#tables', 'Book a table') }) : ''}
  ${closer(D, { cls: 'me-end' })}`;
  },
  init(K) {
    const { pin, $, $$ } = K;
    const { a, b, c } = dishes(K.D);
    const mob0 = K.mob;
    const el = { a: $('.me-cup', pin), b: $('.me-cold', pin), c: $('.me-mug', pin), c0: $('.c0', pin), c1: $('.c1', pin), c2: $('.c2', pin), c3: $('.c3', pin), labs: $('.me-labs', pin), big: $('.me-big', pin), end: $('.cend', pin), choc: $('.me-choc', pin), pink: $('.me-pink', pin) };
    const bigS = $('.me-big span', pin), chips = $$('.me-lab', pin), waves = $$('.me-wv', pin), ribs = $$('.me-rib', pin);
    const L = { ball: { x: 0, y: 0, s: 1 }, end: { x: 0, y: 0, s: 1 } };

    /* ---------- where everything goes: the room the text leaves free ---------- */
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
    const box = (x0, x1, y0, y1, max) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.round(Math.max(110, Math.min(x1 - x0, y1 - y0, max))) });
    const place = (e, p) => {
      if (!e) return; e.style.left = p.x + 'px'; e.style.top = p.y + 'px'; e.style.setProperty('--sw', p.s + 'px');
      const w = e.querySelector('.me-med>span'); if (w) K.fitWord(w, p.s * 0.68, p.s * 0.26);
    };
    const layout = () => {
      const W = K.W, H = K.H, mob = K.mob, pd = Math.min(80, Math.max(18, W * 0.05)), top = mob ? 76 : 90;
      const beside = cp => pd + (cp ? cp.offsetWidth : 0) + 40; // desktop: the dish starts right of the text
      const hb = mob ? box(W * 0.06, W * 0.94, top, el.c0.offsetTop - 14, H * 0.48)
        : box(beside(el.c0), W - pd, top, H - 84, Math.min(H * 0.7, W * 0.44));
      place(el.a, hb);
      // chapter one: the cup with its parts named (phones: a row of chips between the cup and the card)
      let ball = hb, labH = 0;
      if (el.c1) {
        if (mob) {
          if (el.labs) { el.labs.style.width = (W - 24) + 'px'; labH = el.labs.offsetHeight + 12; }
          ball = box(W * 0.1, W * 0.9, top, el.c1.offsetTop - 14 - labH, H * 0.46);
          if (el.labs) el.labs.style.top = Math.min(el.c1.offsetTop - labH - 4, ball.y + ball.s / 2 + 8) + 'px';
        } else {
          if (el.labs) el.labs.style.width = el.labs.style.top = '';
          ball = box(beside(el.c1) + 40, W - pd - 40, top + 20, H - 104, Math.min(H * 0.64, W * 0.4));
        }
      }
      L.ball = { x: ball.x - hb.x, y: ball.y - hb.y, s: ball.s / hb.s };
      chips.forEach((e, i) => {
        if (mob) { e.style.left = e.style.top = ''; return; }
        const left = LAB[i][2] === 'l', w = e.offsetWidth, x = ball.x + LAB[i][0] * ball.s;
        e.style.left = clamp(left ? x - w : x, beside(el.c1) - 14, W - w - pd * 0.6) + 'px';
        e.style.top = clamp(ball.y + LAB[i][1] * ball.s - e.offsetHeight / 2, top, H - 120) + 'px';
      });
      if (el.b) place(el.b, mob ? box(W * 0.07, W * 0.93, top, el.c2.offsetTop - 16, H * 0.54)
        : box(beside(el.c2), W - pd, top, H - 100, Math.min(H * 0.72, W * 0.46)));
      // the giant word above the last dish; without a photo the word itself takes the dish's room
      if (el.big) {
        const x0 = mob ? W * 0.05 : (el.c ? pd : beside(el.c3)), x1 = W - (mob ? W * 0.05 : pd);
        K.fitWord(bigS, x1 - x0, H * (mob ? 0.12 : el.c ? 0.2 : 0.26));
        const wh = bigS.offsetHeight;
        el.big.style.left = x0 + 'px'; el.big.style.width = (x1 - x0) + 'px';
        if (el.c) {
          el.big.style.top = top + 'px';
          place(el.c, mob ? box(W * 0.08, W * 0.92, top + wh, el.c3.offsetTop - 14, H * 0.46)
            : box(beside(el.c3), W - pd, top + wh, H - 92, Math.min(H * 0.62, W * 0.44)));
        } else el.big.style.top = Math.max(top, (top + (mob ? el.c3.offsetTop : H) - wh) / 2) + 'px';
      }
      // the ending: the cup centred, the closing card under it, both clear of the nav, the counter and the corner button
      const en = el.end.querySelector('.en'); en.style.fontSize = '';
      const bm = mob ? 70 : 52, gap = mob ? 10 : 16, room = H - top - bm, minS = mob ? 130 : 150;
      let fs = parseFloat(getComputedStyle(en).fontSize);
      while (fs > 28 && (en.scrollWidth > en.clientWidth + 1 || el.end.offsetHeight > room - gap - minS)) en.style.fontSize = (fs *= 0.92) + 'px';
      const eh = el.end.offsetHeight, s = Math.max(90, Math.min(room - eh - gap, W * 0.74, H * 0.42, 460));
      const y0 = top + Math.max(0, (room - eh - s - gap) / 2);
      el.end.style.top = (y0 + s + gap) + 'px';
      L.end = { x: W / 2 - hb.x, y: y0 + s / 2 - hb.y, s: s / hb.s };
    };
    layout();

    /* ---------- idle life (waves, the dishes bobbing), only while the scene is on screen ---------- */
    const idle = waves.map((w, i) => gsap.to(w, { x: () => -w.getBoundingClientRect().width / 2, duration: 16 + i * 6, ease: 'none', repeat: -1 }));
    $$('.me-bob', pin).forEach((e, i) => idle.push(gsap.to(e, { y: -12, rotation: e.closest('.cut') && !i ? 2 : 0, duration: 2.8 + i * 0.2, ease: 'sine.inOut', yoyo: true, repeat: -1 })));
    new IntersectionObserver(es => idle.forEach(t => t.paused(!es[0].isIntersecting)), { rootMargin: '80px' }).observe(pin);

    /* ---------- the scrubbed timeline: hero, a chapter for each dish the property has, the ending ---------- */
    const set = v => ({ '--shc': v.bg, '--cntb': v.fg, '--cntc': v.mu, color: v.fg });
    const BUTTER = { bg: '#f6e5b3', fg: '#3b2418', mu: '#7a5d46' }, PINK = { bg: '#f3d2c7', fg: '#3b2418', mu: '#7a5848' }, CHOC = { bg: '#5b3423', fg: '#fbf0dc', mu: '#dcc2a4' };
    paint0(K, { ...BUTTER, shc: BUTTER.bg });
    gsap.set(el.pink, { autoAlpha: 0 });
    gsap.set(el.choc, { y: 0, yPercent: 116, visibility: 'visible' });
    gsap.set([el.c1, el.c2, el.c3, el.b, el.c, el.big, ...chips].filter(Boolean), { autoAlpha: 0 });
    gsap.set(ribs, { xPercent: -101 }); gsap.set(ribs.map(r => r.firstElementChild), { xPercent: 101 });
    const IN = { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' }, OUT = { autoAlpha: 0, y: -40, duration: 0.45, ease: 'power2.in' };
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    const labels = ['hero'], names = ['Scroll'], heat = [[0.14, 'bean']];
    const chapter = (label, at, nm, h = 0.1) => { tl.addLabel(label, at); labels.push(label); names.push(nm); heat.push([h, 'bean']); };
    const cardIn = (cp, at) => tl.fromTo(cp, { autoAlpha: 0, y: 50 }, IN, at);
    const rise = (dish, at, from) => tl.set(dish, { autoAlpha: 1 }, at)
      .fromTo($('.obj', dish), { yPercent: from, scale: 0.7, autoAlpha: 0 }, { yPercent: 0, scale: 1, autoAlpha: 1, duration: 1.1, ease: 'expo.out', immediateRender: false }, at);
    const leave = (dish, at) => tl.to($('.obj', dish), { yPercent: -110, scale: 0.6, autoAlpha: 0, duration: 0.8, ease: 'power3.in' }, at).set(dish, { autoAlpha: 0 }, at + 0.82);
    let T = 0, cur = el.a, chocUp = false;
    tl.addLabel('hero', 0).to([el.c0, $('.me-side', pin)].filter(Boolean), { autoAlpha: 0, y: -50, duration: 0.6, ease: 'power2.in' }, 0.2);
    if (el.c1) {
      tl.to(el.a, { x: () => L.ball.x, y: () => L.ball.y, scale: () => L.ball.s, duration: 1.2 }, 0.3)
        .to(el.pink, { autoAlpha: 1, duration: 1 }, 0.35)
        .to(waves, { yPercent: 30, duration: 1 }, 0.5);
      ribs.forEach((r, i) => tl.to([r, r.firstElementChild], { xPercent: 0, duration: 1.2, ease: 'power2.out' }, 0.6 + i * 0.15));
      if (chips.length) tl.fromTo(chips, { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, stagger: 0.1, duration: 0.45, ease: 'back.out(2)' }, 1.2);
      cardIn(el.c1, 1.1);
      chapter('journey', 1.9, short(a.section));
      T = 2.3;
      tl.to(el.c1, OUT, T);
      if (chips.length) tl.to(chips, { autoAlpha: 0, duration: 0.3 }, T);
      tl.to(ribs, { autoAlpha: 0, duration: 0.5 }, T);
    }
    if (el.b) {
      // the chocolate sheet comes up and the second dish rises on it
      tl.to(el.choc, { yPercent: 0, duration: 1.1, ease: 'power3.inOut' }, T + 0.1).set(pin, set(CHOC), T + 0.75);
      chocUp = true;
      leave(cur, T + 0.1);
      rise(el.b, T + 0.7, 90);
      cardIn(el.c2, T + 1.05);
      chapter('pour', T + 1.9, short(b.section === a.section ? b.word : b.section));
      cur = el.b; T += 2.3;
      tl.to(el.c2, OUT, T);
    }
    if (el.c3) {
      leave(cur, T + 0.1);
      tl.fromTo(el.big, { autoAlpha: 0, yPercent: 40 }, { autoAlpha: 1, yPercent: 0, duration: 1, ease: 'expo.out', immediateRender: false }, T + 0.75);
      if (el.c) rise(el.c, T + 0.8, 80);
      cur = el.c; cardIn(el.c3, T + 0.95);
      chapter('fav', T + 1.8, short(c.section === a.section || c.section === b.section ? c.word : c.section), 0.12);
      T += 2.2;
      tl.to(el.c3, OUT, T).to(el.big, { autoAlpha: 0, yPercent: -30, duration: 0.5, ease: 'power2.in' }, T);
      if (cur) leave(cur, T + 0.05);
    }
    // the ending: the sheet slides away, the butter and the waves come back, the cup settles in the middle
    if (chocUp) tl.to(el.choc, { yPercent: 116, duration: 1, ease: 'power3.inOut' }, T + 0.2);
    tl.to(el.pink, { autoAlpha: 0, duration: 0.5 }, T + 0.2).set(pin, set(BUTTER), T + 0.7)
      .to(waves, { yPercent: 0, duration: 1 }, T + 0.5);
    if (el.b) {
      // away since its chapter: jump to the end spot while hidden and come up from below
      tl.set(el.a, { x: () => L.end.x, y: () => L.end.y, scale: () => L.end.s, autoAlpha: 1 }, T + 0.65)
        .fromTo($('.obj', el.a), { yPercent: 70, scale: 0.6, autoAlpha: 0 }, { yPercent: 0, scale: 1, autoAlpha: 1, duration: 1, ease: 'expo.out', immediateRender: false }, T + 0.65);
    } else tl.to(el.a, { x: () => L.end.x, y: () => L.end.y, scale: () => L.end.s, duration: 1, ease: 'power3.inOut' }, T + 0.2);
    tl.fromTo(el.end, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, T + 0.85)
      .fromTo($$(':scope > *', el.end), { autoAlpha: 0, y: 60 }, { autoAlpha: 1, y: 0, stagger: 0.08, duration: 0.7, ease: 'back.out(1.4)' }, T + 0.85)
      .addLabel('end', T + 1.9)
      .to({}, { duration: 0.6 }, T + 1.9);
    labels.push('end'); names.push('Visit'); heat.push([0.08, 'bean']);
    if (mob0) heat.forEach(h => { h[0] *= 0.5; });

    const refit = () => { layout(); window.ScrollTrigger && ScrollTrigger.refresh(); };
    document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', refit);
    return {
      tl, labels, names, heat, measure: layout,
      preIntro: () => { gsap.set($('.obj', el.a), { yPercent: 40, scale: 0.6, autoAlpha: 0 }); gsap.set(waves, { yPercent: 60 }); },
      intro: () => gsap.timeline().to(waves, { yPercent: 0, stagger: 0.12, duration: 1.8, ease: 'expo.out' }).to($('.obj', el.a), { yPercent: 0, scale: 1, autoAlpha: 1, duration: 1.8, ease: 'elastic.out(1,0.7)' }, 0.2)
    };
  }
};
})();
