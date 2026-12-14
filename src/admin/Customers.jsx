import React, { useState, useMemo, useRef, useEffect } from 'react';
import tgIcon from './telegram.svg';
import walletIcon from './wallet.svg';
import { tgMessageCustomer } from '../telegram';
import { createCustomer, updateUserName, deleteCustomer, watchTgLinked, watchWallets, watchWallet, countCustomerOrders, getCustomerOrders } from '../db';
import { Icon, Sym, Page, Btn, Field, Empty, Seg, byName, phoneText, useUI, errText, useDraft, useKept, fmt, STATUS, payState, timeOf, hm, dmy } from './ui.jsx';
import { summary } from './HistoryTab.jsx';

export const customersOf = (users) => Object.values(users).filter((u) => u.role === 'customer').sort(byName);

const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

// Số đơn của từng khách, đếm phía server; nhớ lại để lần mở sau hiện ngay rồi cập nhật
const countCache = new Map();
const useOrderCounts = (phones, slug, on) => {
  const [, bump] = useState(0);
  const key = phones.join(',');
  useEffect(() => {
    if (!on) return undefined;
    let dead = false;
    phones.forEach((ph) => countCustomerOrders(ph, slug).then((n) => { if (!dead && countCache.get(`${slug || ''}|${ph}`) !== n) { countCache.set(`${slug || ''}|${ph}`, n); bump((x) => x + 1); } }).catch(() => {}));
    return () => { dead = true; };
  }, [key, slug, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return (ph) => countCache.get(`${slug || ''}|${ph}`);
};

// Chọn khách theo tên hoặc số điện thoại; thêm khách mới và sửa khách ngay tại đây
// info: { slug, wallet } hiện số đơn của khách (slug: chỉ đơn của đối tác đó) và Ví tiền (chỉ chủ quán, wallet = true)
export function CustomerPicker({ users, selected, onPick, onBack, onAdd, onEdit, onChat, info }) {
  const [q, setQ] = useState('');
  const [chat, setChat] = useState(null);
  const [wallets, setWallets] = useState({});
  useEffect(() => (info && info.wallet ? watchWallets(setWallets, () => {}) : undefined), [info && info.wallet]); // eslint-disable-line react-hooks/exhaustive-deps
  const [linked, setLinked] = useState(() => new Set()); // khách đang bật Telegram
  useEffect(() => (onChat ? watchTgLinked(setLinked, () => {}) : undefined), [onChat]);
  const list = useMemo(() => {
    const k = norm(q).replace(/\s/g, '');
    return customersOf(users).filter((u) => !k || norm(u.name).replace(/\s/g, '').includes(k) || u.phone.includes(k));
  }, [users, q]);
  const countOf = useOrderCounts(useMemo(() => customersOf(users).map((u) => u.phone), [users]), info && info.slug, !!info);
  return (<>
    <Page className="s-pg s-fixsearch" head={<label className="s-search"><Sym id="i-s-search" size={20} /><input placeholder="Tìm tên hoặc SĐT" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm khách" /></label>} onBack={onBack} footer={onAdd && <button className="a-btn s-add" onClick={onAdd}><Sym id="i-s-plus" size={20} />Thêm khách</button>}>
      {list.length > 0 && <p className="s-count">{list.length} khách hàng</p>}
      {list.map((u) => {
        const n = info ? countOf(u.phone) : 0, bal = info && info.wallet ? wallets[u.phone] || 0 : 0;
        return (
        <div key={u.phone} className="s-cust" role="button" tabIndex={0} onClick={() => onPick(u)} aria-label={`Chọn ${u.name}`}>
          <span className="s-name">
            <span className="s-nm"><b className="a-ell">{u.name}</b>{onChat && linked.has(u.phone) && <button className="s-chat" onClick={(e) => { e.stopPropagation(); setChat(u); }} aria-label={`Nhắn Telegram cho ${u.name}`}><img src={tgIcon} width="20" height="20" alt="" /></button>}</span>
            <small>{phoneText(u.phone)}{n > 0 ? ` • ${n} đơn` : ''}</small>
          </span>
          {selected && selected.phone === u.phone && <span className="g"><Icon n="check" /></span>}
          {bal > 0 && <span className="s-wal">Ví {fmt(bal)}</span>}
          {onEdit
            ? <button className="s-chev" onClick={(e) => { e.stopPropagation(); onEdit(u); }} aria-label={`Sửa ${u.name}`}><Sym id="i-s-right" size={20} /></button>
            : <span className="s-chev"><Sym id="i-s-right" size={20} /></span>}
        </div>
        );
      })}
      {list.length === 0 && <Empty icon="user" title="Không thấy khách" text="Thử tên hoặc số khác, hoặc bấm Thêm khách." />}
    </Page>
    {chat && <ChatSheet customer={chat} onClose={() => setChat(null)} />}
  </>);
}

// Nhắn riêng cho một khách (qua Telegram): bottom sheet, gạt xuống để đóng
function ChatSheet({ customer, onClose }) {
  const { toast } = useUI();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null), drag = useRef(null);
  const down = (e) => { drag.current = { y: e.clientY, dy: 0 }; box.current.style.transition = 'none'; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => { const d = drag.current; if (!d) return; d.dy = Math.max(0, e.clientY - d.y); box.current.style.transform = `translateY(${d.dy}px)`; };
  const up = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    box.current.style.transition = 'transform .25s var(--ease-out)';
    if (d.dy > 90) { box.current.style.transform = 'translateY(100%)'; setTimeout(onClose, 200); } else box.current.style.transform = '';
  };
  const send = async () => {
    const t = text.trim(); if (!t || busy) return;
    setBusy(true);
    const r = await tgMessageCustomer(customer.phone, t);
    setBusy(false);
    if (r === 'ok') { toast(`Đã nhắn ${customer.name}`, true); onClose(); }
    else toast(r === 'nochat' ? `${customer.name} chưa bật Telegram nên chưa nhắn được` : r === 'notoken' ? 'Chưa kết nối bot Telegram trong Cài đặt' : 'Chưa gửi được, thử lại nhé');
  };
  return (
    <div className="o-sheetbg" onClick={onClose}>
      <div className="o-sheet c-sheet" ref={box} role="dialog" aria-label={`Nhắn ${customer.name}`} onClick={(e) => e.stopPropagation()}>
        <div className="c-grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><div className="o-handle" /></div>
        <div className="c-head"><b className="a-ell">{customer.name}</b><small>{phoneText(customer.phone)}</small></div>
        <label className="a-card w-notecard">
          <textarea
            className="w-note" rows={3} value={text} placeholder="Nhập nội dung" aria-label="Nội dung"
            ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }}
            onChange={(e) => setText(e.target.value.slice(0, 1000))}
          />
        </label>
        <Btn onClick={send} disabled={busy || !text.trim()}>{busy ? 'Đang gửi...' : 'Gửi'}</Btn>
      </div>
    </div>
  );
}

// Mã PIN ngẫu nhiên cho khách do quán tạo: khách tự đặt PIN riêng bằng "Quên hả?" (số điện thoại + tên đặt hàng)
const DEFAULT_PIN = '0000'; // khách tự đặt PIN mới ở lần đăng nhập đầu

// Tạo khách mới: tên đặt hàng và số điện thoại
export function NewCustomer({ users, onBack, onCreated, kp = 'x' }) {
  const { toast } = useUI();
  const [name, setName] = useDraft(kp, 'nc-name', '');
  const [phone, setPhone] = useDraft(kp, 'nc-phone', '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const p = phone.replace(/\D/g, '');
    if (!name.trim()) return setError('Nhập tên đặt hàng.');
    if (p.length < 9 || p.length > 11) return setError('Số điện thoại chưa đúng.');
    if (users[p]) return setError('Số điện thoại này đã có tài khoản.');
    setBusy(true);
    try {
      await createCustomer({ phone: p, name: name.trim(), pin: DEFAULT_PIN });
      toast('Đã tạo khách', true);
      onCreated({ phone: p, name: name.trim(), role: 'customer' });
    } catch (e) { setError(errText(e)); setBusy(false); }
  };

  return (
    <Page className="s-pg s-form" title="Khách hàng mới" onBack={onBack} footer={<Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu lại'}</Btn>}>
      <Field placeholder="Tên đặt hàng" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} aria-label="Tên đặt hàng" />
      <Field placeholder="Số điện thoại" type="tel" inputMode="numeric" value={phone} onChange={(e) => { setPhone(e.target.value.replace(/[^\d\s]/g, '')); setError(''); }} aria-label="Số điện thoại" />
      {error && <p className="a-err">{error}</p>}
    </Page>
  );
}

// Sửa khách: đổi tên đặt hàng hoặc xoá khách (số điện thoại là mã tài khoản nên không đổi)
// info: { slug, wallet } như CustomerPicker: có thì hiện tab Đơn hàng, và Ví tiền khi wallet = true (chỉ chủ quán)
export function EditCustomerForm({ customer, onBack, onSaved, onDeleted, canDelete = true, kp = 'x', info, onOpenOrder }) {
  const { toast, confirm } = useUI();
  const [name, setName] = useDraft(kp, 'ec-name', customer.name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useKept(`ctab-${kp}-${customer.phone}`, 'info'); // nhớ tab để từ chi tiết đơn back lại đúng tab Đơn hàng
  const [bal, setBal] = useState(null);
  useEffect(() => (info && info.wallet ? watchWallet(customer.phone, (b) => setBal(b || 0), () => {}) : undefined), [customer.phone, info && info.wallet]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!name.trim()) return setError('Nhập tên đặt hàng.');
    setBusy(true);
    try {
      if (name.trim() !== customer.name) await updateUserName(customer.phone, name.trim());
      toast('Đã lưu', true);
      onSaved({ ...customer, name: name.trim() });
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Xoá ${customer.name}?`, msg: 'Đơn cũ vẫn giữ lại trong lịch sử.', ok: 'Xoá khách', danger: true }))) return;
    try { await deleteCustomer(customer.phone); onDeleted(customer); } catch (e) { setError(errText(e)); }
  };

  const orders = tab === 'orders';
  return (
    <Page
      className="s-pg s-form" title={info ? undefined : 'Sửa khách hàng'} onBack={() => { setTab('info'); onBack(); }}
      head={info && <Seg items={[['info', 'Thông tin'], ['orders', 'Đơn hàng']]} value={tab} onChange={setTab} />}
      footer={orders ? null : (
        <div style={{ display: 'flex', gap: 8 }}>
          {canDelete && <Btn kind="danger" onClick={remove} disabled={busy}>Xoá khách</Btn>}
          <Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu lại'}</Btn>
        </div>
      )}
    >
      {orders ? <CustomerOrders phone={customer.phone} slug={info.slug} onOpen={onOpenOrder} /> : (<>
        {info && info.wallet && bal !== null && <div className="s-walcard"><img src={walletIcon} width="20" height="20" alt="" /><b>{fmt(bal)}</b></div>}
        <Field placeholder="Tên đặt hàng" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} aria-label="Tên đặt hàng" />
        <Field value={phoneText(customer.phone)} disabled aria-label="Số điện thoại" />
        {error && <p className="a-err">{error}</p>}
      </>)}
    </Page>
  );
}

// Tab Đơn hàng của khách: tất cả đơn, mới nhất trước (đối tác chỉ thấy đơn có món của mình)
function CustomerOrders({ phone, slug, onOpen }) {
  const [list, setList] = useState(null);
  useEffect(() => { let dead = false; getCustomerOrders(phone, slug).then((l) => !dead && setList(l)).catch(() => !dead && setList([])); return () => { dead = true; }; }, [phone, slug]);
  if (list === null) return <p className="s-count">Đang tải...</p>;
  if (!list.length) return <Empty icon="user" title="Chưa có đơn nào" text="Đơn của khách sẽ hiện ở đây." />;
  return list.map((o) => {
    const st = STATUS[o.status] || STATUS.pending, d = timeOf(o), paid = payState(o) === 'paid';
    const today = d && d.toDateString() === new Date().toDateString();
    return (
      <div key={o.id} className="a-card s-ord" role="button" tabIndex={0} onClick={() => onOpen && onOpen(o.id)} aria-label={`Xem đơn ${summary(o)}`}>
        <span className="a-between"><b className="a-t a-ell">{summary(o)}</b><span className={`h-st ${st.cls}`}>{st.label}</span></span>
        <span className="h-who">
          <span className={paid ? 'g' : 'y'}><Sym id={paid ? 'i-verified' : 'i-hourglass'} size={16} /></span>
          <b>{fmt(o.totalAmount)}</b>
          <small>{d ? (today ? `${hm(d)} · Hôm nay` : `${hm(d)} · ${dmy(d)}`) : ''}</small>
        </span>
      </div>
    );
  });
}
