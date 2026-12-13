// Theme Tết: lồng đèn đỏ, hoa mai đào rơi (CSS) và bấm vào đâu thì cây quất phun quả ra từ đó.
// Chỉ chạy khi html[data-theme=tet]; đổi theme là tự gỡ. Dùng chung cho app khách và app quản lý.
const CSS = `
html[data-theme=tet] #home .homesnow::before,html[data-theme=tet] .dr-home .homesnow::before,html[data-theme=tet] #detail .snowfx::before,html[data-theme=tet] .dr-detail .snowfx::before{opacity:.9;background-image:radial-gradient(5px 4px at 30px 40px,#ffd23f,transparent),radial-gradient(4px 3px at 110px 150px,#ffb3c7,transparent),radial-gradient(5.5px 4.5px at 190px 80px,#ffd23f,transparent),radial-gradient(4.5px 3.5px at 270px 200px,#ff9bb5,transparent),radial-gradient(5px 4px at 340px 110px,#ffe27a,transparent)}
html[data-theme=tet] #home .homesnow::after,html[data-theme=tet] .dr-home .homesnow::after,html[data-theme=tet] #detail .snowfx::after,html[data-theme=tet] .dr-detail .snowfx::after{opacity:.7;background-image:radial-gradient(3.5px 3px at 60px 90px,#ffb3c7,transparent),radial-gradient(4px 3.4px at 150px 30px,#ffd23f,transparent),radial-gradient(3.4px 3px at 240px 170px,#ffe27a,transparent),radial-gradient(4px 3.4px at 320px 60px,#ff9bb5,transparent)}
.tet-lan{position:fixed;top:0;width:44px;height:78px;z-index:2147483000;pointer-events:none;transform-origin:50% 0;animation:tet-sway 3.6s ease-in-out infinite alternate}
.tet-lan.l{left:max(6px,calc(50% - 195px))}.tet-lan.r{right:max(6px,calc(50% - 195px));animation-delay:-1.8s}
.tet-lan i{position:absolute;left:50%;top:0;width:2px;height:16px;margin-left:-1px;background:#d4a017}
.tet-lan b{position:absolute;left:4px;right:4px;top:16px;height:44px;border-radius:50%;background:radial-gradient(ellipse at 38% 30%,#ff5a4a,#c8102e 60%,#7d0016);box-shadow:0 0 14px rgba(255,80,60,.55),inset 0 0 0 2px rgba(255,214,107,.35)}
.tet-lan b::before,.tet-lan b::after{content:"";position:absolute;left:30%;right:30%;height:6px;background:#d4a017;border-radius:2px}
.tet-lan b::before{top:-3px}.tet-lan b::after{bottom:-3px}
.tet-lan u{position:absolute;left:50%;top:62px;width:2px;height:14px;margin-left:-1px;background:#ffd23f;box-shadow:-3px 4px 0 #ffd23f,3px 4px 0 #ffd23f;text-decoration:none}
@keyframes tet-sway{from{transform:rotate(-6deg)}to{transform:rotate(6deg)}}
@media (prefers-reduced-motion:reduce){.tet-lan{animation:none}}
`;
let on = false, lans = null, cv = null, g = null, ps = [], raf = 0, style = null;

const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

function frame(now) {
  const dt = Math.min(40, now - (frame.t || now)); frame.t = now;
  g.clearRect(0, 0, cv.width, cv.height);
  const s = cv.width / innerWidth;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i]; p.life += dt;
    if (p.life > p.max) { ps.splice(i, 1); continue; }
    p.vx *= .992; p.vy += .16 * (dt / 16);
    p.x += p.vx * (dt / 16); p.y += p.vy * (dt / 16); p.a += p.va * (dt / 16);
    g.save(); g.globalAlpha = Math.min(1, (p.max - p.life) / 400);
    g.translate(p.x * s, p.y * s); g.rotate(p.a); g.scale(s, s);
    if (p.petal) { g.fillStyle = p.c; g.beginPath(); g.ellipse(0, 0, p.r, p.r * .6, 0, 0, 7); g.fill(); }
    else {
      g.fillStyle = '#f7931e'; g.beginPath(); g.arc(0, 0, p.r, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.arc(-p.r * .3, -p.r * .3, p.r * .32, 0, 7); g.fill();
      g.fillStyle = '#3f9b3a'; g.beginPath(); g.ellipse(0, -p.r, p.r * .5, p.r * .22, -.5, 0, 7); g.fill();
    }
    g.restore();
  }
  raf = ps.length ? requestAnimationFrame(frame) : (frame.t = 0, 0);
}

// bấm vào đâu, cây quất phun quả ra từ đó (kèm vài cánh mai)
function spray(x, y) {
  if (reduced() || !cv) return;
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI / 2 + rnd(-.9, .9), v = rnd(5, 10);
    ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, va: rnd(-.2, .2), a: 0, r: rnd(5, 8), life: 0, max: rnd(1100, 1800) });
  }
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + rnd(-1.2, 1.2), v = rnd(3, 7);
    ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, va: rnd(-.3, .3), a: 0, r: rnd(3, 5), life: 0, max: rnd(1200, 2000), petal: 1, c: Math.random() < .5 ? '#ffd23f' : '#ffb3c7' });
  }
  if (!raf) raf = requestAnimationFrame(frame);
}
const tap = (e) => { if (!e.target.closest || !e.target.closest('input,textarea,select')) spray(e.clientX, e.clientY); };
const fit = () => { if (!cv) return; const d = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * d; cv.height = innerHeight * d; };

function start() {
  if (on) return; on = true;
  style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  lans = document.createElement('div'); lans.setAttribute('aria-hidden', 'true');
  lans.innerHTML = '<div class="tet-lan l"><i></i><b></b><u></u></div><div class="tet-lan r"><i></i><b></b><u></u></div>';
  document.body.appendChild(lans);
  cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483001';
  document.body.appendChild(cv); g = cv.getContext('2d'); fit();
  addEventListener('resize', fit); addEventListener('pointerdown', tap, true);
}
function stop() {
  if (!on) return; on = false;
  removeEventListener('resize', fit); removeEventListener('pointerdown', tap, true);
  cancelAnimationFrame(raf); raf = 0; ps = [];
  [style, lans, cv].forEach((n) => n && n.remove()); style = lans = cv = g = null;
}
const sync = () => (document.documentElement.dataset.theme === 'tet' ? start() : stop());

export function initTet() {
  if (typeof document === 'undefined' || initTet.done) return; initTet.done = true;
  const go = () => { sync(); addEventListener('coong-theme', sync); };
  document.body ? go() : addEventListener('DOMContentLoaded', go);
}
initTet();
