/* ============================================================
   Everything below the opening scene is the same for all seven designs.
   DATA has the shape website_public(slug) returns (SiteData in lib/website.ts) plus `tables`.
   ============================================================ */
{
const LIVE = window.LIVE || null;
const D = window.DATA, DS = window.DESIGN, ID = window.DESIGN_ID, S = window.STAGES[ID];
const CUT = { '/site7/img/kadai.webp': 'mr', '/site7/img/skewers.webp': 'mx' };
// an ordinary photo (not a cut-out) is shown on a round plate instead of floating free (class pl)
const picCls = src => { const m = D.menu.flatMap(c => c.items).find(x => x.image_url === src); return m && !m.image_cut ? 'pl' : (CUT[src] || ''); };
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const body = document.body;
const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = n => String(n).padStart(2, '0');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOTION = !!(window.gsap && window.ScrollTrigger) && !reduce;
const TOUCH = matchMedia('(pointer: coarse)').matches; // a finger (iPad, phone): the browser's own scrolling, nothing heavy per frame
const roll = t => `<span class="r"><span>${esc(t)}</span><span aria-hidden="true">${esc(t)}</span></span>`;
const lum = hex => { const h = hex.replace('#', ''); const v = [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16) / 255); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const LIGHT = lum(DS.pal.base.bg) > 0.5;
document.title = `${D.name} — ${DS.label} design`;
addEventListener('hashchange', () => { const w = location.hash.slice(1); if (window.DESIGNS[w] && w !== ID) location.reload(); });

/* ---------- colours: each section takes its own palette from the design ---------- */
$$('[data-pal]').forEach(el => { const p = DS.pal[el.dataset.pal]; if (p) for (const k in p) el.style.setProperty('--' + k, p[k]); });
if (LIGHT) $('#fx').style.mixBlendMode = 'normal';

/* ---------- India time, the way lib/website.ts counts it ---------- */
const mins = t => { const [h, m] = String(t).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const istNow = () => new Date(Date.now() + 5.5 * 3600e3);
const istMins = () => { const d = istNow(); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const openNow = (o, c) => { if (!o || !c) return null; const a = mins(o), b = mins(c), n = istMins(); if (a === b) return true; return a < b ? n >= a && n < b : n >= a || n < b; };
const clock = t => { if (!t) return ''; const m = mins(t), h = Math.floor(m / 60) % 24, mm = m % 60, h12 = h % 12 || 12; return `${h12}${mm ? ':' + pad2(mm) : ''} ${h < 12 ? 'am' : 'pm'}`; };
const dayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });
const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', timeZone: 'Asia/Kolkata' });
const longFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const ago = iso => { const s = Math.max(0, (Date.now() - new Date(iso)) / 1000); return s < 90 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' days ago'; };
const splitChars = (el, text) => { el.innerHTML = [...text].map(c => `<span class="ch">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join(''); return $$('.ch', el); };
const headHTML = h => { h = h || D.name; const i = h.indexOf('. '); return i > 0 ? `${esc(h.slice(0, i + 1))} <em>${esc(h.slice(i + 2))}</em>` : esc(h); };

/* ---------- the opening scene: drawn by the design ---------- */
const pin = $('#pin');
const K = { D, DS, pin, $, $$, esc, inr, pad2, splitChars, headHTML, MOTION, LIGHT, on: true, W: 0, H: 0, mob: false };
K.item = src => D.menu.flatMap(c => c.items).find(m => m.image_url === src);
pin.innerHTML = S.html(D, K) + '<div class="shade" aria-hidden="true"></div><div class="cnt" aria-label="Chapters"><span class="cl"><b>01</b><span class="of"></span><span class="nm">Scroll</span></span><div class="dots"></div></div><div class="prog" aria-hidden="true"><i></i></div>';

/* ---------- fill the page from DATA ---------- */
const nameHTML = esc(D.name).replace('&amp;', '<i>&amp;</i>');
$$('[data-name]').forEach(e => { e.innerHTML = nameHTML; });
$('#loader .lg').innerHTML = [...D.name].map(c => c === '&' ? '<span><i>&amp;</i></span>' : `<span>${c === ' ' ? ' ' : esc(c)}</span>`).join('');
$$('[data-tagline]').forEach(e => { e.textContent = D.tagline || (D.cuisines || []).join(' · '); });
$$('[data-headline]').forEach(e => { e.innerHTML = headHTML(D.headline || D.name); }); // a property with no headline shows its name
$$('[data-about]').forEach(e => { e.textContent = D.about || ''; });
const hoursTxt = D.opens_at && D.closes_at ? `${clock(D.opens_at)} – ${clock(D.closes_at)}` : '';
const drawStatus = () => {
  const o = openNow(D.opens_at, D.closes_at);
  $$('[data-status]').forEach(s => {
    s.classList.toggle('shut', o === false);
    s.querySelector('span').textContent = o === null ? '' : o ? `Open now · till ${clock(D.closes_at)}` : `Closed · opens ${clock(D.opens_at)}`;
  });
};
drawStatus(); setInterval(drawStatus, 60e3);
const HAS_ROOMS = !!(D.rooms && D.rooms.length);
$('[data-hours]').textContent = hoursTxt ? 'Open every day, ' + hoursTxt : '';
$('[data-hours2]').innerHTML = (hoursTxt ? `Kitchen<br>${esc(hoursTxt)}` : '') + (D.check_in_time ? `<br><span style="color:var(--mu);font-size:.8em">Check-in ${esc(clock(D.check_in_time))} · out ${esc(clock(D.check_out_time))}</span>` : '');
const addr = [D.address, [D.district, D.pincode].filter(Boolean).join(' ')].filter(Boolean);
$('[data-addr]').innerHTML = addr.map(esc).join('<br>');
$('[data-maps]').href = D.links?.google || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(D.name + ', ' + addr.join(', '))}`;
const tel = D.phone ? 'tel:' + D.phone.replace(/(?!^\+)[^\d]/g, '') : null;
$$('[data-tel]').forEach(a => { if (tel) a.href = tel; else a.remove(); });
$('[data-phone]').textContent = D.phone || '';
const wa = D.links?.whatsapp ? 'https://wa.me/' + ('91' + D.links.whatsapp.replace(/\D/g, '')).replace(/^9191/, '91') : null;
if (wa) $('[data-wa]').href = wa; else $('[data-wa]').remove();
if (D.email) $('[data-mail]').href = 'mailto:' + D.email; else $('[data-mail]').remove();
const SOC = { instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', google: 'Google reviews' };
$('[data-social]').innerHTML = Object.keys(SOC).filter(k => D.links?.[k]).map(k => `<a class="roll" href="${esc(D.links[k])}" target="_blank" rel="noopener">${roll(SOC[k] + ' ↗')}</a>`).join('');
if (!$('[data-social]').innerHTML) { const fc = $('[data-social]').parentElement; fc.parentElement.classList.add('no-soc'); fc.remove(); } // no links: no empty Follow box
$('[data-copy]').textContent = `© ${istNow().getUTCFullYear()} ${D.name}` + (D.fssai_no ? ` · FSSAI ${D.fssai_no}` : '');
$('[data-word]').innerHTML = [...D.name].map(c => c === '&' ? '<span class="amp">&amp;</span>' : c === ' ' ? '<span class="gap" aria-hidden="true"></span>' : `<span>${esc(c)}</span>`).join('');
$('[data-checkin]').innerHTML = D.check_in_time ? `Check-in ${esc(clock(D.check_in_time))}<br>Check-out ${esc(clock(D.check_out_time))}` : '';
{ const all = (D.menu || []).flatMap(s => s.items || []), ph = all.filter(i => i.image_url).slice(0, 7);
  $('[data-fdish]').innerHTML = ph.length >= 2 ? ph.map((i, n) => `<span class="t${i.image_cut ? ' c' : ''}" style="transition-delay:${n * 0.07}s"><img src="${esc(i.image_url)}" alt="" loading="lazy" decoding="async"></span>`).join('') + `<span class="tx">${all.length} dishes on the menu</span>` : ''; }
$('[data-fcall]').innerHTML = HAS_ROOMS ? 'Come hungry. <em>Stay a night.</em>' : 'Come hungry. <em>Leave happy.</em>';
{ const bits = [...(D.cuisines || []), hoursTxt && 'Open ' + hoursTxt, D.district, HAS_ROOMS && 'Rooms', 'Book a table']; const one = bits.filter(Boolean).map(b => `<span>${esc(b)}</span>`).join(''); $('.band .tr').innerHTML = one + one + one + one; }
const tick1 = () => { const d = istNow(); $('#fclock').textContent = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`; };
tick1(); setInterval(tick1, 1000);
if (!HAS_ROOMS) { $('#rooms').remove(); $$('a[href="#rooms"]').forEach(a => a.remove()); }

/* ---------- one list of dishes; the bag is shared by the selector and the menu ---------- */
const ITEMS = D.menu.flatMap((c, ci) => c.items.map((m, mi) => ({ ...m, cat: c.name, ci, id: `m${ci}-${mi}` })));
const byId = Object.fromEntries(ITEMS.map(m => [m.id, m]));
const bag = {};
let SIG = [], cur = 0;
const drawBag = () => {
  let n = 0, t = 0;
  for (const id in bag) { n += bag[id]; t += bag[id] * byId[id].price; }
  $('#bagt').textContent = n + (n === 1 ? ' item · ' : ' items · ') + inr(t);
  $('#bag').classList.toggle('show', n > 0); body.classList.toggle('bagon', n > 0);
  $$('.plus').forEach(b => { const q = bag[b.dataset.id] || 0; b.classList.toggle('has', q > 0); b.querySelector('b').textContent = q; });
  const s = SIG[cur]; if (s) { const q = bag[s.id] || 0, b = $('#madd'); b.textContent = q ? 'Added · ' + q : 'Add to order'; b.classList.toggle('on', q > 0); }
};
const fly = from => {
  if (!MOTION) return;
  const a = from.getBoundingClientRect(), bg = $('#bag').getBoundingClientRect();
  const d = document.createElement('i'); d.className = 'fly'; body.appendChild(d);
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = bg.left + 60, y1 = innerHeight - 46;
  gsap.set(d, { x: x0, y: y0 });
  gsap.timeline({ onComplete: () => d.remove() })
    .to(d, { x: x1, duration: 0.75, ease: 'power1.inOut' }, 0)
    .to(d, { y: Math.min(y0, y1) - 120, duration: 0.35, ease: 'power2.out' }, 0)
    .to(d, { y: y1, duration: 0.4, ease: 'power2.in' }, 0.35)
    .to(d, { scale: 0.3, autoAlpha: 0, duration: 0.15 }, 0.7);
};
const addOne = (id, el) => { bag[id] = (bag[id] || 0) + 1; drawBag(); el && fly(el); };
$('#send').addEventListener('click', () => { for (const k in bag) delete bag[k]; drawBag(); $('#bagt').textContent = 'Sent to the kitchen'; $('#bag').classList.add('show'); setTimeout(() => $('#bag').classList.remove('show'), 2200); });

/* ---------- section numbers follow the sections this property has ---------- */
$$('.idx[data-n]').forEach((p, i) => { p.textContent = `(${pad2(i + 2)}) ` + p.textContent; });

/* ---------- signature selector: dishes with photos, a section at a time (siteSignature) ---------- */
SIG = (() => { const lanes = D.menu.map((c, ci) => c.items.map((m, mi) => byId[`m${ci}-${mi}`]).filter(m => m.image_url)); const out = []; for (let i = 0; out.length < 6 && lanes.some(l => l.length > i); i++) for (const l of lanes) if (l[i] && out.length < 6) out.push(l[i]); return out; })();
const wordOf = m => { const ws = m.name.split(/[\s-]+/).filter(Boolean); return ws[0].length <= 12 ? ws[0] : (ws.find(w => w.length >= 4 && w.length <= 12) || ws[0]); }; // whole word: fitM scales it to the stage
$('.mlist').innerHTML = SIG.map((d, i) => `<li><button type="button" role="tab" aria-selected="${i ? 'false' : 'true'}" data-i="${i}"><span class="n">${pad2(i + 1)}</span><b>${esc(d.name)}</b><span class="p">${inr(d.price)}</span></button></li>`).join('');
const tabs = $$('.mlist button');
const fillInfo = d => {
  const i = SIG.indexOf(d);
  $('#mnum').textContent = pad2(i + 1) + ' / ' + pad2(SIG.length) + ' · ' + d.cat;
  $('#mname').textContent = d.name; $('#mnote').textContent = d.description || ''; $('#mprice').textContent = inr(d.price);
  $('#mtags').innerHTML = [d.is_veg ? 'Veg' : 'Non-veg', d.cat].map(t => `<span>${esc(t)}</span>`).join('');
  const im = $('#mimg'); im.src = d.image_url; im.alt = d.name; im.className = picCls(d.image_url);
  tabs.forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-selected', j === i ? 'true' : 'false'); });
  const l = $('.mlist'); if (l.scrollWidth > l.clientWidth) l.scrollTo({ left: tabs[i].offsetLeft - l.clientWidth / 2 + tabs[i].clientWidth / 2, behavior: 'smooth' });
  drawBag();
};
SIG.forEach(d => { const im = new Image(); im.src = d.image_url; });
// the dish word is drawn twice, like the hero: a soft fill behind the dish and a thin outline over it
let fitM = () => {};
const setWord = w => { const ch = $$('.mword>span').flatMap(s => splitChars(s, w)); fitM(); return ch; };
let showDish = i => { cur = (i + SIG.length) % SIG.length; fillInfo(SIG[cur]); setWord(wordOf(SIG[cur])); };
if (SIG.length) showDish(0); else $('#signature').remove();
$('.mlist')?.addEventListener('click', e => { const b = e.target.closest('button'); if (b && +b.dataset.i !== cur) showDish(+b.dataset.i, +b.dataset.i > cur ? 1 : -1); });
$('.mlist')?.addEventListener('keydown', e => { if (!/Arrow(Right|Left|Down|Up)/.test(e.key)) return; e.preventDefault(); const d = /Right|Down/.test(e.key) ? 1 : -1; showDish(cur + d, d); tabs[cur].focus(); });
$('#mnext')?.addEventListener('click', () => showDish(cur + 1, 1));
$('#mprev')?.addEventListener('click', () => showDish(cur - 1, -1));
let sx = null;
$('.mstage')?.addEventListener('pointerdown', e => { sx = e.clientX; });
$('.mstage')?.addEventListener('pointerup', e => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 50) showDish(cur + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); });
$('#madd')?.addEventListener('click', e => addOne(SIG[cur].id, e.currentTarget));

/* ---------- full menu; the left column carries the section's own dish ---------- */
const vegCount = ITEMS.filter(m => m.is_veg).length;
$('[data-menusum]').textContent = `${ITEMS.length} dishes in ${D.menu.length} sections, ${vegCount} of them vegetarian. A price changed in the app is the price here.`;
$('[data-updated]').textContent = 'Menu updated ' + ago(D.updated_at);
$('.chips').insertAdjacentHTML('beforeend', D.menu.map((c, i) => `<button type="button" class="chip" data-c="${i}">${esc(c.name)}<sup>${pad2(c.items.length)}</sup></button>`).join(''));
const picOf = c => c.items.find(m => m.image_url);
$('.mcats').innerHTML = D.menu.map((c, ci) => {
  const lo = Math.min(...c.items.map(m => m.price)), veg = c.items.filter(m => m.is_veg).length, pic = picOf(c);
  const meta = `${pad2(c.items.length)} dishes · from ${inr(lo)}${veg ? ` · ${veg === c.items.length ? 'all veg' : veg + ' veg'}` : ''}`;
  const fig = `<figure class="cpic" aria-hidden="true"><div class="disc">${pic ? `<img src="${esc(pic.image_url)}" alt="" loading="lazy" class="${picCls(pic.image_url)}">` : `<span class="num">${pad2(ci + 1)}</span>`}</div><figcaption><b>${esc((pic || c.items[0]).name)}</b><span>${inr((pic || c.items[0]).price)}</span></figcaption></figure>`;
  return `<section class="cat" id="cat-${ci}" aria-labelledby="cath-${ci}" data-c="${ci}"><header><h3 id="cath-${ci}">${esc(c.name)}</h3><p class="meta">${meta}</p>${fig}</header><ul>${c.items.map((m, mi) => { const id = `m${ci}-${mi}`; return `<li class="row" data-id="${id}" data-veg="${m.is_veg ? 1 : 0}"><span class="vd${m.is_veg ? '' : ' nv'}" role="img" aria-label="${m.is_veg ? 'Vegetarian' : 'Non-vegetarian'}"></span><span class="rn"><b>${esc(m.name)}${m.image_url ? '<span class="phtag">photo</span>' : ''}</b>${m.description ? `<small>${esc(m.description)}</small>` : ''}</span><span class="pr">${inr(m.price)}</span><button type="button" class="plus" data-id="${id}" aria-label="Add ${esc(m.name)}">+<b>0</b></button><i class="ln"></i></li>`; }).join('')}</ul></section>`;
}).join('');
$('.mcats').addEventListener('click', e => { const b = e.target.closest('.plus'); if (b) addOne(b.dataset.id, b); });
/* hover a row: the caption follows it, and a dish with a photo takes the plate */
const setPic = (cat, m) => {
  const fig = cat.querySelector('.cpic'); if (!fig) return;
  const c = D.menu[+cat.dataset.c], show = m || picOf(c) || c.items[0];
  const cap = fig.querySelector('figcaption'); cap.innerHTML = `<b>${esc(show.name)}</b><span>${inr(show.price)}</span>`;
  const img = fig.querySelector('img'), want = (m && m.image_url) || (picOf(c) || {}).image_url;
  if (!img || !want || img.getAttribute('src') === want) return;
  img.classList.add('out'); clearTimeout(img._t);
  img._t = setTimeout(() => { img.src = want; img.className = picCls(want); img.classList.add('out'); requestAnimationFrame(() => requestAnimationFrame(() => img.classList.remove('out'))); }, 260);
};
$('.mcats').addEventListener('pointerover', e => { const r = e.target.closest('.row'); if (r) setPic(r.closest('.cat'), byId[r.dataset.id]); });
$$('.cat').forEach(c => c.addEventListener('pointerleave', () => setPic(c, null)));
const applyFilter = () => {
  const veg = $('#vegonly').checked, q = $('#q').value.trim().toLowerCase();
  let shown = 0;
  $$('.row').forEach(r => { const m = byId[r.dataset.id]; const ok = (!veg || m.is_veg) && (!q || (m.name + ' ' + (m.description || '')).toLowerCase().includes(q)); r.classList.toggle('gone', !ok); if (ok) shown++; });
  $$('.cat').forEach(c => c.classList.toggle('gone', !c.querySelector('.row:not(.gone)')));
  $$('.chip').forEach(ch => ch.hidden = $('#cat-' + ch.dataset.c).classList.contains('gone'));
  $('#count').textContent = (veg || q) ? `Showing ${shown} of ${ITEMS.length}` + (shown ? '' : ' — nothing matches; try another word') : '';
  movePill(); window.ScrollTrigger && ScrollTrigger.refresh();
};
$('#vegonly').addEventListener('change', applyFilter);
$('#q').addEventListener('input', applyFilter);
let activeCat = 0;
const movePill = () => {
  const ch = $(`.chip[data-c="${activeCat}"]`), pill = $('.chips .pill');
  $$('.chip').forEach(c => c.classList.toggle('on', c === ch));
  if (!ch || ch.hidden) { pill.style.width = '0px'; return; }
  pill.style.width = ch.offsetWidth + 'px'; pill.style.transform = `translateX(${ch.offsetLeft}px)`;
  const box = $('.chips'); if (box.scrollWidth > box.clientWidth) box.scrollTo({ left: ch.offsetLeft - box.clientWidth / 2 + ch.offsetWidth / 2, behavior: 'smooth' });
};
movePill(); addEventListener('resize', movePill); document.fonts && document.fonts.ready.then(movePill);

/* ---------- tables ---------- */
if (D.tables && D.tables.length) {
const book = { day: 0, slot: null, guests: 2, table: null };
const dayDate = i => new Date(Date.now() + i * 864e5);
$('#days').innerHTML = Array.from({ length: 7 }, (_, i) => { const d = dayDate(i); return `<button type="button" class="dchip${i ? '' : ' on'}" data-d="${i}" aria-pressed="${i ? 'false' : 'true'}"><span>${i === 0 ? 'Today' : i === 1 ? 'Tmrw' : esc(dayFmt.format(d))}</span><b>${esc(dateFmt.format(d))}</b></button>`; }).join('');
const slotsFor = di => {
  if (!D.opens_at || !D.closes_at) return [];
  const a = mins(D.opens_at); let b = mins(D.closes_at); if (b <= a) b += 1440;
  const out = []; for (let m = a; m <= b - 60; m += 30) out.push(m);
  const now = istMins();
  // "Today" is the session that opens today; after midnight last night's tail is not shown under today's date
  return out.map(m => ({ m: m % 1440, past: di === 0 && m <= now + 30 }));
};
const hhmm = m => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
const drawSlots = () => {
  const s = slotsFor(book.day), box = $('#slots');
  if (book.slot !== null && s.find(x => x.m === book.slot)?.past) book.slot = null;
  if (!s.length) { box.innerHTML = '<p class="snote">Booking hours are not set yet. Call the restaurant to book.</p>'; return; }
  // the whole day is gone: say so in one calm line instead of a row of crossed-out times
  if (s.every(x => x.past)) { box.innerHTML = '<p class="snote">Bookings for today are closed. <button type="button" class="slink" data-go="1">See tomorrow →</button></p>'; return; }
  box.innerHTML = s.map(x => `<button type="button" class="schip${x.m === book.slot ? ' on' : ''}" data-m="${x.m}" ${x.past ? 'disabled' : ''} aria-pressed="${x.m === book.slot}">${esc(clock(hhmm(x.m)))}</button>`).join('');
  const first = $('#slots .schip:not(:disabled)'); if (first) box.scrollLeft = Math.max(0, first.offsetLeft - box.offsetLeft - 8);
};
drawSlots();
const areas = [...new Set(D.tables.map(t => t.area || 'Tables'))];
const shape = n => n <= 2 ? { w: 56, h: 56, r: '50%' } : n <= 4 ? { w: 74, h: 74, r: '50%' } : n <= 6 ? { w: 112, h: 64, r: '18px' } : { w: 150, h: 64, r: '18px' };
const chairs = (n, s) => {
  const out = [];
  if (s.r === '50%') { const R = s.w / 2 + 12; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / n; out.push([s.w / 2 + Math.cos(a) * R, s.h / 2 + Math.sin(a) * R]); } }
  else { const top = Math.ceil(n / 2), bot = n - top; for (let i = 0; i < top; i++) out.push([s.w * (i + 1) / (top + 1), -12]); for (let i = 0; i < bot; i++) out.push([s.w * (i + 1) / (bot + 1), s.h + 12]); }
  return out.map(([x, y]) => `<i class="cs" style="left:${x}px;top:${y}px"></i>`).join('');
};
$('#floor').innerHTML = areas.map(a => { const ts = D.tables.filter(t => (t.area || 'Tables') === a); return `<div class="zone"><h4>${esc(a)}<span>${ts.length} tables</span></h4><div class="tbls">${ts.map(t => { const s = shape(t.seats); return `<button type="button" class="tbl" data-t="${esc(t.name)}" style="--w:${s.w}px;--h:${s.h}px;--r:${s.r}" aria-label="Table ${esc(t.name)}, ${t.seats} seats, ${esc(a)}" aria-pressed="false">${chairs(t.seats, s)}<span class="tp"><b>${esc(t.name)}</b><small>${t.seats}</small></span></button>`; }).join('')}</div></div>`; }).join('');
const tByName = Object.fromEntries(D.tables.map(t => [t.name, t]));
const maxSeats = Math.max(...D.tables.map(t => t.seats), 1);
const drawSum = () => {
  const t = book.table && tByName[book.table];
  $('#tsum').innerHTML = t ? `<b>Table ${esc(t.name)}</b> · ${esc(t.area || '')} · ${t.seats} seats<br>${esc(longFmt.format(dayDate(book.day)))} · ${book.slot !== null ? esc(clock(hhmm(book.slot))) : 'pick a time'} · ${book.guests} ${book.guests === 1 ? 'guest' : 'guests'}` : 'Pick a table on the plan.';
};
const drawTables = animate => {
  $$('.tbl').forEach(b => {
    const t = tByName[b.dataset.t], fits = t.seats >= book.guests, on = book.table === t.name;
    b.setAttribute('aria-disabled', fits ? 'false' : 'true'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (animate && MOTION) gsap.to(b, { scale: fits ? 1 : 0.84, autoAlpha: fits ? 1 : 0.32, duration: 0.5, ease: fits ? 'back.out(2)' : 'power2.out', overwrite: 'auto' });
  });
  drawSum();
};
const setGuests = g => {
  book.guests = Math.max(1, Math.min(maxSeats, g)); $('#gout').textContent = book.guests;
  if (book.table && tByName[book.table].seats < book.guests) book.table = null;
  drawTables(true);
};
$('#gminus').addEventListener('click', () => setGuests(book.guests - 1));
$('#gplus').addEventListener('click', () => setGuests(book.guests + 1));
$('#days').addEventListener('click', e => { const b = e.target.closest('.dchip'); if (!b) return; book.day = +b.dataset.d; $$('.dchip').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); drawSlots(); drawSum(); });
$('#slots').addEventListener('click', e => { const g = e.target.closest('.slink'); if (g) { $('.dchip[data-d="' + g.dataset.go + '"]').click(); return; } const b = e.target.closest('.schip'); if (!b || b.disabled) return; book.slot = +b.dataset.m; $$('.schip').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); drawSum(); });
// after the last booking time today, open on tomorrow so the guest never lands on a dead day
if (slotsFor(0).length && slotsFor(0).every(x => x.past)) $('.dchip[data-d="1"]').click();
$('#floor').addEventListener('click', e => {
  const b = e.target.closest('.tbl'); if (!b || b.getAttribute('aria-disabled') === 'true') return;
  book.table = book.table === b.dataset.t ? null : b.dataset.t; drawTables(false);
  if (MOTION && book.table) gsap.fromTo(b.querySelector('.tp'), { scale: 0.86 }, { scale: 1, duration: 0.6, ease: 'elastic.out(1,0.45)' });
});
setGuests(2);
$('#book').addEventListener('submit', e => {
  e.preventDefault();
  const nm = $('#f-name').value.trim(), ph = $('#f-phone').value.trim();
  const miss = !book.table ? 'Pick a table on the plan.' : book.slot === null ? 'Pick a time.' : !nm ? 'Add your name.' : !ph ? 'Add a phone number so they can confirm.' : '';
  if (miss) { $('#ok').textContent = miss; return; }
  $('#ok').textContent = `Sent: table ${book.table}, ${longFmt.format(dayDate(book.day))} at ${clock(hhmm(book.slot))} for ${book.guests}. The restaurant confirms on ${ph}.`;
  $('#f-name').value = ''; $('#f-phone').value = ''; book.table = null; drawTables(false);
});

} else $('#tables')?.remove();

/* ---------- rooms ---------- */
if (HAS_ROOMS) $('#rtrack').innerHTML = D.rooms.map((r, i) => `<article class="rcard${r.photos?.[0] ? '' : ' nop'}"><div class="rim${r.photos?.[0] ? '' : ' none'}">${r.photos?.[0] ? `<img src="${esc(r.photos[0])}" alt="${esc(r.name)}" loading="lazy">` : `<span class="rbig" aria-hidden="true">${pad2(i + 1)}</span><p class="rsub">Sleeps ${r.capacity}${r.amenities?.length ? ' · ' + esc(r.amenities.slice(0, 2).join(' · ')) : ''}</p><h3 class="rnm">${esc(r.name)}</h3>`}<span class="rn">${pad2(i + 1)} / ${pad2(D.rooms.length)}</span></div><div class="rinfo"><div><h3>${esc(r.name)}</h3><p class="cap">Sleeps ${r.capacity}</p><ul class="am">${(r.amenities || []).map(a => `<li>${esc(a)}</li>`).join('')}</ul></div><div class="rate"><small>from, a night</small><b data-to="${r.base_rate}">${inr(r.base_rate)}</b><br><a class="btn dark" href="#rooms">${roll('Book this room')}</a></div></div></article>`).join('') + `<div class="rend"><p>${D.rooms.length === 1 ? 'One room,' : esc(['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][D.rooms.length] || D.rooms.length) + ' ways'} <em>to stay the night.</em></p><a class="btn dark mag" href="#rooms">${roll('Check availability')}</a></div>`;

/* ---------- mobile menu ---------- */
const mb = $('.mbtn'), over = $('#over');
let overOpen = false;
const setOver = o => {
  overOpen = o; body.classList.toggle('overon', o); mb.setAttribute('aria-expanded', o); mb.textContent = o ? 'Close' : 'Menu';
  if (MOTION) { if (o) { gsap.set(over, { visibility: 'visible' }); gsap.to(over, { clipPath: 'inset(0 0 0% 0)', duration: 0.7, ease: 'expo.inOut' }); gsap.fromTo('.over a span', { yPercent: 110 }, { yPercent: 0, stagger: 0.06, duration: 0.8, ease: 'expo.out', delay: 0.25 }); } else gsap.to(over, { clipPath: 'inset(0 0 100% 0)', duration: 0.6, ease: 'expo.inOut', onComplete: () => gsap.set(over, { visibility: 'hidden' }) }); }
  else { over.style.visibility = o ? 'visible' : 'hidden'; over.style.clipPath = o ? 'none' : ''; }
};
mb.addEventListener('click', () => setOver(!overOpen));
$$('.over a').forEach(a => a.addEventListener('click', () => setOver(false)));

/* ---------- the design switcher (demo): every design, and why the property picks it ---------- */
if (!LIVE) {
  const ALL = window.DESIGNS, box = $('#dsw'), pnl = $('#dsp'), btn = box.querySelector('button');
  const sw = d => `--sw1:${d.pal.base.bg};--sw2:${d.pal.band.bg}`;
  btn.querySelector('i').setAttribute('style', sw(DS)); $('#dswn').textContent = DS.label;
  pnl.innerHTML = `<h5>Seven designs</h5><p>DineFlow picks one when the website is made, from the property's cuisines, name and menu. Each one here shows a sample property that suits it.</p>` +
    Object.keys(ALL).map(k => { const d = ALL[k], p = window.pickDesign(d.data); return `<a href="#${k}" class="${k === ID ? 'on' : ''}" ${k === ID ? 'aria-current="true"' : ''}><i style="${sw(d)}"></i><span><b>${esc(d.label)} · ${esc(d.data.name)}</b><span>${esc(d.fits)}</span><em>picked by: ${esc(p.why.join(', '))}</em></span></a>`; }).join('');
  btn.addEventListener('click', () => { const o = !box.classList.contains('open'); box.classList.toggle('open', o); btn.setAttribute('aria-expanded', o); });
  pnl.addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); e.stopPropagation(); const k = a.getAttribute('href').slice(1); if (k === ID) { box.classList.remove('open'); return; } location.hash = k; location.reload(); });
  /* demo only: see every design with ordinary uploaded photos, or with a property that filled in little */
  pnl.insertAdjacentHTML('beforeend', '<div class="dmode"><span>Dish photos</span>' + [['cut', 'Cut-out'], ['plain', 'Ordinary']].map(([v, t]) => '<button type="button" data-ph="' + v + '" aria-pressed="' + (window.PHOTO_MODE === v) + '">' + t + '</button>').join('') + '<span>Menu</span><button type="button" data-thin="0" aria-pressed="' + !window.THIN + '">Full</button><button type="button" data-thin="1" aria-pressed="' + !!window.THIN + '">Little data</button></div>');
  pnl.addEventListener('click', e => { const b = e.target.closest('[data-ph],[data-thin]'); if (!b) return; e.stopPropagation(); const q = new URLSearchParams(location.search); if (b.dataset.ph) q.set('photos', b.dataset.ph); else q.set('thin', b.dataset.thin); location.search = q.toString(); });
  document.addEventListener('click', e => { if (!box.contains(e.target)) { box.classList.remove('open'); btn.setAttribute('aria-expanded', false); } });
  addEventListener('keydown', e => { if (e.key === 'Escape') box.classList.remove('open'); });
}

/* fit a one-line word to a width (giant words and the footer wordmark) */
const fitWord = (el, maxW, maxH) => { // measured twice: optical-size fonts change width with size
  const st = el.style, pw = st.width, pf = st.flex; st.width = 'max-content'; st.flex = 'none';
  let f = 100; for (let i = 0; i < 3; i++) { st.fontSize = f + 'px'; const w = Math.max(el.offsetWidth, el.scrollWidth) || 1; const nf = Math.max(10, Math.min(f * maxW / w, maxH || 1e9)); if (Math.abs(nf - f) < 0.5) { f = nf; break; } f = nf; }
  st.width = pw; st.flex = pf; st.fontSize = f + 'px'; };
K.fitWord = fitWord;
fitM = () => { const st = $('.mstage'); if (!st || !st.clientWidth) return; $$('.mword>span').forEach(s => fitWord(s, st.clientWidth * 0.96, st.clientHeight * 0.4)); };
fitM(); addEventListener('resize', fitM); document.fonts && document.fonts.ready.then(fitM);
const fitFoot = () => { const fw = $('.fword'); fitWord(fw, fw.clientWidth || innerWidth * 0.9, innerWidth * 0.28); };
fitFoot(); addEventListener('resize', fitFoot); document.fonts && document.fonts.ready.then(fitFoot);

/* ---------- back to top: the floating button and the ring in the footer ---------- */
let toTop = () => scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
$$('.totop, .toptop').forEach(b => b.addEventListener('click', () => toTop()));
{
  const btn = $('.toptop'), foot = $('footer');
  const fc = getComputedStyle(foot); // the design's footer colours, whatever the design made of them
  for (const k of ['--bg', '--fg', '--ac']) { const v = fc.getPropertyValue(k).trim(); if (v) btn.style.setProperty(k, v); }
  let docH = 0, footH = 0, ringH = 0, sceneEnd = 0;
  const size = () => { btn.style.setProperty('--nr', document.documentElement.clientWidth - $('.nright').getBoundingClientRect().left + 8 + 'px'); const st = $('.stage'), w = st.parentElement.classList.contains('pin-spacer') ? st.parentElement : st; sceneEnd = w.offsetTop + w.offsetHeight; docH = document.documentElement.scrollHeight; footH = foot.offsetHeight; ringH = $('.fbot').offsetHeight + 40; upd(); };
  const upd = () => {
    const y = scrollY, end = docH - y - innerHeight; // px left to the bottom
    const past = y > innerHeight * (btn.classList.contains('show') ? 0.6 : 0.9);
    btn.classList.toggle('show', past && end > ringH); // at the very bottom the footer's own ring takes over
    body.classList.toggle('hastop', btn.classList.contains('show'));
    btn.classList.toggle('up', y < sceneEnd - innerHeight * 0.5);
    foot.classList.toggle('zz-still', end > footH);
  };
  addEventListener('scroll', upd, { passive: true }); addEventListener('resize', size);
  new ResizeObserver(size).observe(body); size();
}
/* loops rest when nobody can see them */
{
  const io = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('zz-still', !e.isIntersecting)));
  $$('main > section, main > .band').forEach(s => io.observe(s));
  document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('zz-hidden', document.hidden));
}

if (!MOTION) {
  body.classList.add('static');
  $('#loader').remove();
  S.still && S.still(K);
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => { const h = a.getAttribute('href'); const t = h.length > 1 && document.getElementById(h.slice(1)); if (!t) return; e.preventDefault(); t.scrollIntoView({ behavior: 'smooth' }); }));
  $('.chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { activeCat = +b.dataset.c; movePill(); $('#cat-' + b.dataset.c).scrollIntoView({ behavior: 'smooth' }); } });
} else {
  body.classList.add('motion');
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  const fine = matchMedia('(pointer:fine)').matches;
  K.fine = fine;

  /* footer reveal: the page lifts off a fixed footer, when the footer fits the screen */
  const foot = $('footer'), mainEl = $('main');
  const sizeFoot = () => { const fh = foot.offsetHeight; const ok = fh < innerHeight * 0.98 && innerWidth > 620; body.classList.toggle('reveal', ok); mainEl.style.marginBottom = ok ? foot.offsetHeight + 'px' : ''; };
  sizeFoot(); addEventListener('resize', sizeFoot); new ResizeObserver(sizeFoot).observe(foot); // the footer grows when fonts and the wordmark land

  /* smooth scroll */
  let lenis = null;
  if (window.Lenis && !TOUCH) { // wheel smoothing only: a finger scrolls natively
    lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1 }); // quick to follow: a long trail reads as lag
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(t => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    lenis.stop();
  }
  const goTo = y => lenis ? lenis.scrollTo(y, { duration: 1.6 }) : scrollTo({ top: y, behavior: 'smooth' });
  const posOf = el => el.getBoundingClientRect().top + scrollY;
  $$('a[href^="#"]').forEach(a => { if (a.closest('#dsw')) return; a.addEventListener('click', e => {
    const h = a.getAttribute('href'); const t = h.length > 1 && document.getElementById(h.slice(1)); if (!t) return; e.preventDefault();
    goTo(h === '#top' ? 0 : h === '#visit' ? document.documentElement.scrollHeight : posOf(t));
  }); });
  toTop = () => lenis ? lenis.scrollTo(0, { duration: 1.2, force: true }) : scrollTo({ top: 0, behavior: 'smooth' });
  $('.chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) goTo(posOf($('#cat-' + b.dataset.c)) - 140); });

  /* split headings into masked words */
  $$('.split').forEach(el => {
    const walk = n => [...n.childNodes].forEach(c => {
      if (c.nodeType === 3) {
        const frag = document.createDocumentFragment();
        c.textContent.split(/(\s+)/).forEach(p => {
          if (!p) return;
          if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(' ')); return; }
          const o = document.createElement('span'); o.className = 'w';
          const i = document.createElement('span'); i.textContent = p; o.appendChild(i); frag.appendChild(o);
        });
        c.replaceWith(frag);
      } else if (c.nodeType === 1) walk(c);
    });
    walk(el);
  });

  /* cursor + magnetic buttons */
  if (fine) {
    const cx = gsap.quickTo('.cur', 'x', { duration: 0.12 }), cy = gsap.quickTo('.cur', 'y', { duration: 0.12 });
    const rx = gsap.quickTo('.ringc', 'x', { duration: 0.45, ease: 'power3' }), ry = gsap.quickTo('.ringc', 'y', { duration: 0.45, ease: 'power3' });
    addEventListener('pointermove', e => { cx(e.clientX); cy(e.clientY); rx(e.clientX); ry(e.clientY); });
    document.addEventListener('pointerover', e => { $('.ringc').classList.toggle('big', !!e.target.closest('a,button,label')); });
    $$('.mag').forEach(b => {
      b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); gsap.to(b, { x: (e.clientX - r.left - r.width / 2) * 0.3, y: (e.clientY - r.top - r.height / 2) * 0.4, duration: 0.4, ease: 'power3' }); });
      b.addEventListener('pointerleave', () => gsap.to(b, { x: 0, y: 0, duration: 0.8, ease: 'elastic.out(1,0.4)' }));
    });
  }

  /* ---------- particles: glowing embers on dark scenes, drawn shapes on light ones ---------- */
  const cv = $('#fx'), ctx = cv.getContext('2d');
  let CW = 0, CH = 0; const dpr = 1; // soft glow dots need no retina detail; a 2x canvas cleared every frame was a quarter of the frame on a laptop
  const sizeCv = () => { CW = innerWidth; CH = innerHeight; cv.width = CW * dpr; cv.height = CH * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  sizeCv(); addEventListener('resize', sizeCv);
  const sprite = (core, inner, outer) => { const s = document.createElement('canvas'); s.width = s.height = 64; const g = s.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, core); r.addColorStop(0.2, inner); r.addColorStop(0.5, outer); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return s; };
  const SPR = { ember: sprite('#fff3d6', 'rgba(255,170,80,1)', 'rgba(255,80,20,.35)'), spice: sprite('#ffd0a0', 'rgba(255,90,40,.95)', 'rgba(170,30,10,.3)'), gold: sprite('#fff6e0', 'rgba(232,180,106,.9)', 'rgba(160,100,40,.25)'), flour: sprite('#ffffff', 'rgba(255,246,230,.8)', 'rgba(255,240,220,.18)') };
  const SPRINK = ['#ffffff', '#ffd1dc', '#f7b733', '#7fd1c7', '#b23a48', '#fff1a8'];
  const fx = { heat: 0, mode: 'ember' };
  K.fx = fx;
  const P = [];
  let pmx = -999, pmy = -999; addEventListener('pointermove', e => { pmx = e.clientX; pmy = e.clientY; });
  const R = Math.random;
  const spawn = () => {
    const m = fx.mode;
    if (m === 'ember') P.push({ x: R() * CW, y: CH + 10, vx: (R() - 0.5) * 0.5, vy: -(0.8 + R() * 2.2), s: 4 + R() * 13, life: 1, decay: 0.003 + R() * 0.005, ph: R() * 6.28, spr: SPR.ember });
    else if (m === 'spice') P.push({ x: R() * CW, y: -10, vx: (R() - 0.3) * 0.8, vy: 0.5 + R() * 1.2, s: 3 + R() * 6, life: 1, decay: 0.002 + R() * 0.003, ph: R() * 6.28, spr: SPR.spice });
    else if (m === 'gold') P.push({ x: R() * CW, y: R() * CH, vx: (R() - 0.5) * 0.3, vy: -(0.1 + R() * 0.4), s: 3 + R() * 7, life: 1, decay: 0.002 + R() * 0.004, ph: R() * 6.28, spr: SPR.gold });
    else if (m === 'flour') P.push({ x: R() * CW, y: R() * CH, vx: (R() - 0.5) * 0.4, vy: -(0.05 + R() * 0.3), s: 2 + R() * 5, life: 1, decay: 0.002 + R() * 0.004, ph: R() * 6.28, spr: SPR.flour });
    else if (m === 'sprinkle') P.push({ x: R() * CW, y: -12, vx: (R() - 0.5) * 0.8, vy: 1 + R() * 2.4, s: 6 + R() * 7, life: 1, decay: 0.0015, ph: R() * 6.28, rot: R() * 6.28, vr: (R() - 0.5) * 0.12, c: SPRINK[R() * SPRINK.length | 0], k: 'cap' });
    else if (m === 'bean') P.push({ x: R() * CW, y: -20, vx: (R() - 0.5) * 0.5, vy: 0.8 + R() * 1.6, s: 7 + R() * 8, life: 1, decay: 0.0035, ph: R() * 6.28, rot: R() * 6.28, vr: (R() - 0.5) * 0.06, c: R() < 0.5 ? '#4a2a1a' : '#6b3d24', k: 'bean' });
    else if (m === 'flake') P.push({ x: R() * CW, y: -12, vx: (R() - 0.3) * 0.7, vy: 0.7 + R() * 1.6, s: 4 + R() * 6, life: 1, decay: 0.0018, ph: R() * 6.28, rot: R() * 6.28, vr: (R() - 0.5) * 0.15, c: R() < 0.7 ? '#b8231a' : '#e8a23a', k: 'flake' });
  };
  const shape = p => {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
    if (p.k === 'cap') { const w = p.s, h = p.s * 0.32; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-w / 2, -h / 2, w, h, h / 2) : ctx.rect(-w / 2, -h / 2, w, h); ctx.fill(); }
    else if (p.k === 'bean') { const a = p.s / 2, b = p.s * 0.36; ctx.beginPath(); ctx.ellipse(0, 0, a, b, 0, 0, 6.283); ctx.fill(); ctx.strokeStyle = 'rgba(255,230,200,.35)'; ctx.lineWidth = Math.max(1, p.s * 0.07); ctx.beginPath(); ctx.moveTo(-a * 0.8, 0); ctx.bezierCurveTo(-a * 0.3, -b * 0.6, a * 0.3, b * 0.6, a * 0.8, 0); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(-p.s / 2, -p.s / 3); ctx.lineTo(p.s / 2, -p.s / 5); ctx.lineTo(p.s / 6, p.s / 2.4); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  };
  gsap.ticker.add(() => {
    const want = fx.heat * 1.8;
    for (let i = 0; i < Math.ceil(want); i++) if (R() < want / Math.ceil(want || 1) && P.length < (TOUCH ? 80 : 220)) spawn();
    if (!P.length) { if (cv._dirty) { ctx.clearRect(0, 0, CW, CH); cv._dirty = false; } return; }
    ctx.clearRect(0, 0, CW, CH); cv._dirty = true;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.ph += 0.05; p.x += p.vx + Math.sin(p.ph) * 0.45; p.y += p.vy; p.life -= p.decay; if (p.vr) p.rot += p.vr;
      const dx = p.x - pmx, dy = p.y - pmy; if (dx * dx + dy * dy < 14000) { p.x += dx / 40; p.y += dy / 40; }
      if (p.life <= 0 || p.y < -40 || p.y > CH + 40) { P.splice(i, 1); continue; }
      if (p.spr) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.4) * (0.65 + Math.sin(p.ph * 3) * 0.35)); ctx.drawImage(p.spr, p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
      else { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = Math.min(1, p.life * 2); shape(p); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  });

  /* ---------- the opening scene: built by the design, scrubbed by one pinned timeline ---------- */
  const measure = () => { K.W = pin.clientWidth; K.H = pin.clientHeight; K.mob = K.W <= 900; G.measure && G.measure(); };
  K.W = pin.clientWidth; K.H = pin.clientHeight; K.mob = K.W <= 900;
  let smx = 0, smy = 0, tmx = 0, tmy = 0;
  if (fine) addEventListener('pointermove', e => { tmx = e.clientX / innerWidth - 0.5; tmy = e.clientY / innerHeight - 0.5; });
  K.mouse = { x: 0, y: 0 };
  gsap.ticker.add(() => { smx += (tmx - smx) * 0.05; smy += (tmy - smy) * 0.05; K.mouse.x = smx; K.mouse.y = smy; });
  // centre the slots with GSAP percentages: a CSS translate read before an image loads freezes at 0 px
  document.documentElement.classList.add('mo');
  gsap.set($$('.bb, .ri', pin), { xPercent: -50, yPercent: -50 });
  const G = S.init(K);
  measure(); addEventListener('resize', measure);
  ScrollTrigger.addEventListener('refresh', measure); // a pinned stage keeps its old width until the refresh after a resize
  document.fonts && document.fonts.ready.then(() => { measure(); movePill(); fitFoot(); sizeFoot(); ScrollTrigger.refresh(); });
  if (G.tick) gsap.ticker.add(() => { if (K.on) G.tick(); });
  const tl = G.tl, LB = G.labels, NM = G.names, HEAT = G.heat;
  const at = LB.map(l => tl.labels[l]);
  const bounds = at.slice(1).map((t, i) => (at[i] + t) / 2);
  $('.cnt .of').textContent = '/ ' + pad2(LB.length);
  $('.cnt .dots').innerHTML = LB.map((l, i) => `<button type="button" data-l="${l}" aria-label="Go to ${i ? esc(NM[i]) : 'the start'}"><i></i></button>`).join('');
  let chapter = -1;
  const setChapter = i => {
    if (i === chapter) return; chapter = i;
    $('.cnt .cl b').textContent = pad2(i + 1); $('.cnt .nm').textContent = NM[i];
    $$('.cnt .dots button').forEach((b, j) => b.classList.toggle('on', j <= i));
    fx.mode = HEAT[i][1]; gsap.to(fx, { heat: HEAT[i][0], duration: 0.8, overwrite: true });
    G.onChapter && G.onChapter(i);
  };
  { // the chapter follows the timeline itself: the scrub trails the scroll, so reading it in the trigger's update lagged a chapter
    const prev = tl.eventCallback('onUpdate');
    tl.eventCallback('onUpdate', function () { if (prev) prev.apply(this, arguments); const t = tl.time(); let i = 0; while (i < bounds.length && t >= bounds[i]) i++; setChapter(i); });
  }
  const st = ScrollTrigger.create({
    trigger: '.stage', start: 'top top', end: () => '+=' + Math.round(innerHeight * tl.duration() * 0.66), pin: true, scrub: 0.35, anticipatePin: 1, invalidateOnRefresh: true, animation: tl,
    onUpdate: s => { gsap.set('.prog i', { scaleX: s.progress }); },
    onToggle: s => { K.on = s.isActive || s.progress < 1; if (!s.isActive && s.progress >= 1) gsap.to(fx, { heat: 0, duration: 0.6, overwrite: true }); else if (s.isActive) { const i = chapter; chapter = -1; setChapter(Math.max(0, i)); } }
  });
  $$('.cnt .dots button').forEach(b => b.addEventListener('click', () => goTo(st.start + (st.end - st.start) * (tl.labels[b.dataset.l] / tl.duration()))));

  /* ---------- intro: loader -> the design's own entrance ---------- */
  const imgs = G.imgs || $$('img', pin);
  let done = 0;
  const tick = () => { done++; gsap.to('#loader .bar', { scaleX: done / imgs.length, duration: 0.4 }); $('#loader .ct').textContent = Math.round(done / imgs.length * 100); };
  const loaded = Promise.all(imgs.map(i => i.complete ? (tick(), 1) : new Promise(r => { i.addEventListener('load', () => { tick(); r(); }, { once: true }); i.addEventListener('error', () => { tick(); r(); }, { once: true }); })));
  gsap.set('.c0 h1 .w > span', { yPercent: 115 });
  gsap.set('.c0 .fade, .cnt, .prog', { autoAlpha: 0, y: 24 });
  G.preIntro && G.preIntro();
  gsap.from('#loader .lg span', { yPercent: 120, autoAlpha: 0, stagger: 0.05, duration: 0.9, ease: 'power4.out' });
  // the opening starts only when every picture of the scene (img and background) is decoded and the fonts and page are in
  const decode = i => i.decode ? i.decode().catch(() => 0) : 0;
  const wait = i => i.complete ? 1 : new Promise(r => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); });
  const ready = loaded.then(() => {
    const rest = $$('img', pin).filter(i => !imgs.includes(i) && i.getAttribute('src') && i.loading !== 'lazy');
    const bg = new Set();
    [pin, ...pin.querySelectorAll('*')].forEach(e => { const m = getComputedStyle(e).backgroundImage.match(/url\("([^"]+)"\)/); if (m && !m[1].startsWith('data:')) bg.add(m[1]); });
    const more = [...rest, ...[...bg].map(u => { const i = new Image(); i.src = u; return i; })];
    return Promise.all([...imgs, ...more].map(i => Promise.resolve(wait(i)).then(() => decode(i))));
  });
  const page = new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r, { once: true }));
  Promise.race([Promise.all([ready, page, document.fonts ? document.fonts.ready : 0]), new Promise(r => setTimeout(r, 5000))]).then(() => {
    const it = gsap.timeline({ delay: 0.25, onComplete: () => { $('#loader').remove(); lenis && lenis.start(); measure(); ScrollTrigger.refresh(); } })
      .to('#loader .lg span', { yPercent: -120, autoAlpha: 0, stagger: 0.03, duration: 0.6, ease: 'power3.in' })
      .to('#loader', { yPercent: -100, duration: 1.1, ease: 'expo.inOut' }, '-=0.1')
      .addLabel('in', '-=0.55');
    if (G.intro) it.add(G.intro(), 'in');
    it.to('.c0 h1 .w > span', { yPercent: 0, stagger: 0.07, duration: 1.2, ease: 'expo.out' }, 'in+=0.15')
      .to('.c0 .fade, .cnt, .prog', { autoAlpha: 1, y: 0, stagger: 0.1, duration: 1, ease: 'power3.out' }, 'in+=0.5');
  });

  /* ---------- band: moves with the page, faster when you scroll fast ---------- */
  const band = $('.band .tr');
  let bx = 0, bv = 0;
  let half = band.scrollWidth / 4, bandOn = true; new ResizeObserver(() => { half = band.scrollWidth / 4; }).observe(band);
  new IntersectionObserver(([e]) => { bandOn = e.isIntersecting; }).observe(band.parentElement);
  gsap.ticker.add(() => { if (!bandOn) return; bx -= 0.6 + Math.min(Math.abs(bv), 40) * 0.25; if (-bx >= half) bx += half; band.style.transform = `translate3d(${bx}px,0,0) skewX(${Math.max(-8, Math.min(8, -bv * 0.25))}deg)`; bv *= 0.9; });
  lenis && lenis.on('scroll', e => { bv = e.velocity || 0; });

  /* ---------- every section opens like a card ---------- */
  const card = !/melt/.test(ID) && !TOUCH; // clip-path on a whole section repaints it on every finger move
  $$('.sec').forEach(s => {
    if (card) gsap.fromTo(s, { clipPath: K.mob ? 'inset(3% 2% 0% 2% round 26px)' : 'inset(6% 3% 0% 3% round 40px)' }, { clipPath: 'inset(0% 0% 0% 0% round 0px)', ease: 'none', scrollTrigger: { trigger: s, start: 'top bottom', end: 'top 25%', scrub: true } });
    const hd = s.querySelector('.shd, .rhead');
    if (hd) {
      gsap.from(hd.querySelectorAll('.w > span'), { yPercent: 115, rotate: 4, stagger: 0.05, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: hd, start: 'top 84%' } });
      gsap.from(hd.querySelectorAll('.idx, p:not(.idx), .live'), { y: 26, autoAlpha: 0, stagger: 0.08, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: hd, start: 'top 84%' } });
    }
  });

  /* ---------- signature motion ---------- */
  if (SIG.length) {
    let idle = null;
    let seen = false; // the idle float runs only while the dish is on screen
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; idle && idle.paused(!seen); }).observe($('.mstage'));
    const runIdle = () => {
      idle && idle.kill();
      const im = $('#mimg'); gsap.set(im, { rotation: 0, y: 0 });
      const go = () => { const r = im.naturalWidth / (im.naturalHeight || 1); idle = (r > 0.9 && r < 1.12 && /plate|pizza|marg|bbowl|cbowl|etandoor/.test(im.src)) ? gsap.to(im, { rotation: 360, duration: 40, ease: 'none', repeat: -1 }) : gsap.to(im, { y: -12, rotation: 2, duration: 2.6, ease: 'sine.inOut', yoyo: true, repeat: -1 }); idle.paused(!seen); };
      im.complete ? go() : im.addEventListener('load', go, { once: true });
    };
    let busy = null;
    showDish = (i, dir = 1) => {
      const next = (i + SIG.length) % SIG.length;
      if (next === cur && busy) return;
      cur = next; const d = SIG[next];
      busy && busy.progress(1);
      const box = $('.mdish');
      busy = gsap.timeline({ onComplete: () => { busy = null; } })
        .to(box, { rotation: dir * 90, scale: 0.5, xPercent: dir * -40, autoAlpha: 0, duration: 0.42, ease: 'power3.in' })
        .to('.mword .ch', { yPercent: -112, stagger: 0.03, duration: 0.35, ease: 'power3.in' }, 0)
        .to('.minfo > *', { y: -16, autoAlpha: 0, stagger: 0.03, duration: 0.25, ease: 'power2.in' }, 0)
        .add(() => { fillInfo(d); runIdle(); gsap.set(setWord(wordOf(d)), { yPercent: 112 }); })
        .fromTo(box, { rotation: dir * -120, scale: 1.2, xPercent: dir * 40, autoAlpha: 0 }, { rotation: 0, scale: 1, xPercent: 0, autoAlpha: 1, duration: 1.15, ease: 'expo.out' })
        .add(() => gsap.to('.mword .ch', { yPercent: 0, stagger: 0.045, duration: 0.9, ease: 'expo.out' }), '<0.05')
        .fromTo('.minfo > *', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.06, duration: 0.7, ease: 'power3.out' }, '<0.1');
    };
    runIdle();
    if (fine) {
      const ms = $('.mstage');
      ms.addEventListener('pointermove', e => { const r = ms.getBoundingClientRect(); gsap.to('.mdish', { rotateY: ((e.clientX - r.left) / r.width - 0.5) * 16, rotateX: -((e.clientY - r.top) / r.height - 0.5) * 16, transformPerspective: 900, duration: 0.6, ease: 'power2' }); });
      ms.addEventListener('pointerleave', () => gsap.to('.mdish', { rotateY: 0, rotateX: 0, duration: 0.9, ease: 'power3' }));
    }
    gsap.from('.mstage', { scale: 0.7, rotation: -40, autoAlpha: 0, duration: 1.6, ease: 'expo.out', scrollTrigger: { trigger: '.sel', start: 'top 80%' } });
    gsap.from('.mlist li, .minfo > *', { y: 40, autoAlpha: 0, stagger: 0.06, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: '.sel', start: 'top 80%' } });
  }

  /* ---------- menu motion: rows draw in, chips follow the section, the plate lands ---------- */
  gsap.set('.row .ln', { scaleX: 0 });
  ScrollTrigger.batch('.row', { start: 'top 92%', once: true, onEnter: rows => {
    gsap.fromTo(rows, { y: 26, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.05, duration: 0.8, ease: 'power3.out', overwrite: true });
    gsap.to(rows.map(r => r.querySelector('.ln')), { scaleX: 1, stagger: 0.05, duration: 1.1, ease: 'expo.out' });
  } });
  $$('.cat').forEach((c, i) => {
    ScrollTrigger.create({ trigger: c, start: 'top 55%', end: 'bottom 55%', onToggle: s => { if (s.isActive) { activeCat = i; movePill(); } } });
    gsap.from(c.querySelector('h3'), { yPercent: 40, autoAlpha: 0, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: c, start: 'top 82%' } });
    const fig = c.querySelector('.cpic');
    if (fig && !K.mob) gsap.from(fig.querySelector('.disc'), { scale: 0.5, rotation: -90, autoAlpha: 0, duration: 1.4, ease: 'expo.out', scrollTrigger: { trigger: c, start: 'top 75%' } });
  });

  /* ---------- tables: zones open, tables land with their chairs ---------- */
  gsap.from('.zone', { clipPath: 'inset(0 0 100% 0 round 26px)', duration: 1.2, stagger: 0.12, ease: 'expo.inOut', scrollTrigger: { trigger: '#floor', start: 'top 80%' } });
  gsap.from('.tbl .tp', { scale: 0, rotation: -120, duration: 0.9, stagger: { each: 0.05, from: 'random' }, ease: 'back.out(1.8)', delay: 0.5, scrollTrigger: { trigger: '#floor', start: 'top 80%' } });
  gsap.from('.tbl .cs', { scale: 0, autoAlpha: 0, duration: 0.5, stagger: { each: 0.012, from: 'random' }, ease: 'back.out(3)', delay: 0.9, scrollTrigger: { trigger: '#floor', start: 'top 80%' } });
  gsap.from('.tctl > *', { y: 30, autoAlpha: 0, stagger: 0.07, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: '#book', start: 'top 85%' } });

  /* ---------- rooms: a horizontal track on wide screens ---------- */
  if (HAS_ROOMS) {
    const mmq = gsap.matchMedia();
    mmq.add('(min-width: 901px)', () => {
      const tr = $('#rtrack');
      const dist = () => Math.max(0, tr.scrollWidth - innerWidth);
      const hs = gsap.to(tr, { x: () => -dist(), ease: 'none', scrollTrigger: { trigger: '.rpin', start: 'top top', end: () => '+=' + dist(), pin: true, scrub: TOUCH ? true : 0.5, anticipatePin: 1, invalidateOnRefresh: true, onUpdate: s => gsap.set('.rprog i', { scaleX: s.progress }) } });
      $$('.rcard').forEach(c => {
        const ri = c.querySelector('.rim img'); if (ri) gsap.fromTo(ri, { xPercent: -6 }, { xPercent: 6, ease: 'none', scrollTrigger: { trigger: c, containerAnimation: hs, start: 'left right', end: 'right left', scrub: true } });
        if (!TOUCH) gsap.from(c.querySelector('.rim'), { clipPath: 'inset(12% 8% 12% 8% round 28px)', ease: 'none', scrollTrigger: { trigger: c, containerAnimation: hs, start: 'left right', end: 'left 45%', scrub: true } });
      });
    });
    $$('.rate b').forEach(b => { const to = +b.dataset.to, o = { v: 0 }; gsap.to(o, { v: to, duration: 1.6, ease: 'power3.out', onUpdate: () => { b.textContent = inr(Math.round(o.v / 50) * 50); }, scrollTrigger: { trigger: b.closest('.rcard'), start: 'top 85%' } }); });
    gsap.from('.rcard, .rend', { y: 60, autoAlpha: 0, stagger: 0.1, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: '#rtrack', start: 'top 88%' } });
  }

  /* ---------- footer: lifts into view; the wordmark answers the cursor ---------- */
  const letters = $$('.fword span');
  gsap.set(letters, { yPercent: 105 });
  const fdish = $('[data-fdish]');
  const footIn = () => (fdish && fdish.classList.add('on'), gsap.to(letters, { yPercent: 0, stagger: 0.04, duration: 1.3, ease: 'expo.out', overwrite: 'auto' }));
  ScrollTrigger.create({ trigger: mainEl, start: 'bottom 85%', onEnter: footIn, onLeaveBack: () => { if (fdish) fdish.classList.remove('on'); gsap.to(letters, { yPercent: 105, duration: 0.5, overwrite: 'auto' }); } });
  if (body.classList.contains('reveal')) gsap.fromTo('.fin', { yPercent: -18, autoAlpha: 0.4 }, { yPercent: 0, autoAlpha: 1, ease: 'none', scrollTrigger: { trigger: mainEl, start: 'bottom bottom', end: () => '+=' + foot.offsetHeight, scrub: true } });
  const fw = $('.fword'), AX = DS.type.axes;
  if (AX) {
    const keys = Object.keys(AX);
    const st0 = () => Object.fromEntries(keys.map(k => [k, AX[k][0]]));
    const vals = letters.map(st0);
    const paintW = () => letters.forEach((l, i) => { l.style.fontVariationSettings = keys.map(k => `"${k}" ${vals[i][k].toFixed(1)}`).join(', '); });
    paintW();
    const toK = k => Object.fromEntries(keys.map(a => [a, AX[a][0] + (AX[a][1] - AX[a][0]) * k]));
    if (fine) {
      fw.addEventListener('pointermove', e => letters.forEach((l, i) => { const r = l.getBoundingClientRect(); const d = Math.abs(e.clientX - (r.left + r.width / 2)) / innerWidth; const k = Math.max(0, 1 - d * 5); gsap.to(vals[i], { ...toK(k), duration: 0.5, ease: 'power3', onUpdate: paintW }); }));
      fw.addEventListener('pointerleave', () => vals.forEach(o => gsap.to(o, { ...toK(0), duration: 1, ease: 'elastic.out(1,0.5)', onUpdate: paintW })));
    } else ScrollTrigger.create({ trigger: mainEl, start: 'bottom 70%', once: true, onEnter: () => gsap.to(vals, { ...toK(1), duration: 0.6, stagger: { each: 0.08, yoyo: true, repeat: 1 }, ease: 'sine.inOut', onUpdate: paintW }) });
  } else {
    /* fonts with one weight: the letters lift and take the accent colour instead */
    const ac = getComputedStyle(foot).getPropertyValue('--ac').trim();
    if (fine) {
      fw.addEventListener('pointermove', e => letters.forEach(l => { const r = l.getBoundingClientRect(); const d = Math.abs(e.clientX - (r.left + r.width / 2)) / innerWidth; const k = Math.max(0, 1 - d * 6); gsap.to(l, { scaleY: 1 + k * 0.22, y: -k * 14, color: k > 0.5 ? ac : '', duration: 0.5, ease: 'power3' }); }));
      fw.addEventListener('pointerleave', () => gsap.to(letters, { scaleY: 1, y: 0, color: '', duration: 1, ease: 'elastic.out(1,0.5)' }));
    } else ScrollTrigger.create({ trigger: mainEl, start: 'bottom 70%', once: true, onEnter: () => gsap.to(letters, { scaleY: 1.2, duration: 0.4, stagger: { each: 0.06, yoyo: true, repeat: 1 }, ease: 'sine.inOut' }) });
  }

  /* ---------- nav: solid after the top, the pill follows the section in view ---------- */
  const navSolid = () => $('.nav').classList.toggle('solid', scrollY > 80); // a trigger with no end turned off at the very bottom
  addEventListener('scroll', navSolid, { passive: true }); navSolid();
  const lp = $('.links .lp');
  const setNav = h => { const a = h && $(`.links a[href="${h}"]`); $$('.links a').forEach(x => x.classList.toggle('on', x === a)); if (a) { lp.style.opacity = 1; lp.style.width = a.offsetWidth + 'px'; lp.style.transform = `translateX(${a.offsetLeft}px)`; } else lp.style.opacity = 0; };
  ['#menu', '#tables', '#rooms'].filter(s => $(s)).forEach(h => ScrollTrigger.create({ trigger: h, start: 'top 50%', end: 'bottom 50%', onToggle: t => { if (t.isActive) setNav(h); else if (!$$('.links a.on').some(x => x.getAttribute('href') !== h)) setNav(null); } }));
  ScrollTrigger.create({ trigger: mainEl, start: 'bottom 60%', onEnter: () => setNav('#visit'), onLeaveBack: () => setNav(null) });

  { const onLoad = () => { fitFoot(); sizeFoot(); ScrollTrigger.refresh(); }; document.readyState === 'complete' ? setTimeout(onLoad, 0) : addEventListener('load', onLoad); }
}

/* ---------- live: the real doors. Ordering and booking are the property's own pages (/dine, /book), never rebuilt here ---------- */
if (LIVE) {
  body.classList.add('c7-live');
  const go = (u) => { location.href = u; };
  // "Book a table": the floor plan when there is one, else the booking page, else the visit card (phone, address)
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href="#tables"]');
    if (!a || $('#tables')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (LIVE.reserve) go(LIVE.reserve); else document.getElementById('visit')?.scrollIntoView({ behavior: 'smooth' });
  }, true);
  $$('a[href="#tables"]').forEach((a) => { if (LIVE.reserve) a.setAttribute('href', LIVE.reserve); });
  const madd = $('#madd');
  if (madd) {
    if (LIVE.order) { const a = document.createElement('a'); a.className = madd.className; a.id = 'madd'; a.href = LIVE.order; a.textContent = 'Order online'; madd.replaceWith(a); }
    else madd.remove();
  }
  // the room cards' "Book this room" / "Check availability": the booking page, or no button when it is not taking bookings
  $$('#rooms a[href="#rooms"]').forEach((a) => { if (LIVE.book) a.setAttribute('href', LIVE.book); else a.remove(); });
}
}
