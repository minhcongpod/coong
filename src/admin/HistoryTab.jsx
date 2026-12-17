import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { updateOrder, cancelOrderRefund, cancelBranchDirect, markPaid, markUnpaid, markPaidBranch, markUnpaidBranch, deleteOrder, deleteOrderBranch, confirmCancelledPaid, watchOrder } from '../db';

// Đối tác chỉ tự xác nhận thanh toán đơn chỉ có món của đối tác (không có món của quán)
const payable = (o, branch) => !branch || o.hasShop === false;
const payOf = (o, branch) => (branch ? markPaidBranch(o) : markPaid(o, orderCode(o))).then(() => tellCustomer(o, { paid: true }, 0, branch));
const unpayOf = (o, branch) => (branch ? markUnpaidBranch(o) : markUnpaid(o));
// Huỷ đơn: quán huỷ kèm hoàn tiền vào ví khách nếu đơn đã trả. Đối tác (đơn chỉ có món đối tác) huỷ đơn đã trả thì
// ghi Đã hoàn và tự trả tiền trực tiếp cho khách, không qua ví của quán; đơn có cả món của quán chỉ huỷ được khi chưa thanh toán
const cancelOf = (o, branch) => (!branch ? cancelOrderRefund(o)
  : payable(o, branch) ? cancelBranchDirect(o) : updateOrder(o.id, { status: 'cancelled' }).then(() => 0));
const canCancel = (o, branch) => payable(o, branch) || !o.paid;
import { APP_URL, tgToCustomer, tgDebtText, tgDebt } from '../telegram';
import { Icon, Sym, Page, Btn, fmt, hm, dmy, timeOf, payLabel, payState, orderCode, kindOf, cupOf, STATUS, useUI, errText, BellBtn, useKept, OlderBtn } from './ui.jsx';

const FILTERS = [['all', 'Tất cả'], ['pending', 'Chờ xác nhận'], ['brewing', 'Đang chế'], ['completed', 'Hoàn thành'], ['cancelled', 'Hủy']];
const LIST_LABEL = { brewing: 'Đang chế' };
const MENU_ORDER = ['den', 'nau', 'bac', 'cacao', 'camcha'];
const SHORT = { den: 'Đen', nau: 'Nâu', bac: 'Bạc', cacao: 'Cacao', camcha: 'Camcha' };
// "3 Đen / 3 Nâu / 3 Bạc": mỗi loại một lần, theo thứ tự Đen, Nâu, Bạc
export const summary = (o, sep = ' / ') => {
  const by = new Map(), names = new Map();
  (o.items || []).forEach((x) => { const k = x.drink || kindOf(x.name) || x.name; by.set(k, (by.get(k) || 0) + (x.quantity || 1)); if (!names.has(k) && x.name) names.set(k, x.name); });
  const rank = (k) => { const i = MENU_ORDER.indexOf(k); return i < 0 ? 99 : i; };
  // món tự thêm: mã kind (vd mmxlad5kv) không có tên ngắn, dùng tên món trong đơn
  return [...by].sort((a, b) => rank(a[0]) - rank(b[0])).map(([k, n]) => `${n} ${SHORT[k] || names.get(k) || k}`).join(sep);
};

// nhóm theo thời gian: Hôm nay, Hôm qua, 7 ngày trước, Cũ hơn
const groupOf = (d) => {
  if (!d) return 'Cũ hơn';
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const days = Math.round((t - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  return days <= 0 ? 'Hôm nay' : days === 1 ? 'Hôm qua' : days <= 7 ? '7 ngày trước' : 'Cũ hơn';
};

const qtyText = (n) => String(n).padStart(2, '0');
const itemNames = (o) => [...new Set((o.items || []).map((x) => x.name))].join(', ');
const itemQty = (o) => (o.items || []).reduce((n, x) => n + (x.quantity || 1), 0);
const whenText = (d) => (!d ? '' : groupOf(d) === 'Hôm nay' || groupOf(d) === 'Hôm qua' ? hm(d) : `${hm(d)} · ${dmy(d)}`);

// Báo khách qua Telegram (bot của quán) khi quán hoặc đối tác nhận đơn (đang chế), huỷ đơn hoặc xác nhận thanh toán.
// Đối tác: ghi tên đối tác thay cho Coong; đơn đã trả bị huỷ thì đối tác tự hoàn tiền trực tiếp; không kèm nhắc nợ (đối tác không xem hết đơn của khách)
export const tellCustomer = async (o, patch, refunded = 0, branch = null) => {
  const its = summary(o, ', ');
  const link = `${APP_URL}/order/${orderCode(o)}`;
  const who = branch ? branch.name || 'Đối tác' : 'Coong';
  const debtText = async () => (branch ? '' : tgDebtText(o.customerPhone));
  if (patch.status === 'brewing' && o.status !== 'brewing') tgToCustomer(o.customerPhone, `📣 ${who} đã xác nhận đơn hàng ${its}.${await debtText()}`, link);
  else if (patch.status === 'cancelled' && o.status !== 'cancelled') tgToCustomer(o.customerPhone, `❌ ${who} đã huỷ đơn hàng ${its} của bạn.${refunded ? (branch ? ` ${who} sẽ hoàn ${fmt(refunded)}đ trực tiếp cho bạn.` : ` Coong đã hoàn ${fmt(refunded)}đ vào ví tiền của bạn.`) : ''} Tiếc ghê, hẹn gặp lại bạn lần sau nhé!`, link);
  else if (patch.paid === true && !o.paid) {
    // còn nợ: dẫn vào trang trạng thái thanh toán; hết nợ: cảm ơn và dẫn vào menu
    const debt = branch ? { n: 0 } : await tgDebt(o.customerPhone);
    const got = `📣 ${who} đã nhận ${fmt(o.totalAmount)}đ đơn hàng ${orderCode(o)}.`;
    if (debt.n) tgToCustomer(o.customerPhone, got + debt.text, `${APP_URL}/payment`);
    else tgToCustomer(o.customerPhone, `${got} Cảm ơn bạn rất nhiều! Tiếp tục ủng hộ ${who} nhé.`, `${APP_URL}/menu`, 'Đặt hàng');
  }
};

// Tab Đơn hàng: danh sách đơn, xem chi tiết, thu tiền, nhận đơn, hoàn thành, huỷ
// Option của món (size / nóng-lạnh / ngọt / cafe) khi khác mặc định L / Lạnh / 100 ngọt / 100 cafe, để pha không nhầm
const optOf = (x) => {
  const k = x.drink || kindOf(x.name), clean = (v) => String(v || '').replace(/%/g, '');
  const ex = x.extras ? String(x.extras).split(', ') : []; // nhóm lựa chọn tự đặt
  if (k === 'camcha') return [x.milk || 'Sữa tươi', clean(x.sweetness) || '100 ngọt', ...ex];
  return [x.caffeine ? clean(x.caffeine).replace('Size ', '') : 'L', x.temp || 'Lạnh', ...(k === 'nau' || k === 'bac' || k === 'cacao' ? [clean(x.sweetness) || '100 ngọt'] : []), ...(k === 'bac' ? [clean(x.ice) || '100 cafe'] : []), ...ex];
};
const DEF_OPT = { den: ['L', 'Lạnh'], nau: ['L', 'Lạnh', '100 ngọt'], bac: ['L', 'Lạnh', '100 ngọt', '100 cafe'], cacao: ['L', 'Lạnh', '100 ngọt'], camcha: ['Sữa tươi', '100 ngọt'] };
// Chỉ liệt kê phần khác mặc định; đơn nhiều món thì thêm tên món phía trước
const diffOpts = (o) => {
  const items = o.items || [];
  return items.map((x) => {
    const def = DEF_OPT[x.drink || kindOf(x.name)] || [], d = optOf(x).filter((v, i) => v !== def[i]).join(' / ');
    return d && (items.length > 1 ? `${x.name}: ${d}` : d);
  }).filter(Boolean);
};

// branch: đối tác ngoài xem — chỉ nhận đơn / hoàn thành / huỷ đơn chưa trả; không thu tiền, hoàn tiền, xoá đơn, nhắn Telegram
export default function HistoryTab({ orders, users, loading, onGoOrder, track, unread, onBell, onClose, branch, olderAt, need = () => {}, loadingOld }) {
  const [filter, setFilter] = useState('all');
  const [openId, setOpenId] = useKept('h-open', null);
  const closeTimer = useRef(null);
  useEffect(() => { if (track) { clearTimeout(closeTimer.current); setOpenId(track.id); } }, [track]);

  const all = orders.filter((o) => filter === 'all' || o.status === filter);
  // Chỉ hiện đơn 7 ngày gần nhất (đơn đang chờ / đang pha luôn hiện); Xem thêm lùi thêm 7 ngày tính từ đơn cũ gần nhất chưa hiện
  const [shownFrom, setShownFrom] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() - 6).toISOString(); });
  const keep = (o) => (o.createdAt || '') >= shownFrom || o.status === 'pending' || o.status === 'brewing';
  const list = all.filter(keep);
  const nextAt = [olderAt || '', ...all.filter((o) => !keep(o)).map((o) => o.createdAt || '')].reduce((m, x) => (x > m ? x : m), '');
  const showOlder = () => {
    const d = new Date(nextAt), from = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 6).toISOString();
    setShownFrom(from); need(from);
  };
  // Bấm Xem thêm mà quãng vừa mở không có đơn nào hiện được (vd. đơn chỉ có món đối tác, hoặc khác bộ lọc):
  // tự lùi tiếp tới khi có đơn mới hiện ra, hoặc hết đơn cũ thì nút biến mất
  const [asked, setAsked] = useState(null); // số đơn đang hiện lúc bấm
  useEffect(() => {
    if (asked === null || loadingOld) return;
    if (list.length > asked || !nextAt) setAsked(null);
    else showOlder();
  }, [asked, loadingOld, list.length, nextAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAsked(null); }, [filter]);
  // đơn cũ chưa tải (mở từ Ví tiền): lấy riêng đơn đó theo id để vào thẳng trang chi tiết
  const loaded = openId ? orders.find((o) => o.id === openId) : null;
  const [extra, setExtra] = useState(null);
  const needExtra = !!openId && !loaded;
  useEffect(() => {
    if (!needExtra) { setExtra(null); return undefined; }
    return watchOrder(openId, (o) => setExtra(o));
  }, [openId, needExtra]);
  const open = loaded || (extra && extra.id === openId ? extra : null);
  const { toast, confirm } = useUI();
  const run = (o, patch) => (patch.status === 'cancelled' ? cancelOf(o, branch) : updateOrder(o.id, patch).then(() => 0)).then((r) => tellCustomer(o, patch, r, branch)).catch((e) => toast(errText(e)));
  const cancel = async (o) => {
    if (await confirm({ title: 'Huỷ đơn này?', ok: 'Huỷ đơn', danger: true })) run(o, { status: 'cancelled' });
  };
  // nút thanh toán ngay trên card: xác nhận hoặc hoàn tác, giống nút ở chi tiết đơn
  const collectPay = async (o) => {
    if (!(await confirm({ title: 'Xác nhận đã nhận thanh toán?', msg: `Đơn ${orderCode(o)} · ${fmt(o.totalAmount)}đ`, ok: 'Xác nhận' }))) return;
    payOf(o, branch).catch((e) => toast(errText(e)));
  };
  const undoPaid = (o) => unpayOf(o, branch).then(() => toast('Đã bỏ xác nhận thanh toán', true)).catch((e) => toast(errText(e)));

  // nhấn giữ một đơn để xoá
  const press = useRef({ t: 0, fired: false });
  const startPress = (e, o) => {
    if (!payable(o, branch) || e.target.closest('button')) return;
    const p = press.current; p.fired = false; clearTimeout(p.t);
    p.t = setTimeout(async () => {
      p.fired = true;
      if (await confirm({ title: 'Xoá đơn hàng', ok: 'Xoá đơn', danger: true })) (branch ? deleteOrderBranch(o) : deleteOrder(o.id, o)).catch((err) => toast(errText(err)));
    }, 600);
  };
  const endPress = () => clearTimeout(press.current.t);

  // các card hiện lần lượt, như app khách (lúc mở tab và mỗi lần đổi bộ lọc)
  const listRef = useRef(null);
  useEffect(() => {
    const el = listRef.current;
    if (!el || loading) return;
    const an = [...el.querySelectorAll('.h-card, .h-head')].slice(0, 12).map((r, j) => r.animate(
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
      { duration: 520, delay: 160 + j * 70, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' },
    ));
    return () => an.forEach((x) => x.cancel());
  }, [filter, loading]);

  return (
    <>
      <div className="w-head"><h1 className="a-title">Đơn hàng</h1><BellBtn n={unread} onClick={onBell} /></div>
      <FilterBar value={filter} onChange={setFilter} />
      <div className="a-body" ref={listRef}>
        {list.map((o, i) => {
          const st = STATUS[o.status] || STATUS.pending;
          const paid = payState(o) === 'paid';
          const g = groupOf(timeOf(o));
          const head = i === 0 || g !== groupOf(timeOf(list[i - 1]));
          return (
            <React.Fragment key={o.id}>
              {head && <h2 className="h-head">{g}</h2>}
            <div className="a-card h-card" role="button" tabIndex={0} onPointerDown={(e) => startPress(e, o)} onPointerUp={endPress} onPointerLeave={endPress} onPointerCancel={endPress} onPointerMove={(e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) endPress(); }} onContextMenu={(e) => e.preventDefault()} onClick={() => { if (press.current.fired) { press.current.fired = false; return; } setOpenId(o.id); }} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setOpenId(o.id); }}>
              <span className="h-info">
                <span className="a-between">
                  <b className="a-t a-ell">{summary(o)}</b>
                  <span className={`h-st ${st.cls}`}>{LIST_LABEL[o.status] || st.label}</span>
                </span>
                <span className="h-who">
                  {paid ? <span className="g"><Sym id="i-verified" size={16} /></span> : <span className="y"><Sym id="i-hourglass" size={16} /></span>}
                  <b className="a-ell">{o.customerName}</b>
                  <small>{whenText(timeOf(o))}</small>
                </span>
                {diffOpts(o).map((t, i) => <span key={i} className="h-opt">Ghi chú: {t}</span>)}
                {o.note && <span className="h-note a-ell">{o.note}</span>}
                {/* đối tác huỷ đơn đã chuyển khoản: nhắc tự hoàn tiền cho khách, nằm luôn dưới card */}
                {o.status === 'cancelled' && o.refundMethod === 'direct' && <span className="h-refund">Đã huỷ! Nhớ hoàn {fmt(o.refundAmount || o.totalAmount || 0)}đ trực tiếp cho khách nhé</span>}
              </span>
              {(o.status === 'pending' || o.status === 'brewing' || (payable(o, branch) && o.status === 'completed' && !paid && o.payMethod !== 'wallet')) && (
                <span className="h-act" onClick={(e) => e.stopPropagation()}>
                  {o.status === 'pending' && canCancel(o, branch) && <button className="h-b r sq" onClick={() => cancel(o)} aria-label="Huỷ đơn"><Icon n="x" size={28} /></button>}
                  {payable(o, branch) && o.status !== 'completed' && o.payMethod !== 'wallet' && (
                    <button className={`h-b sq ${paid ? 'yd' : 'y'}`} onClick={() => (paid ? undoPaid(o) : collectPay(o))} aria-label={paid ? 'Hoàn tác thanh toán' : 'Xác nhận thanh toán'}>
                      <Sym id={paid ? 'i-hourglass' : 'i-verified'} size={16} />
                    </button>
                  )}
                  {o.status === 'pending' && <button className="h-b w" onClick={() => run(o, { status: 'brewing' })}>Xác nhận</button>}
                  {o.status === 'brewing' && <button className="h-b w" onClick={() => run(o, { status: 'completed' })}>Hoàn thành</button>}
                  {o.status === 'completed' && o.status !== 'cancelled' && <button className="h-b y wide" onClick={() => collectPay(o)}><Sym id="i-verified" size={16} />Xác nhận thanh toán</button>}
                </span>
              )}
            </div>
            </React.Fragment>
          );
        })}
        {(asked !== null || (nextAt && !loadingOld)) && <OlderBtn busy={asked !== null} onClick={() => { setAsked(list.length); showOlder(); }} />}
        {list.length === 0 && (orders.length === 0 && !loading ? (
          <div className="a-empty">
            <div className="eico"><Sym id="i-list" size={44} /></div>
            <h3>Chưa có đơn nào</h3>
            <p>Đơn bạn đặt sẽ hiện ở đây để theo dõi và đặt lại.</p>
            <Btn className="sm" style={{ width: 'auto', marginTop: 10 }} onClick={onGoOrder}>Làm tí đê</Btn>
          </div>
        ) : <p className="a-s" style={{ textAlign: 'center', padding: 24 }}>{loading ? 'Đang tải...' : 'Không có đơn phù hợp'}</p>)}
      </div>
      {open && <OrderDetail o={open} onBack={() => {
        // quay về tab khác (vd Ví tiền): đóng chi tiết sau khi đã chuyển tab, để không nháy qua danh sách đơn hàng
        const away = onClose ? onClose() : false;
        if (away) closeTimer.current = setTimeout(() => setOpenId(null), 500);
        else setOpenId(null);
      }} users={users} branch={branch} />}
    </>
  );
}

// Bộ lọc cuộn ngang; viên trắng trượt theo tab đang chọn
function FilterBar({ value, onChange }) {
  const box = useRef(null);
  const [pill, setPill] = useState(null);
  useLayoutEffect(() => {
    const c = box.current;
    if (!c) return;
    // tab Đơn hàng có thể đang ẩn lúc đầu (rộng 0): đo lại khi thanh lọc hiện ra
    const measure = () => { const b = c.querySelector('button.on'); if (b && b.offsetWidth) setPill({ w: b.offsetWidth, x: b.offsetLeft }); };
    measure();
    const b = c.querySelector('button.on');
    if (b && b.offsetWidth) c.scrollTo({ left: Math.max(0, b.offsetLeft - 24), behavior: 'smooth' });
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
  }, [value]);
  return (
    <div className="h-seg" role="tablist" ref={box}>
      {pill && <i style={{ width: pill.w, transform: `translateX(${pill.x}px)` }} />}
      {FILTERS.map(([k, label]) => (
        <button key={k} className={k === value ? 'on' : ''} role="tab" aria-selected={k === value} onClick={() => onChange(k)}>{label}</button>
      ))}
    </div>
  );
}

function OrderDetail({ o, onBack, users, branch }) {
  const { toast, confirm } = useUI();
  const pay = payState(o);
  const paid = pay === 'paid';
  const run = (patch) => (patch.status === 'cancelled' ? cancelOf(o, branch) : updateOrder(o.id, patch).then(() => 0)).then((r) => tellCustomer(o, patch, r, branch)).catch((e) => toast(errText(e)));
  const cancel = async () => {
    if (await confirm({ title: 'Huỷ đơn này?', ok: 'Huỷ đơn', danger: true })) {
      await run({ status: 'cancelled' });
      onBack();
    }
  };
  // bấm là đổi luôn: xác nhận thanh toán (nút vàng đậm) hoặc hoàn tác (nút vàng mờ)
  const collect = () => payOf(o, branch).catch((e) => toast(errText(e)));
  const undoPaid = () => unpayOf(o, branch).then(() => toast('Đã bỏ xác nhận thanh toán', true)).catch((e) => toast(errText(e)));
  // đơn đã huỷ nhưng khách báo đã chuyển khoản và quán chưa xác nhận: xác nhận đã nhận tiền thì hoàn vào ví khách
  const confirmRefund = async () => {
    if (!(await confirm({ title: `Xác nhận đã nhận ${fmt(o.totalAmount)}đ và hoàn vào ví khách?`, ok: 'Xác nhận' }))) return;
    try {
      const r = await confirmCancelledPaid(o, orderCode(o));
      tgToCustomer(o.customerPhone, `📣 Coong đã nhận ${fmt(r)}đ đơn hàng ${orderCode(o)} đã huỷ và hoàn vào ví tiền của bạn.`, `${APP_URL}/account`);
      toast(`Đã hoàn ${fmt(r)}đ vào ví khách`, true);
    } catch (e) { toast(errText(e)); }
  };
  const viaWallet = o.payMethod === 'wallet' || !payable(o, branch); // trả bằng ví: tiền đã trừ từ ví nên không có nút xác nhận thanh toán; đối tác không thu tiền trong app

  const cancelled = o.status === 'cancelled';
  const steps = cancelled
    ? [['placed', 'Đã đặt'], ['cancelled', 'Đã huỷ']]
    : [['pending', 'Chờ xác nhận'], ['brewing', 'Đang chế'], ['completed', 'Hoàn thành']];
  const cur = cancelled ? 1 : steps.findIndex(([k]) => k === o.status);
  // một màu theo trạng thái hiện tại, giống app khách: vàng chờ, xanh dương đang chế, xanh lá hoàn thành, đỏ đã huỷ
  // màu theo trạng thái và màu vòng sáng nhấp nháy ở bước hiện tại, như app khách
  const [sc, cg] = cancelled ? ['#ff383c', 'rgba(255,56,60,.45)'] : o.status === 'pending' ? ['#fc0', 'rgba(255,204,0,.45)'] : o.status === 'brewing' ? ['#00c0e8', 'rgba(0,192,232,.45)'] : ['#34c759', 'rgba(52,199,89,.45)'];
  const d = timeOf(o);

  // nút xác nhận / hoàn tác thanh toán: dùng cho đơn chờ xác nhận, đang chế, hoàn thành (đơn trả bằng ví thì không có)
  const payBtn = (compact) => (cancelled ? null :
    <Btn kind={paid ? 'yellow dim' : 'yellow'} onClick={paid ? undoPaid : collect}
      aria-label={paid ? 'Hoàn tác thanh toán' : 'Xác nhận thanh toán'}
      style={compact ? { flex: 'none', width: 60, padding: 0 } : undefined}>
      {paid ? <Sym id="i-hourglass" size={20} /> : <Sym id="i-verified" size={20} />}
      {!compact && (paid ? 'Hoàn tác thanh toán' : 'Xác nhận thanh toán')}
    </Btn>
  );
  let footer = null;
  if (o.status === 'pending') {
    footer = (
      <div style={{ display: 'flex', gap: 10 }}>
        {viaWallet
          ? (!canCancel(o, branch) ? null : <Btn kind="danger" onClick={cancel} aria-label="Huỷ đơn" >Hủy đơn</Btn>)
          : <Btn kind="danger" className="xcancel" onClick={cancel} aria-label="Huỷ đơn" style={{ flex: 'none', width: 60, padding: 0 }}><Icon n="x" size={28} /></Btn>}
        {!viaWallet && payBtn(true)}
        <Btn onClick={() => run({ status: 'brewing' })}>Xác nhận</Btn>
      </div>
    );
  } else if (o.status === 'brewing') {
    footer = viaWallet
      ? <Btn onClick={() => run({ status: 'completed' })}>Hoàn thành</Btn>
      : (
        <div style={{ display: 'flex', gap: 8 }}>
          {payBtn(true)}
          <Btn onClick={() => run({ status: 'completed' })}>Hoàn thành</Btn>
        </div>
      );
  } else if (o.status === 'completed' && !viaWallet) {
    footer = payBtn(false);
  } else if (!branch && cancelled && !o.paid && !o.refunded && o.paymentStatus === 'awaiting') {
    footer = <Btn kind="yellow" onClick={confirmRefund}><Sym id="i-verified" size={20} />Xác nhận thanh toán</Btn>;
  }

  // thanh tiến trình chạy từ bước đầu tới bước hiện tại, như app khách
  // thanh chạy từ chấm đầu tới chấm hiện tại (đo theo vị trí chấm, cả khi đơn huỷ)
  const tlRef = useRef(null);
  const [bw, setBw] = useState(0);
  useEffect(() => {
    const el = tlRef.current;
    if (!el) return;
    const t = requestAnimationFrame(() => requestAnimationFrame(() => {
      const st = el.querySelectorAll('.a-st');
      if (st[cur]) setBw(st[cur].offsetLeft - st[0].offsetLeft);
    }));
    return () => cancelAnimationFrame(t);
  }, [cur, cancelled]);
  const count = (o.items || []).length;

  return (
    <Page
      onBack={onBack}
      footer={footer}
      head={(
        <>
          <div className="a-between" data-s>
            <h1 className="a-title">{orderCode(o)}</h1>
          </div>
          <p className="a-s" data-s style={{ marginBottom: 12 }}>{d ? `${hm(d)} · ${dmy(d)} · ${count} món` : ''}</p>
        </>
      )}
    >
      <div className="a-card" data-s style={{ padding: '12px 24px' }}>
        <div className="a-tl" ref={tlRef} style={{ '--c': sc, '--cg': cg }}>
          <span className="bar" style={{ width: bw }} />
          {steps.map(([k, label], i) => (
            <div key={k} className={`a-st ${i <= cur ? 'on' : ''} ${i === cur && o.status !== 'completed' && !cancelled ? 'cur' : ''}`}><i />{label}</div>
          ))}
        </div>
      </div>
      <div className="a-card" data-s style={{ gap: 0 }}>
        {(o.items || []).map((x, i) => {
          const kind = x.drink || kindOf(x.name);
          return (
            <div key={i} className="o-item">
              <span className="o-thumb">{cupOf(kind) ? <img src={cupOf(kind)} alt="" /> : <Sym id="i-cup" size={22} />}</span>
              <span className="grow" style={{ minWidth: 0 }}>
                <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <b className="a-t">{qtyText(x.quantity || 1)} x {x.name}</b>
                  <b className="a-t a-num">{fmt(x.price * (x.quantity || 1))}</b>
                </span>
                <span className="a-s" style={{ display: 'block' }}>{[x.caffeine && x.caffeine.replace('Size ', ''), x.temp, x.sweetness, (x.drink || kindOf(x.name)) === 'bac' && x.ice, x.extras].filter(Boolean).join(' / ').replace(/%/g, '')}</span>
              </span>
            </div>
          );
        })}
        {o.note && <p className="a-s" style={{ paddingTop: 6 }}>Ghi chú: {o.note}</p>}
      </div>
      <div className="a-card" data-s>
        <div className="a-kv"><span>Khách hàng</span><b>{o.customerName}</b></div>
      </div>
      <div className="a-card a-kv16" data-s style={{ gap: 0 }}>
        <div className="a-kv"><span>Phương thức</span><b>{payLabel(o)}</b></div>
        <div className="a-kv">
          <span>Thanh toán</span>
          <b className={paid ? 'g' : 'y'}>{paid ? 'Đã thanh toán' : pay === 'awaiting' ? 'Khách báo đã trả' : 'Chưa thanh toán'}</b>
        </div>
        {branch && cancelled && pay === 'awaiting' && (
          <>
            <span className="h-refund">Đơn đã huỷ mà khách báo đã trả. Nhớ chuyển lại {fmt(o.totalAmount)}đ cho khách nhé</span>
          </>
        )}
        <div className="a-kv tot"><span>Tổng</span><b>{fmt(o.totalAmount)}</b></div>
      </div>
    </Page>
  );
}
