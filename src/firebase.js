import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';

import { firebaseConfig } from './firebaseConfig';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
// Trình duyệt trong app (Zalo, Facebook, Messenger...) và một số mạng/Safari iOS chặn kết nối streaming (WebChannel)
// khiến Firestore báo "client is offline" -> khách thấy "Chưa kết nối được". Tự dò và chuyển sang long-polling khi cần.
// Nhớ dữ liệu trên máy (IndexedDB): mở lại app thấy ngay menu, đơn, ví lần trước rồi mới cập nhật phần mới từ máy chủ.
// Trình duyệt không cho dùng IndexedDB thì Firestore tự quay về bộ nhớ tạm như trước.
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

// Chạy với trình giả lập: VITE_USE_EMULATOR=1 npm run dev
if (import.meta.env.VITE_USE_EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
