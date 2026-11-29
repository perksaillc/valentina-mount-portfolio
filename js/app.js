/* Valentina Mount — runtime (markup.js + core.js) */
(function () {
/* Shared markup generators. Runs in Node (tools/build.mjs) and in the browser (js/core.js). */
const WIDTHS = [480, 960, 1600];

function esc(s = '') {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function picHTML(file, opts = {}) {
  const {
    sizes = '(min-width:900px) 40vw, 92vw',
    className = '',
    priority = false,
    maxWidth = 1600,
    base = 'assets/img/',
    ar = true,
  } = opts;
  const ws = WIDTHS.filter(w => w <= maxWidth && (w <= file.w || w === 480));
  const set = ext => ws.map(w => `${base}${file.id}-${w}.${ext} ${Math.min(w, file.w)}w`).join(', ');
  const fallback = `${base}${file.id}-${ws[ws.length - 1]}.webp`;
  const lqip = `${base}${file.id}-lqip.webp`;
  const style = `background-image:url('${lqip}');${ar ? `aspect-ratio:${file.w}/${file.h};` : ''}`;
  const loading = priority ? 'eager' : 'lazy';
  const fp = priority ? ' fetchpriority="high" data-eager=""' : '';
  return `<picture class="pic ${className}" data-lqip style="${style}">` +
    `<source type="image/avif" srcset="${set('avif')}" sizes="${sizes}">` +
    `<source type="image/webp" srcset="${set('webp')}" sizes="${sizes}">` +
    `<img src="${fallback}" width="${file.w}" height="${file.h}" alt="${esc(file.alt)}" loading="${loading}" decoding="async"${fp}>` +
    `</picture>`;
}

function videoHTML(file, opts = {}) {
  const { className = '', base = 'assets/video/' } = opts;
  const poster = `${base}${file.id}-poster.webp`;
  return `<figure class="vid ${className}" data-video="${file.id}" style="aspect-ratio:${file.w}/${file.h}">` +
    `<video muted playsinline loop preload="none" poster="${poster}" width="${file.w}" height="${file.h}" aria-label="${esc(file.alt)}" data-mp4="${base}${file.id}-720.mp4"></video>` +
    `<button class="vid-play" type="button" hidden data-cursor="play">play</button>` +
    `<button class="vid-sound" type="button" aria-pressed="false" data-cursor="play">sound off</button>` +
    `</figure>`;
}

/* Expand <!--pic:ID key="value" flag--> and <!--video:ID ...--> markers in HTML fragments. */
function expandMarkers(html, files) {
  const byId = Object.fromEntries(files.map(f => [f.id, f]));
  return html.replace(/<!--\s*(pic|video):([\w-]+)([^>]*?)-->/g, (m, kind, id, rest) => {
    const file = byId[id];
    if (!file) return `<!-- unknown file ${id} -->`;
    const opts = {};
    for (const [, k, v] of rest.matchAll(/(\w+)="([^"]*)"/g)) opts[k] = v;
    for (const [, k] of rest.matchAll(/(?:^|\s)(priority)(?=\s|$)/g)) opts[k] = true;
    if (opts.maxWidth) opts.maxWidth = +opts.maxWidth;
    if (opts.class) { opts.className = opts.class; delete opts.class; }
    return kind === 'pic' ? picHTML(file, opts) : videoHTML(file, opts);
  });
}

/* Valentina Mount — runtime. No libraries.
   views (one at a time, hash routed, a short fade between them) · reveal on scroll · lazy films · image viewer */

const html = document.documentElement;
html.classList.remove('no-js'); html.classList.add('js');
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const manifest = JSON.parse(document.getElementById('files-json')?.textContent || '{"files":[]}');
const byId = id => manifest.files.find(f => f.id === id);
const EASE = 'cubic-bezier(.2, .7, .2, 1)';

/* ---------- films: load when near, play muted when in view, one with sound at a time ---------- */
let unmuted = null;
function initVideo(fig) {
  const v = fig.querySelector('video'); if (!v || fig.dataset.ready) return;
  fig.dataset.ready = '1';
  const playBtn = fig.querySelector('.vid-play'), soundBtn = fig.querySelector('.vid-sound');
  let loaded = false;
  const load = () => { if (loaded) return; loaded = true; const s = document.createElement('source'); s.src = v.dataset.mp4; s.type = 'video/mp4'; v.appendChild(s); v.load(); };
  const tryPlay = () => { if (reduce) { if (playBtn) playBtn.hidden = false; return; } v.play().then(() => { if (playBtn) playBtn.hidden = true; }).catch(() => { if (playBtn) playBtn.hidden = false; }); };
  new IntersectionObserver(es => es.forEach(e => {
    const live = e.target.closest('.view')?.classList.contains('is-on');
    if (e.isIntersecting && live) { load(); if (e.intersectionRatio >= .35) tryPlay(); } else v.pause();
  }), { threshold: [0, .35], rootMargin: '200px 0px' }).observe(fig);
  playBtn?.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); load(); v.play().then(() => { playBtn.hidden = true; }).catch(() => {}); });
  soundBtn?.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const on = v.muted;
    if (on && unmuted && unmuted !== v) { unmuted.muted = true; const ob = unmuted.closest('.vid')?.querySelector('.vid-sound'); if (ob) { ob.setAttribute('aria-pressed', 'false'); ob.textContent = 'sound off'; } }
    v.muted = !on; unmuted = on ? v : null;
    soundBtn.setAttribute('aria-pressed', String(on)); soundBtn.textContent = on ? 'sound on' : 'sound off';
    if (on && v.paused) v.play().catch(() => {});
  });
}
function pauseVideos(root) {
  root.querySelectorAll('video').forEach(v => {
    v.pause();
    if (!v.muted) { v.muted = true; unmuted = null; const b = v.closest('.vid')?.querySelector('.vid-sound'); if (b) { b.setAttribute('aria-pressed', 'false'); b.textContent = 'sound off'; } }
  });
}

/* ---------- reveal: pieces rise in once as they come into view ---------- */
const rio = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); }
}), { rootMargin: '0px 0px -6% 0px' }) : null;
function reveal(view) {
  view.querySelectorAll('.rv:not(.in)').forEach(el => { if (reduce || !rio) el.classList.add('in'); else rio.observe(el); });
}

/* ---------- home tiles: each project's pieces cross-fade slowly while the tile is on screen ---------- */
const shows = new Map();
const sio = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
  const sh = shows.get(e.target); if (!sh) return;
  if (e.isIntersecting && e.target.closest('.view')?.classList.contains('is-on')) sh.play(); else sh.stop();
})) : null;
function initSlides(root) {
  if (reduce || !sio) return;
  root.querySelectorAll('.slides').forEach((s, i) => {
    if (shows.has(s)) return;
    const items = [...s.children]; if (items.length < 2) return;
    let k = 0, t = null;
    const step = () => { items[k].classList.remove('on'); k = (k + 1) % items.length; items[k].classList.add('on'); };
    shows.set(s, { play() { if (!t) t = setInterval(step, 2800 + (i % 3) * 700); }, stop() { clearInterval(t); t = null; } });
    sio.observe(s);
  });
}

/* ---------- router ---------- */
const main = document.getElementById('main');
const views = Object.fromEntries([...main.querySelectorAll(':scope > .view')].map(v => [v.id, v]));
const ALIAS = { '': 'work', top: 'work', home: 'work', index: 'work', lab: 'work', archive: 'work', details: 'work', about: 'contact', info: 'contact', foot: 'contact', siesta: 'video', signshop: 'signs', fashion: 'modeling', painting: 'paper' };
const resolve = h => { const k = decodeURIComponent(h.replace(/^#\/?/, '')); return views[k] ? k : (views[ALIAS[k]] ? ALIAS[k] : 'work'); };
let current = null, busy = false, queued = null;
const scrolls = {};

function setOn(id) {
  Object.values(views).forEach(v => { const on = v.id === id; v.classList.toggle('is-on', on); v.setAttribute('aria-hidden', String(!on)); v.inert = !on; });
  document.querySelectorAll('[data-nav]').forEach(a => {
    const k = a.dataset.nav, on = k === id || (k === 'work' && views[id]?.classList.contains('view-project'));
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.title = views[id].dataset.title || 'Valentina Mount';
}

async function go(hash, { pop = false, first = false } = {}) {
  const id = resolve(hash);
  if (busy) { queued = [hash, { pop }]; return; }
  if (id === current) { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); return; }
  busy = true;
  if (current) {
    scrolls[current] = window.scrollY;
    if (!reduce) await main.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
    pauseVideos(views[current]);
  }
  setOn(id); current = id;
  window.scrollTo(0, pop && scrolls[id] != null ? scrolls[id] : 0);
  views[id].querySelectorAll('.vid[data-video]').forEach(initVideo);
  initSlides(views[id]);
  main.getAnimations().forEach(a => a.cancel());
  if (!reduce) main.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: first ? 700 : 500, easing: EASE });
  requestAnimationFrame(() => reveal(views[id]));
  if (!first) views[id].querySelector('h1, h2')?.focus({ preventScroll: true });
  busy = false;
  if (queued) { const [h, o] = queued; queued = null; go(h, o); }
}
document.querySelectorAll('main h1, main h2').forEach(h => h.setAttribute('tabindex', '-1'));

document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
  const h = a.getAttribute('href');
  if (h === '#main') return;
  e.preventDefault();
  if (location.hash !== h) history.pushState(null, '', h);
  go(h);
});
window.addEventListener('popstate', () => go(location.hash, { pop: true }));
window.addEventListener('hashchange', () => { if (resolve(location.hash) !== current) go(location.hash); });

/* ---------- viewer ---------- */
const lb = document.getElementById('lightbox');
const lbStage = lb?.querySelector('.lightbox-stage');
let lbOpen = false, lbGroup = [], lbIndex = 0, lbFrom = null;
const lbInert = on => document.querySelectorAll('body > .skip, body > header, body > main, body > footer').forEach(n => { n.inert = on; });
function lbList() {
  const seen = new Set(), out = [];
  (views[current] || document).querySelectorAll('.lb[data-lb]').forEach(b => { const id = b.dataset.lb; if (!seen.has(id) && byId(id)) { seen.add(id); out.push(id); } });
  return out;
}
function renderLb(f) {
  lbStage.querySelector('.pic')?.remove();
  lbStage.insertAdjacentHTML('afterbegin', picHTML(f, { sizes: '92vw', maxWidth: 1600, ar: false }).replace('loading="lazy"', 'loading="eager"'));
  const p = lbStage.querySelector('.pic');
  p.style.setProperty('--ar', `${f.w}/${f.h}`); p.style.setProperty('--arn', (f.w / f.h).toFixed(4));
  lb.querySelector('.where').textContent = views[current]?.querySelector('h2')?.textContent || '';
  lb.querySelector('.pos').textContent = `${lbIndex + 1} / ${lbGroup.length}`;
  lb.querySelectorAll('.lightbox-nav').forEach(b => { b.hidden = lbGroup.length < 2; });
  [1, -1].forEach(d => { const nf = byId(lbGroup[(lbIndex + d + lbGroup.length) % lbGroup.length]); if (nf) { const im = new Image(); im.src = `assets/img/${nf.id}-${nf.w >= 960 ? 960 : 480}.webp`; } });
  return p;
}
function openLb(id, from) {
  const f = byId(id); if (!lb || !f) return;
  lbGroup = lbList(); lbIndex = Math.max(0, lbGroup.indexOf(id)); lbFrom = from;
  lbOpen = true; lb.hidden = false; lbInert(true); document.body.style.overflow = 'hidden';
  const p = renderLb(f);
  if (!reduce) {
    lb.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
    p.animate([{ opacity: 0, transform: 'scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: EASE });
  }
  lb.querySelector('.lightbox-close')?.focus();
}
function stepLb(dir) {
  if (lbGroup.length < 2) return;
  lbIndex = (lbIndex + dir + lbGroup.length) % lbGroup.length;
  const p = renderLb(byId(lbGroup[lbIndex]));
  if (!reduce) p.animate([{ opacity: 0, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
}
async function closeLb() {
  if (!lbOpen) return;
  if (!reduce) await lb.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
  lb.getAnimations().forEach(a => a.cancel());
  lb.hidden = true; lbOpen = false; lbInert(false); document.body.style.overflow = '';
  lbFrom?.focus?.({ preventScroll: true });
}
document.addEventListener('click', e => {
  const b = e.target.closest('.lb[data-lb]');
  if (b && !b.closest('#lightbox')) { e.preventDefault(); openLb(b.dataset.lb, b); }
});
lb?.querySelector('.lightbox-close')?.addEventListener('click', closeLb);
lb?.querySelector('.lightbox-nav.prev')?.addEventListener('click', () => stepLb(-1));
lb?.querySelector('.lightbox-nav.next')?.addEventListener('click', () => stepLb(1));
lb?.addEventListener('click', e => { if (e.target === lbStage) closeLb(); });
if (lb) {
  let sx = 0, sy = 0;
  lb.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; });
  lb.addEventListener('pointerup', e => { const dx = e.clientX - sx, dy = e.clientY - sy; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) stepLb(dx < 0 ? 1 : -1); });
}
document.addEventListener('keydown', e => {
  if (!lbOpen) return;
  if (e.key === 'Escape') closeLb();
  if (e.key === 'ArrowRight') stepLb(1);
  if (e.key === 'ArrowLeft') stepLb(-1);
  if (e.key === 'Tab') { const f = [...lb.querySelectorAll('button:not([hidden])')]; const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
});

/* ---------- boot ---------- */
go(location.hash, { first: true });

})();
