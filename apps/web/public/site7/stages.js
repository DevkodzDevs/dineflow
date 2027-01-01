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
const { STAGES, B, paint0, feature, pic, closer, esc1 } = window.SX;
/* ===================== AGNI: the dish in the dark, a huge 3-D word under it, its number and name top-left.
   Scrolling serves the next dish (number, name and word change in one move), then the menu opens like a book on a
   deep green cloth, and the scene ends on the coals with the property's name glowing like embers. ===================== */

/* the heavy soft serif of the big word (to move into designs.js with the other fonts) */
const FONT = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT@144,900,100&display=swap';
const loadFont = () => {
  if (document.getElementById('ag-font')) return;
  const l = document.createElement('link'); l.id = 'ag-font'; l.rel = 'stylesheet'; l.href = FONT; document.head.appendChild(l);
};

/* one short word per dish, from its own name */
const STOP = /^(the|a|an|and|with|of|in|on|our|house|special|classic|fresh|hot|cold|mini|big|veg|non|style|combo|pcs|plate)$/i;
const dishWord = (name, used) => {
  const ws = String(name || '').split(/[\s\-–&,()/]+/).filter(Boolean);
  const good = ws.filter(w => w.length >= 3 && !STOP.test(w) && !/^\d/.test(w));
  const pick = [...good].reverse().find(w => !used.has(w.toLowerCase())) || good[good.length - 1] || ws[0] || '';
  used.add(pick.toLowerCase());
  return pick.charAt(0).toUpperCase() + pick.slice(1);
};
/* the hero's dish (the main one: biryani, meals, thali) and the dishes served after it */
const plan = D => {
  const all = feature(D, 16), pics = all.filter(m => m.ok);
  const hero = pics.find(m => /biry?i?yani|thali|meals/i.test(m.name)) || pics[0] || null;
  let rest = pics.filter(m => m !== hero).slice(0, 4);
  if (hero && rest.length < 2) rest = [hero, ...rest];
  if (!hero) rest = all.slice(0, 3);
  const used = new Set();
  return { hero, ch: rest.map((m, i) => ({ m, i, w: dishWord(m.name, used) })) };
};
/* the same word again, as an outline only, in front of the dish: over the dish only its line shows */
const wordF = (lines, cls) => word3(lines, 'div', 'ag-of ' + (cls || '')).replace('aria-label=', 'aria-hidden="true" data-of=');
/* the property's name on one line, or on two balanced ones (a phone stacks them) */
const nameLines = name => {
  const ws = String(name || '').trim().split(/\s+/);
  if (ws.length < 2 || name.length <= 8) return [name];
  let best = [name], score = 1e9;
  for (let k = 1; k < ws.length; k++) {
    const a = ws.slice(0, k).join(' '), b = ws.slice(k).join(' '), m = Math.max(a.length, b.length);
    if (m <= score) { score = m; best = [a, b]; }
  }
  return best;
};
const t12 = s => { const [h, m] = String(s).split(':').map(Number); return `${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 || h === 24 ? 'am' : 'pm'}`; };
const facts = D => [
  D.opens_at && D.closes_at ? ['Open every day', `${t12(D.opens_at)} – ${t12(D.closes_at)}`] : null,
  D.address ? ['Find us', D.address] : null,
  D.phone ? ['Call', D.phone] : null
].filter(Boolean);
const mk = (html, cls = '') => `<div class="ag-mk${cls ? ' ' + cls : ''}"><div class="ag-mi">${html}</div></div>`;
/* the 3-D word: each letter has a still extrusion behind (::before) and a gradient face in front */
const letters = s => [...String(s)].map(c => c === ' ' ? '<span class="gap"> </span>' : `<span class="w"><span data-t="${esc1(c)}"><i>${esc1(c)}</i></span></span>`).join('');
const word3 = (lines, tag, cls) => `<${tag} class="ag-wd ${cls || ''}" aria-label="${esc1(lines.join(' '))}">${lines.map(l => `<span class="ag-ln" aria-hidden="true">${letters(l)}</span>`).join('<span class="gap"> </span>')}</${tag}>`;
const roman = (K, m) => m.price > 0 ? `<span class="ag-pr">${K.inr(m.price)}</span>` : '';

const hero = D => {
  const tag = D.tagline || (D.cuisines || []).join(' · ') || 'Welcome';
  const h = String(D.headline || 'Cooked to order. Served hot.'), i = h.indexOf('. ');
  const line = i > 0 ? `${esc1(h.slice(0, i + 1))} <em>${esc1(h.slice(i + 2))}</em>` : esc1(h);
  return `<div class="cz"><div class="c0">
    ${word3(nameLines(D.name), 'h1', 'ag-name')}${wordF(nameLines(D.name), 'ag-name')}
    <div class="ag-col">
      <div class="ag-tl"><p class="tag fade">${esc1(tag)}</p><p class="ag-hl fade">${line}</p>${D.about ? `<p class="ag-d fade">${esc1(D.about)}</p>` : ''}</div>
      <div class="ag-bt"><div class="ctas fade">${B('#tables', 'Book a table')}${B('#menu', 'See the menu', 'ghost')}</div></div>
    </div></div></div>`;
};
const chapter = (K, c, n) => {
  const m = c.m, ws = String(m.name).trim().split(/\s+/);
  const h = ws.length > 1 ? `${esc1(ws.slice(0, -1).join(' '))} <em>${esc1(ws[ws.length - 1])}</em>` : esc1(m.name);
  return `<div class="cp ag-ch s${c.i + 1}">
    ${word3([c.w], 'p', 'ag-dw')}${wordF([c.w], 'ag-dw')}
    <div class="ag-col">
      <div class="ag-tl">${mk(`<p class="ag-no"><b>0${c.i + 1}</b><span>/ 0${n}</span></p>`, 'ag-nomk')}${mk(`<p class="k">${esc1(m.section)}</p>`)}${mk(`<h2>${h}</h2>`)}</div>
      <div class="ag-bt">${m.desc ? mk(`<p class="ag-d">${esc1(m.desc)}</p>`) : ''}${mk(`<div class="ag-buy">${roman(K, m)}<a class="ag-on" href="#menu">On the menu <span aria-hidden="true">→</span></a></div>`)}</div>
    </div></div>`;
};
/* the menu as an open book: two parchment pages from the property's own sections */
const book = (K, D) => {
  const secs = (D.menu || []).filter(s => s.items && s.items.length);
  if (!secs.length) return '';
  const rows = (list, n) => [...list].sort((a, b) => (b.image_url ? 1 : 0) - (a.image_url ? 1 : 0)).slice(0, n);
  const row = m => `<li><span class="th">${m.image_url ? `<img src="${esc1(m.image_url)}" alt="" decoding="async"${m.image_cut ? ' class="cut"' : ''}>` : `<b aria-hidden="true">${esc1(String(m.name).charAt(0))}</b>`}</span><span class="tx"><b>${esc1(m.name)}</b>${m.description ? `<small>${esc1(m.description)}</small>` : ''}<i>${m.price > 0 ? K.inr(m.price) : ''}</i></span></li>`;
  const page = (cls, title, list, foot) => `<div class="pg ${cls}"><h3>${esc1(title)}</h3><ul>${list.map(row).join('')}</ul>${foot || ''}</div>`;
  const more = `<p class="pf"><a href="#menu">See the full menu <span aria-hidden="true">→</span></a></p>`;
  // the book opens at the two sections with the most photos (menu order kept)
  const shots = s => Math.min(4, s.items.filter(m => m.image_url).length);
  const two = [...secs].sort((a, b) => shots(b) - shots(a)).slice(0, 2).sort((a, b) => secs.indexOf(a) - secs.indexOf(b));
  let L, R;
  if (secs.length > 1) { L = [two[0].name, rows(two[0].items, 4)]; R = [two[1].name, rows(two[1].items, 4)]; }
  else { const it = secs[0].items, k = Math.ceil(Math.min(8, it.length) / 2); L = [secs[0].name, it.slice(0, k)]; R = ['And also', it.slice(k, 8)]; }
  // a phone has one page: a few from each of the first sections
  const mix = []; for (let r = 0; r < 4 && mix.length < 5; r++) for (const s of secs.slice(0, 5)) { const m = rows(s.items, 4)[r]; if (m && mix.length < 5) mix.push(m); }
  const near = secs.filter((s, i) => i < 5 || two.includes(s)).slice(-5);
  const tabs = near.map(s => `<span${two.includes(s) || secs.length < 2 ? ' class="on"' : ''}>${esc1(s.name)}</span>`).join('');
  return `<div class="cp ag-bk">
    <div class="ag-book"><p class="ag-tabs">${tabs}</p><div class="ag-pages">${page('l', L[0], L[1])}${page('r', R[0], R[1].length ? R[1] : L[1], more)}${page('m', 'The menu', mix, more)}</div></div></div>`;
};
const end = D => {
  const f = facts(D);
  const box = document.createElement('div');
  box.innerHTML = closer(D, { line: D.headline || 'A table is waiting for you.' });
  const el = box.firstElementChild, k = el.querySelector('.k'), line = el.querySelector('.el'), ctas = el.querySelector('.ctas');
  el.innerHTML = `${word3(nameLines(D.name), 'h2', 'en ag-em')}${wordF(nameLines(D.name), 'ag-em')}
    <div class="ag-col"><div class="ag-tl">${k.textContent.trim() ? mk(k.outerHTML) : ''}${mk(line.outerHTML)}</div><div class="ag-bt">${mk(ctas.outerHTML, 'ag-mc')}</div></div>
    ${f.length ? `<div class="ag-facts">${f.map(([a, b]) => mk(`<p><b>${esc1(a)}</b><span>${esc1(b)}</span></p>`)).join('')}</div>` : ''}`;
  return el.outerHTML;
};
const dishBox = (m, i) => m && m.ok
  ? `<div class="dpos p${i}${i ? '' : ' hero'}"${i ? ' data-sc' : ''}><div class="dish d${i}"><div class="sp">${pic(m, 'plate')}</div></div></div>`
  : '';

STAGES.agni = {
  html: (D, K) => {
    loadFont();
    const P = plan(D), n = P.ch.length, bk = book(K, D);
    const list = [...P.ch.map(c => c.m.name), ...(bk ? ['The menu'] : [])];
    return `
  <div class="bgs" data-sc aria-hidden="true"><i class="bg bt"></i><i class="bg bc"></i></div>
  <div class="glows" data-sc aria-hidden="true"><i class="lt l0"></i><i class="lt l1"></i><i class="lt l2"></i><i class="lt l3"></i><i class="lt l4"></i></div>
  <div class="ag-air back" data-sc aria-hidden="true"><i class="stm s1"></i><i class="stm s2"></i></div>
  <div class="ings" data-sc aria-hidden="true"></div>
  ${dishBox(P.hero, 0)}${P.ch.map((c, i) => dishBox(c.m, i + 1)).join('')}
  <div class="ag-air front" data-sc aria-hidden="true"><i class="stm s3"></i></div>
  <div class="ag-badge" data-sc aria-hidden="true"><svg viewBox="0 0 120 120"><defs><path id="ag-rg" d="M60,60 m-47,0 a47,47 0 1,1 94,0 a47,47 0 1,1 -94,0"/></defs><circle cx="60" cy="60" r="58"/><text><textPath href="#ag-rg" textLength="292">SERVED HOT · ${esc1(String(D.name).slice(0, 18).toUpperCase())} · FRESH ·</textPath></text></svg><b></b></div>
  ${hero(D)}
  ${P.ch.map(c => chapter(K, c, n)).join('')}
  ${bk}
  ${end(D)}
  <ol class="ag-list" data-sc><li class="hd">The table</li>${list.map((t, i) => `<li><button type="button" data-s="${i + 1}"><span>${String(i + 1).padStart(2, '0')}.</span>${esc1(t)}</button></li>`).join('')}</ol>
  <p class="ag-cue" data-sc aria-hidden="true">Scroll to serve the next dish</p>`;
  },
  init(K) {
    const { pin, $, $$ } = K;
    const P = plan(K.D), CH = P.ch, N = CH.length, mob0 = K.mob;
    const dishes = [P.hero, ...CH.map(c => c.m)];
    const dpos = dishes.map((m, i) => $('.p' + i, pin));
    const c0 = $('.c0', pin), cps = CH.map((c, i) => $('.ag-ch.s' + (i + 1), pin)), bk = $('.ag-bk', pin), cend = $('.cend', pin);
    const badge = $('.ag-badge', pin), list = $('.ag-list', pin), cue = $('.ag-cue', pin), ingBox = $('.ings', pin), airs = $$('.ag-air', pin), glows = $('.glows', pin);
    /* the screens: hero, one per dish, the book (when there is a menu), the ending */
    const SCR = ['hero', ...CH.map((c, i) => 'ch' + i), ...(bk ? ['book'] : []), 'end'];
    const FINAL = SCR.length - 1, BOOK = bk ? N + 1 : -1;
    const boxOf = s => s === 0 ? c0 : s === FINAL ? cend : s === BOOK ? bk : cps[s - 1];
    const dishOf = s => s === BOOK ? -1 : s === 0 || s === FINAL ? (dpos[0] ? 0 : -1) : dpos[s] ? s : -1;

    /* ---------- steam: the smoke photo on black becomes its own light (no blend mode on any frame) ---------- */
    const srcs = [];
    const load = (src, fn) => { const im = new Image(); im.decoding = 'async'; im.onload = () => { (im.decode ? im.decode() : Promise.resolve()).then(() => fn(im)).catch(() => { /* another origin */ }); }; im.src = src; srcs.push(im); };
    const asUrl = (cv, type, q, fn) => cv.toBlob(b => b && fn(URL.createObjectURL(b)), type, q);
    load('/site7/img/smoke1.jpg', im => {
      const w = mob0 ? 320 : 480, cv = document.createElement('canvas'); cv.width = w; cv.height = Math.round(w * im.naturalHeight / im.naturalWidth);
      const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, cv.width, cv.height);
      const d = g.getImageData(0, 0, cv.width, cv.height), px = d.data, W = cv.width, H = cv.height;
      const fade = v => Math.max(0, Math.min(1, v / 0.26, (1 - v) / 0.26));
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const a = Math.max(px[i], px[i + 1], px[i + 2]); px[i] = 255; px[i + 1] = 244; px[i + 2] = 230; px[i + 3] = a * fade(x / W) * fade(y / H); }
      g.putImageData(d, 0, 0);
      asUrl(cv, 'image/png', 1, url => pin.style.setProperty('--steam', `url(${url})`));
    });
    /* the coals and the embers, drawn once at the size they are needed */
    load('/site7/img/coals.jpg', im => {
      const w = mob0 ? 520 : 1440, h = mob0 ? 1100 : 900, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const k = Math.max(w / im.naturalWidth, h / im.naturalHeight);
      cv.getContext('2d').drawImage(im, (w - im.naturalWidth * k) / 2, (h - im.naturalHeight * k) * 0.6, im.naturalWidth * k, im.naturalHeight * k);
      $('.bgs .bc', pin).prepend(cv);
    });
    load('/site7/img/embers.jpg', im => {
      const cv = document.createElement('canvas'); cv.width = 600; cv.height = 400;
      cv.getContext('2d').drawImage(im, 100, 250, 1500, 1000, 0, 0, 600, 400);
      asUrl(cv, 'image/jpeg', 0.85, url => pin.style.setProperty('--ember', `url(${url})`));
    });

    /* ---------- the things floating round the dish: behind it, drawn once each (with shadow) to a small canvas ---------- */
    const ING = [ // d: the angle round the dish on a wide screen, m: on a phone; r: distance in dish radii
      { src: 'mint1.webp', size: 0.2, d: 204, m: 214, r: 1.12, rot: -18 },
      { src: 'anise1.webp', size: 0.2, d: 232, r: 1.2, rot: 12 },
      { src: 'chilli1.webp', size: 0.34, d: 164, m: 140, r: 1.14, rot: -34 },
      { src: 'basil.webp', size: 0.2, d: 332, m: 326, r: 1.14, rot: 24 },
      { src: 'garlic.webp', size: 0.15, d: 306, r: 1.2, rot: 0 },
      { src: 'tom1.webp', size: 0.22, d: 8, m: 38, r: 1.14, rot: 16 },
      { src: 'cinnamon.webp', size: 0.12, d: 188, r: 1.34, rot: 34 },
      { src: 'corB.webp', size: 0.15, d: 270, m: 270, r: 1.1, rot: -10 },
      { src: 'mint2.webp', size: 0.16, d: 348, r: 1.3, rot: 40 }
    ].filter(o => !(mob0 && o.m == null));
    const drawIng = o => {
      if (!o.pw || !o.im.complete || !o.im.naturalWidth) return;
      const dpr = Math.min(devicePixelRatio || 1, 1.75), pad = 30, cv = o.el, g = cv.getContext('2d');
      o.ph = o.pw * o.im.naturalHeight / o.im.naturalWidth;
      const w = Math.round((o.pw + pad * 2) * dpr), h = Math.round((o.ph + pad * 2) * dpr);
      if (cv.width === w && cv.height === h && o.drawn) { o.pad = pad; return; }
      cv.width = w; cv.height = h; cv.style.width = o.pw + pad * 2 + 'px'; cv.style.height = o.ph + pad * 2 + 'px';
      g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 16 * dpr; g.shadowOffsetY = 12 * dpr;
      g.drawImage(o.im, pad * dpr, pad * dpr, o.pw * dpr, o.ph * dpr); o.drawn = true; o.pad = pad;
    };
    ING.forEach(o => { o.el = document.createElement('canvas'); o.el.className = 'ing'; o.el.width = o.el.height = 1; o.pad = 30; o.ph = 0; ingBox.append(o.el); o.im = new Image(); o.im.onload = () => drawIng(o); o.im.src = '/site7/img/' + o.src; });

    /* ---------- where everything sits: from the real sizes, so the word always crosses the foot of the dish ---------- */
    let DD = 0, POS = [], lo = -1e4, hi = 1e5;
    const foc = { x: 0, y: 0, s: 1 }, orb = { spread: 1, spin: 0, alpha: 1 }, mv = { intro: 0, state: 0 }, drift = { p: 0 };
    const topIn = el => { let y = 0; for (; el && el !== pin; el = el.offsetParent) y += el.offsetTop; return y; };
    let mKey = '', mWait = 0;
    const later = () => { if (!mWait) mWait = requestAnimationFrame(() => { mWait = 0; measure(); }); };
    const measure = () => {
      const W = K.W, H = K.H, mob = K.mob;
      const key = [W, H, document.fonts ? document.fonts.status + document.fonts.check('900 100px Fraunces') : '', $$('.dish img', pin).filter(i => i.complete).length, list.offsetWidth].join();
      if (key === mKey) { Object.assign(foc, POS[mv.state]); return; }
      mKey = key;
      const D = Math.round(mob ? Math.min(W * 0.95, H * 0.54) : Math.min(H * 0.69, W * 0.46, 880));
      const col = Math.round(mob ? W - 36 : Math.max(228, Math.min(420, W / 2 - D / 2 - parseFloat(getComputedStyle($('.ag-col', c0)).left) - 20)));
      pin.style.setProperty('--D', D + 'px'); pin.style.setProperty('--col', col + 'px');
      DD = D;
      lo = mob ? -1e4 : parseFloat(getComputedStyle($('.ag-col', c0)).left) + col + 8;
      hi = mob || !list.offsetWidth ? 1e5 : list.offsetLeft - 8;
      ING.forEach(o => { o.pw = D * o.size * (mob ? 0.86 : 0.9); drawIng(o); });
      POS = SCR.map((id, s) => {
        const box = boxOf(s), wd = box && box.querySelector('.ag-wd');
        if (!wd) return { x: 0, y: 0, s: 0.8, top: H / 2, bot: H / 2 };
        const bt = box.querySelector('.ag-bt'), tl = box.querySelector('.ag-tl');
        const wb = mob ? H - topIn(bt) + 10 : 66; // the word's foot: above the line at the bottom, or above the phone's buttons
        wd.style.bottom = Math.round(wb) + 'px';
        const two = wd.children.length > 2;
        wd.classList.toggle('stack', mob && two);
        K.fitWord(wd, mob ? W - 28 : Math.min(W * 0.66, W - 120), mob ? Math.min(H * (two ? 0.11 : 0.17), 230) : Math.min(H * 0.26, 300));
        const f = parseFloat(wd.style.fontSize);
        if (/[gjpqy]/.test(wd.textContent)) wd.style.bottom = Math.round(wb + f * 0.1) + 'px'; // room for the tails
        const of = box.querySelector('.ag-of');
        if (of) { of.style.cssText = wd.style.cssText; of.classList.toggle('stack', mob && two); }
        const wTop = H - parseFloat(wd.style.bottom) - wd.offsetHeight;
        const top = mob ? topIn(tl) + tl.offsetHeight + 2 : 76;
        const bot = wTop + f * 0.36; // the foot of the dish goes down behind the upper part of the letters
        // a wide cut-out fills only part of its square: it is placed (and grown) by what is really drawn
        const d = dishOf(s), img = d >= 0 ? $('.d' + d + ' .pc-cut', pin) : null;
        let r = 1;
        if (img && img.naturalWidth) { r = Math.min(1, img.naturalHeight / img.naturalWidth); if (r < 0.5) r = 0.72; }
        const max = mob ? (r < 0.85 ? 1.16 : Math.min(W / D, 1.08)) : r < 0.85 ? 1.12 : 1;
        const sc = Math.max(0.5, Math.min(max, (bot - top) / (D * r)));
        /* the outline is drawn only where the letters are behind a round dish: elsewhere the solid letters need no line */
        const oc = box.querySelector('.ag-of'), rad = D * sc / 2;
        if (oc && !img) oc.style.clipPath = `circle(${Math.round(rad)}px at ${Math.round(W / 2 - (oc.offsetLeft - oc.offsetWidth / 2))}px ${Math.round(bot - rad - oc.offsetTop)}px)`;
        return { x: 0, y: bot - D * r * sc / 2 - H / 2, s: sc, yl: mob ? top + 4 : -1e4 };
      });
      Object.assign(foc, POS[mv.state]);
    };

    /* ---------- per frame: only the writes that change ---------- */
    const set = (el, k, v) => { const c = el._c || (el._c = {}); if (c[k] !== v) { c[k] = v; el.style[k] = v; } };
    const n1 = v => Math.round(v * 10) / 10;
    const turn = dishes.map((m, i) => dpos[i] ? $(`.d${i} .ph>img`, pin) : null);
    const float = dishes.map((m, i) => dpos[i] ? $(`.d${i} .sp>.pc-cut`, pin) : null);
    let spin = 0;
    const tick = () => {
      const t = gsap.ticker.time, W = K.W, H = K.H, mob = K.mob, smx = K.mouse.x, smy = K.mouse.y;
      const mx = smx * -18, my = smy * -12, st = mv.state;
      spin += gsap.ticker.deltaRatio() / 60 * 4;
      for (let i = 0; i < dpos.length; i++) if (dpos[i]) {
        // the dish on screen follows the focus; a leaving one keeps its own screen's place
        const mine = i === dishOf(st), p = mine ? foc : POS[i] || foc;
        set(dpos[i], 'translate', `calc(-50% + ${n1(p.x + mx)}px) calc(-50% + ${n1(p.y + my)}px)`);
        set(dpos[i], 'scale', String(Math.round(p.s * 1000) / 1000));
        if (!mine) continue;
        if (turn[i]) set(turn[i], 'transform', `rotate(${n1((spin + drift.p * 130) % 360)}deg)`);
        const f = float[i];
        if (!f) continue;
        if (f._tilt == null && f.naturalWidth) f._tilt = f.naturalHeight / f.naturalWidth < 0.5 ? -24 : 0; // a long strip (skewers) lies on the diagonal
        set(f, 'transform', `translate3d(0,${n1(Math.sin(t * 1.1 + i) * 6)}px,0) rotate(${n1((f._tilt || 0) + Math.sin(t * 0.55 + i) * 2.4)}deg)`);
      }
      const cx = W / 2 + foc.x + mx, cy = H / 2 + foc.y + my, R = DD / 2 * foc.s;
      const anchor = `translate3d(${n1(foc.x + mx)}px,${n1(foc.y + my)}px,0)`;
      set(glows, 'transform', anchor); airs.forEach(a => set(a, 'transform', anchor));
      if (!mob) set(badge, 'transform', `translate3d(${n1(cx + R * 0.98 + 30)}px,${n1(cy - R * 0.68)}px,0)`);
      const alpha = orb.alpha * mv.intro, spread = orb.spread + (1 - mv.intro) * 0.9;
      set(ingBox, 'visibility', alpha < 0.01 ? 'hidden' : 'visible');
      if (alpha < 0.01) return;
      set(ingBox, 'opacity', alpha.toFixed(2));
      const sway = Math.sin(t * 0.25) * 0.04 + (drift.p - 0.5) * (mob ? 0.22 : 0.42);
      const yl = !mob ? 66 : POS[st] && POS[st].yl != null ? POS[st].yl : -1e4; // nothing floats up over the navigation
      for (const o of ING) {
        const th = (mob ? o.m : o.d) * Math.PI / 180 + orb.spin * (mob ? 0.12 : 0.3) + sway, rad = R * o.r * spread;
        const x = Math.max(lo + o.pw / 2, Math.min(hi - o.pw / 2, cx + Math.cos(th) * rad + smx * -26)), y = Math.max(yl + Math.max(o.pw, o.ph) * 0.55, cy + Math.sin(th) * rad * 0.94 + Math.sin(t * 1.1 + o.d) * 6 + smy * -18);
        o.el.style.transform = `translate3d(${n1(x - o.pw / 2 - o.pad)}px,${n1(y - o.ph / 2 - o.pad)}px,0) rotate(${n1(o.rot + orb.spin * 40 + drift.p * 50)}deg)`;
      }
    };

    $$('.dish img', pin).forEach(im => { if (!im.complete) im.addEventListener('load', later, { once: true }); });
    if (document.fonts) {
      document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', later);
      const fl = document.getElementById('ag-font'), want = () => document.fonts.load('900 100px Fraunces').then(later, () => {});
      want(); fl && fl.addEventListener('load', want);
    }

    /* the words of a screen: text rises out of its mask, the big letters drop in one after another */
    const texts = box => box.querySelectorAll('.ag-mi');
    const lets = box => box.querySelectorAll('.ag-wd .w>span');
    gsap.set('.cp .ag-mi, .cend .ag-mi', { yPercent: 115 });
    gsap.set('.cp .ag-wd .w>span, .cend .ag-wd .w>span', { y: 90, autoAlpha: 0 });
    gsap.set('.cp, .bgs .bg, .glows .lt:not(.l0)', { autoAlpha: 0 });
    gsap.set(dishes.map((m, i) => i ? '.p' + i + ' .dish' : null).filter(x => x && $(x, pin)), { autoAlpha: 0 });
    paint0(K, { bg: '#0b0706', fg: '#f6ecdc', mu: '#bcae9b', shc: '#050302' });

    const showText = (box, delay) => {
      box._t && box._t.kill();
      const p = texts(box), l = lets(box);
      const hidden = box.style.visibility === 'hidden';
      if (hidden) { if (p.length) gsap.set(p, { yPercent: 115 }); if (l.length) gsap.set(l, { y: 90, rotation: 14, scale: 0.8, autoAlpha: 0 }); }
      const half = l.length / 2, step = Math.min(0.045, 0.3 / (half || 1)); // a letter and its outline move together
      const t = gsap.timeline({ delay }).set(box, { autoAlpha: 1, y: 0 });
      if (l.length) t.to(l, { y: 0, rotation: 0, scale: 1, autoAlpha: 1, stagger: i => (i % half) * step, duration: 0.6, ease: 'back.out(1.6)' }, 0);
      if (p.length) t.to(p, { yPercent: 0, stagger: 0.04, duration: 0.55, ease: 'expo.out' }, 0);
      box._t = t;
    };
    const hideText = box => {
      box._t && box._t.kill();
      const p = texts(box), l = lets(box), t = gsap.timeline();
      if (l.length) t.to(l, { y: 70, rotation: -12, scale: 0.85, autoAlpha: 0, stagger: i => (i % (l.length / 2)) * 0.012, duration: 0.22, ease: 'power2.in' }, 0);
      if (p.length) t.to(p, { yPercent: -115, stagger: 0.008, duration: 0.2, ease: 'power2.in' }, 0);
      box._t = t.set(box, { autoAlpha: 0 });
    };
    const pages = bk ? { book: $('.ag-book', bk), right: $('.pg.r', bk), rows: bk.querySelectorAll('.pg li') } : null;
    const showBook = () => {
      bk._t && bk._t.kill();
      bk._t = gsap.timeline().set(bk, { autoAlpha: 1 })
        .fromTo(pages.book, { y: 90, scale: 0.9, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: 0.75, ease: 'expo.out' }, 0.12)
        .fromTo(pages.right, { rotationY: K.mob ? 0 : -105, transformPerspective: 1800, transformOrigin: '0% 50%' }, { rotationY: 0, duration: 0.9, ease: 'power3.inOut' }, 0.12)
        .fromTo(pages.rows, { x: 24, autoAlpha: 0 }, { x: 0, autoAlpha: 1, stagger: 0.03, duration: 0.4, ease: 'power3.out' }, 0.35);
    };
    const hideBook = () => { bk._t && bk._t.kill(); bk._t = gsap.timeline().to(pages.book, { y: -60, scale: 0.94, autoAlpha: 0, duration: 0.25, ease: 'power2.in' }).set(bk, { autoAlpha: 0 }); };

    /* the page reads the chapter only on a scroll event, while the timeline is still catching up: the counter
       follows the screen actually shown */
    const names = ['Scroll', ...CH.map(c => c.w), ...(bk ? ['Menu'] : []), 'Visit'];
    const count = s => {
      const n = $('.cnt .cl b', pin), t = $('.cnt .nm', pin);
      if (n) n.textContent = String(s + 1).padStart(2, '0');
      if (t) t.textContent = names[s];
      $$('.cnt .dots button', pin).forEach((d, j) => d.classList.toggle('on', j <= s));
    };
    const rows = $$('button', list);
    rows.forEach(b => b.addEventListener('click', () => { const d = $$('.cnt .dots button', pin)[+b.dataset.s]; d && d.click(); }));

    const go = s => {
      const was = mv.state; if (s === was) return;
      mv.state = s; count(s);
      rows.forEach(b => b.classList.toggle('on', +b.dataset.s === s));
      const fwd = s > was, a = dishOf(was), b = dishOf(s), dir = fwd ? 1 : -1;
      /* words */
      if (was === BOOK) hideBook(); else hideText(boxOf(was));
      if (s === BOOK) showBook(); else showText(boxOf(s), 0.2);
      /* the dish: the one leaving swings out to one side and shrinks while the next swings in from the other */
      if (a !== b) dpos.forEach((pos, i) => {
        if (!pos) return;
        const el = $('.d' + i, pin), seen = el.style.visibility !== 'hidden' && el.style.opacity !== '0';
        if (i === a || i === b || seen) gsap.killTweensOf(el); else return;
        if (i === b) {
          if (!seen) gsap.set(el, { autoAlpha: 0, x: K.W * 0.46 * dir, y: 60, rotation: 95 * dir, scale: 0.55 });
          gsap.to(el, { autoAlpha: 1, duration: 0.45, ease: 'power1.out', delay: 0.08 });
          gsap.to(el, { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.95, ease: 'power3.out', delay: 0.08 });
        } else {
          gsap.to(el, { x: -K.W * 0.42 * dir, y: -30, rotation: -80 * dir, scale: 0.5, duration: 0.6, ease: 'power2.in' });
          gsap.to(el, { autoAlpha: 0, duration: 0.3, delay: 0.28, ease: 'none' });
        }
      });
      /* where the dish stands, the colour behind it */
      const p = POS[s];
      if (b >= 0 && a < 0) Object.assign(foc, p); else gsap.to(foc, { x: p.x, y: p.y, s: p.s, duration: 0.8, ease: 'power3.inOut', overwrite: 'auto' });
      const tone = s === 0 ? 0 : s === FINAL || s === BOOK ? 4 : 1 + (s - 1) % 3;
      for (let i = 0; i < 5; i++) gsap.to('.l' + i, { autoAlpha: i === tone ? 1 : 0, duration: 0.7, overwrite: 'auto' });
      gsap.to('.bgs .bt', { autoAlpha: s === BOOK ? 1 : 0, duration: 0.6, overwrite: 'auto' });
      gsap.to('.bgs .bc', { autoAlpha: s === FINAL ? 1 : 0, duration: 0.6, overwrite: 'auto' });
      /* the spices fly out and settle round the new dish */
      gsap.to(orb, { alpha: s === BOOK ? 0 : 1, spin: s * 0.7, duration: 1, ease: 'power2.inOut', overwrite: 'auto' });
      gsap.to(orb, { keyframes: [{ spread: 1.45, duration: 0.4, ease: 'power2.in' }, { spread: 1, duration: 0.7, ease: 'back.out(1.4)' }] });
      gsap.to([badge, ...airs], { autoAlpha: s === BOOK ? 0 : 1, duration: 0.4 });
      gsap.to(list, { autoAlpha: s === FINAL || s === BOOK ? 0 : 1, duration: 0.4 });
      gsap.to(cue, { autoAlpha: s === FINAL ? 0 : 1, duration: 0.4 });
    };

    const labels = [], heat = [];
    const tl = gsap.timeline({ paused: true });
    const HEAT = [[0.12, 'spice'], [0.14, 'ember'], [0.1, 'gold']];
    SCR.forEach((id, s) => {
      const t = s ? 1.1 + (s - 1) * 1.6 : 0;
      labels.push(id); tl.addLabel(id, t);
      heat.push(s === 0 ? [0.14, 'ember'] : s === FINAL ? [0.3, 'ember'] : s === BOOK ? [0.05, 'gold'] : HEAT[(s - 1) % 3]);
    });
    const endAt = tl.labels.end;
    tl.to(drift, { p: 1, duration: endAt + 0.5, ease: 'none' }, 0);
    if (mob0) heat.forEach(h => { h[0] *= 0.5; });
    const at = labels.map(l => tl.labels[l]), bounds = at.slice(1).map((t, i) => (at[i] + t) / 2);
    tl.eventCallback('onUpdate', () => { const t = tl.time(); let i = 0; while (i < bounds.length && t >= bounds[i]) i++; go(i); });

    let on = true;
    new IntersectionObserver(es => { on = es[0].isIntersecting; pin.classList.toggle('off', !on); }, { rootMargin: '120px' }).observe(pin);
    measure();
    gsap.ticker.add(() => { if (on) tick(); });
    const first = dpos[0] ? '.d0 .sp' : null;
    return {
      tl, labels, names, heat,
      imgs: [...$$('.dish img, .ag-book img', pin), ...ING.map(o => o.im), ...srcs], measure,
      preIntro: () => { measure(); if (first) gsap.set(first, { scale: 0.55, rotation: -110, autoAlpha: 0 }); },
      intro: () => {
        measure();
        const it = gsap.timeline();
        if (first) it.to(first, { scale: 1, rotation: 0, autoAlpha: 1, duration: 1.8, ease: 'expo.out' }, 0);
        return it.to(mv, { intro: 1, duration: 2, ease: 'expo.out' }, 0.1);
      }
    };
  }
};
})();

(() => {
const { STAGES, I, B, feature, word, pic, esc1 } = window.SX;
/* ===================== ROSSO: a pasta-board poster (2026-12-31, third pass) =====================
   Each board chapter is one strong colour field: a giant extruded word on top, a painted majolica plate, a big
   olive-wood board low in the frame carrying the property's dishes on plates. Scrolling TURNS the board (the next
   dish comes to the front) while the next colour drips down from the top and the word changes letter by letter.
   Then one dish at a time, big on a plain colour with its name beside, and a dark candle-lit room with a gold close.
   Dishes, names, prices and copy come from the property (SX.feature); herbs, tomato, chilli, garlic, pizza slices,
   the board, the plate painting and the lamps are the design's own. */
const FONT = 'https://fonts.googleapis.com/css2?family=Anton&display=swap';
const BOARD = [
  { bg: '#c6341b', deep: '#a9260f', fg: '#fff5e4', mu: '#ffd9c6', wd: '#fff5e4', x: '#cfae8c', bb: '#fff5e4', bf: '#a9260f' },
  { bg: '#f4c318', deep: '#dfa508', fg: '#16235c', mu: '#3a3a55', wd: '#1a33a8', x: '#0c1a63', bb: '#16235c', bf: '#fff5e4' },
  { bg: '#3f7c22', deep: '#2f6317', fg: '#fff8e6', mu: '#e4f0d2', wd: '#fff8e6', x: '#b9c79a', bb: '#fff8e6', bf: '#27520f' }
];
const SOLO = [
  { bg: '#121c4f', fg: '#fff5e4', mu: '#c3cbf0', bb: '#fff5e4', bf: '#121c4f' },
  { bg: '#552614', fg: '#fff3de', mu: '#eccbb0', bb: '#fff3de', bf: '#552614' }
];
const ROOM = { bg: '#120c08', fg: '#f6e8c9', mu: '#cbb489' };
const vars = c => Object.entries({ cbg: c.bg, cfg: c.fg, cmu: c.mu, cbb: c.bb || c.fg, cbf: c.bf || c.bg, cwd: c.wd || c.fg, cx: c.x || '#000', deep: c.deep || c.bg }).map(([k, v]) => `--${k}:${v}`).join(';');

const CARRIER = /^(pizza|pasta|chicken|mutton|veg|prawn|fish|egg|filter|paneer|mango|lime|butter|gobi|beef|lamb)$/i;
/* the giant word: the whole dish name when it is short, else its telling word */
const big = m => {
  const full = String(m.name || '').trim();
  if (full.length <= 11) return full;
  const n = full.split(/\s+with\s+|\s*[(,\u2013-]\s+|\s*\(/i)[0] || full; // "… with house gravy" is not the dish's name
  if (n.length <= 11) return n;
  const ws = n.split(/\s+/), last = ws[ws.length - 1];
  if (CARRIER.test(ws[0]) && last.length >= 4 && last.length <= 11 && !/^(masala|rice|curry|roast|gravy)$/i.test(last)) return last;
  return word(n);
};
const parts = desc => {
  const out = String(desc || '').split(/[.!?;]/)[0].split(/\s*,\s*|\s+(?:and|with|&)\s+/i)
    .map(p => p.trim().replace(/^(?:and|with|in)\s+/i, '').replace(/^(?:an?|the)\s+/i, '').replace(/^(?:handful|pinch|dash|drizzle|lots?|plenty)\s+of\s+/i, ''))
    .filter(p => p.length > 2 && p.length <= 22 && p.split(/\s+/).length <= 3);
  return out.length < 2 ? [] : out.slice(0, 4);
};
const isPizza = m => !!m && /pizz/i.test(m.name + ' ' + m.section);
const hm = t => { const m = String(t || '').match(/^(\d{1,2}):(\d\d)/); if (!m) return ''; const h = +m[1]; return ((h + 11) % 12 + 1) + (m[2] !== '00' ? ':' + m[2] : '') + (h < 12 ? ' am' : ' pm'); };

/* what the scene shows: the board's dishes, the big ones after it, and the closing one */
const plan = D => {
  const all = feature(D, 6), withPhoto = all.filter(m => m.ok);
  const dishes = (withPhoto.length ? withPhoto : all.slice(0, 3)).slice(0, 5);
  const board = dishes.slice(0, Math.min(3, dishes.length));           // hero, then one turn each
  const solo = dishes.length >= 5 ? [dishes[3], dishes[4]] : dishes.length === 4 ? [dishes[3], dishes[0]] : dishes.slice(0, Math.min(2, dishes.length));
  return { dishes, board, solo, last: dishes[0] };
};

/* the board carries each dish once; with only one or two dishes they are set out twice so the board is not bare */
const onBoard = dishes => dishes.length >= 3 ? dishes : [...dishes, ...dishes];

const face = (m, lazy) => m.ok ? pic(m, 'plate') : `<div class="ro-med"><b>${esc1(big(m))}</b></div>`;
const plate = (m, cls) => `<div class="ro-pl${m.cut ? ' cut' : ''}${cls ? ' ' + cls : ''}"><i class="ro-sh" aria-hidden="true"></i><div class="ro-face"><div class="ro-turn">${face(m)}</div></div></div>`;

/* melted colour running down: the leading edge of a colour field, and the little run of a darker tone at its top */
const drip = (cls, seed, deep) => {
  let x = 1000, d = 'M0 0H1000V24', s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  while (x > 40) {
    const gap = 18 + r() * 60, w = 22 + r() * 36, h = 40 + r() * r() * (deep || 150);
    x -= gap; if (x - w < 0) break;
    d += `L${(x + 12).toFixed(0)} 24Q${x.toFixed(0)} 26 ${x.toFixed(0)} 40V${h.toFixed(0)}C${x.toFixed(0)} ${(h + w * .9).toFixed(0)} ${(x - w).toFixed(0)} ${(h + w * .9).toFixed(0)} ${(x - w).toFixed(0)} ${h.toFixed(0)}V40Q${(x - w).toFixed(0)} 26 ${(x - w - 12).toFixed(0)} 24`;
    x -= w + 12;
  }
  return `<svg class="${cls}" viewBox="0 0 1000 220" preserveAspectRatio="none" aria-hidden="true"><path d="${d}L0 24Z"/></svg>`;
};
/* the painted plate behind the board */
const majolica = () => {
  let s = '<svg class="ro-maj" viewBox="-100 -100 200 200" aria-hidden="true"><circle r="99" fill="#fbf6ea"/><circle r="92" fill="none" stroke="#1d3799" stroke-width="5"/><circle r="84" fill="none" stroke="#1d3799" stroke-width="1.5"/>';
  for (let i = 0; i < 24; i++) s += `<path d="M0-80C9-70 8-52 0-42C-8-52-9-70 0-80Z" fill="#1d3799" transform="rotate(${i * 15})"/><circle cy="-66" r="2.2" fill="#fbf6ea" transform="rotate(${i * 15})"/>`;
  for (let i = 0; i < 24; i++) s += `<circle cy="-74" r="3" fill="#2b50c4" transform="rotate(${i * 15 + 7.5})"/>`;
  s += '<circle r="38" fill="#fbf6ea" stroke="#1d3799" stroke-width="4"/>';
  for (let i = 0; i < 8; i++) s += `<path d="M0-34C11-24 8-10 0 0C-8-10-11-24 0-34Z" fill="#2b50c4" transform="rotate(${i * 45})"/>`;
  return s + '<circle r="9" fill="#f2b21c"/></svg>';
};

/* flying ingredients, per board chapter: [picture, desktop x, y, size, turn, phone x, y, size] (x, y: shares of the screen) */
const FLY = [
  [['tom1', .085, .27, .15, -14, .08, .235, .24], ['mint1', .9, .2, .065, 34, .91, .215, .13], ['chilli1', .91, .45, .13, -28, .93, .31, .2], ['garlic', .17, .43, .07, 12, null]],
  [['mint2', .08, .3, .085, -40, .08, .23, .15], ['garlic', .91, .25, .095, 18, .92, .22, .17], ['tom1', .9, .48, .13, 24, .93, .31, .2], ['mint1', .185, .45, .05, 60, null]],
  [['chilli2', .09, .28, .15, 22, .1, .235, .25], ['tom1', .915, .24, .12, 10, .92, .215, .2], ['mint1', .9, .5, .06, -50, .93, .315, .11], ['mint2', .17, .44, .05, -20, null]]
];
const PIZZA = [['slice1', .9, .43, .11, -20, .93, .31, .18], ['mint1', .09, .29, .075, -40, .08, .23, .14], ['tom1', .91, .22, .12, 16, .92, .215, .2], ['mint2', .17, .45, .05, 30, null]];

STAGES.rosso = {
  html: (D, K) => {
    const P = plan(D), secs = (D.menu || []).filter(s => s.items.length).map(s => s.name);
    const many = String(D.name).trim().split(/\s+/);
    let lines = [String(D.name).trim()];
    if (many.length > 1 && D.name.length > 12) { // a long name stands on two lines, as evenly as its words allow
      let best = 1, gap = 1e9;
      for (let i = 1; i < many.length; i++) { const g = Math.abs(many.slice(0, i).join(' ').length - many.slice(i).join(' ').length); if (g < gap) { gap = g; best = i; } }
      lines = [many.slice(0, best).join(' '), many.slice(best).join(' ')];
    }
    const hours = hm(D.opens_at) && hm(D.closes_at) ? `${hm(D.opens_at)} – ${hm(D.closes_at)}` : secs.slice(0, 3).join(' · ');
    const ctas = () => `<div class="ro-ctas">${B('#tables', 'Book a table')}${B('#menu', 'See the menu', 'ghost')}</div>`;
    const px = (m, i) => `<div class="ro-px p${i}" data-sc style="${vars(BOARD[i])}"><span class="ro-price">${m.price != null ? K.inr(m.price) : ''}</span><span class="ro-pxn">${esc1(m.name)}</span>${parts(m.desc).length ? `<ul>${parts(m.desc).map(t => `<li>${esc1(t)}</li>`).join('')}</ul>` : ''}</div>`;
    const kick = (i, t) => `<p class="ro-k fade"><b>${String(i + 1).padStart(2, '0')}</b><i></i><span>${esc1(t)}</span></p>`;
    const mrow = m => `<p class="ro-mrow fade"><b>${m.price != null ? K.inr(m.price) : ''}</b><span>${esc1(m.name)}</span></p>`;
    const chapter = (m, i) => `<div class="cp ro-txt c${i}" style="${vars(BOARD[i])}">${kick(i, m.section || 'The menu')}
      <h2 class="ro-h${(m.desc || '').length > 34 ? ' long' : ''}">${esc1(m.desc || 'Made fresh to order')}</h2>
      ${mrow(m)}${ctas()}
      <p class="ro-cap">${m.veg ? 'Vegetarian' : 'Non-vegetarian'} · ${m.desc ? 'Cooked to order' : 'On today\'s menu'}</p></div>`;
    const solo = (m, n) => {
      const i = P.board.length + n, total = P.board.length + P.solo.length;
      return `<section class="ro-solo v${n}${m.cut ? ' cut' : ''}" data-sc style="${vars(SOLO[n])}">
        <b class="ro-out" aria-hidden="true">${esc1(big(m))}</b>
        ${I(n ? 'mint1.webp' : 'garlic.webp', 'ro-f1')}${I(n ? 'garlic.webp' : 'tom1.webp', 'ro-f2')}
        <div class="ro-big">${plate(m)}</div>
        <div class="ro-side"><p class="ro-k"><b>${String(i + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}</b><i></i><span>${esc1(m.section || '')}</span></p>
          <b class="ro-hd">${esc1(big(m))}</b><h3 class="ro-sub">${esc1(m.name)}</h3>${m.desc ? `<p class="ro-p">${esc1(m.desc)}</p>` : ''}
          <div class="ro-row">${m.price != null ? `<span class="ro-price">${K.inr(m.price)}</span>` : ''}${B('#tables', 'Book a table')}${B('#menu', 'See the menu', 'ghost')}</div></div></section>`;
    };
    const line = D.headline || 'Your table is waiting';
    const room = P.last ? `<section class="ro-room" data-sc style="${vars(ROOM)}"><div class="ro-lamps" aria-hidden="true"></div>
        <svg class="ro-wave" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 70C160 10 300 10 460 62S760 116 1000 40"/><path d="M0 48C190 110 340 104 500 58S800 6 1000 76"/></svg>
        <div class="ro-big">${plate(P.last)}</div>
        <div class="cend ro-end" data-end><p class="k"><svg viewBox="0 0 24 32" aria-hidden="true"><path d="M5 1v9M1 1v7a4 4 0 008 0V1M5 12v19M19 1c-3 2-5 7-5 12 0 3 2 4 4 4v14M19 1v30"/></svg><span>${esc1(D.name)}</span></p><h2 class="en">${esc1(line)}</h2>${D.tagline ? `<p class="el">${esc1(D.tagline)}</p>` : ''}<div class="ctas">${B('#tables', 'Reserve a table')}${B('#menu', 'See the menu', 'ghost')}</div></div></section>` : '';
    return `<link rel="stylesheet" href="${FONT}">
  <div class="ro-field f0" style="${vars(BOARD[0])}" aria-hidden="true">${drip('ro-top', 7, 40)}</div>
  ${P.board.slice(1).map((m, i) => `<div class="ro-field f${i + 1}" data-sc style="${vars(BOARD[i + 1])}" aria-hidden="true">${drip('ro-top', 31 + i * 9, 40)}${drip('ro-lead', 97 + i * 13)}</div>`).join('')}
  <div class="ro-stage">
    ${majolica()}
    <div class="ro-words" aria-hidden="true">${P.board.slice(1).map((m, i) => `<b class="ro-w w${i + 1}" data-sc style="${vars(BOARD[i + 1])}">${[...big(m)].map(c => `<i>${c === ' ' ? '&nbsp;' : esc1(c)}</i>`).join('')}</b>`).join('')}</div>
    <div class="ro-board" aria-hidden="true"><i class="ro-bsh"></i><i class="ro-edge"></i><div class="ro-top2"><canvas width="900" height="900"></canvas></div></div>
    ${P.dishes.length < 3 ? '<i class="ro-bowl b0" aria-hidden="true"></i><i class="ro-bowl b1" aria-hidden="true"></i>' : ''}
    ${onBoard(P.dishes).map(m => plate(m, 'ro-on')).join('')}
    ${P.board.map((m, i) => `<div class="ro-fly y${i}" data-sc data-n="${i}" aria-hidden="true">${(isPizza(m) ? PIZZA : FLY[i]).map(f => `<i data-f="${f.slice(1).join(',')}">${I(f[0] + '.webp')}</i>`).join('')}</div>`).join('')}
  </div>
  <div class="cz"><div class="c0 ro-txt" style="${vars(BOARD[0])}">
    <h1 class="split ro-name" aria-label="${esc1(D.name)}">${lines.map(esc1).join('<br>')}</h1>
    <div class="ro-c0">${kick(0, hours || 'Welcome')}
      <h2 class="ro-h fade${String(D.headline || D.tagline || '').length > 34 ? ' long' : ''}">${esc1(D.headline || D.tagline || 'Come hungry, stay a while.')}</h2>
      <p class="ro-p fade">${esc1(D.about || secs.slice(0, 4).join(' · '))}</p>${P.board[0] ? mrow(P.board[0]).replace('ro-mrow fade', 'ro-mrow fade') : ''}<div class="fade">${ctas()}</div></div></div></div>
  ${P.board.map((m, i) => (i ? chapter(m, i) : '') + px(m, i)).join('')}
  ${P.solo.map(solo).join('')}
  ${room}`;
  },

  init(K) {
    const { pin, $, $$ } = K;
    const P = plan(K.D), list = onBoard(P.dishes), N = list.length;
    const stage = $('.ro-stage', pin), plates = $$('.ro-on', pin), board = $('.ro-board', pin), top2 = $('.ro-top2', pin), canvas = $('canvas', top2);
    const maj = $('.ro-maj', pin), bowls = $$('.ro-bowl', pin), h1 = $('.ro-name', pin), c0 = $('.ro-c0', pin);
    const words = [h1, ...$$('.ro-w', pin)], fields = $$('.ro-field', pin), txt = [c0, ...$$('.cp.ro-txt', pin)], pxs = $$('.ro-px', pin), flies = $$('.ro-fly', pin);
    const solos = $$('.ro-solo', pin), room = $('.ro-room', pin), end = $('.cend', pin);
    const NB = P.board.length;

    /* ---------- the olive-wood board, painted once ---------- */
    {
      const g = canvas.getContext('2d'), S = 900, C = S / 2;
      let seed = 41; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      g.beginPath(); g.arc(C, C, C, 0, 7); g.clip();
      g.fillStyle = '#b9661f'; g.fillRect(0, 0, S, S);
      const tones = ['#d98a34', '#8f4312', '#e8a550', '#6d2f0b', '#c97a2a', '#a4521a', '#f0b766'];
      for (let i = 0; i < 90; i++) {
        const y = r() * S, a = 14 + r() * 44, ph = r() * 7, f = .006 + r() * .008;
        g.beginPath();
        for (let x = -20; x <= S + 20; x += 18) { const yy = y + Math.sin(x * f + ph) * a + Math.sin(x * f * 2.7 + ph * 2) * a * .3 + (x - C) * (y - C) / S * .24; x < 0 ? g.moveTo(x, yy) : g.lineTo(x, yy); }
        g.strokeStyle = tones[r() * tones.length | 0]; g.lineWidth = 1 + r() * r() * 20; g.globalAlpha = .26 + r() * .46; g.stroke();
      }
      for (let k = 0; k < 4; k++) {
        const x = 120 + r() * 660, y = 120 + r() * 660, rx = 16 + r() * 34;
        for (let j = 5; j > 0; j--) { g.beginPath(); g.ellipse(x, y, rx * j / 2.2, rx * j / 6, .2, 0, 7); g.strokeStyle = '#5a2507'; g.lineWidth = 3; g.globalAlpha = .18 + .06 * (5 - j); g.stroke(); }
      }
      g.globalAlpha = 1;
      const v = g.createRadialGradient(C, C, S * .24, C, C, C);
      v.addColorStop(0, 'rgba(255,190,110,.16)'); v.addColorStop(.78, 'rgba(60,20,0,0)'); v.addColorStop(1, 'rgba(60,20,0,.42)');
      g.fillStyle = v; g.fillRect(0, 0, S, S);
      g.beginPath(); g.arc(C, C, C - 22, 0, 7); g.strokeStyle = 'rgba(70,24,4,.35)'; g.lineWidth = 5; g.stroke();
    }

    /* ---------- sizes ---------- */
    const G = { cx: 0, py: 0, by: 0, bh: 0, p: 300 };
    const S = { pos: 0, spin: 0, drop: 0 }; // pos: which dish is at the front; spin and drop: the entrance
    const lerp = (a, t) => { for (let i = 1; i < t.length; i++) if (a <= t[i][0]) { const [a0, v0] = t[i - 1], [a1, v1] = t[i]; return v0 + (v1 - v0) * (a - a0) / (a1 - a0 || 1); } return t[t.length - 1][1]; };
    const ANG = N > 4 ? [[0, 0], [1, 76], [2, 140], [N / 2, 180]] : N === 4 ? [[0, 0], [1, 80], [2, 180]] : [[0, 0], [1, 92], [N / 2, 180]];
    const last = [];
    const orbit = () => {
      const pos = S.pos - S.spin;
      for (let i = 0; i < plates.length; i++) {
        let rel = ((i - pos) % N + N * 1.5) % N - N / 2;
        const th = Math.sign(rel) * lerp(Math.abs(rel), ANG), a = Math.abs(th), rad = th * Math.PI / 180;
        const s = lerp(a, [[0, 1], [76, .5], [140, .36], [180, .3]]);
        const x = G.cx + G.rx * Math.sin(rad), y = G.by + G.bh * (-.22 + .42 * Math.cos(rad)) - Math.sin(rad) * Math.sin(rad) * G.lift;
        const el = plates[i], z = 20 + Math.round(Math.cos(rad) * 9);
        el.style.transform = `translate3d(${x.toFixed(1)}px,${(y - S.drop * (60 + i * 30)).toFixed(1)}px,0) scale(${(s * (1 + S.drop * .25)).toFixed(3)})`;
        if (el._z !== z) { el.style.zIndex = z; el._z = z; el.classList.toggle('front', z > 27); }
        (el._t || (el._t = el.querySelector('.ro-turn'))).style.transform = `rotate(${(th * .35).toFixed(1)}deg)`;
      }
      canvas.style.transform = `rotate(${(pos * 76).toFixed(2)}deg)`;
    };
    const fit = (el, w, h) => K.fitWord(el, w, h);
    const flyAt = () => {
      const W = K.W, H = K.H, mob = K.mob;
      $$('.ro-fly i', pin).forEach(i => {
        const f = i.dataset.f.split(',');
        const d = mob ? f.slice(4) : f.slice(0, 3);
        if (mob && (!f[4] || f[4] === 'null' || W > 600 && +f[6] > .3)) { i.style.display = 'none'; return; }
        i.style.display = '';
        const w = +d[2] * (mob ? W : Math.min(W, H * 1.6));
        const wd = words[+i.parentNode.dataset.n], wl = wd.offsetLeft, wr = wl + wd.offsetWidth, wt = wd.offsetTop, wb = wt + wd.offsetHeight;
        let x = +d[0] * W, y = +d[1] * H;
        if (y - w * .4 < wb && y + w * .4 > wt) { // level with the word: stand beside it, or just under it where there is no room beside
          const beside = x < W / 2 ? wl - w * .5 : wr + w * .5;
          if (beside > w * .4 && beside < W - w * .4) x = x < W / 2 ? Math.min(x, beside) : Math.max(x, beside);
          else y = wb + w * .52;
        }
        i.style.width = w + 'px'; i.style.left = (x - w / 2) + 'px'; i.style.top = (y - w / 2) + 'px';
        i.style.rotate = f[3] + 'deg';
      });
    };
    let laid = '';
    const layout = () => {
      const key = [K.W, K.H, document.fonts ? document.fonts.status + document.fonts.check('100px Anton') : ''].join();
      if (key === laid) { orbit(); return; }
      laid = key;
      const W = K.W, H = K.H, mob = K.mob, tab = mob && W > 600, short = mob && H < 700;
      const nav = mob ? 66 : 78, pad = parseFloat(getComputedStyle(pin).getPropertyValue('--pad')) || Math.min(80, Math.max(18, W * .05));
      /* the text column first: on phones its height decides how much room the board has */
      const col = mob ? W - (tab ? 80 : 36) : Math.round(Math.min(300, Math.max(224, W * .175)));
      pin.style.setProperty('--col', col + 'px');
      let p, py, textTop = H;
      if (mob) {
        for (const e of txt) textTop = Math.min(textTop, H - (tab ? 40 : short ? 14 : 22) - e.offsetHeight);
        const wordRoom = H * (short ? .11 : tab ? .15 : .14);
        p = Math.min(W * (tab ? .72 : .82), (textTop - nav - wordRoom * .72) / .84);
        py = textTop - p * .41 - (short ? 4 : 14);
      } else {
        p = Math.min(W * .35, H * .62);
        py = H - p * .41 - Math.max(58, H * .085);
      }
      const bw = p * (mob ? 2.05 : 1.8), bh = bw * (mob ? .2 : .19);
      Object.assign(G, { p, py, bh, cx: mob ? W / 2 : W * .535, rx: p * (mob ? .66 : .61), lift: bh * (mob ? .12 : .3) });
      G.by = py - bh * .2;
      if (!mob) pin.style.setProperty('--col', Math.round(Math.min(col, Math.max(190, G.cx - bw / 2 - pad - 4))) + 'px'); // words stop where the board starts
      pin.style.setProperty('--p', p + 'px');
      board.style.cssText = `left:${G.cx - bw / 2}px;top:${G.by - bh}px;width:${bw}px;height:${bh * 2}px`;
      top2.style.cssText = `width:${bw}px;height:${bw}px;transform:translateY(${(bh * 2 - bw) / 2}px) scaleY(${(bh * 2 / bw).toFixed(4)})`;
      const md = p * (mob ? .78 : .78);
      maj.style.cssText = `left:${G.cx - md / 2}px;top:${G.by - bh - md * .5}px;width:${md}px;height:${md}px`;
      bowls.forEach((b, i) => { const s = p * .24; b.style.cssText = `left:${G.cx + (i ? 1 : -1) * p * .6 - s / 2}px;top:${G.by - bh * .62 - s * .4}px;width:${s}px;height:${s * .72}px`; });
      /* the giant words sit between the nav and the front plate */
      const plateTop = py - p * .41;
      const wMax = mob ? W - (tab ? 60 : 20) : Math.min(W * .72, W - pad * 2);
      const over = plateTop - nav;
      const hMax = mob ? Math.min(H * (tab ? .19 : .17), over * .82) : Math.min(H * .3, over * .96);
      for (const w of words) {
        const two = w.querySelector('br');
        fit(w, wMax, two ? hMax * .6 : hMax);
        const hh = w.offsetHeight;
        w.style.top = Math.round(Math.max(nav + (mob ? 2 : 4), mob ? nav + Math.max(0, (G.by - bh - nav - hh) * .42) : nav + Math.max(0, (plateTop - nav - hh) * .4))) + 'px';
        w.style.left = Math.round((mob ? W / 2 : G.cx) - w.offsetWidth / 2) + 'px';
      }
      /* one big dish at a time: the plate on one side, its name on the other (phones: above and below) */
      const place = (sec, side, share) => {
        const bigEl = sec.querySelector('.ro-big'); if (!bigEl) return;
        let s, x, y;
        if (mob) {
          const t = H - (tab ? 40 : short ? 14 : 22) - side.offsetHeight;
          s = Math.max(180, Math.min(W * (tab ? .8 : .94), t - nav - (short ? 10 : 30)));
          x = W / 2 - s / 2; y = nav + Math.max(4, (t - nav - s) / 2);
        } else {
          s = Math.min(W * share, (H - nav) * .9);
          x = Math.min(-s * .035, W * .02); y = nav + (H - nav - s) / 2;
          if (sec === room) { x = W - s - Math.min(pad, W * .04); }
        }
        bigEl.style.cssText = `left:${x}px;top:${y}px;width:${s}px;height:${s}px`;
        return { s, x, y };
      };
      solos.forEach(sec => {
        const side = sec.querySelector('.ro-side'), hd = sec.querySelector('.ro-hd');
        side.style.left = ''; side.style.top = '';
        if (!mob) {
          const sw = Math.min(W * .48, (H - nav) * .9);
          const left = Math.round(Math.max(sw * .97 + 40, W * .56));
          side.style.left = left + 'px'; side.style.width = (W - left - pad) + 'px';
          fit(hd, W - left - pad - 8, H * .2);
          side.style.top = Math.round(nav + Math.max(8, (H - nav - side.offsetHeight) / 2)) + 'px';
        } else { side.style.width = ''; fit(hd, col * .96, Math.min(H * (short ? .085 : .11), tab ? 150 : 100)); }
        const g = place(sec, side, .48); if (!g) return;
        fit(sec.querySelector('.ro-out'), W * 1.02, H * .42);
        const f1 = sec.querySelector('.ro-f1'), f2 = sec.querySelector('.ro-f2');
        const a = g.s * (mob ? .2 : .17);
        f1.style.cssText = `width:${a}px;left:${g.x + g.s * (mob ? .8 : .83)}px;top:${g.y + g.s * (mob ? -.02 : .01)}px`;
        f2.style.cssText = `width:${a * 1.15}px;left:${mob ? -a * .3 : g.x + g.s * .8}px;top:${g.y + g.s * (mob ? .82 : .84)}px`;
      });
      if (room) {
        end.style.cssText = '';
        if (!mob) { end.style.left = pad + 'px'; end.style.width = Math.round(Math.min(W * .46, W - Math.min(W * .48, (H - nav) * .9) - pad * 2)) + 'px'; end.style.top = Math.round(nav + Math.max(0, (H - nav - 40 - end.offsetHeight) / 2)) + 'px'; }
        place(room, end, .48);
      }
      flyAt(); orbit();
    };
    layout();
    document.fonts && document.fonts.load('100px Anton').then(layout, () => 0);

    /* ---------- a little life: the front plate turns to and fro while a chapter holds ---------- */
    const idle = plates.map(e => gsap.fromTo($('.ro-face > .ro-turn', e).firstElementChild, { rotation: -3 }, { rotation: 3, duration: 3.2, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true }));
    let shown = 0, off_ = false;
    const run = d => { shown = d; idle.forEach((t, i) => t.paused(off_ || i !== d)); };
    /* once the scene has scrolled away it stops being painted, so the page below scrolls as lightly as any page */
    new IntersectionObserver(([e]) => { off_ = !e.isIntersecting; pin.classList.toggle('ro-off', off_); run(shown); }).observe(pin);

    /* ---------- the scrubbed timeline ---------- */
    const chars = w => w === h1 ? $$('.w', w) : $$('i', w);
    /* the tabs take each chapter's ink (set as plain styles: a tween of a custom property reverts to nothing) */
    const inks = [BOARD[0]];
    const ink = c => { pin.style.setProperty('--cntb', c.fg); pin.style.setProperty('--cntc', c.mu); pin.style.setProperty('--shc', c.bg); };
    gsap.set(pin, { backgroundColor: BOARD[0].bg });
    ink(BOARD[0]);
    fields.slice(1).forEach(f => gsap.set(f, { autoAlpha: 1, yPercent: -124 }));
    gsap.set([...words.slice(1), ...txt.slice(1), ...pxs.slice(1), ...flies.slice(1)], { autoAlpha: 0 });
    gsap.set([...solos, room].filter(Boolean), { autoAlpha: 0 });
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    const labels = ['hero'], names = ['Scroll'], heat = [[0, 'flour']], who = [0];
    tl.addLabel('hero', 0);
    let T = .3;
    const off = () => K.mob ? K.W : K.W * .4;
    for (let k = 1; k < NB; k++) { // the board turns; the next colour runs down; the word changes letter by letter
      const a = k - 1;
      tl.fromTo(fields[k], { yPercent: -124 }, { yPercent: 0, duration: .66, ease: 'power2.inOut', immediateRender: false }, T)
        .to(S, { pos: k, duration: .74, ease: 'power3.inOut' }, T + .02)
        .to(chars(words[a]), { yPercent: -70, rotation: -8, autoAlpha: 0, duration: .22, stagger: .016, ease: 'power2.in' }, T)
        .set(words[a], { autoAlpha: 0 }, T + .4)
        .set(words[k], { autoAlpha: 1 }, T + .3)
        .fromTo(chars(words[k]), { yPercent: 120, rotation: 10, autoAlpha: 0 }, { yPercent: 0, rotation: 0, autoAlpha: 1, duration: .32, stagger: .028, ease: 'back.out(1.5)', immediateRender: false }, T + .34)
        .to(txt[a], { x: () => -off(), duration: .24, ease: 'power2.in' }, T).set(txt[a], { autoAlpha: 0 }, T + .24)
        .set(txt[k], { autoAlpha: 1 }, T + .34)
        .fromTo(txt[k], { x: () => -off() }, { x: 0, duration: .36, ease: 'power3.out', immediateRender: false }, T + .34)
        .to(pxs[a], { y: 40, autoAlpha: 0, duration: .18, ease: 'power2.in' }, T)
        .fromTo(pxs[k], { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .28, ease: 'power3.out', immediateRender: false }, T + .46)
        .to($$('i', flies[a]), { x: (i) => (i % 2 ? 1 : -1) * 180, y: -160, rotation: 90, duration: .34, ease: 'power2.in' }, T)
        .to(flies[a], { autoAlpha: 0, duration: .12 }, T + .24)
        .set(flies[k], { autoAlpha: 1 }, T + .3)
        .fromTo($$('i', flies[k]), { x: (i) => (i % 2 ? 1 : -1) * 240, y: -220, rotation: -140, scale: .5 }, { x: 0, y: 0, rotation: 0, scale: 1, duration: .5, stagger: .035, ease: 'back.out(1.4)', immediateRender: false }, T + .32)
      inks.push(BOARD[k]);
      const id = 'c' + k;
      tl.addLabel(id, T + .92);
      labels.push(id); names.push(big(P.board[k]).slice(0, 14)); heat.push([0, 'flour']); who.push(k);
      T += 1.3;
    }
    let under = stage;
    solos.forEach((sec, n) => { // one dish big: the next colour pushes up from below
      const bigEl = $('.ro-big', sec), side = $('.ro-side', sec), prev = n ? solos[n - 1] : null;
      tl.set(sec, { autoAlpha: 1 }, T)
        .fromTo(sec, { yPercent: 100 }, { yPercent: 0, duration: .62, ease: 'power3.inOut', immediateRender: false }, T)
        .fromTo(bigEl, { rotation: -70, scale: .72 }, { rotation: 0, scale: 1, duration: .78, ease: 'power3.out', immediateRender: false }, T + .16)
        .fromTo(side.children, { y: 56 }, { y: 0, duration: .46, stagger: .045, ease: 'power3.out', immediateRender: false }, T + .34);
      if (prev) tl.to(prev, { yPercent: -28, duration: .62, ease: 'power3.inOut' }, T).set(prev, { autoAlpha: 0 }, T + .62);
      inks.push(SOLO[n]);
      const id = 's' + n;
      tl.addLabel(id, T + .92);
      labels.push(id); names.push(big(P.solo[n]).slice(0, 14)); heat.push([0, 'flour']); who.push(0);
      under = sec; T += 1.3;
    });
    if (room) { // the close: lights down, the favourite on the table, the words arrive in gold
      const bigEl = $('.ro-big', room);
      const en = $('.en', end);
      en.innerHTML = en.textContent.split(/\s+/).map(w => `<span class="ro-wd">${[...w].map(c => `<i>${esc1(c)}</i>`).join('')}</span>`).join(' ');
      tl.set(room, { autoAlpha: 1 }, T)
        .fromTo(room, { yPercent: 100 }, { yPercent: 0, duration: .62, ease: 'power3.inOut', immediateRender: false }, T)
        .fromTo(bigEl, { rotation: 60, scale: .7 }, { rotation: 0, scale: 1, duration: .85, ease: 'power3.out', immediateRender: false }, T + .18)
        .set(end, { autoAlpha: 1 }, T + .2)
        .fromTo($$('.ro-wd i', end), { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: .24, stagger: { amount: .38 }, ease: 'power2.out', immediateRender: false }, T + .42)
        .fromTo($$('.k, .el, .ctas', end), { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: .34, stagger: .09, ease: 'power3.out', immediateRender: false }, T + .5)
        .fromTo($('.ro-wave', room), { scaleX: 0 }, { scaleX: 1, duration: .8, ease: 'power3.out', immediateRender: false }, T + .3);
      if (under !== stage) tl.to(under, { yPercent: -28, duration: .62, ease: 'power3.inOut' }, T).set(under, { autoAlpha: 0 }, T + .62);
      inks.push(ROOM);
      tl.addLabel('end', T + 1.1).to({}, { duration: .5 }, T + 1.1);
      labels.push('end'); names.push('Visit'); heat.push([1.1, 'gold']); who.push(0);
    }
    tl.eventCallback('onUpdate', () => { if (last[0] !== S.pos || last[1] !== S.spin) { last[0] = S.pos; last[1] = S.spin; orbit(); } });

    const tabs = () => $$('.cnt .dots button', pin).forEach((b, j) => b.dataset.n = j ? (j === labels.length - 1 ? 'Visit' : names[j]) : big(P.board[0]).slice(0, 14));
    return {
      tl, labels, names, heat,
      measure: layout,
      onChapter: i => {
        run(who[i] || 0);
        ink(inks[i] || BOARD[0]);
        tabs();
      },
      preIntro: () => {
        S.spin = 2.2; S.drop = 1; orbit();
        gsap.set(board, { scale: .6, autoAlpha: 0 });
        gsap.set(maj, { scale: .3, rotation: -120, autoAlpha: 0 });
        gsap.set(plates, { autoAlpha: 0 });
        gsap.set($$('i', flies[0]), { scale: 0, rotation: -160 });
      },
      intro: () => gsap.timeline()
        .add(() => { tabs(); const b = $('.cnt .dots button', pin); b && b.classList.add('on'); }, 0)
        .to(board, { scale: 1, autoAlpha: 1, duration: 1.2, ease: 'expo.out' }, 0)
        .to(maj, { scale: 1, rotation: 0, autoAlpha: 1, duration: 1.4, ease: 'expo.out' }, .1)
        .to(plates, { autoAlpha: 1, duration: .4, stagger: .08 }, .15)
        .to(S, { spin: 0, drop: 0, duration: 1.7, ease: 'expo.out', onUpdate: orbit }, .15)
        .to($$('i', flies[0]), { scale: 1, rotation: 0, duration: 1.1, stagger: .09, ease: 'back.out(1.7)' }, .5)
    };
  }
};
})();

(() => {
const { STAGES, I, B, feature, pic, closer, esc1 } = window.SX;
/* ===================== CURRENT: the near-black counter (reference v7) =====================
   Thin spaced caps, one tab per dish centred under the nav, the dish big in the middle of a black room.
   The dish keeps one place (right column; top on phones) and the serif name block ("The ...", a short line, the
   price, a stepper and "Add to order") keeps the other, so no frame is a lone plate. The next dish arrives as a
   vessel (stone bowl, bamboo steamer, iron pan), fills from the middle and fire flares behind it while its name
   comes in. The ending keeps the last dish beside the closer.
   Dishes and words are the property's own (SX.feature); the vessels, fire and steam are the design's.
   The fire and steam plates are black-backed JPGs turned into transparent canvases once, so nothing is blended. */

/* the dishes of the scene: up to three with a photo (the first is kept even without one, so there is always a vessel) */
const plan = K => feature(K.D, 3).filter((m, i) => !i || m.ok);
const VES = ['stone', 'steam', 'pan'];

/* ---------- the vessels, drawn once each: viewBox 1000 x 860, the well is at (500,352) r 432 x 292 ---------- */
const BODY = 'M18,350C30,590 196,832 500,836C804,832 970,590 982,350Z';
const defs = `<svg class="cu-defs" width="0" height="0" aria-hidden="true"><defs>
<radialGradient id="cuSh"><stop offset="0" stop-color="#000" stop-opacity=".85"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<linearGradient id="cuStone" x1="0" x2="1"><stop offset="0" stop-color="#121110"/><stop offset=".22" stop-color="#4b4740"/><stop offset=".55" stop-color="#242220"/><stop offset="1" stop-color="#0c0b0a"/></linearGradient>
<linearGradient id="cuStoneRim" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#6b665d"/><stop offset=".45" stop-color="#302d29"/><stop offset="1" stop-color="#4a463f"/></linearGradient>
<linearGradient id="cuWood" x1="0" x2="1"><stop offset="0" stop-color="#5c3b1c"/><stop offset=".24" stop-color="#c1945c"/><stop offset=".6" stop-color="#97683a"/><stop offset="1" stop-color="#4a2e15"/></linearGradient>
<linearGradient id="cuWoodRim" x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stop-color="#e0bd87"/><stop offset=".5" stop-color="#a97a46"/><stop offset="1" stop-color="#d0a46b"/></linearGradient>
<linearGradient id="cuIron" x1="0" x2="1"><stop offset="0" stop-color="#0b0b0b"/><stop offset=".25" stop-color="#38352f"/><stop offset="1" stop-color="#080807"/></linearGradient>
<linearGradient id="cuIronRim" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#8d867a"/><stop offset=".45" stop-color="#2c2925"/><stop offset="1" stop-color="#5d574e"/></linearGradient>
<radialGradient id="cuWell" cx=".5" cy=".62" r=".62"><stop offset="0" stop-color="#2a2721"/><stop offset=".72" stop-color="#151310"/><stop offset="1" stop-color="#070605"/></radialGradient>
<radialGradient id="cuPaper" cx=".5" cy=".58" r=".62"><stop offset="0" stop-color="#e6dbc3"/><stop offset=".7" stop-color="#c9ba9b"/><stop offset="1" stop-color="#6f5f43"/></radialGradient>
<pattern id="cuSpk" width="131" height="113" patternUnits="userSpaceOnUse" patternTransform="rotate(23)"><circle cx="9" cy="14" r="2.4" fill="#cfc6b4" opacity=".26"/><circle cx="47" cy="7" r="1.4" fill="#000" opacity=".55"/><circle cx="31" cy="49" r="3.1" fill="#000" opacity=".32"/><circle cx="88" cy="31" r="1.7" fill="#e8dfcc" opacity=".2"/><circle cx="113" cy="66" r="2.6" fill="#000" opacity=".4"/><circle cx="67" cy="79" r="1.3" fill="#cfc6b4" opacity=".3"/><circle cx="18" cy="93" r="1.9" fill="#000" opacity=".45"/><circle cx="96" cy="103" r="1.2" fill="#e8dfcc" opacity=".25"/><circle cx="58" cy="35" r=".9" fill="#fff" opacity=".22"/><circle cx="124" cy="17" r="1" fill="#000" opacity=".5"/></pattern>
<linearGradient id="cuShade" x1="0" y1="0" x2="0" y2="1"><stop offset=".3" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".72"/></linearGradient>
<pattern id="cuDots" width="64" height="44" patternUnits="userSpaceOnUse"><ellipse cx="16" cy="11" rx="7" ry="5" fill="#4d3d25" opacity=".62"/><ellipse cx="48" cy="33" rx="7" ry="5" fill="#4d3d25" opacity=".62"/></pattern>
</defs></svg>`;
const el = (cx, cy, rx, ry, a) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${a}/>`;
const vessel = type => {
  const side = type === 'steam' ? 'url(#cuWood)' : type === 'pan' ? 'url(#cuIron)' : 'url(#cuStone)';
  const rim = type === 'steam' ? 'url(#cuWoodRim)' : type === 'pan' ? 'url(#cuIronRim)' : 'url(#cuStoneRim)';
  const extra = type === 'steam'
    ? `<path d="M36,470C92,612 260,708 500,712S908,612 964,470" fill="none" stroke="#3d2710" stroke-width="9"/><path d="M66,548C140,680 292,772 500,776S860,680 934,548" fill="none" stroke="#3d2710" stroke-width="9"/><path d="M36,456C92,598 260,694 500,698S908,598 964,456" fill="none" stroke="#f1d6a4" stroke-opacity=".5" stroke-width="4"/>`
    : `<path d="${BODY}" fill="url(#cuSpk)"/>`;
  return `<svg class="cu-vsl" viewBox="0 0 1000 860" aria-hidden="true">${el(500, 790, 478, 66, 'fill="url(#cuSh)"')}
${type === 'pan' ? '<path d="M940,268C1010,220 1070,190 1128,170c34,-10 50,32 20,48C1096,246 1040,292 972,344Z" fill="url(#cuIron)" stroke="#8a8378" stroke-opacity=".7" stroke-width="5"/><ellipse cx="1082" cy="192" rx="24" ry="11" transform="rotate(-28 1082 192)" fill="#070706" stroke="#8a8378" stroke-opacity=".5" stroke-width="3"/>' : ''}
<path d="${BODY}" fill="${side}"/>${extra}
<path d="${BODY}" fill="url(#cuShade)"/><path d="M60,520C150,716 300,806 500,808" fill="none" stroke="#fff3da" stroke-opacity=".13" stroke-width="7" stroke-linecap="round"/>
${el(500, 350, 482, 330, `fill="${rim}"`)}${type === 'steam' ? el(500, 351, 457, 311, 'fill="none" stroke="#5b3a1b" stroke-width="7"') : type === 'stone' ? el(500, 350, 482, 330, 'fill="url(#cuSpk)"') : ''}
${el(500, 349, 479, 327, `fill="none" stroke="#fff1d8" stroke-opacity="${type === 'pan' ? '.55' : '.24'}" stroke-width="5"`)}
${el(500, 352, 440, 298, 'fill="#090807"')}${el(500, 354, 432, 292, `fill="${type === 'steam' ? 'url(#cuPaper)' : 'url(#cuWell)'}"`)}${type === 'steam' ? el(500, 354, 396, 264, 'fill="url(#cuDots)"') : type === 'pan' ? el(500, 370, 340, 220, 'fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="8"') : el(500, 366, 372, 246, 'fill="url(#cuSpk)" opacity=".5"')}</svg>`;
};

STAGES.current = {
  html: (D, K) => {
    const dishes = plan(K), a = dishes[0];
    const secs = [...new Set((D.menu || []).map(c => c.name))], all = (D.menu || []).flatMap(c => c.items || []);
    const kicker = D.tagline || (D.cuisines || []).join(' · ');
    const line = D.about || (D.cuisines || []).join(' · ') || secs.slice(0, 4).join(' · ');
    const dupe = new Set(dishes.map(m => m.section)).size < dishes.length;
    const bowl = (m, i) => `<div class="slot cu-d d${i}${i ? '' : ' hero'}"${i ? ' data-sc' : ''}><div class="obj"><div class="cu-bowl v-${VES[i]}${m && m.cut ? ' cut' : ''}">
      <canvas class="cu-fire" width="900" height="900" aria-hidden="true"></canvas>${vessel(VES[i])}
      ${m && m.ok ? (m.cut ? pic(m, 'bowl', { cls: 'cu-cut' }) : `<div class="cu-well"><div class="cu-fill"><div class="cu-inv">${pic(m, 'soft')}</div></div><i class="cu-lip"></i></div>`) : `<div class="cu-well cu-none"><span>${esc1(m ? m.word : D.name)}</span></div>`}
      <canvas class="cu-steam" width="360" height="540" aria-hidden="true"></canvas></div></div></div>`;
    const also = m => {
      const sec = (D.menu || []).find(c => c.name === m.section);
      const rows = ((sec && sec.items) || []).filter(x => x.name !== m.name).slice(0, 3);
      return rows.length ? `<div class="cu-also"><p>Also in ${esc1(m.section)}</p><div>${rows.map(x => `<a href="#menu"><b>${esc1(x.name)}</b>${x.price != null ? `<span>${K.inr(x.price)}</span>` : ''}</a>`).join('')}</div></div>` : '';
    };
    const idOf = m => { const ci = (D.menu || []).findIndex(c => c.name === m.section); const mi = ci < 0 ? -1 : D.menu[ci].items.findIndex(x => x.name === m.name); return mi < 0 ? '' : `m${ci}-${mi}`; };
    const block = (m, i) => `<div class="cp cu-tx b${i}" data-sc>
      <h2 data-fit="${esc1(m.name)}">${m.name.length <= 13 ? 'The<br>' : 'The '}${esc1(m.name)}</h2>
      <p class="cu-desc">${esc1(m.desc || 'From our ' + m.section.toLowerCase() + '.')}</p>
      ${m.price != null ? `<p class="cu-price">${K.inr(m.price)}</p>` : ''}
      ${also(m)}
      <div class="cu-order" data-id="${idOf(m)}"><div class="cu-qty" role="group" aria-label="Quantity"><button type="button" class="cu-less" aria-label="One less">−</button><output aria-live="polite">1</output><button type="button" class="cu-more" aria-label="One more">+</button></div><button type="button" class="cu-add">Add to order</button></div></div>`;
    const hm = x => { const [h, mi] = String(x).split(':').map(Number); return `${h % 12 || 12}${mi ? ':' + String(mi).padStart(2, '0') : ''} ${h % 24 < 12 ? 'am' : 'pm'}`; };
    const hours = D.opens_at && D.closes_at ? `Open every day, ${hm(D.opens_at)} to ${hm(D.closes_at)}.` : 'A table is waiting.';
    const thumbs = all.filter(x => x.image_url).slice(0, 5);
    const strip = `<div class="cu-strip">${thumbs.length > 1 ? thumbs.map(x => `<i${x.image_cut ? ' class="cut"' : ''}><img src="${esc1(x.image_url)}" alt="" decoding="async"></i>`).join('') : ''}<span>${all.length} ${all.length === 1 ? 'dish' : 'dishes'} on the menu</span></div>`;
    const end = closer(D, { cls: 'cu-end', kicker: kicker || secs.slice(0, 4).join(' · '), line: D.headline || hours }).replace(/<\/div>$/, strip + '</div>').replace('class="en"', `class="en" data-fit="${esc1(D.name)}"`);
    return `
  ${defs}
  <img class="cu-src cu-srcf" src="/site7/img/flames.jpg" alt=""><img class="cu-src cu-srcs" src="/site7/img/smoke3.jpg" alt="">
  <nav class="cu-tabs" data-sc aria-label="Featured dishes">${dishes.map((m, i) => `<button type="button" data-t="${i}"${i ? '' : ' class="on"'}><span>${esc1(dupe ? m.word : m.section)}</span></button>`).join('')}</nav>
  ${dishes.map(bowl).join('')}
  ${dishes.map(block).join('')}
  ${end}
  <span class="cu-chev" data-sc aria-hidden="true"></span>
  <div class="cz"><div class="c0"><div class="cu-hero">${kicker ? `<p class="tag fade">${esc1(kicker)}</p>` : ''}<h1 class="split" data-headline data-fit="${esc1(D.headline || D.name)}"></h1>${line ? `<p class="lede fade">${esc1(line)}</p>` : ''}<div class="ctas fade">${B('#menu', 'Order now')}${B('#tables', 'Book a table', 'ghost')}</div></div></div></div>
`;
  },
  init(K) {
    const { pin, $, $$ } = K;
    const dishes = plan(K);
    const slots = $$('.cu-d', pin), objs = slots.map(s => s.firstElementChild), blocks = $$('.cu-tx', pin);
    const fires = slots.map(s => $('.cu-fire', s)), steams = slots.map(s => $('.cu-steam', s));
    const E = { cz: $('.cz', pin), c0: $('.c0', pin), hero: $('.cu-hero', pin), tabs: $('.cu-tabs', pin), end: $('.cend', pin), chev: $('.cu-chev', pin) };
    const tabBtns = $$('button', E.tabs);

    /* ---------- fire and steam: black background to transparency, once ---------- */
    const cut = (g, w, h, floor, gain) => {
      const im = g.getImageData(0, 0, w, h), d = im.data;
      for (let i = 0; i < d.length; i += 4) {
        const a = Math.max(d[i], d[i + 1], d[i + 2]);
        if (a <= floor) { d[i + 3] = 0; continue; }
        const k = 255 / a; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; d[i + 3] = Math.min(255, (a - floor) * gain);
      }
      g.putImageData(im, 0, 0);
    };
    const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
    const feather = (g, w, h, x, y) => {       // fade the left/right (and bottom) edges of a plate
      g.globalCompositeOperation = 'destination-in';
      const gx = g.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, 'transparent'); gx.addColorStop(x, '#000'); gx.addColorStop(1 - x, '#000'); gx.addColorStop(1, 'transparent');
      g.fillStyle = gx; g.fillRect(0, 0, w, h);
      if (y) { const gy = g.createLinearGradient(0, 0, 0, h); gy.addColorStop(0, 'transparent'); gy.addColorStop(y, '#000'); gy.addColorStop(1 - y, '#000'); gy.addColorStop(1, 'transparent'); g.fillStyle = gy; g.fillRect(0, 0, w, h); }
      g.globalCompositeOperation = 'source-over';
    };
    const paintFire = img => {
      const S = 600, [c, g] = canvas(S, S), [t, tg] = canvas(600, 400);
      tg.drawImage(img, 0, 0, 600, 400); feather(tg, 600, 400, 0.22, 0);
      g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
      /* a round bed of light, then tongues that all lick upwards around it */
      const r = g.createRadialGradient(S / 2, S * 0.54, S * 0.06, S / 2, S * 0.54, S * 0.42);
      r.addColorStop(0, 'rgb(255,176,64)'); r.addColorStop(0.55, 'rgb(214,94,14)'); r.addColorStop(0.8, 'rgb(108,36,4)'); r.addColorStop(1, '#000');
      g.fillStyle = r; g.fillRect(0, 0, S, S);
      g.globalCompositeOperation = 'lighter';
      g.filter = 'blur(1.4px)';
      // [x of the base, y of the base, width, turn in degrees, strength, mirrored]
      [[0.5, 0.9, 0.8, 0, 0.55, 0], [0.36, 0.82, 0.62, 28, 0.6, 1], [0.64, 0.82, 0.62, -28, 0.6, 0],
        [0.25, 0.66, 0.6, -14, 0.8, 0], [0.75, 0.66, 0.6, 14, 0.8, 1], [0.34, 0.45, 0.56, -20, 0.62, 1],
        [0.66, 0.45, 0.56, 20, 0.62, 0], [0.5, 0.36, 0.56, 0, 0.66, 1]].forEach(([x, y, k, a, o, m]) => {
        const w = S * k, h = w * 0.7;
        g.save(); g.translate(S * x, S * y); g.rotate(a * Math.PI / 180); if (m) g.scale(-1, 1);
        g.globalAlpha = o; g.drawImage(t, -w / 2, -h * 0.88, w, h); g.restore();
      });
      g.filter = 'none'; g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      cut(g, S, S, 14, 1.1);
      /* round off the plate; on phones the words sit under the bowl, so the fire dies out before it reaches them */
      g.globalCompositeOperation = 'destination-in';
      g.save(); g.translate(S / 2, S * (K.mob ? 0.43 : 0.5)); g.scale(1, K.mob ? 0.78 : 1);
      const m = g.createRadialGradient(0, 0, S * 0.28, 0, 0, S * (K.mob ? 0.47 : 0.5));
      m.addColorStop(0, '#000'); m.addColorStop(1, 'transparent'); g.fillStyle = m; g.fillRect(-S, -S, S * 2, S * 2);
      g.restore(); g.globalCompositeOperation = 'source-over';
      fires.forEach(f => { f.width = f.height = S; const x = f.getContext('2d'); x.clearRect(0, 0, S, S); x.drawImage(c, 0, 0); });
    };
    const paintSteam = img => {
      const [c, g] = canvas(360, 540);
      g.drawImage(img, 0, 0, 360, 540); cut(g, 360, 540, 10, 0.9); feather(g, 360, 540, 0.3, 0.3);
      steams.forEach(f => { const x = f.getContext('2d'); x.clearRect(0, 0, 360, 540); x.drawImage(c, 0, 0); });
    };
    const when = (img, fn) => img.complete && img.naturalWidth ? fn(img) : img.addEventListener('load', () => fn(img), { once: true });
    /* a cut-out whose dish sits off-centre in its own file is re-centred on the vessel (once; other origins stay as they are) */
    $$('.cu-cut', pin).forEach(img => when(img, () => {
      const nw = img.naturalWidth, nh = img.naturalHeight, w = 120, h = Math.max(1, Math.round(120 * nh / nw)), [, g] = canvas(w, h);
      let x0 = w, x1 = 0, y0 = h, y1 = 0;
      try { g.drawImage(img, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
      } catch (e) { return; }
      if (x1 <= x0 || (Math.abs(x0 + x1 - w) < w * 0.08 && Math.abs(y0 + y1 - h) < h * 0.08)) return;
      const bw = (x1 - x0) / w * nw, bh = (y1 - y0) / h * nh, k = Math.min(900 / bw, 760 / bh);
      Object.assign(img.style, { left: (500 - (x0 + x1) / 2 / w * nw * k) / 10 + '%', top: (395 - (y0 + y1) / 2 / h * nh * k) / 8.6 + '%', width: nw * k / 10 + '%', height: nh * k / 8.6 + '%' });
    }));
    when($('.cu-srcf', pin), paintFire); when($('.cu-srcs', pin), paintSteam);

    /* ---------- the vessels become bitmaps: a moving SVG full of patterns is re-rasterised every frame ---------- */
    const defsBody = pin.querySelector('.cu-defs defs').innerHTML;
    const shells = slots.map(s => {
      const svg = $('.cu-vsl', s), c = document.createElement('canvas');
      c.className = 'cu-vsl'; c.setAttribute('aria-hidden', 'true');
      const src = svg.innerHTML; svg.replaceWith(c);
      return { c, src, w: 0, img: null };
    });
    const paintShells = d => {
      const px = Math.round(Math.min(1100, d * 1.18 * Math.min(1.5, devicePixelRatio || 1))), py = Math.round(px * 860 / 1180);
      shells.forEach(o => {
        if (Math.abs(px - o.w) < o.w * 0.06 + 1) return;
        o.w = px;
        const img = o.img = new Image();
        img.onload = () => { if (o.img !== img) return; o.c.width = px; o.c.height = py; o.c.getContext('2d').drawImage(img, 0, 0, px, py); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 0 1180 860" width="${px}" height="${py}"><defs>${defsBody}</defs>${o.src}</svg>`);
      });
    };

    /* ---------- filling: the photo opens from the middle of the well (two transforms, no clip-path) ---------- */
    const fills = slots.map(s => ({ f: $('.cu-fill', s), v: $('.cu-inv', s), cut: $('.cu-cut', s), vsl: $('.cu-vsl', s), st: { r: 1 } }));
    const setFill = i => {
      const o = fills[i]; if (!o.f) return;
      const r = o.st.r;
      o.f.style.opacity = Math.max(0, Math.min(1, (r - 0.16) * 5)).toFixed(3);
      o.f.style.transform = r > 0.999 ? '' : `scale(${r.toFixed(4)})`;
      o.v.style.transform = r > 0.999 ? '' : `scale(${(1 / r).toFixed(4)})`;
    };

    /* ---------- layout: one vessel size and place; every block is placed from it ---------- */
    const G = { d: 0 };
    const cvs = document.createElement('canvas').getContext('2d');
    const fit = (h, colW, cap, min = 26) => {
      if (!h) return;
      const cs = getComputedStyle(h);
      cvs.font = `${cs.fontWeight} 100px ${cs.fontFamily}`;
      const w = Math.max(...String(h.dataset.fit).split(/\s+/).map(s => cvs.measureText(s).width), 1);
      h.style.fontSize = Math.floor(Math.max(min, Math.min(cap, colW * 0.95 / w * 100))) + 'px';
    };
    const texts = () => [...blocks, E.end];
    const layout = () => {
      const W = K.W, H = K.H, mob = K.mob, pad = Math.min(80, Math.max(18, W * 0.05)), top = mob ? 68 : 76;
      const tabsH = 52, stageTop = top + tabsH, endTop = top + 12; // the tabs are gone at the end
      pin.classList.remove('cu-tight', 'cu-tighter');
      E.tabs.style.top = top + 4 + 'px';
      let d, cx, cy, colW;
      if (!mob) {
        d = Math.round(Math.min(W * 0.53, (H - stageTop - 28) / 0.86));
        cx = Math.round(W - pad * 0.45 - d / 2);
        cy = Math.round(stageTop + (H - stageTop - 12) / 2);
        colW = Math.round(Math.min(700, cx - d / 2 - pad - 28));
      } else colW = Math.round(W - pad * 2);
      E.c0.style.maxWidth = colW + 'px';
      texts().forEach(t => { t.style.width = colW + 'px'; });
      const named = !K.D.headline, words = String(K.D.headline || K.D.name).split(/\s+/).length;
      const size = () => {
        fit($('h1', E.c0), colW, mob ? Math.min(named ? W * 0.28 : W * 0.12, H * (named && words === 1 ? 0.13 : named ? 0.075 : 0.056), 140) : named ? Math.min(H * (words === 1 ? 0.25 : 0.16), 230) : Math.min(H * 0.105, W * 0.062, 116), 34);
        blocks.forEach(t => fit($('h2', t), colW, mob ? Math.min(W * 0.115, H * 0.057, 84) : Math.min(H * 0.096, W * 0.06, 104), 28));
        fit($('.en', E.end), colW, mob ? Math.min(W * 0.26, H * 0.09, 130) : Math.min(H * 0.17, 176), 34);
        const tall = mob ? H * 0.46 : H - stageTop - 92;
        [...blocks].forEach(t => {
          const h = $('h2', t); let px = parseFloat(h.style.fontSize);
          while (t.offsetHeight > tall && px > (mob ? 26 : 36)) { px -= 3; h.style.fontSize = px + 'px'; }
        });
        /* the closer must clear the chapter counter under it (desktop) */
        if (!mob) {
          const h = $('.en', E.end), avail = H - endTop - 68; let px = parseFloat(h.style.fontSize);
          E.end.classList.remove('cu-nostrip');
          while (E.end.offsetHeight > avail && px > 44) { px -= 3; h.style.fontSize = px + 'px'; }
          if (E.end.offsetHeight > avail) E.end.classList.add('cu-nostrip');
        }
      };
      size();
      const heroBits = () => [E.hero, ...texts()];
      if (mob) {
        const room = () => (H - stageTop - 14 - Math.max(...heroBits().map(t => t.offsetHeight))) / 0.86;
        if (room() < W * 0.92) { pin.classList.add('cu-tight'); size(); }
        if (room() < W * 0.84) { pin.classList.add('cu-tighter'); size(); }
        d = Math.round(Math.max(Math.min(W * 0.78, H * 0.44), Math.min(W * 0.98, H * 0.57, room())));
        cx = Math.round(W / 2); cy = Math.round(stageTop + d * 0.43);
      }
      const h = d * 0.86, wellY = d * 0.355;
      paintShells(d);
      G.d = d;
      slots.forEach((s, i) => {
        s.style.left = cx + 'px'; s.style.top = cy + 'px'; s.style.setProperty('--sw', d + 'px');
        const fw = d * (mob ? 1.34 : 1.42), sw = d * 0.56;
        fires[i].style.cssText += `;width:${fw}px;height:${fw}px;left:${(d - fw) / 2}px;top:${wellY - d * 0.05 - fw / 2}px`;
        steams[i].style.cssText += `;width:${sw}px;height:${sw * 1.5}px;left:${(d - sw) / 2}px;top:${wellY - sw * 1.3}px`;
      });
      if (!mob) {
        E.cz.style.paddingTop = ''; E.c0.style.marginTop = '';
        blocks.forEach(t => { t.style.top = Math.round(Math.max(stageTop, stageTop + (H - stageTop - 72 - t.offsetHeight) / 2 + 12)) + 'px'; });
        E.end.style.top = Math.round(Math.max(endTop, endTop + (H - endTop - 64 - E.end.offsetHeight) / 2)) + 'px';
      } else {
        const under = cy + h / 2 + 8, place = th => Math.round(Math.min(H - th - 14, under + Math.max(0, H - 14 - under - th) * 0.3));
        E.c0.style.marginTop = place(E.hero.offsetHeight) + 'px';
        texts().forEach(t => { t.style.top = place(t.offsetHeight) + 'px'; });
        /* a tall block reaches the bottom corner: keep its button clear of the floating round button there */
        blocks.forEach(t => t.classList.toggle('cu-low', place(t.offsetHeight) + t.offsetHeight > H - 80));
      }
    };
    layout();

    /* ---------- the stepper and "Add to order" use the menu's own + button (one bag) ---------- */
    $$('.cu-order', pin).forEach(o => {
      const out = $('output', o), add = $('.cu-add', o);
      let n = 1, t = 0;
      const show = () => { out.textContent = n; };
      $('.cu-less', o).addEventListener('click', () => { n = Math.max(1, n - 1); show(); });
      $('.cu-more', o).addEventListener('click', () => { n = Math.min(9, n + 1); show(); });
      add.addEventListener('click', () => {
        const plus = document.querySelector(`.plus[data-id="${o.dataset.id}"]`); if (!plus) return;
        for (let i = 0; i < n; i++) plus.click();
        add.textContent = 'Added · ' + n; clearTimeout(t); t = setTimeout(() => { add.textContent = 'Add to order'; }, 1600);
      });
    });
    /* tabs: jump to that dish's settled frame (the chapter dots already know where it is) */
    tabBtns.forEach((b, i) => b.addEventListener('click', () => $(`.cnt .dots button[data-l="c${i + 1}"]`)?.click()));
    let tab = 0;
    const setTab = i => { if (i === tab) return; tab = i; tabBtns.forEach((b, j) => b.classList.toggle('on', j === i)); };

    /* ---------- the scrubbed timeline ---------- */
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.inOut' } });
    const labels = ['hero'], names = ['Scroll'], heat = [[0, 'ember']];
    tl.addLabel('hero', 0);
    gsap.set([...slots.slice(1), ...blocks], { autoAlpha: 0 });
    gsap.set(fires, { autoAlpha: 0 });
    gsap.set(E.end, { autoAlpha: 0 });

    const hide = { immediateRender: false };
    const textOut = (node, at) => tl.fromTo(node, { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -32, duration: 0.14, ease: 'power2.in', ...hide }, at);
    const textIn = (node, at, dur = 0.36) => tl.fromTo(node, { autoAlpha: 0, x: () => K.mob ? 0 : -48, y: () => K.mob ? 36 : 0 }, { autoAlpha: 1, x: 0, y: 0, duration: dur, ease: 'power3.out', ...hide }, at);
    const flare = (i, at, peak = 1) => tl
      .fromTo(fires[i], { autoAlpha: 0, scale: 0.6 }, { autoAlpha: peak, scale: 0.8, duration: 0.34, ease: 'power2.out', ...hide }, at)
      .to(fires[i], { autoAlpha: 0, scale: 0.92, duration: 0.55, ease: 'power1.in' }, at + 0.36);

    const turns = [];   // when each next name arrives, so the tabs change with the words

    /* 1: the first dish keeps its place; its name takes over from the property's */
    let t = 0.2;
    textOut(E.cz, t);
    flare(0, t + 0.05);
    textIn(blocks[0], t + 0.14, 0.32);
    tl.addLabel('c1', t + 0.95); labels.push('c1'); names.push(dishes[0] ? dishes[0].section : 'Menu'); heat.push([0, 'ember']);
    t += 1.2;

    /* 2..: dish and name change together, in place: the old pair steps out as the new pair steps in */
    for (let i = 1; i < dishes.length; i++) {
      const o = fills[i], prev = i - 1;
      textOut(blocks[prev], t);
      turns.push(t + 0.18);
      tl.fromTo(objs[prev], { x: 0, scale: 1, autoAlpha: 1 }, { x: () => G.d * 0.24, scale: 0.9, autoAlpha: 0, duration: 0.28, ease: 'power2.in', ...hide }, t)
        .set(slots[prev], { autoAlpha: 0 }, t + 0.29)
        .set(slots[i], { autoAlpha: 1 }, t + 0.13)
        .fromTo(objs[i], { x: () => G.d * 0.24, scale: 0.9, autoAlpha: 0 }, { x: 0, scale: 1, autoAlpha: 1, duration: 0.45, ease: 'power3.out', ...hide }, t + 0.14);
      if (o.cut) {
        tl.fromTo(o.cut, { autoAlpha: 0, scale: 0.72, rotation: -14 }, { autoAlpha: 1, scale: 1, rotation: 0, duration: 0.45, ease: 'power3.out', ...hide }, t + 0.16)
          .fromTo(o.vsl, { opacity: 1 }, { opacity: 0, duration: 0.25, ...hide }, t + 0.36);
      } else if (o.f) {
        tl.fromTo(o.st, { r: 0.45 }, { r: 1, duration: 0.45, ease: 'power2.out', onUpdate: () => setFill(i), ...hide }, t + 0.18);
      }
      textIn(blocks[i], t + 0.15, 0.32);
      flare(i, t + 0.3, 0.8);
      const lab = 'c' + (i + 1);
      tl.addLabel(lab, t + 1.25); labels.push(lab); names.push(dishes[i].section); heat.push([0, 'ember']);
      t += 1.45;
    }

    /* the end: the last dish stays, warm fire behind it, the closer takes the left */
    const last = dishes.length - 1;
    textOut(blocks[last], t);
    tl.fromTo(E.tabs, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.25, ...hide }, t)
      .fromTo(E.chev, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.25, ...hide }, t)
      /* the fire stays inside the dish's own column: it never reaches the name */
      .fromTo(fires[last], { autoAlpha: 0, scale: 0.4 }, { autoAlpha: 0.5, scale: 0.64, duration: 0.6, ease: 'power2.out', ...hide }, t + 0.1);
    textIn(E.end, t + 0.145);
    tl.addLabel('end', t + 1.0).to({}, { duration: 0.6 }, t + 1.0);
    labels.push('end'); names.push('Visit'); heat.push([0, 'ember']);

    /* the steam only drifts while the scene is on screen and the page is in front */
    let seen = true;
    const still = () => pin.classList.toggle('cu-still', !seen || document.hidden);
    new IntersectionObserver(([en]) => { seen = en.isIntersecting; still(); }).observe(pin);
    document.addEventListener('visibilitychange', still);
    return {
      tl, labels, names, heat,
      measure: layout,
      tick: () => { const at = tl.time(); let n = 0; while (n < turns.length && at >= turns[n]) n++; setTab(n); },
      /* the opening: the bowl settles in its own place and fills while the words arrive; nothing crosses the page */
      preIntro: () => {
        gsap.set(objs[0], { x: 0, y: 0, scale: 0.9, autoAlpha: 0 });
        const o = fills[0];
        if (o.cut) { gsap.set(o.cut, { autoAlpha: 0, scale: 0.72, rotation: -14 }); gsap.set(o.vsl, { opacity: 1 }); }
        else if (o.f) { o.st.r = 0.14; setFill(0); }
        gsap.set([E.hero, E.tabs, E.chev], { autoAlpha: 0 });
      },
      intro: () => {
        const o = fills[0], it = gsap.timeline();
        it.to(objs[0], { autoAlpha: 1, scale: 1, duration: 0.7, ease: 'power3.out' }, 0);
        if (o.cut) it.to(o.cut, { autoAlpha: 1, scale: 1, rotation: 0, duration: 0.7, ease: 'power3.out' }, 0.15).to(o.vsl, { opacity: 0, duration: 0.3 }, 0.45);
        else if (o.f) it.to(o.st, { r: 1, duration: 0.7, ease: 'power2.out', onUpdate: () => setFill(0) }, 0.15);
        it.fromTo(E.hero, { autoAlpha: 0, x: -28 }, { autoAlpha: 1, x: 0, duration: 0.6, ease: 'power3.out' }, 0.15)
          .fromTo(fires[0], { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 0.75, scale: 0.8, duration: 0.45, ease: 'power2.out' }, 0.4)
          .to(fires[0], { autoAlpha: 0, scale: 0.92, duration: 0.7, ease: 'power1.in' }, 0.9)
          .to([E.tabs, E.chev], { autoAlpha: 1, duration: 0.5 }, 0.4);
        return it;
      }
    };
  }
};
})();

(() => {
const { STAGES, B, paint0, feature, word, pic, closer, esc1 } = window.SX;
/* ===================== EMBER: "the site that follows the sun" (pass 3, the grill reference) =====================
   A big warm grotesque headline over a textured wall, two lines, one per chapter; under it a "site card" with its own
   little clock bar. Scrolling moves the day on:
     noon (pale stone, leaf shadows, the dish on a board with sauce bowls) -> gold afternoon -> candle-lit night
     -> the menu as a two-column price list (the photo follows the lit row) -> the story on a bed of coals
     -> turn the clock to book a table -> find us after dark -> the name burning in the coals.
   Dishes, words, hours and address are the property's own. The textures (stone, coals, map, ember letters) are
   drawn once into canvases; only transforms and opacity move. */

/* ---------- small helpers ---------- */
const mins = t => { const [h, m] = String(t || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
const c12 = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const hr = m => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return h === 12 && !mm ? 'noon' : h === 0 && !mm ? 'midnight' : `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
const two = s => { const w = String(s).trim().split(/\s+/); if (w.length < 2) return [s]; let best = 1, bd = 1e9; for (let i = 1; i < w.length; i++) { const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length); if (d < bd) { bd = d; best = i; } } return [w.slice(0, best).join(' '), w.slice(best).join(' ')]; };

/* the dishes on show: up to three; the third only with a photo. No menu at all: one empty pan with a word. */
const dishes = D => {
  const [a, b, c] = feature(D, 3);
  if (!a) return [{ name: D.name, word: word((D.cuisines || [])[0] || D.name), section: '', ok: false, none: true }];
  return [a, b, c && c.ok ? c : null].filter(Boolean);
};

/* everything the scene says, worked out once from the property's data */
const model = D => {
  const list = dishes(D), menu = (D.menu || []).filter(s => s.items && s.items.length);
  let o = mins(D.opens_at), c = mins(D.closes_at);
  const hours = o != null && c != null && o !== c;
  if (!hours) { o = 720; c = 1380; }
  if (c <= o) c += 1440;
  const clamp = v => Math.max(o, Math.min(c, v));
  const used = new Set(list.map(m => m.img));
  const extra = menu.flatMap(s => s.items).filter(i => i.image_url && !used.has(i.image_url)).map(i => i.image_url);
  const photo = (D.photos || []).map(p => typeof p === 'string' ? p : p && (p.url || p.image_url)).find(Boolean)
    || extra[0] || '/site7/img/kebabs.jpg';
  const head = D.headline && String(D.headline).length <= 40 ? two(D.headline) : hours ? [`Hot from ${hr(o)}`, `until ${hr(c)}`] : ['Cooked over', 'an open fire'];
  const real = !list[0].none;
  /* the little clock only ever moves forward: dishes, menu, story, the booking, find us, closing */
  const book = clamp(Math.min(1200, c - 90)), ch = [clamp(o + 90), clamp(o + 270), clamp(o + 420)];
  const story = clamp(Math.max(ch[2] + 20, Math.min(o + 560, book - 20))), mt = clamp(Math.max(ch[2] + 10, Math.min(o + 510, story - 20)));
  return { list, menu, hours, o, c, photo, head, real, book,
    times: { hero: o, ch, menu: mt, story, find: clamp(c - 90), end: c },
    where: [D.address, [D.district, D.pincode].filter(Boolean).join(' ')].filter(Boolean) };
};

/* ---------- markup ---------- */
const head = (cls, lines) => { const s = lines.map(l => `<span>${esc1(l)}</span>`).join(''); return `<div class="em-h ${cls}"><p class="s">${s}</p><p class="bl" aria-hidden="true">${s}</p></div>`; };
const ln = (html, cls = '') => `<div class="m${cls ? ' ' + cls : ''}"><div>${html}</div></div>`;
const bowls = '<i class="em-bowl b1"></i><i class="em-bowl b2"></i><i class="em-bowl b3"></i>';
const garnish = '<img class="em-g g1" src="/site7/img/garlic.webp" alt="" decoding="async"><img class="em-g g2" src="/site7/img/chilli1.webp" alt="" decoding="async"><img class="em-g g3" src="/site7/img/anise1.webp" alt="" decoding="async">';
const pan = m => {
  if (m.ok && m.cut) return pic(m, 'plate');
  return `<div class="em-pan">${m.ok ? pic(m, 'plate') : `<div class="em-word" aria-hidden="true"><span>${esc1(m.word)}</span></div>`}</div>`;
};
const dish = (m, i) => `<div class="em-dish d${i}${m.ok ? (m.cut ? ' cut' : ' shot') : ' bare'}${i ? '' : ' hero'}"${i ? ' data-sc' : ''}><div class="obj"><div class="em-sway">${pan(m)}</div></div></div>`;

/* the price list: whole sections, two columns, as many rows as layout() can show */
const priceList = (M, inr) => {
  const cols = [[], []], n = [0, 0];
  M.menu.forEach(s => { const k = n[1] < n[0] ? 1 : 0; if (n[k] >= 12) return; const items = s.items.slice(0, Math.min(5, 12 - n[k])); cols[k].push([s.name, items]); n[k] += items.length + 1; });
  return cols.filter(c => c.length).map(c => `<div class="col">${c.map(([name, items]) => `<p class="sh">${esc1(name)}</p>${items.map(i => `<p class="rw"${/drink|beverage|juice|shake|coffee|\btea\b|\bbar\b/i.test(name) ? ' data-drink="1"' : ''}${i.image_url ? ` data-img="${esc1(i.image_url)}"` : ''}><span>${esc1(i.name)}</span><b>${inr(i.price)}</b></p>`).join('')}`).join('')}</div>`).join('');
};

STAGES.ember = {
  html: (D, K) => {
    if (!document.getElementById('em-font')) {
      const l = document.createElement('link'); l.id = 'em-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;700;800;900&display=swap';
      document.head.append(l);
    }
    const M = model(D), list = M.list;
    const secs = M.menu.map(s => s.name);
    const hours = M.hours ? `Open every day, ${hr(M.o)} to ${hr(M.c % 1440)}.` : '';
    const say = D.tagline || (D.cuisines || []).join(' · ') || 'Food from our own kitchen.';
    const small = [secs.slice(0, 3).join(', '), hours].filter(Boolean).join('. ');
    const heads = ['Start with', 'Then the', 'Lunch turns'];
    const tails = ['the good stuff', 'main event', 'into dinner'];
    const chHead = i => { const k = list.length === 2 && i === 1 ? 2 : list.length === 1 ? 0 : i; return [heads[k], tails[k]]; };
    const card = (m, i) => {
      const last = i === list.length - 1;
      return `<div class="cp c${i + 1}${m.name.length > 20 ? ' long' : ''}">
${ln(`<p class="k">${esc1(m.section)}</p>`, 'mk')}
${ln(`<h2>${esc1(m.name).replace(/ (?=\S{1,3}$)/, '&nbsp;')}</h2>`, 'mh')}
${m.price > 0 ? ln(`<p class="pr"><b>${K.inr(m.price)}</b><span>${m.veg ? 'Vegetarian' : 'Non-veg'}</span></p>`, 'mp') : ''}
${m.desc ? ln(`<p class="d">${esc1(m.desc)}</p>`, 'md') : ''}
${ln(`<div class="em-foot">${last ? B('#tables', 'Book a table', 'ink') : B('#menu', '<i class="em-plus">+</i> See the menu', 'ghost')}</div>`, 'mf')}</div>`;
    };
    const num = Array.from({ length: 12 }, (_, i) => `<span style="--a:${(i + 1) * 30}deg">${i + 1}</span>`).join('');
    const maps = D.links?.google || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([D.name, ...M.where].join(', '))}`;
    const tel = D.phone ? 'tel:' + String(D.phone).replace(/(?!^\+)[^\d]/g, '') : '';
    const H = [head('h-hero', M.head)].concat(M.real ? list.map((m, i) => head('h-ch' + (i + 1), chHead(i))) : [], M.real ? [head('h-menu', ['Pick your', 'plate tonight'])] : [], [head('h-story', ['Good things', 'take fire']), head('h-book', ['Turn the clock,', 'save a table']), head('h-find', ['Find us', 'after dark']), head('h-end', ['See you', 'by the fire'])]);
    return `
  <div class="em-bg day" aria-hidden="true"></div>
  ${['gold', 'night', 'coal', 'tan', 'dusk', 'fire'].map(n => `<div class="em-bg ${n}" data-sc aria-hidden="true"></div>`).join('')}
  <div class="em-heads">${H.join('').replace(/class="em-h (h-(?!hero))/g, 'data-sc class="em-h $1')}</div>
  <div class="em-card">
    <div class="em-world">
      <div class="em-skin day" aria-hidden="true"></div>
      <div class="em-skin gold" data-sc aria-hidden="true"></div>
      <div class="em-skin night" data-sc aria-hidden="true"><i class="bk"></i><i class="cd k2"></i></div>
      <div class="em-stage"><div class="em-board" aria-hidden="true"></div>${list.map(dish).join('')}<div class="em-props" aria-hidden="true">${bowls}${garnish}</div></div>
      <div class="em-words"><div class="c0"><h1 class="split em-ghost" data-name></h1><div class="em-hl"><p class="em-say fade">${esc1(say)}</p>${small ? `<p class="em-small fade">${esc1(small)}</p>` : ''}<div class="ctas fade">${B('#tables', 'Book a table', 'ink')}${B('#menu', 'See the menu', 'link')}</div></div></div>
      ${M.real ? list.map(card).join('') : ''}</div>
    </div>
    ${M.real ? `<div class="em-page pg-menu" data-sc><div class="em-glowspot" aria-hidden="true"></div>
      <div class="em-mhead"><h3>The menu</h3><p>The full list is just below.</p><p class="tabs">${secs.slice(0, 4).map((s, i) => `<span${i ? '' : ' class="on"'}>${esc1(s)}</span>`).join('')}</p></div>
      <div class="em-list"><i class="em-row" aria-hidden="true"></i>${priceList(M, K.inr)}</div>
      <div class="em-peek" aria-hidden="true"></div>
      <div class="em-mcta">${B('#menu', 'Full menu', 'gold')}</div></div>` : ''}
    <div class="em-page pg-story" data-sc><div class="tx coalbg" aria-hidden="true"></div>
      <div class="em-story"><h3>Cooked slow,<br>served hot.</h3><p>${esc1(D.about || [M.where.length ? `Our kitchen is at ${M.where.join(', ')}.` : '', hours].filter(Boolean).join(' ') || 'Everything is made to order, at our own fire.')}</p>${B('#tables', 'Book a table', 'gold')}</div>
      ${M.photo ? `<figure class="em-photo"><img src="${esc1(M.photo)}" alt="" decoding="async"></figure>` : ''}</div>
    <div class="em-page pg-book" data-sc><div class="em-candle" aria-hidden="true"></div>
      <div class="em-clock" aria-hidden="true"><div class="face">${num}<i class="hand"><b></b></i><i class="pin2"></i></div></div>
      <div class="em-form"><h3>Save us a table</h3>
        <div class="em-time"><button type="button" data-t="-30" aria-label="Earlier">−</button><b class="em-at">${c12(M.book)}</b><button type="button" data-t="30" aria-label="Later">+</button></div>
        <div class="em-chips" aria-label="Day"><button type="button" class="on" data-d="0">Today</button><button type="button" data-d="1">Tomorrow</button></div>
        <div class="em-guests"><p class="lb">Guests</p><div class="em-time sm"><button type="button" data-g="-1" aria-label="Fewer guests">−</button><b class="em-gn">2</b><button type="button" data-g="1" aria-label="More guests">+</button></div></div>
        <div class="go">${B('#tables', 'Choose a table', 'gold')}</div></div></div>
    <div class="em-page pg-find" data-sc><div class="em-map" aria-hidden="true"><i class="em-pin"></i></div>
      <div class="em-find"><h3>Find us</h3>${M.where.length ? `<p class="ad">${M.where.map(esc1).join('<br>')}</p>` : ''}
        <dl>${M.hours ? `<div><dt>Kitchen</dt><dd>${hr(M.o)} – ${hr(M.c % 1440)}</dd></div>` : ''}${D.phone ? `<div><dt>Phone</dt><dd><a href="${tel}">${esc1(D.phone)}</a></dd></div>` : ''}${D.check_in_time && D.rooms && D.rooms.length ? `<div><dt>Rooms</dt><dd>Check-in ${hr(mins(D.check_in_time))}</dd></div>` : ''}</dl>
        <div class="ctas"><a class="btn gold" href="${esc1(maps)}" target="_blank" rel="noopener">Get directions</a>${tel ? `<a class="btn ghost" href="${tel}">Call us</a>` : ''}</div></div></div>
    <div class="em-page pg-end" data-sc><div class="tx coalbg" aria-hidden="true"></div><div class="em-lit" aria-hidden="true"></div>${closer(D, { cls: 'em-end', line: false })}</div>
    <div class="em-bar" data-sc aria-hidden="true"><span class="tm"><i class="ic"><i></i></i><b>${c12(M.o)}</b></span><span class="lk"><span>Menu</span><span>Story</span><span>Find us</span></span></div>
  </div>`;
  },

  init(K) {
    const { pin, $, $$ } = K;
    const M = model(K.D), list = M.list, chapters = M.real ? list : [];
    const fine = matchMedia('(pointer: fine)').matches, mob0 = K.mob;
    const card = $('.em-card', pin), world = $('.em-world', pin), bar = $('.em-bar', pin), heads = $$('.em-h', pin);
    const els = list.map((m, i) => $('.em-dish.d' + i, pin));
    const cards = chapters.map((m, i) => $('.c' + (i + 1), pin));
    const c0 = $('.c0', pin), h1 = $('h1', c0), hl = $('.em-hl', c0), board = $('.em-board', pin), props = $('.em-props', pin);
    const pg = n => $('.pg-' + n, pin);
    const bg = n => $('.em-bg.' + n, pin), skin = n => $('.em-skin.' + n, pin);
    const ctx = document.createElement('canvas').getContext('2d');
    const HF = '"Schibsted Grotesk",system-ui,sans-serif';
    const R = (() => { let s = 9; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(); // the same texture on every visit

    /* ---------- textures, drawn once ---------- */
    const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
    const leaves = (w, h) => { // a soft fern shadow: drawn tiny, then stretched, so it is blurred without any filter
      const c = canvas(w / 7, h / 7), g = c.getContext('2d'), s = c.width / 100;
      g.fillStyle = 'rgba(40,36,34,.42)'; g.strokeStyle = g.fillStyle;
      const frond = (x, y, a, len, n) => {
        g.lineWidth = 1.1 * s; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a - .25) * len * .5, y + Math.sin(a - .25) * len * .5, x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
        for (let i = 1; i < n; i++) for (const side of [-1, 1]) {
          const t = i / n, px = x + Math.cos(a - .25 * (1 - t)) * len * t, py = y + Math.sin(a - .25 * (1 - t)) * len * t, la = a + side * 1.0, ll = len * .2 * (1 - t * .55);
          g.beginPath(); g.ellipse(px + Math.cos(la) * ll * .6, py + Math.sin(la) * ll * .6, ll * .62, ll * .17, la, 0, 6.29); g.fill();
        }
      };
      const small = w < 700;
      frond(c.width * 1.04, -c.height * .02, small ? 2.55 : 2.75, c.width * (small ? .8 : .44), 11);
      frond(c.width * 1.02, c.height * .14, small ? 2.9 : 3.05, c.width * (small ? .45 : .24), 9);
      frond(-c.width * .04, c.height * 1.03, -0.75, c.width * (small ? .55 : .3), 9);
      return c;
    };
    const stone = (w, h, base, ink, lit) => {
      const c = canvas(w, h), g = c.getContext('2d');
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 46; i++) { const x = R() * w, y = R() * h, r = (.06 + R() * .2) * Math.max(w, h), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, i % 2 ? `rgba(${ink},.07)` : `rgba(${lit},.14)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
      const n = Math.round(w * h / 260);
      for (let i = 0; i < n; i++) { const big = R() < .012; g.fillStyle = R() < .6 ? `rgba(${ink},${.08 + R() * (big ? .4 : .2)})` : `rgba(${lit},${.2 + R() * .4})`; const s = big ? 2 + R() * 2.4 : .6 + R() * 1.4; g.fillRect(R() * w, R() * h, s, s); }
      g.lineWidth = .8;
      for (let k = 0; k < 26; k++) { let x = R() * w, y = R() * h, a = R() * 6.28; g.strokeStyle = `rgba(${ink},${.1 + R() * .14})`; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < 6 + R() * 22; i++) { a += (R() - .5) * 1.3; x += Math.cos(a) * (3 + R() * 9); y += Math.sin(a) * (3 + R() * 9); g.lineTo(x, y); } g.stroke(); }
      return c;
    };
    /* a bed of coals seen from above: a glow underneath, dark lumps on top. With a mask, only the lumps inside the
       letters are drawn, white hot: that is the name burning in the coals. */
    const coalBed = (w, h, s, o = {}) => {
      const c = canvas(w, h), g = c.getContext('2d');
      const lump = (x, y, r, fill, edge) => {
        const n = 7, pts = Array.from({ length: n }, (_, i) => { const a = i / n * 6.283 + R() * .5, rr = r * (.72 + R() * .5); return [x + Math.cos(a) * rr, y + Math.sin(a) * rr]; });
        g.beginPath(); pts.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); g.closePath(); g.fillStyle = fill; g.fill();
        if (edge) { g.strokeStyle = edge; g.lineWidth = Math.max(1, r * .14); g.stroke(); }
      };
      if (!o.mask) {
        g.fillStyle = '#3c0f08'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 70; i++) { const x = R() * w, y = R() * h, r = (.05 + R() * .16) * Math.max(w, h), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, i % 3 ? 'rgba(230,86,16,.7)' : 'rgba(255,170,50,.8)'); gr.addColorStop(1, 'rgba(120,20,4,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
      }
      for (let y = 0; y < h + s; y += s * .86) for (let x = 0; x < w + s; x += s) {
        const px = x + (R() - .5) * s * .7 + (Math.round(y / s) % 2) * s * .5, py = y + (R() - .5) * s * .7;
        if (o.mask) {
          if (!o.mask(px, py)) continue;
          const t = R();
          lump(px, py, s * .9, 'rgba(255,128,20,.55)');
          lump(px, py, s * .56, t < .3 ? '#ffe7a6' : t < .72 ? '#ffb83e' : '#f4791a', 'rgba(150,40,6,.55)');
          if (R() < .5) lump(px - s * .1, py - s * .12, s * .22, '#fff3cc');
        } else {
          const t = R(), v = 16 + R() * 22 | 0;
          lump(px, py, s * (.5 + R() * .14), `rgb(${v + 12},${v},${v + 2})`, t < .2 ? 'rgba(255,120,30,.75)' : 'rgba(0,0,0,.6)');
          lump(px - s * .08, py - s * .1, s * .24, `rgba(${90 + R() * 50 | 0},${56 + R() * 26 | 0},${52 + R() * 20 | 0},.5)`);
        }
      }
      return c;
    };
    const url = c => `url(${c.toDataURL('image/jpeg', .8)})`;
    const warmed = []; // decoded before its wall is ever shown: no stall in the middle of a scroll
    const warm = u => { const im = new Image(); im.src = u.slice(4, -1); warmed.push(im); im.decode && im.decode().catch(() => 0); };
    const paintTextures = () => {
      warmed.length = 0;
      const W = K.W, H = K.H, k = K.mob ? 1.2 : 1, w = Math.min(1000, W * k), h = w * H / W;
      const wall = (name, base, ink, lit) => { const c = stone(w, h, base, ink, lit), g = c.getContext('2d'); if (name !== 'tan') { g.imageSmoothingQuality = 'high'; g.drawImage(leaves(w, h), 0, 0, w, h); } const u = url(c); pin.style.setProperty('--tx-' + name, u); warm(u); };
      wall('day', '#c6c3bc', '48,42,40', '255,253,247');
      wall('gold', '#b79a70', '70,46,20', '255,232,186');
      wall('tan', '#a98c68', '60,40,22', '255,228,190');
      { const c = stone(Math.min(900, w), h, '#dcd8d0', '70,62,58', '255,255,252'), g = c.getContext('2d'); g.globalAlpha = .5; g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(leaves(c.width, c.height), 0, 0, c.width, c.height); const u = url(c); pin.style.setProperty('--tx-paper', u); warm(u); }
      const bed = coalBed(w, h, Math.max(18, w / (K.mob ? 18 : 38)));
      const cu = url(bed); pin.style.setProperty('--tx-coal', cu); warm(cu);
    };
    /* the name in the coals */
    const litBox = $('.em-lit', pin);
    const paintLit = (w, h) => {
      const m = canvas(w, h), g = m.getContext('2d');
      const words = String(K.D.name).toUpperCase().split(/\s+/);
      const tries = words.length > 1 ? [[words.join(' ')], two(words.join(' ')), words] : [words];
      let best = null;
      for (const lines of tries) { g.font = `900 100px ${HF}`; const wide = Math.max(...lines.map(l => g.measureText(l).width)); const f = Math.min(w * .9 / wide * 100, h * .84 / lines.length); if (!best || f > best.f * 1.02) best = { f, lines }; }
      const { f, lines } = best;
      g.font = `900 ${f}px ${HF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000';
      lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * f * .92 + f * .03));
      const data = g.getImageData(0, 0, m.width, m.height).data;
      const mask = (x, y) => x >= 0 && y >= 0 && x < m.width && y < m.height && data[((y | 0) * m.width + (x | 0)) * 4 + 3] > 90;
      litBox.textContent = ''; litBox.append(coalBed(w, h, Math.max(6, f / 17), { mask }));
    };
    /* a night map: blocks, streets and lamps around a pin */
    const mapBox = $('.em-map', pin);
    const paintMap = (w, h) => {
      const c = canvas(w, h), g = c.getContext('2d');
      g.fillStyle = '#17121c'; g.fillRect(0, 0, w, h);
      g.save(); g.translate(w / 2, h / 2); g.rotate(-.32);
      const D2 = Math.hypot(w, h), s = Math.max(34, D2 / 22);
      for (let y = -D2 / 2; y < D2 / 2; y += s * .72) for (let x = -D2 / 2; x < D2 / 2; x += s) {
        const bw = s * (.5 + R() * .34), bh = s * (.34 + R() * .2), v = 30 + R() * 22 | 0;
        g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x + 6, y + 6, bw, bh);
        g.fillStyle = `rgb(${v + 6},${v - 2},${v + 12})`; g.fillRect(x, y, bw, bh);
        if (R() < .34) { g.fillStyle = R() < .7 ? 'rgba(255,186,92,.9)' : 'rgba(255,226,170,.9)'; for (let i = 0; i < 3; i++) g.fillRect(x + R() * bw, y + R() * bh, 2.4, 2.4); }
      }
      g.strokeStyle = 'rgba(255,176,86,.45)'; g.lineWidth = Math.max(3, D2 / 220);
      g.beginPath(); g.moveTo(-D2 / 2, s * .1); g.lineTo(D2 / 2, s * .1); g.moveTo(-s * .2, -D2 / 2); g.lineTo(-s * .2, D2 / 2); g.stroke();
      g.restore();
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.min(w, h) * .55);
      gr.addColorStop(0, 'rgba(255,170,70,.42)'); gr.addColorStop(1, 'rgba(255,170,70,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      mapBox.querySelector('canvas')?.remove(); mapBox.prepend(c);
    };

    /* ---------- where everything goes ---------- */
    const ROW = 1.22;
    const L = { hero: null, ch: [], w: 0, h: 0, rows: [] };
    const px = (e, x, y, w, h) => { e.style.left = x + 'px'; e.style.top = y + 'px'; if (w != null) e.style.width = w + 'px'; if (h != null) e.style.height = h + 'px'; };
    const fitName = (e, maxW, cap, tall) => {
      const cs = getComputedStyle(e), ls = parseFloat(cs.letterSpacing) / parseFloat(cs.fontSize) || 0;
      ctx.font = cs.fontWeight + ' 100px ' + cs.fontFamily;
      const w = Math.max(...String(K.D.name).toUpperCase().split(/\s+/).map(s => ctx.measureText(s).width + s.length * ls * 100));
      let f = Math.floor(Math.min(cap, 100 * maxW / (w || 1) * .97));
      e.style.fontSize = f + 'px';
      while (e.offsetHeight > tall && f > 30) e.style.fontSize = (f -= 3) + 'px';
    };
    const fitHeadline = max => {
      ctx.font = '800 100px ' + HF;
      const wide = Math.max(...heads.flatMap(h => $$('.s span', h).map(s => ctx.measureText(s.textContent).width * .97)));
      return Math.floor(Math.min(max, (K.W - 2 * (K.mob ? (K.W > 600 ? 40 : 18) : Math.min(80, Math.max(18, K.W * .05)))) * 100 / (wide || 1)));
    };
    const fitH2 = (e, size) => { e.style.fontSize = size + 'px'; for (let f = size; f > 24 && (e.scrollWidth > e.clientWidth + 1 || e.offsetHeight > f * 1.04 * 2 + 6); f -= 2) e.style.fontSize = (f - 2) + 'px'; };
    let lastSize = '';
    const layout = () => {
      const W = K.W, H = K.H, mob = K.mob, tab = mob && W > 600, low = H < 700;
      const size = W + 'x' + H;
      if (size !== lastSize) { lastSize = size; paintTextures(); }
      const pad = mob ? (tab ? 40 : 18) : Math.min(80, Math.max(18, W * .05));
      const hs = fitHeadline(mob ? Math.min(tab ? 72 : 46, W * .112, H * .056) : Math.min(104, H * .094));
      const headTop = (mob ? 72 : 80) + (low ? 0 : mob ? 8 : 10);
      const cardTop = Math.round(headTop + hs * 2 * .98 + (mob ? 14 : 22));
      const cardBot = mob ? (tab ? 32 : 12) : Math.max(16, Math.min(32, H * .025));
      const cw = Math.round(W - pad * 2), ch = Math.round(H - cardTop - cardBot);
      L.w = cw; L.h = ch;
      pin.style.setProperty('--pd', pad + 'px');
      heads.forEach(h => { h.style.left = pad + 'px'; h.style.top = headTop + 'px'; h.style.fontSize = hs + 'px'; });
      px(card, pad, cardTop, cw, ch);
      const cnt = $('.cnt', pin); if (cnt) cnt.style.top = Math.round(cardTop - (cnt.offsetHeight || 56) - 10) + 'px'; // right above the card, clear of the design switcher
      const bh = mob ? (low ? 34 : 42) : 52;
      card.style.setProperty('--bh', bh + 'px');
      const sm = !mob && ch < 480;
      card.classList.toggle('sm', low || sm);
      const tx = mob ? (tab ? 32 : 16) : Math.max(28, Math.round(cw * .04));

      /* the dish and the words beside it (desktop) or under it (phone) */
      let desk, hero;
      if (!mob) {
        // the dish is a square of side d with one row under it for the sauces: d * ROW never leaves the card
        const d = Math.round(Math.min((ch - bh - 32) / ROW, cw * .48));
        const x = Math.round(cw - d / 2 - Math.max(tx, cw * .06));
        desk = hero = { x, y: Math.round(bh + (ch - bh - d * ROW) / 2 + d * .03 + d / 2), s: d };
        const col = Math.round(Math.min(x - d * .66 - tx - 8, cw * .42));
        card.style.setProperty('--colw', col + 'px');
        c0.style.cssText += `;left:${tx}px;top:${bh}px;width:${Math.round(x - d / 2 - tx - 12)}px;height:${ch - bh}px`;
        fitName(h1, Math.round(x - d * .5 - tx - 24), Math.min(230, ch * .34), ch * .46);
        cards.forEach(c => { px(c, tx, 0, col); fitH2($('h2', c), Math.round(Math.min(76, ch * .12, col * .16))); c.style.top = Math.round(bh + Math.max(0, (ch - bh - c.offsetHeight) / 2 - 8)) + 'px'; });
      } else {
        card.style.setProperty('--colw', (cw - tx * 2) + 'px');
        c0.style.cssText += `;left:${tx}px;top:${bh}px;width:${cw - tx * 2}px;height:${ch - bh}px`;
        fitName(h1, cw - tx * 2, Math.min(tab ? 200 : 118, H * .12), H * .2);
        cards.forEach(c => { px(c, tx, 0, cw - tx * 2); fitH2($('h2', c), Math.round(Math.min(tab ? 60 : 34, W * .085, H * .042))); });
        const room = Math.max(0, ...cards.map(c => c.offsetHeight));
        cards.forEach(c => { c.style.top = Math.round(ch - room - (low ? 6 : 14)) + 'px'; });
        const fit = (from, to) => { const space = to - from, s = Math.round(Math.max(110, Math.min(cw * (tab ? .74 : .86), (space - 6) / ROW))); return { x: cw / 2, y: Math.round(from + Math.max(0, space - s * ROW) / 2 + s * .03 + s / 2), s }; };
        desk = fit(bh, ch - (chapters.length ? room : hl.offsetHeight) - (low ? 16 : 24));
        const nameH = h1.offsetHeight;
        hero = fit(bh + nameH + (low ? 0 : 6), ch - hl.offsetHeight - (low ? 20 : tab ? 52 : 26));
      }
      L.hero = hero; L.ch = chapters.map(() => desk);
      const base = chapters.length ? desk : hero;
      els.forEach(e => { px(e, base.x, base.y); e.style.setProperty('--sw', base.s + 'px'); const w = $('.em-word>span', e); if (w) K.fitWord(w, base.s * .62, base.s * .2); });
      for (const e of [board, props]) { px(e, base.x, base.y); e.style.setProperty('--sw', base.s + 'px'); }

      /* the menu page: as many rows as fit, the lit row steps through three dishes with photos */
      const menu = pg('menu');
      if (menu) {
        const gone = menu.style.display;
        menu.style.display = ''; gsap.set($$('.col', menu), { y: 0 });
        const list_ = $('.em-list', menu);
        $$('.rw,.sh', menu).forEach(r => r.classList.remove('gone'));
        const rh = mob ? (low ? 28 : tab ? 46 : 34) : Math.max(28, Math.min(38, (ch - bh) / 14));
        card.style.setProperty('--rh', rh + 'px');
        const peek = $('.em-peek', menu);
        const listTop = $('.em-mhead', menu).offsetTop + $('.em-mhead', menu).offsetHeight + (mob ? 6 : 16);
        let limit;
        if (mob) {
          const d = Math.round(Math.min(cw * (tab ? .5 : .56), ch * .28));
          const listH = ch - listTop - d - (low ? 16 : 34);
          px(list_, tx, listTop, cw - tx * 2, listH); limit = listH;
          px(peek, Math.round(cw - d - tx - (tab ? 0 : 46)), ch - d - (low ? 8 : 16), d, d);
          px($('.em-mcta', menu), tx, ch - (low ? 56 : 68), cw - d - tx * 2 - (tab ? 8 : 54));
        } else {
          const d = Math.round(Math.min(ch - bh - 120, cw * .29));
          const listW = Math.round(cw - d - tx * 3);
          limit = ch - listTop - 16;
          px(list_, tx, listTop, listW, limit);
          px(peek, cw - d - tx, bh + 12, d, d);
          px($('.em-mcta', menu), cw - d - tx, bh + d + 32, d);
        }
        // phones: one column, read down; drop what does not fit (a heading never stays alone at the bottom)
        const top0 = list_.getBoundingClientRect().top;
        const cut = $$('.rw,.sh', menu).filter(r => r.getBoundingClientRect().bottom - top0 > limit);
        cut.forEach(r => r.classList.add('gone'));
        const shown = $$('.rw,.sh', menu).filter(r => !r.classList.contains('gone'));
        shown.forEach((r, i) => { if (r.classList.contains('sh') && (!shown[i + 1] || shown[i + 1].classList.contains('sh') || shown[i + 1].parentNode !== r.parentNode)) r.classList.add('gone'); });
        const all = $$('.rw[data-img]:not(.gone)', menu), food = all.filter(r => !r.dataset.drink), withImg = food.length > 1 ? food : all;
        const picks = withImg.length ? [0, Math.floor(withImg.length / 2), withImg.length - 1].filter((v, i, a) => a.indexOf(v) === i).map(i => withImg[i]) : [];
        const lr = list_.getBoundingClientRect();
        L.rows = picks.map(r => { const b = r.getBoundingClientRect(); return { x: b.left - lr.left - 10, y: b.top - lr.top, w: b.width + 20 }; });
        const bar_ = $('.em-row', menu), first = L.rows[0];
        bar_.style.display = first ? '' : 'none';
        if (first) { bar_.style.width = first.w + 'px'; bar_.style.height = rh + 'px'; }
        menu.style.display = gone;
        const want = picks.map(r => r.dataset.img).join('|');
        if (peek.dataset.k !== want) { peek.dataset.k = want; peek.innerHTML = picks.map((r, i) => `<img src="${esc1(r.dataset.img)}" alt="" decoding="async"${i ? ' style="opacity:0;visibility:hidden"' : ''}>`).join('') || (list[0].ok ? `<img src="${esc1(list[0].img)}" alt="">` : ''); }
      }

      /* phones: the tilted photo ends above the story's words, however tall they are */
      const shot = $('.em-photo', pin), told = $('.em-story', pin);
      if (shot) shot.style.bottom = mob && told && told.offsetHeight ? told.offsetHeight + (tab ? 64 : 40) + 'px' : '';

      /* the clock page */
      const clock = $('.em-clock', pin), form = $('.em-form', pin);
      if (mob) {
        const fh = form.offsetHeight, d = Math.round(Math.min(cw * .72, ch - bh - fh - 28));
        clock.style.display = d < 120 ? 'none' : '';
        px(clock, Math.round((cw - d) / 2), Math.round(bh + Math.max(4, (ch - bh - fh - d) / 2 - 4)), d, d);
        px(form, 10, ch - fh - 10, cw - 20);
        clock.style.fontSize = d / 21 + 'px';
      } else {
        const d = Math.round(Math.min(ch - bh - 48, cw * .42));
        const fw = Math.round(Math.min(520, cw * .44));
        px(clock, Math.round((cw - fw - d) / 2), Math.round(bh + (ch - bh - d) / 2), d, d);
        px(form, cw - fw - 16, Math.max(bh + 8, Math.round(bh + (ch - bh - form.offsetHeight) / 2)), fw);
        clock.style.fontSize = d / 21 + 'px';
      }
      const mk = (mob ? cw : Math.round(cw * .62)) + 'x' + Math.round(mob ? ch * .5 : ch);
      if (mapBox.dataset.k !== mk) { mapBox.dataset.k = mk; paintMap(mob ? cw : cw * .62, mob ? ch * .5 : ch); }
      /* the ember name */
      const end = $('.cend', pin);
      const lw = cw, lh = Math.round(ch - bh - end.offsetHeight - 8);
      px(litBox, 0, bh, lw, lh);
      const lk = lw + 'x' + lh + (document.fonts && document.fonts.check('900 40px "Schibsted Grotesk"') ? 'f' : ''); // drawn again only for a new size, or once the heavy face is here
      if (litBox.dataset.k !== lk) { litBox.dataset.k = lk; paintLit(lw, Math.max(60, lh)); }
    };
    layout();

    /* ---------- the booking controls on the clock page: real, and carried over to the table plan ---------- */
    const book = { t: M.book, g: 2, d: 0 };
    const hand = $('.em-clock .hand', pin), at = $('.em-at', pin), gn = $('.em-gn', pin);
    const deg = m => (m % 720) / 2;
    const lo = M.o, hiT = Math.max(M.o, M.c - 60);
    $$('.em-form [data-t]', pin).forEach(b => b.addEventListener('click', () => { const was = book.t; book.t = Math.max(lo, Math.min(hiT, book.t + +b.dataset.t)); at.textContent = c12(book.t); gsap.to(hand, { rotation: '+=' + (book.t - was) / 2, duration: .5, ease: 'power3.out' }); }));
    $$('.em-form [data-g]', pin).forEach(b => b.addEventListener('click', () => { book.g = Math.max(1, Math.min(12, book.g + +b.dataset.g)); gn.textContent = book.g; }));
    $$('.em-form [data-d]', pin).forEach(b => b.addEventListener('click', () => { book.d = +b.dataset.d; $$('.em-form [data-d]', pin).forEach(x => x.classList.toggle('on', x === b)); }));
    $('.em-form .go .btn', pin).addEventListener('click', () => {
      document.querySelector(`.dchip[data-d="${book.d}"]`)?.click();
      const out = () => +(document.getElementById('gout')?.textContent || book.g);
      for (let i = 0; i < 12 && out() !== book.g; i++) { const was = out(); document.getElementById(book.g > was ? 'gplus' : 'gminus')?.click(); if (out() === was) break; }
      document.querySelector(`.schip[data-m="${book.t % 1440}"]`)?.click();
    });

    /* a slow sway of the plate on screen, only with a mouse */
    const sway = fine ? els.map(e => gsap.fromTo($('.em-sway', e), { rotation: -1.4 }, { rotation: 1.4, duration: 3.8, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true })) : [];
    let onDish = 0, worldOn = true;
    const run = () => sway.forEach((t, i) => t.paused(i !== onDish || !worldOn || pin.classList.contains('off')));
    new IntersectionObserver(es => { pin.classList.toggle('off', !es[0].isIntersecting); run(); }, { rootMargin: '120px' }).observe(pin);
    /* the site's own nav turns dark-on-light while the pale sky is behind it */
    let underNav = true, light = true;
    const navSky = () => document.body.classList.toggle('em-light', light && underNav);
    new IntersectionObserver(es => { underNav = es[0].isIntersecting; navSky(); }, { rootMargin: '0px 0px -94% 0px' }).observe(pin);

    /* ---------- the scrubbed timeline ---------- */
    paint0(K, { bg: '#c6c3bc', fg: '#26232a', mu: '#514a46', shc: '#c6c3bc' });
    const inner = c => $$('.m > div', c);
    const pages = $$('.em-page', pin);
    gsap.set(cards, { autoAlpha: 0 });
    gsap.set(cards.flatMap(inner), { yPercent: 108 });
    gsap.set(els.slice(1), { autoAlpha: 0 });
    gsap.set(pages, { autoAlpha: 0 });
    gsap.set($$('.em-bg', pin).slice(1), { autoAlpha: 0 });
    gsap.set([skin('gold'), skin('night')], { autoAlpha: 0 });
    gsap.set(heads.slice(1), { autoAlpha: 0 });

    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    const labels = ['hero'], names = ['Scroll'], heat = [[0, 'ember']], who = [0];
    /* one "step" = a headline, a sky for the bar and the nav, a time of day and (on the dish pages) a text block */
    const steps = [{ at: -1, head: heads[0], text: c0, sky: 'day', time: M.times.hero, link: -1 }];
    const step = (at, key, sky, time, text, link = -1) => steps.push({ at, head: $('.h-' + key, pin), text, sky, time, link });
    const mark = (label, name, t, h, i) => { tl.addLabel(label, t); labels.push(label); names.push(name); heat.push(h); who.push(i); };
    const DUR = .5;
    let skyOn = bg('day');
    const covered = []; // [element, time it is fully covered]: not drawn after that (see onUpdate)
    const wall = (name, t) => { const next = bg(name), prev = skyOn; if (next === prev) return; tl.fromTo(next, { autoAlpha: 0 }, { autoAlpha: 1, duration: .3, ease: 'none', immediateRender: false }, t); covered.push([prev, t + .31]); skyOn = next; };
    const skinOn = (name, t) => tl.fromTo(skin(name), { autoAlpha: 0 }, { autoAlpha: 1, duration: .3, ease: 'none', immediateRender: false }, t);
    tl.addLabel('hero', 0);
    let S = .15, shown = 0;
    const many = chapters.length;
    chapters.forEach((m, i) => {
      const dusk = i === many - 1 && many > 1, sky = dusk ? 'night' : i ? 'gold' : 'day';
      step(S + DUR * .4, 'ch' + (i + 1), sky, M.times.ch[many === 2 && i ? 2 : i], cards[i]);
      if (!i) {
        const o = $('.obj', els[0]);
        tl.fromTo(o, { rotation: 0 }, { rotation: -12, duration: DUR * .5, immediateRender: false }, S).to(o, { rotation: 0, duration: DUR * .6, ease: 'power2.out' }, S + DUR * .5);
      } else {
        const a = els[shown], b = els[i], ob = $('.obj', b);
        // they change places where they stand: one turns away as it fades, the next turns in. Neither leaves the card.
        tl.set(b, { autoAlpha: 1, zIndex: 4 + i }, S)
          .fromTo(ob, { x: () => L.ch[0].s * .09, rotation: b.classList.contains('cut') ? 14 : 60, scale: .86, opacity: 0 }, { x: 0, rotation: 0, scale: 1, opacity: 1, duration: DUR * .75, ease: 'power2.out', immediateRender: false }, S + DUR * .25)
          .to($('.obj', a), { x: () => -L.ch[0].s * .09, rotation: -24, scale: .86, opacity: 0, duration: DUR * .5, ease: 'power2.in' }, S)
          .set(a, { autoAlpha: 0 }, S + DUR);
        shown = i;
        if (i === 1) tl.to(board, { rotation: -20, scale: .86, autoAlpha: 0, duration: DUR * .5, ease: 'power2.in' }, S);
        if (dusk) { skinOn('night', S + DUR * .25); wall('night', S + DUR * .25); }
        else { skinOn('gold', S + DUR * .25); wall('gold', S + DUR * .25); }
      }
      const nm = chapters.findIndex(x => x.section === m.section) < i || m.section.length > 16 ? (m.name.length <= 18 ? m.name : m.word) : m.section;
      mark('ch' + (i + 1), nm, S + DUR + .15, [0, 'ember'], i);
      S += 1;
    });
    if (!many) S = .3;

    /* one page of the little site takes over from the last: the old words and pictures leave, the new ground fades in,
       its own words and pictures rise into place. Nothing is ever half way over the card's edge. */
    const P = .48;
    const inside = el => el === world ? [$('.em-stage', pin), $('.em-words', pin)] : [...el.children].filter(e => !e.matches('.coalbg'));
    let prevPage = world;
    const turn = (name, t) => {
      const next = pg(name);
      tl.fromTo(inside(prevPage), { opacity: 1 }, { opacity: 0, duration: .14, ease: 'none', immediateRender: false }, t)
        .fromTo(next, { autoAlpha: 0 }, { autoAlpha: 1, duration: .14, ease: 'none', immediateRender: false }, t + .12)
        .fromTo(inside(next), { opacity: 0, y: 22 }, { opacity: 1, y: 0, duration: .22, ease: 'power2.out', immediateRender: true }, t + .18);
      covered.push([prevPage, t + .28]); prevPage = next;
    };

    if (many) {
      turn('menu', S); wall('night', S);
      step(S + P * .45, 'menu', 'night', M.times.menu, null, 0);
      const menu = pg('menu'), row = $('.em-row', menu);
      tl.fromTo(row, { x: () => L.rows[0]?.x || 0, y: () => L.rows[0]?.y || 0 }, { x: () => L.rows[0]?.x || 0, y: () => L.rows[0]?.y || 0, duration: .01, immediateRender: true }, 0);
      tl.fromTo(row, { autoAlpha: 0 }, { autoAlpha: 1, duration: .1, immediateRender: true }, S + .56);
      [1, 2].forEach((k, j) => {
        const t = S + .66 + j * .34;
        tl.to(row, { x: () => (L.rows[k] || L.rows[L.rows.length - 1])?.x || 0, y: () => (L.rows[k] || L.rows[L.rows.length - 1])?.y || 0, duration: .22 }, t);
        const im = $$('.em-peek img', menu)[k];
        if (im) tl.fromTo(im, { autoAlpha: 0, scale: .82, rotation: 24 }, { autoAlpha: 1, scale: 1, rotation: 0, duration: .2, ease: 'power2.out', immediateRender: false }, t + .05);
      });
      mark('menu', 'Menu', S + .85, [0, 'ember'], 0);
      S += 1.35;
    }

    turn('story', S); wall('coal', S);
    step(S + P * .45, 'story', 'coal', M.times.story, null, 1);
    const photo = $('.em-photo', pin);
    if (photo) tl.fromTo(photo, { rotation: 14, yPercent: 46 }, { rotation: 3, yPercent: 0, duration: .7, ease: 'power3.out', immediateRender: false }, S + .22);
    mark('story', 'Our story', S + .78, [.12, 'ember'], 0);
    S += 1.05;

    turn('book', S); wall('tan', S);
    step(S + P * .45, 'book', 'gold', M.book, null, -1);
    tl.fromTo(hand, { rotation: deg(M.o) }, { rotation: () => { const span = (book.t - M.o) / 2; return deg(M.o) + span; }, duration: .6, ease: 'power2.inOut', immediateRender: true }, S + .3);
    mark('book', 'Book', S + .95, [0, 'ember'], 0);
    S += 1.15;

    turn('find', S); wall('dusk', S);
    step(S + P * .45, 'find', 'night', M.times.find, null, 2);
    tl.fromTo($('.em-map canvas', pin) || mapBox, { scale: 1.25 }, { scale: 1, duration: .8, ease: 'power2.out', immediateRender: false }, S);
    mark('find', 'Find us', S + .7, [0, 'ember'], 0);
    S += .95;

    turn('end', S); wall('fire', S);
    step(S + P * .45, 'end', 'coal', M.times.end, null, -1);
    tl.fromTo(litBox, { autoAlpha: .55, scale: 1.1 }, { autoAlpha: 1, scale: 1, duration: .6, ease: 'power2.out', immediateRender: true }, S + .2);
    tl.addLabel('end', S + .9).to({}, { duration: .55 }, S + .9);
    labels.push('end'); names.push('Visit'); heat.push([.18, 'ember']); who.push(0);

    /* phones: the hero plate sits under the big name, then settles into the chapter's place */
    if (many) tl.fromTo([els[0], board, props], { x: () => L.hero.x - L.ch[0].x, y: () => L.hero.y - L.ch[0].y, scale: () => L.hero.s / L.ch[0].s }, { x: 0, y: 0, scale: 1, duration: () => K.mob ? .2 : DUR, ease: 'power2.inOut', immediateRender: true }, .15);

    /* ---------- words on their own short clock: wherever the page stops, a whole headline and a whole text ---------- */
    const tm = $('.em-bar b', pin), ic = $('.em-bar .ic i', pin), lks = $$('.em-bar .lk span', pin);
    let now = 0;
    const setSky = s => {
      card.dataset.sky = s.sky; pin.dataset.sky = s.sky;
      light = s.sky === 'day' || s.sky === 'gold'; navSky();
      tm.textContent = c12(s.time); ic.style.transform = `rotate(${(s.time % 720) / 2}deg)`;
      lks.forEach((l, i) => l.classList.toggle('on', i === s.link));
      pin.style.setProperty('--cntb', light ? '#26232a' : '#ffe2a8'); pin.style.setProperty('--cntc', light ? '#4d4642' : '#cdbba2');
    };
    setSky(steps[0]);
    const swapHead = (a, b) => {
      const q = e => [$('.s', e), $('.bl', e)];
      heads.forEach(h => { if (h !== a && h !== b) { gsap.killTweensOf(q(h)); gsap.set(h, { autoAlpha: 0 }); } });
      const [as, ab] = q(a), [bs, bb] = q(b);
      gsap.killTweensOf([as, ab, bs, bb]);
      gsap.to(as, { opacity: 0, duration: .14, ease: 'none' });
      gsap.fromTo(ab, { opacity: .9 }, { opacity: 0, duration: .24, ease: 'power1.in', onComplete: () => gsap.set(a, { autoAlpha: 0 }) });
      gsap.set(b, { autoAlpha: 1 });
      gsap.fromTo(bs, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: .42, delay: .2, ease: 'power2.out' });
      gsap.fromTo(bb, { opacity: 0 }, { keyframes: [{ opacity: 1, duration: .18 }, { opacity: 0, duration: .3 }], delay: .08 });
    };
    const swap = k => {
      const A = steps[now], Bn = steps[k], dir = k > now ? 1 : -1;
      now = k;
      setSky(Bn);
      if (A.head !== Bn.head) swapHead(A.head, Bn.head);
      const a = A.text, b = Bn.text;
      if (a === b) return;
      [c0, ...cards].forEach(e => { gsap.killTweensOf(e === c0 ? e : inner(e)); if (e !== a && e !== b) gsap.set(e, { autoAlpha: 0 }); });
      if (a === c0) gsap.to(c0, { y: -40 * dir, autoAlpha: 0, duration: .2, ease: 'power2.in' });
      else if (a) gsap.to(inner(a), { yPercent: -108 * dir, duration: .2, stagger: .012, ease: 'power2.in', onComplete: () => gsap.set(a, { autoAlpha: 0 }) });
      if (b === c0) gsap.to(c0, { y: 0, autoAlpha: 1, duration: .5, delay: .18, ease: 'power3.out' });
      else if (b) { gsap.set(b, { autoAlpha: 1 }); gsap.fromTo(inner(b), { yPercent: 108 * dir }, { yPercent: 0, duration: .55, delay: .2, stagger: .05, ease: 'expo.out' }); }
    };
    tl.eventCallback('onUpdate', () => {
      const t = tl.time(); let k = 0; steps.forEach((s, j) => { if (t >= s.at) k = j; });
      if (k !== now) swap(k);
      if (now && steps[now].head === $('.h-book', pin)) { const h = gsap.getProperty(hand, 'rotation'), m = Math.round((M.o + (h - deg(M.o)) * 2) / 30) * 30, s = c12(m); if (at.textContent !== s) at.textContent = s; }
      for (const c of covered) { const hide = t > c[1]; if (hide !== !!c[2]) { c[2] = hide; c[0].style.display = hide ? 'none' : ''; if (c[0] === world) { worldOn = !hide; run(); } } }
    });

    const redo = () => { layout(); ScrollTrigger.refresh(); }; // the fonts only change the words; the textures stay
    document.fonts && document.fonts.load && Promise.all([document.fonts.load('800 40px "Schibsted Grotesk"'), document.fonts.load('900 40px "Schibsted Grotesk"'), document.fonts.load('500 20px "Schibsted Grotesk"')]).then(redo, () => {});
    let sized = K.W + 'x' + K.H;
    return {
      tl, labels, names, heat,
      measure: () => { const s = K.W + 'x' + K.H; layout(); sized = s; },
      imgs: [...$$('img', pin)],
      onChapter: i => { onDish = who[i] || 0; run(); },
      preIntro: () => { gsap.set($('.obj', els[0]), { x: () => K.mob ? 0 : 160, rotation: -60, scale: .72, autoAlpha: 0 }); gsap.set([board, props], { autoAlpha: 0 }); gsap.set(card, { y: 60, autoAlpha: 0 }); },
      intro: () => gsap.timeline().to(card, { y: 0, autoAlpha: 1, duration: 1.1, ease: 'expo.out' })
        .fromTo($('.h-hero .bl', pin), { opacity: 1 }, { opacity: 0, duration: .8, ease: 'power1.inOut' }, 0).fromTo($('.h-hero .s', pin), { opacity: 0 }, { opacity: 1, duration: .8, ease: 'power1.inOut' }, .15)
        .to([board, props], { autoAlpha: 1, duration: .7, ease: 'power2.out' }, .1)
        .to($('.obj', els[0]), { x: 0, rotation: 0, scale: 1, autoAlpha: 1, duration: 1.5, ease: 'expo.out' }, .15)
    };
  }
};
})();

(() => {
const { STAGES, B, paint0, feature, pic, closer, esc1 } = window.SX;
/* ===================== CHAR: a plate "music player" on pale sage marble (reference v4, pass 3) =====================
   One top-down plate, big, high in the middle. Under it the player: the dish as the track title, its section as the
   artist line, a third line with price and description, a heart, a progress bar with times and shuffle / previous /
   play / next / repeat (real buttons: they step the same timeline the scroll does). Scrolling is "next track": the
   plate empties to the bare sage plate and the next dish drops in with a small spin.
   Desktop: the property is the "album" in the left column, the queue of tracks in the right one.
   Phone: the hero's track title is the property's name, then each dish takes its place.
   Ending: the other plates are laid on the table and the closing card takes the player's place.
   The property's own dishes (SX.feature); ordinary photos sit inside the plate, cut-outs lie on it. */
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const PLATES = ['wood', 'stripe', 'rose', 'mint', 'cream'];

const dishes = D => {
  const all = feature(D, 4), ok = all.filter(m => m.ok);
  return ok.length ? ok : all; // no photo anywhere: the plates carry the names instead
};

/* a title on one line or two balanced ones */
const splits = s => {
  const t = String(s || '').trim(), w = t.split(/\s+/);
  let best = null;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), n = Math.max(a.length, b.length);
    if (!best || n < best.n) best = { n, lines: [a, b] };
  }
  return best ? [[t], best.lines] : [[t]];
};
const words = a => a.map(l => `<span class="w"><span>${esc1(l)}</span></span>`).join('');
/* one masked line: .ex leaves at the ending, .in changes with the tracks */
const ln = (html, cls = '') => `<div class="ln ${cls}"><div class="ex"><div class="in">${html}</div></div></div>`;

const I = {
  shuffle: '<path d="M3 7h3.5c2 0 3.4 1.2 4.5 3l2 4c1.1 1.8 2.5 3 4.5 3H21M3 17h3.5c1.3 0 2.4-.6 3.3-1.6M13.5 8.6C14.6 7.6 15.8 7 17.500 7H21M18.500 4.500 21 7l-2.500 2.500M18.500 14.500 21 17l-2.500 2.500" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/>',
  prev: '<path d="M5 5h2.600v14H5zM19.500 5v14L9 12z" fill="currentColor"/>',
  next: '<path d="M16.400 5H19v14h-2.600zM4.500 5 15 12 4.500 19z" fill="currentColor"/>',
  play: '<path class="i-play" d="M8 5v14l11.500-7z" fill="currentColor"/><path class="i-pause" d="M7 5h3.400v14H7zM13.600 5H17v14h-3.400z" fill="currentColor"/>',
  repeat: '<path d="M17 6H7a3.500 3.500 0 0 0-3.500 3.500v5A3.500 3.500 0 0 0 7 18h10a3.500 3.500 0 0 0 3.500-3.500v-3M14.500 3.500 17.500 6l-3 2.500" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/>',
  heart: '<path d="M12 20s-7.500-4.600-9-9.400C2 7.500 4 4.800 7 4.800c2.100 0 3.900 1.300 5 3.100 1.100-1.800 2.900-3.100 5-3.100 3 0 5 2.700 4 5.800C19.500 15.400 12 20 12 20z" stroke="currentColor" stroke-width="1.700" stroke-linejoin="round"/>'
};
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
const ctl = (k, label) => `<button type="button" class="cr-b cr-${k}" data-act="${k}" aria-label="${label}">${svg(k)}</button>`;
const mark = m => m.veg === true ? '<i class="cr-veg v" title="Vegetarian"></i>' : m.veg === false ? '<i class="cr-veg n" title="Non-veg"></i>' : '';

const plate = (K, m, kind, extra = '') => {
  const food = m && m.ok ? (m.cut ? pic(m, 'plate', { cls: 'cr-cut' }) : pic(m, 'plate', { cls: 'cr-ph' }))
    : m ? `<b class="cr-noph">${esc1(m.name)}</b>` : '';
  return `<div class="cr-plate p-${kind}${m && m.cut ? ' has-cut' : ''}"${extra}><i class="cr-well"></i>${food}</div>`;
};

STAGES.char = {
  html: (D, K) => {
    const list = dishes(D), n = list.length;
    const secs = (D.menu || []).map(c => c.name);
    const line = D.headline || secs.slice(0, 3).join(' · ');
    const tag = D.tagline || (D.cuisines || []).join(' · ');
    const first = list[0];
    const sub = m => [m.price > 0 ? K.inr(m.price) : '', m.desc || (m.veg === true ? 'Vegetarian' : m.veg === false ? 'Non-veg' : '')].filter(Boolean).join(' · ');
    const track = (m, i) => `<div class="cr-tk t${i}">
      ${ln(`<h2 class="cr-title">${esc1(m.name)}</h2>`, 'l-title')}
      ${ln(`<p class="cr-artist">${esc1(m.section)}</p>`)}
      ${ln(`<p class="cr-sub">${mark(m)}<span>${esc1(sub(m))}</span></p>`)}
    </div>`;
    const row = (m, i) => `<li>${ln(`<button type="button" class="cr-row" data-i="${i}">
        <span class="cr-th p-${PLATES[i % PLATES.length]}">${m.ok ? `<img src="${esc1(m.img)}" alt="" decoding="async"${m.cut ? ' class="cut"' : ''}>` : ''}</span>
        <span class="cr-rn"><b>${esc1(m.name)}</b><small>${esc1(m.section)}</small></span>
        <span class="cr-rp">${m.price > 0 ? K.inr(m.price) : ''}</span><span class="cr-eq" aria-hidden="true"><i></i><i></i><i></i></span></button>`)}</li>`;
    /* the plates of the ending: the other tracks, then bare ones */
    const spread = [0, 1, 2].map(k => {
      const j = n - 2 - k;
      return `<div class="cr-mini m${k}"><div class="cr-mi"><i class="cr-shadow"></i>${j >= 0 ? plate(K, list[j], PLATES[j % PLATES.length]) : plate(K, null, k === 2 ? 'cream' : 'sage')}</div></div>`;
    }).join('');
    return `
  <div class="cr-spread" data-sc aria-hidden="true">${spread}</div>
  <div class="cr-stage">
    <i class="cr-shadow" aria-hidden="true"></i>
    ${plate(K, null, 'sage', ' data-bare aria-hidden="true"')}
    ${list.map((m, i) => `<div class="cr-dish d${i}"><div class="cr-drop"><div class="cr-spin">${plate(K, m, PLATES[i % PLATES.length])}</div></div></div>`).join('')}
  </div>
  <div class="c0 cr-album">
    ${ln(`<p class="cr-k fade">${esc1(tag)}</p>`, 'l-tag')}
    ${ln(`<h1 class="cr-name">${words(splits(D.name)[0])}</h1>`, 'l-name')}
    ${line ? ln(`<p class="cr-line fade">${esc1(line)}</p>`, 'l-line') : ''}
    ${first ? ln(`<p class="cr-now fade">${mark(first)}<span>${esc1(first.name)}${first.price > 0 ? ' · ' + K.inr(first.price) : ''}</span></p>`, 'l-now') : ''}
  </div>
  <div class="c0 cr-cta">${ln(`<div class="ctas fade">${B('#tables', 'Book a table', 'dark')}${B('#menu', 'See the menu', 'ghost')}</div>`)}</div>
  <div class="cr-player">
    <div class="cr-titles">${list.map(track).join('')}</div>
    <div class="cr-deckctl">
      <button type="button" class="cr-heart" aria-label="Like this dish" aria-pressed="false">${svg('heart')}</button>
      <div class="cr-bar" aria-hidden="true"><i class="cr-fill"></i><i class="cr-knob"></i></div>
      <div class="cr-times" aria-hidden="true"><span class="cr-now-t">0:00</span><span class="cr-tot">0:00</span></div>
      <div class="cr-ctl">${ctl('shuffle', 'Pick a dish for me')}${ctl('prev', 'Previous dish')}${ctl('play', 'Play the dishes')}${ctl('next', 'Next dish')}${ctl('repeat', 'Back to the first dish')}</div>
    </div>
  </div>
  <aside class="cr-queue" data-sc aria-label="Featured dishes">${ln('<p class="cr-qh">Up next</p>')}<ul>${list.map(row).join('')}</ul></aside>
  ${closer(D, { cls: 'cr-end' })}`;
  },
  init(K) {
    const { pin, $, $$ } = K;
    const list = dishes(K.D), n = list.length;
    const el = {
      stage: $('.cr-stage', pin), album: $('.cr-album', pin), cta: $('.cr-cta', pin), player: $('.cr-player', pin), titles: $('.cr-titles', pin),
      ctl: $('.cr-deckctl', pin), bar: $('.cr-bar', pin), fill: $('.cr-fill', pin), knob: $('.cr-knob', pin), time: $('.cr-now-t', pin), queue: $('.cr-queue', pin),
      end: $('.cend', pin), name: $('.cr-name', pin), heart: $('.cr-heart', pin), play: $('.cr-play', pin)
    };
    const dish = $$('.cr-dish', pin), tk = $$('.cr-tk', pin), rows = $$('.cr-row', pin), minis = $$('.cr-mini', pin);
    const total = n * 84; // the player's "running time": decoration, it follows the scroll
    const mmss = s => Math.floor(s / 60) + ':' + K.pad2(s % 60);
    $('.cr-tot', pin).textContent = mmss(total);

    /* the closing card: its lines roll in like the track titles */
    $$(':scope > *', el.end).forEach(c => { const m = document.createElement('div'), e = document.createElement('div'), i = document.createElement('div'); m.className = 'ln'; e.className = 'ex'; i.className = 'in'; c.replaceWith(m); i.append(c); e.append(i); m.append(e); });
    const endName = el.end.querySelector('.en');

    /* ---------- where everything goes ---------- */
    const at = (e, o) => { for (const k in o) e.style[k] = typeof o[k] === 'number' ? Math.round(o[k]) + 'px' : o[k]; };
    /* a title as large as the width allows, up to max, on one line or two */
    const fit = (h, maxW, max, min) => {
      let best = null;
      for (const ls of splits(h.dataset.t)) {
        h.style.fontSize = '100px'; h.innerHTML = words(ls);
        const w = Math.max(...[...h.children].map(c => c.offsetWidth)) || 1;
        const fs = Math.min(100 * maxW / w, max);
        if (!best || fs > best.fs * 1.18) best = { fs, ls };
      }
      h.innerHTML = words(best.ls); h.style.fontSize = Math.floor(Math.max(min, best.fs) * 0.99) + 'px';
    };
    el.name.dataset.t = K.D.name; endName.dataset.t = K.D.name;
    let barW = 0;
    /* a track title shrinks to one line; a very long one takes two */
    const fitTitle = (h, maxW, base) => {
      h.style.whiteSpace = 'nowrap'; h.style.fontSize = base + 'px';
      const w = h.scrollWidth;
      if (w > maxW) {
        const fs = Math.floor(base * maxW / w);
        if (fs >= base * 0.74) h.style.fontSize = fs + 'px';
        else { h.style.whiteSpace = 'normal'; h.style.fontSize = Math.round(base * 0.82) + 'px'; }
      }
    };

    let laid = '', soon = 0;
    const layout = () => {
      const key = [K.W, K.H, document.fonts ? document.fonts.status : ''].join();
      if (key === laid) { render(true); return; }
      laid = key;
      const W = K.W, H = K.H, mob = K.mob;
      const pad = clamp(W * 0.05, 18, 80), top = mob ? 72 : 80;
      pin.classList.toggle('cr-mob', mob);
      let PW = mob ? Math.min(W - pad * 2, 620) : clamp(Math.min(H * 0.6, W * 0.38), 360, 520);
      let slot = 0, ph = 0, D = 0, ctaH = 0;
      const sizePlayer = () => {
        el.player.style.width = Math.round(PW) + 'px';
        tk.forEach(t => fitTitle(t.querySelector('.cr-title'), PW - 56, mob ? clamp(W * 0.062, 24, 34) : clamp(H * 0.032, 26, 34)));
        slot = Math.max(...tk.map(t => t.offsetHeight));
        if (mob) {
          el.album.style.width = Math.round(PW - 56) + 'px';
          fit(el.name, PW - 56, clamp(W * 0.17, 56, 96), 40);
          slot = Math.max(slot, el.album.offsetHeight);
        }
        el.titles.style.height = Math.ceil(slot) + 'px';
        el.heart.style.top = (4 - Math.ceil(slot)) + 'px';
        ph = el.player.offsetHeight;
      };
      sizePlayer();
      if (mob) {
        ctaH = el.cta.offsetHeight;
        const bm = H < 720 ? 12 : 24;
        D = Math.max(200, Math.min(W * 0.86, H - top - bm - ph - ctaH - 36, 680));
        const free = Math.max(0, H - top - bm - D - ph - ctaH - 24);
        const y = top + Math.min(free * 0.45, 72), py = y + D + 24 + Math.max(0, free - Math.min(free * 0.45, 72)) * 0.4;
        at(el.stage, { left: (W - D) / 2, top: y, width: D, height: D });
        at(el.player, { left: (W - PW) / 2, top: py });
        at(el.album, { left: (W - PW) / 2, top: py });
        at(el.cta, { left: (W - PW) / 2, top: Math.min(H - bm - ctaH, py + ph + 16), width: PW });
        at(el.end, { left: (W - PW) / 2, top: y + D + 16 + Math.max(0, (H - bm - y - D - 16 - el.end.offsetHeight) * 0.35), width: PW });
      } else {
        const bm = 20;
        D = Math.max(260, Math.min(H - top - bm - ph - 12, W * 0.46, 760));
        PW = clamp(D * 0.94, 360, 540); sizePlayer();
        D = Math.max(260, Math.min(H - top - bm - ph - 12, W * 0.46, 760));
        const y = top + Math.max(0, H - top - bm - D - 12 - ph) * 0.4, cy = y + D / 2;
        const colW = (W - Math.max(D, PW)) / 2 - pad - 32;
        at(el.stage, { left: (W - D) / 2, top: y, width: D, height: D });
        at(el.player, { left: (W - PW) / 2, top: y + D + 12 });
        el.album.style.width = Math.round(colW) + 'px';
        fit(el.name, colW, clamp(colW * 0.42, 96, 176), 48);
        el.cta.style.width = Math.round(colW) + 'px';
        const ah = el.album.offsetHeight, ch = el.cta.offsetHeight, ay = Math.max(top + 8, cy - (ah + ch + 24) / 2);
        at(el.album, { left: pad, top: ay });
        at(el.cta, { left: pad, top: ay + ah + 24 });
        const qW = Math.min(colW, 340);
        at(el.queue, { left: W - pad - qW, width: qW });
        at(el.queue, { top: Math.max(top + 8, cy - el.queue.offsetHeight / 2) });
        at(el.end, { left: (W - PW) / 2, top: y + D + 12, width: PW });
        /* the ending's plates, in the two side columns */
        const L = pad + colW / 2, R = W - pad - colW / 2, m = Math.min(colW * 0.94, D * 0.62);
        const spot = [[R - m * 0.02, cy - D * 0.04, m], [L - m * 0.04, cy - D * 0.2, m * 0.86], [L + m * 0.14, cy + D * 0.34, m * 0.66]];
        minis.forEach((e, k) => {
          const [x, cyy, s] = spot[k], yy = clamp(cyy, top + 8 + s / 2, H - 16 - s / 2);
          at(e, { left: x - s / 2, top: yy - s / 2, width: s, height: s });
          e.style.setProperty('--D', Math.round(s) + 'px');
        });
      }
      el.stage.style.setProperty('--D', Math.round(D) + 'px');
      fit(endName, el.end.clientWidth || PW, mob ? clamp(H * 0.08, 48, 76) : clamp(H * 0.07, 48, 80), 30);
      barW = el.bar.clientWidth;
      render(true);
    };

    /* ---------- the player follows the timeline ---------- */
    let tl = null, lastS = -1, lastX = -1;
    const render = force => {
      if (!tl || !barW) return;
      const p = tl.progress(), x = Math.round(p * barW * 2) / 2, s = Math.round(p * total / 4) * 4; // the clock ticks in steps: new text is a layout
      if (force || x !== lastX) {
        lastX = x;
        el.fill.style.transform = `scaleX(${p.toFixed(4)})`;
        el.knob.style.transform = `translate3d(${x}px,0,0)`;
      }
      if (force || s !== lastS) { lastS = s; el.time.textContent = mmss(s); }
    };

    paint0(K, { bg: '#d9e2da', fg: '#101211', mu: '#545e57', shc: '#d9e2da' });
    gsap.set(dish.slice(1), { autoAlpha: 0 });
    gsap.set(tk.slice(1), { autoAlpha: 0 });
    gsap.set($$('.ln .in', el.end), { yPercent: 125 });
    gsap.set(minis, { autoAlpha: 0 });

    /* ---------- the scrubbed timeline: hero (track 1), one move per next track, the ending ---------- */
    tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.inOut' }, onUpdate: () => render() });
    const labels = ['hero'], names = ['Scroll'], heat = [[0, 'ember']];
    const STEP = 1.2, MOVE = 0.8, FIRST = 0.3;
    const F = (e, a, b, t) => tl.fromTo(e, a, Object.assign({ immediateRender: false }, b), t);
    const out = (e, t, sel = '.in') => { const x = $$(sel, e); if (x.length) F(x, { yPercent: 0 }, { yPercent: -125, duration: 0.14, stagger: 0.01, ease: 'power2.in' }, t); };
    const into = (e, t) => { const x = $$('.ln .in', e); F(x, { yPercent: 125 }, { yPercent: 0, duration: 0.2, stagger: 0.012, ease: 'power3.out' }, t); };
    const T = FIRST + (n - 1) * STEP;
    tl.addLabel('hero', 0);
    for (let i = 1; i < n; i++) {
      const t = FIRST + (i - 1) * STEP, a = dish[i - 1], b = dish[i];
      // the plate empties: the dish shrinks and spins away, leaving the bare sage plate
      F(a, { scale: 1, rotation: 0 }, { scale: 0.46, rotation: 70, duration: 0.34, ease: 'power2.in' }, t);
      tl.set(a, { autoAlpha: 0 }, t + 0.34);
      // then the next one drops onto it: a cut, so no frame shows a see-through plate
      F(b, { scale: 1.13, rotation: -80 }, { scale: 1, rotation: 0, duration: 0.46, ease: 'back.out(1.3)' }, t + 0.44);
      tl.set(b, { autoAlpha: 1 }, t + 0.44);
      if (i === 1) { out(el.album, t + 0.1); out(tk[0], t + 0.1); }
      else out(tk[i - 1], t + 0.1);
      tl.set(tk[i - 1], { autoAlpha: 0 }, t + 0.3).set(tk[i], { autoAlpha: 1 }, t + 0.34);
      into(tk[i], t + 0.36);
      tl.addLabel('d' + i, t + MOVE + 0.08);
      labels.push('d' + i); names.push(list[i].section); heat.push([0, 'ember']);
    }
    /* the ending: the columns and the player leave, the other plates are laid down, the card arrives */
    out(el.album, T, '.ex'); out(el.cta, T, '.ex'); out(el.queue, T, '.ex');
    out(tk[n - 1], T);
    F(el.ctl, { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: 40, duration: 0.2, ease: 'power2.in' }, T);
    tl.set([el.album, el.cta, el.queue, tk[n - 1]], { autoAlpha: 0 }, T + 0.2);
    minis.forEach((m, k) => {
      const t = T + 0.08 + k * 0.07;
      F(m, { scale: 1.25, rotation: k % 2 ? 70 : -70 }, { scale: 1, rotation: k % 2 ? 8 : -8, duration: 0.5, ease: 'back.out(1.2)' }, t);
      tl.set(m, { autoAlpha: 1 }, t);
    });
    tl.set(el.end, { autoAlpha: 1 }, T + 0.14);
    into(el.end, T + 0.16);
    tl.addLabel('end', T + 0.86).to({}, { duration: 0.85 }, T + 0.86);
    labels.push('end'); names.push('Visit'); heat.push([0, 'ember']);

    /* ---------- the buttons step the same scroll ---------- */
    let chapter = 0, timer = 0;
    const track = () => Math.min(chapter, n - 1);
    const jump = i => { const d = $$('.cnt .dots button', pin)[clamp(i, 0, labels.length - 1)]; d && d.click(); };
    const liked = new Set();
    const mark = () => {
      const t = track();
      rows.forEach((r, i) => { r.classList.toggle('on', i === t); if (i === t) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current'); });
      el.heart.setAttribute('aria-pressed', liked.has(t) ? 'true' : 'false');
    };
    const stop = () => { clearInterval(timer); timer = 0; el.play.classList.remove('on'); el.play.setAttribute('aria-label', 'Play the dishes'); };
    const play = () => {
      el.play.classList.add('on'); el.play.setAttribute('aria-label', 'Pause');
      let at = chapter >= labels.length - 1 ? -1 : chapter;
      jump(++at);
      timer = setInterval(() => { if (at >= labels.length - 1 || !K.on || document.hidden) stop(); else jump(++at); }, 2600);
    };
    el.player.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const a = b.dataset.act;
      if (b === el.heart) { const t = track(); liked.has(t) ? liked.delete(t) : liked.add(t); mark(); return; }
      if (a === 'play') { timer ? stop() : play(); return; }
      stop();
      if (a === 'prev') jump(chapter - 1);
      else if (a === 'next') jump(chapter + 1);
      else if (a === 'repeat') jump(0);
      else if (a === 'shuffle') { const o = [...Array(n).keys()].filter(i => i !== track()); if (o.length) jump(o[Math.random() * o.length | 0]); }
    });
    el.queue.addEventListener('click', e => { const b = e.target.closest('.cr-row'); if (b) { stop(); jump(+b.dataset.i); } });
    ['wheel', 'touchstart'].forEach(ev => addEventListener(ev, e => { if (timer && !el.player.contains(e.target)) stop(); }, { passive: true }));
    mark();

    layout();
    document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { if (!soon) soon = requestAnimationFrame(() => { soon = 0; laid = ''; layout(); }); });
    /* app.js measures on 'resize', while the pinned box still has its old size: measure again once it has been re-laid */
    ScrollTrigger.addEventListener('refresh', () => {
      if (pin.clientWidth === K.W && pin.clientHeight === K.H) return;
      K.W = pin.clientWidth; K.H = pin.clientHeight; K.mob = K.W <= 900; layout();
    });

    /* the first dish drops onto the bare plate. The intro only touches elements the scrubbed timeline never does:
       a refresh reverts the timeline's own targets to what they were when it first met them */
    const drop = dish[0] && dish[0].querySelector('.cr-drop');
    const inCtl = $$('.cr-bar, .cr-times, .cr-ctl, .cr-heart', pin), inTx = $$('.cr-tk.t0 .ex, .cr-queue .in', pin);
    return {
      tl, labels, names, heat, measure: layout,
      onChapter: i => { chapter = i; mark(); },
      imgs: [...$$('img', pin)],
      preIntro: () => { gsap.set(drop, { autoAlpha: 0, scale: 1.14, rotation: -100 }); gsap.set(inCtl, { opacity: 0 }); gsap.set(inTx, { yPercent: 125 }); },
      intro: () => gsap.timeline()
        .to(inCtl, { opacity: 1, duration: 0.6, ease: 'power2.out' }, 0.1)
        .to(drop, { autoAlpha: 1, duration: 0.25, ease: 'none' }, 0.55)
        .to(drop, { scale: 1, rotation: 0, duration: 1.2, ease: 'back.out(1.25)' }, 0.55)
        .to(inTx, { yPercent: 0, duration: 0.8, stagger: 0.05, ease: 'power3.out' }, 0.5)
    };
  }
};
})();

(() => {
const { STAGES, B, pal, feature, word, closer, esc1 } = window.SX;
/* ===================== BERRY: flat flavour blocks, giant condensed words, the dish big in front =====================
   hero (raspberry): the property's name as a giant word, its biggest dish in front, two more beside it
   a (mango): that dish's word, the dish bigger, a counter for its section, price + Add to order
   b (mint):   the second dish: a tilted chunky heading, the dish huge, a price stamp
   menu (blueberry): an open card with one section's rows (each row adds to the order)
   build (bubblegum): a plate; dishes drop from the chips onto it and the total climbs
   end (vanilla):the name in chunky 3-D letters with the dishes around, Book a table / See the menu
   Every dish, word, price and section is the property's own (SX.feature). The colour block rises behind the dishes,
   which leave to the left while the next arrives from the right, so there is always a subject on screen. */

const PROTEIN = /^(chicken|mutton|paneer|veg|egg|fish|prawn|beef|lamb|pork)$/i;
const FILLER = /^(the|a|an|and|with|our|house|special|classic|fresh|hot|cold|of|chef'?s?|signature|style)$/i;
const bigWord = name => { // one word for the block's giant letters: the whole name when it is short
  const n = String(name).trim();
  if (n.length <= 11) return n;
  let ws = n.split(/[\s\-–&,()]+/).filter(w => w && !FILLER.test(w));
  const own = ws.filter(w => !PROTEIN.test(w) && w.length >= 4);
  if (own.length) ws = own;
  return ws.reduce((best, w) => w.length >= best.length ? w : best, '') || word(n);
};
const split = (s, max) => { // words into at most `max` even lines
  const ws = String(s).trim().split(/\s+/);
  const want = Math.min(max, ws.length, Math.max(1, Math.ceil(String(s).length / 10)));
  if (want < 2) return [ws.join(' ')];
  const per = String(s).length / want, out = [''];
  ws.forEach(w => {
    const cur = out[out.length - 1];
    if (cur && out.length < want && cur.length + w.length / 2 > per) out.push(w);
    else out[out.length - 1] = cur ? cur + ' ' + w : w;
  });
  return out;
};
const linesHTML = a => a.map(l => `<span class="ln">${esc1(l)}</span>`).join('');
const short = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const stop = s => { s = String(s || '').trim(); return !s || /[.!?…]$/.test(s) ? s : s + '.'; };

const idOf = (D, m) => { // the menu's own id for a dish, so "Add to order" is the page's own button
  for (let ci = 0; ci < D.menu.length; ci++) {
    if (D.menu[ci].name !== m.section) continue;
    const mi = D.menu[ci].items.findIndex(x => x.name === m.name);
    if (mi >= 0) return `m${ci}-${mi}`;
  }
  return '';
};

const pick = D => {
  const all = feature(D, 9);
  const [a, b, c] = all;
  // the open card: the section with the most photographed dishes
  const secs = (D.menu || []).filter(s => s.items.length);
  const score = s => s.items.filter(x => x.image_url).length * 10 + Math.min(9, s.items.length);
  const sec = secs.slice().sort((x, y) => score(y) - score(x))[0];
  const rows = sec ? all.concat(feature(D, 99)).filter((m, i, l) => m.section === sec.name && l.findIndex(x => x.name === m.name && x.section === m.section) === i).sort((x, y) => y.ok - x.ok).slice(0, 4) : [];
  const main = b && b.ok ? b : a;
  const pool = all.filter(m => m !== main).sort((x, y) => y.ok - x.ok).slice(0, 6);
  return { all, a, b, c, sec, rows, main, pool, picks: pool.slice(0, Math.min(3, pool.length)), build: pool.length >= 2 };
};

/* one dish: a cut-out stands free on the block, an ordinary photo is a round plate, no photo is its word on a plate */
const dish = (m, cls, o = {}) => {
  if (!m) return '';
  const pic = !m.ok ? `<span class="bd-plate word"><b style="--n:${Math.max(4, String(bigWord(m.name)).length)}">${esc1(bigWord(m.name))}</b></span>`
    : m.cut ? `<img class="bd-cut" src="${esc1(m.img)}" alt="${esc1(o.alt != null ? o.alt : m.name)}" decoding="async">`
      : `<span class="bd-plate"><img src="${esc1(m.img)}" alt="${esc1(o.alt != null ? o.alt : m.name)}" decoding="async"></span>`;
  return `<div class="bd ${cls} ${!m.ok ? 'none' : m.cut ? 'cut' : 'round'}"><div class="bd-in">${m.cut ? '<i class="bd-sh" aria-hidden="true"></i>' : ''}<div class="bd-spin">${pic}</div></div></div>`;
};
const add = (D, m, text = 'Add to order', cls = '') => `<button type="button" class="be-add ${cls}" data-add="${idOf(D, m)}" aria-label="Add ${esc1(m.name)} to the order"><span>${text}</span></button>`;
const giant = lines => ['', ' bw-f'].map(f => `<div class="bw${f}" aria-hidden="true"><span class="bw-m"><span class="bw-t">${linesHTML(lines)}</span></span></div>`).join('');

const html = (D, K) => {
  const P = pick(D), { a, b, c } = P;
  const total = (D.menu || []).reduce((n, s) => n + s.items.length, 0);
  const secs = (D.menu || []).map(s => s.name);
  const lede = D.headline || D.tagline || (D.cuisines || []).join(' · ');
  const money = m => m.price > 0 ? K.inr(m.price) : '';
  let nameLines = split(D.name, 3);
  const nameWords = String(D.name).trim().split(/\s+/);
  if (innerWidth <= 600 && nameWords.length === 2 && nameLines.length === 1) nameLines = nameWords; // a phone stacks a two-word name: twice the letters
  const inSec = m => (D.menu.find(s => s.name === m.section) || { items: [] }).items.length;

  const hero = `<section class="be-ch ch-hero c0">
    <h1 class="be-sr">${esc1(D.name)}</h1>
    ${giant(nameLines)}
    <div class="be-l be-t"><div class="fade">
      ${total > 1 ? `<p class="be-num"><b data-count="${total}">${total}</b> dishes</p>` : ''}
      <p class="be-sm"><strong>${esc1(stop(short(lede, 60)))}</strong> ${esc1(short(secs.slice(0, 4).join(', '), 60))}</p>
    </div></div>
    <div class="be-r be-t"><div class="fade be-btns">${B('#menu', 'Explore the menu', 'be-solid')}${B('#tables', 'Book a table', 'ghost')}</div></div>
    ${b ? dish(b, 'be-side s1', { alt: '' }) : ''}${c ? dish(c, 'be-side s2', { alt: '' }) : ''}
  </section>`;

  const chA = a ? `<section class="be-ch ch-a">
    ${giant([bigWord(a.name)])}
    <div class="be-l be-t">
      <p class="be-num">${inSec(a) > 1 ? `<b data-count="${inSec(a)}">${inSec(a)}</b> ${esc1(short(a.section.toLowerCase(), 16))}` : money(a)}</p>
      <p class="be-sm"><strong>${esc1(stop(a.name))}</strong> ${esc1(short(a.desc ? stop(a.desc) : 'From our ' + a.section.toLowerCase() + '.', 90))}</p>
    </div>
    <div class="be-r be-t">${money(a) ? `<span class="be-price">${money(a)}</span>` : ''}${add(D, a)}</div>
  </section>` : '';

  const chB = b ? `<section class="be-ch ch-b">
    <i class="be-ring" aria-hidden="true"></i>
    <div class="be-deal be-t">
      <p class="be-kick">${esc1(b.section)}</p>
      <h2 class="be-h">${linesHTML(split(b.name, 3))}</h2>
    </div>
    <div class="be-offer be-t">
      <div class="be-row1">${money(b) ? `<span class="be-stamp">${money(b)}</span>` : ''}${add(D, b)}</div>
      <p class="be-sm">${esc1(short(b.desc ? stop(b.desc) : 'Made to order, from our ' + b.section.toLowerCase() + '.', 110))}</p>
    </div>
    ${dish(b, 'be-B')}
  </section>` : '';

  const rows = P.rows;
  const chM = rows.length ? `<section class="be-ch ch-menu">
    ${[a, c].filter((m, i) => m && m.ok && m !== rows[0]).slice(0, 2).map((m, i) => dish(m, 'be-peek p' + i, { alt: '' })).join('')}
    <div class="be-book">
      <div class="pg pg-l">
        <h2>${esc1(P.sec.name)}</h2>
        <div class="be-burst"><i aria-hidden="true"></i>${dish(rows[0], 'be-leaf', { alt: '' })}</div>
        <p>${P.sec.items.length > 1 ? P.sec.items.length + ' dishes, made to order.' : 'Made to order.'}</p>
      </div>
      <div class="pg pg-r">
        <p class="be-hint">Pick anything, it joins your order</p>
        <ul>${rows.map(m => `<li><button type="button" class="be-item" data-add="${idOf(D, m)}">
          <span class="th ${m.ok ? (m.cut ? 'cut' : '') : 'none'}">${m.ok ? `<img src="${esc1(m.img)}" alt="" decoding="async">` : esc1(String(m.name)[0])}</span>
          <span class="nm"><b>${esc1(m.name)}</b>${m.desc ? `<small>${esc1(short(m.desc, 60))}</small>` : ''}</span>
          <span class="pr">${money(m)}</span><span class="go" aria-hidden="true">+</span></button></li>`).join('')}</ul>
        <a class="be-all" href="#menu">See the whole menu →</a>
      </div>
    </div>
  </section>` : '';

  const chP = P.build ? `<section class="be-ch ch-build">
    <div class="be-bh be-t"><h2>Make it a spread.</h2><p class="be-sm">Keep scrolling and watch your table fill up.</p></div>
    <div class="be-sum be-t"><b data-total>${K.inr(P.main.price || 0)}</b><span data-picks>${esc1(short(P.main.name, 28))} on the table</span></div>
    <div class="be-plate"><div class="be-plate-in"><i class="be-rim" aria-hidden="true"></i>
      ${dish(P.main, 'be-main')}
      ${P.picks.map((m, i) => `<div class="be-pick p${i}">${m.ok ? `<span class="${m.cut ? 'cut' : ''}"><img src="${esc1(m.img)}" alt="${esc1(m.name)}" decoding="async"></span>` : `<span class="none">${esc1(String(m.name)[0])}</span>`}</div>`).join('')}
    </div></div>
    <ul class="be-chips be-t">${P.pool.map((m, i) => `<li class="${i < P.picks.length ? 'is-pick' : ''}"><button type="button" data-add="${idOf(D, m)}">
      <span class="th ${m.ok ? (m.cut ? 'cut' : '') : 'none'}">${m.ok ? `<img src="${esc1(m.img)}" alt="" decoding="async">` : esc1(String(m.name)[0])}</span>
      <span class="nm">${esc1(m.name)}</span><span class="pr">${money(m)}</span><i aria-hidden="true">✓</i></button></li>`).join('')}</ul>
    <div class="be-go be-t"><button type="button" class="be-add" data-add="${[P.main, ...P.picks].map(m => idOf(D, m)).join(' ')}"><span>Add these together</span></button></div>
  </section>` : '';

  const chE = `<section class="be-ch ch-end">
    ${closer(D, { cls: 'be-end', kicker: D.tagline || (D.cuisines || []).join(' · ') || 'Come hungry', line: D.headline || secs.slice(0, 5).join(' · ') })}
    ${[a, b, c].filter(Boolean).map((m, i) => dish(m, 'be-e e' + i, { alt: '' })).join('')}
  </section>`;

  const tabs = [a && ['a', bigWord(a.name)], b && ['b', bigWord(b.name)], rows.length && ['menu', 'Menu'], P.build && ['build', 'Spread']].filter(Boolean);
  const blocks = ['hero', a && 'a', b && 'b', rows.length && 'menu', P.build && 'build', 'end'].filter(Boolean);

  return blocks.map(k => `<div class="bx bx-${k}" aria-hidden="true"></div>`).join('') + hero + chA + chB + chM + chP + chE
    + dish(a, 'be-A')
    + (tabs.length > 1 ? `<div class="be-tabs">${tabs.map(([k, t]) => `<button type="button" data-go="${k}">${esc1(short(t, 11))}</button>`).join('')}</div>` : '');
};

const COL = {
  hero: '#fff0de', a: '#4a0a24', b: '#fff6de', menu: '#fff0de', build: '#57102c', end: '#57102c'
};

STAGES.berry = {
  html,
  init(K) {
    const { pin, $, $$ } = K;
    const P = pick(K.D), { a, b, main, picks } = P;
    const INR = n => K.inr(n);
    const keys = ['hero', a && 'a', b && 'b', P.rows.length && 'menu', P.build && 'build', 'end'].filter(Boolean);
    const CH = {}, BG = {};
    keys.forEach(k => { CH[k] = $('.ch-' + k, pin); BG[k] = $('.bx-' + k, pin); });
    const dA = $('.be-A', pin), tabs = $('.be-tabs', pin), end = CH.end, cend = $('.cend', end);
    const sides = $$('.be-side', pin), dB = $('.be-B', pin), plate = $('.be-plate', pin);
    const pickEls = $$('.be-pick', pin), chips = $$('.be-chips li', pin);
    const sum = $('[data-total]', pin), sumNote = $('[data-picks]', pin);
    let tl = null;
    const POSE = { hero: { x: 0, y: 0, s: 1 }, drop: [] };

    /* ---------- layout: every block's places, measured once per size ---------- */
    const at = (e, l, t, w, h) => { if (!e) return; const s = e.style; s.left = Math.round(l) + 'px'; s.top = Math.round(t) + 'px'; if (w != null) s.width = Math.round(w) + 'px'; if (h != null) s.height = Math.round(h) + 'px'; };
    const round = (e, cx, cy, d) => { if (!e) return; at(e, cx - d / 2, cy - d / 2, d, d); e.style.setProperty('--d', d + 'px'); };
    const posTop = e => { let y = 0; while (e && e !== pin) { y += e.offsetTop; e = e.offsetParent; } return y; };
    const posLeft = e => { let x = 0; while (e && e !== pin) { x += e.offsetLeft; e = e.offsetParent; } return x; };
    // the giant word: as wide as the block, then stretched a little so it fills the height it was given
    const fit = (bw, left, top, boxW, boxH, maxSX, maxSY) => {
      const t = bw.querySelector('.bw-t');
      t.style.transform = 'none'; t.style.fontSize = '100px';
      const w = Math.max(1, ...[...t.children].map(l => l.offsetWidth)), h = Math.max(1, t.offsetHeight);
      const f = Math.min(100 * boxW / w, 100 * boxH / h);
      const sx = Math.min(maxSX, boxW / (w * f / 100)), sy = Math.min(maxSY, boxH / (h * f / 100));
      t.style.fontSize = f + 'px';
      t.style.transform = `scale(${sx},${sy})`;
      const vis = h * f / 100 * sy;
      t.parentElement.style.height = vis + 'px'; // the slide-out moves by the word's visible height, stretch included
      at(bw, left, top, boxW, vis);
      return vis;
    };

    let laid = '', soon = 0;
    const layout = () => {
      const W = K.W, H = K.H, mob = K.mob;
      const key = [W, H, document.fonts ? document.fonts.status + document.fonts.check('400 100px Anton') + document.fonts.check('400 100px "Lilita One"') : ''].join();
      if (key === laid) return;
      laid = key;
      const pad = Math.min(80, Math.max(18, W * 0.05)), nav = mob ? 68 : 76;
      pin.style.setProperty('--W', W + 'px'); pin.style.setProperty('--H', H + 'px');

      /* hero and a: the word on top, the dish in front of its lower third */
      const texts = ['hero', 'a'].filter(k => CH[k]).map(k => $('.be-l', CH[k]));
      const textTop = mob ? Math.min(...texts.map(posTop)) : H;
      const wordTop = nav + (mob ? 4 : 8);
      const wordH = mob ? Math.min(H * 0.3, (textTop - wordTop) * 0.56) : H * 0.37;
      const wordW = W - 2 * pad;
      const fitBoth = (k, x, y) => Math.max(...$$('.bw', CH[k]).map(bw => fit(bw, pad, wordTop, wordW, wordH, x, y)));
      const hHero = fitBoth('hero', mob ? 1.25 : 1.6, mob ? 1.7 : 1.3);
      let hA = hHero;
      if (CH.a) hA = fitBoth('a', mob ? 1.25 : 1.5, mob ? 1.7 : 1.3);

      let aS, aX, aY, hS, hY;
      if (mob) {
        const bottom = textTop - 4;
        // how far down the word the dish may reach: less on a tablet (its dish is tall) and over a stacked name
        const keep = W > 600 ? 0.8 : 0.62, keepHero = $('.bw', CH.hero).querySelectorAll('.ln').length > 1 ? 0.8 : keep;
        aS = Math.min(W * 0.9, bottom - wordTop - hA * keep);
        hS = Math.min(W * 0.86, bottom - wordTop - hHero * keepHero);
        aX = W / 2; aY = bottom - aS / 2; hY = bottom - hS / 2;
      } else {
        const bottom = H - 68;
        aS = Math.min(H * 0.66, W * 0.5, bottom - wordTop - hA * 0.64);
        hS = Math.min(H * 0.62, W * 0.44, bottom - wordTop - hHero * 0.64);
        aX = W / 2; aY = bottom - aS / 2; hY = bottom - hS / 2 + 4;
      }
      if (dA) {
        round(dA, aX, aY, aS);
        POSE.hero = { x: 0, y: hY - aY, s: hS / aS };
      }
      /* the two beside it (wide screens only): standing on the same floor, smaller */
      const sS = Math.min(hS * 0.58, (W - hS) / 2 - pad + 16);
      sides.forEach((e, i) => {
        const show = !mob && sS > 130;
        e.style.display = show ? '' : 'none';
        if (show) round(e, W / 2 + (i ? 1 : -1) * (hS / 2 + sS / 2 - 8), H - 172 - sS / 2 - (i ? 8 : 0), sS);
      });
      /* the text blocks: a column beside the dish on wide screens */
      ['hero', 'a'].forEach(k => {
        if (!CH[k]) return;
        const l = $('.be-l', CH[k]), r = $('.be-r', CH[k]);
        const col = mob ? null : Math.min(320, Math.max(200, (W - aS) / 2 - pad - 16));
        l.style.width = col ? col + 'px' : ''; r.style.maxWidth = mob ? '' : Math.max(230, (W - aS) / 2 - pad - 8) + 'px';
      });

      /* b: the heading on the left, the dish huge on the right (phone: heading, dish, offer) */
      if (CH.b) {
        const deal = $('.be-deal', CH.b), h = $('.be-h', CH.b), offer = $('.be-offer', CH.b), ring = $('.be-ring', CH.b);
        let d, cx, cy, hw, hh;
        if (mob) {
          hw = W - 2 * pad; hh = H * 0.21;
          at(deal, pad, nav + 4, hw);
          offer.style.left = pad + 'px'; offer.style.width = (W - 2 * pad) + 'px'; offer.style.top = 'auto';
        } else {
          d = Math.min(H * 0.76, W * 0.5);
          cx = W - pad - d / 2; cy = nav + (H - nav) / 2 - 2;
          hw = W - 2 * pad - d - 40; hh = H * 0.4;
          offer.style.width = Math.min(420, hw) + 'px'; offer.style.left = pad + 'px';
        }
        h.style.fontSize = '100px'; h.style.transform = 'none'; h.style.width = 'max-content';
        const w1 = Math.max(1, ...[...h.children].map(l => l.offsetWidth)), h1 = Math.max(1, h.offsetHeight);
        const f = Math.min(100 * hw / w1 * (mob ? 0.96 : 0.94), 100 * hh / h1);
        h.style.fontSize = f + 'px'; h.style.width = '';
        if (mob) {
          const top = posTop(deal) + deal.offsetHeight + 4, bot = posTop(offer) - 8;
          d = Math.min(W * 0.92, bot - top);
          cx = W / 2 + W * 0.02; cy = top + (bot - top) / 2;
        } else {
          offer.style.top = 'auto';
          const th = deal.offsetHeight + 28 + offer.offsetHeight, y = Math.max(nav + 16, nav + (H - nav - 56 - th) / 2);
          at(deal, pad, y, hw);
          offer.style.top = (y + deal.offsetHeight + 28) + 'px';
        }
        round(dB, cx, cy, d);
        round(ring, cx, cy, d * 1.34);
      }

      /* menu: the open card in the middle of the table */
      if (CH.menu) {
        const book = $('.be-book', CH.menu), peeks = $$('.be-peek', CH.menu), leaf = $('.be-leaf', CH.menu), burst = $('.be-burst', CH.menu);
        const bw = mob ? Math.min(W - 24, 620) : Math.min(W - 2 * pad, 1120);
        const bottomGap = mob ? 72 : 84;
        const bh = mob ? H - nav - 8 - bottomGap : Math.min(H - nav - 12 - bottomGap, 660);
        at(book, (W - bw) / 2, nav + 8 + (H - nav - 8 - bottomGap - bh) / 2, bw, bh);
        const ls = mob ? 0 : Math.min(burst.offsetWidth, burst.offsetHeight);
        if (leaf) { const d = mob ? 76 : Math.max(80, ls * 0.8); leaf.style.setProperty('--d', d + 'px'); leaf.style.width = d + 'px'; leaf.style.height = d + 'px'; const st = $('i', burst); if (st) { st.style.width = st.style.height = (mob ? 0 : ls) + 'px'; } }
        peeks.forEach((e, i) => {
          const d = Math.min(H * 0.46, 420), side = (W - bw) / 2;
          const show = !mob && side > 90; e.style.display = show ? '' : 'none';
          if (show) round(e, i ? W - side + 40 + d / 2 - 8 : side - 40 - d / 2 + 8, i ? nav + d * 0.44 : H - d * 0.52, d);
        });
      }

      /* build: heading and total, the plate, the chips */
      if (CH.build) {
        const bh = $('.be-bh', CH.build), sm = $('.be-sum', CH.build), list = $('.be-chips', CH.build), go = $('.be-go', CH.build);
        let d, cx, cy;
        if (mob) {
          const wide = W >= 700, cw = Math.min(W - 2 * pad, 640);
          at(bh, pad, nav + 4, W - 2 * pad);
          at(list, (W - cw) / 2, 0, cw);
          at(go, (W - cw) / 2, 0, wide ? cw : cw - 56);
          const gy = H - 14 - go.offsetHeight; go.style.top = gy + 'px';
          const ly = gy - 10 - list.offsetHeight; list.style.top = ly + 'px';
          at(sm, pad, 0, W - 2 * pad);
          const top = posTop(bh) + bh.offsetHeight + 4, sy = ly - 8 - sm.offsetHeight;
          sm.style.top = sy + 'px';
          d = Math.min(W * 0.84, sy - top - 4);
          cx = W / 2; cy = top + (sy - top) / 2;
        } else {
          const col = Math.min(340, W * 0.24), cw = Math.min(360, W * 0.27);
          at(bh, pad, nav + 20, col);
          at(sm, pad, 0, col); sm.style.top = (H - 84 - sm.offsetHeight) + 'px';
          at(list, W - pad - cw, 0, cw); at(go, W - pad - cw, 0, cw);
          const th = list.offsetHeight + 16 + go.offsetHeight, y = Math.max(nav + 40, nav + (H - nav - 60 - th) / 2);
          list.style.top = y + 'px'; go.style.top = (y + list.offsetHeight + 16) + 'px';
          const free = W - 2 * pad - col * 0.82 - cw - 40;
          d = Math.min(H - nav - 110, free);
          cx = pad + col * 0.82 + 20 + free / 2; cy = nav + (H - nav - 56) / 2 + 8;
        }
        round(plate, cx, cy, d);
        /* where each pick starts: on its chip */
        POSE.drop = pickEls.map((e, i) => {
          const chip = chips[i] && $('.th', chips[i]);
          const ang = [-42, 70, 190][i] * Math.PI / 180, r = d * 0.386;
          const px = d / 2 + Math.cos(ang) * r, py = d / 2 + Math.sin(ang) * r, pd = d * 0.25;
          e.style.width = e.style.height = pd + 'px'; e.style.left = (px - pd / 2) + 'px'; e.style.top = (py - pd / 2) + 'px';
          if (!chip) return { x: 0, y: -H, s: 1 };
          const ox = posLeft(chip) + chip.offsetWidth / 2, oy = posTop(chip) + chip.offsetHeight / 2;
          return { x: ox - (cx - d / 2 + px), y: oy - (cy - d / 2 + py), s: chip.offsetWidth / pd };
        });
      }

      /* the end: the name in big letters, the dishes under it, the line and the two buttons at the foot */
      {
        const k = $('.k', cend), en = $('.en', cend), el = $('.el', cend), ct = $('.ctas', cend), es = $$('.be-e', end);
        const words = String(K.D.name).trim().split(/\s+/);
        en.innerHTML = (mob && words.length > 1 ? split(K.D.name, 3) : W < 1400 && K.D.name.length > 14 ? split(K.D.name, 2) : K.D.name.length > 18 ? split(K.D.name, 2) : [K.D.name]).map(l => `<span class="ln">${esc1(l)}</span>`).join('');
        at(k, pad, nav + (mob ? 6 : 12), W - 2 * pad);
        const nameTop = nav + (mob ? 6 : 12) + k.offsetHeight + (mob ? 8 : 6);
        const nameH = mob ? H * 0.28 : H * 0.37, nameW = (W - 2 * pad) * (mob ? 0.98 : 0.94);
        en.style.fontSize = '100px';
        const w1 = Math.max(1, ...[...en.children].map(l => l.offsetWidth)), h1 = Math.max(1, en.offsetHeight);
        en.style.fontSize = Math.min(100 * nameW / w1, 100 * nameH / h1) + 'px';
        at(en, pad, nameTop, W - 2 * pad);
        let footTop;
        if (mob) {
          const bw = Math.min(W - 2 * pad, 520);
          at(ct, (W - bw) / 2, 0, bw); ct.style.top = (H - 76 - ct.offsetHeight) + 'px';
          at(el, pad, 0, W - 2 * pad); el.style.top = (H - 76 - ct.offsetHeight - 12 - el.offsetHeight) + 'px';
          footTop = H - 76 - ct.offsetHeight - 12 - el.offsetHeight;
        } else {
          ct.style.width = ''; ct.style.left = 'auto'; ct.style.right = pad + 'px';
          ct.style.top = (H - 34 - ct.offsetHeight) + 'px';
          at(el, pad, 0, Math.min(460, W * 0.4)); el.style.top = (H - 34 - el.offsetHeight) + 'px';
          footTop = H - 34 - Math.max(el.offsetHeight, ct.offsetHeight);
        }
        const top = nameTop + en.offsetHeight + (mob ? 10 : 8), room = footTop - top - (mob ? 14 : 18);
        /* on a phone or tablet the two side dishes hang half a dish below the big one: that is part of its height */
        const d0 = Math.min(mob ? Math.max((room + 10) / 1.25, room + 10 - W * 0.135) : room, mob ? W * 0.72 : Math.min(H * 0.48, W * 0.32));
        const d1 = mob ? Math.min(W * 0.27, d0 * 0.5) : d0 * 0.72;
        const spare = Math.max(0, room - d0 - (mob ? Math.max(0, d1 / 2 - 10) : 0));
        at(en, pad, nameTop + spare * 0.4, W - 2 * pad);
        const cy = top + spare * 0.6 + d0 / 2 + 4;
        round(es[0], W / 2, cy, d0);
        if (mob) {
          round(es[1], pad + d1 / 2, cy + d0 / 2 - 14, d1);
          round(es[2], W - pad - d1 / 2, cy + d0 / 2 - 14, d1);
        } else {
          round(es[1], W / 2 - d0 / 2 - d1 / 2 - 36, cy + (d0 - d1) / 2, d1);
          round(es[2], W / 2 + d0 / 2 + d1 / 2 + 36, cy + (d0 - d1) / 2, d1);
        }
      }

      if (tl) { const t = tl.time(); tl.time(0, true).invalidate(); tl.time(0.001, true).time(t, true); }
      if ((!tl || !tl.time()) && dA) gsap.set(dA, { x: POSE.hero.x, y: POSE.hero.y, scale: POSE.hero.s });
    };

    layout();
    /* the nav floats as paper tickets over the blocks; it takes a red bar once the scene has left the top */
    if (window.IntersectionObserver) new IntersectionObserver(([e]) => document.documentElement.classList.toggle('be-top', e.isIntersecting), { rootMargin: '0px 0px -96% 0px' }).observe(pin);
    if (document.fonts) {
      document.fonts.addEventListener('loadingdone', () => { if (!soon) soon = requestAnimationFrame(() => { soon = 0; layout(); }); });
      Promise.all([document.fonts.load('400 100px Anton'), document.fonts.load('400 100px "Lilita One"')]).then(() => {
        layout(); const fw = document.querySelector('.fword'); if (fw) K.fitWord(fw, fw.clientWidth || innerWidth * 0.9, innerWidth * 0.3);
      }).catch(() => 0);
    }

    /* ---------- the scrubbed timeline ---------- */
    const L = 1.45, t = gsap.timeline({ paused: true, defaults: { ease: 'power3.inOut' } });
    const labels = ['hero'], names = ['Scroll'], start = { hero: 0 };
    const NAME = { a: a && a.section, b: b && b.section, menu: 'Menu', build: 'Spread', end: 'Visit' };
    if (tabs) gsap.set(tabs, { color: COL.hero });
    keys.slice(1).forEach(k => { gsap.set(CH[k], { autoAlpha: 0 }); gsap.set(BG[k], { yPercent: 101, autoAlpha: 0 }); });
    const W = () => K.W, H = () => K.H;
    const words = k => $$('.bw-m', CH[k]);
    const blocks = k => $$('.be-t', CH[k]);
    const IN = (els, from, to, at_, d = 0.6, ease = 'power3.out', stagger = 0) => { if (els && (els.length !== 0)) t.fromTo(els, from, { ...to, duration: d, ease, stagger, immediateRender: false }, at_); };

    const leave = (k, T) => {
      if (words(k).length) t.to(words(k), { yPercent: -112, duration: 0.24, ease: 'power2.in' }, T);
      const bl = blocks(k);
      if (bl.length) t.to(bl, { y: 56, duration: 0.18, ease: 'power2.in' }, T).to(bl, { autoAlpha: 0, duration: 0.08, ease: 'none' }, T + 0.12);
      if (k === 'hero') sides.forEach((e, i) => t.to(e, { x: () => (i ? 1 : -1) * K.W * 0.7, rotation: i ? 50 : -50, duration: 0.45, ease: 'power2.in' }, T));
      if (k === 'b') { t.to(dB, { x: () => -K.W * 1.2, rotation: -80, duration: 0.6, ease: 'power2.in' }, T); t.to($('.be-ring', CH.b), { scale: 0.2, autoAlpha: 0, duration: 0.3 }, T); }
      if (k === 'menu') { t.to($('.be-book', CH.menu), { x: () => -K.W * 1.1, rotation: -14, duration: 0.55, ease: 'power2.in' }, T); const pk = $$('.be-peek', CH.menu); pk.forEach((e, i) => t.to(e, { x: () => (i ? 1 : -1) * K.W * 0.5, duration: 0.45, ease: 'power2.in' }, T)); }
      if (k === 'build') t.to(plate, { x: () => -K.W * 1.1, rotation: -90, duration: 0.55, ease: 'power2.in' }, T);
      t.set(CH[k], { autoAlpha: 0 }, T + 0.62);
    };
    const enter = (k, T) => {
      t.set(CH[k], { autoAlpha: 1 }, T + 0.12);
      t.set(BG[k], { autoAlpha: 1 }, T + 0.06);
      IN(BG[k], { yPercent: 101 }, { yPercent: 0 }, T + 0.07, 0.46, 'power3.inOut');
      if (tabs) t.set(tabs, { color: COL[k] }, T + 0.32);
      IN(words(k), { yPercent: 112 }, { yPercent: 0 }, T + 0.4, 0.5, 'power4.out');
      const bl = blocks(k);
      if (bl.length) { t.set(bl, { autoAlpha: 0, y: 64 }, 0); t.set(bl, { autoAlpha: 1 }, T + 0.4); IN(bl, { y: 64 }, { y: 0 }, T + 0.4, 0.45, 'back.out(1.4)', 0.05); }
      if (k === 'b') {
        IN(dB, { x: W, rotation: 110 }, { x: 0, rotation: 0 }, T + 0.14, 0.72, 'power3.out');
        IN($('.be-ring', CH.b), { scale: 0.3 }, { scale: 1 }, T + 0.3, 0.6, 'power3.out');
      }
      if (k === 'menu') {
        IN($('.be-book', CH.menu), { y: H, rotation: 9 }, { y: 0, rotation: 0 }, T + 0.16, 0.66, 'back.out(1.1)');
        $$('.be-peek', CH.menu).forEach((e, i) => IN(e, { x: () => (i ? 1 : -1) * K.W * 0.45, rotation: i ? 80 : -80 }, { x: 0, rotation: 0 }, T + 0.35, 0.55));
        IN($$('.pg-r li', CH.menu), { x: 60 }, { x: 0 }, T + 0.45, 0.4, 'power3.out', 0.06);
      }
      if (k === 'build') {
        IN(plate, { y: () => -K.H, rotation: 40 }, { y: 0, rotation: 0 }, T + 0.14, 0.6, 'back.out(1.15)');
        pickEls.forEach((e, i) => {
          const at_ = T + 0.58 + i * 0.2;
          t.set(e, { autoAlpha: 0 }, 0).set(e, { autoAlpha: 1 }, at_);
          IN(e, { x: () => POSE.drop[i].x, scale: () => POSE.drop[i].s }, { x: 0, scale: 1 }, at_, 0.32, 'power1.inOut');
          IN(e, { y: () => POSE.drop[i].y }, { y: 0 }, at_, 0.32, 'back.in(1.3)');
        });
      }
      if (k === 'end') {
        IN($('.en', cend), { y: () => K.H * 0.8, scale: 0.7 }, { y: 0, scale: 1 }, T + 0.2, 0.62, 'back.out(1.35)');
        IN($$('.k,.el,.ctas', cend), { y: 90, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, T + 0.5, 0.35, 'power3.out', 0.04);
        $$('.be-e', end).forEach((e, i) => IN(e, { y: () => -K.H, rotation: i === 1 ? -120 : 120 }, { y: 0, rotation: 0 }, T + 0.3 + i * 0.08, 0.6, 'back.out(1.05)'));
      }
      if (k === 'end') t.set(cend, { autoAlpha: 1 }, T + 0.12);
    };

    t.addLabel('hero', 0);
    keys.slice(1).forEach((k, i) => {
      const prev = keys[i], T = 0.25 + i * L;
      leave(prev, T);
      if (prev === 'hero' && k === 'a' && dA) { // the hero dish stays: it grows into its own block
        t.fromTo(dA, { x: () => POSE.hero.x, y: () => POSE.hero.y, scale: () => POSE.hero.s }, { x: 0, y: 0, scale: 1, duration: 0.7, ease: 'power3.inOut', immediateRender: false }, T);
      } else if (prev === 'a' && dA) {
        t.to(dA, { x: () => -K.W * 0.95, rotation: -100, duration: 0.55, ease: 'power2.in' }, T).set(dA, { autoAlpha: 0 }, T + 0.56);
      }
      enter(k, T);
      start[k] = T;
      t.addLabel(k, T + 0.98); labels.push(k); names.push(short(NAME[k] || k, 18));
    });
    t.to({}, { duration: 0.2 }, 0.25 + (keys.length - 1) * L);
    tl = t;

    /* ---------- tabs, counters, the plate's total ---------- */
    const goTo = k => { const d = $(`.cnt .dots button[data-l="${k}"]`, pin); if (d) d.click(); };
    if (tabs) tabs.addEventListener('click', e => { const bt = e.target.closest('[data-go]'); if (bt) goTo(bt.dataset.go); });
    pin.addEventListener('click', e => {
      const bt = e.target.closest('[data-add]'); if (!bt) return;
      let n = 0;
      bt.dataset.add.split(' ').forEach(id => { const p = id && document.querySelector(`.mcats .plus[data-id="${id}"]`); if (p) { p.click(); n++; } });
      if (n && bt.classList.contains('be-add')) { const sp = bt.firstElementChild; bt.dataset.label = bt.dataset.label || sp.textContent; sp.textContent = 'Added ✓'; clearTimeout(bt._t); bt._t = setTimeout(() => { sp.textContent = bt.dataset.label; }, 1400); }
      if (n && (bt.classList.contains('be-item') || bt.closest('.be-chips'))) { bt.classList.add('added'); clearTimeout(bt._t); bt._t = setTimeout(() => bt.classList.remove('added'), 1400); }
    });

    const counts = $$('[data-count]', pin).map(e => ({ e, n: +e.dataset.count, k: e.closest('.be-ch').classList.contains('ch-a') ? 'a' : 'hero', v: +e.textContent }));
    const spins = keys.map(k => {
      const els = k === 'hero' || k === 'a' ? [dA] : k === 'b' ? [dB] : k === 'build' ? [$('.be-main', pin)] : [];
      return els.filter(Boolean).map(e => e.querySelector('.bd-spin'));
    });
    const sway = new Map();
    spins.flat().forEach((e, i) => { if (!sway.has(e)) sway.set(e, e.closest('.round') ? gsap.fromTo(e, { rotation: -7 }, { rotation: 7, duration: 6 + i % 3, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true }) : gsap.fromTo(e, { y: -6, rotation: -1.5 }, { y: 6, rotation: 1.5, duration: 3 + i % 3 * 0.4, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true })); });
    let now = -1, landed = -1, started = false, seen = true;
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; const live = new Set(spins[Math.max(0, now)]); sway.forEach((w, el) => w.paused(!(seen && started && live.has(el)))); }).observe(pin);
    const tick = () => {
      const time = t.time();
      let i = 0; while (i < keys.length - 1 && time >= start[keys[i + 1]] + 0.35) i++;
      if (i !== now) {
        now = i;
        if (tabs) { $$('button', tabs).forEach(bt => bt.classList.toggle('on', bt.dataset.go === keys[i])); tabs.classList.toggle('off', keys[i] === 'end'); tabs.classList.toggle('low', keys[i] === 'menu' || keys[i] === 'build'); }
        const live = new Set(spins[i]);
        sway.forEach((w, e) => w.paused(!(seen && started && live.has(e))));
      }
      counts.forEach(c => {
        if (c.k !== 'a' || !CH.a) return;
        const p = Math.max(0, Math.min(1, (time - start.a - 0.35) / 0.55)), v = Math.max(2, Math.round(c.n * p));
        if (v !== c.v) { c.v = v; c.e.textContent = v; }
      });
      if (sum && start.build != null) {
        let n = 0; while (n < picks.length && time >= start.build + 0.58 + n * 0.2 + 0.3) n++;
        if (n !== landed) {
          landed = n;
          sum.textContent = INR(picks.slice(0, n).reduce((s, m) => s + (m.price || 0), main.price || 0));
          sumNote.textContent = n ? `${n + 1} dishes on the table` : `${short(main.name, 28)} on the table`;
          chips.forEach((c, j) => c.classList.toggle('on', j < n));
        }
      }
    };

    return {
      tl: t, labels, names, heat: labels.map(() => [0, 'sprinkle']), measure: layout, tick,
      preIntro: () => {
        if (dA) gsap.set($('.bd-in', dA), { yPercent: 40, scale: 0.55, rotation: -40, autoAlpha: 0 });
        gsap.set(sides.map(e => e.firstElementChild), { scale: 0, rotation: 60 });
        gsap.set($$('.bw-m', CH.hero), { yPercent: 112 });
        if (tabs) gsap.set(tabs, { autoAlpha: 0 });
      },
      intro: () => {
        const it = gsap.timeline({ onComplete: () => { started = true; now = -1; tick(); } });
        it.to($$('.bw-m', CH.hero), { yPercent: 0, duration: 1.1, ease: 'expo.out' }, 0.05);
        if (dA) it.to($('.bd-in', dA), { yPercent: 0, scale: 1, rotation: 0, autoAlpha: 1, duration: 1.3, ease: 'back.out(1.3)' }, 0.1);
        if (sides.length) it.to(sides.map(e => e.firstElementChild), { scale: 1, rotation: 0, duration: 0.9, stagger: 0.12, ease: 'back.out(1.8)' }, 0.4);
        if (tabs) it.to(tabs, { autoAlpha: 1, duration: 0.5 }, 0.6);
        const c = counts.find(x => x.k === 'hero');
        if (c) { const o = { v: 0 }; it.fromTo(o, { v: 0 }, { v: c.n, duration: 1.4, ease: 'power2.out', onUpdate: () => { const v = String(Math.max(2, Math.round(o.v))); if (c.e.textContent !== v) c.e.textContent = v; } }, 0.3); }
        return it;
      }
    };
  }
};

})();

(() => {
const { STAGES, B, paint0, pal, feature, word, pic, closer, esc1 } = window.SX;
/* ===================== MELT: a coffee-house film that pours from screen to screen =====================
   (after the reference videos v2 and v5; pass 4: calm and tidy)
   1. Pour    chocolate brown, the name in puffy caramel letters, the property's cup on a cream panel and a black
              jug pouring straight into it.
   2-4. Split  three columns: words, the dish, a cream card. The dish never enters the other two.
   5. Cup     dark slate, the property's drink in a tall glass, the jug filling it, a ripple on the drink, two pills.
   Each screen rises with a liquid edge (one transform). Dishes, words and prices are the property's own. */

const CREAM = '#f7ecd9', INK = '#3b2418';
const LIQ = {   // bg, text, muted, accent, on-accent, the two wave colours of its edge
  pour: { bg: '#4b2817', fg: '#fdf1dc', mu: '#e6caa9', ac: '#f7e0b4', ai: INK, ln: 'rgba(253,241,220,.2)', w1: '#c98445', w2: '#f0cf9b' },
  dark: { bg: '#4a2716', fg: '#fdf1dc', mu: '#e3c4a1', ac: '#f7e0b4', ai: INK, ln: 'rgba(253,241,220,.2)', w1: '#c98445', w2: '#f3dcb4' },
  caramel: { bg: '#74401f', fg: '#fff4e2', mu: '#f4d6b0', ac: '#fbe6bb', ai: INK, ln: 'rgba(255,244,226,.24)', w1: '#3a1e10', w2: '#e2a864' },
  espresso: { bg: '#301a10', fg: '#fbeeda', mu: '#d8b894', ac: '#f2d6a4', ai: INK, ln: 'rgba(251,238,218,.2)', w1: '#b06c34', w2: '#eccb97' },
  slate: { bg: '#221b16', fg: '#f7ead2', mu: '#cbb394', ac: '#f4ddb0', ai: INK, ln: 'rgba(247,234,210,.18)', w1: '#6d3b1c', w2: '#d29a5c' }
};
const FLOW = ['dark', 'caramel', 'espresso'];
const NOTES = ['made to order', 'fresh from the kitchen', 'worth the wait'];
const vars = p => pal(p) + `;--w1:${p.w1};--w2:${p.w2}`;

const parts = desc => {   // short parts of the dish's own description, shown as tags
  const out = [];
  for (let p of String(desc || '').split(/[.!?;]/)[0].split(/\s*,\s*|\s+(?:and|with|&)\s+/i)) {
    p = p.trim().replace(/^(?:and|with|in)\s+/i, '').replace(/^(?:an?|the)\s+/i, '').replace(/\s+(?:over|on|in|from|for|by|at|under|until|to)\b.*$/i, '');
    if (p.length < 3 || p.length > 22 || p.split(/\s+/).length > 3) continue;
    p = p[0].toUpperCase() + p.slice(1);
    if (!out.includes(p)) out.push(p);
  }
  return out.length < 2 ? [] : out.slice(0, 4);
};
const clock = t => { const [h, m] = String(t || '').split(':').map(Number); return isNaN(h) ? '' : (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' am' : ' pm'); };
const DRINK = /\b(coffees?|kaapi|drinks?|beverages?|juices?|tea|chai|shakes?|milkshakes?|brews?|latte|cappuccino|smoothies?|mocktails?|lassi|soda|coolers?|sips?)\b/i;

const all = D => (D.menu || []).flatMap(c => c.items.map(m => ({ name: m.name, section: c.name, desc: m.description || '', price: m.price, veg: m.is_veg, img: m.image_url || null, cut: !!m.image_cut, ok: !!m.image_url })));
const byPhoto = list => [...list].sort((a, b) => b.ok - a.ok);
const plan = D => {
  const menu = all(D), dishes = feature(D, 3);
  const inCh = m => dishes.some(x => x.name === m.name);
  // the hero and the last glass belong to a drink, when the property has a photographed one
  const rank = m => /coffee|kaapi|latte|cappuccino|brew|mocha|espresso/i.test(m.name) ? 0 : /lassi|shake|smoothie|chai|\btea\b|juice|cocoa/i.test(m.name) ? 1 : 2;
  const drinks = menu.filter(m => m.ok && (DRINK.test(m.section) || DRINK.test(m.name))).sort((a, b) => rank(a) - rank(b));
  const hero = drinks.find(m => !inCh(m)) || drinks[drinks.length - 1] || byPhoto(menu).find(m => m.ok && !inCh(m)) || dishes[0] || menu[0];
  // the last glass is a coffee when there is one (another than the opening one if possible)
  const last = drinks.find(m => m.name !== hero.name && rank(m) === 0) || (drinks.includes(hero) && rank(hero) === 0 ? hero : drinks.find(m => m.name !== hero.name) || hero);
  // only a cut-out drink stands as a glass; an ordinary photo stays in its round bowl (in a drawn glass it looked wrong)
  const glass = !!last && last.ok && last.cut && (DRINK.test(last.section) || DRINK.test(last.name));
  const chapters = dishes.map((m, i) => ({ m, i, liq: FLOW[i], also: byPhoto(menu.filter(x => x.section === m.section && x.name !== m.name)).slice(0, 3) }));
  return { menu, dishes, chapters, hero, last, glass };
};

/* ---------- the design's own drawings ---------- */
const BEAN = '<svg viewBox="0 0 24 32"><ellipse cx="12" cy="16" rx="11" ry="15"/><path d="M13,3 C5,12 19,20 11,29"/></svg>';
let uid = 0;
/* a matte black pouring jug, tilted: its spout ends at (5 %, 44 %) of the box */
const jug = () => {
  const k = 'mej' + (++uid);
  return `<div class="me-jug" data-sc aria-hidden="true"><svg viewBox="-10 -10 280 280">
<defs><linearGradient id="${k}a" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#171210"/><stop offset=".22" stop-color="#4a423d"/><stop offset=".34" stop-color="#1d1816"/><stop offset=".8" stop-color="#0d0a09"/><stop offset=".92" stop-color="#3a312c"/><stop offset="1" stop-color="#14100e"/></linearGradient></defs>
<g transform="rotate(-38 130 130)">
<path d="M186,78 C248,74 250,182 188,180" fill="none" stroke="#14100e" stroke-width="19" stroke-linecap="round"/>
<path d="M186,82 C236,80 238,172 190,172" fill="none" stroke="#5a5049" stroke-width="3" stroke-linecap="round" opacity=".7"/>
<path d="M40,38 C58,46 66,52 74,56 L186,56 L200,192 Q201,216 176,216 L84,216 Q59,216 60,192 L72,82 C66,66 54,50 40,38 Z" fill="url(#${k}a)"/>
<ellipse cx="130" cy="57" rx="57" ry="11" fill="#0b0807" stroke="#8d8078" stroke-width="3"/>
<ellipse cx="126" cy="59" rx="46" ry="7" fill="#b5763f"/>
<path d="M40,38 C58,46 70,56 90,60 L80,66 C66,62 54,50 40,38 Z" fill="#a86a35"/>
<path d="M86,86 L78,190" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".16"/>
<path d="M76,200 Q130,210 186,200" fill="none" stroke="#6a5d55" stroke-width="3" opacity=".6"/>
</g></svg></div>`;
};
const stream = () => '<div class="me-stream" data-sc aria-hidden="true"><div><i></i></div></div>';
/* where the pour meets the drink: rings on the surface (their centre is at 50 % / 62 % of the box) */
const ripple = () => `<svg class="me-ripple" data-sc viewBox="0 0 200 64" aria-hidden="true"><ellipse class="o" cx="100" cy="40" rx="96" ry="20"/><ellipse class="m" cx="100" cy="40" rx="58" ry="12"/><path class="f" d="M70,41 C86,40 92,34 95,14 C97,6 103,6 105,14 C108,34 114,40 130,41 C116,50 84,50 70,41 Z"/><circle cx="68" cy="22" r="4"/><circle cx="134" cy="18" r="5"/></svg>`;
const flourish = '<svg class="me-flo" viewBox="0 0 150 20" aria-hidden="true"><path d="M2,13 C28,2 44,20 66,11 C84,3 96,4 104,10 C112,16 122,14 124,8 C125,3 117,3 118,9 C121,17 136,14 148,8"/></svg>';

/* the picture: a cut-out floats, an ordinary photo sits in a thick cream bowl, no photo = a cup with the word.
   The sample cup photo carries four croissants above it: for the pour only the cup and saucer are shown. */
const inside = (m, cupOnly) => m && m.ok
  ? (cupOnly && /mcup\.webp/.test(m.img) ? `<div class="me-cuponly"><img src="${esc1(m.img)}" alt="${esc1(m.name)}" width="910" height="803" decoding="async"></div>` : pic(m, 'bowl'))
  : `<div class="me-nophoto">${BEAN}<span>${esc1((m && m.word) || (m && word(m.name)) || '')}</span></div>`;
const dish = (m, cls = '', cupOnly) => `<div class="me-dish ${cls}${m && m.ok && m.cut ? ' cut' : ''}"><div class="obj">${inside(m, cupOnly)}</div></div>`;

const veg = m => m.veg === true || m.veg === false ? `<i class="me-veg${m.veg ? '' : ' nv'}" title="${m.veg ? 'Veg' : 'Non-veg'}"></i>` : '';
/* the other dishes of the section, as little glasses (or a price list when they have no photos) */
const cups = (list, title, K) => {
  if (!list.length) return '';
  const shot = list.filter(m => m.ok), wins = shot.length > 0, price = m => m.price > 0 ? `<em>${K.inr(m.price)}</em>` : '';
  return `<div class="me-also"><p>${esc1(title)}</p><ul class="${wins ? 'wins' : 'list'}">${(wins ? shot : list).slice(0, 2).map(m =>
    wins ? `<li><span class="me-cup">${pic(m, 'card')}</span><span class="me-cupt"><b>${esc1(m.name)}</b>${price(m)}</span></li>` : `<li><b>${esc1(m.name)}</b><i></i>${price(m)}</li>`).join('')}</ul></div>`;
};

/* ---------- the puffy caramel word of the opening screen ---------- */
const FS = 200, LH = 172;
const lineSets = name => {
  const ws = String(name).toUpperCase().split(/\s+/).filter(Boolean), out = [[ws.join(' ')]];
  for (let c = 1; c < ws.length; c++) out.push([ws.slice(0, c).join(' '), ws.slice(c).join(' ')]);
  if (ws.length > 2) for (let a = 1; a < ws.length - 1; a++) for (let b = a + 1; b < ws.length; b++) out.push([ws.slice(0, a).join(' '), ws.slice(a, b).join(' '), ws.slice(b).join(' ')]);
  return out;
};
const textAt = (lines, attrs) => `<text ${attrs}>${lines.map((l, i) => `<tspan x="0" y="${i * LH}">${esc1(l)}</tspan>`).join('')}</text>`;
const wordBox = (svg, lines) => {   // the viewBox of the drawn word, in its own units
  const t = svg.querySelector('.me-main'); if (!t) return null;
  let w = 0; t.querySelectorAll(':scope > tspan').forEach(s => { w = Math.max(w, s.getComputedTextLength()); });
  return { w: w + 44, h: FS * 0.78 + (lines.length - 1) * LH + 52, x: -w / 2 - 22, y: -FS * 0.78 - 10 };
};
const drawWord = (svg, lines) => {
  svg.innerHTML = `<defs>
<linearGradient id="me-cal" x1="0" y1="0" x2="0" y2="1"><stop offset=".1" stop-color="#ffe4b2"/><stop offset=".55" stop-color="#e9a95c"/><stop offset="1" stop-color="#b96c2c"/></linearGradient>
<linearGradient id="me-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff8e8" stop-opacity=".85"/><stop offset=".5" stop-color="#fff8e8" stop-opacity="0"/></linearGradient></defs>
${textAt(lines, 'class="me-t" transform="translate(0 16)" fill="#240f05" stroke="#240f05" stroke-width="22"')}
${textAt(lines, 'class="me-t" transform="translate(0 8)" fill="#7a3c15" stroke="#7a3c15" stroke-width="19"')}
${textAt(lines, 'class="me-t me-main" fill="url(#me-cal)" stroke="url(#me-cal)" stroke-width="13"')}
${textAt(lines, 'class="me-t" fill="url(#me-gloss)"')}`;
};
const guessBox = lines => { const n = Math.max(...lines.map(l => l.length)); return { w: n * FS * 0.74 + 44, h: FS * 0.78 + (lines.length - 1) * LH + 52, x: -(n * FS * 0.74) / 2 - 22, y: -FS * 0.78 - 10 }; };

/* ---------- the liquid's leading edge, in real pixels ---------- */
const edge = (p, W) => {
  const Z = K_EDGE, svg = p.querySelector('.me-edge');
  svg.setAttribute('viewBox', `0 0 ${W} ${Z}`); svg.style.height = Z + 'px'; svg.style.top = (1 - Z) + 'px';
  const line = (lift, ph) => 'M' + Array.from({ length: 41 }, (_, i) => {
    const u = i / 40 * Math.PI * 2;
    return (i * W / 40).toFixed(1) + ',' + (Z - 26 - lift + 13 * Math.sin(u * 1.2 + ph) + 5 * Math.sin(u * 2.7 + ph * 2)).toFixed(1);
  }).join(' L') + ` L${W},${Z} L0,${Z} Z`;
  const [a, b, c] = svg.children;
  a.setAttribute('d', line(34, .7)); b.setAttribute('d', line(16, .35)); c.setAttribute('d', line(0, 0));
};
const K_EDGE = 90;
const panel = (i, liq, type, inner) => `<div class="me-p p${i} ${type}"${i ? ' data-sc' : ''} style="${vars(LIQ[liq])}">${i ? '<svg class="me-edge" aria-hidden="true"><path class="e2"/><path class="e1"/><path class="e0"/></svg>' : ''}<div class="me-clip">${inner}</div></div>`;

STAGES.melt = {
  still: K => {   // motion off: the puffy word is drawn once, above the dish
    const svg = K.pin.querySelector('.me-word'); if (!svg) return;
    const draw = () => {
      let best = null;
      for (const lines of lineSets(K.D.name)) {
        drawWord(svg, lines); const b = wordBox(svg, lines); if (!b || b.w < 60) return;
        const s = Math.min(innerWidth * 0.9 / b.w, innerHeight * 0.2 / b.h); if (!best || s > best.s * 1.12) best = { lines, b, s };
      }
      drawWord(svg, best.lines);
      const { b, s } = best; svg.setAttribute('viewBox', `${b.x} ${b.y} ${b.w} ${b.h}`); svg.style.height = Math.round(b.h * s) + 'px';
    };
    draw(); document.fonts && document.fonts.ready.then(draw);
  },
  html: (D, K) => {
    const { chapters, hero, last, glass } = plan(D);
    const secs = (D.menu || []).map(c => c.name).slice(0, 4).join(' · ');
    const line = D.headline || D.tagline || (D.cuisines || []).join(' · ') || 'Poured fresh, all day.';
    const small = [secs, D.closes_at ? 'open till\u00a0' + clock(D.closes_at).replace(' ', '\u00a0') : ''].filter(Boolean).join(' — ');
    const sets = lineSets(D.name), first = sets[0], g = guessBox(first);

    const p0 = panel(0, 'pour', 'pour', `<div class="me-cream" data-sc aria-hidden="true"></div>
${dish(hero, 'hero', true)}${stream()}${ripple()}${jug()}
<div class="me-wordbox"><svg class="me-word" role="img" aria-label="${esc1(D.name)}" viewBox="${g.x} ${g.y} ${g.w} ${g.h}" preserveAspectRatio="xMidYMid meet"></svg></div>
<div class="me-col c0"><div class="me-head"><h1 class="split me-h">${esc1(line)}</h1>${small ? `<p class="me-line fade">${esc1(small)}</p>` : ''}</div><i class="me-gap"></i>
<div class="me-foot"><div class="ctas fade">${B('#tables', 'Book a table')}${B('#menu', 'See the menu', 'ghost')}</div></div></div>`);

    const chaps = chapters.map(({ m, i, liq, also }) => {
      const tags = parts(m.desc), price = m.price > 0 ? K.inr(m.price) : '';
      const body = tags.length ? `<ul class="me-tags">${tags.map(t => `<li>${esc1(t)}</li>`).join('')}</ul>` : m.desc ? `<p class="me-d">${esc1(m.desc)}</p>` : '';
      return panel(i + 1, liq, 'chap', `<div class="me-cream" data-sc aria-hidden="true"></div><i class="me-disc" data-sc aria-hidden="true"></i>${dish(m)}
<div class="me-col"><div class="me-head"><p class="me-k">${veg(m)}<span>${esc1(m.section)}</span></p><h2 class="me-h">${esc1(m.name)}</h2><p class="me-script"><span>${NOTES[i % 3]}</span>${flourish}</p></div>
<div class="me-more">${body}<div class="ctas">${B('#tables', 'Book a table')}<a class="me-link" href="#menu">Full menu</a></div></div></div>
<div class="me-side"><div class="me-sidein"><h3 class="me-sh"><span>${esc1(m.section)}</span>${flourish}</h3>${price ? `<p class="me-price">${price}</p>` : ''}${m.desc ? `<p class="me-sd">${esc1(m.desc)}</p>` : ''}${cups(also, 'Also in ' + m.section, K)}
<div class="ctas">${B('#tables', 'Book a table')}${B('#menu', 'See the menu')}</div></div></div>`);
    }).join('');

    const n = chapters.length + 1;
    const end = panel(n, 'slate', 'cup', `<div class="me-night" data-sc aria-hidden="true"></div>
${glass ? `<div class="me-glass cut" data-sc><i class="me-pool"></i>${pic(last, 'bowl')}</div>` : dish(last, 'fin')}
${stream()}${ripple()}${jug()}
<div class="me-col me-last">${closer(D, { cls: 'me-end', line: D.headline || (last.ok ? 'Your ' + last.name.toLowerCase() + ' is waiting.' : 'Your table is waiting.') })}</div>`);

    return `<i class="me-pad" aria-hidden="true"></i>${p0}${chaps}${end}`;
  },

  init(K) {
    const { pin, $, $$ } = K;
    const { chapters, glass } = plan(K.D);
    const panels = $$('.me-p', pin), cols = panels.map(p => $('.me-col', p));
    const heads = panels.map(p => $('.me-h, .en', p));
    const pad = $('.me-pad', pin);
    const liqs = ['pour', ...chapters.map(c => c.liq), 'slate'];
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const sets = lineSets(K.D.name), wsvg = $('.me-word', pin), wbox = $('.me-wordbox', pin);

    const fit = (h, start, width, maxH) => {
      let f = Math.round(start);
      h.style.fontSize = f + 'px';
      while (f > 22 && (h.scrollWidth > width + 1 || h.offsetHeight > maxH)) h.style.fontSize = (f = Math.floor(f * 0.94)) + 'px';
      return f;
    };
    const box = (e, x, y, w, h) => { if (!e) return; e.style.left = Math.round(x) + 'px'; e.style.top = Math.round(y) + 'px'; e.style.width = Math.round(w) + 'px'; e.style.height = Math.round(h) + 'px'; };
    /* the word takes the line breaks that give the largest letters in its box, then stretches to fill it */
    const word3d = (x, y, w, h, atTop) => {
      let best = null;
      for (const lines of sets) {
        drawWord(wsvg, lines); const b = wordBox(wsvg, lines); if (!b || b.w < 60) return;
        const s = Math.min(w / b.w, h / b.h); if (!best || s > best.s * 1.12) best = { lines, b, s };
      }
      drawWord(wsvg, best.lines);
      const { b } = best, s = best.s, sx = clamp(w / (b.w * s), 1, 1.28);
      wsvg.setAttribute('viewBox', `${b.x} ${b.y} ${b.w} ${b.h}`); wsvg.setAttribute('preserveAspectRatio', 'none');
      const ww = b.w * s * sx, hh = b.h * s;
      box(wbox, x + (w - ww) / 2, atTop ? y : y + (h - hh) / 2, ww, hh);
      return hh;
    };
    /* the jug (its spout at 5 %, 44 % of its box) pours from (sx, sy) down to endY, where the rings lie */
    const pour = (p, sx, sy, size, endY, ring) => {
      const j = $('.me-jug', p), st = $('.me-stream', p); if (!j) return;
      box(j, sx - size * 0.052, sy - size * 0.44, size, size);
      const sw = Math.max(8, size * 0.055);
      box(st, sx - sw * 0.55, sy - sw * 0.2, sw, Math.max(10, endY - sy));
      box($('.me-ripple', p), sx - ring / 2, endY - ring * 0.32 * 0.62, ring, ring * 0.32);
    };

    const layout = () => {
      const W = K.W, H = K.H, mob = K.mob, pd = pad.offsetWidth || 20, top = mob ? 72 : 80;
      cols.forEach(c => { c.style.cssText = ''; c.classList.remove('tight', 'tighter'); });
      $$('.me-side', pin).forEach(s => { s.style.cssText = ''; s.classList.remove('tight'); });

      /* ---- 1. the pour: the stream ends in the middle of the cup ---- */
      {
        const p = panels[0], col = cols[0], h1 = heads[0], d = $('.me-dish', p), cream = $('.me-cream', p);
        const cw = W - pd * 2;
        col.style.left = pd + 'px';
        if (mob) {
          const wh = Math.min(H * 0.18, cw * 0.56);
          const used = word3d(pd, top + 4, cw, wh, true) || wh;
          const ct = top + used + 12;
          col.style.width = cw + 'px'; col.style.top = ct + 'px'; col.style.height = (H - ct - 16) + 'px';
          fit(h1, Math.min(W * 0.082, 52), cw, H * 0.11);
          const hh = $('.me-head', col).offsetHeight, fh = $('.me-foot', col).offsetHeight;
          const free = H - 16 - fh - 14 - (ct + hh + 10);
          const D = Math.round(clamp(free / 1.42, W * 0.36, W * 0.72)), js = D * 0.56;
          const cx = W * 0.44, dy = ct + hh + 10 + Math.max(js * 0.54, (free - D) * 0.7);
          box(d, cx - D / 2, dy, D, D);
          box(cream, 0, dy + D * 0.5, W, H - dy - D * 0.5);
          pour(p, cx, dy - js * 0.1, js, dy + D * 0.5, D * 0.3);
        } else {
          const D = Math.round(Math.min(H * 0.44, W * 0.3)), cx = W * 0.68, dy = H - D - 26;
          const js = Math.min(H * 0.24, D * 0.56), sy = dy - js * 0.14;
          const wh = sy - js * 0.44 - top - 6;
          word3d(Math.max(pd, W * 0.1), top + 4, W - 2 * Math.max(pd, W * 0.1), wh);
          box(d, cx - D / 2, dy, D, D);
          box(cream, W * 0.5, dy - 14, W * 0.5, H - dy + 14);
          pour(p, cx, sy, js, dy + D * 0.5, D * 0.3);
          const colw = W * 0.5 - pd - 32, ct = Math.min(dy - 16, sy);
          col.style.width = colw + 'px'; col.style.top = ct + 'px'; col.style.height = (H - ct - 30) + 'px';
          let f = fit(h1, Math.min(H * 0.092, W * 0.052), colw, H * 0.27);
          while (f > 28 && $('.me-head', col).offsetHeight + $('.me-foot', col).offsetHeight + 8 > H - ct - 30) h1.style.fontSize = (f = Math.floor(f * 0.93)) + 'px';
        }
      }

      /* ---- 2-4. the split: words | dish | card. The dish shrinks before it would touch either. ---- */
      for (let i = 1; i <= chapters.length; i++) {
        const p = panels[i], col = cols[i], h = heads[i], d = $('.me-dish', p), disc = $('.me-disc', p), cream = $('.me-cream', p), side = $('.me-side', p);
        if (mob) {
          const cw = W - pd * 2;
          col.style.left = pd + 'px'; col.style.width = cw + 'px'; col.style.top = (top + 2) + 'px';
          fit(h, Math.min(W * 0.128, 78), cw, H * 0.135);
          side.style.left = '0px'; side.style.width = W + 'px';
          const sc = () => $('.me-sidein', side).offsetHeight;
          const room = () => H - top - 2 - col.offsetHeight - sc() - 44;
          if (room() < W * 0.62) side.classList.add('tight');
          if (room() < W * 0.55) col.classList.add('tight');
          const free = room(), D = Math.round(clamp(free, 80, Math.min(W * 0.78, 580)));
          const dy = top + 2 + col.offsetHeight + 8 + Math.max(0, free - D) * 0.4;
          box(d, (W - D) / 2, dy, D, D);
          box(disc, (W - D) / 2, dy, D, D);
          const ct = dy + D + 8;
          box(cream, 0, ct, W, H - ct);
          side.style.top = (ct + 8) + 'px'; side.style.height = (H - ct - 8) + 'px';
        } else {
          const left = Math.round(W * 0.345), right = Math.round(W * 0.675), mid = right - left;
          const D = Math.round(Math.min(H * 0.64, mid - 28, H - top - 72)), cx = left + mid / 2, cy = top + (H - top) / 2 - 8;
          box(d, cx - D / 2, cy - D / 2, D, D);
          box(disc, cx - D * 0.5, cy - D * 0.5, D, D);
          box(cream, right, top, W - right, H - top);
          const colw = left - pd - 4, avail = H - top - 36;
          col.style.left = pd + 'px'; col.style.width = colw + 'px'; col.style.top = (top + 6) + 'px'; col.style.height = avail + 'px';
          const start = Math.min(H * 0.105, W * 0.056);
          let f = fit(h, start, colw, H * 0.34);
          const over = () => $('.me-head', col).offsetHeight + $('.me-more', col).offsetHeight > avail - 8;
          while (over() && f > start * 0.6) h.style.fontSize = (f = Math.floor(f * 0.93)) + 'px';
          if (over()) col.classList.add('tight');
          const gut = Math.max(20, Math.min(56, W * 0.032)), sw2 = W - right - gut * 2;
          side.style.left = (right + gut) + 'px'; side.style.width = sw2 + 'px'; side.style.top = (top + 12) + 'px'; side.style.height = (H - top - 12 - 86) + 'px';
          fit($('.me-sh', side), Math.min(W * 0.036, H * 0.072), sw2, H * 0.2);
          if ($('.me-sidein', side).offsetHeight > side.clientHeight) side.classList.add('tight');
        }
      }

      /* ---- 5. the cup: the stream goes through the rim and stops on the drink ---- */
      {
        const n = panels.length - 1, p = panels[n], col = cols[n], h = heads[n];
        const g = $('.me-glass', p) || $('.me-dish.fin', p), img = $('img.pc-cut', g);
        const ar = img && img.naturalWidth ? img.naturalWidth / img.naturalHeight : 0;
        let cx, bottom, maxW, maxH;
        if (mob) {
          const cw = W - pd * 2;
          col.style.left = pd + 'px'; col.style.width = cw + 'px';
          fit(h, Math.min(W * 0.17, 108), cw, H * 0.13);
          const ch = col.offsetHeight;
          cx = W * 0.45; bottom = H - ch - 40;
          maxW = W * 0.68; maxH = bottom - top - Math.min(W * 0.24, H * 0.13);
          col.style.top = (bottom + 18) + 'px';
        } else {
          cx = W * 0.65; bottom = H - 30;
          maxH = Math.min(H * 0.56, H - top - 130); maxW = W * 0.3;
          const colw = cx - maxW / 2 - pd - 32;
          col.style.left = pd + 'px'; col.style.width = colw + 'px'; col.style.top = top + 'px'; col.style.height = (H - top - 40) + 'px';
          let f = fit(h, Math.min(H * 0.18, W * 0.1), colw, H * 0.36);
          const over = () => [...col.firstElementChild.children].reduce((s, e) => s + e.offsetHeight + 24, 0) > H - top - 48;
          while (over() && f > 34) h.style.fontSize = (f = Math.floor(f * 0.93)) + 'px';
        }
        /* the box is the picture's own shape, so its surface is where the sum says it is */
        const shape = ar || (g.classList.contains('me-glass') ? 0.77 : 1);
        const gw = Math.min(maxW, maxH * shape), gh = gw / shape, gx = cx - gw / 2, gy = bottom - gh;
        box(g, gx, gy, gw, gh);
        const surf = !g.classList.contains('me-glass') ? 0.45 : img && /mcold/.test(img.src) ? 0.21 : 0.17;
        const js = Math.min(gw * 0.66, mob ? W * 0.34 : H * 0.28);
        pour(p, gx + gw * 0.52, Math.max(top + js * 0.46, gy - js * 0.12), js, gy + gh * surf, gw * 0.42);
        const night = $('.me-night', p); night.style.setProperty('--gx', cx + 'px'); night.style.setProperty('--gy', (gy + gh * 0.55) + 'px');
      }

      panels.forEach((p, n) => {
        $$('.me-nophoto>span', p).forEach(s => K.fitWord(s, s.parentElement.clientWidth * 0.7, s.parentElement.clientHeight * 0.22));
        if (n) edge(p, W);
      });
    };
    layout();

    /* ---------- the scrubbed timeline ---------- */
    const onCream = l => !K.mob && l !== 'slate'; // the chapter counter sits on the cream panel on wide screens
    const set = l => ({ '--shc': LIQ[l].bg, '--cntb': onCream(l) ? INK : LIQ[l].fg, '--cntc': onCream(l) ? '#7a5a42' : LIQ[l].mu, color: LIQ[l].fg });
    paint0(K, { ...LIQ.pour, shc: LIQ.pour.bg });
    gsap.set(pin, set('pour'));
    gsap.set(panels.slice(1), { visibility: 'hidden' });
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.inOut' } });
    const labels = ['hero'], names = ['Scroll'], heat = [[0, 'bean']];
    const START = 0.35, EACH = 2, WIPE = 0.86;
    tl.addLabel('hero', 0);
    for (let i = 1; i < panels.length; i++) {
      const T = START + (i - 1) * EACH, p = panels[i], end = i === panels.length - 1;
      tl.set(p, { visibility: 'visible' }, T)
        .fromTo(p, { y: () => K.H + K_EDGE }, { y: 0, duration: WIPE, immediateRender: false }, T)
        .set(panels[i - 1], { visibility: 'hidden' }, T + WIPE + 0.01)
        .set(pin, { '--shc': LIQ[liqs[i]].bg, color: LIQ[liqs[i]].fg }, T + WIPE * 0.2);
      const obj = $('.me-dish .obj', p);
      if (obj) tl.fromTo(obj, { scale: 0.9 }, { scale: 1, duration: WIPE, ease: 'power3.out', immediateRender: false }, T + WIPE * 0.4);
      if (end) {
        const st = $('.me-stream', p), rp = $('.me-ripple', p), j = $('.me-jug svg', p);
        tl.fromTo(j, { rotation: 24 }, { rotation: 0, duration: 0.4, ease: 'power2.out', immediateRender: false }, T + WIPE * 0.7)
          .fromTo(st, { scaleY: 0 }, { scaleY: 1, duration: 0.3, ease: 'power1.in', immediateRender: false }, T + WIPE + 0.1)
          .fromTo(rp, { scale: 0.3, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.3, ease: 'power2.out', immediateRender: false }, T + WIPE + 0.38);
        tl.addLabel('end', T + WIPE + 0.8).to({}, { duration: 0.6 }, T + WIPE + 0.8);
        labels.push('end'); names.push('Visit'); heat.push([0, 'bean']);
      } else {
        const c = chapters[i - 1].m, label = 'c' + i;
        tl.addLabel(label, T + WIPE + 0.35);
        labels.push(label); names.push(c.section.length <= 16 ? c.section : word(c.section, 14)); heat.push([0, 'bean']);
      }
    }

    let raf = 0;
    const refit = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { layout(); window.ScrollTrigger && ScrollTrigger.refresh(); }); };
    if (document.fonts) { document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', refit); document.fonts.load && document.fonts.load('900 200px Fraunces').then(refit, () => 0); }
    new IntersectionObserver(es => pin.classList.toggle('me-off', !es[0].isIntersecting), { rootMargin: '80px' }).observe(pin);
    // the header takes the film's colours while the scene is under it
    const nav = document.querySelector('.nav');
    if (nav) new IntersectionObserver(es => nav.classList.toggle('me-onpin', es[0].isIntersecting), { rootMargin: '-8px 0px -94% 0px' }).observe(pin);

    $$('.me-glass img.pc-cut', pin).forEach(im => { if (!im.complete) im.addEventListener('load', refit, { once: true }); });

    const p0 = panels[0];
    return {
      tl, labels, names, heat, measure: layout,
      // the counter takes its ink from the screen it stands on (set here: a timeline .set() lost the value)
      onChapter: i => { const c = set(liqs[i]); pin.style.setProperty('--cntb', c['--cntb']); pin.style.setProperty('--cntc', c['--cntc']); },
      preIntro: () => {
        gsap.set($('.me-dish.hero', p0), { y: 40, autoAlpha: 0 });
        gsap.set(wbox, { scale: 0.92, autoAlpha: 0 });
        gsap.set($('.me-jug', p0), { autoAlpha: 0, x: 40 });
        gsap.set($('.me-stream', p0), { scaleY: 0 });
        gsap.set($('.me-ripple', p0), { scale: 0.3, autoAlpha: 0 });
        gsap.set($('.me-cream', p0), { yPercent: 100 });
      },
      intro: () => {
        return gsap.timeline()
          .to(wbox, { scale: 1, autoAlpha: 1, duration: 0.9, ease: 'power3.out' }, 0.05)
          .to($('.me-cream', p0), { yPercent: 0, duration: 0.9, ease: 'power3.out' }, 0.1)
          .to($('.me-dish.hero', p0), { y: 0, autoAlpha: 1, duration: 0.8, ease: 'power3.out' }, 0)
          .to($('.me-jug', p0), { x: 0, autoAlpha: 1, duration: 0.7, ease: 'power3.out' }, 0.3)
          .to($('.me-stream', p0), { scaleY: 1, duration: 0.45, ease: 'power1.in' }, 0.85)
          .to($('.me-ripple', p0), { scale: 1, autoAlpha: 1, duration: 0.5, ease: 'power2.out' }, 1.28);
      }
    };
  }
};
})();
