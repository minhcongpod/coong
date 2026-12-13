import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, updateDoc, collection, getDocs, query, where, writeBatch, addDoc, increment } from 'firebase/firestore';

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
await t('admin không xóa được chính tài khoản admin', assertFails(deleteDoc(doc(adminDb, 'users', ADMIN))));

await t('admin ghi sao lưu', assertSucceeds(setDoc(doc(adminDb, 'backups/b1'), { createdAt: 'x', parts: 1 })));
await t('admin ghi phần sao lưu', assertSucceeds(setDoc(doc(adminDb, 'backups/b1/parts/0000'), { i: 0, text: 'x' })));
await t('admin đọc sao lưu', assertSucceeds(getDocs(collection(adminDb, 'backups'))));
await t('khách không đọc sao lưu', assertFails(getDoc(doc(aDb, 'backups/b1'))));
await t('khách không đọc phần sao lưu', assertFails(getDoc(doc(aDb, 'backups/b1/parts/0000'))));
await t('khách không ghi sao lưu', assertFails(setDoc(doc(aDb, 'backups/b2'), { createdAt: 'x' })));


// --- Chi nhánh (chủ quán ngoài) ---
const BR = '0966666666', BR2 = '0977777777';
const brDb = env.authenticatedContext('uid-br').firestore();
const br2Db = env.authenticatedContext('uid-br2').firestore();
await env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore();
  await setDoc(doc(d, 'menu/camcha'), { name: 'Camcha', price: 25000, active: true });
  await setDoc(doc(d, 'menu/den'), { name: 'Đen', price: 15000, active: true });
});
const mkBranch = (db, slug, phone, pin, items) => {
  const b = writeBatch(db);
  b.set(doc(db, 'branches', slug), { name: 'Camcha', ownerPhone: phone, createdAt: 'x' });
  b.set(doc(db, 'users', phone), { name: 'Chủ Camcha', role: 'branch', branch: slug });
  b.set(doc(db, 'pins', phone), { pin });
  items.forEach((id) => b.update(doc(db, 'menu', id), { branch: slug }));
  return b.commit();
};
await t('khách không tạo chi nhánh', assertFails(mkBranch(evilDb, 'x', '0900000001', '1234', [])));
await t('admin tạo chi nhánh camcha + cấp món', assertSucceeds(mkBranch(adminDb, 'camcha', BR, '1234', ['camcha'])));
await t('admin tạo chi nhánh thứ hai (không có món)', assertSucceeds(mkBranch(adminDb, 'tra', BR2, '4321', [])));
await t('chủ chi nhánh mở khóa bằng PIN', assertSucceeds(setDoc(doc(brDb, 'devices/uid-br'), { phone: BR, pin: '1234', createdAt: 'x' })));
await t('chủ chi nhánh 2 mở khóa bằng PIN', assertSucceeds(setDoc(doc(br2Db, 'devices/uid-br2'), { phone: BR2, pin: '4321', createdAt: 'x' })));
await t('trang chi nhánh đọc được hồ sơ chi nhánh', assertSucceeds(getDoc(doc(evilDb, 'branches/camcha'))));
await t('chủ chi nhánh không xem danh sách chi nhánh', assertFails(getDocs(collection(brDb, 'branches'))));
await t('chủ chi nhánh không sửa ownerPhone chi nhánh', assertFails(updateDoc(doc(brDb, 'branches/camcha'), { ownerPhone: 'X' })));
await t('chủ chi nhánh không tự nâng quyền admin', assertFails(updateDoc(doc(brDb, 'users', BR), { role: 'admin' })));
await t('chủ chi nhánh không phải admin: không đọc sổ thu chi quán', assertFails(getDocs(collection(brDb, 'transactions'))));
await t('chủ chi nhánh không đọc ví khách', assertFails(getDoc(doc(brDb, 'wallets', A))));
await t('chủ chi nhánh không đọc sao lưu', assertFails(getDocs(collection(brDb, 'backups'))));
await t('chủ chi nhánh không ghi cấu hình quán', assertFails(setDoc(doc(brDb, 'meta/shop'), { soldOut: true }, { merge: true })));
await t('chủ chi nhánh không ghi khuyến mãi (meta/shop.promo)', assertFails(setDoc(doc(brDb, 'meta/shop'), { promo: { on: true, link: 'https://x.vn' } }, { merge: true })));
await t('chủ chi nhánh đọc menu (tất cả món)', assertSucceeds(getDocs(collection(brDb, 'menu'))));
await t('chủ chi nhánh sửa giá món được cấp', assertSucceeds(updateDoc(doc(brDb, 'menu/camcha'), { price: 26000 })));
await t('chủ chi nhánh bật/tắt món được cấp (Hết hàng)', assertSucceeds(updateDoc(doc(brDb, 'menu/camcha'), { active: false })));
await t('chủ chi nhánh sửa ảnh và tuỳ chọn món được cấp', assertSucceeds(updateDoc(doc(brDb, 'menu/camcha'), { look: { top: '#000' }, opts: { size: true }, groups: [], optPrice: { hot: [0, 0] } })));
await t('chủ chi nhánh không sửa giá vốn', assertFails(updateDoc(doc(brDb, 'menu/camcha'), { cost: 1 })));
await t('chủ chi nhánh không sửa món của quán', assertFails(updateDoc(doc(brDb, 'menu/den'), { price: 1 })));
await t('chủ chi nhánh không tự cấp thêm món', assertFails(updateDoc(doc(brDb, 'menu/den'), { branch: 'camcha' })));
await t('chủ chi nhánh không đổi chi nhánh của món', assertFails(updateDoc(doc(brDb, 'menu/camcha'), { branch: 'tra' })));
await t('chủ chi nhánh không xoá món', assertFails(deleteDoc(doc(brDb, 'menu/camcha'))));
await t('chủ chi nhánh 2 không sửa món chi nhánh 1', assertFails(updateDoc(doc(br2Db, 'menu/camcha'), { price: 1 })));
await t('chủ chi nhánh xem danh sách khách', assertSucceeds(getDocs(collection(brDb, 'users'))));
const newCust = (db, phone, name = 'Khách mới', role = 'customer') => {
  const b = writeBatch(db);
  b.set(doc(db, 'users', phone), { name, role });
  b.set(doc(db, 'pins', phone), { pin: '0000' });
  return b.commit();
};
await t('chủ chi nhánh thêm khách', assertSucceeds(newCust(brDb, '0988888888')));
await t('chủ chi nhánh không tạo admin/chi nhánh khác', assertFails(newCust(brDb, '0988888887', 'x', 'admin')));
await t('chủ chi nhánh không đè khách có sẵn', assertFails(newCust(brDb, A)));
await t('chủ chi nhánh sửa tên khách', assertSucceeds(updateDoc(doc(brDb, 'users', B), { name: 'B mới' })));
await t('chủ chi nhánh không đổi PIN khách', assertFails(setDoc(doc(brDb, 'pins', B), { pin: '0001' })));
await t('chủ chi nhánh không xoá khách', assertFails(deleteDoc(doc(brDb, 'users', B))));
await t('chủ chi nhánh không sửa tên admin', assertFails(updateDoc(doc(brDb, 'users', ADMIN), { name: 'x' })));

// đơn
await env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore();
  await setDoc(doc(d, 'orders/oBr'), { customerPhone: A, items: [{ menuId: 'camcha', name: 'Camcha', price: 25000, quantity: 1 }], totalAmount: 25000, status: 'pending', paid: false, branches: ['camcha'], createdAt: 'x' });
  await setDoc(doc(d, 'orders/oBrPaid'), { customerPhone: A, items: [], totalAmount: 25000, status: 'pending', paid: true, branches: ['camcha'], createdAt: 'x' });
  await setDoc(doc(d, 'orders/oShop'), { customerPhone: A, items: [{ menuId: 'den', name: 'Đen', price: 15000, quantity: 1 }], totalAmount: 15000, status: 'pending', paid: false, createdAt: 'x' });
});
await t('chủ chi nhánh chỉ đọc đơn của chi nhánh mình (query)', assertSucceeds(getDocs(query(collection(brDb, 'orders'), where('branches', 'array-contains', 'camcha')))));
await t('chủ chi nhánh không đọc đơn của quán', assertFails(getDoc(doc(brDb, 'orders/oShop'))));
await t('chủ chi nhánh không đọc toàn bộ đơn', assertFails(getDocs(collection(brDb, 'orders'))));
await t('chủ chi nhánh 2 không đọc đơn chi nhánh 1', assertFails(getDoc(doc(br2Db, 'orders/oBr'))));
await t('chủ chi nhánh 2 không query đơn chi nhánh 1', assertFails(getDocs(query(collection(br2Db, 'orders'), where('branches', 'array-contains', 'camcha')))));
await t('chủ chi nhánh xác nhận đơn của mình', assertSucceeds(updateDoc(doc(brDb, 'orders/oBr'), { status: 'brewing' })));
await t('chủ chi nhánh huỷ đơn chưa trả', assertSucceeds(updateDoc(doc(brDb, 'orders/oBr'), { status: 'cancelled' })));
await t('chủ chi nhánh không huỷ đơn đã trả (cần hoàn tiền)', assertFails(updateDoc(doc(brDb, 'orders/oBrPaid'), { status: 'cancelled' })));
await t('chủ chi nhánh không đánh dấu đã thanh toán', assertFails(updateDoc(doc(brDb, 'orders/oBr'), { paid: true })));
await env.withSecurityRulesDisabled(async (c) => {
  await setDoc(doc(c.firestore(), 'orders/oBrOnly'), { customerPhone: A, items: [], totalAmount: 25000, status: 'completed', paid: false, payMethod: 'debt', branches: ['camcha'], hasShop: false, createdAt: 'x' });
  await setDoc(doc(c.firestore(), 'orders/oMixed'), { customerPhone: A, items: [], totalAmount: 40000, status: 'completed', paid: false, payMethod: 'debt', branches: ['camcha'], hasShop: true, createdAt: 'x' });
});
await t('chủ chi nhánh xác nhận thanh toán đơn chỉ có món chi nhánh', assertSucceeds(updateDoc(doc(brDb, 'orders/oBrOnly'), { paid: true, paymentStatus: 'confirmed', paidAt: 'x', claimConfirmed: false })));
await t('chủ chi nhánh bỏ xác nhận thanh toán', assertSucceeds(updateDoc(doc(brDb, 'orders/oBrOnly'), { paid: false, paymentStatus: null, paidAt: null })));
await t('chủ chi nhánh không xác nhận thanh toán đơn có món của quán', assertFails(updateDoc(doc(brDb, 'orders/oMixed'), { paid: true })));
await t('chủ chi nhánh không đổi tiền đơn khi xác nhận', assertFails(updateDoc(doc(brDb, 'orders/oBrOnly'), { paid: true, totalAmount: 1 })));
// huỷ đơn đã trả kèm hoàn ví, xoá đơn
await env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore();
  await setDoc(doc(d, 'orders/oBrPaidOnly'), { customerPhone: B, items: [], totalAmount: 25000, status: 'completed', paid: true, payMethod: 'cash', branches: ['camcha'], hasShop: false, createdAt: 'x' });
  await updateDoc(doc(d, 'orders/oMixed'), { paid: true });
  await setDoc(doc(d, 'orders/oBrWallet'), { customerPhone: B, items: [], totalAmount: 25000, status: 'pending', paid: true, payMethod: 'wallet', branches: ['camcha'], hasShop: false, createdAt: 'x' });
});
const brCancel = (id, extra = {}) => updateDoc(doc(brDb, 'orders', id), { status: 'cancelled', refunded: true, refundAmount: 25000, refundedAt: 'x', refundMethod: 'direct', ...extra });
await t('chủ chi nhánh không cộng ví quán khi hoàn', assertFails((() => { const b = writeBatch(brDb); b.update(doc(brDb, 'orders/oBrPaidOnly'), { status: 'cancelled', refunded: true }); b.set(doc(brDb, 'wallets', B), { balance: increment(25000), refund: 'oBrPaidOnly' }, { merge: true }); return b.commit(); })()));
await t('chủ chi nhánh không huỷ đơn đã trả thiếu ghi hoàn trực tiếp', assertFails(updateDoc(doc(brDb, 'orders/oBrPaidOnly'), { status: 'cancelled', refunded: true })));
await t('chủ chi nhánh không đổi tiền khi huỷ', assertFails(brCancel('oBrPaidOnly', { totalAmount: 1 })));
await t('chủ chi nhánh huỷ đơn đã trả, ghi Đã hoàn trực tiếp', assertSucceeds(brCancel('oBrPaidOnly')));
await t('không ghi hoàn lần hai', assertFails(brCancel('oBrPaidOnly', { refundAmount: 50000 })));
await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'tg/' + B), { chatId: '123' }); });
await t('đối tác đọc Telegram của một khách để báo đơn', assertSucceeds(getDoc(doc(brDb, 'tg/' + B))));
await t('đối tác không liệt kê Telegram của khách', assertFails(getDocs(collection(brDb, 'tg'))));
await t('đối tác không sửa Telegram của khách', assertFails(setDoc(doc(brDb, 'tg/' + B), { chatId: '9' })));
await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'orders/oBrCust'), { customerPhone: B, items: [], totalAmount: 25000, status: 'pending', paid: true, payMethod: 'bank', branches: ['camcha'], hasShop: false, createdAt: 'x' }); });
await t('khách không hoàn đơn chi nhánh vào ví quán', assertFails((() => { const b = writeBatch(bDb); b.update(doc(bDb, 'orders/oBrCust'), { status: 'cancelled', refunded: true }); b.set(doc(bDb, 'wallets', B), { balance: increment(25000), refund: 'oBrCust' }, { merge: true }); return b.commit(); })()));
await t('khách tự huỷ đơn chi nhánh đã trả (chi nhánh hoàn trực tiếp)', assertSucceeds(updateDoc(doc(bDb, 'orders/oBrCust'), { status: 'cancelled', refunded: true })));
await t('chủ chi nhánh sao lưu dữ liệu chi nhánh', assertSucceeds(setDoc(doc(brDb, 'branches/camcha/backups/b1/parts/0000'), { i: 0, text: '{}' })));
await t('chủ chi nhánh 2 không đọc sao lưu chi nhánh 1', assertFails(getDocs(collection(br2Db, 'branches/camcha/backups'))));
await t('chủ chi nhánh không đọc sao lưu của quán', assertFails(getDocs(collection(brDb, 'backups'))));
await t('chủ chi nhánh cài chuyển khoản + Telegram', assertSucceeds(updateDoc(doc(brDb, 'branches/camcha'), { pay: { name: 'A', acc: '1', qr: 'data:x' }, tgChat: '123' })));
await t('chủ chi nhánh gắn bot Telegram riêng', assertSucceeds(updateDoc(doc(brDb, 'branches/camcha'), { tgToken: '1:abc', tgBot: 'camcha_bot' })));
await t('chủ chi nhánh đổi tên chi nhánh', assertSucceeds(updateDoc(doc(brDb, 'branches/camcha'), { name: 'Camcha 2' })));
await t('chủ chi nhánh không đặt tên rỗng', assertFails(updateDoc(doc(brDb, 'branches/camcha'), { name: '' })));
await t('chủ chi nhánh không đổi SĐT chi nhánh', assertFails(updateDoc(doc(brDb, 'branches/camcha'), { phone: '0999999999' })));
await t('chủ chi nhánh đặt giờ đóng mở cửa', assertSucceeds(updateDoc(doc(brDb, 'branches/camcha'), { openAt: '07:00', closeAt: '21:00', days: [1, 2, 3] })));
await t('admin ghi SĐT đăng nhập chi nhánh', assertSucceeds(setDoc(doc(adminDb, 'branchPhones/0977000111'), { slug: 'camcha' })));
await t('máy chưa mở khoá tra SĐT chi nhánh', assertSucceeds(getDoc(doc(br2Db, 'branchPhones/0977000111'))));
await t('không liệt kê được SĐT chi nhánh', assertFails(getDocs(collection(br2Db, 'branchPhones'))));
await t('chi nhánh không tự ghi SĐT đăng nhập', assertFails(setDoc(doc(brDb, 'branchPhones/0977000222'), { slug: 'camcha' })));
await t('chủ chi nhánh không tự bật pinSet', assertFails(updateDoc(doc(brDb, 'branches/camcha'), { name: 'X', pinSet: false })));
await t('chủ chi nhánh không sửa chuyển khoản chi nhánh khác', assertFails(updateDoc(doc(brDb, 'branches/tra'), { pay: { name: 'A' } })));
await t('khách không sửa chuyển khoản chi nhánh', assertFails(updateDoc(doc(aDb, 'branches/camcha'), { pay: { name: 'A' } })));
await t('chủ chi nhánh không huỷ đơn đã trả có món của quán', assertFails(updateDoc(doc(brDb, 'orders/oMixed'), { status: 'cancelled' })));
await t('chủ chi nhánh không xoá đơn ví chưa hoàn', assertFails(deleteDoc(doc(brDb, 'orders/oBrWallet'))));
await t('chủ chi nhánh xoá đơn chỉ có món chi nhánh', assertSucceeds(deleteDoc(doc(brDb, 'orders/oBrPaidOnly'))));
await t('chủ chi nhánh không xoá đơn có món của quán', assertFails(deleteDoc(doc(brDb, 'orders/oMixed'))));
await t('chủ chi nhánh không sửa đơn của quán', assertFails(updateDoc(doc(brDb, 'orders/oShop'), { status: 'brewing' })));
await t('chủ chi nhánh đặt hộ khách (ghi nợ)', assertSucceeds(addDoc(collection(brDb, 'orders'), { customerPhone: A, totalAmount: 25000, status: 'completed', paid: false, payMethod: 'debt', byBranch: 'camcha', branches: ['camcha'], items: [] })));
await t('chủ chi nhánh không đặt hộ bằng ví', assertFails(addDoc(collection(brDb, 'orders'), { customerPhone: A, totalAmount: 25000, status: 'completed', paid: true, payMethod: 'wallet', byBranch: 'camcha', items: [] })));
await t('chủ chi nhánh không đặt hộ mạo danh chi nhánh khác', assertFails(addDoc(collection(brDb, 'orders'), { customerPhone: A, totalAmount: 25000, status: 'completed', paid: false, payMethod: 'debt', byBranch: 'tra', items: [] })));
await t('admin vẫn đọc mọi đơn', assertSucceeds(getDocs(collection(adminDb, 'orders'))));

// sổ thu chi riêng
await t('chủ chi nhánh ghi sổ thu chi riêng', assertSucceeds(addDoc(collection(brDb, 'branches/camcha/tx'), { type: 'expense', amount: 5, createdAt: 'x' })));
await t('chủ chi nhánh đọc sổ riêng', assertSucceeds(getDocs(collection(brDb, 'branches/camcha/tx'))));
await t('chủ chi nhánh 2 không đọc sổ chi nhánh 1', assertFails(getDocs(collection(br2Db, 'branches/camcha/tx'))));
await t('khách không đọc sổ chi nhánh', assertFails(getDocs(collection(aDb, 'branches/camcha/tx'))));
await t('admin đọc sổ chi nhánh', assertSucceeds(getDocs(collection(adminDb, 'branches/camcha/tx'))));
// Chi nhánh mới chỉ cần link + PIN: admin tạo không PIN, chủ chi nhánh tự tạo PIN lần đầu; admin chỉ đặt lại
const MO = 'b-moc';
const moDb = env.authenticatedContext('uid-mo').firestore();
const mo2Db = env.authenticatedContext('uid-mo2').firestore();
const firstPin = (db, uid, pin, keys = { pinSet: true, pinAt: 'y' }) => {
  const b = writeBatch(db);
  b.set(doc(db, 'pins', MO), { pin });
  b.set(doc(db, 'devices', uid), { phone: MO, pin, createdAt: 'y' });
  b.update(doc(db, 'branches/moc'), keys);
  return b.commit();
};
await t('admin tạo chi nhánh không PIN', assertSucceeds((() => { const b = writeBatch(adminDb); b.set(doc(adminDb, 'branches/moc'), { name: 'Mộc', ownerPhone: MO, pinSet: false, createdAt: 'x' }); b.set(doc(adminDb, 'users', MO), { name: 'Mộc', role: 'branch', branch: 'moc' }); return b.commit(); })()));
await t('tạo PIN thiếu bật pinSet bị chặn', assertFails((() => { const b = writeBatch(moDb); b.set(doc(moDb, 'pins', MO), { pin: '5555' }); b.set(doc(moDb, 'devices/uid-mo'), { phone: MO, pin: '5555', createdAt: 'y' }); return b.commit(); })()));
await t('tạo PIN kèm sửa tên chi nhánh bị chặn', assertFails(firstPin(moDb, 'uid-mo', '5555', { pinSet: true, name: 'X' })));
await t('chủ chi nhánh tự tạo PIN lần đầu', assertSucceeds(firstPin(moDb, 'uid-mo', '5555')));
await t('chủ chi nhánh mới đọc sổ riêng', assertSucceeds(getDocs(collection(moDb, 'branches/moc/tx'))));
await t('người khác không tạo PIN lần 2 khi đã có PIN', assertFails(firstPin(mo2Db, 'uid-mo2', '6666')));
await t('chủ chi nhánh không tự tắt pinSet', assertFails(updateDoc(doc(moDb, 'branches/moc'), { pinSet: false })));
await t('admin đặt lại PIN chi nhánh', assertSucceeds((() => { const b = writeBatch(adminDb); b.delete(doc(adminDb, 'pins', MO)); b.update(doc(adminDb, 'branches/moc'), { pinSet: false }); return b.commit(); })()));
await t('máy cũ bị khoá sau khi đặt lại PIN', assertFails(getDocs(collection(moDb, 'branches/moc/tx'))));
await t('chủ chi nhánh tạo PIN mới trên máy khác', assertSucceeds(firstPin(mo2Db, 'uid-mo2', '7777')));
await t('máy cũ (PIN cũ) vẫn bị khoá', assertFails(getDocs(collection(moDb, 'branches/moc/tx'))));
await t('máy mới đọc sổ riêng', assertSucceeds(getDocs(collection(mo2Db, 'branches/moc/tx'))));
await t('admin xoá chi nhánh', assertSucceeds((() => { const b = writeBatch(adminDb); b.delete(doc(adminDb, 'branches/tra')); b.delete(doc(adminDb, 'users', BR2)); b.delete(doc(adminDb, 'pins', BR2)); return b.commit(); })()));

// Ảnh món tách riêng (menuImg)
const PIC = 'data:image/webp;base64,AAAA';
await t('admin thêm ảnh món', assertSucceeds(setDoc(doc(adminDb, 'menuImg/abc'), { data: PIC })));
await t('đối tác thêm ảnh món', assertSucceeds(setDoc(doc(mo2Db, 'menuImg/def'), { data: PIC })));
await t('khách đọc ảnh món', assertSucceeds(getDoc(doc(aDb, 'menuImg/abc'))));
await t('chưa đăng nhập không đọc ảnh món', assertFails(getDoc(doc(anonDb, 'menuImg/abc'))));
await t('khách không thêm ảnh món', assertFails(setDoc(doc(aDb, 'menuImg/x1'), { data: PIC })));
await t('đối tác không ghi đè ảnh món', assertFails(setDoc(doc(mo2Db, 'menuImg/abc'), { data: PIC + 'B' })));
await t('ảnh món phải là data:image', assertFails(setDoc(doc(adminDb, 'menuImg/x2'), { data: 'hello' })));
await t('ảnh món không thêm trường lạ', assertFails(setDoc(doc(adminDb, 'menuImg/x3'), { data: PIC, x: 1 })));
await t('admin ghi đè ảnh món (khôi phục)', assertSucceeds(setDoc(doc(adminDb, 'menuImg/abc'), { data: PIC })));
// App chủ quán chỉ tải đơn gần đây + đơn chưa thanh toán + đơn đang chờ
await t('admin lọc đơn theo ngày', assertSucceeds(getDocs(query(collection(adminDb, 'orders'), where('createdAt', '>=', '2026-01-01')))));
await t('admin lọc đơn chưa thanh toán', assertSucceeds(getDocs(query(collection(adminDb, 'orders'), where('paid', '==', false)))));
await t('admin lọc đơn đang chờ', assertSucceeds(getDocs(query(collection(adminDb, 'orders'), where('status', '==', 'pending')))));
await t('đối tác lọc đơn của mình theo ngày', assertSucceeds(getDocs(query(collection(mo2Db, 'orders'), where('branches', 'array-contains', 'moc'), where('createdAt', '>=', '2026-01-01')))));
await t('đối tác lọc đơn chưa thanh toán của mình', assertSucceeds(getDocs(query(collection(mo2Db, 'orders'), where('branches', 'array-contains', 'moc'), where('paid', '==', false)))));
await t('đối tác không lọc đơn của đối tác khác', assertFails(getDocs(query(collection(mo2Db, 'orders'), where('branches', 'array-contains', 'tra'), where('createdAt', '>=', '2026-01-01')))));
await t('khách không lọc đơn của mọi người theo ngày', assertFails(getDocs(query(collection(aDb, 'orders'), where('createdAt', '>=', '2026-01-01')))));

console.log(`\n${pass} ok, ${fail} fail`);
await env.cleanup();
process.exit(fail ? 1 : 0);
