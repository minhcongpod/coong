import {
  collection, doc, getDoc, getDocFromCache, getDocs, getCountFromServer, onSnapshot, query, where, orderBy, limit, setDoc, updateDoc, deleteDoc, addDoc, writeBatch, runTransaction, increment, deleteField,
} from 'firebase/firestore';
import { db } from './firebase';

// --- Cấu trúc dữ liệu Firestore ---
// meta/setup          { adminPhone }               SĐT chủ quán, tạo 1 lần khi thiết lập
// users/{phone}       { name, role }               role: 'admin' | 'customer'
// pins/{phone}        { pin }                      không đọc được từ app, chỉ quy tắc so sánh
// devices/{uid}       { phone, pin, createdAt }    thiết bị đã mở khóa bằng PIN
// meta/shop           { soldOut, soldText, openAt, closeAt, days, theme } quán tạm ngưng nhận đơn / giờ mở cửa 'HH:MM'
// menu/{id}           { name, price, cost, image, active, look? }   look.cup / look.photo = 'img:mã' trỏ tới menuImg
// menuImg/{mã}        { data }                    ảnh món dạng data: URL; mã = SHA-256 của ảnh, không bao giờ sửa
// orders/{id}         { no, customerPhone, customerName, items, note, totalAmount, status, paid, createdAt }
// counters/orders     { n }                        số đơn gần nhất; đơn mới lấy n + 1, đơn đầu tiên là #1234
// transactions/{id}   { type, amount, description, customerPhone?, walletPhone?, createdAt }
// wallets/{phone}     { balance, last?, refund? }   ví tiền của khách: chủ quán nạp, khách trả đơn bằng ví
// branches/{slug}     { name, phone (SĐT liên hệ đối tác), ownerPhone (b-{slug}), pinSet, pay?, tgChat?, tgToken?, tgBot?, createdAt }   đối tác của chủ quán ngoài, trang riêng /admin/{slug}
// branches/{slug}/tx/{id} { type, amount, note, createdAt }       sổ thu chi riêng của đối tác (tách khỏi sổ quán)
// users/{phone}       role 'branch' kèm branch: slug              tài khoản đối tác (đăng nhập bằng PIN ở /admin/{slug})
// menu/{id}.branch    slug đối tác được cấp món này (admin gán)
// orders/{id}.branches  [slug]                     đối tác có món trong đơn (ghi lúc đặt đơn, để đối tác chỉ thấy đơn của mình)
// orders/{id}.items[].branch  slug đối tác đã bị xoá: dòng món đó không tính vào doanh thu quán
// transactions/{id}.fromBranch  khoản chuyển từ sổ thu chi của đối tác đã xoá (kèm excludeRevenue)

const nowIso = () => new Date().toISOString();

const toList = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));

const byNewest = (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '');

// --- Thiết lập & xác thực ---
export const getSetup = async () => {
  const snap = await getDoc(doc(db, 'meta', 'setup'));
  return snap.exists() ? snap.data() : null;
};

export const getUser = async (phone) => {
  const snap = await getDoc(doc(db, 'users', phone));
  return snap.exists() ? { phone, ...snap.data() } : null;
};

// Bỏ qua bản ghi tạm trên máy: chỉ coi là mở khóa khi máy chủ đã chấp nhận PIN
export const watchDevice = (uid, cb, onError) =>
  onSnapshot(doc(db, 'devices', uid), { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.hasPendingWrites) return;
    cb(snap.exists() ? snap.data() : null);
  }, onError);

// Quy tắc Firestore từ chối nếu PIN sai, nên lỗi permission-denied nghĩa là sai PIN
export const unlockDevice = async (uid, phone, pin) => {
  await setDoc(doc(db, 'devices', uid), { phone, pin, createdAt: nowIso() });
};

export const lockDevice = (uid) => deleteDoc(doc(db, 'devices', uid));

// --- Lắng nghe dữ liệu realtime ---
export const watchShop = (cb, onError) =>
  onSnapshot(doc(db, 'meta', 'shop'), (snap) => cb(snap.exists() ? snap.data() : {}), onError);

export const saveShop = (patch) => setDoc(doc(db, 'meta', 'shop'), patch, { merge: true });

// Ảnh món tự thêm (ảnh cốc, ảnh nền) rất nặng: cất riêng ở menuImg/{mã}, món chỉ giữ 'img:mã'.
// Mã lấy từ nội dung ảnh nên ảnh không bao giờ đổi: máy đã tải một lần thì lần sau lấy từ bộ nhớ máy,
// và đổi giá, hết hàng... không bắt mọi máy tải lại ảnh.
const IMG = 'img:';
const IMG_KEYS = ['cup', 'photo'];
const imgMem = new Map();
const imgId = async (data) => {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return [...new Uint8Array(h)].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
};
const loadImg = (ref) => {
  const id = ref.slice(IMG.length);
  if (!imgMem.has(id)) {
    const p = (async () => {
      const r = doc(db, 'menuImg', id);
      try { const c = await getDocFromCache(r); if (c.exists()) return c.data().data || ''; } catch (e) { /* chưa có trên máy */ }
      const s = await getDoc(r);
      return s.exists() ? s.data().data || '' : '';
    })();
    imgMem.set(id, p);
    p.catch(() => imgMem.delete(id));
  }
  return imgMem.get(id);
};
const hasImgRef = (m) => m.look && IMG_KEYS.some((k) => typeof m.look[k] === 'string' && m.look[k].startsWith(IMG));
const withImgs = async (m) => {
  if (!hasImgRef(m)) return m;
  const look = { ...m.look };
  await Promise.all(IMG_KEYS.map(async (k) => { if (typeof look[k] === 'string' && look[k].startsWith(IMG)) look[k] = await loadImg(look[k]).catch(() => ''); }));
  return { ...m, look };
};
// Ảnh dạng data: trong look → cất vào menuImg (nếu chưa có), thay bằng 'img:mã'
const stashImgs = async (look) => {
  if (!look) return look;
  const out = { ...look };
  await Promise.all(IMG_KEYS.map(async (k) => {
    const v = out[k];
    if (typeof v !== 'string' || !v.startsWith('data:')) return;
    const id = await imgId(v), r = doc(db, 'menuImg', id);
    if (!(await getDoc(r)).exists()) await setDoc(r, { data: v });
    imgMem.set(id, Promise.resolve(v));
    out[k] = IMG + id;
  }));
  return out;
};

// Món mới nhất đã tải (để gắn đối tác vào đơn lúc đặt)
let menuCache = [];
export const watchMenu = (cb, onError) => {
  let seq = 0;
  return onSnapshot(collection(db, 'menu'), async (snap) => {
    const n = ++seq, raw = toList(snap);
    menuCache = raw;
    const list = raw.some(hasImgRef) ? await Promise.all(raw.map(withImgs)) : raw;
    if (n === seq) cb(list.sort((a, b) => a.name.localeCompare(b.name, 'vi')));
  }, onError);
};
// Một lần: món cũ còn ảnh nằm thẳng trong dữ liệu món thì chuyển ảnh sang menuImg
export const moveMenuImages = async () => {
  const snap = await getDocs(collection(db, 'menu'));
  let n = 0;
  for (const d of snap.docs) {
    const look = d.data().look;
    if (!look || !IMG_KEYS.some((k) => typeof look[k] === 'string' && look[k].startsWith('data:'))) continue;
    await updateDoc(d.ref, { look: await stashImgs(look) });
    n++;
  }
  return n;
};

export const hasShopItems = (items, menu = menuCache) => {
  const by = new Map(menu.map((m) => [m.id, m.branch]));
  return (items || []).some((x) => !by.get(x.menuId));
};
// Đối tác có món trong đơn (theo trường branch của món trong menu)
export const branchesOfItems = (items, menu = menuCache) => {
  const by = new Map(menu.map((m) => [m.id, m.branch]));
  return [...new Set((items || []).map((x) => by.get(x.menuId)).filter(Boolean))];
};

// Đơn có món của một đối tác
export const watchBranchOrders = (slug, cb, onError) =>
  onSnapshot(query(collection(db, 'orders'), where('branches', 'array-contains', slug)), (snap) => cb(toList(snap).sort(byNewest)), onError);

export const watchOrders = (phone, isAdmin, cb, onError) => {
  const ref = collection(db, 'orders');
  const q = isAdmin ? ref : query(ref, where('customerPhone', '==', phone));
  return onSnapshot(q, (snap) => cb(toList(snap).sort(byNewest)), onError);
};

// App chủ quán không tải hết đơn từ trước tới nay: chỉ đơn từ ngày `since` trở đi (since rỗng = tất cả),
// cộng mọi đơn chưa thanh toán và đơn đang chờ dù cũ bao lâu (để công nợ, thông báo luôn đủ).
// slug: app đối tác, chỉ đơn có món của đối tác đó (cần chỉ mục ghép trong firestore.indexes.json)
export const watchShopOrders = (since, cb, onError, slug) => {
  const ref = slug ? query(collection(db, 'orders'), where('branches', 'array-contains', slug)) : collection(db, 'orders'), parts = [{}, {}, {}], got = [false, false, false];
  const emit = () => {
    if (!got.every(Boolean)) return;
    const all = new Map();
    parts.forEach((m) => Object.values(m).forEach((o) => all.set(o.id, o)));
    cb([...all.values()].sort(byNewest));
  };
  const on = (i, q) => onSnapshot(q, (snap) => { parts[i] = Object.fromEntries(toList(snap).map((o) => [o.id, o])); got[i] = true; emit(); }, onError);
  const subs = [
    on(0, since ? query(ref, where('createdAt', '>=', since)) : ref),
    since ? on(1, query(ref, where('paid', '==', false))) : (got[1] = true, null),
    since ? on(2, query(ref, where('status', '==', 'pending'))) : (got[2] = true, null),
  ];
  return () => subs.forEach((u) => u && u());
};
// Ngày của đơn mới nhất trước `since` (null = không còn đơn cũ hơn), để nút Xem thêm biết lùi tới đâu
export const lastOrderBefore = async (since, slug) => {
  if (!since) return null;
  const ref = slug ? query(collection(db, 'orders'), where('branches', 'array-contains', slug)) : collection(db, 'orders');
  const snap = await getDocs(query(ref, where('createdAt', '<', since), orderBy('createdAt', 'desc'), limit(1)));
  return snap.empty ? null : snap.docs[0].data().createdAt || null;
};

// Đơn của một khách (đối tác: chỉ đơn có món của đối tác đó). Đếm phía server nên không phụ thuộc số đơn đã tải về app
const customerOrdersRef = (phone, slug) => query(collection(db, 'orders'), where('customerPhone', '==', phone), ...(slug ? [where('branches', 'array-contains', slug)] : []));
export const countCustomerOrders = async (phone, slug) => (await getCountFromServer(customerOrdersRef(phone, slug))).data().count;
export const getCustomerOrders = async (phone, slug) => toList(await getDocs(customerOrdersRef(phone, slug))).sort(byNewest);

export const watchTransactions = (cb, onError) =>
  onSnapshot(collection(db, 'transactions'), (snap) => cb(toList(snap).sort(byNewest)), onError);

export const watchUsers = (cb, onError) =>
  onSnapshot(collection(db, 'users'), (snap) => {
    const users = {};
    snap.docs.forEach(d => { users[d.id] = { phone: d.id, ...d.data() }; });
    cb(users);
  }, onError);

// --- Menu ---
// look: null = xoá ảnh/nền tự tạo (5 món gốc luôn dùng thẻ gốc)
export const saveMenuItem = async ({ id, ...data }) => {
  if (data.look) data = { ...data, look: await stashImgs(data.look) };
  return id ? updateDoc(doc(db, 'menu', id), data.look === null ? { ...data, look: deleteField() } : data) : addDoc(collection(db, 'menu'), { ...data, active: true });
};

export const deleteMenuItem = (id) => deleteDoc(doc(db, 'menu', id));

// Món Cacao (Noel): thêm vào menu thật một lần duy nhất (id cố định 'cacao', cờ meta/shop.cacaoSeeded) để hiện ở app khách,
// trang Menu và Quản lý menu mà không cần thêm tay. Xoá món đi sau đó thì không tự thêm lại.
export const seedCacao = async () => {
  const batch = writeBatch(db);
  batch.set(doc(db, 'menu', 'cacao'), { name: 'Cacao', price: 20000, cost: 0, upsize: 5000, active: true });
  batch.set(doc(db, 'meta', 'shop'), { cacaoSeeded: true }, { merge: true });
  await batch.commit();
};

// Món Camcha (matcha): thêm vào menu thật một lần duy nhất (id cố định 'camcha', cờ meta/shop.camchaSeeded), như Cacao.
export const seedCamcha = async () => {
  const batch = writeBatch(db);
  batch.set(doc(db, 'menu', 'camcha'), { name: 'Camcha', price: 25000, oatPrice: 29000, cost: 0, upsize: 0, active: true });
  batch.set(doc(db, 'meta', 'shop'), { camchaSeeded: true }, { merge: true });
  await batch.commit();
};

// --- Đơn hàng ---
export const FIRST_ORDER_NO = 1234;
// Mỗi đơn lấy số kế tiếp của bộ đếm trong cùng một giao dịch, nên hai đơn không trùng số
const nextOrder = (order0) => runTransaction(db, async (tx) => {
  const branches = branchesOfItems(order0.items);
  // hasShop: đơn có món của quán; đơn chỉ có món đối tác (hasShop false) thì đối tác tự xác nhận thanh toán
  const order = branches.length ? { ...order0, branches, hasShop: hasShopItems(order0.items) } : order0;
  const counter = doc(db, 'counters', 'orders');
  const snap = await tx.get(counter);
  const no = snap.exists() ? snap.data().n + 1 : FIRST_ORDER_NO;
  const ref = doc(collection(db, 'orders'));
  let wallet = null;
  if (order.payMethod === 'wallet') {
    wallet = doc(db, 'wallets', order.customerPhone);
    const w = await tx.get(wallet), bal = w.exists() ? w.data().balance || 0 : 0;
    if (bal < order.totalAmount) { const e = new Error('Không đủ tiền trong ví'); e.code = 'wallet/insufficient'; throw e; }
    tx.update(wallet, { balance: bal - order.totalAmount, last: ref.id });
  }
  tx.set(counter, { n: no });
  tx.set(ref, { ...order, no, createdAt: nowIso() });
  return { id: ref.id, no };
});
// Hai máy đặt cùng lúc: máy chậm hơn bị quy tắc từ chối vì số đã bị lấy, nên thử lại với số mới
export const createOrder = async (order) => {
  for (let i = 0; ; i++) {
    try { return await nextOrder(order); }
    catch (e) { if (i >= 4 || e.code !== 'permission-denied') throw e; }
  }
};

// Lấy một đơn theo id (đơn cũ chưa nằm trong danh sách đã tải)
export const getOrderById = async (id) => {
  const s = await getDoc(doc(db, 'orders', id));
  return s.exists() ? { id: s.id, ...s.data() } : null;
};
// Theo dõi một đơn theo id (mở chi tiết đơn cũ chưa nằm trong danh sách đã tải)
export const watchOrder = (id, cb) => onSnapshot(doc(db, 'orders', id), (s) => cb(s.exists() ? { id: s.id, ...s.data() } : null), () => cb(null));
// Xoá đơn kèm khoản thu tự tạo của đơn (nếu có)
export const deleteOrder = async (id, o) => {
  const b = writeBatch(db);
  if (o && walletPaid(o) && o.status !== 'cancelled' && !o.refunded) b.set(doc(db, 'wallets', o.customerPhone), { balance: increment(o.fullAmount ?? o.totalAmount ?? 0) }, { merge: true });
  b.delete(doc(db, 'orders', id));
  b.delete(doc(db, 'transactions', 'pay_' + id));
  await b.commit();
};
const walletPaid = (o) => o.payMethod === 'wallet' && o.paid;
export const updateOrder = (id, patch) => updateDoc(doc(db, 'orders', id), patch);
// Huỷ đơn kèm hoàn tiền: đơn đã thanh toán (trả bằng ví, hoặc chuyển khoản/tiền mặt đã được chủ quán xác nhận) thì
// hoàn đủ số tiền vào ví của khách. Chạy trong một transaction và đánh dấu refunded trên đơn, nên bấm hai lần
// hoặc hai người cùng huỷ cũng chỉ hoàn một lần. Đơn chưa thanh toán chỉ huỷ, không cộng ví.
// Trả về số tiền đã hoàn (0 nếu không hoàn).
// Đối tác huỷ đơn (chỉ có món đối tác): đơn đã trả thì ghi Đã hoàn (refundMethod 'direct'), đối tác tự trả tiền cho khách,
// không cộng vào ví của quán. Trả về số tiền cần hoàn (0 nếu đơn chưa trả).
export const cancelBranchDirect = (o) => runTransaction(db, async (tx) => {
  const ref = doc(db, 'orders', o.id), snap = await tx.get(ref);
  if (!snap.exists()) return 0;
  const cur = snap.data();
  if (cur.status === 'cancelled') return 0;
  const amount = cur.totalAmount || 0;
  const refund = !!cur.paid && !cur.refunded && amount > 0;
  tx.update(ref, refund ? { status: 'cancelled', refunded: true, refundAmount: amount, refundedAt: nowIso(), refundMethod: 'direct' } : { status: 'cancelled' });
  return refund ? amount : 0;
});
export const cancelOrderRefund = (o) => runTransaction(db, async (tx) => {
  const ref = doc(db, 'orders', o.id), snap = await tx.get(ref);
  if (!snap.exists()) return 0;
  const cur = snap.data();
  if (cur.status === 'cancelled' && (cur.refunded || !cur.paid)) return 0;
  const amount = cur.totalAmount || 0;
  const refund = !!cur.paid && !cur.refunded && amount > 0 && !!cur.customerPhone;
  if (refund) tx.set(doc(db, 'wallets', cur.customerPhone), { balance: increment(amount), refund: o.id }, { merge: true });
  tx.update(ref, refund ? { status: 'cancelled', refunded: true, refundAmount: amount, refundedAt: nowIso() } : { status: 'cancelled' });
  return refund ? amount : 0;
});
// --- Ví tiền của khách ---
export const watchWallet = (phone, cb, onError) =>
  onSnapshot(doc(db, 'wallets', phone), (snap) => cb(snap.exists() ? snap.data().balance || 0 : null), onError);
// Khách nào đang bật thông báo Telegram (có bản ghi tg/số điện thoại)
export const watchTgLinked = (cb, onError) =>
  onSnapshot(collection(db, 'tg'), (snap) => cb(new Set(snap.docs.map((d) => d.id))), onError);

export const watchWallets = (cb, onError) =>
  onSnapshot(collection(db, 'wallets'), (snap) => { const m = {}; snap.docs.forEach((d) => { m[d.id] = d.data().balance || 0; }); cb(m); }, onError);

// --- Sổ thu chi ---

// Khoản thu hoặc chi gắn tên khách = tiền vào ví khách (thu: khách nạp vào ví quán; chi: quán chuyển từ ví quán sang ví khách).
// Thêm/sửa/xoá thì ví của khách cộng/trừ tương ứng trong cùng một lần ghi.
const walletOf = (t) => (t && t.walletPhone ? { phone: t.walletPhone, n: t.amount || 0 } : null);
const walletDelta = (b, before, after) => {
  const d = {};
  const a = walletOf(before), z = walletOf(after);
  if (a) d[a.phone] = (d[a.phone] || 0) - a.n;
  if (z) d[z.phone] = (d[z.phone] || 0) + z.n;
  Object.entries(d).forEach(([phone, n]) => { if (n) b.set(doc(db, 'wallets', phone), { balance: increment(n) }, { merge: true }); });
};
export const saveTx = async (id, data) => {
  const b = writeBatch(db);
  const ref = id ? doc(db, 'transactions', id) : doc(collection(db, 'transactions'));
  if (id) {
    const old = await getDoc(ref);
    walletDelta(b, old.exists() ? old.data() : null, data);
    b.update(ref, { ...data, walletPhone: data.walletPhone || null, walletName: data.walletName || null });
  } else {
    walletDelta(b, null, data);
    b.set(ref, { createdAt: nowIso(), ...data });
  }
  await b.commit();
};
export const removeTx = async (id) => {
  const ref = doc(db, 'transactions', id), snap = await getDoc(ref), b = writeBatch(db);
  if (snap.exists()) walletDelta(b, snap.data(), null);
  b.delete(ref);
  await b.commit();
};

// Đơn đã thanh toán: ghi ngày thu (paidAt) và một khoản thu "Thu đơn" (id cố định để bỏ đánh dấu thì xoá lại được).
// Khoản thu được ghi vào NGÀY TẠO ĐƠN (createdAt của đơn), không phải ngày bấm xác nhận; paidAt của đơn vẫn là lúc xác nhận.
const payTxRef = (orderId) => doc(db, 'transactions', 'pay_' + orderId);
const payTxOf = (o, code, at) => ({ type: 'income', amount: o.totalAmount || 0, description: `${o.customerName || ''} TT ${code || ''}`.replace(/\s+/g, ' ').trim(), customerPhone: o.customerPhone, orderId: o.id, createdAt: at });
export const markPaid = async (o, code) => {
  // đơn đã huỷ thì không xác nhận thanh toán được (đọc lại trạng thái mới nhất)
  const cur = await getDoc(doc(db, 'orders', o.id));
  if (!cur.exists() || cur.data().status === 'cancelled') throw new Error('Đơn đã huỷ, không xác nhận thanh toán được');
  const at = nowIso(), b = writeBatch(db);
  b.update(doc(db, 'orders', o.id), { paid: true, paymentStatus: 'confirmed', paidAt: at, claimConfirmed: o.paymentStatus === 'awaiting' });
  b.set(payTxRef(o.id), payTxOf(o, code, o.createdAt || at));
  await b.commit();
};
// Đơn đã huỷ nhưng khách đã báo chuyển khoản: chủ quán xác nhận đã nhận tiền thì ghi khoản thu và hoàn đủ vào ví khách,
// trong một transaction + cờ refunded (bấm lại hoặc hai máy cùng bấm cũng chỉ hoàn một lần). Trả về số tiền đã hoàn.
export const confirmCancelledPaid = (o, code) => runTransaction(db, async (tx) => {
  const ref = doc(db, 'orders', o.id), snap = await tx.get(ref);
  if (!snap.exists()) throw new Error('Không tìm thấy đơn');
  const cur = snap.data(), amount = cur.totalAmount || 0;
  if (cur.status !== 'cancelled' || cur.paid || cur.refunded || cur.paymentStatus !== 'awaiting' || !(amount > 0) || !cur.customerPhone) throw new Error('Đơn này không cần xác nhận thanh toán');
  const at = nowIso();
  tx.update(ref, { paid: true, paymentStatus: 'confirmed', paidAt: at, claimConfirmed: true, refunded: true, refundAmount: amount, refundedAt: at });
  tx.set(payTxRef(o.id), payTxOf({ ...cur, id: o.id }, code, cur.createdAt || at));
  tx.set(doc(db, 'wallets', cur.customerPhone), { balance: increment(amount), refund: o.id }, { merge: true });
  return amount;
});
export const markUnpaid = async (o) => {
  const b = writeBatch(db);
  b.update(doc(db, 'orders', o.id), { paid: false, paymentStatus: null, paidAt: null, claimConfirmed: false });
  b.delete(payTxRef(o.id));
  await b.commit();
};
// Đơn tạo ra đã thanh toán luôn (chủ quán đặt hộ): ghi khoản thu tương ứng
export const recordPaidOrder = (o, code) => setDoc(payTxRef(o.id), payTxOf(o, code, o.createdAt || o.paidAt || nowIso()));

// --- Khách hàng ---
export const createCustomer = async ({ phone, name, pin }) => {
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', phone), { name, role: 'customer' });
  batch.set(doc(db, 'pins', phone), { pin });
  await batch.commit();
};

export const updateUserName = (phone, name) => updateDoc(doc(db, 'users', phone), { name });

export const setPin = (phone, pin) => setDoc(doc(db, 'pins', phone), { pin });

export const deleteCustomer = async (phone) => {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', phone));
  batch.delete(doc(db, 'pins', phone));
  await batch.commit();
};

// Quên PIN: đặt PIN mới bằng SĐT + tên đặt hàng và mở khóa máy này trong cùng một lần ghi
export const resetPinByName = async (uid, phone, name, pin) => {
  const batch = writeBatch(db);
  batch.set(doc(db, 'pins', phone), { pin });
  batch.set(doc(db, 'devices', uid), { phone, pin, resetName: name, createdAt: nowIso() });
  await batch.commit();
};

// Chuyển một lần: khoản thu tự tạo của đơn (pay_<orderId>) ghi theo ngày xác nhận thì đổi sang ngày tạo đơn.
// Chỉ sửa trường createdAt của các khoản pay_ lệch ngày; không đụng tiền, ví hay đơn. Đặt cờ meta/shop.payDateMigrated để không chạy lại.
export const migratePayDates = async (orders, txs) => {
  const byId = new Map(orders.map((o) => [o.id, o]));
  const fix = txs.filter((t) => t.id.startsWith('pay_') && t.orderId && byId.has(t.orderId) && byId.get(t.orderId).createdAt && t.createdAt !== byId.get(t.orderId).createdAt);
  for (let i = 0; i < fix.length; i += 400) {
    const b = writeBatch(db);
    fix.slice(i, i + 400).forEach((t) => b.update(doc(db, 'transactions', t.id), { createdAt: byId.get(t.orderId).createdAt }));
    await b.commit();
  }
  await setDoc(doc(db, 'meta', 'shop'), { payDateMigrated: true }, { merge: true });
  return fix.length;
};


// --- Đối tác (chủ quán ngoài) ---
export const getBranch = async (slug) => {
  const snap = await getDoc(doc(db, 'branches', slug));
  return snap.exists() ? { slug, ...snap.data() } : null;
};
export const watchBranch = (slug, cb, onError) =>
  onSnapshot(doc(db, 'branches', slug), (snap) => cb(snap.exists() ? { slug, ...snap.data() } : null), onError);
export const watchBranches = (cb, onError) =>
  onSnapshot(collection(db, 'branches'), (snap) => cb(toList(snap).map(({ id, ...b }) => ({ slug: id, ...b })).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'vi'))), onError);

// Tạo đối tác: hồ sơ đối tác, tài khoản đối tác (mã b-{slug}, không cần SĐT) và các món được cấp.
// Chưa có PIN (pinSet false): đối tác mở link lần đầu sẽ tự tạo PIN, admin không biết PIN.
export const branchOwnerId = (slug) => `b-${slug}`;
// Đăng nhập ở /admin bằng SĐT: branchPhones/{SĐT} → đối tác (SĐT này có thể trùng SĐT khách, vì đối tác đăng nhập bằng mã b-{slug} riêng)
// branchPhones/{SĐT} = { shop: true, name } là SĐT đăng nhập thêm của chủ quán (đặt ở Thông tin quán)
export const branchByPhone = async (phone) => {
  const s = await getDoc(doc(db, 'branchPhones', phone));
  if (!s.exists()) return null;
  if (s.data().shop) return { shop: true, name: s.data().name || '' };
  return getBranch(s.data().slug);
};
export const phoneTaken = async (phone) => {
  const s = await getDoc(doc(db, 'branchPhones', phone));
  return s.exists() ? s.data() : null;
};
// Thông tin quán: tên + SĐT đăng nhập (khác SĐT gốc của chủ quán thì ghi thêm branchPhones để /admin nhận ra) + chuyển khoản
export const saveShopInfo = async ({ name, phone, oldPhone, adminPhone, pay }) => {
  const b = writeBatch(db);
  b.set(doc(db, 'meta', 'shop'), { name, phone, pay: pay || deleteField() }, { merge: true });
  if (oldPhone && oldPhone !== phone && oldPhone !== adminPhone) b.delete(doc(db, 'branchPhones', oldPhone));
  if (phone !== adminPhone) b.set(doc(db, 'branchPhones', phone), { shop: true, name });
  await b.commit();
};
export const createBranch = async ({ slug, name, phone, menuIds, pay }) => {
  const ownerPhone = branchOwnerId(slug);
  const b = writeBatch(db);
  b.set(doc(db, 'branches', slug), { name, phone, ownerPhone, pinSet: false, ...(pay ? { pay } : {}), createdAt: nowIso() });
  b.set(doc(db, 'users', ownerPhone), { name, role: 'branch', branch: slug });
  if (phone) b.set(doc(db, 'branchPhones', phone), { slug });
  menuIds.forEach((id) => b.update(doc(db, 'menu', id), { branch: slug }));
  await b.commit();
};
// Sửa đối tác: tên, món được cấp (gỡ món khỏi đối tác = xoá trường branch)
export const updateBranch = async (br, { name, phone, menuIds, allMenu, pay }) => {
  const b = writeBatch(db);
  b.update(doc(db, 'branches', br.slug), { name, phone, pay: pay || deleteField() });
  if (br.phone && br.phone !== phone) b.delete(doc(db, 'branchPhones', br.phone));
  if (phone) b.set(doc(db, 'branchPhones', phone), { slug: br.slug });
  b.update(doc(db, 'users', br.ownerPhone), { name });
  allMenu.forEach((m) => {
    const has = m.branch === br.slug, want = menuIds.includes(m.id);
    if (want && !has) b.update(doc(db, 'menu', m.id), { branch: br.slug });
    if (!want && has) b.update(doc(db, 'menu', m.id), { branch: deleteField() });
  });
  await b.commit();
};
// Chuyển khoản riêng của đối tác { qr (ảnh data URL), name, acc }: khách trả món đối tác thì thấy QR này, tiền vào thẳng đối tác
export const saveBranchHours = (slug, h) => updateDoc(doc(db, 'branches', slug), h);
// Thông tin đối tác do đối tác sửa: tên (cả hồ sơ đăng nhập b-{slug}) + chuyển khoản; SĐT chỉ admin đổi
export const saveBranchInfo = async (br, { name, pay }) => {
  const b = writeBatch(db);
  b.update(doc(db, 'branches', br.slug), { name, pay: pay || deleteField() });
  if (name !== br.name) b.update(doc(db, 'users', br.ownerPhone), { name });
  await b.commit();
};
// Telegram nhận thông báo đơn của đối tác (cùng bot của quán)
export const setBranchTg = (slug, chatId) => updateDoc(doc(db, 'branches', slug), { tgChat: chatId ? String(chatId) : deleteField() });
// Bot riêng của đối tác (token từ @BotFather). Đổi bot thì phải kết nối lại vì chat cũ thuộc bot khác
export const setBranchBot = (slug, token, bot) => updateDoc(doc(db, 'branches', slug), { tgToken: token, tgBot: bot, tgChat: deleteField() });
// Admin đặt lại PIN: xoá PIN cũ, đối tác quay về chờ tạo PIN; máy đang đăng nhập bị khoá
// Chủ quán tự đặt PIN mới (máy đang đăng nhập vẫn giữ)
export const setAdminPin = (phone, pin) => setDoc(doc(db, 'pins', phone), { pin }, { merge: true });
export const resetBranchPin = async (br) => {
  const b = writeBatch(db);
  b.delete(doc(db, 'pins', br.ownerPhone));
  b.update(doc(db, 'branches', br.slug), { pinSet: false });
  await b.commit();
};
// Đối tác tạo PIN lần đầu và mở khoá máy này trong một lần ghi
export const createBranchPin = async (uid, br, pin) => {
  const at = nowIso();
  const b = writeBatch(db);
  b.set(doc(db, 'pins', br.ownerPhone), { pin });
  b.set(doc(db, 'devices', uid), { phone: br.ownerPhone, pin, createdAt: at });
  b.update(doc(db, 'branches', br.slug), { pinSet: true, pinAt: at });
  await b.commit();
};
// Xoá đối tác: đơn cũ giữ nguyên nhưng dòng món của đối tác được đánh dấu (items[].branch) để không tính vào doanh thu quán;
// sổ thu chi riêng của đối tác chuyển sang sổ quán, đánh dấu không tính vào doanh thu và chi phí (excludeRevenue).
const commitChunks = async (ops) => {
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach((f) => f(b));
    await b.commit();
  }
};
export const deleteBranch = async (br, allMenu) => {
  const mine = allMenu.filter((m) => m.branch === br.slug);
  const ids = new Set(mine.map((m) => m.id)), names = new Set(mine.map((m) => m.name));
  const mark = (x) => (x.branch ? x : ids.has(x.menuId) || (!x.menuId && names.has(x.name)) ? { ...x, branch: br.slug } : x);
  const [os, ts] = await Promise.all([
    getDocs(query(collection(db, 'orders'), where('branches', 'array-contains', br.slug))),
    getDocs(collection(db, 'branches', br.slug, 'tx')),
  ]);
  const ops = [];
  os.docs.forEach((d) => { const o = d.data(); if (Array.isArray(o.items)) ops.push((b) => b.update(d.ref, { items: o.items.map(mark) })); });
  ts.docs.forEach((d) => {
    const t = d.data();
    ops.push((b) => b.set(doc(db, 'transactions', `bt-${br.slug}-${d.id}`), {
      type: t.type, amount: t.amount || 0, createdAt: t.createdAt || nowIso(), excludeRevenue: true, fromBranch: br.slug,
      description: `[Đối tác ${br.name || br.slug}] ${t.note || t.description || ''}`.trim(),
    }));
  });
  await commitChunks(ops);
  const b = writeBatch(db);
  mine.forEach((m) => b.update(doc(db, 'menu', m.id), { branch: deleteField() }));
  ts.docs.forEach((d) => b.delete(d.ref));
  b.delete(doc(db, 'users', br.ownerPhone));
  b.delete(doc(db, 'pins', br.ownerPhone));
  b.delete(doc(db, 'branches', br.slug));
  if (br.phone) b.delete(doc(db, 'branchPhones', br.phone));
  await b.commit();
};
// Hết hàng của đối tác: tắt/bật mọi món được cấp (app khách hiện Hết hàng khi món tắt)
export const setBranchSoldOut = async (slug, soldOut, items) => {
  const b = writeBatch(db);
  b.update(doc(db, 'branches', slug), { soldOut });
  items.forEach((m) => b.update(doc(db, 'menu', m.id), { active: !soldOut }));
  await b.commit();
};

// Sổ thu chi riêng của đối tác
export const watchBranchTx = (slug, cb, onError) =>
  onSnapshot(collection(db, 'branches', slug, 'tx'), (snap) => cb(toList(snap).sort(byNewest)), onError);
export const saveBranchTx = (slug, id, data) => (id
  ? updateDoc(doc(db, 'branches', slug, 'tx', id), data)
  : addDoc(collection(db, 'branches', slug, 'tx'), { createdAt: nowIso(), ...data }));
export const deleteBranchTx = (slug, id) => deleteDoc(doc(db, 'branches', slug, 'tx', id));

// Đối tác xác nhận / bỏ xác nhận thanh toán đơn chỉ có món của đối tác (không ghi vào sổ thu chi của quán)
export const markPaidBranch = (o) => updateDoc(doc(db, 'orders', o.id), { paid: true, paymentStatus: 'confirmed', paidAt: nowIso(), claimConfirmed: o.paymentStatus === 'awaiting' });
export const markUnpaidBranch = (o) => updateDoc(doc(db, 'orders', o.id), { paid: false, paymentStatus: null, paidAt: null, claimConfirmed: false });
// Đối tác xoá đơn chỉ có món của đối tác (không đụng sổ thu chi của quán). Đơn đã trả bằng ví mà chưa hoàn
// thì phải huỷ trước (huỷ sẽ hoàn tiền vào ví khách).
export const deleteOrderBranch = async (o) => {
  if (walletPaid(o) && o.status !== 'cancelled' && !o.refunded) throw new Error('Huỷ đơn trước để hoàn tiền vào ví khách');
  await deleteDoc(doc(db, 'orders', o.id));
};
