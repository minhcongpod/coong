import React, { useState, useEffect } from 'react';
import { Sym } from './ui.jsx';

// Màn nhập PIN 4 số (đăng nhập, tạo PIN, đặt lại PIN của chủ quán)
export default function Login({ onLogin, title, heading, create, onBack }) {
  const [pin, setPin] = useState('');
  const [first, setFirst] = useState(''); // tạo PIN: lần nhập đầu, chờ nhập lại
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [errN, setErrN] = useState(0);

  // vào màn PIN là hiện bàn phím số ngay
  useEffect(() => { const el = document.getElementById('a-pin'); el && el.focus(); }, []);

  // đủ 4 số thì vào luôn, không cần nút
  const submit = async (value) => {
    if (busy) return;
    if (create && !first) { setFirst(value); setPin(''); return; }
    if (create && value !== first) { setError('Hai lần nhập không khớp, tạo lại nhé'); setFirst(''); setPin(''); setErrN((n) => n + 1); return; }
    setBusy(true);
    try { await onLogin(value); } catch (err) {
      setError(err.code === 'permission-denied' ? (create ? 'Không tạo được PIN, tải lại trang thử nhé' : 'Mã PIN không đúng!') : `Lỗi: ${err.code || err.message}`);
      setPin(''); setFirst(''); setBusy(false); setErrN((n) => n + 1);
      setTimeout(() => { const el = document.getElementById('a-pin'); el && el.focus(); }, 0);
    }
  };
  const change = (e) => {
    const v = e.target.value.replace(/\D/g, '').slice(0, 4);
    setPin(v); setError('');
    if (v.length === 4) submit(v);
  };

  return (
    <div className="a-tab a-login">
      {onBack && <button className="a-back" onClick={onBack} aria-label="Quay lại" style={{ position: 'absolute', top: 24, left: 24 }}><Sym id="i-back" size={24} /></button>}
      <div style={{ height: 64, display: 'flex', justifyContent: 'center', marginTop: -8 }}><span className="lgd"><Sym id="i-logo" size={153} /></span><img className="lgx" src="/logo.svg" alt="Coong" draggable="false" style={{ width: 157, height: 64, objectFit: 'contain' }} /></div>
      <div style={{ marginTop: 44, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ textAlign: 'center' }}>
          <h1 className="a-title">{heading || (title ? `Chào ${title}` : 'Chào Coong')}</h1>
          <p className="a-sub">{create ? (first ? 'Nhập lại mã PIN' : heading ? 'Nhập mã PIN mới' : 'Tạo mã PIN để đăng nhập') : 'Nhập mã PIN nào!'}</p>
        </div>
        <div key={errN} className={errN ? 'a-shake' : ''} style={{ display: 'flex', gap: 8, position: 'relative' }} onClick={() => document.getElementById('a-pin').focus()}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="a-field" style={{ flex: 1, justifyContent: 'center', padding: 0, fontSize: 24, fontWeight: 700, boxShadow: error ? 'inset 0 0 0 1.5px var(--err)' : i === Math.min(pin.length, 3) ? 'inset 0 0 0 1.5px #fff' : 'none' }}>
              {pin[i] ? '•' : ''}
            </div>
          ))}
          <input
            id="a-pin" autoFocus type="tel" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} aria-label="Mã PIN" disabled={busy}
            onChange={change}
            style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', cursor: 'pointer' }}
          />
        </div>
        {error && <p className="a-err" style={{ textAlign: 'center', marginTop: -8 }}>{error}</p>}
      </div>
    </div>
  );
}
