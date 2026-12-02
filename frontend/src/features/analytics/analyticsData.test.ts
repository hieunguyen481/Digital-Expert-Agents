import { describe, expect, it } from 'vitest';
import { approvalRate, caseRows, industryRows, metricPairs, pipeline, runPoints, stageRows, tierRows, topShare } from './analyticsData';
import type { BenchmarkRun } from '@/types/dashboard';

describe('analyticsData', () => {
  it('gom trạng thái thành giai đoạn theo thứ tự quy trình, không mất hồ sơ', () => {
    const rows = stageRows([
      { key: 'APPRAISAL', n: 239 }, { key: 'APPRAISAL_PENDING_INFO', n: 21 }, { key: 'CHECKING', n: 62 },
      { key: 'APPROVED', n: 60 }, { key: 'APPROVED_WITH_CONDITIONS', n: 52 }, { key: 'WEIRD', n: 3 },
    ]);
    expect(rows.map((r) => r.key)).toEqual(['intake', 'appraisal', 'risk', 'approval', 'approved', 'rejected', 'withdrawn', 'other']);
    expect(rows.find((r) => r.key === 'appraisal')?.value).toBe(260);
    expect(rows.reduce((a, r) => a + r.value, 0)).toBe(437);
    expect(rows.find((r) => r.key === 'appraisal')?.detail).toContain('Đang thẩm định: 239');
  });

  it('tỷ lệ duyệt chỉ tính trên quyết định cuối, bỏ "trả lại bổ sung"', () => {
    const r = approvalRate([
      { key: 'APPROVED', n: 59 }, { key: 'APPROVED_WITH_CONDITIONS', n: 52 }, { key: 'REJECTED', n: 46 }, { key: 'RETURN_FOR_SUPPLEMENT', n: 70 },
    ]);
    expect(r).toEqual({ rate: 111 / 157, approved: 111, final: 157 });
    expect(approvalRate([]).rate).toBeNull();
  });

  it('ngành: 3 ngành đầu có tên VSIC, phần còn lại gộp', () => {
    const rows = industryRows([{ key: '2599', n: 47 }, { key: '1702', n: 549 }, { key: '5224', n: 38 }, { key: '4620', n: 2 }, { key: '', n: 1 }]);
    expect(rows[0].label).toBe('1702 · Sản xuất giấy nhăn, bìa nhăn, bao bì từ giấy và bìa');
    expect(rows[3]).toMatchObject({ key: 'rest', label: '2 ngành khác', value: 3 });
  });

  it('cấp phê duyệt: cấp 1–3 trước, chưa xác định cuối', () => {
    expect(tierRows([{ key: '', n: 326 }, { key: '2', n: 83 }, { key: '1', n: 211 }]).map((r) => r.label))
      .toEqual(['Cấp 1', 'Cấp 2', 'Chưa xác định cấp']);
  });

  const run = (id: string, at: string, s: number, m: number): BenchmarkRun => ({
    run_id: id, created_at: at, label: '', cases_version: 'v8', grader_version: 'v3', regrade_of: null, llm_mode: 'real',
    planner_model: '', specialist_model: '', git_commit: '', runs_per_case: 3, total_cost_usd: null,
    summary: {
      single: { runs: 30, errors: 0, finding_recall: { mean: s, sd: 0 }, gate_ok: { mean: 0.6, sd: 0 } } as never,
      multi: { runs: 30, errors: 0, finding_recall: { mean: m, sd: 0 }, gate_ok: { mean: 1, sd: 0 } } as never,
    },
    per_case: { J10: { single: { finding_recall: { mean: 0.4 } } as never, multi: { finding_recall: { mean: 0.8 } } as never }, J2: {} },
  });

  it('lượt đo đánh số L1… theo thời gian, ca sắp theo số', () => {
    const pts = runPoints([run('b', '2026-11-14', 0.528, 0.715), run('a', '2026-11-12', 0.52, 0.707)]);
    expect(pts.map((p) => [p.label, p.single, p.multi])).toEqual([['L1', 0.52, 0.707], ['L2', 0.528, 0.715]]);
    expect(caseRows(run('a', 'x', 0, 0)).map((c) => c.key)).toEqual(['J2', 'J10']);
  });

  it('đúng hướng đổi từ tỷ lệ sang số lượt', () => {
    const gate = metricPairs(run('a', 'x', 0.5, 0.7)).find((p) => p.key === 'gate');
    expect(gate).toMatchObject({ single: 18, multi: 30 });
  });

  it('quy trình: 4 bước đúng thứ tự, gộp tải SLA theo mã bước, 3 kết quả cuối', () => {
    const p = pipeline(
      [{ key: 'APPRAISAL', n: 239 }, { key: 'APPRAISAL_PENDING_INFO', n: 21 }, { key: 'CHECKING', n: 62 }, { key: 'APPROVED', n: 60 }, { key: 'WITHDRAWN', n: 47 }],
      [{ key: 'APPRAISAL', open: 4, overdue: 3 }, { key: 'PENDING_INFO', open: 1, overdue: 1 }, { key: 'CHECKING', open: 5, overdue: 5 }],
    );
    expect(p.steps.map((s) => s.key)).toEqual(['intake', 'appraisal', 'risk', 'approval']);
    expect(p.steps[1]).toMatchObject({ value: 260, open: 5, overdue: 4 });
    expect(p.steps[2]).toMatchObject({ value: 0, open: 0, overdue: 0 });
    expect(p.ends.map((e) => [e.key, e.value])).toEqual([['approved', 60], ['rejected', 0], ['withdrawn', 47]]);
  });

  it('tập trung ngành theo số hồ sơ hoặc số tiền', () => {
    const rows = [{ key: '1702', n: 549, amount_vnd: 1e12 }, { key: '2599', n: 47, amount_vnd: 3e12 }];
    expect(topShare(rows, 'n')).toEqual({ key: '1702', share: 549 / 596 });
    expect(topShare(rows, 'amount')).toEqual({ key: '2599', share: 0.75 });
    expect(topShare([], 'n')).toBeNull();
  });
});
