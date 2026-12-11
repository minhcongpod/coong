import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';

initializeApp();
const db = getFirestore();

// Trigger Firestore phải chạy cùng vùng với database (đã chọn asia-southeast1 khi tạo Firestore)
setGlobalOptions({ region: 'asia-southeast1', maxInstances: 2 });

const APP_URL = 'https://coongcafe.web.app';

// Lỗi này nghĩa là token đã hết hạn hoặc người dùng gỡ app: xóa khỏi danh sách
const STALE_TOKEN_ERRORS = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

const sendToPhone = async (phone, title, body, link) => {
  const snap = await db.collection('pushTokens').where('phone', '==', phone).get();
  if (snap.empty) return;

  const tokens = snap.docs.map(d => d.id);
  const res = await getMessaging().sendEachForMulticast({
    tokens,
    notification: { title, body },
    webpush: {
      notification: { icon: `${APP_URL}/icon-192.png`, badge: `${APP_URL}/icon-192.png`, tag: 'congca-order', renotify: true },
      fcmOptions: { link },
    },
  });

  const stale = res.responses
    .map((r, i) => (!r.success && STALE_TOKEN_ERRORS.has(r.error?.code) ? tokens[i] : null))
    .filter(Boolean);
  await Promise.all(stale.map(t => db.collection('pushTokens').doc(t).delete()));
  logger.info('push sent', { phone, success: res.successCount, failure: res.failureCount, removed: stale.length });
};

const describeItems = (items = []) => items.map(it => `${it.quantity}x ${it.name}`).join(', ');

// Khách đặt đơn: báo chủ quán
export const notifyNewOrder = onDocumentCreated('orders/{orderId}', async (event) => {
  const order = event.data?.data();
  if (!order) return;
  const setup = (await db.doc('meta/setup').get()).data();
  if (!setup?.adminPhone) return;
  await sendToPhone(
    setup.adminPhone,
    `🔔 Có đơn mới từ ${order.customerName}!`,
    `${describeItems(order.items)} · ${order.totalAmount.toLocaleString('vi-VN')}đ`,
    `${APP_URL}/?user=admin`,
  );
});

// Chủ quán chuyển đơn sang "Đã xong": báo khách
export const notifyOrderDone = onDocumentUpdated('orders/{orderId}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || before.status === after.status || after.status !== 'completed') return;
  await sendToPhone(
    after.customerPhone,
    '☕ Đồ uống của bạn đã pha xong!',
    describeItems(after.items),
    `${APP_URL}/?user=${after.customerPhone}`,
  );
});

// --- Sao lưu tự động mỗi ngày lúc 0h giờ Việt Nam ---
// Cùng định dạng với nút "Sao lưu ngay" trong app (backups/{id} + backups/{id}/parts/{n}), thêm cờ auto: true.
// Chỉ giữ các bản tự động trong 7 ngày gần nhất; bản sao lưu thủ công không bị xoá.
const BK_COLS = ['orders', 'transactions', 'menu', 'wallets'];
const BK_CHUNK = 250000;
const BK_KEEP_MS = 7 * 24 * 3600 * 1000;
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

export const dailyBackup = onSchedule(
  { schedule: '0 0 * * *', timeZone: 'Asia/Ho_Chi_Minh', timeoutSeconds: 300, memory: '512MiB' },
  async () => {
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

    // Xoá bản tự động cũ hơn 7 ngày (kể cả phần nội dung)
    const cutoff = new Date(Date.now() - BK_KEEP_MS).toISOString();
    const old = await db.collection('backups').where('createdAt', '<', cutoff).get();
    const stale = old.docs.filter((d) => d.data().auto === true);
    for (const d of stale) {
      const ps = await d.ref.collection('parts').get();
      await Promise.all(ps.docs.map((p) => p.ref.delete()));
      await d.ref.delete();
    }
    logger.info('daily backup', { id, parts: parts.length, orders: data.orders.length, removed: stale.length });
  },
);
