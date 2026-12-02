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

/* ---------- Thanh quy trình ---------- */

/** Mã bước (credit.case_step) thuộc giai đoạn nào. */
export const STEP_STAGE: Record<string, string> = {
  RM_DRAFT: 'intake', CHECKING: 'intake', RM_REWORK: 'intake',
  APPRAISAL: 'appraisal', PENDING_INFO: 'appraisal',
  RISK_REVIEW: 'risk', RISK_PENDING_INFO: 'risk', FRAUD_HOLD: 'risk',
  APPROVAL: 'approval', COUNCIL_SESSION: 'approval',
};
const PROCESS = ['intake', 'appraisal', 'risk', 'approval'];
const ENDS = ['approved', 'rejected', 'withdrawn'];

export interface PipelineData {
  steps: { key: string; label: string; value: number; parts: { label: string; value: number }[]; open: number; overdue: number }[];
  ends: { key: string; label: string; value: number }[];
}

/** Bốn giai đoạn đang xử lý (đúng thứ tự quy trình) kèm tải SLA, và ba kết quả cuối. */
export function pipeline(byStatus: Count[], steps: { key: string; open: number; overdue: number }[]): PipelineData {
  const n = (s: string) => byStatus.find((c) => c.key === s)?.n ?? 0;
  const st = (k: string) => STAGES.find((x) => x.key === k)!;
  return {
    steps: PROCESS.map((k) => {
      const load = steps.filter((x) => STEP_STAGE[x.key] === k);
      return {
        key: k,
        label: st(k).label,
        value: st(k).statuses.reduce((a, s) => a + n(s), 0),
        parts: st(k).statuses.map((s) => ({ label: statusName(s), value: n(s) })),
        open: load.reduce((a, x) => a + x.open, 0),
        overdue: load.reduce((a, x) => a + x.overdue, 0),
      };
    }),
    ends: ENDS.map((k) => ({ key: k, label: st(k).label, value: st(k).statuses.reduce((a, s) => a + n(s), 0) })),
  };
}

/** Tỷ trọng ngành lớn nhất theo số hồ sơ hoặc số tiền đề nghị. */
export function topShare(rows: { key: string; n: number; amount_vnd: number }[], by: 'n' | 'amount'): { key: string; share: number } | null {
  const v = (r: { n: number; amount_vnd: number }) => (by === 'n' ? r.n : r.amount_vnd);
  const total = rows.reduce((a, r) => a + v(r), 0);
  const top = [...rows].sort((a, b) => v(b) - v(a))[0];
  return top && total ? { key: top.key, share: v(top) / total } : null;
}

/** Quyết định theo ngày: được duyệt (gồm có điều kiện) và từ chối; chỉ các ngày có quyết định, không điền ngày trống. */
export function decisionsByDay(rows: { day: string; key: string; n: number }[]): { day: string; approved: number; rejected: number }[] {
  const m = new Map<string, { day: string; approved: number; rejected: number }>();
  for (const r of rows) {
    const v = m.get(r.day) ?? { day: r.day, approved: 0, rejected: 0 };
    if (r.key === 'APPROVED' || r.key === 'APPROVED_WITH_CONDITIONS') v.approved += r.n;
    else if (r.key === 'REJECTED') v.rejected += r.n;
    m.set(r.day, v);
  }
  return [...m.values()].sort((a, b) => a.day.localeCompare(b.day));
}
