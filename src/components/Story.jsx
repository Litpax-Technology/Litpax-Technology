import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Battery3D from './Battery3D.jsx';
import CinemaPlate from './CinemaPlate.jsx';
import { HERO_LINEUP } from '../data.js';
import { cutoutCropped } from '../lib/cutout.js';

// ============================================================================
// Opening story: one Litpax 60V 32Ah pack stays on screen while four scenes
// change around it.
//   0 hero        — the pack stands on a rock in a sunlit, misty lake
//   1 inside      — the pack grows and drops; five round close-ups ring it
//   2 benefits    — a panel rises with a stone tray that catches the pack
//   3 stage       — the Litpax showroom rises; the pack sinks onto a lit plinth
//                   and turns into the live 3D model (battery or inverter)
// Each wheel flick / swipe / arrow key plays one whole, time-based transition.
// After scene 3 the page scrolls on normally into the rest of the site.
// ============================================================================

const BASE = import.meta.env.BASE_URL;
const PACK = `${BASE}products/60v32ah-3-lg.webp`;
const FRONT = `${BASE}model/front-60v32ah.webp`;        // 1024 × 887 front photo of the pack
const PACK_ALT = `${BASE}products/12_8v200ah-3-lg.webp`; // 1200 × 900

// round crops from the real photos: [src, imgW, imgH, centreX, centreY, region]
const crop = ([src, iw, ih, cx, cy, r]) => ({
  backgroundImage: `url("${src}")`,
  backgroundSize: `${(iw / r) * 100}% auto`,
  backgroundPosition: `${((cx - r / 2) / (iw - r)) * 100}% ${((cy - r / 2) / (ih - r)) * 100}%`,
});
const F1 = (cx, cy, r) => [FRONT, 1024, 887, cx, cy, r];

const CHIPS = [
  { name: 'Lithium-ion cells', line: 'Grade-A, matched by hand', img: F1(720, 545, 440), at: [230, 421] },
  { name: '60V · 32Ah', line: 'Power for daily rides', img: F1(150, 545, 230), at: [454, 268] },
  { name: 'Plug-and-play', line: 'Connector fitted at the factory', img: F1(820, 150, 260), at: [720, 196] },
  { name: 'Rugged body', line: 'Sealed lid, steel screws', img: F1(530, 140, 240), at: [988, 278] },
  { name: 'Certified quality', line: 'ISO 9001:2015', img: F1(628, 818, 150), at: [1212, 439] },
];
const ROWS = [
  { h: 'Long life', p: 'Grade-A cells and a Smart BMS keep every pack going, charge after charge.', img: [PACK_ALT, 1200, 900, 600, 470, 640] },
  { h: 'Always protected', p: 'Built-in protection against over-charge, deep discharge and short circuit.', img: F1(790, 340, 330) },
  { h: 'Made in India', p: 'Designed, assembled and tested at our plant in Sirsa, Haryana.', img: F1(458, 818, 92) },
];
const MODELS = ['Battery', 'Inverter'];

// hero plate: misty lake with a dark rock, plus a pixel-aligned water video
// that loops by crossfading two copies; final scene: room with a wooden pedestal
const HG = (id, w) => `https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2F${id}.png&w=${w}&q=85`;
// hero plate: a cinematic key visual — the Litpax pack floating over a wet black floor, gold light
// trails round it, an e-rickshaw and an e-scooter in the haze. CinemaPlate animates it (the pack
// floats, light runs round the trails, sparks, haze, rippling reflection). The cut-out pack (.st-jar)
// stays hidden on the hero and fades in as it lifts off into scene 1.
const LAKE = `${BASE}photos/dealer-cinematic.jpg`;
// final scene backdrop — two looks, picked with ?scene=photo (default) or ?scene=flow
//   photo: a softly blurred real photo of where the pack works (e-rickshaw road / solar)
//   flow:  dark stage; glowing power lines run from the pack to what it powers
const PH = (f) => `${BASE}photos/${f}`;
const SCENE_PHOTOS = [PH('app-erick.jpg'), PH('app-solar.jpg')];
const SCENE_LINES = ['READY FOR YOUR ROAD.', 'POWER FOR YOUR HOME.'];
const SCENE_PARAM = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('scene') : null;
const SCENE_LOOK = SCENE_PARAM === 'flow' || SCENE_PARAM === 'photo' ? SCENE_PARAM : 'shop';
// shop look (default): a photo of a Litpax battery shop — shelves of packs and cells, an
// e-scooter, sun through the window — with an empty walnut plinth the live model stands on.
// Plinth top centre in the 1440 × 900 plate: (713, 727).
const SHOP = `${BASE}photos/litpax-showroom.jpg`;
// flow nodes in frame coordinates (pack sits at 720, ~600)
const NODES = [
  { x: 250, y: 430, img: PH('app-erick.jpg'), t: 'E-Rickshaw' },
  { x: 300, y: 690, img: PH('app-ebike.jpg'), t: 'E-Bike & Scooter' },
  { x: 1190, y: 430, img: PH('app-solar.jpg'), t: 'Solar & Inverter' },
  { x: 1140, y: 690, img: PH('app-telecom.jpg'), t: 'Telecom backup' },
];
const FLOW_FROM = (n) => (n.x < 720 ? [660, n.y < 600 ? 560 : 640] : [780, n.y < 600 ? 560 : 640]);

// sun glints dancing on the water (frame coordinates, fixed)

// ---- curves (cubic-bezier) ----
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 24; i++) { const v = sx(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return sy(t);
  };
}
const EJ = bezier(0.3, 0, 0.05, 1);   // pack moves
const EP = bezier(0.3, 0, 0.15, 1);   // panels and fades
const EF = bezier(0.25, 0.1, 0.25, 1); // opacity
const EY = bezier(0.5, 0, 0.1, 1);    // delayed drop
const EI = bezier(0.5, 0, 0, 1);      // load intro

const now = () => performance.now();
const ch = (v) => ({ from: v, to: v, t0: 0, dur: 0, ease: EP });
const val = (c, t = now()) => {
  if (!c.dur) return c.to;
  if (t <= c.t0) return c.from;
  const p = Math.min(1, (t - c.t0) / c.dur);
  return c.from + (c.to - c.from) * c.ease(p);
};
const tw = (c, to, dur, ease, delay = 0) => { const t = now(); c.from = val(c, t); c.to = to; c.t0 = t + delay; c.dur = dur; c.ease = ease; };
const snap = (c, to) => { c.from = c.to = to; c.dur = 0; };

export default function Story() {
  const root = useRef(null);
  const els = useRef({});
  const reg = (k) => (el) => { els.current[k] = el; };
  const [jarSrc, setJarSrc] = useState(null);
  const [model, setModel] = useState(() => (typeof location !== 'undefined' && new URLSearchParams(location.search).get('m') === '1' ? 1 : 0));
  const st = useRef({
    state: 0, R: 900 / 1200, K: null, W: 300, tray: null, vh: 800,
    jx: ch(0), jy: ch(0), jw: ch(0), hero: ch(1), bene: ch(0), out: ch(0), rows: ch(0), scene: ch(0), intro: ch(0),
    timers: [], dark: false, grade: -1,
  });

  // the pack photo, cut out of its white background and cropped tight
  useEffect(() => {
    let live = true;
    cutoutCropped(PACK).then((r) => { if (!live) return; st.current.R = r.h / r.w; setJarSrc(r.url); })
      .catch(() => live && setJarSrc(PACK));
    return () => { live = false; };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.classList.add('story-intro');
    const failsafe = setTimeout(() => document.documentElement.classList.remove('story-intro'), 3500);
    return () => { clearTimeout(failsafe); document.documentElement.classList.remove('story-intro'); };
  }, []);

  useEffect(() => {
    const S = st.current, E = els.current, rootEl = root.current;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const setv = (k, v) => rootEl.style.setProperty(k, typeof v === 'number' ? `${v}px` : v);

    // ---------------- layout ----------------
    const layout = () => {
      const vw = rootEl.clientWidth, vh = rootEl.clientHeight;
      S.vh = vh;
      // phones: zoom the plate a little and pin it to the bottom so the slab sits higher, clear of the copy
      const tall = vw / vh < 0.9 || vw <= 760;
      const s = Math.max(vw / 1440, vh / 900) * (tall ? 1.1 : 1), fl = (vw - 1440 * s) / 2, ft = tall ? vh - 900 * s : (vh - 900 * s) / 2;
      const c = Math.min(vw / 1440, vh / 900), ul = (vw - 1440 * c) / 2, ut = (vh - 900 * c) / 2;
      const F = (x, y, w) => ({ x: fl + x * s, y: ft + y * s, w: w * s });
      const U = (x, y, w) => ({ x: ul + x * c, y: ut + y * c, w: w * c });
      const portrait = vw / vh < 0.9;
      setv('--s', s); setv('--fl', fl); setv('--ft', ft); setv('--c', c);
      const hd = document.querySelector('.hd-in');
      const navBottom = hd ? hd.getBoundingClientRect().bottom - Math.min(0, rootEl.getBoundingClientRect().top) : 80;
      const R = S.R;

      // hero plate: on phones scale it down so the pack fits the width (~62 %), with its base a little
      // above the copy; the plate's dark edges fade into the page (see .st-hero .st-frame)
      let hs = s, hfl = fl, hft = ft;
      if (tall) { hs = Math.min(s, (0.62 * vw) / 354); hfl = (vw - 1440 * hs) / 2; hft = 0.6 * vh - 615 * hs; }
      setv('--hs', hs); setv('--hfl', hfl); setv('--hft', hft);
      const K0 = { x: hfl + 720 * hs, y: hft + 615 * hs, w: 354 * hs };
      rootEl.style.setProperty('--pk', String(K0.w / (354 * s)));   // contact shadow follows the pack's size
      const K4 = SCENE_LOOK === 'shop' ? F(713, 727, 183) : F(720, 697, 183);
      let K1, K2;

      const chips = [...rootEl.querySelectorAll('.st-chip')];
      if (!portrait) {
        const D = Math.max(44, 116 * c);
        setv('--chip', D); setv('--cn', Math.max(12, 21 * c)); setv('--cs', Math.max(11, 17.5 * c));
        const kx = Math.max(c, (0.96 * vw) / 1440);
        const dy = Math.max(0, navBottom + 6 - (ut + 196 * c - D / 2));
        CHIPS.forEach((cp, i) => {
          const el = chips[i]; if (!el) return;
          el.style.left = `${vw / 2 + (cp.at[0] - 720) * kx}px`;
          el.style.top = `${ut + cp.at[1] * c + dy}px`;
        });
        K1 = U(720, 1012, 466); K1.y += dy;
        setv('--rt', Math.max(48, 96 * c)); setv('--rh', Math.max(14, 25 * c)); setv('--rp', Math.max(11, 16.5 * c));
        setv('--rg', Math.max(14, 40 * c)); setv('--rw', `${Math.max(200, 330 * c)}px`);
        E.rows.style.cssText = `left:${ul + 915 * c}px;right:auto;top:50%;transform:translateY(-44%)`;
        K2 = U(465, 640, 300);
        setv('--th', Math.max(17, 34 * c)); setv('--tf', Math.max(12, 16 * c)); setv('--tb', Math.max(16, 30 * c));
        E.cta.style.top = `${ut + 150 * c}px`;
      } else {
        const D = Math.min(Math.max(58, 0.17 * vw), 96);
        setv('--chip', D);
        setv('--cn', Math.min(Math.max(12, 0.034 * vw), 17)); setv('--cs', Math.min(Math.max(11, 0.029 * vw), 15));
        const top = Math.max(navBottom + 8, 0.06 * vh) + D / 2 + 8;
        const row2 = top + D + Math.max(84, 0.1 * vh);
        const P = [[0.25, row2], [0.2, top + 0.35 * D], [0.5, top], [0.8, top + 0.35 * D], [0.75, row2]];
        P.forEach(([fx, y], i) => { const el = chips[i]; if (!el) return; el.style.left = `${fx * vw}px`; el.style.top = `${y + 0.55 * D}px`; });
        const lastLabel = Math.max(...chips.map((el) => el.getBoundingClientRect().bottom - rootEl.getBoundingClientRect().top));
        const w1 = Math.min(0.72 * vw, 0.42 * vh);
        K1 = { x: vw / 2, y: Math.max(vh + 0.16 * w1 * R, lastLabel + 10 + w1 * R), w: w1 };
        setv('--rt', Math.min(Math.max(48, 0.13 * vw), 76)); setv('--rh', Math.min(Math.max(15, 0.042 * vw), 22));
        setv('--rp', Math.min(Math.max(12, 0.033 * vw), 16)); setv('--rg', Math.min(Math.max(12, 0.022 * vh), 26)); setv('--rw', 'none');
        const side = Math.max(18, 0.06 * vw);
        E.rows.style.cssText = `left:${side}px;right:${side}px;top:${Math.max(navBottom + 8, 0.07 * vh) + 10}px;transform:none`;
        const w2 = Math.min(0.4 * vw, 0.22 * vh);
        K2 = { x: vw / 2, y: 0.8 * vh, w: w2 };
        setv('--th', Math.min(Math.max(16, 0.052 * vw), 34)); setv('--tf', 14); setv('--tb', 20);
        E.cta.style.top = `${Math.max(navBottom + 16, 0.13 * vh)}px`;
      }
      // scene 1: golden lines from each chip's label down to the pack
      if (E.links) {
        const jt = K1.y - K1.w * R;                     // top of the pack in scene 1
        const D = parseFloat(getComputedStyle(rootEl).getPropertyValue('--chip')) || 80;
        let paths = '';
        chips.forEach((el, i) => {
          if (portrait && (i === 1 || i === 3)) return;   // on phones the top-row side chips sit above others
          const cx = parseFloat(el.style.left), top = parseFloat(el.style.top);
          const sy = top - D / 2 + el.offsetHeight + 10;
          const tx = K1.x + (cx - K1.x) * 0.26, ty = jt + K1.w * R * 0.2;
          if (ty - sy < 30) return;
          const d = `M${cx} ${sy} C${cx} ${sy + (ty - sy) * 0.6} ${tx} ${ty - (ty - sy) * 0.5} ${tx} ${ty}`;
          paths += `<path class="lk-b" d="${d}"/><path class="lk-r" d="${d}"/><circle class="lk-d" cx="${tx}" cy="${ty}" r="3"/>`;
        });
        E.links.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
        E.links.innerHTML = paths;
      }
      // stone tray under the pack in scene 2
      const trW = K2.w * 1.75, trH = trW * 0.2;
      S.tray = { x: K2.x - trW / 2, top: K2.y - trH * 0.42, w: trW };
      E.tray.style.width = `${trW}px`; E.tray.style.height = `${trH}px`;

      S.K = [K0, K1, K2, K4];
      S.W = Math.max(K0.w, K1.w, K2.w, K4.w);
      E.jar.style.width = `${S.W}px`;

      // LITPAX wordmark behind the upper quarter of the pack
      const mk = E.mark;
      mk.style.fontSize = '100px';
      const range = document.createRange(); range.selectNodeContents(mk);
      const w100 = range.getBoundingClientRect().width || 1;
      const target = portrait ? 0.9 * vw : Math.min(960 * s, 0.9 * vw);
      const fs = (target / w100) * 100;
      mk.style.fontSize = `${fs}px`;
      const jarH = K0.w * R, jarTop = K0.y - jarH;
      let capTop = jarTop + 0.25 * jarH - (0.708 * fs) / 2;
      capTop = Math.max(capTop, navBottom + 12);
      mk.style.top = `${capTop - 0.2 * fs}px`;
    };

    // ---------------- render (every frame) ----------------
    let raf = 0, visible = true;
    const render = () => {
      raf = requestAnimationFrame(render);
      if (!visible || !S.K) return;
      const t = now();
      const intro = val(S.intro, t) * S.vh;
      const x = val(S.jx, t), y = val(S.jy, t), w = val(S.jw, t);
      E.jar.style.transform = `translate3d(${x - S.W / 2}px, ${y - S.W * S.R + intro}px, 0) scale(${w / S.W})`;
      const hero = val(S.hero, t);
      const sc = val(S.scene, t);
      // light grade: in the sunlit lake and the warm room the pack takes on the scene's light
      const g = Math.round(Math.max(hero, sc * 0.85) * 100) / 100;
      if (g !== S.grade) {
        S.grade = g;
        const sh = 1 - g;
        E.jar.style.filter = `sepia(${0.1 * g}) saturate(${1 + 0.04 * g}) contrast(${1 + 0.02 * g}) brightness(${1 - 0.07 * g}) drop-shadow(0 0 ${10 * g}px rgba(255,214,140,${0.35 * g})) drop-shadow(0 ${18 * sh + 3 * g}px ${24 * sh + 6 * g}px rgba(27,31,26,${0.18 * sh + 0.35 * g}))`;
        E.veil.style.opacity = hero;
      }
      E.hero.style.opacity = hero;
      E.heroFrame.style.transform = `translate3d(0, ${intro}px, 0) scale(${1 + (1 - hero) * 0.06})`;
      const bene = val(S.bene, t), out = val(S.out, t);
      E.bene.style.transform = `translate3d(0, ${(1 - bene) * 100}%, 0)`;
      const tr = S.tray;
      E.tray.style.transform = `translate3d(${tr.x - out * (tr.x + 1.05 * tr.w)}px, ${tr.top + (1 - bene) * S.vh}px, 0)`;
      E.rows.style.opacity = val(S.rows, t);
      E.scene.style.transform = `translate3d(0, ${(1 - sc) * 100}%, 0)`;
      const dark = true;                       // every scene is dark now
      if (dark !== S.dark) {
        S.dark = dark;
        if (dark) rootEl.setAttribute('data-theme', 'dark'); else rootEl.removeAttribute('data-theme');
        dispatchEvent(new Event('scroll'));
      }
    };

    // ---------------- scenes ----------------
    const cls = (el, on) => el.classList.toggle('on', on);
    const later = (ms, fn) => S.timers.push(setTimeout(fn, ms));
    const jarTo = (k, dur = 1150) => { tw(S.jx, k.x, dur, EJ); tw(S.jy, k.y, dur, EJ); tw(S.jw, k.w, dur, EJ); };
    const go = (n, instant = reduce) => {
      n = Math.max(0, Math.min(3, n));
      const prev = S.state;
      S.state = n;
      rootEl.dataset.state = n;
      S.timers.forEach(clearTimeout); S.timers = [];
      const K = S.K;
      if (instant) {
        const k = K[n];
        snap(S.jx, k.x); snap(S.jy, k.y); snap(S.jw, k.w);
        snap(S.hero, n === 0 ? 1 : 0); snap(S.bene, n >= 2 ? 1 : 0); snap(S.out, n === 3 ? 1 : 0);
        snap(S.rows, n === 2 ? 1 : 0); snap(S.scene, n === 3 ? 1 : 0);
        cls(E.ingr, n === 1); cls(E.bene, n === 2); cls(E.scene, n === 3); rootEl.classList.toggle('show3d', n === 3);
        return;
      }
      const fwd = n > prev;
      if (n !== 3) { cls(E.scene, false); rootEl.classList.remove('show3d'); }
      if (n !== 2) cls(E.bene, false);
      if (n !== 1) cls(E.ingr, false);
      if (n === 0) {
        jarTo(K[0]); tw(S.hero, 1, 700, EP); tw(S.bene, 0, 650, EP); tw(S.out, 0, 650, EP); tw(S.rows, 0, 400, EF); tw(S.scene, 0, 650, EP);
      } else if (n === 1) {
        jarTo(K[1]); tw(S.hero, 0, 700, EP); tw(S.bene, 0, 650, EP); tw(S.out, 0, 650, EP); tw(S.rows, 0, 400, EF); tw(S.scene, 0, 650, EP);
        later(fwd ? 1000 : 600, () => cls(E.ingr, true));
      } else if (n === 2) {
        jarTo(K[2]); tw(S.hero, 0, 700, EP); tw(S.bene, 1, 650, EP); tw(S.scene, 0, 650, EP);
        if (prev === 3) { tw(S.out, 0, 650, EP, 150); tw(S.rows, 1, 500, EF, 300); } else { snap(S.out, 0); tw(S.rows, 1, 500, EF); }
        later(prev === 3 ? 350 : 550, () => cls(E.bene, true));
      } else {
        const k = K[3];
        if (prev === 2) { tw(S.jx, k.x, 700, EJ); tw(S.jy, k.y, 1600, EY); tw(S.jw, k.w, 1600, EJ); } else jarTo(k);
        tw(S.hero, 0, 700, EP); tw(S.out, 1, 600, EP); tw(S.rows, 0, 400, EF); tw(S.scene, 1, 650, EP, 350);
        later(1350, () => cls(E.scene, true));
        later(1700, () => rootEl.classList.add('show3d'));
      }
    };
    window.litpaxStory = { go: (n, instant) => go(n, instant), get state() { return S.state; } };
    // preview helper: ?go=3 opens straight on a scene
    const goAt = Number(new URLSearchParams(location.search).get('go'));
    if (goAt) setTimeout(() => { go(goAt, true); if (location.search.includes('still')) { rootEl.classList.add('still'); document.documentElement.classList.add('still'); } setTimeout(() => dispatchEvent(new Event('scroll')), 300); }, 400);

    // ---------------- input: one gesture = one scene ----------------
    let lockUntil = 0, acc = 0, lastWheel = 0, prevD = 0, needFresh = false;
    const atTop = () => scrollY <= 2;
    const step = (d) => {
      const n = S.state + d;
      if (n < 0 || n > 3) return;
      go(n);
      lockUntil = now() + 1000;
      needFresh = true;
    };
    const onWheel = (e) => {
      if (!atTop() || e.ctrlKey) return;
      const d = e.deltaY;
      if (!d) return;
      const t = now();
      const fresh = t - lastWheel > 160 || Math.abs(d) > 1.6 * Math.abs(prevD) + 4;
      lastWheel = t; prevD = d;
      if (fresh) { acc = 0; needFresh = false; }
      const down = d > 0;
      if (down && S.state >= 3 && t > lockUntil && !needFresh) return;
      if (!down && S.state <= 0) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (t < lockUntil || needFresh) return;
      acc += d;
      if (Math.abs(acc) > 24) { const dir = Math.sign(acc); acc = 0; step(dir); }
    };
    let ty0 = null;
    const onTouchStart = (e) => { ty0 = e.touches[0].clientY; };
    const onTouchMove = (e) => {
      if (ty0 == null || !atTop()) return;
      const dy = ty0 - e.touches[0].clientY;
      if ((dy > 0 && S.state < 3) || (dy < 0 && S.state > 0) || now() < lockUntil) e.preventDefault();
    };
    const onTouchEnd = (e) => {
      if (ty0 == null || !atTop()) { ty0 = null; return; }
      const dy = ty0 - e.changedTouches[0].clientY; ty0 = null;
      if (Math.abs(dy) < 40 || now() < lockUntil) return;
      if (dy > 0 && S.state < 3) step(1);
      else if (dy < 0 && S.state > 0) step(-1);
    };
    const onKey = (e) => {
      if (!atTop() || e.target.closest?.('input, textarea, select')) return;
      const k = e.key;
      let d = 0;
      if (k === 'ArrowDown' || k === 'PageDown' || k === ' ') d = S.state < 3 ? 1 : 0;
      else if (k === 'ArrowUp' || k === 'PageUp') d = S.state > 0 ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      if (now() >= lockUntil) step(d);
    };
    addEventListener('wheel', onWheel, { passive: false, capture: true });
    addEventListener('touchstart', onTouchStart, { passive: true });
    addEventListener('touchmove', onTouchMove, { passive: false });
    addEventListener('touchend', onTouchEnd, { passive: true });
    addEventListener('keydown', onKey);

    // ---------------- start ----------------
    const onResize = () => { layout(); go(S.state, true); };
    layout();
    go(0, true);
    addEventListener('resize', onResize);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      document.documentElement.classList.toggle('at-hero', e.intersectionRatio > 0.6);
    }, { threshold: [0, 0.6] });
    io.observe(rootEl);
    raf = requestAnimationFrame(render);

    // ---------------- water loop ----------------
    const vids = [E.vidA, E.vidB];
    let cur = 0, fading = false, waterTimer = 0;
    const heroShown = () => S.state === 0 || val(S.hero) > 0.01;
    const playFrom0 = (v) => { try { v.currentTime = 0; } catch {} return v.play().catch(() => {}); };
    const startWater = () => {
      const a = vids[cur];
      a.style.zIndex = 1; a.style.transition = 'none';
      playFrom0(a).then(() => { a.style.opacity = 1; });
    };
    const waterTick = () => {
      const a = vids[cur], b = vids[1 - cur];
      if (!heroShown() || document.hidden) { a.pause(); b.pause(); fading = false; return; }
      if (a.paused && !fading) a.play().catch(() => {});
      if (!fading && a.duration && a.currentTime > a.duration - 0.6) {
        fading = true;
        b.style.zIndex = 2; b.style.transition = 'opacity .6s linear'; b.style.opacity = 0;
        playFrom0(b).then(() => { requestAnimationFrame(() => { b.style.opacity = 1; }); });
        setTimeout(() => { a.pause(); a.style.transition = 'none'; a.style.opacity = 0; a.style.zIndex = 1; cur = 1 - cur; fading = false; }, 650);
      }
    };
    if (!reduce && vids[0] && vids[1]) { startWater(); waterTimer = setInterval(waterTick, 100); }

    return () => {
      clearInterval(waterTimer);
      cancelAnimationFrame(raf); io.disconnect(); S.timers.forEach(clearTimeout);
      removeEventListener('wheel', onWheel, { capture: true });
      removeEventListener('touchstart', onTouchStart); removeEventListener('touchmove', onTouchMove); removeEventListener('touchend', onTouchEnd);
      removeEventListener('keydown', onKey); removeEventListener('resize', onResize);
      document.documentElement.classList.remove('at-hero');
      delete window.litpaxStory;
    };
  }, []);

  // load intro, once the pack cut-out and the fonts are ready
  useEffect(() => {
    if (!jarSrc) return;
    const S = st.current;
    let cancelled = false;
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]).then(() => {
      if (cancelled) return;
      dispatchEvent(new Event('resize'));
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduce) { snap(S.intro, 0.276); tw(S.intro, 0, 1600, EI); }
      document.documentElement.classList.remove('story-intro');
    });
    return () => { cancelled = true; };
  }, [jarSrc]);

  return (
    <section className="story" id="top" ref={root} data-state="0" aria-label="Litpax lithium battery">
      {/* 0 · hero: sunlit misty lake */}
      <div className="st-layer st-hero" ref={reg('hero')}>
        <div className="st-frame" ref={reg('heroFrame')}>
          <div className="st-fallback">
            <div className="st-haze" />
            <div className="st-plinth" />
          </div>
          <img className="st-lake" src={LAKE} alt="" draggable="false" decoding="async" fetchpriority="high"
            onError={() => root.current?.classList.add('no-lake')} />
          <CinemaPlate src={LAKE} focusX={0.53} className="st-live" />
          <span className="st-contact" aria-hidden="true" />
        </div>
        <h1 className="st-mark" ref={reg('mark')} aria-label="Litpax lithium batteries">LITPAX</h1>
        <div className="st-copy">
          <p className="st-kick"><i />ISO 9001:2015 · Made in Sirsa, India</p>
          <h2 className="st-head">Clean power,<br /><em>built to last.</em></h2>
          <p className="st-sub">Lithium-ion &amp; LFP battery packs for e-rickshaws, e-bikes, solar and inverters.</p>
          <div className="st-acts">
            <a className="st-go" href="#products">Explore batteries <span aria-hidden="true">→</span></a>
            <a className="st-ghost" href="#dealer">Become a dealer</a>
          </div>
        </div>
        <ul className="st-specs" aria-label="This pack">
          <li><b>60V · 32Ah</b><span>Lithium-ion pack</span></li>
          <li><b>Smart BMS</b><span>In every pack</span></li>
          <li><b>Tested</b><span>Before it leaves our line</span></li>
        </ul>
        <p className="st-cue" aria-hidden="true">Scroll to explore <span>↓</span></p>
      </div>

      {/* 1 · inside the pack */}
      <div className="st-layer st-ingr" ref={reg('ingr')} aria-label="What goes into a Litpax pack">
        <span className="st-word" aria-hidden="true">INSIDE</span>
        <svg className="st-links" ref={reg('links')} aria-hidden="true" />
        {CHIPS.map((cp, i) => (
          <div className="st-chip" key={cp.name}>
            <div className="in-w">
              <span className="st-disc"><i style={crop(cp.img)} /><em>0{i + 1}</em></span>
              <b>{cp.name}</b>
              <small>{cp.line}</small>
            </div>
          </div>
        ))}
      </div>

      {/* 2 · benefits */}
      <div className="st-layer st-bene" ref={reg('bene')}>
        <span className="st-word st-word-b" aria-hidden="true">WHY LITPAX</span>
        <div className="st-rows" ref={reg('rows')}>
          <p className="st-rk"><i />The Litpax promise</p>
          {ROWS.map((r, i) => (
            <div className="st-row" key={r.h}>
              <span className="st-thumb"><i style={crop(r.img)} /></span>
              <div><span className="st-num">0{i + 1}</span><h3>{r.h}</h3><p>{r.p}</p></div>
            </div>
          ))}
        </div>
      </div>

      {/* 3 · warm room with the wooden pedestal and the live 3D model */}
      <div className={`st-layer st-scene${SCENE_LOOK === 'shop' ? ' shop-on' : ''}`} ref={reg('scene')}>
        <div className="st-frame">
          {SCENE_LOOK === 'shop' ? (
            <div className="sh-bg" aria-hidden="true">
              <img className="sh-img sh-soft" src={SHOP} alt="" draggable="false" decoding="async" loading="lazy" />
              <img className="sh-img sh-sharp" src={SHOP} alt="" draggable="false" decoding="async" loading="lazy" />
              <div className="sh-light" />
              <div className="sh-halo" />
              <div className="sh-shade" />
            </div>
          ) : SCENE_LOOK === 'photo' ? (
            <div className="sp-bg" aria-hidden="true">
              {SCENE_PHOTOS.map((p, i) => <div key={p} className={`sp-img${model === i ? ' on' : ''}`} style={{ backgroundImage: `url("${p}")` }} />)}
              <div className="sp-shade" />
            </div>
          ) : (
            <div className="sf-bg" aria-hidden="true">
              <div className="sf-glow" />
              <svg className="sf-lines" viewBox="0 0 1440 900" preserveAspectRatio="none">
                {NODES.map((n, i) => {
                  const [x0, y0] = FLOW_FROM(n);
                  const mx = (x0 + n.x) / 2;
                  const d = `M${x0} ${y0} C${mx} ${y0} ${mx} ${n.y} ${n.x} ${n.y}`;
                  return (
                    <g key={i}>
                      <path d={d} className="sf-base" />
                      <path d={d} className="sf-run" style={{ animationDelay: `${-i * 0.45}s` }} />
                    </g>
                  );
                })}
              </svg>
              {NODES.map((n) => (
                <div key={n.t} className="sf-node" style={{ '--x': n.x, '--y': n.y }}>
                  <span className="sf-ring"><i style={{ backgroundImage: `url("${n.img}")` }} /></span>
                  <b>{n.t}</b>
                </div>
              ))}
            </div>
          )}
          {SCENE_LOOK !== 'shop' && <div className="sr-ped" aria-hidden="true"><i className="sr-ped-body" /><i className="sr-ped-top" /><i className="sr-ped-ring" /></div>}
          <div className="st-3d">
            <Battery3D look="room" active={model} fallback={HERO_LINEUP.front} alt={`Litpax ${MODELS[model].toLowerCase()}, 3D model — drag to rotate`} />
          </div>
        </div>
        <div className="st-cta" ref={reg('cta')}>
          <h2>BUILT IN SIRSA,<br /><span className="st-hl">{SCENE_LOOK === 'flow' ? 'POWERING EVERY ROAD.' : SCENE_LINES[model]}</span></h2>
          <a className="st-btn" href="#products">Explore batteries</a>
          <div className="st-switch" role="tablist" aria-label="Choose 3D model">
            {MODELS.map((m, i) => (
              <button key={m} type="button" role="tab" aria-selected={model === i} className={model === i ? 'on' : ''} onClick={() => setModel(i)}>{m}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="st-tray" ref={reg('tray')} aria-hidden="true" />
      <img className="st-jar" ref={reg('jar')} src={jarSrc || undefined} alt="Litpax 60V 32Ah lithium battery" draggable="false" />
      <div className="st-veil" ref={reg('veil')} aria-hidden="true" />
    </section>
  );
}
