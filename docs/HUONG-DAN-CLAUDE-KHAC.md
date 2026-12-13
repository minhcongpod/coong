# Dùng tài khoản Claude khác để sửa Coong Cafe

## Cách 1: qua GitHub (nên dùng, giữ được PR, preview, deploy)
1. Đăng nhập Claude bằng tài khoản mới, mở Claude Code (web claude.ai/code hoặc app).
2. Kết nối GitHub: https://claude.ai/connect-github
3. Cài Claude GitHub App cho repo: https://github.com/apps/claude/installations/select_target
   Nếu repo `minhcongpod/coong` thuộc tài khoản của anh, tài khoản mới cần được thêm làm collaborator (Settings > Collaborators) để push nhánh và mở PR.
4. Tạo phiên mới trỏ vào repo `minhcongpod/coong`. File `CLAUDE.md` trong repo là hướng dẫn Claude tự đọc (build, test, quy trình deploy).
5. Nhờ Claude sửa, nó mở PR, có link preview. Anh nói "deploy" thì merge vào `main`, GitHub Actions tự deploy lên https://coongcafe.web.app.

## Lưu ý quan trọng
- Repo không chứa khóa bí mật. Khóa deploy nằm ở GitHub Actions secrets.
- Trước khi sửa `firestore.rules`, chạy `npm run test:rules` (cần Java), phải 170/170 ok.
- Dặn Claude mới: không đổi giao diện đã chỉnh, chỉ sửa đúng yêu cầu.
