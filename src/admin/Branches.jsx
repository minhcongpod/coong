import React, { useState, useEffect } from 'react';
import { watchBranches, phoneTaken, createBranch, updateBranch, deleteBranch, resetBranchPin, branchOwnerId } from '../db';
import { APP_URL } from '../telegram';
import { PayFields, cleanPay } from './BranchPay.jsx';
import { Sym, Page, Btn, Toggle, Empty, fmt, useUI, errText } from './ui.jsx';

// Quản lý chi nhánh: chủ quán ngoài gửi món lên app bán. Mỗi chi nhánh có trang riêng coongcafe.web.app/admin/{slug},
// chủ chi nhánh mở link lần đầu tự tạo PIN (admin chỉ đặt lại, không xem được); chủ chi nhánh chỉ thấy đơn, món và sổ thu chi của chi nhánh mình.

// Những đường dẫn đã dùng cho trang chủ quán (Telegram, link sâu): không đặt làm tên chi nhánh
export const RESERVED_SLUGS = ['order', 'orders', 'history', 'wallet', 'menu', 'account', 'settings', 'quanly', 'admin', 'login'];

export const slugify = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export default function Branches({ menu, users, adminPhone, onBack }) {
  const [list, setList] = useState(null);
  const [page, setPage] = useState(null); // 'new' | { edit: branch }
  const { toast } = useUI();
  useEffect(() => watchBranches(setList, (e) => toast(errText(e))), [toast]);

  if (page === 'new') return <BranchForm menu={menu} users={users} adminPhone={adminPhone} branches={list || []} onBack={() => setPage(null)} />;
  if (page && page.edit) return <BranchForm branch={page.edit} menu={menu} users={users} adminPhone={adminPhone} branches={list || []} onBack={() => setPage(null)} />;
  // Figma 578-3626: mỗi chi nhánh một dòng tên + mũi tên, nút Thêm chi nhánh ở cuối
  return (
    <Page className="s-pg" title="Quản lý chi nhánh" onBack={onBack} footer={<button className="a-btn s-add" onClick={() => setPage('new')}>+ Thêm chi nhánh</button>}>
      {(list || []).map((b) => (
        <button key={b.slug} className="s-item" onClick={() => setPage({ edit: b })}>
          <b className="a-ell">{b.name}</b>
          <span className="s-chev"><Sym id="i-s-right" size={20} /></span>
        </button>
      ))}
      {list && list.length === 0 && <Empty icon="coffee" title="Chưa có chi nhánh" text="Bấm Thêm chi nhánh để tạo trang riêng cho chủ quán ngoài." />}
    </Page>
  );
}

const priceText = (m) => (typeof m.oatPrice === 'number' ? `${fmt(m.price)} · ${fmt(m.oatPrice)}` : fmt(m.price));

function BranchForm({ branch, menu, users, adminPhone, branches, onBack }) {
  const { toast, confirm } = useUI();
  const isNew = !branch;
  const [name, setName] = useState(branch ? branch.name : '');
  const [phone, setPhone] = useState(branch ? branch.phone || '' : '');
  const slug = branch ? branch.slug : slugify(name);
  const [pay, setPay] = useState(branch ? branch.pay || {} : {});
  const [pinSet, setPinSet] = useState(branch ? branch.pinSet !== false : false);
  const [picked, setPicked] = useState(() => menu.filter((m) => branch && m.branch === branch.slug).map((m) => m.id));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const flip = (id, v) => setPicked((p) => (v ? [...p, id] : p.filter((x) => x !== id)));
  const link = `${APP_URL}/admin/${slug || 'ten-chi-nhanh'}`;
  const nameOf = (s) => (branches.find((b) => b.slug === s) || {}).name || s;

  const save = async () => {
    const ph = phone.replace(/\D/g, '');
    if (ph.length < 9 || ph.length > 11) return setError('Nhập số điện thoại của chi nhánh.');
    // SĐT dùng để đăng nhập ở /admin: không trùng SĐT chủ quán hay chi nhánh khác (trùng SĐT khách thì được)
    if (ph === adminPhone) return setError('Số này là của chủ quán, chọn số khác.');
    const dup = branches.find((b) => b.phone === ph && (!branch || b.slug !== branch.slug));
    if (dup) return setError(`Số này đã dùng cho chi nhánh ${dup.name}.`);
    if (!name.trim()) return setError('Nhập tên chi nhánh.');
    if (isNew) {
      if (!SLUG_RE.test(slug) || slug.length < 2) return setError('Tên chi nhánh cần ít nhất 2 chữ hoặc số.');
      if (RESERVED_SLUGS.includes(slug)) return setError('Tên này trùng đường dẫn có sẵn của app, chọn tên khác.');
      if (branches.some((b) => b.slug === slug) || users[branchOwnerId(slug)]) return setError('Đã có chi nhánh trùng đường dẫn này, chọn tên khác.');
    }
    setBusy(true);
    try {
      const used = ph !== (branch && branch.phone) && await phoneTaken(ph);
      if (used && used.shop) { setBusy(false); return setError('Số này là của chủ quán, chọn số khác.'); }
      if (isNew) await createBranch({ slug, name: name.trim(), phone: ph, menuIds: picked, pay: cleanPay(pay) });
      else await updateBranch(branch, { name: name.trim(), phone: ph, menuIds: picked, allMenu: menu, pay: cleanPay(pay) });
      toast(isNew ? 'Đã tạo. Gửi link cho chủ chi nhánh để tự tạo PIN' : 'Đã lưu', true); onBack();
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  // Admin không xem được PIN, chỉ đặt lại: chủ chi nhánh mở link sẽ tạo PIN mới, máy cũ bị khoá
  const resetPin = async () => {
    if (!(await confirm({ title: 'Đặt lại mã PIN?', msg: 'Máy đang đăng nhập của chủ chi nhánh sẽ bị khoá. Lần mở link tiếp theo, chủ chi nhánh tự tạo PIN mới.', ok: 'Đặt lại' }))) return;
    try { await resetBranchPin(branch); setPinSet(false); toast('Đã đặt lại PIN', true); } catch (e) { setError(errText(e)); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Xoá chi nhánh ${branch.name}?`, msg: 'Chủ chi nhánh không đăng nhập được nữa. Các món được cấp quay về của quán. Đơn cũ vẫn giữ lại.', ok: 'Xoá chi nhánh', danger: true }))) return;
    try { await deleteBranch(branch, menu); toast('Đã xoá chi nhánh', true); onBack(); } catch (e) { setError(errText(e)); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast('Đã sao chép link', true); } catch (e) { toast(link); } };

  // Figma 578-3668: thẻ tên + link, thẻ chủ chi nhánh (đăng nhập), rồi danh sách món được cấp
  return (
    <Page className="s-pg s-form b-form" title={isNew ? 'Chi nhánh mới' : 'Sửa chi nhánh'} onBack={onBack}
      footer={<div style={{ display: 'flex', gap: 8 }}>{!isNew && <Btn kind="danger" onClick={remove} disabled={busy}>Xóa chi nhánh</Btn>}<Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu lại'}</Btn></div>}>
      <div className="b-card">
        <label className="b-line"><span>Số điện thoại</span>
          <input type="tel" inputMode="numeric" placeholder="0901234567" value={phone} maxLength={13} aria-label="Số điện thoại chi nhánh" onChange={(e) => { setPhone(e.target.value); setError(''); }} /></label>
        <hr />
        <label className="b-line"><span>Tên chi nhánh</span>
          <input type="text" placeholder="Camcha" value={name} maxLength={30} aria-label="Tên chi nhánh" onChange={(e) => { setName(e.target.value); setError(''); }} /></label>
        <hr />
        <button type="button" className="b-link" onClick={copy} aria-label="Sao chép link chi nhánh">{link}</button>
      </div>
      {!isNew && (
        <div className="b-card b-pin">
          <span>Mã PIN</span>
          {pinSet
            ? <button type="button" className="b-reset" onClick={resetPin}>Đặt lại</button>
            : <small>Chưa tạo PIN</small>}
        </div>
      )}
      <PayFields value={pay} onChange={setPay} />
      <h2 className="b-head">Menu chi nhánh</h2>
      {menu.map((m) => {
        const other = m.branch && (!branch || m.branch !== branch.slug) ? m.branch : null;
        return (
          <div key={m.id} className="s-dishcard" style={{ cursor: 'default', opacity: other ? 0.5 : 1 }}>
            <span className="s-name"><b className="a-ell">{m.name}</b><small>{other ? `Của chi nhánh ${nameOf(other)}` : priceText(m)}</small></span>
            <Toggle on={picked.includes(m.id)} onChange={(v) => !other && flip(m.id, v)} label={`Cấp món ${m.name}`} />
          </div>
        );
      })}
      {menu.length === 0 && <p className="a-s">Chưa có món nào trong menu.</p>}
      {error && <p className="a-err">{error}</p>}
    </Page>
  );
}
