import React, { useState, useEffect, useRef } from 'react';
import NewDish from './NewDish.jsx';
import { BranchInfoPage, ShopInfoPage, BranchTgPage, BranchBackup } from './BranchPay.jsx';
import { saveMenuItem, saveShop, setBranchSoldOut, saveBranchHours } from '../db';
import { collection, getDocs, getDoc, doc, writeBatch, query, orderBy, limit } from 'firebase/firestore';
import { db as fdb } from '../firebase';
import { Icon, Sym, Page, Btn, Toggle, Field, Empty, fmt, XL_EXTRA, kindOfItem, cupOf, useUI, errText, BellBtn, THEMES, getTheme, setTheme, useKept } from './ui.jsx';
import { getTgCfg, saveTgCfg, tgCheckToken, tgNewCode, tgDeepLink, tgWaitChat, tgToAdmin, tgBroadcast, tgChatCount, tgThanksPlan, tgSendThanks, tgScan, THANKS_TPL, thanksText } from '../telegram';
import { customersOf, CustomerPicker, NewCustomer, EditCustomerForm } from './Customers.jsx';
import Branches from './Branches.jsx';

// Hàng nhập: nhãn bên trái, giá trị bên phải
const Row = ({ label, children }) => (
  <label className="s-row"><span>{label}</span>{children}</label>
);

// Tab Cài đặt: quản lý khách hàng, quản lý menu, đăng xuất
// branch: đối tác ngoài đăng nhập (chỉ có Hết hàng, Quản lý khách hàng không xoá, Quản lý menu các món được cấp)
export default function SettingsTab({ menu, users, shop = {}, adminPhone, onLogout, unread, onBell, branch, onTrack }) {
  const [page, setPage] = useKept('s-page', null, (p) => (typeof p === 'string' ? p : p && p.customer ? p : p && p.dish ? 'menu' : null), 's-'); // customers | newCustomer | { customer } | menu | { dish }
  const { confirm, toast } = useUI();
  const customers = customersOf(users);
  const back = () => setPage(null);
  const shopBack = branch ? back : () => setPage('shop'); // quán: các mục trong Quản lý quán quay về trang đó
  const flipPromo = async (v) => { try { await saveShop({ promo: { ...(shop.promo || {}), on: v } }); } catch (e) { toast(errText(e)); } };

  const mine = branch ? menu.filter((m) => m.branch === branch.slug) : menu;
  if (page === 'branches') return <Branches menu={menu} users={users} adminPhone={adminPhone} onBack={back} />;
  if (page === 'customers') return <CustomerPicker users={users} onBack={back} onAdd={() => setPage('newCustomer')} onPick={(c) => setPage({ customer: c })} onEdit={(c) => setPage({ customer: c })} onChat={!branch} info={{ slug: branch ? branch.slug : undefined, wallet: !branch }} />;
  if (page === 'newCustomer') return <NewCustomer kp="s" users={users} onBack={() => setPage('customers')} onCreated={() => setPage('customers')} />;
  if (page && page.customer) return <EditCustomerForm kp="s" customer={page.customer} onBack={() => setPage('customers')} onSaved={() => setPage('customers')} onDeleted={() => setPage('customers')} canDelete={!branch} info={{ slug: branch ? branch.slug : undefined, wallet: !branch }} onOpenOrder={onTrack} />;
  if (!branch && page === 'promo') return <PromoPage shop={shop} onBack={shopBack} />;
  if (page === 'theme') return <ThemePage shop={shop} onBack={shopBack} />;
  if (page === 'hours') return <Hours shop={shop} branch={branch} onBack={shopBack} />;
  if (branch && page === 'info') return <BranchInfoPage branch={branch} menu={menu} onBack={back} />;
  if (branch && page === 'tg') return <BranchTgPage branch={branch} onBack={back} />;
  if (!branch && page === 'info') return <ShopInfoPage shop={shop} menu={menu} adminPhone={adminPhone} onBack={shopBack} />;
  if (branch && page === 'bk') return <BranchBackup branch={branch} onBack={back} />;
  if (page === 'telegram') return <Telegram onBack={shopBack} customers={customers} />;
  if (page === 'backup') return <Backup adminPhone={adminPhone} onBack={back} />;
  if (page === 'menu') return <MenuList menu={mine} shop={shop} onBack={back} onOpen={(m) => setPage({ dish: m })} onAdd={branch ? null : () => setPage('newDish')} />;
  if (page === 'newDish') return <NewDish shop={shop} onBack={() => setPage('menu')} />;
  if (page && page.dish && (page.dish.look || kindOfItem(page.dish))) return <NewDish dish={page.dish} shop={shop} branch={branch} onBack={() => setPage('menu')} />;
  if (page && page.dish) return <EditDish dish={page.dish} shop={shop} branch={branch} onBack={() => setPage('menu')} />;

  const item = ([i, t, k]) => (
    <button key={k} className="s-item" onClick={() => setPage(k)}>
      <Sym id={i} size={i === 'i-s-branch' ? 24 : i === 'i-s-theme' ? 16 : 20} />
      <b>{t}</b>
      <span className="s-chev"><Sym id="i-s-right" size={20} /></span>
    </button>
  );
  if (!branch && page === 'shop') return (
    <Page className="s-pg s-shop" title="Quản lý quán" onBack={back}>
      <div className="s-list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {[
          ['i-s-branch', 'Thông tin quán', 'info'],
          ['i-s-clock', 'Giờ đóng mở cửa', 'hours'],
          ['i-s-theme', 'Theme', 'theme'],
          ['i-s-bell', 'Thông báo Telegram', 'telegram'],
        ].map(item)}
        <div className="s-item" role="button" tabIndex={0} aria-label="Khuyến mãi" style={{ cursor: 'pointer' }} onClick={() => setPage('promo')} onKeyDown={(e) => { if (e.key === 'Enter') setPage('promo'); }}>
          <Sym id="i-s-promo" size={24} />
          <b>Khuyến mãi</b>
          <Toggle on={!!(shop.promo && shop.promo.on)} onChange={flipPromo} label="Bật khuyến mãi" />
          <span className="s-chev"><Sym id="i-s-right" size={20} /></span>
        </div>
      </div>
    </Page>
  );

  const rows = branch ? [
    ['i-s-user', 'Quản lý khách hàng', 'customers'],
    ['i-s-branch', 'Thông tin đối tác', 'info'],
    ['i-s-cup', 'Quản lý menu', 'menu'],
    ['i-s-clock', 'Giờ đóng mở cửa', 'hours'],
    ['i-s-bell', 'Thông báo Telegram', 'tg'],
    ['i-s-save', 'Sao lưu dữ liệu', 'bk'],
  ] : [
    ['i-s-user', 'Quản lý khách hàng', 'customers'],
    ['i-s-cup', 'Quản lý menu', 'menu'],
    ['i-tab-gear', 'Quản lý quán', 'shop'],
    ['i-s-branch', 'Quản lý đối tác', 'branches'],
    ['i-s-save', 'Sao lưu dữ liệu', 'backup'],
  ];
  const soldOut = branch ? !!branch.soldOut : !!shop.soldOut;
  // đối tác: Hết hàng chỉ tắt các món được cấp cho đối tác, không đụng tới món của quán
  const flipSold = async (v) => { try { if (branch) await setBranchSoldOut(branch.slug, v, mine); else await saveShop({ soldOut: v }); } catch (e) { toast(errText(e)); } };
  return (
    <>
      <div className="w-head"><h1 className="a-title s-title">{branch ? branch.name : 'Cài đặt'}</h1><BellBtn n={unread} onClick={onBell} /></div>
      <div className="a-body s-list">
{!branch && (
        <div className="s-soldcard">
          <div className="s-sold">
            <Sym id="i-s-soldout" size={20} />
            <b>Hết hàng</b>
            <Toggle on={soldOut} onChange={flipSold} label="Hết hàng" />
          </div>
          <SoldText value={shop.soldText} />
        </div>
        )}
        {rows.map(item)}
        <button className="s-logout" onClick={async () => (await confirm({ title: 'Đăng xuất?', msg: 'Bạn sẽ cần nhập lại mã PIN để vào.', ok: 'Đăng xuất', danger: true })) && onLogout()}>Đăng xuất</button>
      </div>
    </>
  );
}

// Trang Theme: chọn một theme rồi bấm "Lưu lại" mới áp dụng (thêm theme khác ở THEMES trong ui.jsx)
function ThemePage({ shop, onBack }) {
  const { toast } = useUI();
  const [sel, setSel] = useState(() => (THEMES.some((t) => t.id === shop.theme) ? shop.theme : getTheme()));
  return (
    <Page className="s-pg s-theme" title="Theme" onBack={onBack} footer={<Btn onClick={async () => { setTheme(sel); try { await saveShop({ theme: sel }); toast('Đã lưu', true); } catch (e) { toast(errText(e)); } onBack(); }}>Lưu lại</Btn>}>
      <div className="s-thlist" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => (
          <button key={t.id} role="radio" aria-checked={sel === t.id} className="s-throw" onClick={() => setSel(t.id)}>
            <span>{t.name}</span><i />
          </button>
        ))}
      </div>
    </Page>
  );
}

// Chữ hiện trên thẻ món khi bật Hết hàng: tối đa 25 chữ thì thẻ hiển thị gọn, không bị cắt, không bị cắt
const SOLD_MAX = 25;
function SoldText({ value }) {
  const { toast } = useUI();
  const [v, setV] = useState(value || '');
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setV(value || ''); }, [value, focus]);
  const save = async () => {
    setFocus(false);
    const t = v.trim();
    if (t === (value || '')) return;
    try { await saveShop({ soldText: t }); } catch (e) { toast(errText(e)); }
  };
  return (
    <div className="s-soldtext">
      <input value={v} maxLength={SOLD_MAX} placeholder="Mai bán lại nha 😋" aria-label="Chữ hiện trên thẻ món khi hết hàng"
        onChange={(e) => setV(e.target.value)} onFocus={() => setFocus(true)} onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      <small>{v.length}/{SOLD_MAX}</small>
    </div>
  );
}

function MenuList({ menu, shop, onBack, onOpen, onAdd }) {
  const { toast } = useUI();
  const flip = async (m, v) => { try { await saveMenuItem({ id: m.id, active: v }); } catch (e) { toast(errText(e)); } };
  return (
    <Page className="s-pg" title="Quản lý menu" onBack={onBack} footer={onAdd && <Btn onClick={onAdd}><Sym id="i-s-plus" size={20} />Thêm món mới</Btn>}>
      {menu.map((m) => {
        const on = m.active !== false;
        const kind = kindOfItem(m);
        return (
          <div key={m.id} className="s-dishcard" role="button" tabIndex={0} onClick={() => onOpen(m)}>
            <span className="s-thumb">{cupOf(kind) ? <img src={cupOf(kind)} alt="" /> : <Sym id="i-s-cup" size={20} />}</span>
            <span className="s-name" style={{ opacity: on ? 1 : 0.5 }}><b className="s-dtitle">{kind && shop.startDrink === kind && <svg className="s-first" viewBox="0 0 24 24" width="18" height="18" aria-label="Ưu tiên"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z" fill="currentColor"/></svg>}<span className="a-ell">{m.name}</span></b><small>{(kind === 'camcha' || (m.opts && m.opts.milk)) && typeof m.oatPrice === 'number' ? `${fmt(m.price)} · ${fmt(m.oatPrice)}` : fmt(m.price)}</small></span>
            <span className="s-ctl">
              <Toggle on={on} onChange={(v) => flip(m, v)} label={`${m.name} còn hàng`} />
              <span className="s-chev"><Sym id="i-s-right" size={20} /></span>
            </span>
          </div>
        );
      })}
      {menu.length === 0 && <Empty icon="coffee" title="Chưa có món" text="Menu đang trống." />}
    </Page>
  );
}

const digits = (v) => v.replace(/\D/g, '').slice(0, 7);

function EditDish({ dish, shop, branch, onBack }) {
  const { toast } = useUI();
  const isNew = !dish.id;
  const [name, setName] = useState(dish.name || '');
  const milk = kindOfItem(dish) === 'camcha';
  const [price, setPrice] = useState(dish.price ? String(dish.price) : '');
  const [oat, setOat] = useState(typeof dish.oatPrice === 'number' ? String(dish.oatPrice) : (milk ? '29000' : ''));
  const [upsize, setUpsize] = useState(String(typeof dish.upsize === 'number' ? dish.upsize : XL_EXTRA));
  const [on, setOn] = useState(dish.active !== false);
  const dkind = dish.id ? kindOfItem(dish) : '';
  const [first, setFirst] = useState(!!dkind && shop.startDrink === dkind);

  const save = async () => {
    const p = Number(price);
    if (!name.trim()) return toast('Nhập tên món');
    if (!(p > 0)) return toast('Nhập giá bán');
    try {
      const kind = dish.id ? kindOfItem(dish) : '';
      await saveMenuItem({ id: dish.id, name: name.trim(), ...(kind ? { kind } : {}), price: p, ...(milk ? { oatPrice: Number(oat) || p } : {}), upsize: Number(upsize) || 0, active: on, ...(isNew ? { cost: 0 } : {}) });
      if (dkind && first !== (shop.startDrink === dkind)) await saveShop({ startDrink: first ? dkind : null });
      toast('Đã lưu', true); onBack();
    } catch (e) { toast(errText(e)); }
  };
  return (
    <Page
      className="s-pg" title={isNew ? 'Thêm món' : 'Sửa món'} onBack={onBack}
      footer={(
        <Btn onClick={save}>Lưu lại</Btn>
      )}
    >
      <Row label="Tên món"><input type="text" placeholder="Tên món" maxLength={24} value={name} onChange={(e) => setName(e.target.value)} aria-label="Tên món" /></Row>
      <Row label={milk ? 'Giá sữa tươi' : 'Giá bán'}><input type="tel" inputMode="numeric" placeholder="0" value={price ? fmt(Number(price)) : ''} onChange={(e) => setPrice(digits(e.target.value))} aria-label="Giá bán" /></Row>
      {milk && <Row label="Giá yến mạch"><input type="tel" inputMode="numeric" placeholder="0" value={oat ? fmt(Number(oat)) : ''} onChange={(e) => setOat(digits(e.target.value))} aria-label="Giá sữa yến mạch" /></Row>}
      {!milk && <Row label="Upsize"><input type="tel" inputMode="numeric" placeholder="0" value={upsize ? fmt(Number(upsize)) : '0'} onChange={(e) => setUpsize(digits(e.target.value))} aria-label="Phụ thu Upsize" /></Row>}
      <div className="s-row"><span>Còn hàng</span><Toggle on={on} onChange={setOn} label="Còn hàng" /></div>
      {dkind && !branch && <div className="s-row"><span>Ưu tiên</span><Toggle on={first} onChange={setFirst} label="Ưu tiên" /></div>}
    </Page>
  );
}

// Giờ mở cửa: ngoài giờ này app khách không cho đặt đơn. Để trống cả hai là không giới hạn.
// Thứ trong tuần theo getDay(): 1..6 là T2..T7, 0 là CN
const DAYS = [[1, 'T2'], [2, 'T3'], [3, 'T4'], [4, 'T5'], [5, 'T6'], [6, 'T7'], [0, 'CN']];

// Một dòng giờ: chạm để chọn giờ, có giờ thì hiện ở giữa kèm nút x để xoá
function TimeRow({ label, value, onChange }) {
  return (
    <label className="s-time">
      <span>{label}</span>
      <input type="time" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`Giờ ${label.toLowerCase()}`} className={value ? '' : 'empty'} />
      {value && <button type="button" className="s-clear" onClick={(e) => { e.preventDefault(); onChange(''); }} aria-label={`Xoá giờ ${label.toLowerCase()}`}><Icon n="x" size={24} /></button>}
    </label>
  );
}

// Giờ mở cửa và ngày mở cửa (Figma 91-6550): ngoài giờ hoặc ngày nghỉ thì khách không đặt được
// branch: giờ của đối tác (branches/{slug}), chỉ áp cho món của đối tác trong app khách
// Ảnh khuyến mãi: hiện ngang 60px, cao 32px trên app khách. Cắt giữa ảnh theo tỉ lệ đó, thu còn 180 × 96 px (nét trên màn 3x), WebP chất lượng 85%.
// Lưu thẳng trong meta/shop.promo.img (thường chỉ vài chục KB, giới hạn tài liệu 1MB).
// SVG cũng được chọn: ảnh nạp qua <img> (không chạy script) rồi vẽ lại lên canvas, nên kết quả luôn là ảnh WebP/PNG thường, không còn mã SVG nào được lưu.
const shrinkPromo = (file) => new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => {
    const iw = img.naturalWidth || 180, ih = img.naturalHeight || 96; // SVG không khai báo kích thước thì lấy khung 180 × 96
    const r = 60 / 32, sw = Math.min(iw, ih * r), sh = sw / r;
    const W = Math.round(Math.min(180, sw)), H = Math.round(W / r);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, W, H);
    URL.revokeObjectURL(img.src);
    let url = c.toDataURL('image/webp', 0.85);
    if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/png');
    res(url);
  };
  img.onerror = rej;
  img.src = URL.createObjectURL(file);
});
const fixLink = (v) => { const t = (v || '').trim(); return !t ? '' : /^https?:\/\//i.test(t) ? t : 'https://' + t; };

// Quản lý quán > Khuyến mãi: ảnh icon (mặc định là dấu % vàng) và link mở ở trang mới trên app khách
function PromoPage({ shop, onBack }) {
  const { toast } = useUI();
  const p = shop.promo || {};
  const [img, setImg] = useState(p.img || '');
  const [link, setLink] = useState(p.link || '');
  const [busy, setBusy] = useState(false);
  const file = useRef(null);
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { setImg(await shrinkPromo(f)); } catch (err) { toast('Không đọc được ảnh, thử ảnh khác nhé'); }
  };
  const save = async () => {
    const l = fixLink(link);
    if (l) { try { new URL(l); } catch (e) { return toast('Link chưa đúng, kiểm tra lại nhé'); } }
    if (p.on && !l) return toast('Đang bật khuyến mãi, nhập link nhé');
    setBusy(true);
    try { await saveShop({ promo: { ...p, img, link: l } }); toast('Đã lưu', true); onBack(); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Page className="s-pg" title="Khuyến mãi" onBack={onBack} footer={<Btn onClick={save} disabled={busy}>Lưu lại</Btn>}>
      <div className="b-card">
        <div className="b-qr">
          <button type="button" className="b-qrbox" onClick={() => file.current.click()} aria-label="Tải ảnh khuyến mãi">
            {img ? <img src={img} alt="Ảnh khuyến mãi" style={{ objectFit: 'contain', background: 'none' }} /> : <Sym id="i-s-plus" size={32} />}
          </button>
          <div className="b-qrt"><b>Ảnh khuyến mãi</b>
            <small className="b-hint">JPG, PNG, SVG • 60×32px</small>
            {img && <button type="button" className="b-del" onClick={() => setImg('')}>Bỏ ảnh</button>}</div>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/svg+xml,.svg" hidden onChange={pick} />
        </div>
        <hr />
        <label className="b-line"><span>Link</span>
          <input type="url" inputMode="url" placeholder="https://..." value={link} maxLength={500} aria-label="Link khuyến mãi" onChange={(e) => setLink(e.target.value)} /></label>
      </div>
    </Page>
  );
}

function Hours({ shop, branch, onBack }) {
  const { toast } = useUI();
  if (branch) shop = branch;
  const [openAt, setOpenAt] = useState(shop.openAt || '');
  const [closeAt, setCloseAt] = useState(shop.closeAt || '');
  const [days, setDays] = useState(Array.isArray(shop.days) ? shop.days : DAYS.map((d) => d[0]));
  const flip = (k) => setDays((ds) => (ds.includes(k) ? ds.filter((x) => x !== k) : [...ds, k]));
  const save = async () => {
    if (!!openAt !== !!closeAt) return toast('Nhập đủ giờ mở và giờ đóng');
    const h = { openAt, closeAt, days: [...days].sort() };
    try { await (branch ? saveBranchHours(branch.slug, h) : saveShop(h)); toast('Đã lưu', true); onBack(); } catch (e) { toast(errText(e)); }
  };
  return (
    <Page className="s-pg s-hours" title="Giờ đóng mở cửa" onBack={onBack} footer={<Btn onClick={save}>Lưu lại</Btn>}>
      <TimeRow label="Mở cửa" value={openAt} onChange={setOpenAt} />
      <TimeRow label="Đóng cửa" value={closeAt} onChange={setCloseAt} />
      <div className="s-days">
        {DAYS.map(([k, l]) => <button key={k} className={days.includes(k) ? 'on' : ''} aria-pressed={days.includes(k)} onClick={() => flip(k)}>{l}</button>)}
      </div>
    </Page>
  );
}

// Một mục của trang Thông báo Telegram: tiêu đề, dòng phụ, đường phân cách phía trên (trừ mục đầu)
const TgSec = ({ title, sub, first, children }) => (
  <section className={`tg-sec${first ? ' first' : ''}`}>
    <div className="tg-h"><b>{title}</b>{sub && <span>{sub}</span>}</div>
    {children}
  </section>
);

// Thông báo Telegram: dán token bot, rồi kết nối Telegram của chủ quán để nhận tin đơn mới và khách báo đã thanh toán
function Telegram({ onBack, customers = [] }) {
  const { toast, confirm } = useUI();
  const [promo, setPromo] = useState('');
  const [count, setCount] = useState(null);
  useEffect(() => { tgChatCount().then(setCount).catch(() => {}); }, []);
  const [cfg, setCfg] = useState(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { getTgCfg(true).then((c) => { setCfg(c); }); }, []);
  const c = cfg || {};
  const saveToken = async () => {
    const t = token.trim();
    if (!t) return toast('Dán token của bot');
    setBusy(true);
    try {
      const bot = await tgCheckToken(t);
      if (!bot) { toast('Token chưa đúng, kiểm tra lại nhé'); return; }
      await saveTgCfg({ token: t, bot });
      setCfg({ ...c, token: t, bot }); setToken(''); toast(`Đã lưu bot @${bot}`, true);
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  // mở Telegram ngay trong lúc bấm để trình duyệt không chặn cửa sổ
  const connect = async () => {
    if (!c.token || !c.bot) return toast('Lưu token bot trước nhé');
    const code = tgNewCode();
    window.open(tgDeepLink(c.bot, code), '_blank');
    setBusy(true); toast('Mở Telegram và bấm Start nhé');
    try {
      const chat = await tgWaitChat(c.token, code);
      if (!chat) { toast('Chưa kết nối được, thử lại nhé'); return; }
      await saveTgCfg({ adminChat: String(chat) });
      setCfg({ ...c, adminChat: String(chat) }); toast('Đã kết nối Telegram của chủ quán', true);
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  const sendPromo = async () => {
    const text = promo.trim();
    if (!text) return;
    if (!(await confirm({ title: `Gửi cho ${count != null ? count : 'tất cả'} khách?`, msg: text, ok: 'Gửi' }))) return;
    setBusy(true);
    try { const r = await tgBroadcast(`📣 ${text}`); setPromo(''); toast(`Đã gửi ${r.sent}/${r.total} khách`, true); }
    catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  // Tin cảm ơn khách ruột hàng tháng: chọn tháng (mặc định tháng vừa qua, giờ Việt Nam), xem trước danh sách rồi mới bấm gửi
  const [plan, setPlan] = useState(null);
  const months = React.useMemo(() => {
    const t = new Date(Date.now() + 7 * 3600e3); let y = t.getUTCFullYear(), m = t.getUTCMonth() + 1;
    return Array.from({ length: 12 }, () => { m--; if (m < 1) { m = 12; y--; } return { y, m }; }); // 12 tháng gần nhất, không gồm tháng đang chạy
  }, []);
  const [ym, setYm] = useState('');
  const sel = ym || `${months[0].y}-${months[0].m}`;
  const [selY, selM] = sel.split('-').map(Number);
  const THANKS_KEY = `thanks${selY}${String(selM).padStart(2, '0')}`;
  // Mẫu tin chỉnh được, nhớ trên máy này; đổi mẫu thì phải xem trước lại để tin gửi đi đúng nội dung đã sửa
  const [tpl, setTplState] = useState(() => { try { return localStorage.getItem('coong-thanks-tpl') || THANKS_TPL; } catch (e) { return THANKS_TPL; } });
  const setTpl = (v) => { setTplState(v); setPlan(null); try { if (v === THANKS_TPL) localStorage.removeItem('coong-thanks-tpl'); else localStorage.setItem('coong-thanks-tpl', v); } catch (e) {} };
  const previewThanks = async () => {
    setBusy(true);
    try { setPlan(await tgThanksPlan(selY, selM, tpl)); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  const sendThanks = async () => {
    const ok = plan.rows.filter((r) => r.chat).length;
    const done = (await getTgCfg(true))[THANKS_KEY];
    if (!(await confirm({ title: `Gửi tin cảm ơn tháng ${selM} cho ${ok} khách?`, msg: done ? `Đã gửi ${done.sent}/${done.total} tin lúc ${new Date(done.at).toLocaleString('vi-VN')}. Gửi lại sẽ nhắn khách lần nữa.` : 'Mỗi khách nhận một tin riêng, không thu hồi được.', ok: 'Gửi' }))) return;
    setBusy(true);
    try { const r = await tgSendThanks(plan); toast(`Đã gửi ${r.sent}/${r.total} khách`, true); setCfg(await getTgCfg(true)); }
    catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  // Quét xem khách nào còn nhận được Telegram, khách nào đã chặn/xoá bot, khách nào chưa bật
  const [scan, setScan] = useState(null);
  const runScan = async () => {
    setBusy(true);
    try { setScan(await tgScan(customers)); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  const test = async () => { await tgToAdmin('📣 Coong: thông báo Telegram hoạt động'); toast('Đã gửi tin thử'); };
  return (
    <Page className="s-pg tg-pg" title="Thông báo Telegram" sub={c.bot ? `Bot @${c.bot}${c.adminChat ? ' · đã kết nối' : ' · chưa kết nối'}` : 'Chưa cài bot'} onBack={onBack}>
      <TgSec first title="Kết nối bot">
        <Field value={token} onChange={(e) => setToken(e.target.value)} placeholder={c.token ? 'Dán token mới để đổi bot' : 'Dán token của bot (từ @BotFather)'} aria-label="Token bot Telegram" autoComplete="off" />
        <Btn onClick={saveToken} disabled={busy}>Lưu token</Btn>
        <Btn kind="ghost" onClick={connect} disabled={busy || !c.token}>Kết nối Telegram của chủ quán</Btn>
        {c.adminChat && <Btn kind="ghost" onClick={test}>Gửi tin thử</Btn>}
      </TgSec>
      {c.token && (
        <>
          <TgSec title="Gửi tin khuyến mãi" sub={count != null ? `${count} khách đã bật Telegram` : null}>
            <label className="a-card w-notecard">
              <textarea
                className="w-note" rows={2} value={promo} placeholder="Nhập nội dung" aria-label="Nội dung thông báo"
                ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }}
                onChange={(e) => setPromo(e.target.value.slice(0, 500))}
              />
            </label>
            <Btn onClick={sendPromo} disabled={busy || !promo.trim()}>Gửi cho khách</Btn>
          </TgSec>
          <TgSec title="Kiểm tra Telegram của khách" sub="Không gửi tin, khách không nhận thông báo">
            <Btn kind="ghost" onClick={runScan} disabled={busy || !customers.length}>{busy && scan === null ? 'Đang quét…' : 'Quét một lượt'}</Btn>
            {scan && (
              <div className="a-card tg-list">
                {[['ok', 'Đang nhận được tin'], ['blocked', 'Đã chặn hoặc xoá bot'], ['none', 'Chưa bật'], ['unknown', 'Chưa rõ (lỗi mạng, thử lại)']].map(([k, label]) => {
                  const rows = scan.filter((r) => r.state === k);
                  if (!rows.length) return null;
                  return (
                    <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <b>{label} · {rows.length}</b>
                      <span style={{ color: 'var(--mute)' }}>{rows.map((r) => r.name).join(', ')}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </TgSec>
          <TgSec title="Tin cảm ơn khách hàng tháng" sub={c[THANKS_KEY] ? `Đã gửi ${c[THANKS_KEY].sent}/${c[THANKS_KEY].total} tin` : 'Chưa gửi'}>
            <label className="w-sel tg-sel">
              <select value={sel} onChange={(e) => { setYm(e.target.value); setPlan(null); }} aria-label="Chọn tháng">
                {months.map((d) => <option key={`${d.y}-${d.m}`} value={`${d.y}-${d.m}`}>Tháng {d.m}/{d.y}</option>)}
              </select>
              <Icon n="down" size={16} />
            </label>
            <label className="a-card w-notecard">
              <textarea
                className="w-note" rows={3} value={tpl} placeholder="Nội dung tin" aria-label="Nội dung mẫu tin cảm ơn"
                ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }}
                onChange={(e) => setTpl(e.target.value.slice(0, 500))}
              />
            </label>
            <span className="tg-hint">Biến tự điền: {'{thang}'} tên tháng, {'{n}'} số đơn, {'{N}'} thứ hạng. Ví dụ: {thanksText(selM, 18, 1, tpl).slice(0, 90)}…</span>
            {tpl !== THANKS_TPL && <Btn kind="ghost" onClick={() => setTpl(THANKS_TPL)}>Khôi phục mẫu mặc định</Btn>}
            <Btn kind="ghost" onClick={previewThanks} disabled={busy || !tpl.trim()}>Xem trước danh sách</Btn>
            {plan && (
              <>
                <div className="a-card tg-list" style={{ gap: 6 }}>
                  {plan.rows.length === 0 && <span style={{ color: 'var(--mute)' }}>Chưa có khách nào đặt đơn trong tháng này</span>}
                  {plan.rows.map((r) => (
                    <div key={r.phone} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, opacity: r.chat ? 1 : .5 }}>
                      <span>Top {r.N} · {r.name}</span>
                      <span style={{ color: 'var(--mute)' }}>{r.n} đơn{r.chat ? '' : ' · chưa bật Telegram'}</span>
                    </div>
                  ))}
                </div>
                {plan.rows.some((r) => r.chat) && <span className="tg-hint">Tin gửi cho {plan.rows.find((r) => r.chat).name}: {plan.rows.find((r) => r.chat).text}</span>}
                {plan.rows.some((r) => r.chat) && <Btn onClick={sendThanks} disabled={busy}>Gửi cho {plan.rows.filter((r) => r.chat).length} khách</Btn>}
              </>
            )}
          </TgSec>
        </>
      )}
    </Page>
  );
}

// Sao lưu / khôi phục: lưu toàn bộ dữ liệu quán lên Firebase (collection backups), và nạp lại từ bản đã lưu.
// Không gồm mã PIN và token Telegram (bí mật). Khôi phục chỉ ghi đè/bổ sung, không xóa dữ liệu mới hơn.
const BK_COLS = ['orders', 'transactions', 'menu', 'menuImg', 'wallets'];
const BK_CHUNK = 250000; // ký tự mỗi phần (mỗi tài liệu Firestore tối đa 1MB)
// Sao lưu lên chính Firebase: backups/{id} (thông tin) + backups/{id}/parts/{n} (nội dung JSON chia phần)
async function makeBackup() {
  const data = {};
  for (const c of BK_COLS) data[c] = (await getDocs(collection(fdb, c))).docs.map((d) => ({ id: d.id, ...d.data() }));
  data.users = (await getDocs(collection(fdb, 'users'))).docs.filter((d) => d.data().role === 'customer').map((d) => ({ id: d.id, ...d.data() }));
  const shop = await getDoc(doc(fdb, 'meta', 'shop'));
  data.shop = shop.exists() ? shop.data() : null;
  const cnt = await getDoc(doc(fdb, 'counters', 'orders'));
  data.counter = cnt.exists() ? cnt.data() : null;
  const createdAt = new Date().toISOString();
  const text = JSON.stringify({ app: 'coong', version: 1, createdAt, data });
  const parts = [];
  for (let i = 0; i < text.length; i += BK_CHUNK) parts.push(text.slice(i, i + BK_CHUNK));
  const id = createdAt.replace(/[:.]/g, '-');
  for (let i = 0; i < parts.length; i += 3) {
    const b = writeBatch(fdb);
    parts.slice(i, i + 3).forEach((t, k) => b.set(doc(fdb, 'backups', id, 'parts', String(i + k).padStart(4, '0')), { i: i + k, text: t }));
    await b.commit();
  }
  // thông tin ghi sau cùng: bản sao lưu dở dang sẽ không hiện trong danh sách
  await writeBatch(fdb).set(doc(fdb, 'backups', id), {
    createdAt, parts: parts.length, orders: data.orders.length, transactions: data.transactions.length, customers: data.users.length, menu: data.menu.length,
  }).commit();
  return data;
}

function Backup({ adminPhone, onBack }) {
  const { toast, confirm } = useUI();
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(null); // null: đang ẩn danh sách; mảng: các bản sao lưu trên Firebase
  const [wipe, setWipe] = useState(false);

  // Sao lưu lên chính Firebase: backups/{id} (thông tin) + backups/{id}/parts/{n} (nội dung JSON chia phần)
  const backup = async () => {
    setBusy(true);
    try {
      const data = await makeBackup();
      toast(`Đã sao lưu ${data.orders.length} đơn, ${data.transactions.length} khoản thu chi`, true);
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };

  const openList = async () => {
    setBusy(true);
    try {
      const snap = await getDocs(query(collection(fdb, 'backups'), orderBy('createdAt', 'desc'), limit(30)));
      setList(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };

  const restore = async (bk) => {
    let d;
    setBusy(true);
    try {
      const ps = await getDocs(collection(fdb, 'backups', bk.id, 'parts'));
      const text = ps.docs.map((x) => x.data()).sort((a, b) => a.i - b.i).map((x) => x.text).join('');
      const j = JSON.parse(text);
      if (j.app !== 'coong' || !j.data) throw new Error();
      d = j.data;
    } catch (e) { setBusy(false); return toast('Không đọc được bản sao lưu này'); }
    setBusy(false);
    const ok = await confirm({
      title: 'Khôi phục dữ liệu?',
      msg: `Nạp lại ${(d.orders || []).length} đơn, ${(d.transactions || []).length} khoản thu chi, ${(d.users || []).length} khách, ${(d.menu || []).length} món từ bản ${fmtBk(bk.createdAt)}. Dữ liệu trùng sẽ bị ghi đè bằng bản sao lưu.`,
      ok: 'Khôi phục', danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const ops = [];
      const put = (path, row) => { const { id, ...rest } = row; ops.push([doc(fdb, ...path, ...(id ? [id] : [])), rest]); };
      (d.orders || []).forEach((r) => put(['orders'], r));
      (d.transactions || []).forEach((r) => put(['transactions'], r));
      (d.menu || []).forEach((r) => put(['menu'], r));
      (d.menuImg || []).forEach((r) => put(['menuImg'], r));
      (d.wallets || []).forEach((r) => put(['wallets'], r));
      (d.users || []).filter((r) => r.role === 'customer').forEach((r) => put(['users'], r));
      if (d.shop) ops.push([doc(fdb, 'meta', 'shop'), d.shop]);
      if (d.counter) ops.push([doc(fdb, 'counters', 'orders'), d.counter]);
      // mỗi lần ghi tối đa 400 bản ghi và khoảng 4 MB (ảnh món nặng)
      for (let i = 0; i < ops.length;) {
        const b = writeBatch(fdb);
        let n = 0, size = 0;
        while (i < ops.length && n < 400 && (n === 0 || size + JSON.stringify(ops[i][1]).length < 4e6)) { size += JSON.stringify(ops[i][1]).length; b.set(...ops[i]); i++; n++; }
        await b.commit();
      }
      toast(`Đã khôi phục ${ops.length} mục`, true);
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };

  if (wipe) return <Wipe adminPhone={adminPhone} onBack={() => setWipe(false)} />;
  if (list) {
    return (
      <Page key="bk-list" className="s-pg" title="Khôi phục" sub="Chọn bản sao lưu" onBack={() => setList(null)}>
        <div className="a-body s-list" style={{ gap: 8 }}>
          {list.map((bk) => (
            <button key={bk.id} className="a-card" disabled={busy} onClick={() => restore(bk)} aria-label={`Khôi phục bản ${fmtBk(bk.createdAt)}`}>
              <b className="a-t">{fmtBk(bk.createdAt)}{bk.auto ? ' · tự động' : ''}</b>
              <span className="a-s">{bk.orders} đơn · {bk.transactions} thu chi · {bk.customers} khách · {bk.menu} món</span>
            </button>
          ))}
          {list.length === 0 && <Empty icon="check" title="Chưa có bản sao lưu" text="Bấm Sao lưu ngay để tạo bản đầu tiên." />}
        </div>
      </Page>
    );
  }

  return (
    <Page key="bk-main" className="s-pg" title="Sao lưu dữ liệu" sub="Tự động mỗi ngày, tối đa 7 ngày." onBack={onBack}>
      <div className="a-body s-list" style={{ gap: 12 }}>
        <Btn onClick={backup} disabled={busy}>{busy ? 'Đang xử lý...' : 'Sao lưu ngay'}</Btn>
        <Btn onClick={openList} disabled={busy}>Khôi phục từ bản đã lưu</Btn>
        <Btn kind="danger" onClick={() => setWipe(true)} disabled={busy}>Xoá sạch dữ liệu</Btn>
      </div>
    </Page>
  );
}
const fmtBk = (iso) => { const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())} · ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`; };

// Xoá sạch để chạy thật: đơn hàng, thu chi, khách hàng (kèm PIN và liên kết Telegram), bộ đếm mã đơn.
// Giữ lại: tài khoản chủ quán, menu, giờ mở cửa, cấu hình Telegram, các bản sao lưu.
const CONFIRM_WORD = 'XOA SACH';
function Wipe({ adminPhone, onBack }) {
  const { toast, confirm } = useUI();
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');

  const del = async (refs) => {
    for (let i = 0; i < refs.length; i += 400) {
      const b = writeBatch(fdb);
      refs.slice(i, i + 400).forEach((r) => b.delete(r));
      await b.commit();
    }
  };
  const wipe = async () => {
    if (word.trim().toUpperCase() !== CONFIRM_WORD) return toast(`Gõ ${CONFIRM_WORD} để xác nhận`);
    if (!(await confirm({ title: 'Xoá sạch dữ liệu?', msg: 'Không hoàn tác được. App sẽ tự sao lưu trước khi xoá.', ok: 'Xoá sạch', danger: true }))) return;
    setBusy(true);
    try {
      setStep('Đang sao lưu...');
      await makeBackup();
      setStep('Đang xoá đơn hàng...');
      await del((await getDocs(collection(fdb, 'orders'))).docs.map((d) => d.ref));
      setStep('Đang xoá thu chi...');
      await del((await getDocs(collection(fdb, 'transactions'))).docs.map((d) => d.ref));
      await del((await getDocs(collection(fdb, 'wallets'))).docs.map((d) => d.ref));
      setStep('Đang xoá khách hàng...');
      const cust = (await getDocs(collection(fdb, 'users'))).docs.filter((d) => d.data().role === 'customer' && d.id !== adminPhone);
      await del([...cust.map((d) => d.ref), ...cust.map((d) => doc(fdb, 'pins', d.id)), ...cust.map((d) => doc(fdb, 'tg', d.id))]);
      await del([doc(fdb, 'counters', 'orders')]);
      toast(`Đã xoá sạch (${cust.length} khách). Bản sao lưu vẫn còn trong mục Sao lưu.`, true);
      setWord('');
    } catch (e) { toast(errText(e)); } finally { setBusy(false); setStep(''); }
  };

  return (
    <Page className="s-pg" title="Xoá sạch dữ liệu" onBack={onBack}>
      <div className="a-body s-list" style={{ gap: 12 }}>
        <p style={{ color: 'var(--mute)', fontSize: 15, lineHeight: 1.5, margin: 0 }}>
          Xoá toàn bộ đơn hàng, thu chi, khách hàng (kèm mã PIN và liên kết Telegram) và đặt lại mã đơn về #1234. Các số điện thoại sẽ như chưa từng đăng ký. Giữ lại tài khoản chủ quán, menu, giờ mở cửa, cấu hình Telegram và các bản sao lưu. Giỏ hàng lưu trên máy khách sẽ tự hết khi khách đăng ký lại.
        </p>
        <Field placeholder={`Gõ ${CONFIRM_WORD} để xác nhận`} value={word} onChange={(e) => setWord(e.target.value)} aria-label="Xác nhận xoá sạch" />
        <Btn kind="danger" onClick={wipe} disabled={busy}>{busy ? step || 'Đang xử lý...' : 'Xoá sạch dữ liệu'}</Btn>
      </div>
    </Page>
  );
}
