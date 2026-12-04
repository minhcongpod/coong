// Gieo dữ liệu giả vào trình giả lập Firestore (chỉ chạy được với emulator, không đụng Firebase thật).
// Cách dùng: chạy `npx firebase-tools emulators:start --only auth,firestore` ở một cửa sổ, rồi `npm run seed:emu`.
//   Chủ quán: SĐT 0900000000, PIN 1111  → http://localhost:5173/admin
//   Quán matcha: PIN 8898                 → http://localhost:5173/matcha
//   Khách: SĐT 0911111111, PIN 1111      → http://localhost:5173/
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const PROJECT = 'coong-59ede';
if (!/^(127\.0\.0\.1|localhost):/.test(HOST)) throw new Error('Chỉ gieo dữ liệu vào emulator trên máy');
const B = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

const val = (v) => (typeof v === 'string' ? { stringValue: v }
  : typeof v === 'boolean' ? { booleanValue: v }
  : Number.isInteger(v) ? { integerValue: String(v) }
  : Array.isArray(v) ? { arrayValue: { values: v.map(val) } }
  : { doubleValue: v });
const put = async (path, data) => {
  const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, val(v)]));
  const r = await fetch(`${B}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
};

const ADMIN = '0900000000', KHACH = '0911111111';
await put('meta/setup', { adminPhone: ADMIN, createdAt: new Date().toISOString() });
await put(`users/${ADMIN}`, { name: 'Chủ quán (thử)', role: 'admin' });
await put(`pins/${ADMIN}`, { pin: '1111' });
await put('users/matcha', { name: 'Quán Matcha', role: 'matcha' });
await put('pins/matcha', { pin: '8898' });
await put(`users/${KHACH}`, { name: 'Khách thử', role: 'customer' });
await put(`pins/${KHACH}`, { pin: '1111' });
await put('menu/den', { name: 'Cà phê Đen', price: 20000, cost: 0, upsize: 5000, active: true });
await put('menu/nau', { name: 'Cà phê Nâu', price: 25000, cost: 0, upsize: 5000, active: true });
await put('menu/bac', { name: 'Bạc xỉu', price: 25000, cost: 0, upsize: 5000, active: true });
await put('menu/cacao', { name: 'Cacao', price: 20000, cost: 0, upsize: 5000, active: true, shop: 'matcha' });
await put('meta/shop', { cacaoSeeded: true });
await put(`wallets/${KHACH}`, { balance: 100000 });
console.log('Đã gieo dữ liệu thử vào emulator.');
console.log(`  Chủ quán: ${ADMIN} / PIN 1111  → http://localhost:5173/admin`);
console.log('  Quán matcha: PIN 8898           → http://localhost:5173/matcha');
console.log(`  Khách: ${KHACH} / PIN 1111     → http://localhost:5173/`);
