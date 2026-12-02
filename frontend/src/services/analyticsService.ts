import apiClient from './apiClient';

export interface AmountCount {
  key: string;
  n: number;
  amount_vnd: number;
}

export interface Count {
  key: string;
  n: number;
}

/** Chỉ số danh mục đã gộp (GET /analytics/portfolio): chỉ Trưởng phòng, dưới RLS phạm vi phòng. */
export interface PortfolioAnalytics {
  total: number;
  total_amount_vnd: number;
  median_amount_vnd: number | null;
  by_status: Count[];
  amount_buckets: Count[];
  by_term: Count[];
  by_tier: Count[];
  by_industry: AmountCount[];
  decisions: Count[];
  open_steps: { open: number; overdue: number; paused: number };
  open_flags: Count[];
  /** Bước đang mở theo mã bước: số đang chạy (không tính tạm dừng) và số đã quá hạn. */
  steps_by_code: { key: string; open: number; overdue: number }[];
  /** Quyết định theo ngày ra quyết định (giờ Việt Nam) và loại. */
  daily_decisions: { day: string; key: string; n: number }[];
}

export async function getPortfolioAnalytics(): Promise<PortfolioAnalytics> {
  return (await apiClient.get<PortfolioAnalytics>('/analytics/portfolio')).data;
}
