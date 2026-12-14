import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { auth } from '../firebase';
import { getSetup, getBranch, watchBranch, branchByPhone, createBranchPin, watchDevice, unlockDevice, lockDevice, watchShopOrders, lastOrderBefore, updateOrder, watchMenu, watchUsers, watchTransactions, watchShop, seedCacao, seedCamcha, saveMenuItem, migratePayDates, moveMenuImages } from '../db';
import './admin.css';
import { Sym, UIProvider, useUI, errText, stagger, orderCode, phoneText, setCustomMenu, clearKept } from './ui.jsx';
import OrderTab, { Notifs, claimGroups } from './OrderTab.jsx';
import HistoryTab, { tellCustomer } from './HistoryTab.jsx';
import WalletTab from './WalletTab.jsx';
import SettingsTab from './SettingsTab.jsx';
import Login from './Login.jsx';
import BranchWallet from './BranchWallet.jsx';
import { RESERVED_SLUGS } from './Branches.jsx';
import { LOGO_PATH } from './logo.js';

const FW = 390, FH = 700;

// Khung 390×700 co giãn vừa cửa sổ, giống app khách
function Device({ children }) {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const f = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&display=swap';
    document.head.appendChild(link);
    const prev = { title: document.title, bg: document.body.style.background, theme: document.body.className };
    document.title = 'Coong Admin';
    document.body.style.background = '#000';
    document.body.className = '';
    return () => { link.remove(); document.title = prev.title; document.body.style.background = prev.bg; document.body.className = prev.theme; };
  }, []);
  // điện thoại: lấp đầy màn hình, co theo chiều ngang và cao thêm nếu máy dài; cửa sổ lớn: khung 390×700 ở giữa
  let st = Math.min(size.w / FW, size.h / FH);
  if (size.w <= 500 && size.h / (size.w / FW) >= 660) st = size.w / FW;   // máy hơi ngắn: vẫn lấp kín chiều ngang, không hở viền 2 bên
  const fh = size.w <= 500 ? Math.min(Math.round(size.h / st), 900) : FH;
  const dev = Math.abs(size.w - FW * st) > 1 || Math.abs(size.h - fh * st) > 1;
  return (
    <div className={`a-root${dev ? ' a-dev' : ''}`} style={{ '--fh': fh + 'px' }}>
      <div className="a-device" style={{ width: FW * st, height: fh * st, left: Math.round((size.w - FW * st) / 2), top: Math.round((size.h - fh * st) / 2), transform: 'none' }}>{/* đặt vào pixel nguyên để mép không lẻ nửa pixel */}
        <div className="a-stage" style={{ transform: `scale(${st})` }}>{children}</div>
      </div>
    </div>
  );
}

// /admin/{slug}: trang riêng của đối tác ngoài (các đường dẫn như /admin/order, /admin/wallet vẫn là link của chủ quán)
const pathSlug = () => {
  if (!/^\/admin\//.test(window.location.pathname)) return '';
  const seg = window.location.pathname.replace(/^\/admin\/?/, '').split('/').filter(Boolean)[0] || '';
  return seg && !RESERVED_SLUGS.includes(seg) ? seg : '';
};

export default function AdminApp() {
  return <Device><UIProvider><Gate /></UIProvider></Device>;
}

// Màn chờ lúc mở app: ảnh nền và logo như splash app khách
function Splash({ out }) {
  return (
    <div className={`a-splash${out ? ' out' : ''}`} role="img" aria-label="Coong Admin">
      <><svg className="a-slogo lgd" viewBox="0 0 91.42 35.78"><path fill="currentColor" d={LOGO_PATH} /></svg><img className="a-slogo lgx" src="/logo.svg" alt="Coong" draggable="false" style={{ objectFit: 'contain' }} /></>
    </div>
  );
}

function Center({ children }) {
  return <div className="a-tab" style={{ justifyContent: 'center' }}>{children}</div>;
}

// /admin: đăng nhập bằng SĐT + PIN như app khách. SĐT của chủ quán (meta/setup.adminPhone) vào app quán;
// SĐT của đối tác (branchPhones/{SĐT}) vào app đối tác bằng mã b-{slug} riêng, nên trùng SĐT khách cũng được.
// /admin/{slug}: link cũ của đối tác, chỉ cần PIN.
const normPhone = (v) => { let d = (v || '').replace(/\D/g, ''); if (d.startsWith('84') && d.length === 11) d = '0' + d.slice(2); return d; };
function Gate() {
  const [stage, setStage] = useState('loading'); // loading | error | locked | ready
  const [errorText, setErrorText] = useState('');
  const [uid, setUid] = useState(null);
  const [shopPhone, setShopPhone] = useState(null); // SĐT chủ quán
  const [device, setDevice] = useState(undefined);
  const slug = useRef(pathSlug()).current;
  const [branch, setBranch] = useState(undefined); // undefined: đang đọc, null: không phải đối tác

  useEffect(() => {
    let cancelled = false;
    let unsubBranch = null;
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        signInAnonymously(auth).catch((e) => { setErrorText(e.code || e.message); setStage('error'); });
        return;
      }
      try {
        if (slug) {
          const b = await getBranch(slug);
          if (cancelled) return;
          if (!b) { setErrorText('Không tìm thấy đối tác'); return setStage('error'); }
          setBranch(b); setUid(user.uid); setShopPhone('');
          if (unsubBranch) unsubBranch();
          unsubBranch = watchBranch(slug, (nb) => { if (!cancelled && nb) setBranch(nb); });
          return;
        }
        setUid(user.uid); // đọc máy (watchDevice) song song với getSetup, không chờ nhau
        const setup = await getSetup();
        if (cancelled) return;
        if (!setup) { setErrorText('Quán chưa được thiết lập'); return setStage('error'); }
        setShopPhone(setup.adminPhone);
      } catch (e) { setErrorText(e.code || e.message); setStage('error'); }
    });
    return () => { cancelled = true; unsub(); if (unsubBranch) unsubBranch(); };
  }, []);

  useEffect(() => {
    if (!uid) return;
    return watchDevice(uid, setDevice, (e) => { setErrorText(e.code); setStage('error'); });
  }, [uid]);

  // /admin: máy đang mở bằng mã đối tác (b-{slug}) thì theo dõi đối tác đó
  const devPhone = device ? device.phone || '' : '';
  const [brFor, setBrFor] = useState(''); // mã đối tác mà branch đang giữ đã đọc xong (tránh nháy màn đăng nhập khi F5)
  useEffect(() => {
    if (slug) return;
    if (!devPhone.startsWith('b-')) { setBranch(null); return; }
    setBranch(undefined);
    const done = (b) => { setBranch(b || null); setBrFor(devPhone); };
    return watchBranch(devPhone.slice(2), done, () => done(null));
  }, [devPhone]);

  useEffect(() => {
    if (device === undefined || shopPhone === null) return;
    if (branch === undefined) return;
    // F5 trên máy đối tác: chờ đọc xong hồ sơ đối tác rồi mới quyết định, không nháy qua màn đăng nhập
    if (!slug && devPhone.startsWith('b-') && brFor !== devPhone) return;
    if (branch) {
      // đối tác chưa có PIN (mới tạo hoặc admin vừa đặt lại): khoá máy, đối tác tạo PIN mới
      const needPin = branch.pinSet === false;
      // máy mở khoá trước lần tạo PIN gần nhất thì dùng PIN cũ: bắt đăng nhập lại
      const stale = branch.pinAt && device && (device.createdAt || '') < branch.pinAt;
      return setStage(device && device.phone === branch.ownerPhone && !needPin && !stale ? 'ready' : 'locked');
    }
    setStage(device && shopPhone && device.phone === shopPhone ? 'ready' : 'locked');
  }, [device, shopPhone, branch, brFor]);

  // Bước 1 (chỉ ở /admin): SĐT → chủ quán hoặc đối tác. Trả về { phone (mã đăng nhập), title, branch }
  const findPhone = async (raw) => {
    const ph = normPhone(raw);
    if (ph.length < 9) throw new Error('Nhập số điện thoại');
    if (ph === shopPhone) return { phone: shopPhone, title: '' };
    const b = await branchByPhone(ph);
    if (!b) throw new Error('Số này chưa được cấp quyền quản lý');
    if (b.shop) return { phone: shopPhone, title: b.name || '' };
    return { phone: b.ownerPhone, title: b.name, branch: b };
  };
  // PIN được kiểm tra phía server bằng quy tắc Firestore (so với pins/{mã đăng nhập})
  const login = async (pin, who) => {
    if (device) await lockDevice(uid);
    const b = who ? who.branch : branch;
    if (b && b.pinSet === false) await createBranchPin(uid, b, pin);
    else await unlockDevice(uid, who ? who.phone : branch.ownerPhone, pin);
  };

  if (stage === 'loading') return <Splash />;
  if (stage === 'error') {
    return (
      <Center>
        <h1 className="a-title">Không kết nối được</h1>
        <p className="a-sub" style={{ marginBottom: 24 }}>Mã lỗi: {errorText}</p>
        <button className="a-btn" onClick={() => window.location.reload()}>Thử lại</button>
      </Center>
    );
  }
  if (stage === 'locked') {
    if (slug) return <Login onLogin={(pin) => login(pin)} title={branch.name} create={branch.pinSet === false} />;
    return <PhoneLogin onFind={findPhone} onLogin={login} />;
  }
  return <Shell adminPhone={branch ? branch.ownerPhone : shopPhone} branch={branch || null} onLogout={() => { clearKept(); try { sessionStorage.removeItem('coong-admin-tab'); } catch (e) {} return lockDevice(uid); }} />;
}

// /admin: nhập SĐT như app khách, rồi nhập (hoặc tạo lần đầu) mã PIN
function PhoneLogin({ onFind, onLogin }) {
  const [phone, setPhone] = useState('');
  const [who, setWho] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    // iOS chỉ bật bàn phím khi focus nằm ngay trong lượt bấm: giữ bàn phím bằng một ô ẩn, sang màn PIN thì ô PIN nhận focus rồi bỏ ô ẩn
    const keep = document.createElement('input');
    keep.type = 'tel'; keep.inputMode = 'numeric'; keep.setAttribute('aria-hidden', 'true'); keep.tabIndex = -1;
    keep.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;border:0;padding:0';
    document.body.appendChild(keep); keep.focus();
    const drop = () => setTimeout(() => keep.remove(), 600);
    try { setWho(await onFind(phone)); } catch (err) { setError(err.code ? `Lỗi: ${err.code}` : err.message); const f = document.querySelector('.a-phone input'); f && f.focus(); } finally { setBusy(false); drop(); }
  };
  if (who) {
    return <Login title={who.title} create={!!(who.branch && who.branch.pinSet === false)} onLogin={(pin) => onLogin(pin, who)} onBack={() => setWho(null)} />;
  }
  return (
    <div className="a-tab a-login">
      <div style={{ height: 64, display: 'flex', justifyContent: 'center', marginTop: -8 }}><span className="lgd"><Sym id="i-logo" size={153} /></span><img className="lgx" src="/logo.svg" alt="Coong" draggable="false" style={{ width: 157, height: 64, objectFit: 'contain' }} /></div>
      <form onSubmit={next} noValidate style={{ marginTop: 44, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ textAlign: 'center' }}>
          <h1 className="a-title">Admin</h1>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label className="a-field a-phone" style={{ boxShadow: error ? 'inset 0 0 0 1.5px var(--err)' : 'none' }}>
            <input type="tel" inputMode="numeric" placeholder="Số điện thoại" autoComplete="tel" maxLength={13} value={phone} aria-label="Số điện thoại" autoFocus
              onChange={(e) => { setPhone(e.target.value); setError(''); }} />
          </label>
          {error && <p className="a-err" style={{ textAlign: 'center' }}>{error}</p>}
        </div>
        <button type="submit" className="a-btn" disabled={busy}>{busy ? 'Đang kiểm tra...' : 'Tiếp tục'}</button>
      </form>
    </div>
  );
}

const TAB_SYM = { history: 'i-tab-orders', order: 'i-tab-menu', wallet: 'i-tab-wallet', settings: 'i-tab-gear' };
const NavIcon = ({ k }) => <Sym id={TAB_SYM[k]} size={32} />;

const NAV = [['history', 'Đơn hàng'], ['order', 'Menu'], ['wallet', 'Ví tiền'], ['settings', 'Cài đặt']];

export function Shell({ adminPhone, onLogout, branch: branch0 }) {
  const { toast } = useUI();
  // nhập PIN xong vào thẳng tab Đơn hàng; F5 thì quay lại đúng tab đang mở (nhớ trong sessionStorage)
  // F5 như app khách: vào tab Đơn hàng (trang chủ) trước, chạy xong hiệu ứng vào app rồi mới chuyển sang tab đang mở trước khi F5
  const keptTab = useRef((() => { try { const k = sessionStorage.getItem('coong-admin-tab'); return NAV.some((n) => n[0] === k) ? k : 'history'; } catch (e) { return 'history'; } })());
  const [tab, setTabState] = useState('history');
  useEffect(() => { if (keptTab.current !== 'history') return; try { sessionStorage.setItem('coong-admin-tab', tab); } catch (e) {} }, [tab]);
  const [leaving, setLeaving] = useState(null);
  const panes = useRef({});
  const anims = useRef([]);
  // đổi tab như app khách: tab cũ mờ và lệch đi, tab mới trượt vào, các khối trong tab hiện lần lượt.
  // Hiệu ứng chạy trong useLayoutEffect (trước khi vẽ) để không lộ một khung hình nào ở trạng thái cuối.
  const move = useRef(null);
  const setTab = (k) => {
    if (k === tab) return;
    const keys = NAV.map((n) => n[0]);
    move.current = { from: tab, to: k, dir: keys.indexOf(k) > keys.indexOf(tab) ? 1 : -1 };
    setLeaving(tab); setTabState(k);
  };
  useLayoutEffect(() => {
    const m = move.current;
    if (!m || m.to !== tab) return;
    move.current = null;
    anims.current.forEach((a) => a.cancel());
    const from = panes.current[m.from], to = panes.current[m.to];
    const list = [];
    const out = from && from.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-m.dir * 28}px)` }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
    if (out) list.push(out);
    if (to) {
      list.push(to.animate([{ opacity: 0, transform: `translateX(${m.dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 90, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
      list.push(...stagger(to, ':scope > .a-title, :scope > .w-head, .h-seg, .h-head, .h-card, .a-body > .a-card, .a-body > button, .a-foot', 140, 50));
    }
    anims.current = list;
    // tab cũ ẩn đi khi đã mờ hẳn; giữ fill forwards tới lúc ẩn để không chớp lại
    if (out) out.finished.then(() => setLeaving((l) => (l === m.from ? null : l))).catch(() => {});
  }, [tab]);
  useLayoutEffect(() => {
    // khi tab cũ đã ẩn thì bỏ hiệu ứng mờ của nó (lần sau hiện lại bình thường)
    Object.entries(panes.current).forEach(([k, el]) => {
      if (el && k !== tab && k !== leaving) el.getAnimations().forEach((a) => { if (a.effect && a.effect.target === el) a.cancel(); });
    });
  }, [leaving, tab]);

  // vào app (từ màn nhập PIN hoặc splash): tiêu đề trượt vào, thanh chuyển tab trồi lên, các thẻ đơn nảy lần lượt như trang chủ app khách
  const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const backTo = useRef(null); // mở đơn từ trang Trạng thái thanh toán: back lại về đó
  const [menu, setMenu] = useState([]);
  const [orders, setOrders] = useState(null);
  const [users, setUsersRaw] = useState(null); // null: chưa tải
  const setUsers = setUsersRaw;
  const [txs, setTxs] = useState([]);
  // Đơn của quán: chỉ tải từ `since` (ISO, rỗng = tất cả): 7 ngày gần nhất. Nút Xem thêm ở tab Đơn lùi thêm 7 ngày;
  // Thống kê theo tháng/năm, Tổng kết, Xuất file tự xin thêm phần cần.
  const [since, setSince] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() - 7).toISOString(); });
  const [loadedSince, setLoadedSince] = useState(null);
  const [olderOf, setOlderOf] = useState(null); // { since, at }: ngày của đơn mới nhất trước `since` (at null = không còn)
  const older = olderOf && olderOf.since === since ? olderOf.at : null; // kết quả cũ của `since` trước thì bỏ
  const need = useCallback((iso) => setSince((s) => (s === '' || (iso && iso >= s) ? s : iso)), []);
  // Xem thêm: tải tiếp khoảng 1 tháng tính từ đơn cũ gần nhất chưa tải (bỏ qua quãng không có đơn)
  const moreOld = useCallback(() => {
    if (!older) return;
    const d = new Date(older);
    need(new Date(d.getFullYear(), d.getMonth() - 1, d.getDate()).toISOString());
  }, [older, need]);

  const [shop, setShop] = useState({});
  // đối tác: hồ sơ đối tác theo thời gian thực (Hết hàng, tên)
  const [branch, setBranchLive] = useState(branch0);
  const got = useRef({ menu: false, shop: false, seeded: false });
  // thêm món Cacao vào menu thật một lần (khi đã tải xong menu và cấu hình quán)
  useEffect(() => {
    const g = got.current;
    if (branch || !g.menu || !g.shop || g.seeded || shop.cacaoSeeded) return;
    g.seeded = true;
    if (menu.some((m) => /ca ?cao/i.test(m.name || ''))) return;
    seedCacao().catch(() => { g.seeded = false; });
  }, [menu, shop]);
  // thêm món Camcha vào menu thật một lần, giống Cacao
  const camchaSeeding = useRef(false);
  useEffect(() => {
    const g = got.current;
    if (branch || !g.menu || !g.shop || camchaSeeding.current || shop.camchaSeeded) return;
    camchaSeeding.current = true;
    if (menu.some((m) => /cam ?cha|matcha/i.test(m.name || ''))) return;
    seedCamcha().catch(() => { camchaSeeding.current = false; });
  }, [menu, shop]);
  // Camcha đã thêm lúc còn một giá 29.000: đổi sang Sữa tươi 25.000 / Yến mạch 29.000 (một lần)
  const camchaFix = useRef(false);
  useEffect(() => {
    if (branch || camchaFix.current || !got.current.menu) return;
    const ex = menu.find((m) => /cam ?cha|matcha/i.test(m.name || ''));
    if (ex && ex.price === 29000 && typeof ex.oatPrice !== 'number') { camchaFix.current = true; saveMenuItem({ id: ex.id, price: 25000, oatPrice: 29000 }).catch(() => { camchaFix.current = false; }); }
  }, [menu]);
  // một lần: ảnh món cũ nằm thẳng trong menu → chuyển sang menuImg để khách không phải tải lại ảnh mỗi lần
  const imgMoved = useRef(false);
  useEffect(() => {
    if (branch || imgMoved.current || !got.current.menu) return;
    imgMoved.current = true;
    moveMenuImages().catch(() => { imgMoved.current = false; });
  }, [menu]);
  // một lần: đưa khoản thu của đơn đã xác nhận về ngày tạo đơn (khoản cũ ghi theo ngày xác nhận)
  const migrating = useRef(false);
  useEffect(() => {
    if (branch || since !== '' || migrating.current || !got.current.shop || shop.payDateMigrated || !orders || !orders.length || !txs.length) return;
    migrating.current = true;
    migratePayDates(orders, txs).then((n) => { if (n) toast(`Đã chuyển ${n} khoản thu về ngày tạo đơn`, true); }).catch(() => { migrating.current = false; });
  }, [orders, txs, shop, since]);
  const [track, setTrack] = useState(null); // { id, n }: mở chi tiết đơn vừa đặt
  const [payFocus, setPayFocus] = useState(null); // { phone, n }: mở trang Chưa thanh toán của một khách
  const [notif, setNotif] = useState(false); // trang Thông báo mở từ chuông ở các tab

  // chờ dữ liệu về xong (màn splash che bên trên) rồi mới chạy hiệu ứng, để không bị giật khi React vẽ lại nhiều lần
  const [late, setLate] = useState(false); // quá 4 giây vẫn chưa có dữ liệu: bỏ splash, không kẹt mãi
  useEffect(() => { const t = setTimeout(() => setLate(true), 4000); return () => clearTimeout(t); }, []);
  const ready = (orders !== null && users !== null) || late;
  const [veil, setVeil] = useState(true); // true: splash còn che
  const introDone = useRef(false);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setVeil(false), 520);
    return () => clearTimeout(t);
  }, [ready]);
  useEffect(() => {
    if (veil || keptTab.current === 'history') return;
    const t = setTimeout(() => { const k = keptTab.current; keptTab.current = 'history'; setTab(k); }, 700);
    return () => clearTimeout(t);
  }, [veil]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const pane = panes.current.history;
    if (!ready || introDone.current) return;
    introDone.current = true;
    if (!pane || reduce()) return;
    const E = 'cubic-bezier(.22,1,.36,1)', B = 'cubic-bezier(.34,1.56,.64,1)';
    const go = (el, kf, o) => el && el.animate(kf, { fill: 'backwards', easing: E, ...o });
    go(pane.querySelector('.h-head, .a-title'), [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 60 });
    go(pane.querySelector('.h-seg'), [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 140 });
    const nav = document.querySelector('.a-nav');
    go(nav, [{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: 200 });
    nav && nav.querySelectorAll('button').forEach((b, k) => go(b, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 260 + k * 50 }));
  }, [ready]);

  // App thêm vào màn hình chính cứ chạy bản cũ: mỗi lần mở lại app (hoặc quay lại từ nền) thì tìm bản mới và tải lại
  useEffect(() => {
    const meta = document.querySelector('meta[name=build]');
    const BUILD = meta ? meta.content : '';
    if (!BUILD || BUILD.startsWith('__')) return;
    const check = async () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      try {
        const t = await (await fetch('/admin.html?v=' + Date.now(), { cache: 'no-store' })).text();
        const m = t.match(/name="build" content="(\d+)"/);
        if (m && m[1] !== BUILD) window.location.reload();
      } catch (e) { /* mất mạng: thử lại lần sau */ }
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  useEffect(() => {
    const fail = (e) => toast(errText(e));
    const subs = branch0 ? [
      // đối tác: chỉ đơn có món của đối tác, không có sổ thu chi của quán
      watchMenu((m) => { got.current.menu = true; setCustomMenu(m); setMenu(m); }, fail),
      watchUsers(setUsers, fail),
      watchShop((s) => { got.current.shop = true; setShop(s); }, fail),
      watchBranch(branch0.slug, (b) => b && setBranchLive(b), fail),
    ] : [
      watchMenu((m) => { got.current.menu = true; setCustomMenu(m); setMenu(m); }, fail),
      watchUsers(setUsers, fail),
      watchTransactions(setTxs, fail),
      watchShop((s) => { got.current.shop = true; setShop(s); }, fail),
    ];
    return () => subs.forEach((u) => u && u());
  }, [toast]);

  // Đơn: chủ quán và đối tác đều chỉ tải đơn gần đây (đối tác lọc theo món của mình).
  // Truy vấn của đối tác cần chỉ mục ghép; chỉ mục chưa có (failed-precondition) thì quay về tải hết như trước.
  useEffect(() => {
    const slug = branch0 ? branch0.slug : undefined;
    const fail = (e) => { if (slug && since && e && e.code === 'failed-precondition') setSince(''); else toast(errText(e)); };
    const stop = watchShopOrders(since, (os) => { setOrders(os); setLoadedSince(since); }, fail, slug);
    let live = true;
    lastOrderBefore(since, slug).then((v) => live && setOlderOf({ since, at: v })).catch(() => live && setOlderOf({ since, at: null }));
    return () => { live = false; stop(); };
  }, [since, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  // Link từ Telegram: /admin/order/#1234, /admin/wallet, /admin/menu/bac, /admin/account (?pay=SĐT mở trang chưa thanh toán của khách)
  const deep = useRef(branch0 ? null : (() => {
    const seg = window.location.pathname.replace(/^\/(admin|quanly)/, '').split('/').filter(Boolean);
    return { a: seg[0] || '', b: seg[1] || '', h: decodeURIComponent(window.location.hash.slice(1)), pay: new URLSearchParams(window.location.search).get('pay'), ok: new URLSearchParams(window.location.search).get('xacnhan') === '1' };
  })());
  const [dive, setDive] = useState(null); // { kind, n }: mở món trong tab Menu
  useEffect(() => {
    const d = deep.current;
    if (!d || orders === null) return;
    deep.current = null;
    if (!d.a && !d.pay) return;
    window.history.replaceState(null, '', window.location.pathname.startsWith('/quanly') ? '/quanly' : '/admin');
    if (d.pay) { setPayFocus({ phone: d.pay, n: Date.now() }); setTab('wallet'); }
    else if (['order', 'orders', 'history'].includes(d.a)) {
      const o = d.h && orders.find((x) => orderCode(x) === `#${d.h}`);
      if (o) setTrack({ id: o.id, n: Date.now() });
      // Link "Xác nhận ngay" từ Telegram: chủ quán đã đăng nhập thì xác nhận luôn đơn đang chờ, như bấm nút Xác nhận
      if (o && d.ok) {
        if (o.status === 'pending') updateOrder(o.id, { status: 'brewing' }).then(() => { tellCustomer(o, { status: 'brewing' }); toast(`Đã xác nhận đơn ${orderCode(o)}`, true); }).catch((e) => toast(errText(e)));
        else toast(o.status === 'cancelled' ? `Đơn ${orderCode(o)} đã bị huỷ` : `Đơn ${orderCode(o)} đã được xác nhận trước đó`);
      }
      setTab('history');
    } else if (d.a === 'wallet') setTab('wallet');
    else if (d.a === 'menu') { setTab('order'); if (d.b) setDive({ kind: d.b, n: Date.now() }); }
    else if (['account', 'settings'].includes(d.a)) setTab('settings');
  }, [orders]);
  const openClaim = (phone) => { setNotif(false); setPayFocus({ phone, n: Date.now() }); setTab('wallet'); };
  // tên khách luôn theo hồ sơ hiện tại, không theo tên lúc đặt đơn
  // tên khách lấy theo tài khoản hiện tại; khách đã bị xoá thì hiện số điện thoại đặt hàng
  // Tách đơn theo chủ: đối tác chỉ giữ phần món của mình; admin chỉ giữ phần món của quán
  // (đối tác: lọc theo món của mình; chủ quán: bỏ mọi món đối tác dù đơn có ghi trường branches hay chưa).
  // Số tiền của đơn cũng chỉ tính phần đó, nên Ví tiền / khoản thu của mỗi bên tách riêng.
  const mineIds = useMemo(() => new Set(menu.filter((m) => (branch ? m.branch === branch.slug : !!m.branch)).map((m) => m.id)), [menu, branch]);
  const mineNames = useMemo(() => new Set(menu.filter((m) => (branch ? m.branch === branch.slug : !!m.branch)).map((m) => m.name)), [menu, branch]);
  const scoped = useMemo(() => {
    if (orders === null) return orders;
    const inSet = (x) => (x.menuId ? mineIds.has(x.menuId) : mineNames.has(x.name));
    return orders.map((o) => {
      // chủ quán: luôn tách theo món (không chỉ dựa vào o.branches) để đơn cũ / đơn ghi thiếu branches cũng không lọt món đối tác vào thu chi
      const amt = (xs) => xs.reduce((n, x) => n + (x.price || 0) * (x.quantity || 1), 0);
      const items = (o.items || []).filter((x) => (branch ? inSet(x) : !inSet(x)));
      // món của đối tác đã xoá (items[].branch) về quán: vẫn hiện đơn nhưng không ghi nhận doanh thu
      const dead = branch ? [] : items.filter((x) => x.branch);
      if (items.length === (o.items || []).length && !dead.length) return o;
      return { ...o, items, fullAmount: o.totalAmount, totalAmount: amt(items), ...(dead.length ? { revenueAmount: amt(items.filter((x) => !x.branch)) } : {}) };
    }).filter((o) => o.items.length);
  }, [orders, branch, mineIds, mineNames]);
  // Khoản thu tự tạo của đơn (transactions.orderId) ghi theo cả đơn lúc thanh toán: chủ quán chỉ giữ phần món của quán
  // (đơn chỉ có món đối tác thì bỏ khoản thu; đơn hỗn hợp thì chỉ tính phần món quán). Đơn chưa tải thì giữ nguyên.
  const shopTxs = useMemo(() => {
    if (branch || !orders || !scoped) return txs;
    const raw = new Map(orders.map((o) => [o.id, o]));
    const mine = new Map(scoped.map((o) => [o.id, o]));
    return txs.flatMap((t) => {
      if (!t.orderId || !raw.has(t.orderId)) return [t];
      const o = mine.get(t.orderId);
      if (!o) return [];
      if (o.fullAmount == null || t.type !== 'income') return [t];
      return [{ ...t, amount: typeof o.revenueAmount === 'number' ? o.revenueAmount : o.totalAmount }];
    });
  }, [txs, orders, scoped, branch]);
  const named = useMemo(() => (scoped || []).map((o) => {
    if (!users) return o;
    const u = users[o.customerPhone];
    if (!u) return { ...o, customerName: phoneText(o.customerPhone) || o.customerName };
    return u.name && u.name !== o.customerName ? { ...o, customerName: u.name } : o;
  }), [scoped, users]);
  const pending = branch ? 0 : named.filter((o) => o.status === 'pending').length;
  const claims = branch ? 0 : claimGroups(named).length;
  const data = { shop, menu, orders: named, users: users || {}, txs: shopTxs, loading: orders === null, unread: branch ? named.filter((o) => o.status === 'pending').length : pending + claims, onBell: () => setNotif(true), onPay: openClaim, branch,
    need, ordersFrom: loadedSince === since ? since : null, olderAt: older, older: !!older, moreOld, loadingOld: loadedSince !== since || !olderOf || olderOf.since !== since };

  return (
    <>
      {veil && <Splash out={ready} />}
      <div className="a-tab" ref={(e) => { panes.current.order = e; }} hidden={tab !== 'order' && leaving !== 'order'}><OrderTab {...data} dive={dive} onOpenOrder={(id) => { backTo.current = 'order'; setTrack({ id, n: Date.now() }); setTab('history'); }} onTrack={(id) => { setTrack({ id, n: Date.now() }); setTab('history'); }} /></div>
      <div className="a-tab" ref={(e) => { panes.current.history = e; }} hidden={tab !== 'history' && leaving !== 'history'}><HistoryTab {...data} track={track} onClose={() => { const t = backTo.current; backTo.current = null; if (t) { setTab(t); return true; } return false; }} onGoOrder={() => setTab('order')} /></div>
      <div className="a-tab" ref={(e) => { panes.current.wallet = e; }} hidden={tab !== 'wallet' && leaving !== 'wallet'}>{branch ? <BranchWallet {...data} branch={branch} active={tab === 'wallet'} onOpenOrder={(id) => { backTo.current = 'wallet'; setTrack({ id, n: Date.now() }); setTab('history'); }} /> : <WalletTab {...data} focus={payFocus} onOpenOrder={(id) => { backTo.current = 'wallet'; setTrack({ id, n: Date.now() }); setTab('history'); }} />}</div>
      <div className="a-tab" ref={(e) => { panes.current.settings = e; }} hidden={tab !== 'settings' && leaving !== 'settings'}><SettingsTab {...data} adminPhone={adminPhone} onLogout={onLogout} onTrack={(id) => { backTo.current = 'settings'; setTrack({ id, n: Date.now() }); setTab('history'); }} /></div>
      {notif && (
        <div className="a-tab a-over">
          <Notifs orders={data.orders} onPay={openClaim} onBack={() => setNotif(false)} onOpen={(id) => { setNotif(false); setTrack({ id, n: Date.now() }); setTab('history'); }} />
        </div>
      )}
      <nav className="a-nav" style={{ position: 'absolute', left: 24, right: 24, bottom: 0, margin: '0 0 24px' }}>
        {NAV.map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => { backTo.current = null; setTab(k); }} aria-label={label} title={label}>
            <NavIcon k={k} />
            {k === 'history' && (branch ? data.unread : pending) > 0 && <span key={branch ? data.unread : pending} className="a-badge pop">{branch ? data.unread : pending}</span>}
          </button>
        ))}
      </nav>
    </>
  );
}
