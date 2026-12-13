import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Hai trang: index.html là app khách (giao diện Coong), admin.html là app React
// cho chủ quán (/admin) và trang quản lý cũ (/quanly)
// Mỗi lần build có một mã riêng gắn vào index.html để app tự biết khi có bản mới
const buildId = () => ({
  name: 'build-id',
  transformIndexHtml: (html) => html.replace('__BUILD__', String(Date.now())),
});

// Ảnh, nhạc trong public/ được nhân bản sang /v/{mã nội dung}/tên và mọi chỗ gọi trong html/js/css đổi sang đường dẫn đó.
// firebase.json cho /v/** được nhớ 1 năm: mở lại app không phải hỏi lại máy chủ từng ảnh; đổi ảnh thì mã đổi nên máy tải bản mới.
// Đường dẫn ghép lúc chạy (/${id}.webp) đi qua hàm pub() đọc bảng window.__V gắn vào đầu trang.
// File gốc /tên vẫn giữ (manifest, icon và bản cũ còn mở dùng), vẫn không nhớ như trước.
const VERSIONED = /\.(webp|svg|mp3)$/;
const assetVersions = () => {
  let map = {};
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const swap = (text) => Object.entries(map).reduce(
    (t, [n, v]) => t.replace(new RegExp(`(^|[("'\`=\\s])/${esc(n)}(?=[)"'\`?#\\s]|$)`, 'g'), `$1${v}`), text);
  return {
    name: 'asset-versions',
    apply: 'build',
    enforce: 'pre',
    buildStart() {
      map = {};
      const dir = fileURLToPath(new URL('./public/', import.meta.url));
      for (const n of readdirSync(dir).filter((f) => VERSIONED.test(f))) {
        const src = readFileSync(dir + n);
        const v = `/v/${createHash('sha256').update(src).digest('hex').slice(0, 10)}/${n}`;
        map[n] = v;
        this.emitFile({ type: 'asset', fileName: v.slice(1), source: src });
      }
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html) => swap(html).replace('<head>', `<head>\n<script>window.__V=${JSON.stringify(map)}</script>`),
    },
    // đổi ngay ở mã nguồn (trước khi build tính mã tên file), để file js/css đổi tên khi ảnh đổi
    transform(code, id) {
      const f = id.split('?')[0];
      if (f.includes('/node_modules/') || !(/\.(css|jsx?)$/.test(f) || /[?&](inline-css|lang\.css)/.test(id))) return null;
      const out = swap(code);
      return out === code ? null : { code: out, map: null };
    },
  };
};

export default defineConfig({
  plugins: [react(), buildId(), assetVersions()],
  // re2js chỉ dùng cho Firestore Pipelines (app không dùng): thay bằng bản rỗng cho nhẹ
  resolve: { alias: [{ find: /^re2js$/, replacement: fileURLToPath(new URL('./src/re2js-stub.js', import.meta.url)) }] },
  build: {
    rollupOptions: {
      input: { main: 'index.html', admin: 'admin.html' },
    },
  },
});
