import React, { lazy, Suspense, useState, useMemo, useEffect, useRef } from 'react';
import { updateOrder, saveTx, removeTx, recordPaidOrder, markPaid, markPaidBranch, deleteOrder, getOrderById, saveBranchTx, deleteBranchTx } from '../db';
import { CustomerPicker } from './Customers.jsx';
import { tgToCustomer, tgDebt, tgChatMap, APP_URL } from '../telegram';
import { Icon, Sym, Page, Btn, Seg, Chip, Empty, fmt, hm, timeOf, isLive, orderCode, useUI, errText, useKept, useDraft, useMore, OlderBtn } from './ui.jsx';
import { summary } from './HistoryTab.jsx';
const Summary = lazy(() => import('./Summary.jsx'));

// Icon Tổng kết lấy từ Figma (biểu đồ cột có mũi tên đi lên)
export const SummaryIcon = () => (
  <svg width="26" height="26" viewBox="14 14 24 24" fill="currentColor" aria-hidden="true">
    <path d="M37.7636 14.7214C37.5956 14.5518 37.3617 14.4642 37.1241 14.4817L33.3781 14.7556C32.9285 14.7885 32.5906 15.1796 32.6235 15.6293C32.6564 16.079 33.0477 16.4153 33.4972 16.3839L35.0537 16.27L29.5701 21.7608L23.1926 16.3601C22.8685 16.0856 22.3881 16.1055 22.0878 16.4058L14.2391 24.2546C13.9203 24.5734 13.9203 25.0903 14.2391 25.4091C14.3985 25.5685 14.6074 25.6482 14.8163 25.6482C15.0252 25.6482 15.2341 25.5685 15.3935 25.4091L22.7108 18.0917L29.0886 23.4927C29.4128 23.7674 29.8936 23.7472 30.1938 23.4466L36.1864 17.4462L36.0626 18.9411C36.0254 19.3904 36.3595 19.7847 36.8088 19.822C36.8317 19.8239 36.8544 19.8249 36.877 19.8249C37.2974 19.8248 37.6544 19.5022 37.6897 19.0759L37.9971 15.3632C38.0169 15.1254 37.9316 14.8909 37.7636 14.7214Z" />
    <path d="M21.2811 24.0777C20.9762 23.9515 20.625 24.0213 20.3914 24.2547L16.9994 27.6467C16.8463 27.7998 16.7603 28.0074 16.7603 28.2239V36.7042C16.7603 37.155 17.1257 37.5205 17.5766 37.5205H20.9687C21.4195 37.5205 21.785 37.155 21.785 36.7042V24.8319C21.785 24.5017 21.5861 24.204 21.2811 24.0777ZM20.1523 35.8879H18.393V28.5621L20.1524 26.8026L20.1523 35.8879Z" />
    <path d="M24.9385 24.2547C24.7051 24.0212 24.3541 23.9515 24.0488 24.0777C23.7439 24.2041 23.5449 24.5017 23.5449 24.832V36.7043C23.5449 37.1551 23.9104 37.5206 24.3612 37.5206H27.7533C28.2042 37.5206 28.5696 37.1551 28.5696 36.7043V28.2241C28.5696 28.0076 28.4837 27.8 28.3305 27.6469L24.9385 24.2547ZM26.937 35.8879H25.1776V26.8027L26.937 28.5622V35.8879Z" />
    <path d="M34.85 24.0777C34.5449 23.9515 34.1937 24.0213 33.9603 24.2547L30.5682 27.6468C30.4152 27.8 30.3291 28.0076 30.3291 28.2241V36.7043C30.3291 37.1551 30.6946 37.5206 31.1454 37.5206H34.5375C34.9883 37.5206 35.3538 37.1551 35.3538 36.7043V24.832C35.3539 24.5017 35.155 24.204 34.85 24.0777ZM33.7213 35.8879H31.9618V28.5622L33.7213 26.8026V35.8879Z" />
  </svg>
);

// Icon Xuất dữ liệu (tải xuống)
const ExportIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" />
  </svg>
);

const EXPORT_RANGES = [['this', 'Tháng này'], ['prev', 'Tháng trước'], ['year', 'Năm nay'], ['all', 'Tất cả']];
const iso = (d) => d.toISOString();
// Ngày bắt đầu của khoảng xuất file ('' = tất cả); covers: đơn đã tải (từ `from`) đủ cho khoảng đó chưa
const exportFrom = (key) => {
  const now = new Date();
  return key === 'this' ? iso(new Date(now.getFullYear(), now.getMonth(), 1))
    : key === 'prev' ? iso(new Date(now.getFullYear(), now.getMonth() - 1, 1))
    : key === 'year' ? iso(new Date(now.getFullYear(), 0, 1)) : '';
};
const covers = (loaded, from) => loaded === '' || (loaded != null && from !== '' && loaded <= from);
// File JSON để tổng kết theo khách (số cốc, số tiền đã trả) làm tin cảm ơn; đơn huỷ được đánh dấu cancelled và không tính vào tổng
const buildExport = (orders, users, chats, rangeKey) => {
  const now = new Date();
  const r = rangeKey === 'this' ? range('month', now)
    : rangeKey === 'prev' ? range('month', new Date(now.getFullYear(), now.getMonth() - 1, 1))
    : rangeKey === 'year' ? range('year', now) : [new Date(0), new Date(8640000000000000)];
  const cups = (o) => (o.items || []).reduce((n, x) => n + (x.quantity || 1), 0);
  const rows = orders.filter((o) => o.customerPhone && within(o, r)).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const byPhone = new Map();
  rows.forEach((o) => {
    const c = byPhone.get(o.customerPhone) || { phone: o.customerPhone, name: (users && users[o.customerPhone] && users[o.customerPhone].name) || o.customerName || 'Khách', telegramChatId: chats[o.customerPhone] || null, totalCups: 0, totalPaid: 0, totalUnpaid: 0, orders: [] };
    const cancelled = o.status === 'cancelled';
    const paid = !!o.paid;
    const amount = o.totalAmount || 0;
    if (!cancelled) { c.totalCups += cups(o); if (paid) c.totalPaid += amount; else c.totalUnpaid += amount; }
    c.orders.push({
      code: orderCode(o), createdAt: o.createdAt || null, cups: cups(o), amount,
      status: cancelled ? 'cancelled' : paid ? 'paid' : 'unpaid', paidAt: o.paidAt || null, payMethod: o.payMethod || null,
      items: (o.items || []).map((x) => ({ name: x.name, quantity: x.quantity || 1 })),
    });
    byPhone.set(o.customerPhone, c);
  });
  const customers = [...byPhone.values()].sort((a, b) => b.totalCups - a.totalCups);
  return {
    exportedAt: iso(now), range: rangeKey, from: rangeKey === 'all' ? null : iso(r[0]), to: rangeKey === 'all' ? null : iso(r[1]),
    note: 'totalCups/totalPaid chỉ tính đơn không huỷ; totalPaid là đơn đã thanh toán, totalUnpaid là đơn chưa thanh toán; đơn status=cancelled là đơn đã huỷ',
    customers,
  };
};

const PERIODS = [['day', 'Ngày'], ['month', 'Tháng'], ['year', 'Năm']];
const EXPENSE_CATS = ['Cafe', 'Cacao', 'Sữa', 'Cốc', 'Ống hút', 'Rút tiền', 'Khác'];

const range = (kind, a) => {
  if (kind === 'day') return [new Date(a.getFullYear(), a.getMonth(), a.getDate()), new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1)];
  if (kind === 'month') return [new Date(a.getFullYear(), a.getMonth(), 1), new Date(a.getFullYear(), a.getMonth() + 1, 1)];
  return [new Date(a.getFullYear(), 0, 1), new Date(a.getFullYear() + 1, 0, 1)];
};
const within = (rec, [s, e]) => { const d = timeOf(rec); return d && d >= s && d < e; };
const txCat = (t) => (t.description || '').match(/^\[([^\]]*)\]/)?.[1] || (t.type === 'income' ? 'Khoản thu' : 'Khoản chi');
const txNote = (t) => (t.description || '').replace(/^\[[^\]]*\]\s*/, '');
// Khoản thu tự tạo từ đơn: "Tên TT #1234" / "Tên TT 3 đơn" (khoản cũ dạng [Thu đơn]/[Thu nợ] đổi sang cùng dạng khi hiển thị)
const legacyTT = (t) => {
  const d = t.description || '';
  const m = d.match(/^\[Thu đơn\]\s*(.*?)\s*(#?(?:\d{4}|CG\w{4}))?$/);
  if (m) return `${m[1]} TT ${m[2] ? (m[2][0] === '#' ? m[2] : '#' + m[2]) : ''}`.trim();
  const n = d.match(/^\[Thu nợ\]\s*(.*?)(?:\s*\((\d+) đơn\))?$/);
  if (n) return n[2] ? `${n[1]} TT ${n[2]} đơn` : `${n[1]} TT`;
  return d;
};
// Hai dòng của một khoản trong lịch sử: [tiêu đề, phần thêm sau giờ]
export const txLines = (t) => {
  if (t.walletOrder) return [t.name, `Thanh toán đơn ${t.code}`];
  if (t.walletRefund) return [t.name, `Hoàn tiền đơn ${t.code} vào ví`];
  if (t.customerPhone) {
    const m = legacyTT(t).match(/^(.*?)\s*TT\s*(.*)$/);
    const name = (m ? m[1] : legacyTT(t)) || 'Khách';
    const rest = m ? m[2].trim() : '';
    return [name, rest.startsWith('#') ? `Thanh toán đơn ${rest}` : /^\d+ đơn$/.test(rest) ? `Thanh toán ${rest}` : 'Thanh toán'];
  }
  const cat = txCat(t), note = txNote(t);
  if (t.walletPhone) { const nm = t.walletName || 'Khách', w = t.type === 'income' ? 'Nạp ví' : `Chuyển tiền cho ${nm}`; return [nm, note ? `${w} · ${note}` : w]; }
  if (t.type === 'income') return [note || 'Khoản thu', ''];
  if (cat === 'Khoản chi') return [note || 'Khoản chi', '']; // khoản chi của đối tác: không có nhóm, hiện nội dung như khoản thu
  return [cat, note];
};
// Nhóm theo ngày: Hôm nay, Hôm qua, còn lại dd/m/yyyy
export const groupLabel = (d) => {
  if (!d) return '';
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  return diff === 0 ? 'Hôm nay' : diff === 1 ? 'Hôm qua' : `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
};
export const txName = (t) => (t.customerPhone ? legacyTT(t) : txNote(t) ? `${txCat(t)} · ${txNote(t)}` : txCat(t));
// Khoản thu nợ khách đã nằm trong đơn đã thanh toán, không cộng lần nữa vào doanh thu
const extraIncome = (t) => t.type === 'income' && !t.customerPhone && !t.excludeRevenue;
const qtyText = (n) => String(n).padStart(2, '0');

// Tab Thống kê: số đơn, doanh thu, chi tiêu, đơn chưa thanh toán, thu chi
export default function WalletTab({ orders, txs, users, unread, onBell, focus, onOpenOrder, need = () => {}, ordersFrom = '' }) {
  const [kind, setKind] = useState('day');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useKept('w-page', null, (p) => (typeof p === 'string' || (p && (p.unpaid || p.add || p.edit)) ? p : null), 'w-'); // unpaid | { add }
  const [expOpen, setExpOpen] = useState(false);
  // Xuất file cần đơn của cả khoảng đã chọn: chưa tải tới thì xin tải thêm, tải xong mới xuất
  const [waitExp, setWaitExp] = useState(null);
  const doExport = async (key) => {
    setExpOpen(false);
    const from = exportFrom(key);
    if (!covers(ordersFrom, from)) { need(from); setWaitExp(key); toast('Đang tải đơn cũ để xuất…', true); return; }
    try {
      let chats = {};
      try { chats = await tgChatMap(); } catch (e) { /* không đọc được chatId thì vẫn xuất */ }
      const data = buildExport(orders, users, chats, key);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `coong-khach-${key}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast(`Đã xuất ${data.customers.length} khách`);
    } catch (e) { toast('Không xuất được: ' + errText(e)); }
  };
  const { toast, confirm } = useUI();
  // nhấn giữ dòng gắn với đơn để xoá đơn (giống nhấn giữ card ở tab Đơn)
  const orderByIdRef = useRef(new Map());
  const press = useRef({ t: 0, fired: false });
  const endPress = () => clearTimeout(press.current.t);
  const pressProps = (orderId) => {
    if (!orderId) return {};
    return {
      onPointerDown: (e) => {
        const p = press.current; p.fired = false; clearTimeout(p.t);
        p.t = setTimeout(async () => {
          p.fired = true;
          let od = orderByIdRef.current.get(orderId);
          if (!od) { try { od = await getOrderById(orderId); } catch (err) { return toast(errText(err)); } }
          if (!od) return toast('Đơn này không còn nữa');
          if (await confirm({ title: 'Xoá đơn hàng', ok: 'Xoá đơn', danger: true })) deleteOrder(od.id, od).catch((err) => toast(errText(err)));
        }, 600);
      },
      onPointerUp: endPress, onPointerLeave: endPress, onPointerCancel: endPress,
      onPointerMove: (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) endPress(); },
      onContextMenu: (e) => e.preventDefault(),
    };
  };
  const tapGuard = (fn) => () => { if (press.current.fired) { press.current.fired = false; return; } fn(); };
  // Đơn đã thanh toán mà chưa có khoản thu trong lịch sử (do lỗi ghi trước đó): ghi bù khoản thu, mỗi đơn một lần
  const healed = useRef(new Set());
  useEffect(() => {
    if (!orders.length || !txs.length) return;
    const withTx = new Set(txs.filter((t) => t.orderId).map((t) => t.orderId));
    orders.forEach((o) => {
      // đơn đối tác đặt hộ (byBranch): đối tác cầm tiền, không ghi vào sổ thu chi của quán
      if (o.byBranch || !o.paid || !isLive(o) || o.payMethod === 'wallet' || !o.paidAt || !o.customerPhone || !(o.totalAmount > 0)) return;
      if (withTx.has(o.id) || healed.current.has(o.id)) return;
      const at = new Date(o.paidAt).getTime();
      // khoản thu gộp kiểu cũ (không gắn đơn) ghi cùng lúc với lúc thu tiền thì đã tính rồi
      if (txs.some((t) => t.type === 'income' && !t.orderId && t.customerPhone === o.customerPhone && Math.abs(new Date(t.createdAt).getTime() - at) < 120000)) return;
      healed.current.add(o.id);
      recordPaidOrder(o, orderCode(o)).catch(() => healed.current.delete(o.id));
    });
  }, [orders, txs]);
  useEffect(() => {
    if (waitExp && covers(ordersFrom, exportFrom(waitExp))) { const k = waitExp; setWaitExp(null); doExport(k); }
  }, [waitExp, ordersFrom, orders]); // eslint-disable-line react-hooks/exhaustive-deps
  // Lọc theo Năm cần đơn từ đầu năm; trang Tổng kết cần tất cả
  useEffect(() => { if (kind !== 'day') need(iso(range(kind, new Date())[0])); }, [kind, need]);
  useEffect(() => { if (page === 'summary') need(''); }, [page, need]);
  // Chủ quán bấm thông báo "Khách hàng báo đã thanh toán": mở thẳng đơn chưa thanh toán của khách đó
  useEffect(() => { if (focus && focus.phone) setPage({ unpaid: focus.phone }); }, [focus]);

  const stats = useMemo(() => {
    const r = range(kind, new Date());
    const live = orders.filter((o) => isLive(o) && within(o, r));
    // doanh thu tính theo ngày đặt, gồm cả đơn khách chưa thanh toán
    const paid = live.reduce((n, o) => n + ((typeof o.revenueAmount === 'number' ? o.revenueAmount : o.totalAmount) || 0), 0);
    const inc = txs.filter((t) => extraIncome(t) && within(t, r)).reduce((n, t) => n + (t.amount || 0), 0);
    // Chi phí, lợi nhuận và số cốc theo bộ lọc Ngày/Tháng/Năm; Ví tính tất cả thời gian
    const exp = txs.filter((t) => t.type === 'expense' && !t.excludeRevenue && within(t, r)).reduce((n, t) => n + (t.amount || 0), 0);
    // Ví = tổng khoản thu trừ tổng khoản chi; đơn khách trả bằng ví tiền của họ KHÔNG cộng vào Ví quán (tiền đã vào Ví lúc nạp); đơn ghi nợ (chưa thanh toán) không trừ Ví
    const unpaidIds = new Set(orders.filter((o) => !o.paid).map((o) => o.id));
    const wallet = txs.reduce((n, t) => (t.orderId && unpaidIds.has(t.orderId) ? n : n + (t.type === 'income' ? 1 : -1) * (t.amount || 0)), 0);
    return { orders: live.reduce((n, o) => n + (o.items || []).reduce((m, x) => m + (x.quantity || 1), 0), 0), revenue: paid + inc, expense: exp, profit: paid + inc - exp, wallet };
  }, [orders, txs, kind]);

  const unpaid = orders.filter((o) => isLive(o) && !o.paid);
  // Tab Đã xác nhận: chỉ đơn khách báo đã thanh toán (từng ở Chờ xác nhận) rồi được quán xác nhận, trong 30 ngày gần đây
  const confirmed = useMemo(() => {
    const from = Date.now() - 30 * 86400000;
    return orders.filter((o) => isLive(o) && o.paid && o.paidAt && o.claimConfirmed && new Date(o.paidAt).getTime() >= from);
  }, [orders]);
  // Khoản thu bị ẩn nếu đơn của nó đang chưa thanh toán (đã hoàn tác); đơn chưa thanh toán hiện thành thẻ vàng theo khách
  const unpaidIds = new Set(orders.filter((o) => !o.paid).map((o) => o.id));
  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  orderByIdRef.current = orderById;
  // mỗi đơn chưa thanh toán là một thẻ vàng riêng
  const pending = useMemo(() => orders.filter((o) => isLive(o) && !o.paid).map((o) => ({ id: 'unpaid_' + o.id, pending: true, name: o.customerName || 'Khách', code: orderCode(o), orderId: o.id, sum: summary(o), amount: o.totalAmount || 0, createdAt: o.createdAt })), [orders]);
  // Đơn khách trả bằng ví tiền không tạo khoản thu (tiền đã vào Ví lúc nạp): chỉ hiện thêm dòng trong lịch sử, không tính vào số liệu
  const walletRows = useMemo(() => {
    const withTx = new Set(txs.filter((t) => t.orderId).map((t) => t.orderId));
    return orders.filter((o) => isLive(o) && o.paid && o.payMethod === 'wallet' && !withTx.has(o.id))
      .map((o) => ({ id: 'wallet_' + o.id, walletOrder: true, type: 'income', name: o.customerName || 'Khách', code: orderCode(o), orderId: o.id, amount: o.totalAmount || 0, createdAt: o.paidAt || o.createdAt }));
  }, [orders, txs]);
  // Đơn huỷ đã hoàn tiền vào ví khách: dòng "Hoàn tiền đơn #…" để đối soát, chỉ hiển thị, không tính vào số liệu
  const refundRows = useMemo(() => orders.filter((o) => o.refunded)
    .map((o) => ({ id: 'refund_' + o.id, walletRefund: true, type: 'expense', name: o.customerName || 'Khách', code: orderCode(o), orderId: o.id, amount: o.refundAmount || o.totalAmount || 0, createdAt: o.refundedAt || o.createdAt })), [orders]);
  const list = [
    ...(filter === 'income' ? [] : refundRows),
    ...(filter === 'expense' ? [] : walletRows),
    ...txs.filter((t) => (filter === 'all' || t.type === filter) && !(t.orderId && unpaidIds.has(t.orderId))),
    ...(filter === 'expense' ? [] : pending),
  ].sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
  const [shown, hasMore, showMore] = useMore(list, filter, 30, true);
  // kéo gần tới cuối thì tự hiện thêm; nút Xem thêm để bấm khi trình duyệt không tự tải
  const moreRef = useRef(null);
  useEffect(() => {
    const el = moreRef.current;
    if (!el || !hasMore) return undefined;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) showMore(); }, { root: el.closest('.a-body'), rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown.length, hasMore]); // eslint-disable-line react-hooks/exhaustive-deps
  const more = hasMore ? <OlderBtn ref={moreRef} onClick={showMore} /> : null;

  if (page === 'summary') return <Suspense fallback={null}><Summary orders={orders} txs={txs} users={users} onBack={() => setPage(null)} /></Suspense>;
  if (page === 'unpaid') return <Unpaid orders={unpaid} confirmed={confirmed} onOpen={onOpenOrder} onBack={() => setPage(null)} />;
  if (page && page.unpaid) return <Unpaid orders={unpaid.filter((o) => o.customerPhone === page.unpaid)} confirmed={confirmed.filter((o) => o.customerPhone === page.unpaid)} only focus onOpen={onOpenOrder} onBack={() => setPage(null)} />;
  if (page && (page.add || page.edit)) return <AddTx kp="w" users={users} onBack={() => setPage(null)} initial={page.add} edit={page.edit} />;

  const now = new Date();
  const periodText = { day: 'Hôm nay', month: `Tháng ${now.getMonth() + 1}`, year: `Năm ${now.getFullYear()}` };
  const waitN = unpaid.filter((o) => o.paymentStatus === 'awaiting').length;
  const debt = unpaid.reduce((n, o) => n + (o.totalAmount || 0), 0);
  return (
    <>
      <div className="w-head">
        <h1 className="a-title">Ví tiền</h1>
        <span className="w-acts">
          <button className="a-bell" onClick={() => setPage('summary')} aria-label="Tổng kết"><SummaryIcon /></button>
          <span className="w-exp">
            <button className="a-bell" onClick={() => setExpOpen((v) => !v)} aria-label="Xuất dữ liệu khách" aria-expanded={expOpen}><ExportIcon /></button>
            {expOpen && <>
              <span className="w-exp-bg" onClick={() => setExpOpen(false)} />
              <span className="w-exp-menu" role="menu">
                {EXPORT_RANGES.map(([k, l]) => <button key={k} role="menuitem" onClick={() => doExport(k)}>{l}</button>)}
              </span>
            </>}
          </span>
          <button className="w-plus" onClick={() => setPage({ add: 'expense' })} aria-label="Thêm khoản thu chi"><Icon n="plus" size={26} /></button>
        </span>
      </div>
      <div className="a-body w-body">
        <div className="w-top">
        <div className="a-card w-stats">
          <div className="a-between" style={{ alignItems: 'flex-start' }}>
            <span>
              <span className="a-s" style={{ display: 'block' }}>Ví tiền</span>
              <b className={`w-rev ${stats.wallet < 0 ? 'r' : ''}`}>{stats.wallet < 0 ? '−' : ''}{fmt(Math.abs(stats.wallet))}</b>
            </span>
            <label className="w-sel">
              <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Khoảng thời gian">
                {PERIODS.map(([k]) => <option key={k} value={k}>{periodText[k]}</option>)}
              </select>
              <Icon n="down" size={16} />
            </label>
          </div>
          <div className="w-two">
            <span><span className="a-s" style={{ display: 'block' }}>Chi phí</span><b className="w-val r">{fmt(stats.expense)}</b></span>
            <span><span className="a-s" style={{ display: 'block' }}>Lợi nhuận</span><b className={`w-val ${stats.profit < 0 ? 'r' : 'g'}`}>{stats.profit < 0 ? '−' : ''}{fmt(Math.abs(stats.profit))}</b></span>
            <span><span className="a-s" style={{ display: 'block' }}>Số cốc</span><b className="w-val g">{stats.orders}</b></span>
          </div>
        </div>
        {(unpaid.length > 0 || confirmed.length > 0) && <button className="a-card w-unpaid" onClick={() => setPage('unpaid')} aria-label="Xem trạng thái thanh toán">
          <span style={{ textAlign: 'left' }}>
            <span className="a-ic" style={{ gap: 8 }}><Sym id="i-hourglass" size={20} /><b className="w-rev y">{fmt(debt)}</b></span>
            <span className="a-s" style={{ display: 'block' }}>{unpaid.length ? `Chưa thanh toán: ${unpaid.length - waitN}・Chờ xác nhận: ${waitN}` : `Đã xác nhận: ${confirmed.length} đơn`}</span>
          </span>
          <Icon n="right" size={20} />
        </button>}
        </div>
        <div className="w-sticky"><Seg items={[['all', 'Tất cả'], ['income', 'Thu'], ['expense', 'Chi']]} value={filter} onChange={setFilter} /></div>
        <div className="w-list">
        {shown.map((t, i) => {
          const inc = t.type === 'income';
          const d = timeOf(t);
          const g = groupLabel(d);
          const head = i === 0 || g !== groupLabel(timeOf(shown[i - 1]));
          if (t.pending) {
            return (
              <React.Fragment key={t.id}>
                {head && <h2 className="h-head">{g}</h2>}
                <button className="w-tx w-pend" {...pressProps(t.orderId)} onClick={tapGuard(() => onOpenOrder && onOpenOrder(t.orderId))} aria-label={`Xem đơn ${t.code}`}>
                  <span className="a-ibg y"><Sym id="i-hourglass" size={14} /></span>
                  <span className="grow w-txt">
                    <span className="w-l1"><b className="a-t grow a-ell">{t.name}</b><b className="a-t a-num y">{fmt(t.amount)}</b></span>
                    <span className="w-l2 a-s"><span className="grow a-ell">{[d ? hm(d) : '', [`Đặt đơn ${t.code}`, t.sum].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</span><span className="w-bang" title="Không tính vào doanh thu">!</span></span>
                  </span>
                </button>
              </React.Fragment>
            );
          }
          const [title, extra] = txLines(t);
          const od = t.orderId ? orderById.get(t.orderId) : null;
          const sub = [d ? hm(d) : '', [extra, od ? summary(od) : ''].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
          return (
            <React.Fragment key={t.id}>
              {head && <h2 className="h-head">{g}</h2>}
              <button className="w-tx" {...pressProps(t.orderId)} onClick={tapGuard(() => (t.orderId && onOpenOrder ? onOpenOrder(t.orderId) : t.customerPhone ? toast('Khoản thu từ đơn không sửa được') : setPage({ edit: t })))} aria-label={`${title}, bấm để sửa`}>
                <span className={`a-ibg ${inc ? 'g' : 'r'}`} style={{ color: inc ? 'var(--ok)' : 'var(--err)' }}><Icon n={inc ? 'inn' : 'out'} /></span>
                <span className="grow w-txt">
                  <span className="w-l1"><b className="a-t grow a-ell">{title}</b><b className={`a-t a-num ${inc ? 'g' : 'r'}`}>{inc ? '+' : '−'}{fmt(t.amount)}</b></span>
                  <span className="w-l2 a-s"><span className="grow a-ell">{sub}</span>{t.excludeRevenue && <span className="w-bang" title={inc ? 'Không tính vào doanh thu' : 'Không tính vào chi phí'}>!</span>}</span>
                </span>
              </button>
            </React.Fragment>
          );
        })}
        {more}
        </div>
        {list.length === 0 && <Empty icon="wallet" title="Chưa có khoản nào" text="Bấm Thu hoặc Chi để ghi." />}
      </div>
    </>
  );
}

// branch: trang của đối tác (chỉ đơn có món đối tác); đối tác chỉ tự xác nhận được đơn không có món của quán
export function Unpaid({ orders, confirmed = [], onBack, only, focus, onOpen, branch }) {
  const { toast, confirm } = useUI();
  const nWait = orders.filter((o) => o.paymentStatus === 'awaiting').length;
  const [tab, setTab] = useState(nWait ? 'wait' : orders.length || !confirmed.length ? 'due' : 'done');
  const done = tab === 'done';
  const shown = useMemo(() => (done
    ? [...confirmed].filter(isLive).sort((a, b) => String(b.paidAt).localeCompare(String(a.paidAt)))
    : orders.filter((o) => isLive(o) && (o.paymentStatus === 'awaiting') === (tab === 'wait'))), [orders, confirmed, tab, done]);
  const groups = useMemo(() => {
    const m = {};
    shown.forEach((o) => {
      const g = (m[o.customerPhone] = m[o.customerPhone] || { phone: o.customerPhone, name: o.customerName, orders: [], total: 0 });
      g.orders.push(o);
      g.total += o.totalAmount || 0;
    });
    // Đã xác nhận: khách mới xác nhận gần nhất ở trên; còn lại theo số tiền
    return Object.values(m).sort((a, b) => (done ? 0 : b.total - a.total));
  }, [shown, done]);
  const total = groups.reduce((n, g) => n + g.total, 0);

  const mineOf = (g) => g.orders.filter((o) => o.hasShop === false);
  const collect = async (g) => {
    if (branch) {
      const mine = mineOf(g), sum = mine.reduce((n, o) => n + (o.totalAmount || 0), 0);
      if (!mine.length) return toast('Đơn có món của quán, quán sẽ xác nhận');
      if (!(await confirm({ title: `Thu đủ ${fmt(sum)}?`, ok: 'Đã thu' }))) return;
      try {
        await Promise.all(mine.map((o) => markPaidBranch(o)));
        toast(mine.length < g.orders.length ? `Đã thu ${mine.length} đơn. Đơn có món của quán do quán xác nhận` : `Đã thu của ${g.name}`, true);
      } catch (e) { toast(errText(e)); }
      return;
    }
    if (!(await confirm({ title: `Thu đủ ${fmt(g.total)}?`, ok: 'Đã thu' }))) return;
    try {
      await Promise.all(g.orders.map((o) => markPaid(o, orderCode(o))));
      const debt = await tgDebt(g.phone);
      if (debt.n) tgToCustomer(g.phone, `📣 Coong đã nhận ${fmt(g.total)}đ · ${g.orders.length} đơn.${debt.text}`, `${APP_URL}/payment`);
      else tgToCustomer(g.phone, `📣 Coong đã nhận ${fmt(g.total)}đ · ${g.orders.length} đơn. Cảm ơn bạn rất nhiều! Tiếp tục ủng hộ Coong nhé.`, `${APP_URL}/menu`, 'Đặt hàng');
      toast(`Đã thu của ${g.name}`, true);
    } catch (e) { toast(errText(e)); }
  };

  const notReceived = async (g) => {
    const list = branch ? mineOf(g) : g.orders;
    if (!list.length) return toast('Đơn có món của quán, quán sẽ xác nhận');
    const sum = list.reduce((n, o) => n + (o.totalAmount || 0), 0);
    if (!(await confirm({ title: `Chưa nhận được ${fmt(sum)} của ${g.name}?`, ok: 'Chưa nhận' }))) return;
    try {
      await Promise.all(list.map((o) => updateOrder(o.id, { paymentStatus: null })));
      toast(`Đã chuyển ${list.length} đơn về chưa thanh toán`, true);
    } catch (e) { toast(errText(e)); }
  };

  return (
    <Page onBack={onBack}>
      <div className="w-sticky"><Seg scroll items={[['wait', 'Chờ xác nhận'], ['due', 'Chưa thanh toán'], ['done', 'Đã xác nhận']]} value={tab} onChange={setTab} /></div>
      {groups.map((g) => (
        <div key={g.phone} className="a-card w-debt">
          <b className="a-t" style={{ fontSize: 18, lineHeight: '23px' }}>{g.name}</b>
          <div className="w-drows">
            {g.orders.map((o) => {
              const d = timeOf(o);
              return (
                <button key={o.id} className="w-drow" onClick={() => onOpen && onOpen(o.id)} aria-label="Xem chi tiết đơn">
                  <span className="a-ell">{d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} · ` : ''}{summary(o)}</span>
                  <b className="a-num">{fmt(o.totalAmount)}</b>
                  <Icon n="right" size={16} />
                </button>
              );
            })}
          </div>
          <div className="a-between w-dtot"><span className="a-s">{g.orders.length} đơn{done ? ' đã xác nhận' : ' tổng'}</span><b className="y a-num" style={{ fontSize: 18, lineHeight: '23px' }}>{fmt(g.total)}</b></div>
          {!done && <div className="w-acts">
            {tab === 'wait' && <button className="w-nox" onClick={() => notReceived(g)} aria-label={`Chưa nhận được tiền của ${g.name}`}><Icon n="x" size={28} /></button>}
            <button className="o-pill w-collect" onClick={() => collect(g)} aria-label={`Xác nhận thanh toán của ${g.name}`}><Sym id="i-verified" size={16} />Xác nhận thanh toán</button>
          </div>}
        </div>
      ))}
      {groups.length === 0 && <Empty icon="check" title={done ? 'Chưa có đơn nào được xác nhận' : tab === 'wait' ? 'Không có đơn chờ xác nhận' : 'Không còn đơn nợ'} text={done ? 'Các đơn từ tab Chờ xác nhận được xác nhận trong 30 ngày gần đây sẽ hiện ở đây.' : 'Mọi đơn đều đã thanh toán.'} />}
    </Page>
  );
}

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dmy = (v) => v.split('-').reverse().join('/');

// branch: sổ thu chi riêng của đối tác (branches/{slug}/tx), không chọn khách / nạp ví
export function AddTx({ users, onBack, initial = 'expense', edit, branch, kp = 'x' }) {
  const { toast, confirm } = useUI();
  const c0 = edit ? txCat(edit).replace(/^Sữa (tươi|đặc)$/, 'Sữa') : '';
  const [type, setType] = useDraft(kp, 'tx-type', edit ? edit.type : initial);
  const [amount, setAmount] = useDraft(kp, 'tx-amount', edit ? String(edit.amount || '') : '');
  const [cat, setCat] = useDraft(kp, 'tx-cat', edit && edit.type === 'expense' && !edit.walletPhone ? (EXPENSE_CATS.includes(c0) ? c0 : 'Khác') : EXPENSE_CATS[0]);
  const [note, setNote] = useDraft(kp, 'tx-note', edit ? txNote(edit) || (edit.type === 'expense' && !edit.walletPhone && (branch ? c0 !== 'Khoản chi' : !EXPENSE_CATS.includes(c0)) ? c0 : '') : '');
  const [skip, setSkip] = useDraft(kp, 'tx-skip', edit ? !!edit.excludeRevenue : false); // không tính vào doanh thu
  const [busy, setBusy] = useState(false);
  const day0 = ymd(edit && edit.createdAt ? new Date(edit.createdAt) : new Date());
  const [day, setDay] = useDraft(kp + (edit ? edit.id : ''), 'tx-day', day0); // ngày của khoản thu/chi
  const [cust, setCust] = useDraft(kp, 'tx-cust', edit && edit.walletPhone ? edit.walletPhone : ''); // khách được nạp ví (không bắt buộc)
  const [picking, setPicking] = useState(false);
  const dayRef = useRef(null);
  // iOS/Safari không luôn mở lịch khi chạm vào ô ngày trong suốt: mở bằng tay qua showPicker
  const openDay = () => { const el = dayRef.current; if (el && el.showPicker) { try { el.showPicker(); } catch (e) {} } };
  const custName = cust ? ((users && users[cust] && users[cust].name) || (edit && edit.walletName) || cust) : '';
  const wallet = !!cust; // có chọn khách: tiền vào ví khách, không tính doanh thu

  const save = async () => {
    const n = Number(amount);
    if (!(n > 0)) return toast('Nhập số tiền');
    // đối tác: không có nhóm chi (Cafe, Sữa...), chỉ nhập nội dung như khoản thu
    const free = !!branch;
    if (!wallet && (type === 'income' || cat === 'Khác' || free) && !note.trim()) return toast('Nhập ghi chú');
    setBusy(true);
    const label = wallet ? (type === 'income' ? 'Nạp ví' : 'Chuyển ví') : type === 'income' ? 'Khoản thu' : free ? 'Khoản chi' : cat;
    const text = type === 'income' || cat === 'Khác' || wallet || free ? note.trim() : '';
    const data = { type, amount: n, description: `[${label}] ${text}`.trim(), excludeRevenue: skip || wallet };
    if (wallet) { data.walletPhone = cust; data.walletName = custName; }
    // Ngày đã đổi (hoặc khoản mới chọn ngày khác hôm nay): ghi createdAt = ngày chọn, giữ giờ hiện tại/giờ cũ
    if (day !== day0 || (!edit && day !== ymd(new Date()))) {
      const base = edit && edit.createdAt ? new Date(edit.createdAt) : new Date();
      const [y, m, d] = day.split('-').map(Number);
      data.createdAt = new Date(y, m - 1, d, base.getHours(), base.getMinutes(), base.getSeconds()).toISOString();
    }
    try {
      if (edit) {
        await (branch ? saveBranchTx(branch.slug, edit.id, data) : saveTx(edit.id, data));
        toast('Đã lưu thay đổi', true);
      } else {
        await (branch ? saveBranchTx(branch.slug, null, data) : saveTx(null, data));
        if (wallet) tgToCustomer(cust, `💰 Coong vừa ${type === 'income' ? 'nạp' : 'chuyển'} ${fmt(n)}đ vào ví tiền của bạn. Bạn có thể dùng để thanh toán đơn hàng nhé!`, APP_URL, 'Đặt hàng');
        toast(wallet ? `Đã ${type === 'income' ? 'nạp' : 'chuyển'} ${fmt(n)}đ vào ví ${custName}` : type === 'income' ? 'Đã ghi khoản thu' : 'Đã ghi khoản chi', true);
        // thêm mới: ở lại trang để nhập tiếp khoản khác
        setAmount(''); setNote(''); setSkip(false); setCust(''); setDay(ymd(new Date())); setBusy(false);
        return;
      }
      onBack();
    } catch (e) { toast(errText(e)); setBusy(false); }
  };

  const remove = async () => {
    if (!(await confirm({ title: 'Xoá khoản này?', msg: `${txName(edit)} · ${fmt(edit.amount)}`, ok: 'Xoá', danger: true }))) return;
    try { await (branch ? deleteBranchTx(branch.slug, edit.id) : removeTx(edit.id)); toast('Đã xoá khoản', true); onBack(); } catch (e) { toast(errText(e)); }
  };

  if (picking) return <CustomerPicker users={users} selected={cust ? { phone: cust } : null} onBack={() => setPicking(false)} onPick={(u) => { setCust(u.phone === cust ? '' : u.phone); setPicking(false); }} />;
  return (
    <Page
      className="w-addpg" onBack={onBack}
      footer={(
        <div className="w-foot" style={edit ? { flexDirection: 'row', gap: 12 } : undefined}>
          {edit && <Btn kind="danger" onClick={remove} disabled={busy}>Xoá</Btn>}
          <Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu lại'}</Btn>
        </div>
      )}
    >
      <Seg items={[['expense', 'Chi'], ['income', 'Thu']]} value={type} onChange={setType} />
      <label className="w-money">
        <span className="a-s" style={{ fontSize: 16 }}>Số tiền</span>
        <input
          className="a-big w-amount" inputMode="numeric" placeholder="0" aria-label="Số tiền" value={amount ? fmt(Number(amount)) : ''}
          onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 10))}
        />
      </label>
      <button type="button" className="w-chk" role="checkbox" aria-checked={skip || wallet} disabled={wallet} onClick={() => setSkip(!skip)}>
        <i className={skip || wallet ? 'on' : ''}>{(skip || wallet) && <Icon n="check" size={16} />}</i>{type === 'expense' ? 'Không tính vào chi phí' : 'Không tính vào doanh thu'}
      </button>
      {type === 'expense' && !wallet && !branch && (
        <div className="a-chips wrap w-chips">{EXPENSE_CATS.map((c) => <Chip key={c} on={cat === c} onClick={() => setCat(c)}>{c}</Chip>)}</div>
      )}
      {/* Chi: ô ghi chú chỉ hiện khi chọn Khác. Thu: ô Lý do */}
      {!branch && (
        <button className="a-card h o-cust" onClick={() => setPicking(true)} aria-label="Chọn khách">
          <span className="grow o-clabel">Khách hàng</span>
          <b className={`a-t ${cust ? '' : 'y'}`}>{custName || 'Chọn khách'}</b>
          <span className="m"><Icon n="right" size={24} /></span>
        </button>
      )}
      <label className="a-card h o-cust w-date">
        <span className="grow o-clabel">Ngày</span>
        <b className="a-t">{dmy(day)}</b>
        <span className="m"><Icon n="right" size={24} /></span>
        <input ref={dayRef} type="date" className="w-dateinp" aria-label="Ngày" value={day} max="2100-12-31" onClick={openDay} onChange={(e) => e.target.value && setDay(e.target.value)} />
      </label>
      {(type === 'income' || cat === 'Khác' || wallet || branch) && (
        <label className="a-card w-notecard">
          <textarea
            className="w-note" rows={2} value={note} placeholder="Nhập nội dung" aria-label="Nội dung"
            ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }}
            onChange={(e) => setNote(e.target.value.slice(0, 300))}
          />
        </label>
      )}
    </Page>
  );
}

