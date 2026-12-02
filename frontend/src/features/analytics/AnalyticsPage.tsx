import { useQueries, useQuery } from '@tanstack/react-query';
import { Skeleton } from 'antd';
import type { ReactNode } from 'react';
import { RequireRole } from '@/auth/RequireRole';
import { StateBlock } from '@/components/ui';
import { PageHead } from '@/features/shell/PageHead';
import { BLIND_RUNS } from '@/features/dashboard/blindRuns';
import { toolLabel } from '@/features/dashboard/agentTrace';
import { getAgentCaseStats, type AgentCaseStats } from '@/services/agentCaseService';
import { getPortfolioAnalytics, type PortfolioAnalytics } from '@/services/analyticsService';
import { getBenchmarkRun } from '@/services/benchmarkService';
import { fmtDec, fmtInt, fmtPct, fmtSec } from '@/utils/format';
import type { BenchmarkRun } from '@/types/dashboard';
import { DECISION_PARTS, VSIC, approvalRate, caseRows, metricPairs, pipeline, topShare } from './analyticsData';
import { DotRows, Kpi, PairLegend, Pipeline, StackBar } from './charts';
import styles from './analytics.module.css';

/*
 * Phân tích (chỉ Trưởng phòng): trang ngắn trả lời bốn câu hỏi, mỗi câu một câu trả lời bằng chữ, vài số lớn và tối đa một
 * biểu đồ. Chi tiết (từng lượt đo, từng công cụ, dấu vết) nằm ở trang Đội agent. Số lấy trực tiếp từ DB khi mở trang.
 */

const OK = '#2E9B5E';
const BAD = '#E0663A';
const MUTED = '#B9C3C8';

export default function AnalyticsPage() {
  const portfolio = useQuery({ queryKey: ['analytics', 'portfolio'], queryFn: getPortfolioAnalytics, staleTime: 60_000 });
  const stats = useQuery({ queryKey: ['agent-case-stats'], queryFn: getAgentCaseStats, staleTime: 60_000 });
  return (
    <RequireRole allow={['truongphong']} pageName="Phân tích">
      <div className={styles.page}>
        <PageHead title="Phân tích" facts={['Hồ sơ của phòng, kết quả benchmark và vận hành đội agent', 'Số lấy trực tiếp từ cơ sở dữ liệu khi mở trang']} />
        <div className={styles.content}>
          {portfolio.isLoading ? <Loading /> : portfolio.isError || !portfolio.data
            ? <StateBlock kind="error" title="Không tải được số liệu hồ sơ" description="Thử tải lại trang." />
            : <><Bottleneck d={portfolio.data} /><Outcomes d={portfolio.data} /></>}
          <Benchmark />
          {stats.isLoading ? <Loading /> : stats.isError || !stats.data
            ? <StateBlock kind="error" title="Không tải được số liệu đội agent" description="Dịch vụ đội agent có thể đang khởi động; thử tải lại sau." />
            : <Ops s={stats.data} />}
        </div>
      </div>
    </RequireRole>
  );
}

const Loading = () => <div className={styles.loading}><Skeleton active paragraph={{ rows: 5 }} /></div>;

function Question({ n, q, answer, aside, children }: { n: number; q: string; answer: ReactNode; aside?: ReactNode; children?: ReactNode }) {
  const id = `q${n}`;
  return (
    <section className={styles.q} aria-labelledby={id}>
      <header className={styles.qHead}>
        <span className={styles.qNo}>{n}</span>
        <div>
          <h2 id={id}>{q}</h2>
          <p className={styles.answer}>{answer}</p>
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

/* 1. Hồ sơ đang tắc ở đâu? */
function Bottleneck({ d }: { d: PortfolioAnalytics }) {
  const pipe = pipeline(d.by_status, d.steps_by_code);
  const biggest = [...pipe.steps].sort((a, b) => b.value - a.value)[0];
  const inFlight = pipe.steps.reduce((a, s) => a + s.value, 0);
  return (
    <Question n={1} q="Hồ sơ đang tắc ở đâu?"
      answer={<><b>{biggest.label}</b> đang giữ nhiều hồ sơ nhất: {fmtInt(biggest.value)} trên {fmtInt(inFlight)} hồ sơ chưa có kết quả. {d.open_steps.overdue ? <><b className={styles.bad}>{d.open_steps.overdue}/{d.open_steps.open}</b> bước đang mở đã quá hạn.</> : 'Không có bước đang mở nào quá hạn.'}</>}>
      <Pipeline steps={pipe.steps} ends={pipe.ends.map((e) => ({ ...e, color: e.key === 'approved' ? OK : e.key === 'rejected' ? BAD : MUTED }))} />
    </Question>
  );
}

/* 2. Kết quả và rủi ro của danh mục? */
const DECISION_ORDER: { key: string; color: string }[] = [
  { key: 'APPROVED', color: OK }, { key: 'APPROVED_WITH_CONDITIONS', color: '#7DBF97' },
  { key: 'RETURN_FOR_SUPPLEMENT', color: MUTED }, { key: 'REJECTED', color: BAD },
];

function Outcomes({ d }: { d: PortfolioAnalytics }) {
  const ar = approvalRate(d.decisions);
  const top = topShare(d.by_industry, 'n');
  const topAmount = topShare(d.by_industry, 'amount');
  return (
    <Question n={2} q="Kết quả và rủi ro của danh mục?"
      answer={<>Tỷ lệ phê duyệt <b>{ar.rate == null ? '–' : fmtPct(ar.rate)}</b> ({ar.approved}/{ar.final} quyết định cuối; trả lại bổ sung chưa tính). Danh mục tập trung vào một ngành.</>}>
      <StackBar
        data={DECISION_ORDER.map((o) => ({ key: o.key, label: DECISION_PARTS.find((p) => p.key === o.key)!.label, value: d.decisions.find((x) => x.key === o.key)?.n ?? 0, color: o.color }))}
        unit="quyết định" ariaLabel="Tỷ trọng các loại quyết định tín dụng"
      />
      {top && (
        <div className={styles.note}>
          <b className={styles.noteValue}>{fmtPct(top.share)}</b>
          <p>
            số hồ sơ{topAmount && topAmount.key === top.key ? ` (${fmtPct(topAmount.share)} số tiền đề nghị)` : ''} thuộc ngành <b>{VSIC[top.key] ?? `mã ${top.key}`}</b>.
            Chính sách CS-TD-SME/2025 §5.2 giới hạn tỷ trọng một ngành theo hạn mức do Rủi ro cấu hình; hệ thống chưa có giá trị hạn mức nên chỉ hiện tỷ trọng.
          </p>
        </div>
      )}
    </Question>
  );
}

/* 3. Đội agent có tốt hơn mô hình đơn lẻ không? */
const RUN_IDS = Object.keys(BLIND_RUNS);

function Benchmark() {
  const qs = useQueries({ queries: RUN_IDS.map((id) => ({ queryKey: ['benchmark-run', id], queryFn: () => getBenchmarkRun(id), staleTime: 300_000 })) });
  if (qs.some((q) => q.isLoading)) return <Loading />;
  const runs = qs.map((q) => q.data?.run).filter((r): r is BenchmarkRun => !!r);
  const l4 = runs.length ? [...runs].sort((a, b) => a.created_at.localeCompare(b.created_at))[runs.length - 1] : null;
  if (!l4) return <StateBlock kind="empty" title="Chưa có lượt benchmark đã lưu" description="Kết quả sẽ hiện khi có lượt đo được nạp vào hệ thống." />;
  const pairs = metricPairs(l4);
  const get = (k: string) => pairs.find((p) => p.key === k);
  const recall = get('recall');
  const gate = get('gate');
  const cost = get('cost');
  const runsN = l4.summary.multi?.runs ?? 30;
  const cases = caseRows(l4);
  const worse = cases.filter((c) => c.multi != null && c.single != null && c.multi < c.single).map((c) => c.key);
  const costUp = cost?.multi != null && cost.single ? ((cost.multi - cost.single) / cost.single) * 100 : null;
  const big = (v: number | null | undefined, f: (x: number) => string) => (v == null ? '–' : f(v));

  return (
    <Question n={3} q="Đội agent có tốt hơn mô hình đơn lẻ không?"
      answer={<>Có, về chất lượng; đổi lại chi phí cao hơn. Lượt đo chính, 10 hồ sơ mẫu, mỗi ca 3 lần, cùng mô hình chuyên gia và công cụ. {worse.length ? <>Đội agent thấp hơn ở {worse.join(', ')} và vẫn được báo cáo.</> : null}</>}
      aside={<PairLegend />}>
      <dl className={styles.duel}>
        <div>
          <dt>Độ phủ phát hiện</dt>
          <dd><b className={styles.inkMulti}>{big(recall?.multi, fmtPct)}</b><span className={styles.inkSingle}>{big(recall?.single, fmtPct)}</span></dd>
        </div>
        <div>
          <dt>Chọn đúng hướng xử lý</dt>
          <dd><b className={styles.inkMulti}>{big(gate?.multi, (v) => `${fmtInt(v)}/${runsN}`)}</b><span className={styles.inkSingle}>{big(gate?.single, (v) => `${fmtInt(v)}/${runsN}`)}</span></dd>
          <dd className={styles.duelNote}>phần lớn nhờ cổng quyết định tất định</dd>
        </div>
        <div>
          <dt>Chi phí mô hình mỗi lượt</dt>
          <dd><b className={styles.inkMulti}>{big(cost?.multi, (v) => `${fmtDec(v, 5)} USD`)}</b><span className={styles.inkSingle}>{big(cost?.single, (v) => `${fmtDec(v, 5)} USD`)}</span></dd>
          {costUp != null && <dd className={styles.duelNote}>đội agent cao hơn {fmtDec(costUp, 1)}%</dd>}
        </div>
      </dl>
      <DotRows rows={cases} ariaLabel="Độ phủ phát hiện theo từng hồ sơ mẫu" />
    </Question>
  );
}

/* 4. Đội agent vận hành ổn không? */
function Ops({ s }: { s: AgentCaseStats }) {
  const failed = s.tools.filter((t) => t.failed > 0).sort((a, b) => b.failed - a.failed);
  const failedN = failed.reduce((a, t) => a + t.failed, 0);
  const rate = failedN / Math.max(1, s.tool_calls);
  return (
    <Question n={4} q="Đội agent vận hành ổn không?"
      answer={failedN
        ? <>Ổn định: lỗi công cụ chiếm <b>{fmtPct(rate, 2)}</b> số lần gọi và tập trung ở {failed.length === 1 ? 'một công cụ' : `${failed.length} công cụ`}: {failed.map((t) => `${toolLabel(t.tool)} (${fmtInt(t.failed)} lỗi)`).join(', ')}.</>
        : <>Ổn định: chưa có lần gọi công cụ nào lỗi.</>}>
      <dl className={styles.kpis}>
        <Kpi label="Lượt phân tích" value={fmtInt(s.cases)} />
        <Kpi label="Thời gian trung bình" value={s.avg_seconds == null ? '–' : fmtSec(s.avg_seconds)} note="tới khi có kết luận" />
        <Kpi label="Chi phí mô hình" value={s.cost_usd == null ? '–' : <>{fmtDec(s.cost_usd, 2)}<small> USD</small></>} note="cộng dồn mọi lượt" />
        <Kpi label="Lỗi khi gọi công cụ" value={fmtPct(rate, 2)} note={`${fmtInt(failedN)} / ${fmtInt(s.tool_calls)} lần gọi`} />
      </dl>
      <p className={styles.footnote}>Chi tiết từng lượt chạy, từng công cụ và dấu vết: trang Đội agent.</p>
    </Question>
  );
}
