import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { auth } from '../firebase';
import { getSetup, getBranch, watchBranch, branchByPhone, createBranchPin, watchBranchOrders, watchDevice, unlockDevice, lockDevice, watchOrders, updateOrder, watchMenu, watchUsers, watchTransactions, watchShop, seedCacao, seedCamcha, saveMenuItem, migratePayDates } from '../db';
import './admin.css';
import { Sym, UIProvider, useUI, errText, stagger, orderCode, phoneText } from './ui.jsx';
import OrderTab, { Notifs, claimGroups } from './OrderTab.jsx';
import HistoryTab, { tellCustomer } from './HistoryTab.jsx';
import WalletTab from './WalletTab.jsx';
import SettingsTab from './SettingsTab.jsx';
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
      <div className="a-device" style={{ width: FW * st, height: fh * st }}>
        <div className="a-stage" style={{ transform: `scale(${st})` }}>{children}</div>
      </div>
    </div>
  );
}

// /admin/{slug}: trang riêng của chủ chi nhánh ngoài (các đường dẫn như /admin/order, /admin/wallet vẫn là link của chủ quán)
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
// SĐT của chi nhánh (branchPhones/{SĐT}) vào app chi nhánh bằng mã b-{slug} riêng, nên trùng SĐT khách cũng được.
// /admin/{slug}: link cũ của chi nhánh, chỉ cần PIN.
const normPhone = (v) => { let d = (v || '').replace(/\D/g, ''); if (d.startsWith('84') && d.length === 11) d = '0' + d.slice(2); return d; };
function Gate() {
  const [stage, setStage] = useState('loading'); // loading | error | locked | ready
  const [errorText, setErrorText] = useState('');
  const [uid, setUid] = useState(null);
  const [shopPhone, setShopPhone] = useState(null); // SĐT chủ quán
  const [device, setDevice] = useState(undefined);
  const slug = useRef(pathSlug()).current;
  const [branch, setBranch] = useState(undefined); // undefined: đang đọc, null: không phải chi nhánh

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
          if (!b) { setErrorText('Không tìm thấy chi nhánh'); return setStage('error'); }
          setBranch(b); setUid(user.uid); setShopPhone('');
          unsubBranch = watchBranch(slug, (nb) => { if (!cancelled && nb) setBranch(nb); });
          return;
        }
        const setup = await getSetup();
        if (cancelled) return;
        if (!setup) { setErrorText('Quán chưa được thiết lập'); return setStage('error'); }
        setUid(user.uid);
        setShopPhone(setup.adminPhone);
      } catch (e) { setErrorText(e.code || e.message); setStage('error'); }
    });
    return () => { cancelled = true; unsub(); if (unsubBranch) unsubBranch(); };
  }, []);

  useEffect(() => {
    if (!uid) return;
    return watchDevice(uid, setDevice, (e) => { setErrorText(e.code); setStage('error'); });
  }, [uid]);

  // /admin: máy đang mở bằng mã chi nhánh (b-{slug}) thì theo dõi chi nhánh đó
  const devPhone = device ? device.phone || '' : '';
  useEffect(() => {
    if (slug) return;
    if (!devPhone.startsWith('b-')) { setBranch(null); return; }
    setBranch(undefined);
    return watchBranch(devPhone.slice(2), (b) => setBranch(b || null), () => setBranch(null));
  }, [devPhone]);

  useEffect(() => {
    if (device === undefined || shopPhone === null) return;
    if (branch === undefined) return;
    if (branch) {
      // chi nhánh chưa có PIN (mới tạo hoặc admin vừa đặt lại): khoá máy, chủ chi nhánh tạo PIN mới
      const needPin = branch.pinSet === false;
      // máy mở khoá trước lần tạo PIN gần nhất thì dùng PIN cũ: bắt đăng nhập lại
      const stale = branch.pinAt && device && (device.createdAt || '') < branch.pinAt;
      return setStage(device && device.phone === branch.ownerPhone && !needPin && !stale ? 'ready' : 'locked');
    }
    setStage(device && shopPhone && device.phone === shopPhone ? 'ready' : 'locked');
  }, [device, shopPhone, branch]);

  // Bước 1 (chỉ ở /admin): SĐT → chủ quán hoặc chi nhánh. Trả về { phone (mã đăng nhập), title, branch }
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
  return <Shell adminPhone={branch ? branch.ownerPhone : shopPhone} branch={branch || null} onLogout={() => lockDevice(uid)} />;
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
    try { setWho(await onFind(phone)); } catch (err) { setError(err.code ? `Lỗi: ${err.code}` : err.message); } finally { setBusy(false); }
  };
  if (who) {
    return <Login title={who.title} create={!!(who.branch && who.branch.pinSet === false)} onLogin={(pin) => onLogin(pin, who)} onBack={() => setWho(null)} />;
  }
  return (
    <div className="a-tab a-login">
      <div style={{ height: 64, display: 'flex', justifyContent: 'center', marginTop: -8 }}><span className="lgd"><Sym id="i-logo" size={153} /></span><img className="lgx" src="/logo.svg" alt="Coong" draggable="false" style={{ width: 157, height: 64, objectFit: 'contain' }} /></div>
      <form onSubmit={next} noValidate style={{ marginTop: 44, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ textAlign: 'center' }}>
          <h1 className="a-title">Can’t sleep?</h1>
          <p className="a-sub">Let’s get a sip</p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label className="a-field" style={{ boxShadow: error ? 'inset 0 0 0 1.5px var(--err)' : 'none' }}>
            <input type="tel" inputMode="numeric" placeholder="Số điện thoại" autoComplete="tel" maxLength={13} value={phone} aria-label="Số điện thoại" autoFocus
              onChange={(e) => { setPhone(e.target.value); setError(''); }} style={{ flex: 1, minWidth: 0, background: 'none', border: 0, outline: 0, font: 'inherit', color: 'inherit', padding: 0 }} />
          </label>
          {error && <p className="a-err" style={{ textAlign: 'center' }}>{error}</p>}
        </div>
        <button type="submit" className="a-btn" disabled={busy}>{busy ? 'Đang kiểm tra...' : 'Tiếp tục'}</button>
      </form>
    </div>
  );
}

function Login({ onLogin, title, create, onBack }) {
  const [pin, setPin] = useState('');
  const [first, setFirst] = useState(''); // tạo PIN: lần nhập đầu, chờ nhập lại
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [errN, setErrN] = useState(0);

  // đủ 4 số thì vào luôn, không cần nút
  const submit = async (value) => {
    if (busy) return;
    if (create && !first) { setFirst(value); setPin(''); return; }
    if (create && value !== first) { setError('Hai lần nhập không khớp, tạo lại nhé'); setFirst(''); setPin(''); setErrN((n) => n + 1); return; }
    setBusy(true);
    try { await onLogin(value); } catch (err) {
      setError(err.code === 'permission-denied' ? (create ? 'Không tạo được PIN, tải lại trang thử nhé' : 'Mã PIN không đúng!') : `Lỗi: ${err.code || err.message}`);
      setPin(''); setFirst(''); setBusy(false); setErrN((n) => n + 1);
      setTimeout(() => { const el = document.getElementById('a-pin'); el && el.focus(); }, 0);
    }
  };
  const change = (e) => {
    const v = e.target.value.replace(/\D/g, '').slice(0, 4);
    setPin(v); setError('');
    if (v.length === 4) submit(v);
  };

  return (
    <div className="a-tab a-login">
      {onBack && <button className="a-back" onClick={onBack} aria-label="Quay lại" style={{ position: 'absolute', top: 24, left: 24 }}><Sym id="i-back" size={24} /></button>}
      <div style={{ height: 64, display: 'flex', justifyContent: 'center', marginTop: -8 }}><span className="lgd"><Sym id="i-logo" size={153} /></span><img className="lgx" src="/logo.svg" alt="Coong" draggable="false" style={{ width: 157, height: 64, objectFit: 'contain' }} /></div>
      <div style={{ marginTop: 44, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ textAlign: 'center' }}>
          <h1 className="a-title">{title ? `Chào ${title}` : 'Chào Coong'}</h1>
          <p className="a-sub">{create ? (first ? 'Nhập lại mã PIN' : 'Tạo mã PIN để đăng nhập') : 'Nhập mã PIN nào!'}</p>
        </div>
        <div key={errN} className={errN ? 'a-shake' : ''} style={{ display: 'flex', gap: 8, position: 'relative' }} onClick={() => document.getElementById('a-pin').focus()}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="a-field" style={{ flex: 1, justifyContent: 'center', padding: 0, fontSize: 24, fontWeight: 700, boxShadow: error ? 'inset 0 0 0 1.5px var(--err)' : i === Math.min(pin.length, 3) ? 'inset 0 0 0 1.5px #fff' : 'none' }}>
              {pin[i] ? '•' : ''}
            </div>
          ))}
          <input
            id="a-pin" autoFocus type="tel" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} aria-label="Mã PIN" disabled={busy}
            onChange={change}
            style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', cursor: 'pointer' }}
          />
        </div>
        {error && <p className="a-err" style={{ textAlign: 'center', marginTop: -8 }}>{error}</p>}
      </div>
    </div>
  );
}

const TAB_SYM = { history: 'i-tab-orders', order: 'i-tab-menu', wallet: 'i-tab-wallet', settings: 'i-tab-gear' };
const NavIcon = ({ k }) => <Sym id={TAB_SYM[k]} size={32} />;

const NAV = [['history', 'Đơn hàng'], ['order', 'Menu'], ['wallet', 'Ví tiền'], ['settings', 'Cài đặt']];

export function Shell({ adminPhone, onLogout, branch: branch0 }) {
  const { toast } = useUI();
  const [tab, setTabState] = useState('history'); // nhập PIN xong vào thẳng tab Đơn hàng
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

  const [shop, setShop] = useState({});
  // chủ chi nhánh: hồ sơ chi nhánh theo thời gian thực (Hết hàng, tên)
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
  // Camcha đã thêm lúc còn một giá 29.000: đổi sang Thanh trùng 25.000 / Yến mạch 29.000 (một lần)
  const camchaFix = useRef(false);
  useEffect(() => {
    if (branch || camchaFix.current || !got.current.menu) return;
    const ex = menu.find((m) => /cam ?cha|matcha/i.test(m.name || ''));
    if (ex && ex.price === 29000 && typeof ex.oatPrice !== 'number') { camchaFix.current = true; saveMenuItem({ id: ex.id, price: 25000, oatPrice: 29000 }).catch(() => { camchaFix.current = false; }); }
  }, [menu]);
  // một lần: đưa khoản thu của đơn đã xác nhận về ngày tạo đơn (khoản cũ ghi theo ngày xác nhận)
  const migrating = useRef(false);
  useEffect(() => {
    if (branch || migrating.current || !got.current.shop || shop.payDateMigrated || !orders || !orders.length || !txs.length) return;
    migrating.current = true;
    migratePayDates(orders, txs).then((n) => { if (n) toast(`Đã chuyển ${n} khoản thu về ngày tạo đơn`, true); }).catch(() => { migrating.current = false; });
  }, [orders, txs, shop]);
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
      // chủ chi nhánh: chỉ đơn có món của chi nhánh, không có sổ thu chi của quán
      watchMenu((m) => { got.current.menu = true; setMenu(m); }, fail),
      watchBranchOrders(branch0.slug, setOrders, fail),
      watchUsers(setUsers, fail),
      watchShop((s) => { got.current.shop = true; setShop(s); }, fail),
      watchBranch(branch0.slug, (b) => b && setBranchLive(b), fail),
    ] : [
      watchMenu((m) => { got.current.menu = true; setMenu(m); }, fail),
      watchOrders(null, true, setOrders, fail),
      watchUsers(setUsers, fail),
      watchTransactions(setTxs, fail),
      watchShop((s) => { got.current.shop = true; setShop(s); }, fail),
    ];
    return () => subs.forEach((u) => u && u());
  }, [toast]);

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
  // Tách đơn theo chủ: chi nhánh chỉ giữ phần món của mình; admin chỉ giữ phần món của quán
  // (đơn có món chi nhánh mang trường branches; đơn cũ không có trường này là của quán, giữ nguyên).
  // Số tiền của đơn cũng chỉ tính phần đó, nên Ví tiền / khoản thu của mỗi bên tách riêng.
  const mineIds = useMemo(() => new Set(menu.filter((m) => (branch ? m.branch === branch.slug : !!m.branch)).map((m) => m.id)), [menu, branch]);
  const mineNames = useMemo(() => new Set(menu.filter((m) => (branch ? m.branch === branch.slug : !!m.branch)).map((m) => m.name)), [menu, branch]);
  const scoped = useMemo(() => {
    if (orders === null) return orders;
    const inSet = (x) => (x.menuId ? mineIds.has(x.menuId) : mineNames.has(x.name));
    return orders.map((o) => {
      if (!branch && !(o.branches && o.branches.length)) return o;
      const items = (o.items || []).filter((x) => (branch ? inSet(x) : !inSet(x)));
      if (items.length === (o.items || []).length) return o;
      return { ...o, items, fullAmount: o.totalAmount, totalAmount: items.reduce((n, x) => n + (x.price || 0) * (x.quantity || 1), 0) };
    }).filter((o) => o.items.length);
  }, [orders, branch, mineIds, mineNames]);
  const named = useMemo(() => (scoped || []).map((o) => {
    if (!users) return o;
    const u = users[o.customerPhone];
    if (!u) return { ...o, customerName: phoneText(o.customerPhone) || o.customerName };
    return u.name && u.name !== o.customerName ? { ...o, customerName: u.name } : o;
  }), [scoped, users]);
  const pending = branch ? 0 : named.filter((o) => o.status === 'pending').length;
  const claims = branch ? 0 : claimGroups(named).length;
  const data = { shop, menu, orders: named, users: users || {}, txs, loading: orders === null, unread: branch ? named.filter((o) => o.status === 'pending').length : pending + claims, onBell: branch ? () => setTab('history') : () => setNotif(true), onPay: openClaim, branch };

  return (
    <>
      {veil && <Splash out={ready} />}
      <div className="a-tab" ref={(e) => { panes.current.order = e; }} hidden={tab !== 'order' && leaving !== 'order'}><OrderTab {...data} dive={dive} onTrack={(id) => { setTrack({ id, n: Date.now() }); setTab('history'); }} /></div>
      <div className="a-tab" ref={(e) => { panes.current.history = e; }} hidden={tab !== 'history' && leaving !== 'history'}><HistoryTab {...data} track={track} onClose={() => { const t = backTo.current; backTo.current = null; if (t) { setTab(t); return true; } return false; }} onGoOrder={() => setTab('order')} /></div>
      <div className="a-tab" ref={(e) => { panes.current.wallet = e; }} hidden={tab !== 'wallet' && leaving !== 'wallet'}>{branch ? <BranchWallet {...data} branch={branch} onOpenOrder={(id) => { backTo.current = 'wallet'; setTrack({ id, n: Date.now() }); setTab('history'); }} /> : <WalletTab {...data} focus={payFocus} onOpenOrder={(id) => { backTo.current = 'wallet'; setTrack({ id, n: Date.now() }); setTab('history'); }} />}</div>
      <div className="a-tab" ref={(e) => { panes.current.settings = e; }} hidden={tab !== 'settings' && leaving !== 'settings'}><SettingsTab {...data} adminPhone={adminPhone} onLogout={onLogout} /></div>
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
