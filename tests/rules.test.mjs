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


// ---------- Quán con matcha (/matcha) ----------
const M = 'matcha';
const mDb = env.authenticatedContext('uid-m').firestore();
const mev = env.authenticatedContext('uid-m2').firestore(); // thiết bị lạ thử mạo danh matcha
await t('admin tạo tài khoản quán matcha', assertSucceeds((() => { const b = writeBatch(adminDb); b.set(doc(adminDb, 'users', M), { name: 'Quán Matcha', role: 'matcha' }); b.set(doc(adminDb, 'pins', M), { pin: '8898' }); return b.commit(); })()));
await t('khách không tự tạo tài khoản role matcha', assertFails(setDoc(doc(evilDb, 'users', '0966666666'), { name: 'x', role: 'matcha' })));
await t('PIN matcha sai bị chặn', assertFails(setDoc(doc(mev, 'devices/uid-m2'), { phone: M, pin: '0000', createdAt: 'x' })));
await t('quán matcha mở khóa đúng PIN', assertSucceeds(setDoc(doc(mDb, 'devices/uid-m'), { phone: M, pin: '8898', createdAt: 'x' })));
await t('matcha đọc danh sách khách', assertSucceeds(getDocs(collection(mDb, 'users'))));
await t('matcha thêm khách', assertSucceeds((() => { const b = writeBatch(mDb); b.set(doc(mDb, 'users', '0977777777'), { name: 'Khách M', role: 'customer' }); b.set(doc(mDb, 'pins', '0977777777'), { pin: '7777' }); return b.commit(); })()));
await t('matcha không tạo admin', assertFails(setDoc(doc(mDb, 'users', '0988888888'), { name: 'x', role: 'admin' })));
await t('matcha không đổi PIN chủ quán', assertFails(setDoc(doc(mDb, 'pins', ADMIN), { pin: '0000' })));
await t('matcha tự đổi PIN của mình', assertSucceeds(setDoc(doc(mDb, 'pins', M), { pin: '8898' })));
await t('matcha đổi PIN khách', assertSucceeds(setDoc(doc(mDb, 'pins', '0977777777'), { pin: '7778' })));
await t('matcha sửa tên khách', assertSucceeds(updateDoc(doc(mDb, 'users', '0977777777'), { name: 'Khách M2' })));
await t('matcha không sửa tên chủ quán', assertFails(updateDoc(doc(mDb, 'users', ADMIN), { name: 'x' })));
await t('matcha không xoá chủ quán', assertFails(deleteDoc(doc(mDb, 'users', ADMIN))));
await t('matcha xoá khách', assertSucceeds((() => { const b = writeBatch(mDb); b.delete(doc(mDb, 'users', '0977777777')); b.delete(doc(mDb, 'pins', '0977777777')); return b.commit(); })()));

// menu: món matcha do quán matcha sửa; món khác chỉ gắn thêm vào matcha
await t('admin thêm món matcha mẫu', assertSucceeds(setDoc(doc(adminDb, 'menu/cacao'), { name: 'Cacao', price: 20000, cost: 0, active: true })));
await t('matcha không sửa giá món của quán chính', assertFails(updateDoc(doc(mDb, 'menu/cacao'), { price: 1 })));
await t('matcha không thêm món không phải matcha', assertFails(setDoc(doc(mDb, 'menu/x1'), { name: 'X', price: 1, active: true })));
await t('matcha gắn món vào nhóm matcha (chỉ trường shop)', assertSucceeds(updateDoc(doc(mDb, 'menu/cacao'), { shop: 'matcha' })));
await t('matcha sửa giá món matcha', assertSucceeds(updateDoc(doc(mDb, 'menu/cacao'), { price: 22000 })));
await t('matcha không đưa món matcha ra khỏi nhóm', assertFails(updateDoc(doc(mDb, 'menu/cacao'), { shop: 'main' })));
await t('matcha thêm món matcha mới', assertSucceeds(setDoc(doc(mDb, 'menu/m2'), { name: 'Matcha latte', price: 30000, active: true, shop: 'matcha' })));
await t('matcha không xoá món', assertFails(deleteDoc(doc(mDb, 'menu/m2'))));
await t('khách không gắn món vào matcha', assertFails(updateDoc(doc(aDb, 'menu/m1'), { shop: 'matcha' })));

// giờ mở cửa riêng
await t('matcha ghi giờ mở cửa riêng', assertSucceeds(setDoc(doc(mDb, 'meta/matcha'), { openAt: '08:00', closeAt: '17:00', days: [1, 2, 3] }, { merge: true })));
await t('khách đọc giờ mở cửa matcha', assertSucceeds(getDoc(doc(aDb, 'meta/matcha'))));
await t('khách không ghi giờ matcha', assertFails(setDoc(doc(aDb, 'meta/matcha'), { openAt: '00:00' }, { merge: true })));
await t('matcha không ghi giờ quán chính', assertFails(setDoc(doc(mDb, 'meta/shop'), { openAt: '00:00' }, { merge: true })));
await t('matcha không ghi theme / Telegram', assertFails(setDoc(doc(mDb, 'meta/telegram'), { token: 'x' }, { merge: true })));
await t('matcha không đụng sao lưu', assertFails(getDocs(collection(mDb, 'backups'))));

// đơn: mỗi đơn thuộc một quán; matcha chỉ đọc / xử lý đơn matcha
const mOrder = (phone, extra = {}) => ({ ...order(phone), matcha: true, ...extra });
await t('khách A đặt đơn matcha', assertSucceeds(setDoc(doc(aDb, 'orders/om1'), mOrder(A))));
await t('khách A đặt đơn quán chính (không cờ matcha)', assertSucceeds(setDoc(doc(aDb, 'orders/om2'), order(A))));
await t('matcha đọc đơn matcha theo truy vấn matcha == true', assertSucceeds(getDocs(query(collection(mDb, 'orders'), where('matcha', '==', true)))));
await t('matcha không đọc toàn bộ đơn', assertFails(getDocs(collection(mDb, 'orders'))));
await t('matcha đọc 1 đơn matcha', assertSucceeds(getDoc(doc(mDb, 'orders/om1'))));
await t('matcha không đọc đơn của quán chính', assertFails(getDoc(doc(mDb, 'orders/om2'))));
await t('matcha xác nhận đơn matcha', assertSucceeds(updateDoc(doc(mDb, 'orders/om1'), { status: 'brewing' })));
await t('matcha thu tiền đơn matcha', assertSucceeds(updateDoc(doc(mDb, 'orders/om1'), { paid: true, paymentStatus: 'confirmed', paidAt: 'x' })));
await t('matcha không sửa số tiền đơn', assertFails(updateDoc(doc(mDb, 'orders/om1'), { totalAmount: 1 })));
await t('matcha không sửa đơn quán chính', assertFails(updateDoc(doc(mDb, 'orders/om2'), { status: 'brewing' })));
await t('matcha không xoá đơn', assertFails(deleteDoc(doc(mDb, 'orders/om1'))));
await t('matcha đặt hộ khách đơn matcha đã trả', assertSucceeds(setDoc(doc(mDb, 'orders/om3'), mOrder(A, { status: 'completed', paid: true, payMethod: 'cash', paymentStatus: 'confirmed' }))));
await t('matcha đặt hộ phần món quán chính: chỉ đơn chờ, chưa trả', assertSucceeds(setDoc(doc(mDb, 'orders/om4'), { ...order(A), payMethod: 'debt' })));
await t('matcha không tạo đơn quán chính đã trả', assertFails(setDoc(doc(mDb, 'orders/om5'), { ...order(A), paid: true, payMethod: 'cash' })));
await t('matcha không đặt đơn trả bằng ví', assertFails(setDoc(doc(mDb, 'orders/om6'), mOrder(A, { paid: true, payMethod: 'wallet' }))));
await t('admin vẫn đọc mọi đơn kể cả matcha', assertSucceeds(getDoc(doc(adminDb, 'orders/om1'))));
await t('khách B không đọc đơn matcha của A', assertFails(getDoc(doc(bDb, 'orders/om1'))));

// hoàn ví khi matcha huỷ đơn matcha trả bằng ví
await t('admin nạp ví khách A', assertSucceeds(setDoc(doc(adminDb, 'wallets', A), { balance: 100000 })));
await t('tạo đơn matcha đã trả bằng ví', assertSucceeds(setDoc(doc(adminDb, 'orders/om7'), mOrder(A, { status: 'pending', paid: true, payMethod: 'wallet', totalAmount: 30000 }))));
await t('matcha hoàn ví đúng số tiền khi huỷ đơn', assertSucceeds((() => { const b = writeBatch(mDb); b.update(doc(mDb, 'orders/om7'), { status: 'cancelled' }); b.set(doc(mDb, 'wallets', A), { balance: 130000, refund: 'om7' }, { merge: true }); return b.commit(); })()));
await t('matcha không hoàn quá số tiền', assertFails((() => { const b = writeBatch(mDb); b.update(doc(mDb, 'orders/om1'), { status: 'cancelled' }); b.set(doc(mDb, 'wallets', A), { balance: 999999, refund: 'om1' }, { merge: true }); return b.commit(); })()));
await t('matcha không nạp ví tuỳ ý', assertFails(setDoc(doc(mDb, 'wallets', A), { balance: 1 }, { merge: true })));

// sổ thu chi riêng
await t('matcha ghi sổ thu chi riêng', assertSucceeds(addDoc(collection(mDb, 'matchaTx'), { type: 'expense', amount: 5000, description: '[Cốc]', createdAt: 'x' })));
await t('matcha đọc sổ riêng', assertSucceeds(getDocs(collection(mDb, 'matchaTx'))));
await t('chủ quán không đọc sổ matcha', assertFails(getDocs(collection(adminDb, 'matchaTx'))));
await t('khách không đọc sổ matcha', assertFails(getDocs(collection(aDb, 'matchaTx'))));
await t('matcha không đọc sổ thu chi của chủ quán', assertFails(getDocs(collection(mDb, 'transactions'))));
await t('matcha không ghi sổ thu chi của chủ quán', assertFails(addDoc(collection(mDb, 'transactions'), { type: 'income', amount: 1, createdAt: 'x' })));

console.log(`\n${pass} ok, ${fail} fail`);
await env.cleanup();
process.exit(fail ? 1 : 0);
