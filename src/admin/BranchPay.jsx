import React, { useState, useEffect, useRef, useMemo } from 'react';
import { qrSvg } from '../coong/qr';
import { collection, getDocs, doc, setDoc, writeBatch, query, where, orderBy, limit, deleteField } from 'firebase/firestore';
import { db } from '../firebase';
import { saveBranchInfo, setBranchTg, setBranchBot, saveShopInfo, phoneTaken, setAdminPin } from '../db';
import { getTgCfg, tgNewCode, tgDeepLink, tgWaitChat, tgCheckToken, tgToBranch } from '../telegram';
import Login from './Login.jsx';
import { Icon, Page, Btn, Empty, Field, useUI, errText, fmt, phoneText } from './ui.jsx';

// Ảnh QR thu nhỏ còn tối đa 600px (không phóng to ảnh nhỏ hơn), làm mịn chất lượng cao để mã vẫn quét được và tải xuống vẫn nét.
// Lưu thẳng trong hồ sơ đối tác (Firestore, giới hạn 1MB/tài liệu): PNG, nặng quá 150KB thì chuyển JPEG chất lượng 92%.
const shrink = (file) => new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src);
    let url = c.toDataURL('image/png');
    if (url.length > 200000) { const j = c.toDataURL('image/jpeg', 0.92); if (j.length < url.length) url = j; }
    res(url);
  };
  img.onerror = rej;
  img.src = URL.createObjectURL(file);
});

// Thẻ Thanh toán chuyển khoản: ảnh QR, tên chủ tài khoản, số tài khoản (dùng ở form tạo đối tác và Cài đặt của đối tác)
export function PayFields({ value, onChange }) {
  const v = value || {};
  const file = useRef(null);
  const { toast } = useUI();
  const set = (k, x) => onChange({ ...v, [k]: x });
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { set('qr', await shrink(f)); } catch (err) { toast('Không đọc được ảnh, thử ảnh khác nhé'); }
  };
  return (
    <div className="b-card">
      <div className="b-qr">
        <button type="button" className="b-qrbox" onClick={() => file.current.click()} aria-label="Tải ảnh QR">
          {v.qr ? <img src={v.qr} alt="QR chuyển khoản" /> : <Icon n="upload" size={30} />}
        </button>
        <div className="b-qrt"><b>Mã QR chuyển khoản</b><small>{v.qr ? 'Bấm vào ảnh để đổi' : 'Upload QR'}</small>
          <small className="b-hint">PNG, JPG hoặc WebP · tối đa 600 × 600 px (ảnh lớn tự thu nhỏ)</small>
          {v.qr && <button type="button" className="b-del" onClick={() => set('qr', '')}>Bỏ ảnh</button>}</div>
        <input ref={file} type="file" accept="image/*" hidden onChange={pick} />
      </div>
      <hr />
      <label className="b-line"><span>Tên tài khoản</span>
        <input type="text" placeholder="NGUYEN VAN A" value={v.name || ''} maxLength={50} aria-label="Tên tài khoản" onChange={(e) => set('name', e.target.value)} /></label>
      <hr />
      <label className="b-line"><span>Số tài khoản</span>
        <input type="text" inputMode="numeric" placeholder="0123456789" value={v.acc || ''} maxLength={30} aria-label="Số tài khoản" onChange={(e) => set('acc', e.target.value.replace(/[^\d\s]/g, ''))} /></label>
    </div>
  );
}
// gọn dữ liệu trước khi lưu: bỏ trống hết thì xoá
export const cleanPay = (v) => {
  const p = { qr: (v && v.qr) || '', name: ((v && v.name) || '').trim(), acc: ((v && v.acc) || '').replace(/\s/g, '') };
  return p.qr || p.name || p.acc ? p : null;
};

// Danh sách món (chỉ xem) dưới thẻ Thông tin quán / đối tác
const priceText = (m) => (typeof m.oatPrice === 'number' ? `${fmt(m.price)} · ${fmt(m.oatPrice)}` : fmt(m.price));
function DishList({ title, items }) {
  return (
    <>
      <h2 className="b-head">{title}</h2>
      {items.map((m) => (
        <div key={m.id} className="s-dishcard" style={{ cursor: 'default' }}>
          <span className="s-name"><b className="a-ell">{m.name}</b><small>{priceText(m)}</small></span>
        </div>
      ))}
      {items.length === 0 && <p className="a-s">Chưa có món nào.</p>}
    </>
  );
}

// Cài đặt > Thông tin đối tác: SĐT (admin đặt, chỉ xem), tên (tự sửa), chuyển khoản (tự sửa), món được cấp
export function BranchInfoPage({ branch, menu, onBack }) {
  const { toast } = useUI();
  const [pay, setPay] = useState(branch.pay || {});
  const [name, setName] = useState(branch.name || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim()) return toast('Nhập tên đối tác');
    setBusy(true);
    try { await saveBranchInfo(branch, { name: name.trim(), pay: cleanPay(pay) }); toast('Đã lưu', true); onBack(); } catch (e) { toast(errText(e)); setBusy(false); }
  };
  return (
    <Page className="s-pg s-form b-form" title="Thông tin đối tác" onBack={onBack}
      footer={<Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu lại'}</Btn>}>
      <div className="b-card">
        <div className="b-line" style={{ opacity: 0.5 }}><span>Số điện thoại</span><input type="text" value={branch.phone ? phoneText(branch.phone) : 'Chưa có'} readOnly aria-label="Số điện thoại đối tác" /></div>
        <hr />
        <label className="b-line"><span>Tên đối tác</span>
          <input type="text" placeholder="Camcha" value={name} maxLength={30} aria-label="Tên đối tác" onChange={(e) => setName(e.target.value)} /></label>
      </div>
      <PayFields value={pay} onChange={setPay} />
      <DishList title="Món của đối tác" items={menu.filter((m) => m.branch === branch.slug)} />
    </Page>
  );
}

// tài khoản mặc định của quán (QR tự tạo trong app khách, src/coong/qr.js)
const SHOP_BANK = { name: 'Trinh Minh Cong', acc: '3353338898' };
// Ảnh mã VietQR tĩnh của tài khoản mặc định (cùng mã app khách dùng, chưa kèm số tiền)
const autoShopQr = () => {
  try {
    const svg = qrSvg().replace(/<svg viewBox="0 0 (\d+) \1"/, (m, n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 ${+n + 6} ${+n + 6}"><rect x="-3" y="-3" width="${+n + 6}" height="${+n + 6}" fill="#fff"/><g`).replace(/<\/svg>$/, '</g></svg>');
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  } catch (e) { return ''; }
};
// Cài đặt > Chuyển khoản của chủ quán (meta/shop.pay): tải QR riêng của quán. Để trống thì app khách dùng QR tự tạo kèm số tiền như cũ.
export function ShopInfoPage({ shop, menu, adminPhone, onBack }) {
  const { toast } = useUI();
  // chưa tải QR riêng: hiện sẵn mã QR và tài khoản mặc định đang dùng (app khách tự thêm số tiền vào mã này)
  const autoQr = useMemo(autoShopQr, []);
  const [pay, setPay] = useState((shop && shop.pay) || { ...SHOP_BANK, qr: autoQr });
  const [name, setName] = useState((shop && shop.name) || 'Coong');
  const [phone, setPhone] = useState((shop && shop.phone) || adminPhone || '');
  const [pinPage, setPinPage] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const ph = phone.replace(/\D/g, '');
    if (ph.length < 9 || ph.length > 11) return toast('Nhập số điện thoại của quán');
    if (!name.trim()) return toast('Nhập tên quán');
    let p = cleanPay(pay);
    if (p && p.qr === autoQr) {
      if (p.acc !== SHOP_BANK.acc) return toast('Đổi số tài khoản thì tải mã QR mới nhé');
      p = null; // giữ QR tự tạo kèm số tiền
    }
    if (p && !p.qr) return toast('Tải ảnh QR lên nhé');
    setBusy(true);
    try {
      // SĐT đăng nhập không được trùng SĐT của đối tác
      const used = ph !== adminPhone && await phoneTaken(ph);
      if (used && !used.shop) { setBusy(false); return toast('Số này đang dùng cho một đối tác, chọn số khác'); }
      await saveShopInfo({ name: name.trim(), phone: ph, oldPhone: shop && shop.phone, adminPhone, pay: p });
      toast('Đã lưu', true); onBack();
    } catch (e) { toast(errText(e)); setBusy(false); }
  };
  if (pinPage) return <Login heading="Đặt lại mã PIN" create onBack={() => setPinPage(false)} onLogin={async (pin) => { await setAdminPin(adminPhone, pin); toast('Đã đặt lại PIN', true); setPinPage(false); }} />;
  return (
    <Page className="s-pg s-form b-form" title="Thông tin quán" onBack={onBack}
      footer={<Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu lại'}</Btn>}>
      <div className="b-card">
        <label className="b-line"><span>Số điện thoại</span>
          <input type="tel" inputMode="numeric" placeholder="0901234567" value={phone} maxLength={13} aria-label="Số điện thoại quán" onChange={(e) => setPhone(e.target.value)} /></label>
        <hr />
        <label className="b-line"><span>Tên quán</span>
          <input type="text" placeholder="Coong" value={name} maxLength={30} aria-label="Tên quán" onChange={(e) => setName(e.target.value)} /></label>
      </div>
      <div className="b-card b-pin">
        <span>Mã PIN</span>
        <button type="button" className="b-reset" onClick={() => setPinPage(true)}>Đặt lại</button>
      </div>
      <PayFields value={pay} onChange={setPay} />
      <DishList title="Món của quán" items={(menu || []).filter((m) => !m.branch)} />
    </Page>
  );
}

// Cài đặt > Thông báo Telegram của đối tác: gắn bot riêng (token) hoặc dùng chung bot của quán, kết nối để nhận tin đơn của đối tác, gửi tin thử
export function BranchTgPage({ branch, onBack }) {
  const { toast, confirm } = useUI();
  const [cfg, setCfg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { getTgCfg(true).then(setCfg).catch(() => setCfg({})); }, []);
  const [token, setToken] = useState('');
  // bot riêng của đối tác (nếu đã gắn), không thì dùng chung bot của quán
  const c = branch.tgToken ? { token: branch.tgToken, bot: branch.tgBot } : cfg || {};
  const own = !!branch.tgToken;
  const on = !!branch.tgChat;
  const saveToken = async () => {
    const t = token.trim();
    if (!t) return toast('Dán token của bot');
    setBusy(true);
    try {
      const bot = await tgCheckToken(t);
      if (!bot) { toast('Token chưa đúng, kiểm tra lại nhé'); return; }
      await setBranchBot(branch.slug, t, bot);
      setToken(''); toast(`Đã lưu bot @${bot}. Bấm Kết nối để nhận thông báo`, true);
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  const test = async () => {
    const r = await tgToBranch(branch.slug, `📣 ${branch.name || 'Đối tác'}: thông báo Telegram hoạt động`);
    toast(r && r.ok ? 'Đã gửi tin thử' : 'Chưa gửi được, thử kết nối lại nhé', !!(r && r.ok));
  };
  const connect = async () => {
    if (!c.token || !c.bot) return toast('Dán token bot của đối tác trước nhé');
    const code = tgNewCode();
    window.open(tgDeepLink(c.bot, code), '_blank');
    setBusy(true); toast('Mở Telegram và bấm Start nhé');
    try {
      const chat = await tgWaitChat(c.token, code);
      if (!chat) { toast('Chưa kết nối được, thử lại nhé'); return; }
      await setBranchTg(branch.slug, chat); toast('Đã kết nối Telegram', true);
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  const off = async () => {
    if (!(await confirm({ title: 'Tắt thông báo Telegram?', ok: 'Tắt', danger: true }))) return;
    try { await setBranchTg(branch.slug, null); toast('Đã tắt', true); } catch (e) { toast(errText(e)); }
  };
  const sub = !cfg && !own ? '' : on && c.bot ? `Bot @${c.bot}` : 'Chưa kết nối';
  return (
    <Page className="s-pg" title="Thông báo Telegram" sub={sub} onBack={onBack}>
      <div className="a-body s-list" style={{ gap: 12 }}>
        <h2 className="b-head" style={{ marginTop: 0 }}>Kết nối bot</h2>
        <Field value={token} onChange={(e) => setToken(e.target.value)} placeholder={own ? 'Dán token mới để đổi bot' : 'Dán token bot của đối tác'} aria-label="Token bot Telegram của đối tác" autoComplete="off" />
        <Btn onClick={saveToken} disabled={busy}>Lưu token</Btn>
        <Btn kind="ghost" onClick={connect} disabled={busy || !c.bot}>{busy ? 'Đang chờ bấm Start...' : on ? 'Kết nối lại Telegram' : 'Kết nối Telegram của đối tác'}</Btn>
        {on && <Btn kind="ghost" onClick={test} disabled={busy}>Gửi tin thử</Btn>}
        {on && <Btn kind="danger" onClick={off} disabled={busy}>Tắt thông báo</Btn>}
      </div>
    </Page>
  );
}

// Sao lưu dữ liệu của riêng đối tác lên Firebase: branches/{slug}/backups/{id} + parts.
// Gồm hồ sơ đối tác (không gồm PIN), sổ thu chi, đơn và món của đối tác. Khôi phục nạp lại sổ thu chi và thông tin món.
const BK_CHUNK = 250000;
const fmtBk = (iso) => { const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())} · ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`; };
export function BranchBackup({ branch, onBack }) {
  const { toast, confirm } = useUI();
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(null);
  const root = ['branches', branch.slug, 'backups'];
  const backup = async () => {
    setBusy(true);
    try {
      const all = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const data = {
        tx: all(await getDocs(collection(db, 'branches', branch.slug, 'tx'))),
        orders: all(await getDocs(query(collection(db, 'orders'), where('branches', 'array-contains', branch.slug)))),
        menu: all(await getDocs(query(collection(db, 'menu'), where('branch', '==', branch.slug)))),
        branch: { name: branch.name, pay: branch.pay || null },
      };
      const createdAt = new Date().toISOString();
      const text = JSON.stringify({ app: 'coong-branch', version: 1, slug: branch.slug, createdAt, data });
      const id = createdAt.replace(/[:.]/g, '-');
      const parts = [];
      for (let i = 0; i < text.length; i += BK_CHUNK) parts.push(text.slice(i, i + BK_CHUNK));
      for (let i = 0; i < parts.length; i += 3) {
        const b = writeBatch(db);
        parts.slice(i, i + 3).forEach((t, k) => b.set(doc(db, ...root, id, 'parts', String(i + k).padStart(4, '0')), { i: i + k, text: t }));
        await b.commit();
      }
      await setDoc(doc(db, ...root, id), { createdAt, parts: parts.length, orders: data.orders.length, transactions: data.tx.length, menu: data.menu.length });
      toast(`Đã sao lưu ${data.orders.length} đơn, ${data.tx.length} khoản thu chi`, true);
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  const openList = async () => {
    setBusy(true);
    try { const snap = await getDocs(query(collection(db, ...root), orderBy('createdAt', 'desc'), limit(30))); setList(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); }
    catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  const restore = async (bk) => {
    let d;
    setBusy(true);
    try {
      const ps = await getDocs(collection(db, ...root, bk.id, 'parts'));
      const j = JSON.parse(ps.docs.map((x) => x.data()).sort((a, b) => a.i - b.i).map((x) => x.text).join(''));
      if (j.app !== 'coong-branch' || j.slug !== branch.slug || !j.data) throw new Error();
      d = j.data;
    } catch (e) { setBusy(false); return toast('Không đọc được bản sao lưu này'); }
    setBusy(false);
    const ok = await confirm({ title: 'Khôi phục dữ liệu?', msg: `Nạp lại ${(d.tx || []).length} khoản thu chi và thông tin ${(d.menu || []).length} món từ bản ${fmtBk(bk.createdAt)}. Dữ liệu trùng sẽ bị ghi đè.`, ok: 'Khôi phục', danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      const ops = [];
      (d.tx || []).forEach(({ id, ...r }) => ops.push(['set', doc(db, 'branches', branch.slug, 'tx', id), r]));
      // món: chỉ nạp lại tên, giá, bật/tắt (đối tác không đổi được món của ai)
      (d.menu || []).forEach((m) => { const p = {}; ['name', 'price', 'oatPrice', 'upsize', 'active'].forEach((k) => { if (k in m) p[k] = m[k]; }); ops.push(['update', doc(db, 'menu', m.id), p]); });
      for (let i = 0; i < ops.length; i += 400) {
        const b = writeBatch(db);
        ops.slice(i, i + 400).forEach(([k, ref, v]) => (k === 'set' ? b.set(ref, v) : b.update(ref, v)));
        await b.commit();
      }
      toast(`Đã khôi phục ${ops.length} mục`, true); setList(null);
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  };
  if (list) {
    return (
      <Page key="bk-list" className="s-pg" title="Khôi phục" sub="Chọn bản sao lưu" onBack={() => setList(null)}>
        <div className="a-body s-list" style={{ gap: 8 }}>
          {list.map((bk) => (
            <button key={bk.id} className="a-card" disabled={busy} onClick={() => restore(bk)} aria-label={`Khôi phục bản ${fmtBk(bk.createdAt)}`}>
              <b className="a-t">{fmtBk(bk.createdAt)}{bk.auto ? ' · tự động' : ''}</b>
              <span className="a-s">{bk.orders} đơn · {bk.transactions} thu chi · {bk.menu} món</span>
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
      </div>
    </Page>
  );
}
