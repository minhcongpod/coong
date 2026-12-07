import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { randomBytes } from 'node:crypto';
import { signOrder, verifyOrder, isLinkBot, orderCode, summarize, debtText, fmtMoney, resultPage, escHtml } from './confirm.js';
import { setGlobalOptions } from 'firebase-functions/v2';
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

// Khoá ký link xác nhận: tự sinh một lần, lưu ở secrets/confirm (luật Firestore chặn mọi máy khách, chỉ Admin SDK đọc được)
let secretCache = null;
const getConfirmSecret = async () => {
  if (secretCache) return secretCache;
  const ref = db.doc('secrets/confirm');
  let snap = await ref.get();
  if (!snap.exists) {
    await ref.create({ key: randomBytes(32).toString('hex'), createdAt: new Date().toISOString() }).catch(() => {});
    snap = await ref.get();
  }
  secretCache = snap.data().key;
  return secretCache;
};

const tgSend = async (token, chat, text, link, label) => {
  const body = escHtml(text) + (link ? `\n<a href="${link}">${escHtml(label)}</a>` : '');
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: body, parse_mode: 'HTML', disable_web_page_preview: true }),
    }).then((x) => x.json());
    if (!r.ok) logger.warn('telegram send failed', r.description);
  } catch (e) { logger.warn('telegram send error', e.message); }
};

// Khách đặt đơn: báo chủ quán (thông báo đẩy + Telegram kèm link "Xác nhận ngay" có chữ ký)
export const notifyNewOrder = onDocumentCreated('orders/{orderId}', async (event) => {
  const order = event.data?.data();
  if (!order) return;
  const setup = (await db.doc('meta/setup').get()).data();
  if (setup?.adminPhone) {
    await sendToPhone(
      setup.adminPhone,
      `🔔 Có đơn mới từ ${order.customerName}!`,
      `${describeItems(order.items)} · ${order.totalAmount.toLocaleString('vi-VN')}đ`,
      `${APP_URL}/?user=admin`,
    );
  }
  // Đơn chủ quán tự tạo hộ khách không cần báo lại cho chủ quán
  if (order.status !== 'pending') return;
  const tg = (await db.doc('meta/telegram').get()).data();
  if (!tg?.token || !tg?.adminChat) return;
  const id = event.params.orderId;
  const wl = order.payMethod === 'wallet' ? ' (đã trả bằng ví tiền)' : '';
  const link = `${APP_URL}/xacnhan?o=${encodeURIComponent(id)}&t=${signOrder(await getConfirmSecret(), id)}`;
  await tgSend(tg.token, tg.adminChat, `📣 ${order.customerName} đã đặt ${summarize(order.items)}${wl}.`, link, 'Xác nhận ngay');
});

// Chủ quán bấm "Xác nhận ngay" trong Telegram: chuyển đơn đang chờ sang "đang pha" (brewing) như nút Xác nhận trong app,
// rồi báo khách qua Telegram như app. Link có chữ ký HMAC theo từng đơn; đơn không còn "chờ" thì không đổi gì.
export const confirmOrder = onRequest(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.set('Content-Type', 'text/html; charset=utf-8');
  const id = String(req.query.o || ''), sig = String(req.query.t || '');
  if (!verifyOrder(await getConfirmSecret(), id, sig)) return void res.status(403).send(resultPage('Link không hợp lệ', 'Link xác nhận sai hoặc đã bị sửa. Hãy mở app để xác nhận đơn.', `${APP_URL}/admin`, false));

  const ref = db.doc(`orders/${id}`);
  const snap = await ref.get();
  if (!snap.exists) return void res.status(404).send(resultPage('Không tìm thấy đơn', 'Đơn này đã bị xoá.', `${APP_URL}/admin`, false));
  const code = orderCode(snap.data(), id);
  const appLink = `${APP_URL}/admin/order/${encodeURIComponent(code)}`;

  // Bot xem trước link / HEAD chỉ xem trạng thái, không xác nhận
  if (req.method !== 'GET' || isLinkBot(req.get('user-agent'))) return void res.status(200).send(resultPage(`Đơn ${code}`, 'Mở link này bằng trình duyệt để xác nhận đơn.', appLink, false));

  const result = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    const o = cur.data();
    if (o.status !== 'pending') return { state: o.status, order: o };
    tx.update(ref, { status: 'brewing' });
    return { state: 'confirmed', order: o };
  });

  if (result.state === 'confirmed') {
    const o = result.order;
    try {
      const [tg, chatSnap, debtSnap] = await Promise.all([
        db.doc('meta/telegram').get(),
        db.doc(`tg/${o.customerPhone}`).get(),
        db.collection('orders').where('customerPhone', '==', o.customerPhone).get(),
      ]);
      const token = tg.data()?.token, chat = chatSnap.data()?.chatId;
      if (token && chat) {
        await tgSend(token, chat, `📣 Coong đã xác nhận đơn hàng ${summarize(o.items)}.${debtText(debtSnap.docs.map((d) => d.data()))}`, `${APP_URL}/order/${code}`, 'Xem chi tiết');
      }
    } catch (e) { logger.warn('báo khách lỗi', e.message); }
    logger.info('order confirmed via telegram link', { id, code });
    return void res.status(200).send(resultPage(`Đã xác nhận đơn ${code}`, `${summarize(result.order.items)} · ${fmtMoney(result.order.totalAmount)}đ. Khách đã được báo qua Telegram.`, appLink, true));
  }
  const msg = result.state === 'cancelled' ? ['Đơn đã bị huỷ', 'Khách đã huỷ đơn này nên không xác nhận được.']
    : ['Đơn đã được xác nhận trước đó', 'Đơn này đã được xác nhận rồi, không cần làm gì thêm.'];
  res.status(200).send(resultPage(`${msg[0]} · ${code}`, msg[1], appLink, result.state !== 'cancelled'));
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
