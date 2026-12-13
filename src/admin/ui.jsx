import React, { createContext, useContext, useState, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import { SYMS } from './symbols.js';
import '../coong/tet';

const PATHS = {
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  coffee: '<path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/>',
  list: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  sliders: '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
  calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  inn: '<path d="M17 7 7 17"/><path d="M17 17H7V7"/>',
  out: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
};

export const Icon = ({ n, size }) => (
  <svg width={size || 24} height={size || 24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: PATHS[n] }} />
);

// Biểu tượng của app khách (cốc, giỏ, đồng hồ cát...)
export const Sym = ({ id, size = 24 }) => {
  const sym = SYMS[id];
  const [, , w, h] = sym.vb.split(' ').map(Number);
  return <svg width={size} height={Math.round((size * h) / w)} viewBox={sym.vb} aria-hidden="true" dangerouslySetInnerHTML={{ __html: sym.html }} />;
};

// --- định dạng ---
export const fmt = (n) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const pad = (n) => String(n).padStart(2, '0');
// Mã đơn: số tăng dần (#1234); đơn cũ chưa có số thì lấy theo id
export const orderCode = (o) => (typeof o.no === 'number' ? `#${String(o.no).padStart(4, '0')}` : `#CG${o.id.slice(-4).toUpperCase()}`);
// Món nào có ảnh cốc riêng: khớp theo tên như app khách
export const kindOf = (name) => {
  const n = (name || '').toLowerCase();
  return n.includes('bạc') ? 'bac' : n.includes('đen') ? 'den' : n.includes('nâu') ? 'nau' : /ca ?cao/.test(n) ? 'cacao' : /cam ?cha|matcha/.test(n) ? 'camcha' : '';
};
// Món trong menu: ưu tiên kind lưu khi chủ quán đổi tên, không thì khớp theo tên
// nhóm lựa chọn chủ quán tự đặt trên món (menu/{id}.groups): o.g là chỉ số lựa chọn trong từng nhóm
export const groupsOf = (m) => (m && Array.isArray(m.groups) ? m.groups.filter((g) => g && g.name && Array.isArray(g.items) && g.items.length) : []);
export const gPick = (groups, o) => (groups || []).map((g, i) => g.items[((o && o.g) || [])[i] || 0] || g.items[0]);
export const gExtra = (groups, o) => gPick(groups, o).reduce((n, it) => n + ((it && it.price) || 0), 0);
export const gText = (groups, o) => gPick(groups, o).map((it) => it && it.name).filter(Boolean);
// giá cộng thêm của lựa chọn có sẵn (menu/{id}.optPrice): hot [Lạnh, Nóng], sweet [100, 50, 0]
export const opExtra = (p, o) => { if (!p || !o) return 0; const sw = o.sweet === 50 ? 1 : o.sweet === 1 ? 2 : 0;
  return (Number((p.hot || [])[o.hot ? 1 : 0]) || 0) + (Number((p.sweet || [])[sw]) || 0); };
export const kindOfItem = (m) => (m && m.kind) || kindOf(m && m.name);
// Món chủ quán tự thêm (Quản lý menu → Thêm món mới): menu/{id} có kind riêng, look (ảnh cốc, nền) và opts (size, nóng, ngọt, sữa).
// Ảnh lưu dạng data URL trong Firestore, đổi sang blob URL một lần cho gọn.
const blobs = new Map();
export const blobOf = (s) => {
  if (!s || !s.startsWith('data:')) return s || '';
  if (blobs.has(s)) return blobs.get(s);
  let u = s;
  try { const [h, b] = s.split(','), bin = atob(b), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); u = URL.createObjectURL(new Blob([a], { type: h.slice(5).split(';')[0] })); } catch (e) { /* giữ data URL */ }
  blobs.set(s, u); return u;
};
const CUSTOM = new Map();
const OPTS = new Map(); // món có sẵn mà chủ quán đã bật/tắt lựa chọn
export const setCustomMenu = (menu) => { CUSTOM.clear(); OPTS.clear(); (menu || []).forEach((m) => { const k = kindOfItem(m); if (m.look && k && !['den', 'nau', 'bac', 'cacao', 'camcha'].includes(k)) CUSTOM.set(k, { img: blobOf(m.look.cup), name: m.name, opts: m.opts || {} }); else if (m.opts && k && !m.branch) OPTS.set(k, m.opts); }); };
export const customOf = (kind) => CUSTOM.get(kind);
const KNOWN = ['den', 'nau', 'bac', 'cacao', 'camcha'];
// Đường dẫn file trong public/: bản build đổi sang /v/{mã}/tên (máy nhớ lâu, đổi ảnh thì mã đổi); chạy dev thì giữ /tên
export const pub = (n) => (window.__V && window.__V[n]) || '/' + n;
export const cupOf = (kind) => (CUSTOM.has(kind) ? CUSTOM.get(kind).img : KNOWN.includes(kind) ? pub(`${kind}.webp`) : '');
// tuỳ chọn của từng món: size, nóng/lạnh, ngọt, cafe, sữa
export const flagsOf = (kind) => {
  const c = CUSTOM.get(kind);
  if (c) return { custom: true, sweet: !!c.opts.sweet, cafe: kind === 'bac', milk: !!c.opts.milk, size: !!c.opts.size, hot: !!c.opts.hot };
  const o = OPTS.get(kind);
  if (o) return { ov: true, sweet: !!o.sweet, cafe: kind === 'bac', milk: !!o.milk, size: !!o.size, hot: !!o.hot };
  const milk = kind === 'camcha';
  return { sweet: kind === 'nau' || kind === 'bac' || kind === 'cacao' || kind === 'camcha', cafe: kind === 'bac', milk, size: !milk, hot: !milk };
};
export const timeOf = (rec) => (rec.createdAt ? new Date(rec.createdAt) : null);
export const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const dmy = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
export const phoneText = (p) => (p && p.length === 10 ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : p || '');
export const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'vi');
export const errText = (e) => (e && (e.code === 'permission-denied' ? 'Không có quyền thực hiện' : e.code || e.message)) || 'Lỗi';

export const PAY = { cash: 'Tiền mặt', bank: 'Chuyển khoản', debt: 'Ghi nợ', wallet: 'Ví tiền' };
export const XL_EXTRA = 5000;
export const payLabel = (o) => PAY[o.payMethod] || 'Ghi nợ';
export const STATUS = {
  pending: { label: 'Chờ xác nhận', cls: 'y', color: 'var(--yellow)' },
  brewing: { label: 'Đang chế', cls: 'b', color: 'var(--info)' },
  completed: { label: 'Hoàn thành', cls: 'g', color: 'var(--ok)' },
  cancelled: { label: 'Hủy', cls: 'r', color: 'var(--err)' },
};
// paid: chủ quán đã xác nhận tiền; awaiting: khách báo đã trả, chờ quán xác nhận
export const payState = (o) => (o.paid ? 'paid' : o.paymentStatus === 'awaiting' ? 'awaiting' : 'unpaid');
export const isLive = (o) => o.status !== 'cancelled';

// --- thông báo lỗi và hộp xác nhận ---
const UICtx = createContext(null);
export const useUI = () => useContext(UICtx);

export function UIProvider({ children }) {
  const [toast, setToast] = useState(null);
  const [dlg, setDlg] = useState(null);
  const timer = useRef(0), toastRef = useRef(null);
  // luôn cách thanh nút ở dưới (thanh tab hoặc thanh nút của trang) 8px để không che nút
  useLayoutEffect(() => {
    const el = toastRef.current, host = el && el.offsetParent;
    if (!host) return;
    const hr = host.getBoundingClientRect();
    let top = hr.bottom - 79;
    document.querySelectorAll('.a-foot,.a-nav').forEach((b) => {
      const e = b.classList.contains('a-foot') && b.firstElementChild ? b.firstElementChild : b;
      const q = e.getBoundingClientRect(), cs = getComputedStyle(e);
      if (!q.width || !q.height || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      if (q.left + q.width / 2 < hr.left || q.left + q.width / 2 > hr.right || q.top < hr.top + hr.height * 0.5 || q.top >= top) return;
      top = q.top;
    });
    el.style.bottom = `${Math.round(hr.bottom - top + 8)}px`;
  }, [toast]);
  const show = useCallback((msg, ok) => {
    setToast({ msg, ok, n: Date.now() });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 2400);
  }, []);
  const confirm = useCallback((o) => new Promise((resolve) => setDlg({ ...o, resolve })), []);
  const close = (v) => { dlg.resolve(v); setDlg(null); };
  return (
    <UICtx.Provider value={{ toast: show, confirm }}>
      {children}
      {toast && <div className="a-toast" role="alert" key={toast.n} ref={toastRef}><Sym id={toast.ok ? 'i-check' : 'i-warn'} size={22} /><span>{toast.msg}</span></div>}
      {dlg && (
        <div className="a-dim" onClick={() => close(false)}>
          <div className="a-dlg" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h3>{dlg.title}</h3>
            {dlg.msg && <p>{dlg.msg}</p>}
            <div className="acts">
              <button className="a-btn ghost" onClick={() => close(false)}>Thôi</button>
              <button className={`a-btn ${dlg.danger ? 'danger' : ''}`} onClick={() => close(true)}>{dlg.ok || 'Đồng ý'}</button>
            </div>
          </div>
        </div>
      )}
    </UICtx.Provider>
  );
}

// --- thành phần dùng chung ---
export const Btn = ({ kind = '', icon, children, ...p }) => (
  <button {...p} className={`a-btn ${kind} ${p.className || ''}`}>{icon && <Icon n={icon} />}{children}</button>
);

// scroll: các tab theo độ rộng chữ, vuốt ngang được; tab đang chọn tự cuộn vào giữa
export const Seg = ({ items, value, onChange, scroll }) => {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current && ref.current.querySelector('.on');
    if (scroll && el && el.scrollIntoView) { try { el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } catch { /* bỏ qua */ } }
  }, [value, scroll]);
  return (
    <div ref={ref} className={`a-seg ${scroll ? 'scroll' : ''}`} role="tablist">
      {items.map(([k, label]) => (
        <button key={k} className={k === value ? 'on' : ''} role="tab" aria-selected={k === value} onClick={() => onChange(k)}>{label}</button>
      ))}
    </div>
  );
};

export const Chip = ({ on, icon, tail, children, ...p }) => (
  <button {...p} className={`a-chip ${on ? 'on' : ''}`}>{icon && <Icon n={icon} />}{children}{tail && <Icon n="down" />}</button>
);

export const Toggle = ({ on, onChange, label }) => (
  <button className={`a-toggle ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={(e) => { e.stopPropagation(); onChange(!on); }}><i /></button>
);

// Trang con giống app khách: trượt vào từ phải, các khối hiện lần lượt; Quay lại thì trượt ra phải.
// Trang hiện ra ngay sau khi quay lại (trang cha) chỉ hiện nhẹ, không trượt lại từ phải.
let backAt = 0;
const SPRING = 'cubic-bezier(.34,1.4,.64,1)';
export const stagger = (root, sel, base = 120, step = 45) => {
  const seen = new Set();
  const els = [...root.querySelectorAll(sel)].filter((x) => !seen.has(x) && seen.add(x)).slice(0, 14);
  return els.map((r, k) => r.animate([{ opacity: 0, transform: 'translateY(16px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: base + k * step, easing: SPRING, fill: 'backwards' }));
};
export const Page = ({ title, sub, head, onBack, children, footer, className = '', closeIcon = false }) => {
  const ref = useRef(null);
  const leaving = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pop = Date.now() - backAt < 120;
    const an = pop
      ? [el.animate([{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' })]
      : [el.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.22,1,.36,1)' }),
        ...stagger(el, ':scope > [data-s], :scope > .a-title, :scope > .a-sub, .a-body > *, :scope > .a-foot')];
    // vuốt sang trái hoặc phải để quay lại (không tính khi chạm vào nút, ô nhập, thanh chọn)
    let sw = null;
    const dn = (e) => { sw = e.target.closest('button,input,textarea,.a-seg,.a-nav') ? null : { x: e.clientX, y: e.clientY }; };
    const mv = (e) => {
      if (!sw) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.4) { sw = null; backRef.current(); }
    };
    const up = () => { sw = null; };
    el.style.touchAction = 'pan-y';
    el.addEventListener('pointerdown', dn); el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => {
      an.forEach((a) => a.cancel());
      el.removeEventListener('pointerdown', dn); el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
    };
  }, []);
  const backRef = useRef(() => {});
  const back = () => {
    const el = ref.current;
    if (leaving.current) return;
    if (!el || !el.animate) return onBack();
    leaving.current = true;
    const a = el.animate([{ transform: 'none' }, { transform: 'translateX(100%)' }], { duration: 340, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
    a.finished.catch(() => {}).then(() => {
      backAt = Date.now(); onBack();
      // trang cha dùng lại cùng Page này (vd. Khôi phục → Sao lưu): bỏ hiệu ứng trượt ra, hiện lại thay vì để màn đen
      setTimeout(() => {
        if (ref.current !== el || !el.isConnected) return;
        a.cancel(); leaving.current = false;
        el.animate([{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
      }, 0);
    });
  };
  backRef.current = back;
  return (
    <div className={`a-page a-fx ${closeIcon ? 'a-xr ' : ''}${className}`} ref={ref}>
      <button className="a-back" onClick={back} aria-label="Quay lại"><Sym id={closeIcon ? "i-close" : "i-back"} size={28} /></button>
      {head}
      {title && <h1 className="a-title">{title}</h1>}
      {sub && <p className="a-sub">{sub}</p>}
      <div className="a-body">{children}</div>
      {footer && <div className="a-foot">{footer}</div>}
    </div>
  );
};

export const Empty = ({ icon, title, text }) => (
  <div className="a-empty">
    <div className="eico"><Icon n={icon} size={44} /></div>
    <h3>{title}</h3>
    {text && <p>{text}</p>}
  </div>
);

export const Field = ({ icon, error, ...p }) => (
  <label className={`a-field ${error ? 'err' : ''}`}>{icon && <Icon n={icon} />}<input {...p} /></label>
);

// Quán tạm nghỉ: bật Hết hàng hoặc ngoài giờ mở cửa (giống app khách). Trả về câu báo, rỗng là đang mở.
const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
// giờ đóng mở cửa (openAt, closeAt, days) của quán hoặc của một đối tác: mỗi bên theo giờ riêng của mình
const hoursClosed = (h, who) => {
  if (Array.isArray(h.days) && !h.days.includes(new Date().getDay())) return `Hôm nay ${who} nghỉ.`;
  const a = toMin(h.openAt), z = toMin(h.closeAt);
  if (a === null || z === null || a === z) return '';
  const d = new Date(), n = d.getHours() * 60 + d.getMinutes();
  const open = a < z ? n >= a && n < z : n >= a || n < z;
  return open ? '' : `${who[0].toUpperCase()}${who.slice(1)} đóng cửa, mở lúc ${h.openAt}.`;
};
export const shopClosed = (shop = {}) => (shop.soldOut ? 'Quán đang tạm hết hàng.' : hoursClosed(shop, 'quán'));
export const branchClosed = (b) => (!b ? '' : b.soldOut ? `${b.name || 'Đối tác'} đang tạm hết hàng.` : hoursClosed(b, b.name || 'đối tác'));

// Nút chuông thông báo ở đầu các tab
export const BellBtn = ({ n = 0, onClick }) => (
  <button className="a-bell" onClick={onClick} aria-label="Thông báo"><Sym id="i-bell" size={26} />{n > 0 && <span className="a-badge">{n}</span>}</button>
);

// Theme: cùng khoá lưu "coong-theme" với app khách. Thêm theme mới chỉ cần thêm một dòng vào THEMES và CSS theo html[data-theme=...]
export const THEMES = [
  { id: 'default', name: 'Mặc định', swatch: 'linear-gradient(180deg,#4a4a4a,#111)' },
  { id: 'xmas', name: 'Giáng sinh', swatch: 'radial-gradient(circle at 70% 25%,#ff5a6e,#ac0b0b 60%,#5a0000)' },
  { id: 'tet', name: 'Tết', swatch: 'radial-gradient(circle at 70% 25%,#ffd23f,#e03a1e 55%,#8a0f0f)' },
];
export const getTheme = () => {
  let id = 'xmas';
  try { id = localStorage.getItem('coong-theme') || 'xmas'; } catch (e) { /* bỏ qua */ }
  return THEMES.some((t) => t.id === id) ? id : 'xmas';
};
export const setTheme = (id) => {
  if (!THEMES.some((t) => t.id === id)) id = 'xmas';
  document.documentElement.dataset.theme = id;
  try { localStorage.setItem('coong-theme', id); } catch (e) { /* bỏ qua */ }
  window.dispatchEvent(new Event('coong-theme'));
};
if (typeof document !== 'undefined') document.documentElement.dataset.theme = getTheme();

// F5 giữ nguyên trang đang mở: state nhớ trong sessionStorage (đóng tab hoặc đăng xuất thì bỏ).
// pack(v) trả về giá trị cần lưu (hoặc null để không lưu).
const KEPT = 'coong-admin-keep-';
export const clearKept = () => { try { Object.keys(sessionStorage).filter((k) => k.startsWith(KEPT)).forEach((k) => sessionStorage.removeItem(k)); } catch (e) {} };
export const clearDrafts = (pre) => { try { Object.keys(sessionStorage).filter((k) => k.startsWith(KEPT + 'd-' + pre)).forEach((k) => sessionStorage.removeItem(k)); } catch (e) {} };
// drafts: giá trị đang nhập dở trong form; bỏ khi trang cha đổi sang trang khác (xem useKept, tham số draftPre)
export function useKept(key, init, pack = (v) => v, draftPre) {
  const [v, set] = useState(() => { try { const s = sessionStorage.getItem(KEPT + key); return s == null ? (typeof init === 'function' ? init() : init) : JSON.parse(s); } catch (e) { return typeof init === 'function' ? init() : init; } });
  const first = useRef(true);
  useEffect(() => {
    try { const p = pack(v); if (p == null) sessionStorage.removeItem(KEPT + key); else sessionStorage.setItem(KEPT + key, JSON.stringify(p)); } catch (e) {}
    if (draftPre && !first.current) clearDrafts(draftPre);
    first.current = false;
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, set];
}
export const useDraft = (kp, name, init) => useKept('d-' + kp + '-' + name, init);

// Danh sách dài: hiện 10 mục trước, kéo tới cuối thì tải thêm 10. Trả [mục đang hiện, phần tử mốc đặt ở cuối danh sách].
// `key` đổi (vd. đổi bộ lọc) thì quay lại 10 mục đầu. Tổng số liệu vẫn tính từ cả danh sách, không từ phần đang hiện.
// manual: không tự tải khi kéo tới cuối; trả thêm hàm hiện 10 mục tiếp để gắn vào nút Xem thêm
export function useMore(list, key, step = 10, manual = false) {
  const [n, setN] = useState(step);
  const ref = useRef(null);
  useEffect(() => { setN(step); }, [key, step]);
  const more = n < list.length;
  useEffect(() => {
    const el = ref.current;
    if (manual || !el || !more) return undefined;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setN((c) => c + step); }, { rootMargin: '240px' });
    io.observe(el);
    return () => io.disconnect();
  }, [n, more, step, manual]);
  if (manual) return [list.slice(0, n), more, () => setN((c) => c + step)];
  return [list.slice(0, n), more ? <div ref={ref} className="a-more" style={{ height: 1 }} aria-hidden="true" /> : null];
}
// Nút "Xem thêm" ở cuối danh sách đơn: tải thêm đơn cũ hơn (chữ vàng, không nền)
export const OlderBtn = React.forwardRef(({ busy, onClick }, ref) => (
  <button ref={ref} type="button" className="a-older" onClick={onClick} disabled={busy}>{busy ? 'Đang tải…' : 'Xem thêm'}</button>
));
