import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator } from 'firebase/firestore';

import { firebaseConfig } from './firebaseConfig';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
// Trình duyệt trong app (Zalo, Facebook, Messenger...) và một số mạng/Safari iOS chặn kết nối streaming (WebChannel)
// khiến Firestore báo "client is offline" -> khách thấy "Chưa kết nối được". Tự dò và chuyển sang long-polling khi cần.
export const db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });

// Chạy với trình giả lập: VITE_USE_EMULATOR=1 npm run dev
if (import.meta.env.VITE_USE_EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
