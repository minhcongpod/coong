import React, { useState, useEffect, useRef } from 'react';
import { saveMenuItem, saveShop, deleteMenuItem, watchBranches } from '../db';
import { Sym, Page, Btn, Toggle, fmt, blobOf, pub, useUI, errText, kindOfItem, flagsOf } from './ui.jsx';
import { createPortal } from 'react-dom';
import { GRADS, META, DrinkHome, DrinkDetail, drinkOf } from './Drinks.jsx';

// Thêm món mới / sửa món tự thêm (theo Figma "Thêm món mới"): một trang, thẻ xem trước ở trên cùng.
// Ảnh cốc và ảnh nền thu nhỏ ngay trên máy rồi lưu thẳng vào menu/{id} (data URL), không cần kho ảnh riêng.

// lựa chọn có sẵn cho món: tên trên trang, các nút khách thấy ở trang chi tiết
// Sữa tươi / Yến mạch chỉ còn cho món đã bật sẵn (Camcha); món mới tự tạo nhóm Loại sữa
const OPTS = [['size', 'Size'], ['hot', 'Nóng/Lạnh'], ['sweet', 'Ngọt'], ['milk', 'Sữa tươi/Yến mạch']];
// tên món tối đa 8 ký tự: vừa một dòng trên thẻ (cỡ chữ 32px) mà không đẩy icon Nóng/Lạnh ra ngoài
const NAME_MAX = 8;
const OPT_MAX = 10; // tên lựa chọn và tên nhóm tối đa 10 ký tự
const SURF = '#1a1a1a'; // bg/surface (trắng 10% trên nền đen)
const ADDABLE = ['size', 'hot', 'sweet'];
// giá cộng thêm của lựa chọn có sẵn: hot [Lạnh, Nóng], sweet [100, 50, 0]
const OP0 = { hot: [0, 0], sweet: [0, 0, 0] };
const CUP_H = 900, CUP_W = 600, BG_W = 1000, BG_H = 1700;
const digits = (v) => v.replace(/\D/g, '').slice(0, 7);
const loadImg = (file) => new Promise((res, rej) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
// xuất ảnh: thử WebP (Safari cũ trả về PNG), giảm chất lượng/kích thước cho tới khi đủ nhẹ
function exportCanvas(c, type, max) {
  let q = 0.86, url = c.toDataURL(type, q);
  while (url.length > max && q > 0.4) { q -= 0.12; url = c.toDataURL(type, q); }
  return url;
}
function shrink(c, max, alpha) {
  let url = exportCanvas(c, 'image/webp', max);
  if (!url.startsWith('data:image/webp')) url = alpha ? c.toDataURL('image/png') : exportCanvas(c, 'image/jpeg', max);
  let cur = c;
  while (url.length > max && cur.width > 200) {   // PNG quá nặng: thu nhỏ dần
    const n = document.createElement('canvas'); n.width = Math.round(cur.width * 0.8); n.height = Math.round(cur.height * 0.8);
    n.getContext('2d').drawImage(cur, 0, 0, n.width, n.height); cur = n;
    url = exportCanvas(cur, 'image/webp', max); if (!url.startsWith('data:image/webp')) url = alpha ? cur.toDataURL('image/png') : exportCanvas(cur, 'image/jpeg', max);
  }
  return url;
}
// ảnh cốc: cắt sát phần trong suốt quanh cốc, đưa về tối đa 600 × 900
async function makeCup(file) {
  const img = await loadImg(file), w0 = img.naturalWidth, h0 = img.naturalHeight;
  const a = document.createElement('canvas'); a.width = w0; a.height = h0; const x = a.getContext('2d'); x.drawImage(img, 0, 0);
  let l = w0, t = h0, r = -1, b = -1;
  try {
    const d = x.getImageData(0, 0, w0, h0).data;
    for (let y = 0; y < h0; y += 2) for (let xx = 0; xx < w0; xx += 2) if (d[(y * w0 + xx) * 4 + 3] > 12) { if (xx < l) l = xx; if (xx > r) r = xx; if (y < t) t = y; if (y > b) b = y; }
  } catch (e) { /* ảnh không đọc được điểm ảnh: giữ nguyên */ }
  if (r < 0) { l = 0; t = 0; r = w0 - 1; b = h0 - 1; }
  const cw = r - l + 1, ch = b - t + 1, k = Math.min(1, CUP_H / ch, CUP_W / cw);
  const c = document.createElement('canvas'); c.width = Math.round(cw * k); c.height = Math.round(ch * k);
  c.getContext('2d').drawImage(a, l, t, cw, ch, 0, 0, c.width, c.height);
  return { cup: shrink(c, 330000, true), aspect: c.width / c.height };
}
const lum = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
const hex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const avg = (ctx, x, y, w, h) => { const d = ctx.getImageData(x, y, w, h).data; const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; } const n = d.length / 4; return s.map((v) => v / n); };
// ảnh nền: cắt kiểu "cover" về 1000 × 1700; lấy màu dự phòng ở mép dưới và chọn chữ sáng/tối theo độ sáng nửa trên
async function makeBg(file) {
  const img = await loadImg(file), c = document.createElement('canvas'); c.width = BG_W; c.height = BG_H;
  const x = c.getContext('2d'), k = Math.max(BG_W / img.naturalWidth, BG_H / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
  x.drawImage(img, (BG_W - w) / 2, (BG_H - h) / 2, w, h);
  const base = hex(avg(x, 0, BG_H - 40, BG_W, 40)), top = avg(x, 0, 0, BG_W, BG_H / 2);
  return { photo: shrink(c, 420000, false), base, text: lum(top) > 0.62 ? 'dark' : 'light' };
}
const toneOf = (top) => (lum([1, 3, 5].map((i) => parseInt(top.slice(i, i + 2), 16))) > 0.62 ? 'dark' : 'light');

const urlToData = (u) => fetch(u).then((r) => r.blob()).then((b) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); }));
// branch: đối tác sửa món được cấp ở trang y hệt chủ quán, chỉ bỏ Món của, Ưu tiên và Xoá món (việc của chủ quán)
export default function NewDish({ dish, shop, onBack, branch }) {
  const { toast, confirm } = useUI();
  const edit = !!(dish && dish.id);
  // 5 món có sẵn (Đen, Nâu, Bạc, Cacao, Camcha) cũng sửa ở trang này: chưa đổi ảnh/nền thì giữ nguyên thiết kế gốc
  // Bạc luôn dùng nền + cốc gốc, khoá không cho đổi: kể cả khi doc menu lỡ lưu look (ảnh matcha) thì bỏ qua, lưu lại sẽ xoá look
  const lockBac = edit && kindOfItem(dish) === 'bac' && (!dish.kind || dish.kind === 'bac') && !dish.branch;
  const bkind = edit && (!dish.look || lockBac) ? kindOfItem(dish) : '', built = !!(bkind && META[bkind]);
  const F = built ? flagsOf(bkind) : null;
  const staleLook = lockBac && !!dish.look;
  const L0 = (!staleLook && dish && dish.look) || {}, O = (!staleLook && dish && dish.opts) || (F ? { size: !!F.size, hot: !!F.hot, sweet: !!F.sweet, milk: !!F.milk } : { size: false, hot: false, sweet: false, milk: false });
  const [touched, setTouched] = useState(false); // đã đổi ảnh cốc hoặc nền
  const [bgSet, setBgSet] = useState(edit); // món mới: thẻ Ảnh món xám tới khi chọn nền
  const [name, setName] = useState(dish ? dish.name || '' : '');
  const [price, setPrice] = useState(dish && dish.price ? String(dish.price) : '');
  const [upsize, setUpsize] = useState(dish && typeof dish.upsize === 'number' ? String(dish.upsize) : '5000');
  const [oat, setOat] = useState(dish && typeof dish.oatPrice === 'number' ? String(dish.oatPrice) : (bkind === 'camcha' ? '29000' : ''));
  const [opts, setOpts] = useState(O);
  const [look, setLook] = useState({ top: L0.top || GRADS[0][0], bottom: L0.bottom || GRADS[0][1], cup: L0.cup || '', aspect: L0.aspect || 2 / 3, photo: L0.photo || '', base: L0.base || '', text: L0.text || 'light' });
  const [owner, setOwner] = useState((dish && dish.branch) || '');
  const dkind = edit ? kindOfItem(dish) : '';
  const [first, setFirst] = useState(!!dkind && shop.startDrink === dkind);
  const [branches, setBranches] = useState([]);
  const [sheet, setSheet] = useState(''); // 'cup' | 'bg' | 'grp' (nhóm lựa chọn) | 'opt:size'...
  // nhóm lựa chọn tự đặt: [{ name, items: [{ name, price }] }]
  const [groups, setGroups] = useState(() => ((dish && dish.groups) || []).map((g) => ({ name: g.name || '', items: (g.items || []).map((it) => ({ name: it.name || '', price: it.price || 0 })) })));
  const [op, setOp] = useState(() => { const p = (dish && dish.optPrice) || {}; return { hot: [0, 1].map((i) => Number((p.hot || [])[i]) || 0), sweet: [0, 1, 2].map((i) => Number((p.sweet || [])[i]) || 0) }; });
  const setOpP = (k, i, v) => setOp((x) => ({ ...x, [k]: x[k].map((n, j) => (j === i ? Number(v) || 0 : n)) }));
  const [gd, setGd] = useState(null); // nhóm đang sửa: { i, name, items }
  const openGroup = (i) => { const g = i >= 0 ? groups[i] : { name: '', items: [{ name: '', price: 0 }] }; setGd({ i, name: g.name, items: g.items.map((x) => ({ ...x })) }); setSheet('grp'); };
  const gItem = (j, k, v) => setGd((d) => ({ ...d, items: d.items.map((x, n) => (n === j ? { ...x, [k]: v } : x)) }));
  const saveGroup = () => {
    const items = gd.items.filter((x) => x.name.trim()).map((x) => ({ name: x.name.trim().slice(0, 20), price: Number(x.price) || 0 }));
    if (!gd.name.trim()) return toast('Nhập tên lựa chọn');
    if (items.length < 1) return toast('Thêm ít nhất 1 lựa chọn');
    const g = { name: gd.name.trim().slice(0, 20), items };
    setGroups((gs) => (gd.i >= 0 ? gs.map((x, n) => (n === gd.i ? g : x)) : [...gs, g])); setSheet(''); setGd(null);
  };
  const dropGroup = () => { setGroups((gs) => gs.filter((x, n) => n !== gd.i)); setSheet(''); setGd(null); };
  const [busy, setBusy] = useState('');
  const [prev, setPrev] = useState(null); // null: tắt · 'home': thẻ món · 0: trang chi tiết
  const homeRef = useRef(null);
  const cupIn = useRef(null), bgIn = useRef(null);
  useEffect(() => (branch ? undefined : watchBranches(setBranches, () => {})), [branch]);

  const keep = built; // 5 món gốc: khoá thẻ gốc, không đổi ảnh/nền
  const bg = keep ? META[bkind].card : look.photo ? `url(${blobOf(look.photo)}) center/cover no-repeat ${look.base || look.bottom}` : `linear-gradient(180deg,${look.top} 0%,${look.bottom} 57.4%)`;
  const fg = keep ? (['nau', 'bac'].includes(bkind) ? '#000' : '#fff') : look.text === 'dark' ? '#000' : '#fff';
  const cupSrc = keep ? pub(`${bkind}.webp`) : look.cup ? blobOf(look.cup) : '';
  const pickCup = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    setBusy('cup'); try { const r = await makeCup(f); setLook((l) => ({ ...l, ...r })); setTouched(true); setSheet(''); } catch (er) { toast('Không đọc được ảnh'); } setBusy('');
  };
  const pickBg = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    setBusy('bg'); try { const r = await makeBg(f); setLook((l) => ({ ...l, ...r })); setTouched(true); setBgSet(true); } catch (er) { toast('Không đọc được ảnh'); } setBusy('');
  };
  const opt = (k) => (v) => setOpts((o) => ({ ...o, [k]: v }));

  // xem trước đúng như app khách: thẻ món trên trang chủ, bấm thẻ để mở trang chi tiết
  const draft = () => {
    const p = Number(price) || 0, o = { size: !!opts.size, hot: !!opts.hot, sweet: !!opts.sweet, milk: !!opts.milk };
    const m = { id: 'nd-preview', name: name.trim() || 'Tên món', kind: dkind || 'mpreview', price: p, upsize: opts.size ? Number(upsize) || 0 : 0, ...(opts.milk ? { oatPrice: Number(oat) || p } : {}), opts: o, groups, optPrice: op };
    if (!keep) m.look = bgSet ? { cup: look.cup, aspect: look.aspect, top: look.top, bottom: look.bottom, text: look.text, ...(look.photo ? { photo: look.photo, base: look.base } : {}) }
      : { cup: look.cup, aspect: look.aspect, top: SURF, bottom: SURF, text: 'light' }; // chưa có ảnh nền: nền bg/surface
    if (keep && !look.cup) m.kind = bkind;
    return [drinkOf(m)];
  };
  const pvItems = prev != null ? draft() : null;

  const save = async () => {
    const p = Number(price);
    if (!name.trim()) return toast('Nhập tên món');
    if (!(p > 0)) return toast('Nhập giá bán');
    if (!edit && !look.photo) { setSheet('bg'); return toast('Thêm ảnh nền'); }
    if (!look.cup && !built) { setSheet('cup'); return toast('Thêm ảnh cốc'); }
    const kind = edit ? dkind : `m${Date.now().toString(36)}`;
    setBusy('save');
    // món có sẵn mới đổi nền: lấy ảnh cốc gốc làm ảnh cốc của món
    let cup = look.cup, aspect = look.aspect;
    if (built && touched && !cup) { try { cup = await urlToData(pub(`${bkind}.webp`)); aspect = META[bkind].aspect; } catch (er) { setBusy(''); return toast('Không đọc được ảnh cốc gốc'); } }
    const data = {
      name: name.trim(), kind, price: p, upsize: opts.size ? Number(upsize) || 0 : 0,
      ...(opts.milk ? { oatPrice: Number(oat) || p } : {}),
      branch: owner || '',
      opts: { size: !!opts.size, hot: !!opts.hot, sweet: !!opts.sweet, milk: !!opts.milk },
      groups,
      optPrice: { hot: opts.hot ? op.hot : [0, 0], sweet: opts.sweet ? op.sweet : [0, 0, 0] },
      ...(keep ? (dish && dish.look ? { look: null } : {}) : { look: { cup, aspect, top: look.top, bottom: look.bottom, text: look.text, ...(look.photo ? { photo: look.photo, base: look.base } : {}), v: Date.now() } }),
      ...(edit ? {} : { cost: 0 }),
    };
    try {
      await saveMenuItem(edit ? { id: dish.id, ...data } : data);
      if (first !== (shop.startDrink === kind)) await saveShop({ startDrink: first ? kind : null });
      toast(edit ? 'Đã lưu' : 'Đã thêm món', true); onBack();
    } catch (er) { toast(errText(er)); setBusy(''); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Xoá món ${dish.name}?`, msg: 'Món sẽ biến mất khỏi menu của khách.', ok: 'Xoá món', danger: true }))) return;
    try { await deleteMenuItem(dish.id); if (shop.startDrink === dish.kind) await saveShop({ startDrink: null }); toast('Đã xoá món', true); onBack(); } catch (er) { toast(errText(er)); }
  };

  return (
    <>
      <Page
        className="s-pg nd-pg" onBack={onBack}
        head={<><h1 className="nd-title">{edit ? 'Sửa món' : 'Thêm món'}</h1><button type="button" className="nd-eye" onClick={() => setPrev('home')} aria-label="Xem trước món"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg></button></>}
        footer={edit && !built && !branch
          ? <div className="nd-foot"><Btn kind="danger" onClick={remove}>Xoá món</Btn><Btn onClick={save} disabled={!!busy}>{busy === 'save' ? 'Đang lưu…' : 'Lưu lại'}</Btn></div>
          : <Btn onClick={save} disabled={!!busy}>{busy === 'save' ? (edit ? 'Đang lưu…' : 'Đang thêm…') : edit ? 'Lưu lại' : 'Thêm món'}</Btn>}
      >
        <div className="nd-group">
          <label className="nd-row"><span>Tên món</span><input type="text" placeholder="Nhập tên món" maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="nd-row"><span>Giá</span><input type="tel" inputMode="numeric" placeholder="0" value={price ? fmt(Number(price)) : ''} onChange={(e) => setPrice(digits(e.target.value))} /></label>
        </div>

        <div className="nd-hero" style={bgSet ? { background: bg, color: fg } : undefined}>
          <div className="nd-info">
            <b>Ảnh món</b>
            {!built && <div className="nd-acts">
              <button type="button" onClick={() => setSheet('bg')}><Sym id="i-s-theme" size={16} />Nền</button>
              <button type="button" onClick={() => setSheet('cup')}><Sym id="i-s-cup" size={16} />Cốc</button>
            </div>}
          </div>
          {cupSrc ? <img className="nd-cup" src={cupSrc} alt="" onClick={built ? undefined : () => setSheet('cup')} /> : <button type="button" className="nd-add" onClick={() => setSheet('cup')} aria-label="Thêm ảnh cốc"><Sym id="i-plus" size={24} /></button>}
        </div>

        <div className="nd-group">
          {OPTS.filter(([k]) => opts[k]).map(([k, t]) => (
            <button type="button" key={k} className="nd-row nd-link" onClick={() => setSheet('opt:' + k)}><span>{t}</span><Sym id="i-s-right" size={20} /></button>
          ))}
          {groups.map((g, i) => (
            <button type="button" key={'g' + i} className="nd-row nd-link" onClick={() => openGroup(i)}><span>{g.name}</span><Sym id="i-s-right" size={20} /></button>
          ))}
          {<button type="button" className="nd-row nd-link nd-addopt" onClick={() => openGroup(-1)}><svg className="nd-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg><span>Thêm lựa chọn</span></button>}
        </div>

        {!branch && <label className="nd-group"><span className="nd-row"><span>Món của</span><span className="nd-val">{owner ? ((branches.find((b) => b.slug === owner) || {}).name || owner) : 'Coong'}<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m8 9 4-4 4 4M8 15l4 4 4-4" /></svg></span></span>
          <select className="nd-sel" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Món của"><option value="">Coong</option>{branches.map((b) => <option key={b.slug} value={b.slug}>{b.name || b.slug}</option>)}</select>
        </label>}

        {!branch && <div className="nd-group"><div className="nd-row"><span>Ưu tiên</span><Toggle on={first} onChange={setFirst} label="Ưu tiên" /></div></div>}
      </Page>

      {pvItems && document.querySelector('.a-stage') && createPortal(
        <div className="nd-prev">
          <DrinkHome ref={homeRef} items={pvItems} count={0} unread={0} onCart={() => {}} onBell={() => {}} onOpen={() => setPrev(0)} startId={pvItems[0].id} />
          {prev === 0 && <DrinkDetail item={pvItems[0]} index={0} items={pvItems} onIndex={() => {}} home={homeRef.current} count={0} onClose={() => setPrev('home')} onCart={() => {}} onAdd={() => {}} onBuy={() => {}} />}
          {prev === 'home' && <button type="button" className="a-back nd-pvx" onClick={() => setPrev(null)} aria-label="Đóng xem trước"><Sym id="i-close" size={28} /></button>}
        </div>, document.querySelector('.a-stage'))}
      <input ref={cupIn} type="file" accept="image/png,image/webp,image/*" hidden onChange={pickCup} />
      <input ref={bgIn} type="file" accept="image/*" hidden onChange={pickBg} />
      {sheet && (
        <div className="nd-dim" onClick={() => setSheet('')}>
          <div className="nd-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <i className="nd-grab" />
            {sheet === 'cup' ? (
              <>
                <div className="nd-shead"><h3>Ảnh cốc</h3><p className="nd-note nd-sub">Ảnh 600 × 900 px · PNG/WebP nền trong suốt</p></div>
                <button type="button" className="nd-bgbox nd-cupbox" onClick={() => cupIn.current.click()} disabled={!!busy} aria-label={cupSrc ? 'Đổi ảnh cốc' : 'Chọn ảnh cốc'}>
                  {cupSrc && <img src={cupSrc} alt="" />}
                  {busy === 'cup' ? <span className="nd-pill nd-pillc">Đang xử lý…</span> : cupSrc ? <span className="nd-pill nd-pillc">Đổi ảnh</span> : <svg className="nd-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>}
                </button>
              </>
            ) : sheet === 'grp' && gd ? (
              <>
                <input className="nd-gname" type="text" placeholder="Tên lựa chọn" maxLength={OPT_MAX} value={gd.name} onChange={(e) => setGd((d) => ({ ...d, name: e.target.value }))} aria-label="Tên lựa chọn" />
                {gd.i < 0 && !gd.name && ADDABLE.some((k) => !opts[k]) && (
                  <div className="nd-sugg">{OPTS.filter(([k]) => ADDABLE.includes(k) && !opts[k]).map(([k, t]) => <button type="button" key={k} onClick={() => { opt(k)(true); setSheet(''); setGd(null); }}>{t}</button>)}</div>
                )}
                <div className="nd-group nd-items">
                  {gd.items.map((x, j) => (
                    <div className="nd-row nd-item" key={j}>
                      <button type="button" className="nd-x" onClick={() => setGd((d) => ({ ...d, items: d.items.filter((_, n) => n !== j) }))} aria-label="Bỏ"><svg className="nd-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
                      <input type="text" placeholder="Lựa chọn" maxLength={OPT_MAX} value={x.name} onChange={(e) => gItem(j, 'name', e.target.value)} />
                      <input className="nd-price" type="tel" inputMode="numeric" placeholder="0" value={x.price ? fmt(Number(x.price)) : ''} onChange={(e) => gItem(j, 'price', digits(e.target.value))} />
                    </div>
                  ))}
                  <button type="button" className="nd-row nd-link nd-addopt nd-additem" onClick={() => setGd((d) => ({ ...d, items: [...d.items, { name: '', price: 0 }] }))}><svg className="nd-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg><span>Thêm</span></button>
                </div>
                {gd.i >= 0
                  ? <div className="nd-foot"><Btn kind="danger" onClick={dropGroup}>Xoá</Btn><Btn onClick={saveGroup}>Lưu lại</Btn></div>
                  : <Btn onClick={saveGroup}>Thêm lựa chọn</Btn>}
              </>
            ) : sheet.startsWith('opt:') ? (() => {
              const k = sheet.slice(4), t = (OPTS.find(([x]) => x === k) || [])[1];
              // [tên, giá, đổi giá (null: cố định 0)]
              const ch = {
                size: [['L', 0, null], ['XL', Number(upsize) || 0, (v) => setUpsize(v)]],
                hot: [['Lạnh', op.hot[0], (v) => setOpP('hot', 0, v)], ['Nóng', op.hot[1], (v) => setOpP('hot', 1, v)]],
                sweet: [['100', op.sweet[0], (v) => setOpP('sweet', 0, v)], ['50', op.sweet[1], (v) => setOpP('sweet', 1, v)], ['0', op.sweet[2], (v) => setOpP('sweet', 2, v)]],
                milk: [['Sữa tươi', 0, null], ['Yến mạch', Math.max(0, (Number(oat) || 0) - (Number(price) || 0)), (v) => setOat(String((Number(price) || 0) + (Number(v) || 0)))]],
              }[k] || [];
              return (
                <>
                  <div className="nd-gname nd-ro">{t}</div>
                  <div className="nd-group nd-items">{ch.map(([n, v, set]) => <label className="nd-row nd-item" key={n}><span>{n}</span>{set ? <input className="nd-price" type="tel" inputMode="numeric" placeholder="0" value={v ? fmt(Number(v)) : ''} onChange={(e) => set(digits(e.target.value))} aria-label={`Giá ${n}`} /> : <small>0</small>}</label>)}</div>
                  <div className="nd-foot"><Btn kind="danger" onClick={() => { opt(k)(false); setSheet(''); }}>Xoá</Btn><Btn onClick={() => setSheet('')}>Lưu lại</Btn></div>
                </>
              );
            })() : (
              <>
                <div className="nd-shead"><h3>Nền</h3><p className="nd-note nd-sub">Ảnh dọc 1000 × 1700 px · JPG/WebP, dưới 400 KB</p></div>
                <button type="button" className="nd-bgbox" onClick={() => bgIn.current.click()} disabled={!!busy} aria-label={look.photo || keep ? 'Đổi ảnh nền' : 'Chọn ảnh nền'}
                  style={look.photo ? { background: `url(${blobOf(look.photo)}) center/cover no-repeat` } : keep ? { background: META[bkind].card } : bgSet ? { background: bg } : undefined}>
                  {busy === 'bg' ? <span className="nd-pill nd-pillc">Đang xử lý…</span> : look.photo || keep || bgSet ? <span className="nd-pill nd-pillc">Đổi ảnh</span> : <svg className="nd-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>}
                </button>
              </>
            )}
            {!(sheet === 'grp' || sheet.startsWith('opt:')) && <Btn onClick={() => setSheet('')}>Xong</Btn>}
          </div>
        </div>
      )}
    </>
  );
}
