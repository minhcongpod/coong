// Cầu nối giữa giao diện Coong (index.html, JS thuần) và Firebase.
// Giao diện gọi window.CoongAPI; mọi đọc/ghi đi qua src/db.js như app chủ quán.
import { APP_URL, tgToAdmin, tgToBranch, tgToCustomer, getTgCfg, peekTgCfg, itemsText, tgDebtText, getTgChat, setTgChat, clearTgChat, tgNewCode, tgDeepLink, tgWaitChat, tgFindChat, tgSetPending, tgClearPending, tgGetPending } from '../telegram';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { doc, writeBatch, increment, runTransaction } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { vietQR, qrMatrix, qrSvg } from './qr';
import { fireworks } from './fireworks';
import {
  getUser, watchDevice, unlockDevice, lockDevice, watchMenu, watchOrders, watchShop,
  createOrder, updateOrder, watchWallet, updateUserName, setPin, resetPinByName, branchesOfItems, hasShopItems, getBranch,
} from '../db';

const nowIso = () => new Date().toISOString();

// Đăng nhập ẩn danh một lần; mọi hàm bên dưới chờ uid này.
// Nếu lần đầu lỗi mạng thì KHÔNG nhớ lỗi mãi (trước đây promise bị reject vĩnh viễn nên khách phải tải lại trang): lần gọi sau thử lại.
let uidPromise = null;
const startAuth = () => new Promise((resolve, reject) => {
  const unsub = onAuthStateChanged(auth, (user) => {
    if (user) { unsub(); resolve(user.uid); return; }
    signInAnonymously(auth).catch((e) => { unsub(); reject(e); });
  }, (e) => { unsub(); reject(e); });
});
const getUid = () => {
  if (!uidPromise) uidPromise = startAuth().catch((e) => { uidPromise = null; throw e; });
  return uidPromise;
};
getUid().catch(() => {}); // khởi động sớm

// Thử lại vài lần khi mạng chập chờn (unavailable / offline / hết thời gian)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isNetErr = (e) => e && (['unavailable', 'deadline-exceeded', 'network-request-failed'].some((c) => String(e.code || '').includes(c)) || /offline/i.test(e.message || ''));
const retry = async (fn, tries = 3) => {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) { if (i >= tries - 1 || !isNetErr(e)) throw e; await sleep(800 * (i + 1)); }
  }
};

// Thiết bị này đang mở khóa cho SĐT nào (null nếu chưa); chỉ lấy bản máy chủ đã chấp nhận
const currentDevice = () => getUid().then((uid) => new Promise((resolve, reject) => {
  const unsub = watchDevice(uid, (d) => { unsub(); resolve(d); }, (e) => { unsub(); reject(e); });
}));

const isWrongPin = (e) => e && e.code === 'permission-denied';

// Mã QR chuyển khoản thật cho tờ thanh toán
window.CoongQR = { vietQR, qrMatrix, qrSvg };
window.CoongFX = { fireworks };

window.CoongAPI = {
  ready: getUid(),

  /** SĐT đã mở khóa trên máy này, kèm hồ sơ; null nếu cần đăng nhập */
  async session() {
    const d = await currentDevice();
    if (!d) return null;
    const user = await getUser(d.phone);
    return user ? { phone: d.phone, name: user.name } : null;
  },

  // phải đăng nhập ẩn danh xong mới đọc được hồ sơ (luật: get cần signedIn)
  lookup: (phone) => retry(async () => { await getUid(); return getUser(phone); }),

  /** Mở khóa bằng PIN. Trả về false nếu PIN sai. */
  async signIn(phone, pin) {
    const uid = await getUid();
    if (await currentDevice()) await lockDevice(uid);
    try { await unlockDevice(uid, phone, pin); return true; }
    catch (e) { if (isWrongPin(e)) return false; throw e; }
  },

  /** Khách mới: tạo tài khoản, PIN và mở khóa thiết bị trong một lần ghi */
  async register(phone, name, pin) {
    const uid = await getUid();
    if (await currentDevice()) await lockDevice(uid);
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', phone), { name, role: 'customer' });
    batch.set(doc(db, 'pins', phone), { pin });
    batch.set(doc(db, 'devices', uid), { phone, pin, createdAt: nowIso() });
    await batch.commit();
    tgToAdmin(`📣 Khách mới: ${name} · ${phone}`, null); // không kèm link
  },

  async signOut() { await lockDevice(await getUid()); },

  setPin,
  rename: updateUserName,

  /** Quên PIN: tự đặt PIN mới bằng SĐT + tên đặt hàng rồi đăng nhập luôn. Trả về false nếu tên không khớp. */
  async resetPin(phone, name, pin) {
    const uid = await getUid();
    if (await currentDevice()) await lockDevice(uid);
    try { await resetPinByName(uid, phone, name, pin); return true; }
    catch (e) { if (isWrongPin(e)) return false; throw e; }
  },

  watchMenu: (cb, onError) => watchMenu(cb, onError),
  watchShop: (cb, onError) => watchShop(cb, onError),
  watchOrders: (phone, cb, onError) => watchOrders(phone, false, cb, onError),
  /** Số dư ví tiền (null nếu quán chưa nạp cho khách này) */
  watchWallet: (phone, cb, onError) => watchWallet(phone, cb, onError),

  /** Một tin cho khách sau khi đặt (giỏ tách theo bên bán thì gộp lại):
   *  📣 Bạn đã đặt thành công 1 Bạc / 1 Test. Coong và Test sẽ xác nhận đơn của bạn trong giây lát. */
  notifyPlaced(phone, parts, no) {
    if (!parts.length) return;
    const its = parts.map((p) => itemsText(p.items)).join(' / ');
    const names = [...new Set(parts.map((p) => p.who || 'Coong'))];
    const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}` : names[0];
    tgToCustomer(phone, `📣 Bạn đã đặt thành công ${its}. ${who} sẽ xác nhận đơn của bạn trong giây lát.`, `${APP_URL}/order/#${String(no).padStart(4, '0')}`);
  },
  /** Trả về id và số của đơn vừa tạo */
  async placeOrder(order, quiet) {
    const ref = await createOrder(order);
    const its = itemsText(order.items);
    const wl = order.payMethod === 'wallet' ? ' (đã trả bằng ví tiền)' : '';
    // đơn chỉ có món đối tác (giỏ đã tách theo bên bán): báo cho đối tác, không báo quán
    const brs = branchesOfItems(order.items);
    if (brs.length && !hasShopItems(order.items)) tgToBranch(brs[0], `📣 ${order.customerName} đã đặt ${its}.`, `${APP_URL}/admin/${brs[0]}`, 'Xác nhận ngay');
    else tgToAdmin(`📣 ${order.customerName} đã đặt ${its}${wl}.`, `${APP_URL}/admin/order/?xacnhan=1#${String(ref.no).padStart(4, '0')}`, 'Xác nhận ngay');
    if (!quiet) tgToCustomer(order.customerPhone, `📣 Bạn đã đặt thành công ${its}. Coong sẽ xác nhận đơn của bạn trong giây lát.`, `${APP_URL}/order/#${String(ref.no).padStart(4, '0')}`);
    return { id: ref.id, no: ref.no };
  },
  /** Khách tự huỷ đơn đang chờ. Đơn đã thanh toán (ví, hoặc chuyển khoản/tiền mặt quán đã xác nhận) được hoàn đủ vào ví,
   * trong một transaction + cờ refunded nên không hoàn hai lần. Đơn chỉ có món đối tác: không cộng ví của quán,
   * đối tác tự hoàn tiền trực tiếp. Trả về { back: số tiền đã hoàn vào ví, direct: số tiền đối tác sẽ hoàn }. */
  cancelOrder: async (id, info) => {
    let branch = '';
    const r = await runTransaction(db, async (tx) => {
      const ref = doc(db, 'orders', id), snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('order/missing');
      const o = snap.data(), amount = o.totalAmount || 0;
      if (o.status !== 'pending') { const e = new Error('order/started'); e.code = 'permission-denied'; throw e; }
      branch = o.hasShop === false && o.branches && o.branches[0] ? o.branches[0] : '';
      if (!o.paid || o.refunded || !(amount > 0)) { tx.update(ref, { status: 'cancelled' }); return { back: 0, direct: 0 }; }
      if (branch) { tx.update(ref, { status: 'cancelled', refunded: true }); return { back: 0, direct: amount }; }
      const wref = doc(db, 'wallets', o.customerPhone), w = await tx.get(wref);
      tx.update(ref, { status: 'cancelled', refunded: true });
      if (w.exists()) tx.update(wref, { balance: (w.data().balance || 0) + amount, refund: id });
      else tx.set(wref, { balance: amount, refund: id });
      return { back: amount, direct: 0 };
    });
    // khách tự huỷ: Telegram không nhắn lại cho khách, chỉ báo quán (hoặc đối tác)
    if (info && branch) tgToBranch(branch, `❌ ${info.name} đã hủy đơn ${info.items || info.code}.${r.direct ? ` Đơn đã trả ${r.direct.toLocaleString('vi-VN')}đ, nhớ hoàn tiền trực tiếp cho khách.` : ''}`);
    else if (info) tgToAdmin(`❌ ${info.name} đã hủy đơn ${info.items || info.code}.${r.back ? ` Đã hoàn ${r.back.toLocaleString('vi-VN')}đ vào ví của khách.` : ''}`, `${APP_URL}/admin/order/${info.code}`);
    return r;
  },
  claimPaid: async (ids, info) => {
    await Promise.all(ids.map((id) => updateOrder(id, { paymentStatus: 'awaiting' })));
    if (info && info.branch) tgToBranch(info.branch, `📣 ${info.name} báo đã chuyển khoản ${info.total.toLocaleString('vi-VN')}đ.`, `${APP_URL}/admin/${info.branch}`, 'Xác nhận ngay');
    else if (info) tgToAdmin(`📣 ${info.name} báo đã thanh toán ${info.total.toLocaleString('vi-VN')}đ.`, `${APP_URL}/admin/wallet${info.phone ? `?pay=${info.phone}` : ''}`, 'Xác nhận ngay');
  },
  /** Tên đối tác và thông tin chuyển khoản của đối tác ({ name, pay: { qr, name, acc } | null }) */
  branchPay: (slug) => retry(async () => { await getUid(); const b = await getBranch(slug); return b ? { name: b.name, pay: b.pay || null, openAt: b.openAt || '', closeAt: b.closeAt || '', days: Array.isArray(b.days) ? b.days : null } : null; }),

  /** Telegram: quán đã cài bot chưa, và khách này đã gắn Telegram chưa (nếu khách đã bấm Start mà app bị tạm dừng giữa chừng thì gắn nốt) */
  async tgState(phone) {
    const c = await getTgCfg(true);
    const on = !!(c.token && c.bot);
    let linked = !!(await getTgChat(phone));
    const p = on && !linked && tgGetPending(phone);
    if (p) {
      const chat = await tgFindChat(c.token, p.code);
      if (chat) { await setTgChat(phone, chat); tgClearPending(); linked = true; tgToCustomer(phone, '✨ Telegram đã kết nối thành công! Chào mừng bạn đến với Coong Cafe', `${APP_URL}/menu`, 'Đặt hàng ngay nhé!'); }
    }
    return { on, linked };
  },
  /** Khách tắt thông báo Telegram: bỏ liên kết, quán không gửi tin nữa */
  tgOff(phone) { return clearTgChat(phone); },
  /** Mở bot Telegram kèm mã rồi chờ khách bấm Start; gọi ngay trong lúc bấm nút để trình duyệt cho mở cửa sổ */
  tgConnect(phone) {
    const c = peekTgCfg();
    if (!c || !c.token || !c.bot) return Promise.resolve(false);
    const code = tgNewCode(); tgSetPending(phone, code);
    window.open(tgDeepLink(c.bot, code), '_blank');
    return tgWaitChat(c.token, code).then(async (chat) => { if (!chat) return false; await setTgChat(phone, chat); tgClearPending();
      // chào mừng ngay sau khi khách bấm Start
      tgToCustomer(phone, '✨ Telegram đã kết nối thành công! Chào mừng bạn đến với Coong Cafe\nMột dự án nhỏ với 100% tâm huyết, rất mong nhận được những góp ý từ bạn để tối ưu trải nghiệm mỗi ngày.\n🚀', `${APP_URL}/menu`, 'Đặt hàng ngay nhé!');
      return true;
    });
  },
};

window.dispatchEvent(new Event('coong-api'));
