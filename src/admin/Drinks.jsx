import { createPortal, flushSync } from 'react-dom';
import React, { useRef, useEffect, useLayoutEffect, useState, forwardRef, useImperativeHandle } from 'react';
import { Sym, fmt, kindOfItem, XL_EXTRA, blobOf, pub, groupsOf, gExtra, opExtra } from './ui.jsx';
import './drinks.css';

// Trang chủ (3 thẻ đồ uống) và màn chi tiết: bê nguyên từ app khách, kể cả hiệu ứng.
const RM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const T = (ms) => (RM ? Math.min(ms, 120) : ms);
const pad = (n) => String(n).padStart(2, '0');
const EASE_MORPH = 'cubic-bezier(.32,.72,0,1)';
const GLOW = 'rgba(255,255,255,.5)';
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

export const META = {
  // Camcha (matcha): không chọn size/nóng; chọn Sữa (Sữa tươi / Yến mạch) và Ngọt 100 / 50
  camcha: { name: 'Camcha', sweet: true, cafe: false, milk: true, plain: true, aspect: 632 / 872, spinH: 275, spinX: 280, cupLeft: 79.6, tag: 'MADE BY TRANG', stops: [[0, '#748d00']], edge: 0, photos:{card:'/camcha-card.webp', det:'/camcha-bg.webp', ratio:1000/1693, base:'transparent'},  card: 'url(/camcha-card.webp) center/cover no-repeat #3a3e0d', bg: 'url(/camcha-bg.webp) center/cover no-repeat #32350c' },
  bac: { name: 'Bạc', sweet: true, cafe: true, aspect: 512 / 901, rec: true, stops: [[0, '#e2e2e2'], [0.5739, '#d9d0b7']], edge: 0.35, card: 'linear-gradient(0deg,#d9d0b7 42.61%,#e2e2e2 100%)', bg: 'linear-gradient(0deg,#d9d0b7 42.61%,#e2e2e2 100%)' },
  den: { name: 'Đen', sweet: false, cafe: false, aspect: 512 / 792, stops: [[0, '#484848'], [0.5739, '#1e1e1e']], edge: 0.12, card: 'linear-gradient(0deg,#1e1e1e 42.61%,#484848 100%)', bg: 'linear-gradient(0deg,#1e1e1e 42.61%,#484848 100%)' },
  nau: { name: 'Nâu', sweet: true, cafe: false, aspect: 512 / 797, stops: [[0, '#fed9ae'], [0.574, '#ffc077']], edge: 0.35, card: 'linear-gradient(180deg,#fed9ae 0%,#ffc077 57.4%)', bg: 'linear-gradient(180deg,#fed3a1,#ffc077)' },
  // Cacao: món theo mùa (Noel), như app khách
  cacao: {
    name: 'Cacao', sweet: true, cafe: false, aspect: 741 / 996, spinH: 320, cupLeft: 64, rot: 16.7, xmas: true, stops: [[0, '#ac0b0b']], edge: 0,
    card: 'linear-gradient(0deg,rgba(172,11,11,0) 56.036%,rgba(172,11,11,.9) 93.103%),linear-gradient(-90deg,rgba(172,11,11,.8) 1.0549%,rgba(172,11,11,0) 13.984% 73.103%,rgba(172,11,11,.8) 94.586%),linear-gradient(180deg,rgba(172,11,11,0) 36.59%,rgba(172,11,11,.2) 71.138%,#8e0000 100.89%),url(/cacao-bg.webp) 100% 0/130.38% 130.41% no-repeat #ac0b0b',
    bg: 'radial-gradient(ellipse 50% 50% at 50% 50%,rgba(58,0,16,0) 60%,rgba(58,0,16,.264) 100%),linear-gradient(0deg,rgba(172,11,11,0) 73.09%,rgba(172,11,11,.72) 100%),linear-gradient(-90deg,rgba(172,11,11,0) 51.759%,rgba(172,11,11,.64) 67.335%,rgba(172,11,11,.8) 100%),linear-gradient(180deg,rgba(172,11,11,0) 36.59%,rgba(172,11,11,.64) 71.138%,rgba(172,11,11,.8) 100.89%),url(/cacao-bg.webp) 0 92.2%/107.15% 107.17% no-repeat #ac0b0b',
  },
};
// món trong menu → món đã thiết kế (tên khác 3 món này dùng kiểu Đen)
// Món chủ quán tự thêm: màu chữ sáng/tối cho thẻ và trang chi tiết
export const TONE = {
  light: { card: { '--t': '#fff', '--ib': 'rgba(255,255,255,.15)', '--ic': '#fff', '--pb': '#fff' },
    det: { '--fg': '#fff', '--title': '#fff', '--btn': 'rgba(255,255,255,.15)', '--chip': 'rgba(255,255,255,.15)', '--chipT': '#fff', '--xOn': '#000', '--valOn': '#000', '--bulge': 'rgba(255,255,255,.15)', '--round': 'rgba(0,0,0,.15)', '--price': '#000', '--priceT': '#fff', '--lblc': 'rgba(255,255,255,.8)', '--pm': '#fff', '--buy': '#fff', '--buyT': '#000' } },
  dark: { card: { '--t': '#000', '--ib': 'rgba(255,255,255,.3)', '--ic': '#000', '--pb': '#000' },
    det: { '--fg': '#000', '--title': '#000', '--btn': 'rgba(255,255,255,.3)', '--chip': 'rgba(255,255,255,.3)', '--chipT': '#000', '--xOn': '#000', '--valOn': '#000', '--bulge': 'rgba(255,255,255,.3)', '--round': 'rgba(0,0,0,.1)', '--price': '#fff', '--priceT': '#000', '--lblc': 'rgba(0,0,0,.8)', '--pm': '#000', '--buy': '#000', '--buyT': '#fff' } },
};
export const GRADS = [['#6b7a1e', '#2f3410'], ['#484848', '#1e1e1e'], ['#fed9ae', '#ffc077'], ['#e2e2e2', '#d9d0b7'], ['#c0392b', '#5a0f0f'], ['#2b5d8a', '#0f2236'], ['#f3a5b5', '#b4485e']];
// meta (giống META ở trên) dựng từ look của món: ảnh cốc, nền 2 màu hoặc ảnh dọc 1000×1700, chữ sáng/tối
export // món tự thêm: khung .cup lớn hơn ảnh (ảnh contain bên trong) nên đo/xoay theo chính ảnh, để cốc bay vào/ra thẻ khớp kích thước, không giật
const cupPivot = (card) => { const cup = card.querySelector('.cup'), im = 'custom' in card.dataset && cup && cup.querySelector('img'); if (im && im.offsetWidth) cup.style.transformOrigin = `${im.offsetLeft + im.offsetWidth / 2}px ${im.offsetTop + im.offsetHeight / 2}px`; return im && im.offsetWidth ? im : cup; };
const metaOf = (m) => {
  const L = m.look || {}, o = m.opts || {}, top = L.top || GRADS[0][0], bot = L.bottom || GRADS[0][1];
  const d = { name: m.name, custom: true, rot: 11.7, img: blobOf(L.cup), aspect: L.aspect || 2 / 3, spinH: Math.min(290, Math.round(175 / (L.aspect || 2 / 3))), spinX: 280, sweet: !!o.sweet, cafe: m.kind === 'bac', milk: !!o.milk, noSize: !o.size, noHot: !o.hot, tone: L.text === 'dark' ? 'dark' : 'light' };
  if (L.photo) { const ph = blobOf(L.photo), fb = L.base || bot; Object.assign(d, { stops: [[0, fb]], edge: 0, photos: { card: ph, det: ph, ratio: 1000 / 1700, base: 'transparent' }, card: `url(${ph}) center/cover no-repeat ${fb}`, bg: `url(${ph}) center/cover no-repeat ${fb}` }); }
  else Object.assign(d, { stops: [[0, top], [0.574, bot]], edge: 0.2, card: `linear-gradient(180deg,${top} 0%,${bot} 57.4%)`, bg: `linear-gradient(180deg,${top} 0%,${bot} 57.4%)` });
  return d;
};
// món trong menu → món đã thiết kế (tên khác các món này dùng kiểu Đen), hoặc món tự thêm có look riêng
export const drinkOf = (m) => {
  if (m.look && m.kind && !['den', 'nau', 'bac', 'cacao', 'camcha'].includes(m.kind)) return { m, id: m.kind, known: true, meta: metaOf(m) }; // 5 món gốc luôn giữ thẻ gốc
  const k = kindOfItem(m), base = META[k || 'den'], o = m.opts;
  // món có sẵn mà chủ quán đã bật/tắt lựa chọn
  const meta = o && k ? { ...base, ov: true, noSize: !o.size, noHot: !o.hot, sweet: !!o.sweet, milk: !!o.milk } : base;
  return { m, id: k || 'den', known: !!k, meta };
};
export const imgOf = (it) => it.meta.img || pub(`${it.id}.webp`);

const rootRect = () => document.querySelector('.a-device').getBoundingClientRect();
const untransformedRect = (el) => { const p = el.style.transform; el.style.transform = 'none'; const r = el.getBoundingClientRect(); el.style.transform = p; return r; };
// Tấm nền phóng lên / thu gọn. Món thường: tấm nền cỡ màn hình phóng ra từ thẻ.
// Món Giáng sinh (Cacao): chỉ MỘT tấm nền; ảnh nền trượt/co giãn từ khung cắt của thẻ sang khung cắt của trang chi tiết (transform),
// lớp phủ đỏ chuyển dần, còn khung cắt (clip-path) mở rộng ra toàn màn hình, nên không có ảnh thẻ mờ dần chồng lên.
const PH = /^(.*),(url\([^)]*\)) ([^/]+)\/([^ ]+ [^ ]+) no-repeat/;
const splitXmas = (str) => { const m = PH.exec(str); return { shade: m[1], photo: m[2], pos: m[3].trim().split(/\s+/).map((v) => parseFloat(v) / 100), size: m[4].split(' ').map((v) => parseFloat(v) / 100) }; };
function revealKF(r, s, rad0, rad1) {
  const c = (rad) => `inset(${r.top - s.top}px ${s.right - r.right}px ${s.bottom - r.bottom}px ${r.left - s.left}px round ${rad}px)`;
  return [{ clipPath: c(rad0) }, { clipPath: `inset(0px 0px 0px 0px round ${rad1}px)` }];
}
/* Camcha: ảnh thẻ và ảnh chi tiết là cùng một bức ảnh (ảnh thẻ chỉ sáng hơn). Làm như Cacao: khung lộ dần bằng clip-path,
   ảnh di chuyển giữa hai khung "cover" và luôn giữ đúng tỉ lệ, hai ảnh chồng khít nhau rồi chuyển dần, nên không méo, không đổi nền đột ngột */
function photoVeil(d, closing, cardR, sr, rad0, rad1){
  const P = d.photos, R = P.ratio;
  const cov = r => { const W = r.width + 4, H = r.height + 4; let w = W, h = w/R; if (h < H) { h = H; w = h*R; } return {l:r.left - sr.left + (r.width - w)/2, t:r.top - sr.top + (r.height - h)/2, w, h}; };   /* tràn 2px mỗi phía để mép không hở */
  const cb = cov(cardR), db = cov(sr);
  const tf = b => `translate(${b.l}px,${b.t}px) scale(${b.w/db.w})`;
  /* trạng thái đầu vẽ sẵn ngay khi gắn vào trang, để khung hình trước khi hiệu ứng chạy không bị lộ nền xanh cả màn hình */
  const clip0 = revealKF(cardR, sr, rad0, rad1)[closing ? 1 : 0].clipPath;
  return {
    html: `<div class="vclip" style="position:absolute;inset:0;background:${P.base};clip-path:${clip0};-webkit-clip-path:${clip0}"><div class="vph" style="position:absolute;left:0;top:0;width:${db.w}px;height:${db.h}px;transform-origin:0 0;transform:${tf(closing ? db : cb)}"><div style="position:absolute;inset:0;background:url(${P.det}) 0 0/100% 100% no-repeat"></div><div class="vpc" style="position:absolute;inset:0;background:url(${P.card}) 0 0/100% 100% no-repeat;opacity:${closing ? 0 : 1}"></div></div></div>`,
    play(veil, D){
      const o = {duration: closing ? D : D*0.9, easing:EASE_MORPH, fill:'both'}, rv = a => closing ? a.slice().reverse() : a;
      const clip = veil.querySelector('.vclip').animate(rv(revealKF(cardR, sr, rad0, rad1)), o);
      veil.querySelector('.vph').animate(rv([{transform:tf(cb)},{transform:tf(db)}]), o);
      veil.querySelector('.vpc').animate(rv([{opacity:1},{opacity:1, offset:.15},{opacity:0}]), {duration:o.duration, easing:'ease-in-out', fill:'both'});
      return clip;
    }
  };
}
function makeVeil(d, closing, cardR, sr, rad) {
  if (d.photos) return photoVeil(d, closing, cardR, sr, rad, 0);
  if (!d.xmas) {
    return {
      html: `<div style="position:absolute;inset:0;background:${d.card}"></div><div class="vb" style="position:absolute;inset:0;background:${d.bg};opacity:${closing ? 1 : 0}"></div>`,
      play(veil, D) {
        if (!closing) {
          const a = veil.animate(veilKF(cardR, sr, rad, 0), { duration: D * 0.9, easing: EASE_MORPH, fill: 'forwards' });
          veil.animate([{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 1 }], { duration: D * 0.9, easing: 'ease-out', fill: 'forwards' });
          veil.querySelector('.vb').animate([{ opacity: 0 }, { opacity: 1 }], { duration: D * 0.7, delay: D * 0.1, easing: 'ease-in-out', fill: 'forwards' });
          return a;
        }
        veil.querySelector('.vb').animate([{ opacity: 1 }, { opacity: 0 }], { duration: D * 0.7, easing: 'ease-in-out', fill: 'forwards' });
        const a = veil.animate(veilKF(cardR, sr, rad, 0).reverse(), { duration: D, easing: EASE_MORPH, fill: 'forwards' });
        veil.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: D, easing: 'ease-in', fill: 'forwards' });
        return a;
      },
    };
  }
  const C = splitXmas(d.card), B = splitXmas(d.bg);
  const box = (c, a, rel) => { const w = c.size[0] * a.width, h = c.size[1] * a.height; return { l: a.left - rel.left + (a.width - w) * c.pos[0], t: a.top - rel.top + (a.height - h) * c.pos[1], w, h }; };
  const cb = box(C, cardR, sr), db = box(B, sr, sr);
  const tf = (b) => `translate(${b.l}px,${b.t}px) scale(${b.w / db.w},${b.h / db.h})`;
  const cardT = `translate(${cardR.left - sr.left}px,${cardR.top - sr.top}px) scale(${cardR.width / sr.width},${cardR.height / sr.height})`;
  return {
    html: `<div class="vclip" style="position:absolute;inset:0;background:#ac0b0b"><div class="vph" style="position:absolute;left:0;top:0;width:${db.w}px;height:${db.h}px;transform-origin:0 0;transform:${tf(db)};background:${B.photo} 0 0/100% 100% no-repeat"></div><div class="vs1" style="position:absolute;inset:0;transform-origin:0 0;background:${C.shade};opacity:0"></div><div class="vs2" style="position:absolute;inset:0;background:${B.shade};opacity:1"></div></div>`,
    play(veil, D) {
      const o = { duration: closing ? D : D * 0.9, easing: EASE_MORPH, fill: 'both' }, rv = (a) => (closing ? a.slice().reverse() : a);
      const clip = veil.querySelector('.vclip').animate(rv(revealKF(cardR, sr, rad, 0)), o);
      veil.querySelector('.vph').animate(rv([{ transform: tf(cb) }, { transform: tf(db) }]), o);
      const s1 = veil.querySelector('.vs1'), s2 = veil.querySelector('.vs2'), oo = { duration: o.duration, easing: 'ease-in-out', fill: 'both' };
      s1.animate(rv([{ transform: cardT }, { transform: 'none' }]), o);
      s1.animate(rv([{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }]), oo);
      s2.animate(rv([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }]), oo);
      return clip;
    },
  };
}
function veilKF(r, s, rad0, rad1) {
  const sx = r.width / s.width, sy = r.height / s.height;
  return [{ transform: `translate(${r.left - s.left}px,${r.top - s.top}px) scale(${sx},${sy})`, borderRadius: `${rad0 / sx}px / ${rad0 / sy}px` },
    { transform: 'translate(0px,0px) scale(1,1)', borderRadius: `${rad1}px / ${rad1}px` }];
}
// WebKit không làm mờ nền phía sau thanh giá khi nó nằm ở lớp hiệu ứng, nên vẽ blur bằng tay:
// bản sao mờ của chiếc ly đang bay, cắt theo hình thanh giá và chạy khớp với ly thật
function pillGlass(pill, fly, glow, endScale) {
  const pb = pill.inner, k = pill.k, ox = parseFloat(pb.style.left), oy = parseFloat(pb.style.top);
  const bk = document.createElement('div');
  Object.assign(bk.style, { position: 'absolute', left: pb.style.left, top: pb.style.top, width: pb.style.width, height: pb.style.height, transform: `scale(${k})`, transformOrigin: '0 0', borderRadius: '32px', overflow: 'hidden', pointerEvents: 'none' });
  const ib = document.createElement('div'); Object.assign(ib.style, { position: 'absolute', left: '0px', top: '0px', width: '100%', height: '100%' });
  const fk = document.createElement('img'); fk.src = fly.src;
  Object.assign(fk.style, { position: 'absolute', left: '0px', top: '0px', width: fly.style.width, height: fly.style.height, transformOrigin: '0 0', willChange: 'transform', filter: `drop-shadow(0 0 22px ${glow}) blur(${(12 * k) / endScale}px)` });
  // lớp nền thẻ đặc dưới chiếc ly mờ, để ly nét bên dưới thanh giá bị che như khi blur nền thật
  const surf = pill.card.querySelector('.surf').cloneNode(true);
  Object.assign(surf.style, { position: 'absolute', inset: 'auto', left: (pill.r.left - ox) / k + 'px', top: (pill.r.top - oy) / k + 'px', width: pill.card.offsetWidth + 'px', height: pill.card.offsetHeight + 'px' });
  ib.appendChild(surf); ib.appendChild(fk); bk.appendChild(ib); pill.insertBefore(bk, pb);
  pb.style.backdropFilter = 'none'; pb.style.webkitBackdropFilter = 'none';
  return { bk, ib, fk, at: (t) => `scale(${1 / k}) translate(${-ox}px,${-oy}px) ${t}` };
}
function placeVeil(v, s) { Object.assign(v.style, { inset: 'auto', left: s.left + 'px', top: s.top + 'px', width: s.width + 'px', height: s.height + 'px', transformOrigin: '0 0', overflow: 'hidden', willChange: 'transform,opacity' }); }

const MID_W = 300, SIDE_W = 250; // thẻ giữa 300px, thẻ bên 250px (hình gốc 270px)
const N_SIDE = MID_W / 2 + 10 + SIDE_W / 2; // 10px khe

// ---------------- Trang chủ: 3 thẻ, kéo ngang, 3 chấm ----------------
export const DrinkHome = forwardRef(function DrinkHome({ items, count, unread, onCart, onBell, onOpen, sold, soldText, startId }, ref) {
  const N = items.length;
  const dflt = Math.max(0, items.findIndex((it) => it.meta.xmas)) || Math.min(1, Math.max(0, N - 1));
  const pick = startId ? items.findIndex((it) => it.id === startId) : -1;
  const START = pick >= 0 ? pick : dflt;   /* món chủ quán đặt ưu tiên, không có thì món theo mùa */   /* món theo mùa (Cacao) nằm giữa khi mở app */
  const openRef = useRef(onOpen); openRef.current = onOpen;
  const carRef = useRef(null), dotsRef = useRef(null), cards = useRef([]);
  const partsRef = useRef({});
  const [music, setMusic] = useState(() => { try { return localStorage.getItem('coong-music') !== '0'; } catch (e) { return true; } });
  const audioRef = useRef(null), musicRef = useRef(music);
  musicRef.current = music;
  /* nhạc nền Giáng sinh: chỉ phát được sau lần chạm đầu tiên, tạm dừng khi rời tab */
  useEffect(() => {
    const a = new Audio('/xmas.mp3'); a.loop = true; a.volume = 0.175; a.preload = 'none'; audioRef.current = a;
    const themed = () => document.documentElement.dataset.theme === 'xmas';
    const play = () => { if (musicRef.current && themed() && !document.hidden) a.play().catch(() => {}); };
    const onTheme = () => { if (themed()) play(); else a.pause(); };
    addEventListener('coong-theme', onTheme);
    // trình duyệt chỉ cho phát sau thao tác thật của người dùng (và thao tác đầu có thể trượt): thử lại ở mỗi thao tác cho tới khi phát được
    let started = false;
    const EV = ['pointerup', 'click', 'touchend', 'keydown'];
    const unlock = () => {
      if (started || !musicRef.current || !themed() || document.hidden) return;
      a.play().then(() => { started = true; EV.forEach((t) => removeEventListener(t, unlock, true)); }).catch(() => {});
    };
    EV.forEach((t) => addEventListener(t, unlock, true));
    unlock();
    const vis = () => (document.hidden ? a.pause() : play());
    document.addEventListener('visibilitychange', vis);
    return () => { EV.forEach((t) => removeEventListener(t, unlock, true)); removeEventListener('coong-theme', onTheme); document.removeEventListener('visibilitychange', vis); a.pause(); audioRef.current = null; };
  }, []);
  const toggleMusic = () => {
    const on = !music; setMusic(on);
    try { localStorage.setItem('coong-music', on ? '1' : '0'); } catch (e) {}
    const a = audioRef.current; if (a) { if (on) a.play().catch(() => {}); else a.pause(); }
  };
  const st = useRef({ pos: START, target: START, vel: 0, raf: 0, drag: null, busy: false });
  const wrap = (o) => { o = ((o % N) + N) % N; return o >= N / 2 ? o - N : o; };

  useEffect(() => {
    if (!N) return undefined;
    const s = st.current, car = carRef.current;
    if (!s.init) { s.init = true; s.pos = s.target = START; }
    if (s.pos > N - 1) s.pos = N - 1;
    const active = () => ((Math.round(s.pos) % N) + N) % N;
    const layout = () => {
      const t = performance.now() / 1000;
      cards.current.forEach((el, i) => {
        if (!el) return;
        const o = wrap(i - s.pos), a = Math.abs(o);
        const sc = (MID_W - (MID_W - SIDE_W) * Math.min(a, 1)) / 270, x = o * N_SIDE;
        el.style.transform = `translate(${x}px,0) scale(${sc})`;
        el.style.opacity = a > 1 ? Math.max(0, 1 - (a - 1) * 2.2) : 1;
        el.style.zIndex = 10 - Math.round(a * 3);
        const cup = el.querySelector('.cup');
        const bob = RM ? 0 : Math.sin(t * 1.6 + i) * 4 * (1 - Math.min(a, 1));
        cup.style.transform = `translate(${-o * 26}px,${bob}px) rotate(${(META[el.dataset.id]?.rot ?? 11.7) + o * 6}deg)`;
      });
      const ai = active();
      if (dotsRef.current) [...dotsRef.current.children].forEach((d, i) => d.classList.toggle('on', i === ai));
    };
    const settle = (to) => {
      s.target = to; cancelAnimationFrame(s.raf);
      const step = () => {
        s.vel = s.vel * 0.74 + (s.target - s.pos) * 0.085; s.pos += s.vel;
        if (Math.abs(s.target - s.pos) < 0.0008 && Math.abs(s.vel) < 0.0008) { s.pos = s.target; s.vel = 0; }
        layout();
        if (s.pos !== s.target || !RM) s.raf = requestAnimationFrame(step);
      };
      s.raf = requestAnimationFrame(step);
    };
    const idle = () => { cancelAnimationFrame(s.raf); const loop = () => { layout(); s.raf = requestAnimationFrame(loop); }; if (!RM) s.raf = requestAnimationFrame(loop); else layout(); };
    s.layout = layout; s.idle = idle; s.wrap = wrap;
    layout(); idle();

    const down = (e) => {
      if (s.busy) return;
      s.drag = { x: e.clientX, p: s.pos, lx: e.clientX, lt: performance.now(), v: 0, moved: false, card: e.target.closest('.card') };
      car.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      const d = s.drag; if (!d) return;
      const S = car.offsetWidth ? car.getBoundingClientRect().width / car.offsetWidth : 1; // khung co giãn: đổi px màn hình về px khung
      const dx = (e.clientX - d.x) / S;
      if (Math.abs(dx) > 6) d.moved = true;
      if (!d.moved) return;
      const now = performance.now();
      d.v = ((e.clientX - d.lx) / S) / Math.max(1, now - d.lt); d.lx = e.clientX; d.lt = now;
      cancelAnimationFrame(s.raf); s.vel = 0;
      s.pos = d.p - dx / N_SIDE; layout();
    };
    const end = () => {
      const d = s.drag; if (!d) return; s.drag = null;
      if (!d.moved) {
        if (!d.card) return idle();
        const i = +d.card.dataset.i, o = Math.round(wrap(i - s.pos));
        if (o === 0) return openRef.current(i);
        return settle(Math.round(s.pos) + o);
      }
      let to = Math.round(s.pos + -d.v * 0.9);
      to = Math.max(Math.round(d.p) - 1, Math.min(Math.round(d.p) + 1, to));
      settle(to);
    };
    const key = (e) => { if (e.key === 'ArrowRight') settle(Math.round(s.pos) + 1); if (e.key === 'ArrowLeft') settle(Math.round(s.pos) - 1); };
    car.addEventListener('pointerdown', down); car.addEventListener('pointermove', move);
    car.addEventListener('pointerup', end); car.addEventListener('pointercancel', end); car.addEventListener('keydown', key);
    return () => { cancelAnimationFrame(s.raf); car.removeEventListener('pointerdown', down); car.removeEventListener('pointermove', move); car.removeEventListener('pointerup', end); car.removeEventListener('pointercancel', end); car.removeEventListener('keydown', key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [N]);

  // tên món tự thêm quá dài: thu nhỏ chữ cho vừa một dòng (tối thiểu 20px)
  useLayoutEffect(() => {
    const fit = () => { const c = carRef.current; if (!c) return; c.querySelectorAll('.card[data-custom] .top h3').forEach((h) => { h.style.fontSize = ''; let z = 32; while (h.scrollWidth > h.clientWidth + 1 && z > 20) { z -= 1; h.style.fontSize = z + 'px'; } }); c.querySelectorAll('.card[data-custom]').forEach((cd) => { const im = cd.querySelector('.cup img'); if (im && !im.complete) im.addEventListener('load', () => cupPivot(cd), { once: true }); else cupPivot(cd); }); };
    fit(); if (document.fonts) document.fonts.ready.then(fit);
  });

  // điều khiển từ màn chi tiết: đo thẻ, thu/hiện lại phần còn lại của trang chủ
  useImperativeHandle(ref, () => ({
    freeze(i) {
      const s = st.current; cancelAnimationFrame(s.raf); s.pos = Math.round(s.pos); s.vel = 0; s.layout && s.layout(); s.busy = true;
      const card = cards.current[i], cup = card.querySelector('.cup');
      cup.style.transform = 'none'; const cupR = cupPivot(card).getBoundingClientRect(); cup.style.transform = `rotate(${META[card.dataset.id]?.rot ?? 11.7}deg)`;
      return { cardR: card.getBoundingClientRect(), cupR, pill: this.pill(i) };
    },
    cardRect(i) { const card = cards.current[i], cup = card.querySelector('.cup'); cup.style.transform = 'none'; const c = cupPivot(card).getBoundingClientRect(); cup.style.transform = `rotate(${META[card.dataset.id]?.rot ?? 11.7}deg)`; return { cardR: card.getBoundingClientRect(), cupR: c }; },
    tops(i) { return [...cards.current[i].querySelectorAll('.top, .ribbon')]; },
    // bản sao chữ, chip và nhãn trên thẻ (Cacao) để mờ dần mượt cùng tấm nền
    topClone(i) {
      const card = cards.current[i], r = card.getBoundingClientRect();
      const w = document.createElement('div'); w.className = 'card'; w.dataset.id = card.dataset.id;
      const k = r.width / (card.offsetWidth || r.width);
      Object.assign(w.style, { left: r.left + 'px', top: r.top + 'px', width: card.offsetWidth + 'px', height: card.offsetHeight + 'px', transform: `scale(${k})`, transformOrigin: '0 0', willChange: 'auto', pointerEvents: 'none', cursor: 'default', background: 'none', overflow: 'visible' });
      ['.top', '.ribbon'].forEach((q) => { const e = card.querySelector(q); if (e) { const c = e.cloneNode(true); c.style.opacity = ''; w.appendChild(c); } });
      return w;
    },
    pill(i) {
      const card = cards.current[i], r = card.getBoundingClientRect();
      // cùng cỡ, cùng tỉ lệ và cùng trạng thái (Hết hàng ẩn icon giỏ) với thanh giá thật, để hai lớp khớp nhau
      const w = document.createElement('div'); w.className = 'card' + (card.classList.contains('sold') ? ' sold' : ''); w.dataset.id = card.dataset.id; w.style.setProperty('--ptint', card.style.getPropertyValue('--ptint'));
      // lớp bọc rỗng (chỉ để có style .card): không cắt, không transform trên cha, để blur nền của thanh giá hoạt động
      Object.assign(w.style, { left: '0px', top: '0px', width: '0px', height: '0px', willChange: 'auto', pointerEvents: 'none', cursor: 'default' });
      const src = card.querySelector('.pricebar'), k = r.width / (card.offsetWidth || r.width);
      const pb = src.cloneNode(true);
      pb.style.visibility = ''; /* the real bar is hidden while the detail is open; the copy must show */
      Object.assign(pb.style, { left: r.left + src.offsetLeft * k + 'px', top: r.top + src.offsetTop * k + 'px', right: 'auto', bottom: 'auto', width: src.offsetWidth + 'px', height: src.offsetHeight + 'px', transform: `scale(${k})`, transformOrigin: '0 0' });
      w.appendChild(pb); w.inner = pb; w.k = k; w.r = r; w.card = card;
      return w;
    },
    // thanh giá thật chỉ hiện khi không còn bản sao đang bay phía trên (chỉ một lớp tại mọi thời điểm)
    hideCup(i, hide) { const c = cards.current[i]; if (c) { c.querySelector('.cup').style.visibility = hide ? 'hidden' : ''; c.querySelector('.pricebar').style.visibility = hide ? 'hidden' : ''; } },
    recede(i) {
      const s = st.current;
      const parts = [partsRef.current.logo, partsRef.current.bell, partsRef.current.cart, partsRef.current.dots];
      parts.forEach((el, k) => el && el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: k >= 3 ? 'translateY(30px)' : 'translateY(-24px)' }], { duration: T(320), delay: k * 25, easing: 'ease-in', fill: 'forwards' }));
      cards.current.forEach((c, k) => {
        if (!c) return;
        if (k === i) { c.querySelectorAll('.top').forEach((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(160), fill: 'forwards' })); return; }
        const o = Math.sign(wrap(k - s.pos)) || 1;
        c.animate([{ opacity: c.style.opacity, translate: '0 0' }, { opacity: 0, translate: `${o * 160}px 0` }], { duration: T(420), easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      });
    },
    restore(i, D) {
      const s = st.current;
      const parts = [partsRef.current.logo, partsRef.current.bell, partsRef.current.cart, partsRef.current.dots];
      parts.forEach((el) => el && el.getAnimations().forEach((a) => a.cancel()));
      cards.current.forEach((c) => { if (!c) return; c.getAnimations().forEach((a) => a.cancel()); c.querySelectorAll('.top,.pricebar').forEach((el) => el.getAnimations().forEach((a) => a.cancel())); });
      parts.forEach((el, k) => el && el.animate([{ opacity: 0, transform: k >= 3 ? 'translateY(30px)' : 'translateY(-24px)' }, { opacity: 1, transform: 'none' }], { duration: T(520), delay: D * 0.45 + k * 40, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
      cards.current.forEach((c, k) => {
        if (!c) return;
        if (k === i) { c.querySelectorAll('.ribbon').forEach((el) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T(400), delay: D * 0.7, easing: 'ease-out', fill: 'backwards' })); c.querySelectorAll('.top').forEach((el) => el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: T(400), delay: D * 0.7, easing: 'ease-out', fill: 'backwards' })); return; }
        const o = Math.sign(wrap(k - s.pos)) || 1;
        c.animate([{ opacity: 0, translate: `${o * 160}px 0` }, { opacity: c.style.opacity, translate: '0 0' }], { duration: T(620), delay: D * 0.35, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
      });
    },
    // vuốt đổi món ở trang chi tiết: các thẻ bên dưới trượt theo, để khi thu nhỏ lại vẫn khớp chỗ
    switchTo(from, to, dir, D, ease) {
      const s = st.current; cancelAnimationFrame(s.raf); s.vel = 0;
      const base = Math.round(s.pos); s.pos = s.target = base + Math.round(wrap(to - base)); s.layout && s.layout();
      const oc = cards.current[from], nc = cards.current[to]; if (!oc || !nc) return;
      oc.querySelector('.cup').style.visibility = ''; oc.querySelector('.pricebar').style.visibility = '';
      nc.querySelector('.cup').style.visibility = 'hidden'; nc.querySelector('.pricebar').style.visibility = 'hidden';
      const o = Math.sign(wrap(from - s.pos)) || -dir;
      nc.getAnimations().forEach((a) => a.cancel());
      nc.querySelectorAll('.top').forEach((el) => { el.getAnimations().forEach((a) => a.cancel()); el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(160), fill: 'forwards' }); });
      oc.querySelectorAll('.top').forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
      nc.animate([{ translate: `${-o * 160}px 0` }, { translate: '0 0' }], { duration: D, easing: ease });
      oc.getAnimations().forEach((a) => a.cancel());
      oc.animate([{ opacity: oc.style.opacity, translate: '0 0' }, { opacity: 0, translate: `${o * 160}px 0` }], { duration: D, easing: ease, fill: 'forwards' });
    },
    unfreeze() { const s = st.current; s.busy = false; if (carRef.current && s.idle) s.idle(); },
  }));

  return (
    <div className="dr dr-home">
      <i className="snowfx homesnow" aria-hidden="true" />
      <button className="dr-music" onClick={toggleMusic} aria-label="Bật/tắt nhạc nền" aria-pressed={music}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" /><path className="on" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /><path className="off" d="m16 9 5 6m0-6-5 6" /></svg></button>
      <div className="o-head">
        <span ref={(n) => { partsRef.current.logo = n; }}><span className="lgd"><Sym id="i-logo" size={133} /></span><img className="o-logo lgx" src="/logo.svg" alt="Coong" draggable="false" /></span>
        <span className="grow" />
        <button ref={(n) => { partsRef.current.cart = n; }} className="o-bag" onClick={onCart} aria-label="Giỏ hàng"><Sym id="i-bag" size={28} />{count > 0 && <span className="a-badge">{count}</span>}</button>
        <button ref={(n) => { partsRef.current.bell = n; }} className="o-bag" onClick={onBell} aria-label="Thông báo"><Sym id="i-bell" size={26} />{unread > 0 && <span className="a-badge">{unread}</span>}</button>
      </div>
      <div className="dr-mid">
        <div className="dr-car" ref={carRef} tabIndex={0}>
          {items.map((it, i) => {
            const d = it.meta, k = it.id, so = typeof sold === 'function' ? !!sold(it.m) : !!sold;
            return (
              <div key={it.m.id} className={`card${so ? ' sold' : ''}`} style={{ '--ptint': (d.stops && d.stops.length ? d.stops[d.stops.length - 1][1] : undefined), ...(d.custom ? TONE[d.tone].card : {}) }} data-custom={d.custom ? '' : undefined} data-id={k} data-i={i} role="button" aria-label={`Xem ${d.name}`} ref={(n) => { cards.current[i] = n; }}>
                {(d.xmas || d.plain || d.photos) ? <div className="surf" aria-hidden="true" style={{ background: d.card }} /> : <svg className="surf" viewBox="0 0 270 360" aria-hidden="true">
                  <defs>
                    <linearGradient id={`g-${k}-${i}`} x1="0" y1="0" x2="0" y2="1">{d.stops.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}</linearGradient>
                    <linearGradient id={`e-${k}-${i}`} x1="0" y1="0" x2="1" y2="0"><stop stopColor="#fff" /><stop offset=".5" stopColor="#fff" stopOpacity=".5" /><stop offset="1" stopColor="#fff" /></linearGradient>
                  </defs>
                  <rect width="270" height="360" rx="32" fill={`url(#g-${k}-${i})`} />
                  <rect x=".75" y=".75" width="268.5" height="358.5" rx="31.25" fill="none" stroke={`url(#e-${k}-${i})`} strokeOpacity={d.edge} strokeWidth="1.5" />
                </svg>}
                <div className="cup" style={k === 'bac' ? undefined : { left: (d.cupLeft ?? 135 - (245 * d.aspect) / 2).toFixed(1) + 'px' }}>
                  {it.known ? <img src={imgOf(it)} alt="" draggable="false" /> : <Sym id="i-cup" size={120} />}
                </div>
                <div className="top">
                  {d.tag
                    ? <><div className="row"><h3>{it.m.name || d.name}</h3><div className="ico"><span className="circ"><Sym id="i-snow" size={16} /></span></div></div><span className="rec">{d.tag}</span></>
                    : d.rec
                    ? <div className="row"><h3>{it.m.name || d.name}</h3><span className="rec"><Sym id="i-star" size={13} />RECOMMEND</span></div>
                    : <h3>{it.m.name || d.name}</h3>}
                  {!d.tag && <div className="ico"><span className="circ"><Sym id="i-snow" size={16} /></span>{!d.noHot && <span className="circ"><Sym id="i-flame" size={16} /></span>}</div>}
                </div>
                <div className="pricebar"><i className="glint" /><b>{so ? ((typeof soldText === 'function' ? soldText(it.m) : soldText) || 'Mai bán lại nha 😋') : fmt(it.m.price)}</b><span><Sym id="i-cardadd" size={28} /></span></div>
                {d.xmas && <img className="snowpile" src="/cacao-snow.svg" alt="" draggable="false" />}
                {d.xmas && <div className="ribbon"><img src="/cacao-ribbon-v2.webp" alt="" draggable="false" /><span className="rtxt">SEASONAL</span></div>}
              </div>
            );
          })}
        </div>
        <div className="dots" ref={(n) => { partsRef.current.dots = n; dotsRef.current = n; }}>{items.map((it) => <i key={it.m.id} />)}</div>
      </div>
    </div>
  );
});

// ---------------- Chi tiết món ----------------
const preT = (el) => {
  const a = el.dataset.a;
  return a === 'left' ? 'translateX(-36px)' : a === 'l' ? 'translateX(-70px)'
    : a === 'r' ? (el.classList.contains('bulge') ? 'scaleX(-1) translateX(-70px)' : 'translateX(70px)')
      : a === 'up' ? (el.dataset.k === 'price' ? 'translate(-50%,24px)' : 'translateY(24px)')
        : a === 'rise' ? 'translateY(90px)' : 'scale(.6)';
};
const restT = (el) => (el.classList.contains('bulge') && el.dataset.a === 'r' ? 'scaleX(-1)' : el.dataset.k === 'price' ? 'translateX(-50%)' : 'none');

export function DrinkDetail({ item, index, items, onIndex, home, count, onClose, onAdd, onBuy, onCart, soldOut }) {
  const d = item.meta, k = item.id, m = item.m;
  const glowC = d.custom || k === 'camcha' ? 'rgba(255,255,255,0)' : GLOW; // món tự thêm / Camcha: không phát sáng, cả lúc bay vào/ra chi tiết
  const extra = typeof m.upsize === 'number' ? m.upsize : XL_EXTRA;
  const root = useRef(null), stage = useRef(null), spin = useRef(null), fxRef = useRef(null), qtyBox = useRef(null), priceRef = useRef(null), cartBtn = useRef(null);
  const [o, setO] = useState({ upsize: 0, hot: 0, sweet: 0, cafe: 0, milk: 0 });
  const [qty, setQty] = useState(1);
  // tên lựa chọn khách vừa bấm, hiện giữa nút X và nút giỏ
  const [sel, setSel] = useState('');
  const qtyN = useRef(1), busy = useRef(true), adding = useRef(false);
  const groups = groupsOf(m);
  const unit = (d.milk && o.milk && typeof m.oatPrice === 'number' ? m.oatPrice : m.price) + (o.upsize ? extra : 0) + gExtra(groups, o) + opExtra(m.optPrice, o);
  const made = useRef([]);
  const idxRef = useRef(index); idxRef.current = index;
  const closeRef = useRef(null), switchRef = useRef(null), skipBump = useRef(false);
  const track = (n) => { made.current.push(n); return n; };

  // lớp hiệu ứng nằm ngoài khung nên cắt theo khung 390×700
  useLayoutEffect(() => {
    const clip = () => { const r = rootRect(); if (fxRef.current) fxRef.current.style.clipPath = `inset(${r.top}px ${innerWidth - r.right}px ${innerHeight - r.bottom}px ${r.left}px round ${parseFloat(getComputedStyle(document.querySelector(".a-device")).borderTopLeftRadius) || 0}px)`; };
    clip(); addEventListener('resize', clip); return () => removeEventListener('resize', clip);
  }, []);

  // tên món + option + ảnh nằm giữa hàng nút trên (X / giỏ) và hàng nút dưới (− / +)
  useLayoutEffect(() => {
    const st = stage.current, t = st.querySelector('.dtitle'), op = st.querySelector('.opts');
    op.classList.remove('scroll', 'end', 'down'); op.style.maxHeight = ''; op.scrollTop = 0;
    (() => {
      const st = stage.current, t = st.querySelector('.dtitle'), op = st.querySelector('.opts'), c = (76 + st.offsetHeight - 207) / 2;
      const tb = 46 + 19 + op.offsetHeight;
      if (d.tag) { const T = Math.round(c - 17 - 158.5 - 6); t.style.top = (T - 16) + 'px'; op.style.top = (T + 60 - 16) + 'px'; spin.current.style.top = Math.round(T + 39 + (310 - d.spinH) / 2) + 'px'; return; }   /* như app khách: khối tên + nhãn + option lên 16px, cốc xuống 20px */
      if (d.custom) { t.style.top = '96px'; op.style.top = '161px'; spin.current.style.top = Math.round(c - d.spinH / 2 + 20) + 'px'; return; }   /* món tự thêm: tên món cách nút X / giỏ 20px, không căn giữa */
      t.style.top = Math.round(c - tb / 2) + 'px'; op.style.top = Math.round(c - tb / 2 + 65) + 'px'; spin.current.style.top = Math.round(c - (d.spinH || 310) / 2) + 'px';
    })();
    // như app khách: cụm lựa chọn không chạm phần lượn của nút −/+ (đỉnh phần lượn = cao màn − 259px), quá dài thì cuộn, mờ dần ở mép
    // không vừa: đẩy tên món lên sát nút X / giỏ (cách 20px) trước, vẫn không vừa mới cuộn
    const room = () => st.offsetHeight - 259 + 25 - (parseFloat(op.style.top) || op.offsetTop);
    if (op.scrollHeight > room() + 1 || (parseFloat(t.style.top) || 96) < 96) { t.style.top = '96px'; op.style.top = '161px'; }
    const top = parseFloat(op.style.top) || op.offsetTop, lim = st.offsetHeight - 259 + 25 - top;
    if (op.scrollHeight <= lim + 1) return;
    op.style.maxHeight = lim + 'px'; op.classList.add('scroll');
    const sync = () => { const end = op.scrollTop + op.clientHeight >= op.scrollHeight - 4; op.classList.toggle('end', end); op.classList.toggle('down', op.scrollTop > 4); };
    sync(); op.addEventListener('scroll', sync, { passive: true });
    return () => op.removeEventListener('scroll', sync);
  }, [k, m.id, d.sweet, d.cafe, groups.length]);

  const parts = () => [...root.current.querySelectorAll('[data-a]')];
  const S = () => stage.current.getBoundingClientRect().width / 390;

  // mở: thẻ nở thành màn chi tiết, ly bay sang chỗ mới, các nút vào lần lượt
  useEffect(() => {
    let dead = false;
    (async () => {
      const info = home.freeze(index);
      const { cardR, cupR: from } = info; const pill = track(info.pill);
      const rootEl = root.current, fx = fxRef.current, sp = spin.current;
      rootEl.style.opacity = '0';
      const ps = parts();
      ps.forEach((el) => el.getAnimations().forEach((x) => x.cancel()));
      ps.forEach((el) => { el.style.opacity = 0; el.style.transform = preT(el); });
      const title = rootEl.querySelector('.dtitle'); title.style.opacity = 0;
      sp.style.opacity = 0;
      const to = untransformedRect(sp);
      const sr = rootRect(), Sc = S();
      const veil = track(document.createElement('div')); veil.className = 'veil';
      placeVeil(veil, sr); const vm = makeVeil(d, false, cardR, sr, 32 * Sc); veil.innerHTML = vm.html; fx.appendChild(veil);
      const fly = track(document.createElement('img')); fly.className = 'fly'; fly.src = item.known ? imgOf(item) : '';
      fly.style.width = to.width + 'px'; fly.style.height = to.height + 'px'; fly.style.filter = `drop-shadow(0 0 22px ${glowC})`;
      if (item.known) fx.appendChild(fly);
      const sx = from.width / to.width;
      const fromT = `translate(${from.left}px,${from.top}px) translate(${from.width / 2}px,${from.height / 2}px) rotate(${d.rot ?? 11.7}deg) translate(${-from.width / 2}px,${-from.height / 2}px) scale(${sx})`;
      const midT = `translate(${(from.left + to.left) / 2}px,${Math.min(from.top, to.top) - 30 * Sc}px) scale(${((sx + 1) / 2) * 1.04})`;
      const toT = `translate(${to.left}px,${to.top}px)`;
      const topC = d.xmas ? home.topClone(index) : null; if (topC) { fx.appendChild(topC); topC.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(300), easing: 'ease-out', fill: 'forwards' }); }
      fx.appendChild(pill); pill.inner.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(160), fill: 'forwards' });
      home.hideCup(index, true);
      await nextFrame(); if (dead) return;
      const D = T(760);
      const veilA = vm.play(veil, D);
      if (item.known) fly.animate([{ transform: fromT }, { transform: midT, offset: 0.45 }, { transform: toT }], { duration: D, easing: 'cubic-bezier(.5,0,.15,1)', fill: 'forwards' });
      home.recede(index);
      await veilA.finished; if (dead) return;
      rootEl.style.opacity = ''; veil.remove(); pill.remove(); if (topC) topC.remove();
      const order = ['back', 'cart', 'title', 'opts', 'l', 'r', 'qty', 'price', 'rise'];
      ps.forEach((el) => {
        const key = el.dataset.k || el.dataset.a;
        if (el.classList.contains('opt')) {
          const row = [...el.parentNode.children].indexOf(el);
          el.querySelectorAll('.chip').forEach((c, n) => c.animate([{ opacity: 0, transform: 'scale(.2)' }, { opacity: 1, transform: 'scale(1)' }], { duration: T(640), delay: T(190 + (row * 2 + n) * 100), easing: 'cubic-bezier(.34,1.75,.5,1)', fill: 'backwards' }));
          const lb = el.querySelector('label');
          if (lb) lb.animate([{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: T(420), delay: T(190 + row * 200), easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
          el.style.opacity = ''; el.style.transform = ''; return;
        }
        const kk = order.indexOf(key);
        el.animate([{ opacity: 0, transform: preT(el) }, { opacity: 1, transform: restT(el) }], { duration: T(560), delay: T(40 + (kk < 0 ? 8 : kk) * 45), easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
        el.style.opacity = ''; el.style.transform = '';
      });
      title.style.opacity = '';
      await new Promise((r) => setTimeout(r, Math.max(0, D - D * 0.9)));
      sp.style.opacity = ''; fly.remove();
      busy.current = false;
    })();
    return () => { dead = true; made.current.forEach((n) => n.remove()); made.current = []; home.hideCup(idxRef.current, false); home.unfreeze(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // đóng: ly và thẻ thu về chỗ cũ trên trang chủ
  const close = async () => {
    if (busy.current) return; busy.current = true;
    const rootEl = root.current, fx = fxRef.current, sp = spin.current, Sc = S();
    const from = untransformedRect(sp);
    const { cardR, cupR: to } = home.cardRect(index);
    const ps = parts().reverse();
    ps.forEach((el, kk) => el.animate([{ opacity: 1, transform: restT(el) }, { opacity: 0, transform: preT(el) }], { duration: T(260), delay: kk * 18, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }));
    const title = rootEl.querySelector('.dtitle'); title.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(200), fill: 'forwards' });
    const veil = document.createElement('div'); veil.className = 'veil';
    const sr = rootRect(); placeVeil(veil, sr); const vm = makeVeil(d, true, cardR, sr, 32 * Sc); veil.innerHTML = vm.html;
    const fly = document.createElement('img'); fly.className = 'fly'; fly.src = item.known ? imgOf(item) : '';
    fly.style.width = from.width + 'px'; fly.style.height = from.height + 'px'; fly.style.filter = `drop-shadow(0 0 22px ${glowC})`;
    const sx = to.width / from.width;
    const toT = `translate(${to.left}px,${to.top}px) translate(${to.width / 2}px,${to.height / 2}px) rotate(${d.rot ?? 11.7}deg) translate(${-to.width / 2}px,${-to.height / 2}px) scale(${sx})`;
    const fromT = `translate(${from.left}px,${from.top}px)`;
    await new Promise((r) => setTimeout(r, T(160)));
    const pill = home.pill(index);
    fx.appendChild(veil); if (item.known) fx.appendChild(fly); fx.appendChild(pill);
    // thanh giá trượt từ dưới lên chậm và mượt, giống các nút ở màn chi tiết
    // thanh giá hiện dần ngay tại vị trí của nó, lớp blur vẽ tay hiện dần cùng
    const slideO = { duration: T(520), delay: T(720) * 0.3, easing: 'ease-out', fill: 'backwards' };
    const slideKF = [{ opacity: 0 }, { opacity: 1 }];
    const glass = item.known ? pillGlass(pill, fly, glowC, sx) : null;
    const pillA = pill.inner.animate(slideKF, slideO);
    if (glass) glass.bk.animate(slideKF, slideO);
    sp.style.opacity = 0; rootEl.style.visibility = 'hidden';
    await nextFrame();
    const D = T(720);
    home.restore(index, D);
    // Cacao: tấm nền mờ dần ở cuối để lộ thẻ thật phía dưới, không đổi lớp đột ngột
    if (d.xmas || d.photos) veil.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: D, easing: 'linear', fill: 'forwards' });
    const veilA = vm.play(veil, D);
    const midT = `translate(${(from.left + to.left) / 2}px,${Math.min(from.top, to.top) - 24 * Sc}px) scale(${((sx + 1) / 2) * 1.04})`;
    if (item.known) fly.animate([{ transform: fromT }, { transform: midT, offset: 0.5 }, { transform: toT }], { duration: D, easing: 'cubic-bezier(.65,0,.25,1)', fill: 'forwards' });
    if (glass) glass.fk.animate([{ transform: glass.at(fromT) }, { transform: glass.at(midT), offset: 0.5 }, { transform: glass.at(toT) }], { duration: D, easing: 'cubic-bezier(.65,0,.25,1)', fill: 'forwards' });
    await veilA.finished;
    await pillA.finished.catch(() => {});
    home.hideCup(index, false); veil.remove(); fly.remove(); pill.remove();
    home.unfreeze(); onClose();
  };

  closeRef.current = close;

  // vuốt trái/phải: chỉ nền, tên món, option và ảnh món trượt sang món kế (0.8s); hai hàng nút đứng yên
  const STATIC = '.back,.cartbtn,.pm,.qty,.dprice,.dacts,.bulge,.dsel';
  const switchDrink = async (dir) => {
    const N = items.length; if (busy.current || adding.current || N < 2) return;
    busy.current = true;
    const rootEl = root.current, from = idxRef.current, to = ((from + dir) % N + N) % N;
    const still = () => { const g = rootEl.cloneNode(true); g.querySelectorAll(STATIC).forEach((el) => { el.style.visibility = 'hidden'; }); g.style.pointerEvents = 'none'; g.removeAttribute('aria-label'); return g; };
    const ghost = still();
    rootEl.getAnimations().forEach((a) => a.cancel());
    const D = T(800), ease = EASE_MORPH;
    home.switchTo(from, to, dir, D, ease);
    skipBump.current = true;
    flushSync(() => { setO({ upsize: 0, hot: 0, sweet: 0, cafe: 0, milk: 0 }); setSel(''); setQty(1); onIndex(to); });
    qtyN.current = 1; qtyBox.current.innerHTML = '<span>01</span>';
    const ghost2 = still();
    rootEl.parentNode.insertBefore(ghost, rootEl); rootEl.parentNode.insertBefore(ghost2, rootEl);
    const moving = [...rootEl.querySelectorAll('.dtitle,.opts,.spin,.bgphoto,.bgshade,.snowfx')];
    rootEl.style.background = 'transparent'; moving.forEach((el) => { el.style.visibility = 'hidden'; }); rootEl.classList.add('sw');
    ghost.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-dir * 100}%)` }], { duration: D, easing: ease, fill: 'forwards' });
    const a = ghost2.animate([{ transform: `translateX(${dir * 100}%)` }, { transform: 'translateX(0)' }], { duration: D, easing: ease, fill: 'forwards' });
    await a.finished.catch(() => {});
    rootEl.style.background = ''; moving.forEach((el) => { el.style.visibility = ''; }); rootEl.classList.remove('sw');
    ghost.remove(); ghost2.remove();
    busy.current = false;
  };
  switchRef.current = switchDrink;

  // số lượng: chữ số cũ trượt đi, số mới trượt vào; nhấn giữ để đếm liên tục
  const bump = (n) => {
    n = Math.max(1, Math.min(99, n)); if (n === qtyN.current) return;
    const dir = n > qtyN.current ? 1 : -1; qtyN.current = n; setQty(n);
    const box = qtyBox.current;
    while (box.children.length > 1) box.firstElementChild.remove();
    const old = box.firstElementChild, nu = document.createElement('span');
    old.getAnimations().forEach((x) => x.cancel());
    nu.textContent = pad(n); box.appendChild(nu);
    old.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: `translateY(${-dir * 40}px)`, opacity: 0 }], { duration: T(320), easing: 'cubic-bezier(.22,1,.36,1)' }).onfinish = () => old.remove();
    nu.animate([{ transform: `translateY(${dir * 40}px)`, opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], { duration: T(320), easing: 'cubic-bezier(.22,1,.36,1)' });
  };
  const hold = (dir) => {
    let t = 0, iv = 0, held = false;
    const stop = () => { clearTimeout(t); clearInterval(iv); };
    return {
      onPointerDown: () => { held = false; stop(); t = setTimeout(() => { held = true; bump(qtyN.current + dir); iv = setInterval(() => bump(qtyN.current + dir), 110); }, 380); },
      onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
      onContextMenu: (e) => e.preventDefault(),
      onClick: () => { if (held) { held = false; return; } bump(qtyN.current + dir); },
    };
  };
  const minus = useRef(null), plus = useRef(null);
  if (!minus.current) { minus.current = hold(-1); plus.current = hold(1); }

  // giá nảy nhẹ khi đổi
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } if (skipBump.current) { skipBump.current = false; return; } priceRef.current.animate([{ transform: 'translateX(-50%) scale(1.08)' }, { transform: 'translateX(-50%) scale(1)' }], { duration: T(260), easing: 'ease-out' }); }, [unit, qty]);

  const pick = (key, v, e) => {
    e.currentTarget.animate([{ transform: 'scale(.8)' }, { transform: 'scale(1)' }], { duration: T(380), easing: 'cubic-bezier(.34,1.56,.64,1)' });
    setO((x) => ({ ...x, [key]: v }));
    const t = e.currentTarget.textContent.trim();
    setSel(key === 'upsize' ? (v ? 'XL' : 'L') : key === 'hot' ? (v ? 'Nóng' : 'Lạnh') : key === 'sweet' ? `Ngọt ${t}` : key === 'cafe' ? `Cafe ${t}` : t);
  };
  const chip = (key, v, label, content, val, solo) => <button key={v} className={`chip${solo || (o[key] || 0) === v ? ' on' : ''}${val ? ' val' : ''}`} aria-label={label} aria-pressed={solo || (o[key] || 0) === v} onClick={(e) => (solo ? null : pick(key, v, e))}>{content}</button>;

  // vuốt xuống để quay lại
  useEffect(() => {
    const det = root.current; let sw = null;
    const down = (e) => { sw = e.target.closest('.dacts,.pm,.chip,button') ? null : { x: e.clientX, y: e.clientY, opts: !!e.target.closest('.opts.scroll') }; };
    const move = (e) => { if (!sw) return; const dy = e.clientY - sw.y, dx = e.clientX - sw.x; if (dy > 70 && dy > Math.abs(dx) * 1.4) { const o = sw.opts; sw = null; if (!o) closeRef.current(); } else if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) { sw = null; switchRef.current(dx < 0 ? 1 : -1); } };
    const up = () => { sw = null; };
    det.style.touchAction = 'none';
    det.addEventListener('pointerdown', down); det.addEventListener('pointermove', move); det.addEventListener('pointerup', up); det.addEventListener('pointercancel', up);
    return () => { det.removeEventListener('pointerdown', down); det.removeEventListener('pointermove', move); det.removeEventListener('pointerup', up); det.removeEventListener('pointercancel', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // thêm vào giỏ: ly bay vào nút giỏ hàng
  const add = async () => {
    if (busy.current || adding.current) return; adding.current = true;
    const sp = spin.current, fx = fxRef.current, Sc = S();
    const r = sp.getBoundingClientRect(), c = cartBtn.current.getBoundingClientRect();
    const ghost = document.createElement('div'); ghost.className = 'fly';
    Object.assign(ghost.style, { width: r.width + 'px', height: r.height + 'px', backgroundImage: sp.style.backgroundImage, backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center', filter: `drop-shadow(0 0 12px ${glowC})` });
    fx.appendChild(ghost);
    const s = (34 * Sc) / r.height;
    const ex = c.left + c.width / 2 - (r.width * s) / 2, ey = c.top + c.height / 2 - (r.height * s) / 2;
    const a = ghost.animate([
      { transform: `translate(${r.left}px,${r.top}px) scale(1)`, opacity: 1 },
      { transform: `translate(${(r.left + ex) / 2 + 20 * Sc}px,${Math.min(r.top, ey) - 50 * Sc}px) scale(${(1 + s) / 2}) rotate(-12deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${ex}px,${ey}px) scale(${s}) rotate(-20deg)`, opacity: 0.4 },
    ], { duration: T(820), easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
    sp.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0.35, transform: 'scale(.94)', offset: 0.3 }, { opacity: 1, transform: 'scale(1)' }], { duration: T(900), easing: 'ease-in-out' });
    await a.finished; ghost.remove();
    cartBtn.current.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(.95)' }, { transform: 'scale(1)' }], { duration: T(480), easing: 'ease-out' });
    onAdd({ o, qty: qtyN.current });
    adding.current = false;
  };

  const f = d;
  return (
    <>
    <div className="dr dr-detail" data-id={k} data-custom={d.custom ? '' : undefined} style={d.custom ? { ...TONE[d.tone].det, '--dbg': d.bg } : undefined} ref={root} aria-label="Chi tiết đồ uống">
      <i className="bgphoto" aria-hidden="true" /><i className="bgshade" aria-hidden="true" /><i className="snowfx" aria-hidden="true" />
      <div className="dr-stage" ref={stage} style={{ transform: 'translate(-50%,-50%)' }}>
        <div className="abs bulge l" data-a="l"><Sym id="i-bulge" size={84} /></div>
        <div className="abs bulge r" data-a="r"><Sym id="i-bulge" size={84} /></div>
        <button className="abs circ back" data-k="back" data-a="pop" onClick={close} aria-label="Đóng"><Sym id="i-close" size={28} /></button>
        <button className="abs circ cartbtn" data-k="cart" data-a="pop" ref={cartBtn} onClick={onCart} aria-label="Giỏ hàng"><Sym id="i-bag" size={28} /><span className={`badge${count > 0 ? ' on' : ''}`}>{count}</span></button>
        <div className="abs dsel" data-k="sel" aria-live="polite">{sel && <span key={sel}>{sel}</span>}</div>
        <h1 className="abs dtitle" data-k="title" data-a="left">{m.name || d.name}</h1>
        <div className="abs opts" data-k="opts">
          {d.tag && <div className="opt" data-a="left" data-k="tag"><span>{d.tag}</span></div>}
          {(f.custom || f.ov ? !f.noSize : !f.milk) && <div className="opt" data-a="left" data-k="upsize"><div>{chip('upsize', 0, 'Size L', <Sym id="i-sizeL" size={40} />)}{chip('upsize', 1, 'Size XL', <Sym id="i-sizeXL" size={40} />, true)}</div></div>}
          {(f.custom || f.ov ? !f.noHot : !f.milk) && <div className="opt" data-a="left" data-k="hot"><div>{chip('hot', 0, 'Lạnh', <Sym id="i-snow" size={22} />)}{chip('hot', 1, 'Nóng', <Sym id="i-flame" size={24} />, true)}</div></div>}
          {f.milk && <div className="opt" data-a="left" data-k="milk"><label>Sữa</label><div>{[['Sữa tươi', 0], ['Yến mạch', 1]].map(([t, v]) => <button key={v} data-v={v} className={`chip wide${(o.milk || 0) === v ? ' on' : ''}${v ? ' val' : ''}`} aria-pressed={(o.milk || 0) === v} onClick={(e) => pick('milk', v, e)}>{t}</button>)}</div></div>}
          {f.cafe && <div className="opt" data-a="left" data-k="cafe"><label>Cafe</label><div>{chip('cafe', 0, 'Cafe 100%', '100')}{chip('cafe', 50, 'Cafe 50%', '50', true)}</div></div>}
          {(f.custom || f.ov ? f.sweet : (f.sweet || k === 'den')) && <div className="opt" data-a="left" data-k="sweet"><label>Ngọt</label><div>{k === 'den' && !f.ov ? chip('sweet', 1, 'Ngọt 0%', '0', true, true) : <>{chip('sweet', 0, 'Ngọt 100%', '100')}{chip('sweet', 50, 'Ngọt 50%', '50', true)}{(k === 'bac' || f.custom || f.ov) && chip('sweet', 1, 'Ngọt 0%', '0', true)}</>}</div></div>}
          {groups.map((g, gi) => (
            <div className="opt" data-a="left" data-g={gi} key={'g' + gi}><label>{g.name}</label><div>{g.items.map((it, j) => { const on = ((o.g || [])[gi] || 0) === j; return <button key={j} className={`chip wide${on ? ' on' : ''}${j ? ' val' : ''}`} aria-pressed={on} aria-label={`${g.name} ${it.name}`} onClick={(e) => { e.currentTarget.animate([{ transform: 'scale(.8)' }, { transform: 'scale(1)' }], { duration: T(380), easing: 'cubic-bezier(.34,1.56,.64,1)' }); setO((x) => { const a = (x.g || []).slice(); a[gi] = j; return { ...x, g: a }; }); setSel(it.name); }}>{it.name}</button>; })}</div></div>
          ))}
        </div>
        <div className="abs spin" ref={spin} role="img" aria-label={d.name} style={{ transform: o.upsize ? 'scale(1.12)' : 'scale(1)', transformOrigin: '50% 100%', transition: 'transform .6s cubic-bezier(.34,1.8,.5,1)', backgroundImage: item.known ? `url(${d.detailImg ? pub(`${d.detailImg}.webp`) : imgOf(item)})` : 'none', height: d.spinH || 310, width: (d.spinH || 310) * d.aspect, left: (d.spinX ?? 261) - ((d.spinH || 310) * d.aspect) / 2 }} />
        <button className="abs circ pm minus" data-a="l" aria-label="Giảm" {...minus.current}><Sym id="i-minus" size={32} /></button>
        <button className="abs circ pm plus" data-a="r" aria-label="Tăng" {...plus.current}><Sym id="i-plus" size={32} /></button>
        <div className="abs qty" data-k="qty" data-a="up" ref={qtyBox} dangerouslySetInnerHTML={{ __html: '<span>01</span>' }} />
        <div className="abs dprice" data-k="price" data-a="up" ref={priceRef}>{fmt(unit * qty)}</div>
        <div className="abs dacts" data-k="rise" data-a="rise">
          <button className="dadd" onClick={add} aria-label="Thêm vào giỏ hàng"><Sym id="i-bagadd" size={28} /></button>
          <button className="dbuy" disabled={!!soldOut} onClick={() => { if (busy.current || adding.current || soldOut) return; onBuy({ o, qty: qtyN.current }); }}>Thanh toán ngay</button>
        </div>
      </div>
    </div>
    {createPortal(<div className="dr dr-fx" ref={fxRef} />, document.body)}
    </>
  );
}
