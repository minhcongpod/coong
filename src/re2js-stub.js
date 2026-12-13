// Firestore 12 kèm thư viện regex re2js (~250 KB) chỉ để chạy các hàm regex/like của Pipelines trên máy.
// App không dùng Pipelines nên thay bằng bản rỗng: nếu lỡ bị gọi, Firestore bắt lỗi và trả kết quả lỗi, không làm hỏng app.
export const RE2JS = {
  compile() { throw new Error('re2js không có trong bản build này'); },
};
