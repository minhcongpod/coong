import React, { useState, useRef, useEffect } from 'react';
import { createOrder, recordPaidOrder, watchWallets, watchBranches } from '../db';
import { fireworks } from '../coong/fireworks';
import { Icon, Sym, Page, Btn, Empty, fmt, dmy, hm, timeOf, kindOf, kindOfItem, XL_EXTRA, orderCode, flagsOf, cupOf, customOf, groupsOf, gExtra, gText, opExtra, useUI, errText, shopClosed, branchClosed, useKept, useMore } from './ui.jsx';
import { CustomerPicker, NewCustomer, EditCustomerForm } from './Customers.jsx';
import { DrinkHome, DrinkDetail, drinkOf } from './Drinks.jsx';

const ORDER = ['bac', 'den', 'nau', 'cacao', 'camcha'];
const METHODS = [['debt', 'Ghi nợ nhé!', 'i-debt'], ['cash', 'Chuyển khoản / Tiền mặt', 'i-cash']];
const PAY_NAME = { bank: 'Chuyển khoản', cash: 'Chuyển khoản / Tiền mặt', debt: 'Ghi nợ', wallet: 'Ví tiền' };

// Giá thêm khi lên XL: theo Upsize chủ quán đặt cho từng món
const extraOf = (m) => (typeof m.upsize === 'number' ? m.upsize : XL_EXTRA);
const qtyText = (n) => String(n).padStart(2, '0');

// Chọn món như app khách: Trang chủ → Chi tiết → Giỏ hàng → Thanh toán (gán khách) → Đặt hàng thành công
let cartSw = null; // vuốt xuống để đóng giỏ hàng
const O0 = { upsize: 0, hot: 0, sweet: 0, cafe: 0, milk: 0 }; // sweet/cafe: 0 = 100%, 50 = 50%
const pctOf = (v) => (v === 1 ? 0 : v || 100); // sweet: 1 = 0% (chỉ Bạc)
const optText = (l) => { const t = optText0(l), x = gText(l.groups, l.o); return x.length ? `${t} / ${x.join(' / ')}` : t; };
const optText0 = (l) => {
  const f = flagsOf(l.kind), o = l.o;
  if (f.custom || f.ov) return [...(f.size ? [o.upsize ? 'XL' : 'L'] : []), ...(f.hot ? [o.hot ? 'Nóng' : 'Lạnh'] : []), ...(f.milk ? [o.milk ? 'Yến mạch' : 'Sữa tươi'] : []), f.sweet ? `${pctOf(o.sweet)} ngọt` : 'Không đường', ...(f.cafe ? [`${o.cafe || 100} cafe`] : [])].join(' / ');
  if (f.milk) return [o.milk ? 'Yến mạch' : 'Sữa tươi', `Ngọt ${pctOf(o.sweet)}`].join(' / ');
  return [o.upsize ? 'XL' : 'L', o.hot ? 'Nóng' : 'Lạnh', f.sweet ? `${pctOf(o.sweet)} ngọt` : 'Không đường', ...(f.cafe ? [`${o.cafe || 100} cafe`] : [])].join(' / ');
};
const sameLine = (a, b) => a.menuId === b.menuId && optText(a) === optText(b);
const unitOf = (l) => (flagsOf(l.kind).milk && l.o.milk && l.oat ? l.oat : l.price) + (l.o.upsize ? l.extra : 0) + gExtra(l.groups, l.o) + opExtra(l.op, l.o);
const lineOf = (m, o = O0, qty = 1) => ({ menuId: m.id, name: m.name, kind: kindOfItem(m), price: m.price, ...(typeof m.oatPrice === 'number' ? { oat: m.oatPrice } : {}), extra: extraOf(m), ...(groupsOf(m).length ? { groups: groupsOf(m) } : {}), ...(m.optPrice ? { op: m.optPrice } : {}), qty, o: { ...o } });
const mergeLines = (ls) => ls.reduce((acc, l) => {
  const j = acc.findIndex((x) => sameLine(x, l));
  if (j < 0) acc.push(l); else acc[j] = { ...acc[j], qty: Math.min(99, acc[j].qty + l.qty) };
  return acc;
}, []);
const SHORT = { den: 'Đen', nau: 'Nâu', bac: 'Bạc', cacao: 'Cacao', camcha: 'Camcha' };
const shortOf = (name) => SHORT[kindOf(name)] || name;


// branch: đối tác đặt hộ khách (ghi nợ hoặc tiền mặt, không dùng ví, không ghi sổ quán)
export default function OrderTab({ menu, users, orders, onTrack, onOpenOrder, onPay, dive, shop = {}, branch }) {
  // quán bật Hết hàng hoặc đang ngoài giờ mở cửa: 3 món hiện Hết hàng, không mở được món
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  // món của quán theo giờ của quán, món của đối tác theo giờ của đối tác đó (giờ quán không ảnh hưởng món đối tác)
  const [brs, setBrs] = useState([]);
  useEffect(() => { if (!branch) return watchBranches(setBrs, () => {}); }, [branch]);
  const brOf = (slug) => (branch && branch.slug === slug ? branch : brs.find((b) => b.slug === slug));
  const closedOf = (m) => (m && m.branch ? branchClosed(brOf(m.branch)) : shopClosed(shop));
  const lineClosed = (l) => closedOf(menu.find((m) => m.id === l.menuId));
  useEffect(() => {
    if (!Object.keys(shop).length) return;
    try { shop.startDrink ? localStorage.setItem('coong-start', shop.startDrink) : localStorage.removeItem('coong-start'); } catch (e) {}
  }, [shop.startDrink, shop]);
  const { toast } = useUI();
  const [customer, setCustomer] = useKept('o-customer', null);
  const [lines, setLines] = useKept('o-lines', []); // { menuId, name, kind, price, extra, qty, o }
  const [page, setPage] = useKept('o-page', null, (p) => (typeof p === 'string' && ['cart', 'pay', 'pick', 'notif', 'newCustomer'].includes(p)) || (p && (typeof p.detail === 'number' || p.edit)) ? p : null, 'o-'); // { detail } | cart | pay | pick | newCustomer | { edit } | { done } | notif
  const [pay, setPay] = useKept('o-pay', 'debt');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(-1); // dòng đang chỉnh trong giỏ
  const homeRef = useRef(null);
  const [wallets, setWallets] = useState({}); // số dư ví tiền của từng khách
  useEffect(() => (branch ? undefined : watchWallets(setWallets, () => {})), [branch]);
  const bal = customer ? wallets[customer.phone] || 0 : 0;

  const items = menu
    .filter((m) => m.active !== false)
    .sort((a, b) => {
      const ia = ORDER.indexOf(kindOfItem(a)), ib = ORDER.indexOf(kindOfItem(b));
      return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
    });
  // link /admin/menu/bac: mở thẳng món đó
  useEffect(() => {
    if (!dive || !items.length) return;
    const i = items.findIndex((m) => kindOfItem(m) === dive.kind);
    if (i >= 0) setPage({ detail: i });
  }, [dive, menu]); // eslint-disable-line react-hooks/exhaustive-deps
  // món hết hàng: quán đang tạm hết/ngoài giờ mở cửa, hoặc món đã tắt trong menu
  const isSold = (l) => !!lineClosed(l) || !menu.some((m) => m.id === l.menuId && m.active !== false);
  const qtyOf = (id) => lines.filter((l) => l.menuId === id).reduce((n, l) => n + l.qty, 0);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((n, l) => n + unitOf(l) * l.qty, 0);

  const addLine = (l) => setLines((ls) => mergeLines([...ls, l]));
  const setQty = (i, d) => setLines((ls) => ls.flatMap((l, k) => (k !== i ? [l] : l.qty + d > 0 ? [{ ...l, qty: Math.min(99, l.qty + d) }] : [])));
  const openCart = () => setPage('cart');

  const drinkText = [...new Set(['den', 'nau', 'bac', 'cacao', 'camcha', ...lines.map((l) => l.kind).filter(Boolean)])].map((k) => [k, lines.filter((l) => l.kind === k).reduce((n, l) => n + l.qty, 0)]).filter((x) => x[1] > 0).map(([k, n]) => `${n} ${SHORT[k] || (customOf(k) || {}).name || ''}`).join(' / ') || `${count}`;

  // Giỏ có món của quán và món đối tác thì tách thành đơn riêng cho từng bên (mỗi bên tự quản lý đơn của mình)
  const branchName = (slug) => (brs.find((b) => b.slug === slug) || {}).name;
  const ownerOf = (l) => (menu.find((m) => m.id === l.menuId) || {}).branch || '';
  // món của đối tác không ghi nợ được (như app khách): ẩn Ghi nợ, đang chọn Ghi nợ thì chuyển sang Chuyển khoản / Tiền mặt
  const noDebt = lines.some((l) => ownerOf(l));
  useEffect(() => { if (noDebt && pay === 'debt') setPay('cash'); }, [noDebt, pay]);
  const place = async () => {
    if (!customer) return toast('Chọn khách');
    if (!lines.length || busy) return;
    if (pay === 'wallet' && total > bal) return toast('Không đủ tiền trong ví');
    const groups = [];
    lines.forEach((l) => { const k = ownerOf(l); const g = groups.find((x) => x.owner === k); if (g) g.lines.push(l); else groups.push({ owner: k, lines: [l] }); });
    // ví khách là của quán: món đối tác không trả bằng ví
    if (pay === 'wallet' && groups.some((g) => g.owner)) return toast('Món của đối tác không trả bằng ví được');
    if (pay === 'debt' && groups.some((g) => g.owner)) return toast('Món của đối tác không ghi nợ được');
    setBusy(true);
    const mk = (g) => {
      // đối tác đặt món của quán: phần đó ghi nợ để quán tự thu
      const p = branch && !g.owner ? 'debt' : pay;
      const sum = g.lines.reduce((n, l) => n + unitOf(l) * l.qty, 0);
      const order = {
        customerPhone: customer.phone,
        customerName: customer.name,
        items: g.lines.map((l) => ({
          menuId: l.menuId, name: l.name, ...(l.kind ? { drink: l.kind } : {}), price: unitOf(l), cost: 0, quantity: l.qty,
          sweetness: flagsOf(l.kind).sweet ? `${pctOf(l.o.sweet)} ngọt` : 'Không đường',
          ...(flagsOf(l.kind).milk ? { milk: l.o.milk ? 'Yến mạch' : 'Sữa tươi' } : {}),
          ice: `${l.o.cafe || 100} cafe`, caffeine: l.o.upsize ? 'Size XL' : 'Size L', temp: l.o.hot ? 'Nóng' : 'Lạnh',
          ...(gText(l.groups, l.o).length ? { extras: gText(l.groups, l.o).join(', ') } : {}),
          opts: { ...l.o },
        })),
        note: note.trim(),
        totalAmount: sum,
        status: 'completed',
        paid: p !== 'debt',
        payMethod: p,
        ...(branch ? { byBranch: branch.slug } : { byShop: true }), // chủ quán đặt hộ khách: đơn chưa thanh toán không trừ Ví của quán
      };
      if (p !== 'debt') { order.paymentStatus = 'confirmed'; order.paidAt = new Date().toISOString(); }
      return order;
    };
    try {
      const made = [];
      for (const g of groups) {
        const order = mk(g);
        const r = await createOrder(order);
        made.push({ ...r, owner: g.owner });
        // sổ thu chi của quán chỉ ghi đơn món của quán do chủ quán đặt
        if (!branch && !g.owner && order.paid && order.payMethod !== 'wallet') await recordPaidOrder({ ...order, id: r.id }, `#${String(r.no).padStart(4, '0')}`).catch(() => {});
      }
      const mine = made.find((r) => (branch ? r.owner === branch.slug : !r.owner)) || made[0];
      const moved = made.filter((r) => r !== mine).map((r) => `#${String(r.no).padStart(4, '0')} cho ${r.owner ? (branchName(r.owner) || 'đối tác') : 'quán'}`);
      if (moved.length) toast(`Đã tách đơn: ${moved.join(', ')}`, true);
      // đơn duy nhất là của đối tác (chủ quán đặt món đối tác): báo đơn đã chuyển cho đối tác
      if (!branch && made.length === 1 && made[0].owner) toast(`Đơn đã chuyển cho ${branchName(made[0].owner) || 'đối tác'} xử lý`, true);
      setPage({ done: { id: mine.id, no: mine.no, drinks: drinkText, customer: customer.name, method: PAY_NAME[pay], total } });
      setLines([]); setPay('debt'); setNote(''); setCustomer(null); setSheet(-1);
    } catch (e) { toast(e && e.code === 'wallet/insufficient' ? 'Không đủ tiền trong ví' : errText(e)); }
    setBusy(false);
  };

  if (page && page.done) return <Done d={page.done} onTrack={() => { setPage(null); onTrack && onTrack(page.done.id); }} onMore={() => setPage(null)} />;
  if (page === 'newCustomer') {
    return <NewCustomer kp="o" users={users} onBack={() => setPage('pick')} onCreated={(u) => { setCustomer(u); setPage('pay'); }} />;
  }
  if (page && page.edit) {
    const done = (u) => { setCustomer((c) => (c && c.phone === page.edit.phone ? (u ? { ...c, ...u } : null) : c)); setPage('pick'); };
    return <EditCustomerForm kp="o" customer={page.edit} onBack={() => setPage('pick')} onSaved={done} onDeleted={() => done(null)} canDelete={!branch} info={{ slug: branch ? branch.slug : undefined, wallet: !branch }} onOpenOrder={onOpenOrder} />;
  }
  if (page === 'pick') {
    return (
      <CustomerPicker
        users={users} selected={customer} onBack={() => setPage('pay')}
        onPick={(u) => { setCustomer(u); setPage('pay'); }}
        onAdd={() => setPage('newCustomer')} onEdit={(u) => setPage({ edit: { phone: u.phone, ...users[u.phone] } })}
        info={{ slug: branch ? branch.slug : undefined, wallet: !branch }}
      />
    );
  }
  if (page === 'notif') return <Notifs orders={orders} onPay={onPay} onBack={() => setPage(null)} onOpen={(id) => { setPage(null); onTrack && onTrack(id); }} />;
  if (page === 'pay') {
    return (
      <Page
        title="Thanh toán"
        onBack={() => setPage('cart')}
        footer={(
          <div className="o-total">
            <div className="o-sum"><span>Giá chỉ</span><b className="y">{fmt(total)}</b></div>
            <Btn onClick={place} disabled={busy || !lines.length}>{busy ? 'Đang đặt...' : 'Đặt hàng'}</Btn>
          </div>
        )}
      >
        <div className="o-paywrap">
        <div className="a-card o-sum-card">
          {lines.map((l, i) => (
            <div key={i} className="o-pl">
              <span className="o-pth">{cupOf(l.kind) ? <img src={cupOf(l.kind)} alt="" draggable="false" /> : <Sym id="i-cup" size={28} />}</span>
              <div className="o-pnm">
                <b className="a-t">{qtyText(l.qty)} x {shortOf(l.name)}</b>
                <span className="a-s">{optText(l)}</span>
              </div>
              <b className="a-t a-num">{fmt(unitOf(l) * l.qty)}</b>
            </div>
          ))}
        </div>
        <button className="a-card h o-cust" onClick={() => setPage('pick')} aria-label="Chọn khách">
          <span className="grow o-clabel">Khách hàng</span>
          <b className={`a-t ${customer ? '' : 'y'}`}>{customer ? customer.name : 'Chọn khách'}</b>
          <span className="m"><Icon n="right" size={24} /></span>
        </button>
        <div className="o-methods" role="radiogroup">
          {[...METHODS.filter(([k]) => !(noDebt && k === 'debt')), ...(branch ? [] : [['wallet', `Ví tiền: ${fmt(bal)}`, 'i-wallet']])].map(([k, label, sym]) => (
            <button key={k} className={`o-method ${pay === k ? 'on' : ''}`} role="radio" aria-checked={pay === k} onClick={() => setPay(k)}>
              <Sym id={sym} size={24} />
              <span className="grow">{label}</span>
              <i />
            </button>
          ))}
        </div>
        <label className="a-card w-notecard">
          <textarea
            className="w-note" rows={2} value={note} maxLength={300} placeholder="Ghi chú" aria-label="Ghi chú"
            ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }}
            onChange={(e) => setNote(e.target.value.slice(0, 300))}
          />
        </label>
        </div>
      </Page>
    );
  }
  if (page === 'cart') {
    const cur = sheet >= 0 ? lines[sheet] : null;
    return (
      <div
        className="a-page a-xr o-cartpg"
        style={{ touchAction: 'pan-y' }}
        onPointerDown={(e) => { cartSw = e.target.closest('button,input,textarea,.o-line') ? null : { x: e.clientX, y: e.clientY }; }}
        onPointerMove={(e) => { if (cartSw && e.clientX - cartSw.x > 70 && e.clientX - cartSw.x > Math.abs(e.clientY - cartSw.y) * 1.4) { cartSw = null; setSheet(-1); setPage(null); } }}
        onPointerUp={() => { cartSw = null; }}
        onPointerCancel={() => { cartSw = null; }}
      >
        <button className="a-back" onClick={() => { setSheet(-1); setPage(null); }} aria-label="Đóng giỏ hàng"><Sym id="i-close" size={28} /></button>
        <h1 className="a-title">Giỏ hàng</h1>
        {lines.length === 0 ? (
          <div className="o-cempty">
            <div className="eico"><Sym id="i-bag" size={40} /></div>
            <h3>Giỏ hàng trống</h3>
          </div>
        ) : (
          <>
            <div className="a-body o-clist">
              {lines.map((l, i) => (
                <div key={i} className="o-citem">
                  <button className="o-cthumb" onClick={() => setSheet(i)} aria-label={`Sửa ${l.name}`}>{cupOf(l.kind) ? <img src={cupOf(l.kind)} alt="" draggable="false" /> : <Sym id="i-cup" size={36} />}</button>
                  <div className="o-cinfo">
                    <div className="o-chead">
                      <b className="o-cname">{shortOf(l.name)}</b>
                      <span className="o-cprice a-num">{fmt(unitOf(l) * l.qty)}</span>
                    </div>
                    <button className="o-copt" onClick={() => setSheet(i)}><span>{optText(l)}</span><Sym id="i-caret" size={16} /></button>
                    <div className="o-crow">
                      <span className="o-cqty">
                        <button className="o-cpm" onClick={() => setQty(i, -1)} aria-label={`Bớt ${l.name}`}><Sym id="i-minus" size={20} /></button>
                        <span>{l.qty}</span>
                        <button className="o-cpm" onClick={() => setQty(i, 1)} aria-label={`Thêm ${l.name}`}><Sym id="i-plus" size={20} /></button>
                      </span>
                      <button className="o-cdel" onClick={() => setQty(i, -l.qty)} aria-label={`Xóa ${l.name}`}>Xóa</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="a-foot">
              <div className="o-total">
                <div className="o-sum"><span>Giá chỉ</span><b className="y">{fmt(total)}</b></div>
                <Btn disabled={lines.some(isSold)} onClick={() => { const out = lines.find(isSold); if (out) return toast(lineClosed(out) || `${shortOf(out.name)} đã hết hàng, bỏ món này khỏi giỏ nhé`); setPage('pay'); }}>Đặt hàng</Btn>
              </div>
            </div>
          </>
        )}
        {cur && (
          <EditSheet
            line={cur}
            onClose={() => setSheet(-1)}
            onDelete={() => { setLines((ls) => ls.filter((_, k) => k !== sheet)); setSheet(-1); }}
            onSave={(o) => { setLines((ls) => mergeLines(ls.map((l, k) => (k === sheet ? { ...l, o } : l)))); setSheet(-1); toast('Đã cập nhật món', true); }}
          />
        )}
      </div>
    );
  }

  const unread = orders.filter((o) => o.status === 'pending').length;
  const drinks = items.map(drinkOf);
  const det = page && page.detail != null ? drinks[page.detail] : null;
  return (
    <>
      <DrinkHome ref={homeRef} startId={Object.keys(shop).length ? (shop.startDrink || '') : (() => { try { return localStorage.getItem('coong-start') || ''; } catch (e) { return ''; } })()} items={drinks} count={count} unread={unread} onCart={openCart} onBell={() => setPage('notif')} sold={(m) => !!closedOf(m)} soldText={(m) => (shop.soldOut && !(m && m.branch) ? (shop.soldText || '').trim().slice(0, 25) : '')} onOpen={(i) => setPage({ detail: i })} />
      {det && (
        <DrinkDetail
          item={det} index={page.detail} items={drinks} onIndex={(i) => setPage({ detail: i })} home={homeRef.current} count={count}
          onClose={() => setPage(null)} onCart={openCart} soldOut={!!closedOf(det.m)}
          onAdd={({ o, qty }) => { addLine(lineOf(det.m, o, qty)); toast(`Đã thêm ${qtyText(qty)} ${shortOf(det.m.name)}`, true); }}
          onBuy={({ o, qty }) => { addLine(lineOf(det.m, o, qty)); setPage('pay'); }}
        />
      )}
    </>
  );
}

// Nhóm nút chọn: size, nóng/lạnh, ngọt, cafe (dùng ở Chi tiết và ở sheet sửa món)
function Opts({ kind, o, set, cls, groups }) {
  const f = flagsOf(kind);
  const pick = (k, v) => set({ ...o, [k]: v });
  const chip = (k, v, label, content, solo) => (
    <button key={v} className={`${cls} ${solo || (o[k] || 0) === v ? 'on' : ''}`} onClick={() => (solo ? null : pick(k, v))} aria-label={label} aria-pressed={solo || (o[k] || 0) === v}>{content}</button>
  );
  return (
    <>
      {f.size && <div className="op" data-k="upsize"><div>{chip('upsize', 0, 'Size L', <Sym id="i-sizeL" size={44} />)}{chip('upsize', 1, 'Size XL', <Sym id="i-sizeXL" size={44} />)}</div></div>}
      {f.hot && <div className="op" data-k="hot"><div>{chip('hot', 0, 'Lạnh', <Sym id="i-snow" size={22} />)}{chip('hot', 1, 'Nóng', <Sym id="i-flame" size={24} />)}</div></div>}
      {f.cafe && <div className="op" data-k="cafe"><label>Cafe</label><div>{chip('cafe', 0, 'Cafe 100%', '100')}{chip('cafe', 50, 'Cafe 50%', '50')}</div></div>}
      {f.sweet && <div className="op" data-k="sweet"><label>Ngọt</label><div>{chip('sweet', 0, 'Ngọt 100%', '100')}{chip('sweet', 50, 'Ngọt 50%', '50')}{(kind === 'bac' || f.custom || f.ov) && chip('sweet', 1, 'Ngọt 0%', '0')}</div></div>}
      {f.milk && <div className="op" data-k="milk"><label>Sữa</label><div style={{ flexDirection: 'column', alignItems: 'flex-start' }}>{['Sữa tươi', 'Yến mạch'].map((t, v) => <button key={v} style={{ width: 'auto', padding: '0 14px' }} className={`${cls} ${(o.milk || 0) === v ? 'on' : ''}`} onClick={() => pick('milk', v)} aria-pressed={(o.milk || 0) === v}>{t}</button>)}</div></div>}
      {(groups || []).map((gr, gi) => { const sel = (o.g && o.g[gi]) || 0; const setG = (v) => { const g = [...(o.g || [])]; while (g.length < groups.length) g.push(0); g[gi] = v; set({ ...o, g }); };
        return <div className="op" data-k={'g' + gi} key={'g' + gi}><label>{gr.name}</label><div style={{ flexDirection: 'column', alignItems: 'flex-start' }}>{(gr.items || []).map((it, v) => <button key={v} style={{ width: 'auto', padding: '0 14px' }} className={`${cls} ${sel === v ? 'on' : ''}`} onClick={() => setG(v)} aria-pressed={sel === v}>{it.name}</button>)}</div></div>; })}
      {kind === 'den' && !f.ov && <div className="op" data-k="sweet"><label>Ngọt</label><div>{chip('sweet', 1, 'Ngọt 0%', '0', true)}</div></div>}
    </>
  );
}

// Sheet sửa món trong giỏ: đổi biến thể, xoá khỏi giỏ hoặc lưu lại
function EditSheet({ line, onClose, onDelete, onSave }) {
  const [o, setO] = useState({ ...line.o });
  return (
    <div className="o-sheetbg" onClick={onClose}>
      <div className="o-sheet" role="dialog" aria-label="Chỉnh món" onClick={(e) => e.stopPropagation()}>
        <div className="o-handle" />
        <div className="o-ehead">
          <span className="o-cthumb sm">{cupOf(line.kind) ? <img src={cupOf(line.kind)} alt="" draggable="false" /> : <Sym id="i-cup" size={32} />}</span>
          <b>{shortOf(line.name)}</b>
        </div>
        <div className="o-egrid"><Opts kind={line.kind} o={o} set={setO} cls="o-echip" groups={line.groups} /></div>
        <div className="o-eacts">
          <Btn kind="danger" onClick={onDelete}>Xoá khỏi giỏ</Btn>
          <Btn onClick={() => onSave(o)}>Lưu lại</Btn>
        </div>
      </div>
    </div>
  );
}

const NT = {
  pending: ['chờ xác nhận', 'wait'],
  brewing: ['được chế', 'brew'],
  completed: ['xong', 'done'],
  cancelled: ['huỷ', 'cancel'],
};
const NTEXT = {
  pending: (c) => `Đơn ${c} đang chờ xác nhận`,
  brewing: (c) => `Đơn ${c} đang được chế`,
  completed: (c) => `Đơn ${c} đã xong`,
  cancelled: (c) => `Đơn ${c} đã huỷ`,
};
const agoText = (d) => {
  if (!d) return '';
  const m = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  if (m < 1) return 'Vừa xong';
  if (m < 60) return `${m} phút trước`;
  if (m < 24 * 60) return `${Math.round(m / 60)} giờ trước`;
  return `${dmy(d)}, ${hm(d)}`;
};

// Thông báo: trạng thái các đơn gần đây
// Khách bấm "Thanh toán" ở trang Tài khoản: các đơn chuyển sang "awaiting"; gom theo khách để chủ quán xác nhận
export const claimGroups = (orders) => {
  const m = {};
  orders.filter((o) => o.paymentStatus === 'awaiting' && !o.paid && o.status !== 'cancelled').forEach((o) => {
    const g = (m[o.customerPhone] = m[o.customerPhone] || { phone: o.customerPhone, name: o.customerName, n: 0, total: 0, at: null });
    g.n += 1; g.total += o.totalAmount || 0;
    const d = timeOf(o); if (d && (!g.at || d > g.at)) g.at = d;
  });
  return Object.values(m).sort((a, b) => (b.at || 0) - (a.at || 0));
};

export function Notifs({ orders, onBack, onOpen, onPay }) {
  const [list, more] = useMore(orders, 0);
  const claims = claimGroups(orders);
  return (
    <Page title="Thông báo" onBack={onBack} closeIcon>
      {claims.map((g) => (
        <button key={`claim-${g.phone}`} className="o-nrow wait new" onClick={() => onPay && onPay(g.phone)}>
          <span className="ni"><Sym id="i-verified" size={20} /></span>
          <div><b>Khách hàng báo đã thanh toán</b><small>{g.name} · {g.n} đơn · {fmt(g.total)}</small></div>
        </button>
      ))}
      {list.map((o) => {
        const k = NT[o.status] ? o.status : 'pending';
        return (
          <button key={o.id} className={`o-nrow ${NT[k][1]} ${k === 'pending' ? 'new' : ''}`} onClick={() => onOpen(o.id)}>
            <span className="ni"><Sym id={k === 'cancelled' ? 'i-x' : 'i-cup'} size={20} /></span>
            <div><b>{NTEXT[k](orderCode(o))}</b><small>{agoText(timeOf(o))}</small></div>
          </button>
        );
      })}
      {more}
      {list.length === 0 && claims.length === 0 && <Empty icon="bell" title="Chưa có thông báo" text="Trạng thái đơn hàng sẽ được báo ở đây." />}
    </Page>
  );
}

// Màn Đặt hàng thành công: cùng hiệu ứng với app khách
function Done({ d, onTrack, onMore }) {
  const root = useRef(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const an = [];
    const run = (n, kf, o) => n && an.push(n.animate(kf, o));
    run(el.querySelector('circle'), [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 560, easing: 'cubic-bezier(.34,1.7,.5,1)', fill: 'backwards' });
    run(el.querySelector('path'), [{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 460, delay: 280, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'both' });
    run(el.querySelector('.o-ring'), [{ transform: 'scale(.6)', opacity: 1 }, { transform: 'scale(1.6)', opacity: 0 }], { duration: 1400, delay: 300, easing: 'ease-out', iterations: 3, fill: 'both' });
    el.querySelectorAll('[data-s]').forEach((r, k) => run(r, [{ opacity: 0, transform: 'translateY(16px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 120 + k * 45, easing: 'cubic-bezier(.34,1.4,.64,1)', fill: 'backwards' }));
    const stopFx = fireworks(el);
    return () => { an.forEach((a) => a.cancel()); stopFx(); };
  }, []);
  return (
    <div className="a-page o-done" ref={root}>
      <div className="o-glow" aria-hidden="true" />
      <div className="o-ok" aria-hidden="true">
        <div className="o-ring" />
        <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="46" fill="#fc0" style={{ transformOrigin: '60px 60px' }} /><path d="M40 61l13 13 27-29" fill="none" stroke="#000" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" pathLength="100" strokeDasharray="100" /></svg>
      </div>
      <h1 className="a-title" data-s>Đặt hàng thành công</h1>
      <p className="a-sub" data-s>Mã đơn {orderCode({ no: d.no, id: d.id })}</p>
      <div className="a-card o-donecard" data-s>
        <div className="a-kv"><span>Khách hàng</span><b>{d.customer}</b></div>
        <div className="a-kv"><span>Đồ uống</span><b>{d.drinks}</b></div>
        <div className="a-kv"><span>Phương thức</span><b>{d.method}</b></div>
        <div className="a-kv tot"><span>Tổng</span><b>{fmt(d.total)}</b></div>
      </div>
      <div className="o-done-act" data-s>
        <Btn onClick={onTrack}>Theo dõi</Btn>
        <Btn kind="ghost" onClick={onMore}>Về trang chủ</Btn>
      </div>
    </div>
  );
}
