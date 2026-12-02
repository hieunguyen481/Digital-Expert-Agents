import apiClient from './apiClient';

export interface DayCount {
  day: string;
  key: string;
  n: number;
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
  by_industry: Count[];
  decisions: Count[];
  open_steps: { open: number; overdue: number; paused: number };
  open_flags: Count[];
  /** Hồ sơ theo ngày tạo (giờ Việt Nam) và trạng thái hiện tại. */
  daily_created: DayCount[];
  /** Quyết định theo ngày ra quyết định và loại quyết định. */
  daily_decisions: DayCount[];
}

export async function getPortfolioAnalytics(): Promise<PortfolioAnalytics> {
  return (await apiClient.get<PortfolioAnalytics>('/analytics/portfolio')).data;
}
