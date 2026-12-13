import React, { useState, useEffect } from 'react';
import { watchBranches, phoneTaken, createBranch, updateBranch, deleteBranch, resetBranchPin, branchOwnerId } from '../db';
import { PayFields, cleanPay } from './BranchPay.jsx';
import { Sym, Page, Btn, Toggle, Empty, fmt, useUI, errText, useKept, useDraft, kindOfItem } from './ui.jsx';

// Quản lý đối tác: chủ quán ngoài gửi món lên app bán. Mỗi đối tác có trang riêng coongcafe.web.app/admin/{slug},
// đối tác mở link lần đầu tự tạo PIN (admin chỉ đặt lại, không xem được); đối tác chỉ thấy đơn, món và sổ thu chi của đối tác mình.

// Những đường dẫn đã dùng cho trang chủ quán (Telegram, link sâu): không đặt làm tên đối tác
export const RESERVED_SLUGS = ['order', 'orders', 'history', 'wallet', 'menu', 'account', 'settings', 'quanly', 'admin', 'login'];

export const slugify = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export default function Branches({ menu, users, adminPhone, onBack }) {
  const [list, setList] = useState(null);
  const [page, setPage] = useKept('b-page', null, (p) => (p === 'new' || (p && p.edit) ? p : null), 'b-'); // 'new' | { edit: branch }
  const { toast } = useUI();
  useEffect(() => watchBranches(setList, (e) => toast(errText(e))), [toast]);

  if (page === 'new') return <BranchForm menu={menu} users={users} adminPhone={adminPhone} branches={list || []} onBack={() => setPage(null)} />;
  if (page && page.edit) return <BranchForm branch={page.edit} menu={menu} users={users} adminPhone={adminPhone} branches={list || []} onBack={() => setPage(null)} />;
  // Figma 578-3626: mỗi đối tác một dòng tên + mũi tên, nút Thêm đối tác ở cuối
  return (
    <Page className="s-pg" title="Quản lý đối tác" onBack={onBack} footer={<button className="a-btn s-add" onClick={() => setPage('new')}><Sym id="i-s-plus" size={20} />Thêm đối tác</button>}>
      {(list || []).map((b) => (
        <button key={b.slug} className="s-item" onClick={() => setPage({ edit: b })}>
          <b className="a-ell">{b.name}</b>
          <span className="s-chev"><Sym id="i-s-right" size={20} /></span>
        </button>
      ))}
      {list && list.length === 0 && <Empty icon="coffee" title="Chưa có đối tác" text="Bấm Thêm đối tác để tạo trang riêng cho chủ quán ngoài." />}
    </Page>
  );
}

const priceText = (m) => (typeof m.oatPrice === 'number' ? `${fmt(m.price)} · ${fmt(m.oatPrice)}` : fmt(m.price));

function BranchForm({ branch, menu, users, adminPhone, branches, onBack }) {
  const { toast, confirm } = useUI();
  const isNew = !branch;
  const [name, setName] = useDraft('b', 'br-name', branch ? branch.name : '');
  const [phone, setPhone] = useDraft('b', 'br-phone', branch ? branch.phone || '' : '');
  const slug = branch ? branch.slug : slugify(name);
  const [pay, setPay] = useDraft('b', 'br-pay', branch ? branch.pay || {} : {});
  const [pinSet, setPinSet] = useDraft('b', 'br-pinSet', branch ? branch.pinSet !== false : false);
  const [picked, setPicked] = useDraft('b', 'br-picked', () => menu.filter((m) => branch && m.branch === branch.slug).map((m) => m.id));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // 4 món gốc của quán (Bạc, Đen, Nâu, Cacao) không cấp cho đối tác: ẩn khỏi danh sách (trừ khi đang được cấp sẵn thì vẫn hiện để gỡ)
  const shown = menu.filter((m) => !['bac', 'den', 'nau', 'cacao'].includes(kindOfItem(m)) || (branch && m.branch === branch.slug));
  const flip = (id, v) => setPicked((p) => (v ? [...p, id] : p.filter((x) => x !== id)));
  const nameOf = (s) => (branches.find((b) => b.slug === s) || {}).name || s;

  const save = async () => {
    const ph = phone.replace(/\D/g, '');
    if (ph.length < 9 || ph.length > 11) return setError('Nhập số điện thoại của đối tác.');
    // SĐT dùng để đăng nhập ở /admin: không trùng SĐT chủ quán hay đối tác khác (trùng SĐT khách thì được)
    if (ph === adminPhone) return setError('Số này là của chủ quán, chọn số khác.');
    const dup = branches.find((b) => b.phone === ph && (!branch || b.slug !== branch.slug));
    if (dup) return setError(`Số này đã dùng cho đối tác ${dup.name}.`);
    if (!name.trim()) return setError('Nhập tên đối tác.');
    if (isNew) {
      if (!SLUG_RE.test(slug) || slug.length < 2) return setError('Tên đối tác cần ít nhất 2 chữ hoặc số.');
      if (RESERVED_SLUGS.includes(slug)) return setError('Tên này trùng đường dẫn có sẵn của app, chọn tên khác.');
      if (branches.some((b) => b.slug === slug) || users[branchOwnerId(slug)]) return setError('Đã có đối tác trùng đường dẫn này, chọn tên khác.');
    }
    setBusy(true);
    try {
      const used = ph !== (branch && branch.phone) && await phoneTaken(ph);
      if (used && used.shop) { setBusy(false); return setError('Số này là của chủ quán, chọn số khác.'); }
      if (isNew) await createBranch({ slug, name: name.trim(), phone: ph, menuIds: picked, pay: cleanPay(pay) });
      else await updateBranch(branch, { name: name.trim(), phone: ph, menuIds: picked, allMenu: menu, pay: cleanPay(pay) });
      toast(isNew ? 'Đã tạo. Đối tác đăng nhập bằng số điện thoại để tự tạo PIN' : 'Đã lưu', true); onBack();
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  // Admin không xem được PIN, chỉ đặt lại: đối tác mở link sẽ tạo PIN mới, máy cũ bị khoá
  const resetPin = async () => {
    if (!(await confirm({ title: 'Đặt lại mã PIN?', msg: 'Máy đang đăng nhập của đối tác sẽ bị khoá. Lần đăng nhập tiếp theo, đối tác tự tạo PIN mới.', ok: 'Đặt lại' }))) return;
    try { await resetBranchPin(branch); setPinSet(false); toast('Đã đặt lại PIN', true); } catch (e) { setError(errText(e)); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Xoá đối tác ${branch.name}?`, msg: 'Đối tác không đăng nhập được nữa. Các món được cấp quay về của quán. Đơn cũ vẫn giữ lại.', ok: 'Xoá đối tác', danger: true }))) return;
    try { await deleteBranch(branch, menu); toast('Đã xoá đối tác', true); onBack(); } catch (e) { setError(errText(e)); }
  };

  // Figma 578-3668: thẻ tên + link, thẻ đối tác (đăng nhập), rồi danh sách món được cấp
  return (
    <Page className="s-pg s-form b-form" title={isNew ? 'Đối tác mới' : 'Sửa đối tác'} onBack={onBack}
      footer={<div style={{ display: 'flex', gap: 8 }}>{!isNew && <Btn kind="danger" onClick={remove} disabled={busy}>Xóa đối tác</Btn>}<Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu lại'}</Btn></div>}>
      <div className="b-card">
        <label className="b-line"><span>Số điện thoại</span>
          <input type="tel" inputMode="numeric" placeholder="0901234567" value={phone} maxLength={13} aria-label="Số điện thoại đối tác" onChange={(e) => { setPhone(e.target.value); setError(''); }} /></label>
        <hr />
        <label className="b-line"><span>Tên đối tác</span>
          <input type="text" placeholder="Camcha" value={name} maxLength={30} aria-label="Tên đối tác" onChange={(e) => { setName(e.target.value); setError(''); }} /></label>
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
      {shown.some((m) => !(m.branch && (!branch || m.branch !== branch.slug))) && (
        <>
          <h2 className="b-head">Menu đối tác</h2>
          {shown.map((m) => {
            const other = m.branch && (!branch || m.branch !== branch.slug) ? m.branch : null;
            return (
              <div key={m.id} className="s-dishcard" style={{ cursor: 'default', opacity: other ? 0.5 : 1 }}>
                <span className="s-name"><b className="a-ell">{m.name}</b><small>{other ? `Của đối tác ${nameOf(other)}` : priceText(m)}</small></span>
                <Toggle on={picked.includes(m.id)} onChange={(v) => !other && flip(m.id, v)} label={`Cấp món ${m.name}`} />
              </div>
            );
          })}
        </>
      )}
      {error && <p className="a-err">{error}</p>}
    </Page>
  );
}
