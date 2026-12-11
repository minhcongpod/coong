// Sao lưu tự động hằng ngày (chạy bởi GitHub Actions, không cần gói Blaze).
// Cùng định dạng với nút "Sao lưu ngay" trong app: backups/{id} + backups/{id}/parts/{n}, thêm cờ auto: true.
// Chỉ giữ các bản tự động trong 7 ngày gần nhất; bản sao lưu thủ công không bị xoá.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const key = JSON.parse(process.env.SERVICE_ACCOUNT);
initializeApp({ credential: cert(key), projectId: key.project_id });
const db = getFirestore();

const BK_COLS = ['orders', 'transactions', 'menu', 'wallets'];
const BK_CHUNK = 250000;
const BK_KEEP_MS = 7 * 24 * 3600 * 1000;
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

const data = {};
for (const c of BK_COLS) data[c] = rows(await db.collection(c).get());
data.users = rows(await db.collection('users').get()).filter((u) => u.role === 'customer');
const shop = await db.doc('meta/shop').get();
data.shop = shop.exists ? shop.data() : null;
const cnt = await db.doc('counters/orders').get();
data.counter = cnt.exists ? cnt.data() : null;

const createdAt = new Date().toISOString();
const text = JSON.stringify({ app: 'coong', version: 1, createdAt, data });
const parts = [];
for (let i = 0; i < text.length; i += BK_CHUNK) parts.push(text.slice(i, i + BK_CHUNK));
const id = createdAt.replace(/[:.]/g, '-');
for (let i = 0; i < parts.length; i += 3) {
  const batch = db.batch();
  parts.slice(i, i + 3).forEach((t, k) => batch.set(db.doc(`backups/${id}/parts/${String(i + k).padStart(4, '0')}`), { i: i + k, text: t }));
  await batch.commit();
}
// thông tin ghi sau cùng: bản dở dang sẽ không hiện trong danh sách
await db.doc(`backups/${id}`).set({
  createdAt, auto: true, parts: parts.length,
  orders: data.orders.length, transactions: data.transactions.length, customers: data.users.length, menu: data.menu.length,
});

const cutoff = new Date(Date.now() - BK_KEEP_MS).toISOString();
const old = await db.collection('backups').where('createdAt', '<', cutoff).get();
const stale = old.docs.filter((d) => d.data().auto === true);
for (const d of stale) {
  const ps = await d.ref.collection('parts').get();
  await Promise.all(ps.docs.map((p) => p.ref.delete()));
  await d.ref.delete();
}
console.log(`Đã sao lưu ${id}: ${data.orders.length} đơn, ${data.transactions.length} thu chi, ${parts.length} phần. Đã xoá ${stale.length} bản cũ.`);
