import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, updateDoc, collection, getDocs, query, where, writeBatch, addDoc } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'coong-rules-test',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
});
await env.clearFirestore();

let pass = 0, fail = 0;
const t = async (name, p) => {
  try { await p; pass++; console.log('  ok  ', name); }
  catch (e) { fail++; console.log('  FAIL', name, e.message); }
};

const ADMIN = '0987654321', A = '0911111111', B = '0922222222';
const adminDb = env.authenticatedContext('uid-admin').firestore();
const aDb = env.authenticatedContext('uid-a').firestore();
const bDb = env.authenticatedContext('uid-b').firestore();
const evilDb = env.authenticatedContext('uid-evil').firestore();
const anonDb = env.unauthenticatedContext().firestore();

const bootstrap = (db, uid, phone) => {
  const batch = writeBatch(db);
  batch.set(doc(db, 'meta/setup'), { adminPhone: phone, createdAt: 'x' });
  batch.set(doc(db, 'users', phone), { name: 'Chủ', role: 'admin' });
  batch.set(doc(db, 'pins', phone), { pin: '1111' });
  batch.set(doc(db, 'devices', uid), { phone, pin: '1111', createdAt: 'x' });
  return batch.commit();
};

await t('chưa đăng nhập không đọc được meta? (được đọc)', assertSucceeds(getDoc(doc(anonDb, 'meta/setup'))));
await t('bootstrap chủ quán', assertSucceeds(bootstrap(adminDb, 'uid-admin', ADMIN)));
await t('bootstrap lần 2 bị chặn', assertFails(bootstrap(evilDb, 'uid-evil', '0999999999')));

// Admin tạo khách A, B
const mk = async (phone, pin) => {
  const batch = writeBatch(adminDb);
  batch.set(doc(adminDb, 'users', phone), { name: 'K' + phone.slice(-1), role: 'customer' });
  batch.set(doc(adminDb, 'pins', phone), { pin });
  return batch.commit();
};
await t('admin tạo khách A', assertSucceeds(mk(A, '1111')));
await t('admin tạo khách B', assertSucceeds(mk(B, '2222')));
await t('khách lạ không tạo tài khoản lẻ (thiếu PIN và thiết bị)', assertFails(setDoc(doc(evilDb, 'users', '0933333333'), { name: 'x', role: 'customer' })));
const signup = (db, uid, phone, pin, role = 'customer', devPin = pin) => {
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', phone), { name: 'Mới', role });
  batch.set(doc(db, 'pins', phone), { pin });
  batch.set(doc(db, 'devices', uid), { phone, pin: devPin, createdAt: 'x' });
  return batch.commit();
};
const cDb = env.authenticatedContext('uid-c').firestore();
await t('khách mới tự đăng ký', assertSucceeds(signup(cDb, 'uid-c', '0933333333', '3333')));
await t('không đăng ký đè SĐT đã có', assertFails(signup(evilDb, 'uid-evil', A, '0000')));
await t('không tự đăng ký quyền admin', assertFails(signup(evilDb, 'uid-evil', '0944444444', '4444', 'admin')));
await t('đăng ký với PIN thiết bị khác PIN tạo bị chặn', assertFails(signup(evilDb, 'uid-evil', '0955555555', '5555', 'customer', '0000')));
await t('khách mới đọc menu sau đăng ký', assertSucceeds(getDocs(collection(cDb, 'menu'))));

await t('PIN sai bị chặn', assertFails(setDoc(doc(evilDb, 'devices/uid-evil'), { phone: A, pin: '0000', createdAt: 'x' })));
await t('mở khóa thiết bị cho SĐT admin bằng PIN sai bị chặn', assertFails(setDoc(doc(evilDb, 'devices/uid-evil'), { phone: ADMIN, pin: '0000', createdAt: 'x' })));
await t('không đọc được pins', assertFails(getDoc(doc(evilDb, 'pins', A))));
await t('khách A mở khóa đúng PIN', assertSucceeds(setDoc(doc(aDb, 'devices/uid-a'), { phone: A, pin: '1111', createdAt: 'x' })));
await t('khách B mở khóa đúng PIN', assertSucceeds(setDoc(doc(bDb, 'devices/uid-b'), { phone: B, pin: '2222', createdAt: 'x' })));
await t('không ghi thiết bị của người khác', assertFails(setDoc(doc(evilDb, 'devices/uid-x'), { phone: A, pin: '1111', createdAt: 'x' })));

await t('chưa mở khóa không đọc menu', assertFails(getDocs(collection(evilDb, 'menu'))));
await t('admin thêm món', assertSucceeds(setDoc(doc(adminDb, 'menu/m1'), { name: 'Đen', price: 25000, cost: 8000, active: true })));
await t('khách đọc menu', assertSucceeds(getDocs(collection(aDb, 'menu'))));
await t('khách không sửa menu', assertFails(updateDoc(doc(aDb, 'menu/m1'), { price: 1 })));

const order = (phone) => ({ customerPhone: phone, customerName: 'K', items: [], note: '', totalAmount: 25000, status: 'pending', paid: false, createdAt: 'x' });
await t('khách A đặt đơn', assertSucceeds(setDoc(doc(aDb, 'orders/o1'), order(A))));
await t('khách A không đặt đơn hộ B', assertFails(setDoc(doc(aDb, 'orders/o2'), order(B))));
await t('khách A không tự đặt đơn đã thanh toán', assertFails(setDoc(doc(aDb, 'orders/o3'), { ...order(A), paid: true })));
await t('khách B đặt đơn', assertSucceeds(setDoc(doc(bDb, 'orders/o4'), order(B))));
await t('admin đặt đơn hộ khách A, đã thanh toán ngay', assertSucceeds(setDoc(doc(adminDb, 'orders/o7'), { ...order(A), paid: true, paymentStatus: 'confirmed', payMethod: 'cash' })));
await t('khách A đọc đơn của mình', assertSucceeds(getDocs(query(collection(aDb, 'orders'), where('customerPhone', '==', A)))));
await t('khách A không đọc toàn bộ đơn', assertFails(getDocs(collection(aDb, 'orders'))));
await t('khách A không đọc đơn của B', assertFails(getDoc(doc(aDb, 'orders/o4'))));
await t('khách A không tự đánh dấu đã trả', assertFails(updateDoc(doc(aDb, 'orders/o1'), { paid: true })));
await t('khách A đặt đơn báo đã chuyển khoản', assertSucceeds(setDoc(doc(aDb, 'orders/o5'), { ...order(A), paymentStatus: 'awaiting' })));
await t('khách A không tự đặt trạng thái đã xác nhận', assertFails(setDoc(doc(aDb, 'orders/o6'), { ...order(A), paymentStatus: 'confirmed' })));
await t('khách A báo đã chuyển khoản cho đơn ghi nợ', assertSucceeds(updateDoc(doc(aDb, 'orders/o1'), { paymentStatus: 'awaiting' })));
await t('khách A không báo hộ đơn của B', assertFails(updateDoc(doc(aDb, 'orders/o4'), { paymentStatus: 'awaiting' })));
await t('khách B tự hủy đơn đang chờ', assertSucceeds(updateDoc(doc(bDb, 'orders/o4'), { status: 'cancelled' })));
await t('admin đọc toàn bộ đơn', assertSucceeds(getDocs(collection(adminDb, 'orders'))));
await t('admin chuyển trạng thái đơn', assertSucceeds(updateDoc(doc(adminDb, 'orders/o1'), { status: 'brewing' })));
await t('khách A không hủy đơn đang pha', assertFails(updateDoc(doc(aDb, 'orders/o1'), { status: 'cancelled' })));

// Hoàn tiền về ví khi huỷ đơn đã thanh toán (chuyển khoản/tiền mặt quán đã xác nhận, hoặc trả bằng ví)
const paidCash = { ...order(A), paid: true, paymentStatus: 'confirmed', payMethod: 'cash' };
await t('admin tạo đơn đã trả o8 và o9 cho A', assertSucceeds(Promise.all([setDoc(doc(adminDb, 'orders/o8'), paidCash), setDoc(doc(adminDb, 'orders/o9'), paidCash)])));
const refundBatch = (db, id, amount, extra = {}) => {
  const b = writeBatch(db);
  b.update(doc(db, 'orders', id), { status: 'cancelled', refunded: true });
  b.set(doc(db, 'wallets', A), { balance: amount, refund: id, ...extra }, { merge: true });
  return b.commit();
};
await t('khách A không cộng ví quá số tiền đơn', assertFails(refundBatch(aDb, 'o8', 99000)));
await t('khách A không huỷ đơn đã trả mà thiếu cờ refunded', assertFails(updateDoc(doc(aDb, 'orders/o8'), { status: 'cancelled' })));
await t('khách A không đặt cờ refunded cho đơn chưa trả', assertFails(updateDoc(doc(aDb, 'orders/o5'), { status: 'cancelled', refunded: true })));
await t('khách A không cộng ví khi không huỷ đơn', assertFails(setDoc(doc(aDb, 'wallets', A), { balance: 25000, refund: 'o8' })));
await t('khách A huỷ đơn đã trả: hoàn đúng tiền vào ví (tạo ví mới)', assertSucceeds(refundBatch(aDb, 'o8', 25000)));
await t('không hoàn lần hai cho cùng đơn', assertFails(refundBatch(aDb, 'o8', 50000)));
await t('khách A huỷ đơn đã trả thứ hai: cộng dồn vào ví có sẵn', assertSucceeds(refundBatch(aDb, 'o9', 50000)));
await t('khách A không hoàn tiền đơn của người khác', assertFails(refundBatch(aDb, 'o4', 75000)));
await t('khách B không cộng ví của A', assertFails(setDoc(doc(bDb, 'wallets', A), { balance: 1 }, { merge: true })));

await t('khách không đọc sổ thu chi', assertFails(getDocs(collection(aDb, 'transactions'))));
await t('admin ghi sổ thu chi', assertSucceeds(addDoc(collection(adminDb, 'transactions'), { type: 'expense', amount: 1, createdAt: 'x' })));
await t('khách không xem danh sách khách', assertFails(getDocs(collection(aDb, 'users'))));
await t('admin xem danh sách khách', assertSucceeds(getDocs(collection(adminDb, 'users'))));
await t('khách A đổi tên mình', assertSucceeds(updateDoc(doc(aDb, 'users', A), { name: 'Tên mới' })));
await t('khách A không tự nâng quyền admin', assertFails(updateDoc(doc(aDb, 'users', A), { role: 'admin' })));
await t('admin không đổi quyền khách thành admin', assertFails(updateDoc(doc(adminDb, 'users', A), { role: 'admin' })));
await t('khách A đổi PIN mình', assertSucceeds(setDoc(doc(aDb, 'pins', A), { pin: '9999' })));
await t('khách A không đổi PIN của B', assertFails(setDoc(doc(aDb, 'pins', B), { pin: '9999' })));
await t('PIN phải 4 số', assertFails(setDoc(doc(aDb, 'pins', A), { pin: '12' })));
await t('khách A khóa thiết bị', assertSucceeds(deleteDoc(doc(aDb, 'devices/uid-a'))));
await t('sau khi khóa không đọc menu', assertFails(getDocs(collection(aDb, 'menu'))));
await t('PIN cũ không dùng được', assertFails(setDoc(doc(aDb, 'devices/uid-a'), { phone: A, pin: '1111', createdAt: 'x' })));
await t('PIN mới dùng được', assertSucceeds(setDoc(doc(aDb, 'devices/uid-a'), { phone: A, pin: '9999', createdAt: 'x' })));
await t('khách A lưu token thông báo của mình', assertSucceeds(setDoc(doc(aDb, 'pushTokens/tokA'), { phone: A, uid: 'uid-a', userAgent: 'x', updatedAt: 'x' })));
await t('khách A không lưu token mạo danh chủ quán', assertFails(setDoc(doc(aDb, 'pushTokens/tokX'), { phone: ADMIN, uid: 'uid-a', userAgent: 'x', updatedAt: 'x' })));
await t('không ai đọc được token', assertFails(getDoc(doc(aDb, 'pushTokens/tokA'))));
await t('khoá ký link xác nhận: chủ quán cũng không đọc được', assertFails(getDoc(doc(adminDb, 'secrets/confirm'))));
await t('khoá ký link xác nhận: khách không ghi được', assertFails(setDoc(doc(aDb, 'secrets/confirm'), { key: 'x' })));
await t('admin không xóa được chính tài khoản admin', assertFails(deleteDoc(doc(adminDb, 'users', ADMIN))));

await t('admin ghi sao lưu', assertSucceeds(setDoc(doc(adminDb, 'backups/b1'), { createdAt: 'x', parts: 1 })));
await t('admin ghi phần sao lưu', assertSucceeds(setDoc(doc(adminDb, 'backups/b1/parts/0000'), { i: 0, text: 'x' })));
await t('admin đọc sao lưu', assertSucceeds(getDocs(collection(adminDb, 'backups'))));
await t('khách không đọc sao lưu', assertFails(getDoc(doc(aDb, 'backups/b1'))));
await t('khách không đọc phần sao lưu', assertFails(getDoc(doc(aDb, 'backups/b1/parts/0000'))));
await t('khách không ghi sao lưu', assertFails(setDoc(doc(aDb, 'backups/b2'), { createdAt: 'x' })));

console.log(`\n${pass} ok, ${fail} fail`);
await env.cleanup();
process.exit(fail ? 1 : 0);
