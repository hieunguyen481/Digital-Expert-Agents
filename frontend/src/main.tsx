import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import { initializeAuthentication } from './auth/keycloak';

import './styles/fonts.css';
import './styles/tokens.css';
import './styles/reset.css';
import './styles/global.css';
import './styles/accessibility.css';

// Tab mở từ trước một lần dựng lại vẫn giữ tên tệp chunk cũ (đã bị thay): tải lại trang một lần để lấy bản mới
// thay vì hiện "Failed to fetch dynamically imported module". Chặn vòng lặp: tối đa một lần mỗi 30 giây.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'bank-ai-chunk-reload-at';
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(key) ?? 0);
  } catch {
    /* storage bị chặn: vẫn thử tải lại */
  }
  if (Date.now() - last < 30_000) return;
  try {
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    /* bỏ qua */
  }
  event.preventDefault();
  window.location.reload();
});

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Không tìm thấy phần tử #root trong index.html');
}

async function bootstrap(): Promise<void> {
  await initializeAuthentication();
  createRoot(rootElement as HTMLElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap().catch(() => {
  createRoot(rootElement).render(
    <div role="alert" style={{ padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      Không thể khởi tạo phiên đăng nhập. Vui lòng kiểm tra Keycloak và tải lại trang.
    </div>,
  );
});
