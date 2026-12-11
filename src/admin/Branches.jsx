import React, { useState, useEffect } from 'react';
import { watchBranches, createBranch, updateBranch, deleteBranch } from '../db';
import { APP_URL } from '../telegram';
import { Sym, Page, Btn, Toggle, Empty, fmt, phoneText, useUI, errText } from './ui.jsx';

// Quản lý chi nhánh: chủ quán ngoài gửi món lên app bán. Mỗi chi nhánh có trang riêng coongcafe.web.app/admin/{slug},
// đăng nhập bằng PIN của chủ chi nhánh; chủ chi nhánh chỉ thấy đơn, món và sổ thu chi của chi nhánh mình.

// Những đường dẫn đã dùng cho trang chủ quán (Telegram, link sâu): không đặt làm tên chi nhánh
export const RESERVED_SLUGS = ['order', 'orders', 'history', 'wallet', 'menu', 'account', 'settings', 'quanly', 'admin', 'login'];

export const slugify = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export default function Branches({ menu, users, onBack }) {
  const [list, setList] = useState(null);
  const [page, setPage] = useState(null); // 'new' | { edit: branch }
  const { toast } = useUI();
  useEffect(() => watchBranches(setList, (e) => toast(errText(e))), [toast]);

  if (page === 'new') return <BranchForm menu={menu} users={users} branches={list || []} onBack={() => setPage(null)} />;
  if (page && page.edit) return <BranchForm branch={page.edit} menu={menu} users={users} branches={list || []} onBack={() => setPage(null)} />;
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

function BranchForm({ branch, menu, users, branches, onBack }) {
  const { toast, confirm } = useUI();
  const isNew = !branch;
  const owner = branch && users[branch.ownerPhone];
  const [name, setName] = useState(branch ? branch.name : '');
  const slug = branch ? branch.slug : slugify(name);
  const [ownerName, setOwnerName] = useState(owner ? owner.name : '');
  const [phone, setPhone] = useState(branch ? branch.ownerPhone : '');
  const [pin, setPin] = useState('');
  const [picked, setPicked] = useState(() => menu.filter((m) => branch && m.branch === branch.slug).map((m) => m.id));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const flip = (id, v) => setPicked((p) => (v ? [...p, id] : p.filter((x) => x !== id)));
  const link = `${APP_URL}/admin/${slug || 'ten-chi-nhanh'}`;
  const nameOf = (s) => (branches.find((b) => b.slug === s) || {}).name || s;

  const save = async () => {
    const p = phone.replace(/\D/g, '');
    if (!name.trim()) return setError('Nhập tên chi nhánh.');
    if (isNew) {
      if (!SLUG_RE.test(slug) || slug.length < 2) return setError('Tên chi nhánh cần ít nhất 2 chữ hoặc số.');
      if (RESERVED_SLUGS.includes(slug)) return setError('Tên này trùng đường dẫn có sẵn của app, chọn tên khác.');
      if (branches.some((b) => b.slug === slug)) return setError('Đã có chi nhánh trùng đường dẫn này, chọn tên khác.');
      if (p.length < 9 || p.length > 11) return setError('Số điện thoại chủ chưa đúng.');
      if (users[p]) return setError('Số điện thoại này đã có tài khoản.');
      if (!/^\d{4}$/.test(pin)) return setError('PIN gồm 4 số.');
    } else if (pin && !/^\d{4}$/.test(pin)) return setError('PIN gồm 4 số.');
    setBusy(true);
    try {
      if (isNew) await createBranch({ slug, name: name.trim(), ownerName: ownerName.trim(), ownerPhone: p, pin, menuIds: picked });
      else await updateBranch(branch, { name: name.trim(), ownerName: ownerName.trim(), pin, menuIds: picked, allMenu: menu });
      toast('Đã lưu', true); onBack();
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Xoá chi nhánh ${branch.name}?`, msg: 'Chủ chi nhánh không đăng nhập được nữa. Các món được cấp quay về của quán. Đơn cũ vẫn giữ lại.', ok: 'Xoá chi nhánh', danger: true }))) return;
    try { await deleteBranch(branch, menu); toast('Đã xoá chi nhánh', true); onBack(); } catch (e) { setError(errText(e)); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast('Đã sao chép link', true); } catch (e) { toast(link); } };

  // Figma 578-3668: thẻ tên + link, thẻ chủ chi nhánh (đăng nhập), rồi danh sách món được cấp
  return (
    <Page className="s-pg s-form b-form" title={isNew ? 'Chi nhánh mới' : branch.name} onBack={onBack}
      footer={<div style={{ display: 'flex', gap: 8 }}>{!isNew && <Btn kind="danger" onClick={remove} disabled={busy}>Xoá</Btn>}<Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu lại'}</Btn></div>}>
      <div className="b-card">
        <label className="b-line"><span>Tên chi nhánh</span>
          <input type="text" placeholder="Camcha" value={name} maxLength={30} aria-label="Tên chi nhánh" onChange={(e) => { setName(e.target.value); setError(''); }} /></label>
        <hr />
        <button type="button" className="b-link" onClick={copy} aria-label="Sao chép link chi nhánh">{link}</button>
      </div>
      <div className="b-card">
        <label className="b-line"><span>Chủ chi nhánh</span>
          <input type="text" placeholder="Tên" value={ownerName} maxLength={30} aria-label="Tên chủ chi nhánh" onChange={(e) => setOwnerName(e.target.value)} /></label>
        <hr />
        <label className="b-line"><span>Số điện thoại</span>
          {isNew
            ? <input type="tel" inputMode="numeric" placeholder="09..." value={phone} aria-label="Số điện thoại chủ" onChange={(e) => { setPhone(e.target.value.replace(/[^\d\s]/g, '')); setError(''); }} />
            : <input type="text" value={phoneText(branch.ownerPhone)} disabled aria-label="Số điện thoại chủ" />}</label>
        <hr />
        <label className="b-line"><span>PIN</span>
          <input type="tel" inputMode="numeric" maxLength={4} placeholder={isNew ? '4 số' : 'Giữ nguyên'} value={pin} aria-label="PIN chủ chi nhánh"
            onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setError(''); }} /></label>
      </div>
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
