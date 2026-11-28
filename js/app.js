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

/* Valentina Mount — runtime.
   views (one at a time, hash routed) · curtain page changes · moving stages · lazy video · viewer · cursor label */

const html = document.documentElement;
html.classList.remove('no-js'); html.classList.add('js');
const mq = q => window.matchMedia(q).matches;
const reduce = mq('(prefers-reduced-motion: reduce)');
const fine = mq('(hover: hover) and (pointer: fine)');
const wait = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(2, '0');
const seeded = (i, s = 1) => { const x = Math.sin(i * 9301 + s * 49297) * 233280; return x - Math.floor(x); };
const rnd = (i, a, b, s) => a + (b - a) * seeded(i, s);

const manifest = JSON.parse(document.getElementById('files-json')?.textContent || '{"files":[]}');
const files = manifest.files;
const byId = id => files.find(f => f.id === id);

const { gsap, ScrollTrigger, SplitText } = window;
if (!gsap) { html.classList.remove('js'); html.classList.add('no-js'); throw new Error('gsap missing: static fallback'); }
gsap.registerPlugin(...[ScrollTrigger, SplitText].filter(Boolean));
window.VM = window.VM || { section() {} };

/* ---------- smooth scroll ---------- */
let lenis = null;
if (window.Lenis && !reduce) {
  lenis = new window.Lenis({ lerp: .11, wheelMultiplier: 1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
const toTop = () => { if (lenis) lenis.scrollTo(0, { immediate: true, force: true }); else window.scrollTo(0, 0); };
history.scrollRestoration = 'manual';

/* ======================================================================
   stages: each one keeps moving while it is on screen
   ====================================================================== */
const motions = new Map();

function makeMotion(stage) {
  const kind = stage.dataset.motion;
  const objs = [...stage.querySelectorAll(':scope > .obj')];
  const hero = stage.classList.contains('stage-hero');
  if (kind === 'video' || !objs.length) return null;
  if (reduce) { gsap.set(objs[0], { opacity: 1 }); return null; }
  const n = objs.length, salt = [...stage.closest('[id]')?.id || 'x'].reduce((a, c) => a + c.charCodeAt(0), 0) + (hero ? 7 : 0);
  const tl = gsap.timeline({ paused: true, repeat: -1 });
  const extra = [];

  if (kind === 'pile') {
    /* cut, dropped, pasted: prints land on top of each other, then the pile is swept off */
    gsap.set(objs, { opacity: 0 });
    objs.forEach((o, i) => {
      const r = rnd(i, -9, 9, salt), x = rnd(i, -14, 14, salt + 3), y = rnd(i, -6, 6, salt + 5);
      tl.set(o, { opacity: 1, zIndex: i + 1 }, i * 1.05)
        .fromTo(o, { yPercent: -150, xPercent: x * .4, rotation: r - 24, scale: 1.18 }, { yPercent: y, xPercent: x, rotation: r, scale: 1, duration: .62, ease: 'power4.out' }, i * 1.05);
    });
    tl.to(objs, { yPercent: '+=160', rotation: '+=14', duration: .7, ease: 'power3.in', stagger: { each: .06, from: 'end' } }, n * 1.05 + .9)
      .set(objs, { opacity: 0 });
  }

  if (kind === 'deal') {
    /* prints dealt in from alternating sides, then cleared the other way */
    gsap.set(objs, { opacity: 0 });
    objs.forEach((o, i) => {
      const side = i % 2 ? 1 : -1, r = rnd(i, -8, 8, salt);
      tl.set(o, { opacity: 1, zIndex: i + 1 }, i * 1.1)
        .fromTo(o, { xPercent: side * 170, yPercent: rnd(i, -20, 20, salt + 2), rotation: side * 30 }, { xPercent: rnd(i, -12, 12, salt + 4), yPercent: rnd(i, -5, 5, salt + 6), rotation: r, duration: .8, ease: 'expo.out' }, i * 1.1);
    });
    tl.to(objs, { xPercent: i => (i % 2 ? -1 : 1) * 190, rotation: '+=18', duration: .75, ease: 'power3.in', stagger: { each: .07, from: 'end' } }, n * 1.1 + .9)
      .set(objs, { opacity: 0 });
  }

  if (kind === 'flip' || kind === 'turn') {
    /* a print turning in space like an object on a turntable; it swaps for the next one edge-on */
    const tilt = kind === 'turn' ? { rotationX: 12, rotation: -7 } : { rotationX: 6, rotation: 2 };
    gsap.set(objs, { opacity: 0, ...tilt, transformPerspective: 1400 });
    const per = kind === 'turn' ? 3.4 : 3;
    objs.forEach((o, i) => {
      const t = i * per;
      tl.set(o, { opacity: 1 }, t)
        .fromTo(o, { rotationY: -90 }, { rotationY: -16, duration: per * .3, ease: 'power3.out' }, t)
        .to(o, { rotationY: 16, duration: per * .45, ease: 'sine.inOut' }, t + per * .3)
        .to(o, { rotationY: 90, duration: per * .25, ease: 'power3.in' }, t + per * .75)
        .set(o, { opacity: 0 }, t + per);
      tl.fromTo(o, { yPercent: -3 }, { yPercent: 3, duration: per / 2, ease: 'sine.inOut', yoyo: true, repeat: 1 }, t);
    });
  }

  if (kind === 'swing') {
    /* the heart on its chain: a slow pendulum, turning on the chain to show the next view */
    gsap.set(objs, { opacity: 0, transformPerspective: 1600 });
    const per = 3.6;
    objs.forEach((o, i) => {
      const t = i * per;
      tl.set(o, { opacity: 1 }, t)
        .fromTo(o, { rotationY: -90 }, { rotationY: 0, duration: .9, ease: 'power3.out' }, t)
        .to(o, { rotationY: 90, duration: .7, ease: 'power3.in' }, t + per - .7)
        .set(o, { opacity: 0 }, t + per);
    });
    extra.push(gsap.fromTo(objs, { rotation: -5 }, { rotation: 5, duration: 1.8, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true }));
  }

  if (kind === 'cut') {
    /* editorial cuts: each frame wipes in over the last and settles from a slight zoom */
    gsap.set(objs, { opacity: 0 });
    const per = 1.5;
    objs.forEach((o, i) => {
      const t = i * per, p = o.querySelector('.pic');
      tl.set(o, { opacity: 1, zIndex: 1 + i }, t)
        .fromTo(o, { clipPath: i % 2 ? 'inset(0% 0% 0% 100%)' : 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: .7, ease: 'expo.inOut' }, t)
        .fromTo(p, { scale: 1.16 }, { scale: 1, duration: per + .8, ease: 'power2.out' }, t);
      if (i > 0) tl.set(objs[i - 1], { opacity: 0 }, t + .72);
    });
    tl.set(objs[n - 1], { zIndex: 0 }, n * per).set(objs[0], { opacity: 1, zIndex: 1 }, n * per)
      .to({}, { duration: .01 }, n * per);
  }

  if (kind === 'pan') {
    /* a slow strip of frames sliding past, like walking the row of cars */
    gsap.set(objs, { opacity: 1 });
    let off = 0, speed = hero ? 46 : 30, boost = 1, widths = [], starts = [], total = 0;
    const measure = () => { widths = objs.map(o => o.offsetWidth); starts = []; total = 0; widths.forEach(w => { starts.push(total); total += w; }); };
    measure();
    const tick = (t, dt) => {
      if (!total) measure();
      off += speed * boost * dt / 1000;
      objs.forEach((o, i) => gsap.set(o, { x: gsap.utils.wrap(-widths[i], total - widths[i], starts[i] - off) }));
    };
    let on = false;
    const ctl = {
      play() { if (!on) { on = true; gsap.ticker.add(tick); } },
      pause() { if (on) { on = false; gsap.ticker.remove(tick); } },
      speed(s) { gsap.to({ v: boost }, { v: s, duration: .6, onUpdate() { boost = this.targets()[0].v; } }); },
      measure,
    };
    tick(0, 0);
    return ctl;
  }

  return {
    play() { tl.play(); extra.forEach(e => e.play()); },
    pause() { tl.pause(); extra.forEach(e => e.pause()); },
    speed(s) { gsap.to([tl, ...extra], { timeScale: s, duration: .5 }); },
    measure() {},
  };
}

const io = new IntersectionObserver(es => es.forEach(e => {
  const m = motions.get(e.target); if (!m) return;
  if (e.isIntersecting && e.target.closest('.view')?.classList.contains('is-on')) m.play(); else m.pause();
}), { rootMargin: '80px' });

function initStages(root) {
  root.querySelectorAll('.stage').forEach(s => {
    if (motions.has(s)) return;
    const m = makeMotion(s);
    if (!m) return;
    motions.set(s, m); io.observe(s);
    const hov = s.closest('.tile-a') || s;
    if (fine) { hov.addEventListener('mouseenter', () => m.speed(2.6)); hov.addEventListener('mouseleave', () => m.speed(1)); }
  });
}
function pauseStages(root) { root.querySelectorAll('.stage').forEach(s => motions.get(s)?.pause()); }
window.addEventListener('resize', () => motions.forEach(m => m.measure?.()));

/* ======================================================================
   lazy video (muted autoplay while visible, a sound toggle, tap-to-play fallback)
   ====================================================================== */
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
function pauseVideos(root) { root.querySelectorAll('video').forEach(v => { v.pause(); if (!v.muted) { v.muted = true; unmuted = null; const b = v.closest('.vid')?.querySelector('.vid-sound'); if (b) { b.setAttribute('aria-pressed', 'false'); b.textContent = 'sound off'; } } }); }

/* ======================================================================
   entrances (run each time a view is shown)
   ====================================================================== */
let splits = [];
function enter(view, d = 0) {
  ScrollTrigger.getAll().forEach(t => t.kill());
  splits.forEach(s => s.revert?.()); splits = [];
  if (reduce) return;
  const intro = view.querySelector('.intro');
  if (intro && SplitText && !mq('(max-width: 599px)')) {
    const s = SplitText.create(intro, { type: 'lines', mask: 'lines', linesClass: 'ln', autoSplit: true,
      onSplit: self => gsap.from(self.lines, { yPercent: 105, duration: 1.1, ease: 'expo.out', stagger: .07, delay: d + .05 }) });
    splits.push(s);
  } else if (intro) gsap.fromTo(intro, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: .9, ease: 'expo.out', delay: d, overwrite: 'auto' });

  gsap.utils.toArray(view.querySelectorAll('.tile')).forEach((t, i) => {
    gsap.fromTo(t.querySelector('.stage'), { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.15, ease: 'expo.inOut', delay: i < 3 ? d + .2 + i * .1 : 0,
      scrollTrigger: i < 3 ? undefined : { trigger: t, start: 'top 92%', once: true } });
    gsap.fromTo(t.querySelector('.strip'), { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: .8, ease: 'expo.out', overwrite: 'auto', delay: i < 3 ? d + .6 + i * .1 : .35,
      scrollTrigger: i < 3 ? undefined : { trigger: t, start: 'top 92%', once: true } });
  });

  const hero = view.querySelector('.stage-hero');
  if (hero) {
    gsap.fromTo(hero, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.2, ease: 'expo.inOut', delay: d });
    gsap.to(hero, { yPercent: 14, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
  }
  view.querySelectorAll('.jrow').forEach(r => {
    gsap.fromTo(r.querySelectorAll('.jcell'), { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.1, ease: 'expo.inOut', stagger: .08, scrollTrigger: { trigger: r, start: 'top 88%', once: true } });
    gsap.fromTo(r.querySelectorAll('.jcell .pic'), { scale: 1.25 }, { scale: 1, duration: 1.6, ease: 'expo.out', stagger: .08, scrollTrigger: { trigger: r, start: 'top 88%', once: true } });
  });
  view.querySelectorAll('.feature').forEach(f => {
    gsap.fromTo(f.querySelector('.feat-pic, .feat-vid'), { y: 80, rotation: -2.5, opacity: 0 }, { y: 0, rotation: 0, opacity: 1, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: f, start: 'top 85%', once: true } });
    gsap.fromTo(f.querySelector('figcaption'), { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: .9, ease: 'expo.out', delay: .2, scrollTrigger: { trigger: f, start: 'top 75%', once: true } });
  });
  view.querySelectorAll('.ptitle').forEach(p => {
    gsap.fromTo(p.querySelectorAll('h2 > span'), { yPercent: 70, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1, ease: 'expo.out', stagger: .1, scrollTrigger: { trigger: p, start: 'top 92%', once: true } });
  });
  view.querySelectorAll('.info > div, .about-list li, .chips').forEach(d => {
    gsap.fromTo(d, { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: .8, ease: 'expo.out', scrollTrigger: { trigger: d, start: 'top 94%', once: true } });
  });
  ScrollTrigger.batch(view.querySelectorAll('.lab-item'), { start: 'top 95%', once: true,
    onEnter: els => gsap.fromTo(els, { y: 50, opacity: 0 }, { y: 0, opacity: 1, duration: .9, ease: 'expo.out', stagger: .06, overwrite: 'auto' }) });
  footerMotion();
  ScrollTrigger.refresh();
}

/* the footer heart hangs from its bail and swings with the scroll */
let swingTo = null, lastY = 0;
function footerMotion() {
  const m = document.querySelector('.foot-mark svg'); if (!m || reduce) return;
  gsap.fromTo(m, { yPercent: 30, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1.4, ease: 'expo.out', scrollTrigger: { trigger: '.foot', start: 'top 90%', once: true } });
}
if (!reduce) {
  const svg = document.querySelector('.foot-mark svg');
  if (svg) {
    swingTo = gsap.quickTo(svg, 'rotation', { duration: 1.6, ease: 'elastic.out(1, .3)' });
    gsap.ticker.add(() => { const y = window.scrollY, v = y - lastY; lastY = y; if (Math.abs(v) > .5) swingTo(gsap.utils.clamp(-10, 10, v * .35)); else swingTo(0); });
  }
}

/* ======================================================================
   router + curtain
   ====================================================================== */
const views = Object.fromEntries([...document.querySelectorAll('main > .view')].map(v => [v.id, v]));
const ALIAS = { '': 'work', top: 'work', hero: 'work', home: 'work', archive: 'lab', details: 'lab', siesta: 'video', signshop: 'signs' };
const resolve = h => { const k = decodeURIComponent(h.replace(/^#\/?/, '')); return views[k] ? k : (ALIAS[k] && views[ALIAS[k]] ? ALIAS[k] : (k === 'contact' ? 'contact' : 'work')); };
let current = null, busy = false, queued = null;
const scrolls = {};

const curtain = document.querySelector('.curtain');
const cPath = curtain?.querySelector('path');
const cMark = curtain?.querySelector('.curtain-mark');
const cLabel = curtain?.querySelector('.curtain-label');
const shape = { a: 100, b: 100, c: 100, d: 100 };
const drawCurtain = () => cPath?.setAttribute('d', `M0 ${shape.a} C30 ${shape.b} 70 ${shape.b} 100 ${shape.a} L100 ${shape.c} C70 ${shape.d} 30 ${shape.d} 0 ${shape.c} Z`);

function cover(label) {
  return new Promise(res => {
    Object.assign(shape, { a: 100, b: 100, c: 100, d: 100 }); drawCurtain();
    gsap.set(curtain, { visibility: 'visible' });
    cLabel.textContent = label || '';
    gsap.timeline({ onComplete: res })
      .to(shape, { b: 0, duration: .55, ease: 'power3.inOut', onUpdate: drawCurtain }, 0)
      .to(shape, { a: 0, duration: .5, ease: 'power3.inOut', onUpdate: drawCurtain }, .1)
      .fromTo([cMark, cLabel], { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: .45, ease: 'expo.out', stagger: .06 }, .38)
      .fromTo(cMark, { rotationY: -180 }, { rotationY: 0, duration: .8, ease: 'expo.out' }, .38);
  });
}
function uncover() {
  return new Promise(res => {
    gsap.timeline({ onComplete() { gsap.set(curtain, { visibility: 'hidden' }); res(); } })
      .to([cMark, cLabel], { opacity: 0, y: -30, duration: .3, ease: 'power2.in', stagger: .04 }, 0)
      .to(shape, { c: 0, duration: .6, ease: 'power3.inOut', onUpdate: drawCurtain }, .15)
      .to(shape, { d: 0, duration: .7, ease: 'power3.inOut', onUpdate: drawCurtain }, .22);
  });
}

function setOn(id) {
  Object.values(views).forEach(v => { const on = v.id === id; v.classList.toggle('is-on', on); v.setAttribute('aria-hidden', String(!on)); v.inert = !on; });
  document.querySelectorAll('[data-nav]').forEach(a => { const k = a.dataset.nav; a.toggleAttribute('aria-current', k === id || (k === 'work' && views[id]?.classList.contains('view-project'))); if (a.hasAttribute('aria-current')) a.setAttribute('aria-current', 'page'); });
  document.title = views[id].dataset.title || 'Valentina Mount';
}

async function go(hash, { instant = false, pop = false } = {}) {
  const id = resolve(hash);
  if (busy) { queued = [hash, { pop }]; return; }
  if (id === 'contact') {
    if (!current) { setOn('work'); current = 'work'; initStages(views.work); enter(views.work); }
    const f = document.getElementById('contact');
    if (lenis) lenis.scrollTo(f, { duration: 1.4 }); else f.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
    return;
  }
  if (id === current) { if (lenis) lenis.scrollTo(0, { duration: 1.1 }); else window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); return; }
  busy = true;
  const prev = current, next = views[id];
  if (prev) scrolls[prev] = window.scrollY;
  const label = (next.querySelector('h2 .g') || next.querySelector('h2 .d'))?.textContent || 'Work';
  document.querySelector('.cur')?.classList.remove('is-on');
  if (!instant && !reduce) await cover(id === 'work' ? 'Work' : label);
  else if (!instant && reduce) await new Promise(r => gsap.to('main', { opacity: 0, duration: .15, onComplete: r }));
  if (prev) { pauseStages(views[prev]); pauseVideos(views[prev]); }
  setOn(id); current = id;
  lenis?.resize();
  if (pop && scrolls[id] != null) { if (lenis) lenis.scrollTo(scrolls[id], { immediate: true, force: true }); else window.scrollTo(0, scrolls[id]); }
  else toTop();
  initStages(next);
  next.querySelectorAll('.vid[data-video]').forEach(initVideo);
  if (!instant) (next.querySelector('h1, h2') || document.getElementById('main')).focus?.({ preventScroll: true });
  enter(next, instant ? (reduce ? 0 : .55) : .3);
  motions.forEach((m, s) => { if (next.contains(s)) { const r = s.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) m.play(); } });
  if (!instant && !reduce) await uncover();
  else if (!instant && reduce) gsap.to('main', { opacity: 1, duration: .15 });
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

/* ======================================================================
   viewer
   ====================================================================== */
const lb = document.getElementById('lightbox');
const lbStage = lb?.querySelector('.lightbox-stage');
let lbOpen = false, lbGroup = [], lbIndex = 0, lbFrom = null;
const lbInert = on => document.querySelectorAll('body > .skip, body > header, body > main, body > footer').forEach(n => { n.inert = on; });
function lbList() {
  const seen = new Set(), out = [], v = views[current] || document;
  const push = id => { if (!seen.has(id) && byId(id) && byId(id).type !== 'MOV') { seen.add(id); out.push(id); } };
  v.querySelectorAll('.lb[data-lb]:not([data-lb-alias])').forEach(b => push(b.dataset.lb));
  v.querySelectorAll('.lb[data-lb]:not(.lab-item[hidden] .lb)').forEach(b => push(b.dataset.lb));
  return out;
}
function flipFrom(from, to) {
  const s = Math.max(from.width / to.width, from.height / to.height);
  const ix = Math.max(0, (to.width * s - from.width) / 2 / s), iy = Math.max(0, (to.height * s - from.height) / 2 / s);
  return { x: from.left + from.width / 2 - (to.left + to.width / 2), y: from.top + from.height / 2 - (to.top + to.height / 2), scale: s, clipPath: `inset(${iy}px ${ix}px)`, transformOrigin: '50% 50%' };
}
function renderLb(f) {
  lbStage.querySelector('.pic')?.remove();
  lbStage.insertAdjacentHTML('afterbegin', picHTML(f, { sizes: '92vw', maxWidth: 1600, ar: false }).replace('loading="lazy"', 'loading="eager"'));
  const p = lbStage.querySelector('.pic');
  p.style.setProperty('--ar', `${f.w}/${f.h}`); p.style.setProperty('--arn', (f.w / f.h).toFixed(4));
  lb.querySelector('.lightbox-text .t').textContent = f.caption || f.title;
  lb.querySelector('.lightbox-text .m').textContent = f.title;
  lb.querySelector('.where').textContent = views[current]?.querySelector('h2 .g')?.textContent || '';
  lb.querySelector('.pos').textContent = `${pad(lbIndex + 1)} / ${pad(lbGroup.length)}`;
  lb.querySelectorAll('.lightbox-nav').forEach(b => { b.hidden = lbGroup.length < 2; });
  [1, -1].forEach(d => { const nf = byId(lbGroup[(lbIndex + d + lbGroup.length) % lbGroup.length]); if (nf) { const im = new Image(); im.src = `assets/img/${nf.id}-${nf.w >= 960 ? 960 : 480}.webp`; } });
}
function openLb(id, from) {
  const f = byId(id); if (!lb || !f) return;
  lbGroup = lbList(); lbIndex = Math.max(0, lbGroup.indexOf(id)); lbFrom = from;
  lbOpen = true; lb.hidden = false; lbInert(true); lenis?.stop(); document.body.style.overflow = 'hidden';
  renderLb(f);
  const p = lbStage.querySelector('.pic');
  if (from && !reduce) {
    gsap.fromTo(p, flipFrom(from.getBoundingClientRect(), p.getBoundingClientRect()), { x: 0, y: 0, scale: 1, clipPath: 'inset(0px 0px)', duration: .7, ease: 'expo.out', clearProps: 'transform,clipPath' });
    gsap.fromTo(lb, { backgroundColor: 'rgba(255,255,255,0)' }, { backgroundColor: 'rgba(255,255,255,1)', duration: .4 });
    gsap.fromTo(lb.querySelectorAll('.lightbox-bar, .lightbox-cap'), { opacity: 0 }, { opacity: 1, duration: .4, delay: .15 });
  }
  lb.querySelector('.lightbox-close')?.focus();
}
function stepLb(dir) {
  if (lbGroup.length < 2) return;
  lbIndex = (lbIndex + dir + lbGroup.length) % lbGroup.length;
  const f = byId(lbGroup[lbIndex]), old = lbStage.querySelector('.pic');
  if (reduce || !old) { renderLb(f); return; }
  gsap.to(old, { xPercent: dir * -8, opacity: 0, duration: .22, ease: 'power2.in', onComplete() {
    renderLb(f); gsap.fromTo(lbStage.querySelector('.pic'), { xPercent: dir * 8, opacity: 0 }, { xPercent: 0, opacity: 1, duration: .45, ease: 'expo.out' });
  } });
}
function closeLb() {
  if (!lbOpen) return;
  const done = () => { lb.hidden = true; lbOpen = false; lbInert(false); lenis?.start(); document.body.style.overflow = ''; gsap.set(lb, { clearProps: 'opacity,backgroundColor' }); lbFrom?.focus?.({ preventScroll: true }); };
  if (reduce) return done();
  gsap.to(lb, { opacity: 0, duration: .28, onComplete: done });
}
document.addEventListener('click', e => {
  const b = e.target.closest('.lb[data-lb]');
  if (b && !b.closest('#lightbox')) { e.preventDefault(); openLb(b.dataset.lb, b.querySelector('.pic') || b); }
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

/* ======================================================================
   lab filter
   ====================================================================== */
const chips = [...document.querySelectorAll('.chip')];
chips.forEach(c => c.addEventListener('click', () => {
  const k = c.dataset.cat;
  chips.forEach(x => x.setAttribute('aria-pressed', String(x === c)));
  const items = [...document.querySelectorAll('.lab-item')];
  items.forEach(it => { it.hidden = !(k === 'all' || it.dataset.cat === k); });
  if (!reduce) gsap.fromTo(items.filter(i => !i.hidden), { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: .7, ease: 'expo.out', stagger: .03, overwrite: 'auto' });
  ScrollTrigger.refresh(); lenis?.resize();
}));

/* ======================================================================
   cursor label
   ====================================================================== */
if (fine && !reduce) {
  const cur = document.querySelector('.cur'), label = cur.querySelector('.cur-label');
  html.classList.add('has-cur');
  const xTo = gsap.quickTo(cur, 'x', { duration: .25, ease: 'power3' }), yTo = gsap.quickTo(cur, 'y', { duration: .25, ease: 'power3' });
  let lastT = null;
  window.addEventListener('pointermove', e => {
    xTo(e.clientX); yTo(e.clientY);
    const t = e.target.closest?.('[data-cursor]');
    if (t !== lastT) {
      lastT = t;
      if (t) { const v = t.dataset.cursor; label.textContent = v === 'open' ? 'Open' : v === 'play' ? 'Play' : `View ${v}`; }
      cur.classList.toggle('is-on', !!t);
    }
  }, { passive: true });
  document.addEventListener('mouseleave', () => cur.classList.remove('is-on'));
}

/* ======================================================================
   boot: the curtain starts closed (with the mark) and opens on the first view
   ====================================================================== */
async function boot() {
  const first = resolve(location.hash);
  if (!reduce && curtain) {
    Object.assign(shape, { a: 0, b: 0, c: 100, d: 100 }); drawCurtain();
    gsap.set(curtain, { visibility: 'visible' }); gsap.set(cMark, { opacity: 1 });
    cLabel.textContent = 'Valentina Mount'; gsap.set(cLabel, { opacity: 1 });
  }
  await Promise.race([document.fonts?.ready, wait(1500)]);
  await go(first === 'contact' ? '#work' : location.hash, { instant: true });
  if (!reduce && curtain) { await wait(350); await uncover(); }
  if (first === 'contact') go('#contact');
  window.addEventListener('load', () => { ScrollTrigger.refresh(); lenis?.resize(); }, { once: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
document.addEventListener('visibilitychange', () => { if (document.hidden) gsap.ticker.sleep?.(); else gsap.ticker.wake?.(); });

})();
