import React, { lazy, Suspense, useState, useMemo, useEffect } from 'react';
import { watchBranchTx } from '../db';
import { Icon, Sym, Seg, Empty, fmt, hm, timeOf, isLive, orderCode, useUI, errText, useKept, useMore } from './ui.jsx';
import { summary } from './HistoryTab.jsx';
import { AddTx, Unpaid, txLines, groupLabel, SummaryIcon } from './WalletTab.jsx';
const Summary = lazy(() => import('./Summary.jsx'));

// Ví tiền của đối tác: cùng giao diện Ví tiền của chủ quán, nhưng tách hẳn khỏi ví của quán.
// - Ví = tiền các đơn có món đối tác đã thanh toán + khoản thu tự ghi − khoản chi tự ghi (mọi thời gian)
// - Chi phí, Lợi nhuận, Số cốc theo bộ lọc Hôm nay / Tháng này / Năm nay; doanh thu gồm cả đơn chưa trả
// - Sổ thu chi riêng ở branches/{slug}/tx (không chọn khách / nạp ví)
const PERIODS = [['day', 'Ngày'], ['month', 'Tháng'], ['year', 'Năm']];
const range = (kind, a) => {
  if (kind === 'day') return [new Date(a.getFullYear(), a.getMonth(), a.getDate()), new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1)];
  if (kind === 'month') return [new Date(a.getFullYear(), a.getMonth(), 1), new Date(a.getFullYear(), a.getMonth() + 1, 1)];
  return [new Date(a.getFullYear(), 0, 1), new Date(a.getFullYear() + 1, 0, 1)];
};
const within = (rec, [s, e]) => { const d = timeOf(rec); return d && d >= s && d < e; };

export default function BranchWallet({ orders, users, branch, onOpenOrder, need = () => {}, active }) {
  const { toast } = useUI();
  // Ví của đối tác cộng mọi đơn đã thanh toán từ trước tới nay: mở tab Ví thì tải đủ đơn
  useEffect(() => { if (active) need(''); }, [active, need]);
  const [txs, setTxs] = useState([]);
  const [kind, setKind] = useState('day');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useKept('bw-page', null, (p) => (typeof p === 'string' || (p && (p.add || p.edit)) ? p : null), 'bw-'); // { add } | { edit }
  useEffect(() => watchBranchTx(branch.slug, setTxs, (e) => toast(errText(e))), [branch.slug, toast]);

  const live = useMemo(() => orders.filter(isLive), [orders]);
  const stats = useMemo(() => {
    const r = range(kind, new Date());
    const inR = live.filter((o) => within(o, r));
    const sales = inR.reduce((n, o) => n + (o.totalAmount || 0), 0);
    const inc = txs.filter((t) => t.type === 'income' && !t.excludeRevenue && within(t, r)).reduce((n, t) => n + (t.amount || 0), 0);
    const exp = txs.filter((t) => t.type === 'expense' && !t.excludeRevenue && within(t, r)).reduce((n, t) => n + (t.amount || 0), 0);
    const wallet = live.filter((o) => o.paid).reduce((n, o) => n + (o.totalAmount || 0), 0)
      + txs.reduce((n, t) => n + (t.type === 'income' ? 1 : -1) * (t.amount || 0), 0);
    return { cups: inR.reduce((n, o) => n + (o.items || []).reduce((m, x) => m + (x.quantity || 1), 0), 0), expense: exp, profit: sales + inc - exp, wallet };
  }, [live, txs, kind]);

  const unpaid = live.filter((o) => !o.paid);
  const debt = unpaid.reduce((n, o) => n + (o.totalAmount || 0), 0);
  const waitN = unpaid.filter((o) => o.paymentStatus === 'awaiting').length;
  // Đã xác nhận: đơn khách báo đã chuyển khoản rồi được xác nhận, 30 ngày gần đây (giống trang của chủ quán)
  const confirmed = useMemo(() => {
    const from = Date.now() - 30 * 86400000;
    return live.filter((o) => o.paid && o.paidAt && o.claimConfirmed && new Date(o.paidAt).getTime() >= from);
  }, [live]);
  // Lịch sử: khoản tự ghi + đơn đã thanh toán (khoản thu, không sửa được) + đơn chưa thanh toán (thẻ vàng)
  const paidRows = useMemo(() => live.filter((o) => o.paid).map((o) => ({ id: 'paid_' + o.id, order: true, type: 'income', name: o.customerName || 'Khách', code: orderCode(o), orderId: o.id, sum: summary(o), amount: o.totalAmount || 0, createdAt: o.createdAt })), [live]);
  const pendRows = useMemo(() => unpaid.map((o) => ({ id: 'unpaid_' + o.id, pending: true, name: o.customerName || 'Khách', code: orderCode(o), orderId: o.id, sum: summary(o), amount: o.totalAmount || 0, createdAt: o.createdAt })), [unpaid]);
  const list = [
    ...txs.filter((t) => filter === 'all' || t.type === filter),
    ...(filter === 'expense' ? [] : paidRows),
    ...(filter === 'expense' ? [] : pendRows),
  ].sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
  const [shown, more] = useMore(list, filter);

  // Tổng kết: chỉ đơn và sổ thu chi của đối tác
  if (page === 'summary') return <Suspense fallback={null}><Summary branch orders={orders} txs={txs} users={users} onBack={() => setPage(null)} /></Suspense>;
  if (page === 'unpaid') return <Unpaid branch={branch} orders={unpaid} confirmed={confirmed} onOpen={onOpenOrder} onBack={() => setPage(null)} />;
  if (page && (page.add || page.edit)) return <AddTx kp="bw" branch={branch} onBack={() => setPage(null)} initial={page.add} edit={page.edit} />;

  const now = new Date();
  const periodText = { day: 'Hôm nay', month: `Tháng ${now.getMonth() + 1}`, year: `Năm ${now.getFullYear()}` };
  return (
    <>
      <div className="w-head">
        <h1 className="a-title">Ví tiền</h1>
        <span className="w-acts">
          <button className="a-bell" onClick={() => setPage('summary')} aria-label="Tổng kết"><SummaryIcon /></button>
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
              <span><span className="a-s" style={{ display: 'block' }}>Số cốc</span><b className="w-val g">{stats.cups}</b></span>
            </div>
          </div>
          {(unpaid.length > 0 || confirmed.length > 0) && (
            <button className="a-card w-unpaid" onClick={() => setPage('unpaid')} aria-label="Xem trạng thái thanh toán">
              <span style={{ textAlign: 'left' }}>
                <span className="a-ic" style={{ gap: 8 }}><Sym id="i-hourglass" size={20} /><b className="w-rev y">{fmt(debt)}</b></span>
                <span className="a-s" style={{ display: 'block' }}>{unpaid.length ? `Chưa thanh toán: ${unpaid.length - waitN}・Chờ xác nhận: ${waitN}` : `Đã xác nhận: ${confirmed.length} đơn`}</span>
              </span>
              <Icon n="right" size={20} />
            </button>
          )}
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
                  <button className="w-tx w-pend" onClick={() => onOpenOrder && onOpenOrder(t.orderId)} aria-label={`Xem đơn ${t.code}`}>
                    <span className="a-ibg y"><Sym id="i-hourglass" size={14} /></span>
                    <span className="grow w-txt">
                      <span className="w-l1"><b className="a-t grow a-ell">{t.name}</b><b className="a-t a-num y">{fmt(t.amount)}</b></span>
                      <span className="w-l2 a-s"><span className="grow a-ell">{[d ? hm(d) : '', [`Đặt đơn ${t.code}`, t.sum].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</span><span className="w-bang" title="Không tính vào doanh thu">!</span></span>
                    </span>
                  </button>
                </React.Fragment>
              );
            }
            const [title, extra] = t.order ? [t.name, `Thanh toán đơn ${t.code}`] : txLines(t);
            const sub = [d ? hm(d) : '', [extra, t.sum || ''].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
            return (
              <React.Fragment key={t.id}>
                {head && <h2 className="h-head">{g}</h2>}
                <button className="w-tx" onClick={() => (t.order ? onOpenOrder && onOpenOrder(t.orderId) : setPage({ edit: t }))} aria-label={`${title}, bấm để ${t.order ? 'xem đơn' : 'sửa'}`}>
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
        {list.length === 0 && <Empty icon="wallet" title="Chưa có khoản nào" text="Bấm + để ghi khoản thu hoặc chi." />}
      </div>
    </>
  );
}
