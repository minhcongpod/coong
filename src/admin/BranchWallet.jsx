import React, { useState, useMemo, useEffect } from 'react';
import { watchBranchTx, addBranchTx, deleteBranchTx } from '../db';
import { Icon, Sym, Page, Btn, Seg, Field, Empty, fmt, hm, timeOf, isLive, useUI, errText, BellBtn } from './ui.jsx';

// Ví tiền của chi nhánh: tách hẳn khỏi ví của quán.
// Doanh thu tính từ phần món của chi nhánh trong các đơn; thu/chi khác chủ chi nhánh tự ghi trong branches/{slug}/tx.
const PERIODS = [['day', 'Hôm nay'], ['month', 'Tháng này'], ['year', 'Năm nay']];
const range = (kind, a = new Date()) => {
  if (kind === 'day') return [new Date(a.getFullYear(), a.getMonth(), a.getDate()), new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1)];
  if (kind === 'month') return [new Date(a.getFullYear(), a.getMonth(), 1), new Date(a.getFullYear(), a.getMonth() + 1, 1)];
  return [new Date(a.getFullYear(), 0, 1), new Date(a.getFullYear() + 1, 0, 1)];
};
const within = (rec, [s, e]) => { const d = timeOf(rec); return d && d >= s && d < e; };
const day = (d) => `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;

export default function BranchWallet({ orders, branch, unread, onBell }) {
  const { toast, confirm } = useUI();
  const [txs, setTxs] = useState([]);
  const [kind, setKind] = useState('month');
  const [filter, setFilter] = useState('all');
  const [add, setAdd] = useState(false);
  useEffect(() => watchBranchTx(branch.slug, setTxs, (e) => toast(errText(e))), [branch.slug, toast]);

  const live = useMemo(() => orders.filter(isLive), [orders]);
  const st = useMemo(() => {
    const r = range(kind);
    const inR = live.filter((o) => within(o, r));
    const revenue = inR.reduce((n, o) => n + (o.totalAmount || 0), 0);
    const cups = inR.reduce((n, o) => n + (o.items || []).reduce((m, x) => m + (x.quantity || 1), 0), 0);
    const expense = txs.filter((t) => t.type === 'expense' && within(t, r)).reduce((n, t) => n + (t.amount || 0), 0);
    const income = txs.filter((t) => t.type === 'income' && within(t, r)).reduce((n, t) => n + (t.amount || 0), 0);
    // Ví = tiền đã thu từ đơn của chi nhánh + khoản thu khác − khoản chi (mọi thời gian)
    const wallet = live.filter((o) => o.paid).reduce((n, o) => n + (o.totalAmount || 0), 0)
      + txs.reduce((n, t) => n + (t.type === 'income' ? 1 : -1) * (t.amount || 0), 0);
    const debt = live.filter((o) => !o.paid).reduce((n, o) => n + (o.totalAmount || 0), 0);
    return { revenue, cups, expense, profit: revenue + income - expense, wallet, debt, debtN: live.filter((o) => !o.paid).length };
  }, [live, txs, kind]);

  const rows = useMemo(() => [
    ...txs.map((t) => ({ ...t, key: t.id })),
    ...live.filter((o) => o.paid).map((o) => ({ key: 'o_' + o.id, type: 'income', amount: o.totalAmount || 0, order: true, note: `Đơn ${o.no ? '#' + String(o.no).padStart(4, '0') : ''} · ${o.customerName || 'Khách'}`, createdAt: o.paidAt || o.createdAt })),
  ].filter((t) => filter === 'all' || t.type === filter).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), [txs, live, filter]);

  if (add) return <AddTx slug={branch.slug} onBack={() => setAdd(false)} />;
  const periodText = Object.fromEntries(PERIODS);
  const del = async (t) => {
    if (t.order) return toast('Khoản thu từ đơn không xoá được');
    if (!(await confirm({ title: 'Xoá khoản này?', ok: 'Xoá', danger: true }))) return;
    deleteBranchTx(branch.slug, t.id).catch((e) => toast(errText(e)));
  };
  return (
    <>
      <div className="w-head">
        <h1 className="a-title">Ví tiền</h1>
        <span className="w-acts">
          <BellBtn n={unread} onClick={onBell} />
          <button className="w-plus" onClick={() => setAdd(true)} aria-label="Thêm khoản thu chi"><Icon n="plus" size={26} /></button>
        </span>
      </div>
      <div className="a-body w-body">
        <div className="w-top">
          <div className="a-card w-stats">
            <div className="a-between" style={{ alignItems: 'flex-start' }}>
              <span>
                <span className="a-s" style={{ display: 'block' }}>Ví tiền · {branch.name}</span>
                <b className={`w-rev ${st.wallet < 0 ? 'r' : ''}`}>{st.wallet < 0 ? '−' : ''}{fmt(Math.abs(st.wallet))}</b>
              </span>
              <label className="w-sel">
                <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Khoảng thời gian">
                  {PERIODS.map(([k]) => <option key={k} value={k}>{periodText[k]}</option>)}
                </select>
                <Icon n="down" size={16} />
              </label>
            </div>
            <div className="w-two">
              <span><span className="a-s" style={{ display: 'block' }}>Chi phí</span><b className="w-val r">{fmt(st.expense)}</b></span>
              <span><span className="a-s" style={{ display: 'block' }}>Lợi nhuận</span><b className={`w-val ${st.profit < 0 ? 'r' : 'g'}`}>{st.profit < 0 ? '−' : ''}{fmt(Math.abs(st.profit))}</b></span>
              <span><span className="a-s" style={{ display: 'block' }}>Số cốc</span><b className="w-val g">{st.cups}</b></span>
            </div>
          </div>
          {st.debtN > 0 && (
            <div className="a-card w-unpaid" style={{ cursor: 'default' }}>
              <span style={{ textAlign: 'left' }}>
                <span className="a-ic" style={{ gap: 8 }}><Sym id="i-hourglass" size={20} /><b className="w-rev y">{fmt(st.debt)}</b></span>
                <span className="a-s" style={{ display: 'block' }}>Chưa thanh toán: {st.debtN} đơn</span>
              </span>
            </div>
          )}
        </div>
        <div className="w-sticky"><Seg items={[['all', 'Tất cả'], ['income', 'Thu'], ['expense', 'Chi']]} value={filter} onChange={setFilter} /></div>
        <div className="w-list">
          {rows.map((t, i) => {
            const inc = t.type === 'income', d = timeOf(t);
            const g = d ? day(d) : '';
            const head = i === 0 || g !== (timeOf(rows[i - 1]) ? day(timeOf(rows[i - 1])) : '');
            return (
              <React.Fragment key={t.key}>
                {head && <h2 className="h-head">{g}</h2>}
                <button className="w-tx" onClick={() => del(t)} aria-label={`${t.note || (inc ? 'Khoản thu' : 'Khoản chi')}, bấm để xoá`}>
                  <span className={`a-ibg ${inc ? 'g' : 'r'}`} style={{ color: inc ? 'var(--ok)' : 'var(--err)' }}><Icon n={inc ? 'inn' : 'out'} /></span>
                  <span className="grow w-txt">
                    <span className="w-l1"><b className="a-t grow a-ell">{t.note || (inc ? 'Khoản thu' : 'Khoản chi')}</b><b className={`a-t a-num ${inc ? 'g' : 'r'}`}>{inc ? '+' : '−'}{fmt(t.amount)}</b></span>
                    <span className="w-l2 a-s"><span className="grow a-ell">{d ? hm(d) : ''}</span></span>
                  </span>
                </button>
              </React.Fragment>
            );
          })}
        </div>
        {rows.length === 0 && <Empty icon="wallet" title="Chưa có khoản nào" text="Bấm + để ghi khoản thu hoặc chi." />}
      </div>
    </>
  );
}

function AddTx({ slug, onBack }) {
  const { toast } = useUI();
  const [type, setType] = useState('expense');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const n = Number(amount);
    if (!(n > 0)) return toast('Nhập số tiền');
    setBusy(true);
    try { await addBranchTx(slug, { type, amount: n, note: note.trim() }); toast('Đã lưu', true); onBack(); }
    catch (e) { toast(errText(e)); setBusy(false); }
  };
  return (
    <Page className="s-pg s-form" title="Thêm khoản" onBack={onBack} footer={<Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu lại'}</Btn>}>
      <Seg items={[['expense', 'Chi'], ['income', 'Thu']]} value={type} onChange={setType} />
      <Field placeholder="Số tiền" type="tel" inputMode="numeric" value={amount ? fmt(Number(amount)) : ''} aria-label="Số tiền" onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 9))} />
      <Field placeholder="Ghi chú (vd Mua sữa)" value={note} maxLength={60} aria-label="Ghi chú" onChange={(e) => setNote(e.target.value)} />
    </Page>
  );
}
