# Coong Cafe: hướng dẫn cho Claude

App đặt café: app khách (`index.html`, JS thuần, giao diện đã chỉnh từng pixel, ĐỪNG đổi giao diện/hành vi nếu không được yêu cầu) và app admin/đối tác (`admin.html`, React trong `src/admin`). Firebase Hosting + Firestore + Functions. App đang chạy thật với dữ liệu thật.

- Dev: `npm install`, `npm run dev`. Build: `npm run build` (ra `dist/`).
- Test quy tắc Firestore: `npm run test:rules` (cần Java; phải 170/170 ok trước khi sửa `firestore.rules`).
- Deploy: push/merge vào `main` thì `.github/workflows/deploy.yml` tự deploy lên https://coongcafe.web.app. PR có preview riêng (`preview.yml`). Làm việc theo PR, không push thẳng `main`.
- Ảnh `.webp/.png` trong `public/` cố ý để `no-cache`; `/assets/**` cache lâu.
- Đọc `README.md` để biết cách hoạt động, thông báo, Telegram.
- Không có khóa bí mật trong repo; secrets deploy nằm ở GitHub Actions.
- Trả lời người dùng bằng tiếng Việt.
