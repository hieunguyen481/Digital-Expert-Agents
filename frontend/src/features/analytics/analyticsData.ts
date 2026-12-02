import type { Count } from '@/services/analyticsService';
import type { BenchmarkRun } from '@/types/dashboard';
import { STATUS_LABEL } from '@/features/my-work/format';

export interface Row {
  key: string;
  label: string;
  value: number;
  /** Dòng chi tiết trong chú giải khi rê chuột. */
  detail?: string;
}

/** Gom 14 trạng thái hồ sơ thành các giai đoạn của quy trình (thứ tự quy trình, không theo số lượng). */
export const STAGES: { key: string; label: string; statuses: string[] }[] = [
  { key: 'intake', label: 'Lập và kiểm tra hồ sơ', statuses: ['DRAFT', 'CHECKING', 'RETURNED_TO_RM'] },
  { key: 'appraisal', label: 'Thẩm định', statuses: ['APPRAISAL', 'APPRAISAL_PENDING_INFO'] },
  { key: 'risk', label: 'Ý kiến rủi ro', statuses: ['RISK_REVIEW', 'RISK_PENDING_INFO', 'RISK_HOLD_FRAUD'] },
  { key: 'approval', label: 'Phê duyệt, Hội đồng', statuses: ['APPROVAL', 'COUNCIL_SESSION'] },
  { key: 'approved', label: 'Đã phê duyệt', statuses: ['APPROVED', 'APPROVED_WITH_CONDITIONS'] },
  { key: 'rejected', label: 'Từ chối', statuses: ['REJECTED'] },
  { key: 'withdrawn', label: 'Đã rút', statuses: ['WITHDRAWN'] },
];

const statusName = (s: string) => (STATUS_LABEL[s] ?? s).replace(' – có ở đợt 2', '');

export function stageRows(byStatus: Count[]): Row[] {
  const n = new Map(byStatus.map((c) => [c.key, c.n]));
  const known = new Set(STAGES.flatMap((s) => s.statuses));
  const rows = STAGES.map((st) => ({
    key: st.key,
    label: st.label,
    value: st.statuses.reduce((a, s) => a + (n.get(s) ?? 0), 0),
    detail: st.statuses.filter((s) => n.get(s)).map((s) => `${statusName(s)}: ${n.get(s)}`).join(' · '),
  }));
  const other = byStatus.filter((c) => !known.has(c.key)).reduce((a, c) => a + c.n, 0);
  return other ? [...rows, { key: 'other', label: 'Khác', value: other }] : rows;
}

export const DECISION_PARTS: { key: string; label: string; tone: 'ok' | 'okSoft' | 'bad' | 'neutral' }[] = [
  { key: 'APPROVED', label: 'Phê duyệt', tone: 'ok' },
  { key: 'APPROVED_WITH_CONDITIONS', label: 'Phê duyệt có điều kiện', tone: 'okSoft' },
  { key: 'REJECTED', label: 'Từ chối', tone: 'bad' },
  { key: 'RETURN_FOR_SUPPLEMENT', label: 'Trả lại bổ sung', tone: 'neutral' },
];

/** Tỷ lệ duyệt trên các quyết định cuối (duyệt, duyệt có điều kiện, từ chối); "trả lại bổ sung" chưa phải quyết định cuối. */
export function approvalRate(decisions: Count[]): { rate: number | null; approved: number; final: number } {
  const n = (k: string) => decisions.find((d) => d.key === k)?.n ?? 0;
  const approved = n('APPROVED') + n('APPROVED_WITH_CONDITIONS');
  const final = approved + n('REJECTED');
  return { rate: final ? approved / final : null, approved, final };
}

/** Tên ngành theo mã VSIC 2018 (cấp 4) cho các mã có trong dữ liệu mẫu; mã khác hiện nguyên mã. */
export const VSIC: Record<string, string> = {
  '1702': 'Sản xuất giấy nhăn, bìa nhăn, bao bì từ giấy và bìa',
  '2599': 'Sản xuất sản phẩm khác bằng kim loại chưa được phân vào đâu',
  '5224': 'Bốc xếp hàng hóa',
  '2592': 'Gia công cơ khí; xử lý và tráng phủ kim loại',
  '4620': 'Bán buôn nông, lâm sản nguyên liệu (trừ gỗ, tre, nứa) và động vật sống',
};

export function industryRows(byIndustry: Count[], top = 3): Row[] {
  const sorted = [...byIndustry].sort((a, b) => b.n - a.n);
  const head = sorted.slice(0, top).map((c) => ({
    key: c.key,
    label: c.key ? `${c.key} · ${VSIC[c.key] ?? 'Ngành khác'}` : 'Chưa ghi ngành',
    value: c.n,
  }));
  const rest = sorted.slice(top);
  const restN = rest.reduce((a, c) => a + c.n, 0);
  return restN
    ? [...head, { key: 'rest', label: `${rest.length} ngành khác`, value: restN, detail: rest.map((c) => `${c.key || 'chưa ghi'}: ${c.n}`).join(' · ') }]
    : head;
}

export function tierRows(byTier: Count[]): Row[] {
  const label = (k: string) => (k ? `Cấp ${k}` : 'Chưa xác định cấp');
  return [...byTier]
    .sort((a, b) => (a.key || '9').localeCompare(b.key || '9'))
    .map((c) => ({ key: c.key || 'none', label: label(c.key), value: c.n, detail: c.key ? undefined : 'Hồ sơ chưa tới bước xác định cấp phê duyệt' }));
}

export function termRows(byTerm: Count[]): Row[] {
  return byTerm.map((c) => ({ key: c.key, label: `${c.key} tháng`, value: c.n }));
}

/* ---------- Benchmark ---------- */

export interface RunPoint {
  key: string;
  label: string;
  date: string;
  single: number | null;
  multi: number | null;
}

const recall = (run: BenchmarkRun, mode: 'single' | 'multi') => run.summary[mode]?.finding_recall?.mean ?? null;

/** Bốn lượt đo đã đăng ký (L1–L4) theo thứ tự đo. */
export function runPoints(runs: BenchmarkRun[]): RunPoint[] {
  return [...runs]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((r, i) => ({ key: r.run_id, label: `L${i + 1}`, date: r.created_at, single: recall(r, 'single'), multi: recall(r, 'multi') }));
}

export function caseRows(run: BenchmarkRun): RunPoint[] {
  return Object.keys(run.per_case)
    .sort((x, y) => x.localeCompare(y, undefined, { numeric: true }))
    .map((id) => ({
      key: id,
      label: id,
      date: run.created_at,
      single: run.per_case[id]?.single?.finding_recall?.mean ?? null,
      multi: run.per_case[id]?.multi?.finding_recall?.mean ?? null,
    }));
}

export interface MetricPair {
  key: string;
  label: string;
  single: number | null;
  multi: number | null;
  /** true: số lớn hơn là tốt hơn. */
  higherIsBetter: boolean;
  format: 'pct' | 'sec' | 'usd' | 'count';
  note?: string;
}

export function metricPairs(run: BenchmarkRun): MetricPair[] {
  const m = (mode: 'single' | 'multi', k: keyof NonNullable<BenchmarkRun['summary']['single']>) => {
    const v = run.summary[mode]?.[k];
    return v && typeof v === 'object' && 'mean' in v ? v.mean : null;
  };
  const runs = (mode: 'single' | 'multi') => run.summary[mode]?.runs ?? 0;
  const gate = (mode: 'single' | 'multi') => {
    const g = m(mode, 'gate_ok');
    return g == null ? null : Math.round(g * runs(mode));
  };
  return [
    { key: 'recall', label: 'Độ phủ phát hiện', single: m('single', 'finding_recall'), multi: m('multi', 'finding_recall'), higherIsBetter: true, format: 'pct' },
    { key: 'gate', label: `Chọn đúng hướng xử lý (trên ${runs('multi') || 30} lượt)`, single: gate('single'), multi: gate('multi'), higherIsBetter: true, format: 'count', note: 'Đội agent có cổng quyết định tất định; mô hình đơn lẻ không có.' },
    { key: 'citation', label: 'Độ phủ trích nguồn', single: m('single', 'citation_recall'), multi: m('multi', 'citation_recall'), higherIsBetter: true, format: 'pct' },
    { key: 'false', label: 'Phát hiện sai mỗi lượt', single: m('single', 'false_findings'), multi: m('multi', 'false_findings'), higherIsBetter: false, format: 'count' },
    { key: 'latency', label: 'Độ trễ mỗi lượt', single: m('single', 'latency_s'), multi: m('multi', 'latency_s'), higherIsBetter: false, format: 'sec' },
    { key: 'cost', label: 'Chi phí mô hình mỗi lượt', single: m('single', 'cost_usd'), multi: m('multi', 'cost_usd'), higherIsBetter: false, format: 'usd' },
  ];
}

/* ---------- Chuỗi theo ngày ---------- */

export const stageOf = (status: string): string => STAGES.find((s) => s.statuses.includes(status))?.key ?? 'other';

export interface DayRow { day: string; values: Record<string, number>; total: number }

/** Ma trận ngày × nhóm, điền đủ các ngày trống ở giữa (cột rỗng) để trục thời gian đúng tỷ lệ. */
export function dailyMatrix(rows: { day: string; key: string; n: number }[], group: (key: string) => string = (k) => k): DayRow[] {
  if (!rows.length) return [];
  const byDay = new Map<string, Record<string, number>>();
  for (const r of rows) {
    const v = byDay.get(r.day) ?? {};
    const g = group(r.key);
    v[g] = (v[g] ?? 0) + r.n;
    byDay.set(r.day, v);
  }
  const days = [...byDay.keys()].sort();
  const out: DayRow[] = [];
  const end = new Date(`${days[days.length - 1]}T00:00:00Z`);
  for (let d = new Date(`${days[0]}T00:00:00Z`); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    const values = byDay.get(key) ?? {};
    out.push({ day: key, values, total: Object.values(values).reduce((a, b) => a + b, 0) });
  }
  return out;
}

/** Trạng thái hiện tại gom theo giai đoạn, dùng cho treemap (giai đoạn → trạng thái). */
export function statusTree(byStatus: Count[]): { key: string; label: string; value: number; children: Row[] }[] {
  return STAGES.map((st) => {
    const children = st.statuses
      .map((s) => ({ key: s, label: statusName(s), value: byStatus.find((c) => c.key === s)?.n ?? 0 }))
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value);
    return { key: st.key, label: st.label, value: children.reduce((a, c) => a + c.value, 0), children };
  }).filter((g) => g.value > 0);
}
