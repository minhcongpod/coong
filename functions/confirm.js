// Xác nhận đơn từ link Telegram: chữ ký HMAC cho link và các hàm dựng nội dung tin / trang kết quả (thuần, dễ kiểm thử)
import { createHmac, timingSafeEqual } from 'node:crypto';

export const signOrder = (secret, orderId) => createHmac('sha256', secret).update(`confirm:${orderId}`).digest('base64url');

export const verifyOrder = (secret, orderId, sig) => {
  if (typeof orderId !== 'string' || typeof sig !== 'string' || !orderId || orderId.includes('/')) return false;
  const a = Buffer.from(signOrder(secret, orderId)), b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
};

// Bot xem trước link của Telegram không được tự xác nhận đơn
export const isLinkBot = (ua = '') => /bot|telegram|preview|crawler|spider|facebookexternalhit|slurp/i.test(ua);

export const orderCode = (o, id = '') => (typeof o.no === 'number' ? `#${String(o.no).padStart(4, '0')}` : `#CG${String(id).slice(-4).toUpperCase()}`);

// Giống summary() của app chủ quán: "3 Đen, 2 Nâu", mỗi loại một lần theo thứ tự Đen, Nâu, Bạc
const kindOf = (name = '') => {
  const n = name.toLowerCase();
  return n.includes('bạc') ? 'Bạc' : n.includes('đen') ? 'Đen' : n.includes('nâu') ? 'Nâu' : /ca ?cao/.test(n) ? 'Cacao' : name;
};
export const summarize = (items = [], sep = ', ') => {
  const by = new Map(), order = ['Đen', 'Nâu', 'Bạc', 'Cacao'];
  items.forEach((x) => { const k = kindOf(x.name); by.set(k, (by.get(k) || 0) + (x.quantity || 1)); });
  const rank = (k) => { const i = order.indexOf(k); return i < 0 ? 99 : i; };
  return [...by].sort((a, b) => rank(a[0]) - rank(b[0])).map(([k, n]) => `${n} ${k}`).join(sep);
};

export const fmtMoney = (n) => Number(n || 0).toLocaleString('vi-VN');

export const debtText = (orders = []) => {
  const due = orders.filter((o) => !o.paid && o.status !== 'cancelled');
  if (!due.length) return '';
  const total = due.reduce((n, o) => n + (o.totalAmount || 0), 0);
  return ` Bạn còn ${due.length} đơn (${fmtMoney(total)}đ) chưa thanh toán.`;
};

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const escHtml = esc;

export const resultPage = (title, msg, appUrl, ok) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fbf6ee;font-family:-apple-system,system-ui,sans-serif;color:#2b1d12;text-align:center;padding:24px}main{max-width:340px}h1{font-size:22px;margin:12px 0 8px}p{color:#6b5848;line-height:1.5;margin:0 0 20px}a{display:inline-block;background:#2b1d12;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600}</style></head>
<body><main><div style="font-size:48px">${ok ? '✅' : '⚠️'}</div><h1>${esc(title)}</h1><p>${esc(msg)}</p><a href="${esc(appUrl)}">Mở app quản lý</a></main></body></html>`;
