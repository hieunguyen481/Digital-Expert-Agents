import { QueryClientProvider } from '@tanstack/react-query';
import { App as AntdApp, ConfigProvider } from 'antd';
import { useEffect, useState } from 'react';
import viVN from 'antd/locale/vi_VN';
import { RouterProvider } from 'react-router-dom';
import { queryClient } from './queryClient';
import { router } from './routes';
import { appTheme } from '@/theme';

/**
 * Tích hợp toàn bộ provider ở MỘT nơi duy nhất:
 * - QueryClientProvider : server state
 * - ConfigProvider      : theme Sổ Tín Dụng + locale tiếng Việt
 * - AntdApp             : context cho message / notification / modal
 * - RouterProvider      : routing
 */
export function AppProviders() {
  // Máy bật "giảm chuyển động": tắt hẳn hiệu ứng của antd. Nếu để CSS chung ép thời lượng hiệu ứng về 0,01 ms,
  // hiệu ứng mở/đóng của dropdown không kết thúc đúng lúc và ô chọn hiện/ẩn ngược (lỗi đã gặp 03/12/2026).
  const reducedMotion = usePrefersReducedMotion();
  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={reducedMotion ? { ...appTheme, token: { ...appTheme.token, motion: false } } : appTheme} locale={viVN} modal={{ closable: { 'aria-label': 'Đóng' } }} drawer={{ closable: { 'aria-label': 'Đóng' } }}>
        <AntdApp
          notification={{ placement: 'topRight', duration: 4 }}
          message={{ duration: 2.5, maxCount: 3 }}
        >
          <RouterProvider router={router} />
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  );
}

function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}
