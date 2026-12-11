import React, { useState, useEffect } from 'react';
import { watchBranches, createBranch, updateBranch, deleteBranch } from '../db';
import { APP_URL } from '../telegram';
import { Sym, Page, Btn, Toggle, Empty, Field, fmt, phoneText, useUI, errText } from './ui.jsx';

// Quản lý chi nhánh: chủ quán ngoài gửi món lên app bán. Mỗi chi nhánh có trang riêng coongcafe.web.app/admin/{slug},
// đăng nhập bằng PIN của chủ chi nhánh; chủ chi nhánh chỉ thấy đơn, món và sổ thu chi của chi nhánh mình.

// Những đường dẫn đã dùng cho trang chủ quán (Telegram, link sâu): không đặt làm tên chi nhánh
export const RESERVED_SLUGS = ['order', 'orders', 'history', 'wallet', 'menu', 'account', 'settings', 'quanly', 'admin', 'login'];

export const slugify = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const Row = ({ label, children }) => <label className="s-row"><span>{label}</span>{children}</label>;

export default function Branches({ menu, users, onBack }) {
  const [list, setList] = useState(null);
  const [page, setPage] = useState(null); // 'new' | { edit: branch }
  const { toast } = useUI();
  useEffect(() => watchBranches(setList, (e) => toast(errText(e))), [toast]);

  if (page === 'new') return <BranchForm menu={menu} users={users} branches={list || []} onBack={() => setPage(null)} />;
  if (page && page.edit) return <BranchForm branch={page.edit} menu={menu} users={users} branches={list || []} onBack={() => setPage(null)} />;
  return (
    <Page className="s-pg" title="Quản lý chi nhánh" sub="Chủ quán ngoài gửi món lên app để bán" onBack={onBack} footer={<button className="a-btn s-add" onClick={() => setPage('new')}><Sym id="i-s-plus" size={20} />Thêm chi nhánh</button>}>
      {(list || []).map((b) => {
        const n = menu.filter((m) => m.branch === b.slug).length;
        return (
          <div key={b.slug} className="s-dishcard" role="button" tabIndex={0} onClick={() => setPage({ edit: b })}>
            <span className="s-name"><b className="a-ell">{b.name}</b><small>/admin/{b.slug} · {n} món</small></span>
            <span className="s-ctl"><span className="s-chev"><Sym id="i-s-right" size={20} /></span></span>
          </div>
        );
      })}
      {list && list.length === 0 && <Empty icon="coffee" title="Chưa có chi nhánh" text="Bấm Thêm chi nhánh để tạo trang riêng cho chủ quán ngoài." />}
    </Page>
  );
}

function BranchForm({ branch, menu, users, branches, onBack }) {
  const { toast, confirm } = useUI();
  const isNew = !branch;
  const owner = branch && users[branch.ownerPhone];
  const [name, setName] = useState(branch ? branch.name : '');
  const [slug, setSlug] = useState(branch ? branch.slug : '');
  const [slugTouched, setSlugTouched] = useState(false);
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
      if (!SLUG_RE.test(slug) || slug.length < 2) return setError('Địa chỉ chỉ gồm chữ thường, số và dấu gạch ngang (ít nhất 2 ký tự).');
      if (RESERVED_SLUGS.includes(slug)) return setError('Địa chỉ này đã dùng cho trang khác, chọn tên khác.');
      if (branches.some((b) => b.slug === slug)) return setError('Địa chỉ này đã có chi nhánh.');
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

  return (
    <Page className="s-pg s-form" title={isNew ? 'Chi nhánh mới' : 'Sửa chi nhánh'} onBack={onBack}
      footer={<div style={{ display: 'flex', gap: 8 }}>{!isNew && <Btn kind="danger" onClick={remove} disabled={busy}>Xoá</Btn>}<Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu lại'}</Btn></div>}>
      <Field placeholder="Tên chi nhánh (vd Camcha)" value={name} maxLength={30} aria-label="Tên chi nhánh"
        onChange={(e) => { setName(e.target.value); if (isNew && !slugTouched) setSlug(slugify(e.target.value)); setError(''); }} />
      <Row label="Địa chỉ"><input type="text" placeholder="camcha" value={slug} disabled={!isNew} maxLength={30} aria-label="Địa chỉ trang chi nhánh"
        onChange={(e) => { setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); setSlugTouched(true); setError(''); }} /></Row>
      <button type="button" className="a-sub" style={{ textAlign: 'left', wordBreak: 'break-all' }} onClick={copy}>{link} · bấm để sao chép</button>
      <Field placeholder="Tên chủ chi nhánh" value={ownerName} maxLength={30} aria-label="Tên chủ chi nhánh" onChange={(e) => setOwnerName(e.target.value)} />
      {isNew
        ? <Field placeholder="Số điện thoại chủ" type="tel" inputMode="numeric" value={phone} aria-label="Số điện thoại chủ" onChange={(e) => { setPhone(e.target.value.replace(/[^\d\s]/g, '')); setError(''); }} />
        : <Field value={phoneText(branch.ownerPhone)} disabled aria-label="Số điện thoại chủ" />}
      <Field placeholder={isNew ? 'PIN đăng nhập (4 số)' : 'Đổi PIN (để trống nếu giữ nguyên)'} type="tel" inputMode="numeric" maxLength={4} value={pin} aria-label="PIN chủ chi nhánh"
        onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setError(''); }} />
      <h2 className="h-head" style={{ marginTop: 8 }}>Món chi nhánh được hiển thị</h2>
      {menu.map((m) => {
        const other = m.branch && (!branch || m.branch !== branch.slug) ? m.branch : null;
        return (
          <div key={m.id} className="s-row" style={{ opacity: other ? 0.5 : 1 }}>
            <span className="a-ell" style={{ flex: 1 }}>{m.name}<small style={{ display: 'block', color: 'var(--mute)', fontWeight: 500 }}>{other ? `Của chi nhánh ${nameOf(other)}` : fmt(m.price)}</small></span>
            <Toggle on={picked.includes(m.id)} onChange={(v) => !other && flip(m.id, v)} label={`Cấp món ${m.name}`} />
          </div>
        );
      })}
      {menu.length === 0 && <p className="a-s">Chưa có món nào trong menu.</p>}
      {error && <p className="a-err">{error}</p>}
    </Page>
  );
}
