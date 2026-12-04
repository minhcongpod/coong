import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Hai trang: index.html là app khách (giao diện Coong), admin.html là app React
// cho chủ quán (/admin) và trang quản lý cũ (/quanly)
// Mỗi lần build có một mã riêng gắn vào index.html để app tự biết khi có bản mới
const buildId = () => ({
  name: 'build-id',
  apply: 'build', // chạy thử (npm run dev) giữ __BUILD__ để app không tự tải lại liên tục
  transformIndexHtml: (html) => html.replace('__BUILD__', String(Date.now())),
});

// Chạy thử trên máy (npm run dev): /admin, /quanly, /matcha mở admin.html như rewrite của Firebase Hosting
const devRoutes = () => ({
  name: 'dev-routes',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (/^\/(admin|quanly|matcha)(\/|\?|$)/.test(req.url)) req.url = '/admin.html';
      next();
    });
  },
});

export default defineConfig({
  plugins: [react(), buildId(), devRoutes()],
  build: {
    rollupOptions: {
      input: { main: 'index.html', admin: 'admin.html' },
    },
  },
});
