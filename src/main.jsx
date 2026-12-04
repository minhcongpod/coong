import React from 'react';
import ReactDOM from 'react-dom/client';
import AdminApp from './admin/AdminApp.jsx';

// /matcha: admin riêng của quán matcha (cùng trang admin.html, vào bằng PIN riêng)
const matcha = window.location.pathname.startsWith('/matcha');

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AdminApp matcha={matcha} />
  </React.StrictMode>
);
