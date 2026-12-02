import { useQueries, useQuery } from '@tanstack/react-query';
import { Skeleton } from 'antd';
import type { ReactNode } from 'react';
import { RequireRole } from '@/auth/RequireRole';
import { StateBlock } from '@/components/ui';
import { PageHead } from '@/features/shell/PageHead';
import { BLIND_RUNS } from '@/features/dashboard/blindRuns';
import { agentName, stateLabel, toolLabel } from '@/features/dashboard/agentTrace';
import { getAgentCaseStats, type AgentCaseStats } from '@/services/agentCaseService';
import { getPortfolioAnalytics, type PortfolioAnalytics } from '@/services/analyticsService';
import { getBenchmarkRun } from '@/services/benchmarkService';
import { fmtDec, fmtInt, fmtPct, fmtSec } from '@/utils/format';
import type { BenchmarkRun } from '@/types/dashboard';
import { DECISION_PARTS, VSIC, approvalRate, caseRows, metricPairs, pipeline } from './analyticsData';
import { DotRows, Gauge, HBars, Kpi, PairLegend, Pipeline, StackBar, type HRow } from './charts';
import styles from './analytics.module.css';

/*
 * Phân tích (chỉ Trưởng phòng): trang ngắn trả lời bốn câu hỏi, mỗi câu một câu trả lời bằng chữ, vài số lớn và tối đa một
 * biểu đồ. Chi tiết (từng lượt đo, từng công cụ, dấu vết) nằm ở trang Đội agent. Số lấy trực tiếp từ DB khi mở trang.
 */

const BRAND = '#1A6E7E';
const tint = (pct: number) => `color-mix(in srgb, ${BRAND} ${pct}%, #ffffff)`;
const WARN = '#C9851A';
const OK = '#2E9B5E';
const BAD = '#E0663A';
const MUTED = '#B9C3C8';
const DARK_INK = '#172229';
/** Nền nhạt (tint ≤ 55% hoặc xám) thì chữ % màu tối cho đủ tương phản. */
const inkFor = (color: string) => (color === MUTED || /(35|40|55|60)%/.test(color) ? DARK_INK : undefined);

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
const STAGE_BAND: Record<string, string> = {
  intake: tint(35), appraisal: tint(55), risk: tint(75), approval: BRAND, approved: OK, rejected: BAD, withdrawn: MUTED,
};

function Bottleneck({ d }: { d: PortfolioAnalytics }) {
  const pipe = pipeline(d.by_status, d.steps_by_code);
  const biggest = [...pipe.steps].sort((a, b) => b.value - a.value)[0];
  const inFlight = pipe.steps.reduce((a, s) => a + s.value, 0);
  const band = [
    ...pipe.steps.map((s) => ({ key: s.key, label: s.label, value: s.value, color: STAGE_BAND[s.key], ink: inkFor(STAGE_BAND[s.key]), detail: s.parts.filter((p) => p.value).map((p) => `${p.label} ${fmtInt(p.value)}`).join(' · ') })),
    ...pipe.ends.map((e) => ({ key: e.key, label: e.label, value: e.value, color: STAGE_BAND[e.key], ink: inkFor(STAGE_BAND[e.key]) })),
  ];
  return (
    <Question n={1} q="Hồ sơ đang tắc ở đâu?"
      answer={<><b>{biggest.label}</b> đang giữ nhiều hồ sơ nhất: {fmtInt(biggest.value)} trên {fmtInt(inFlight)} hồ sơ chưa có kết quả. {d.open_steps.overdue ? <><b className={styles.bad}>{d.open_steps.overdue}/{d.open_steps.open}</b> bước đang mở đã quá hạn.</> : 'Không có bước đang mở nào quá hạn.'}</>}>
      <div className={styles.block}>
        <h3 className={styles.subTitle}>Vị trí của {fmtInt(d.total)} hồ sơ<span>màu đậm dần theo thứ tự quy trình</span></h3>
        <StackBar data={band} unit="hồ sơ" ariaLabel="Tỷ trọng hồ sơ theo bước quy trình và kết quả" />
      </div>
      <Pipeline steps={pipe.steps} ends={pipe.ends.map((e) => ({ ...e, color: STAGE_BAND[e.key] }))} />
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
  const total = d.by_industry.reduce((a, r) => a + r.n, 0) || 1;
  const amountTotal = d.by_industry.reduce((a, r) => a + r.amount_vnd, 0) || 1;
  const inds = [...d.by_industry].sort((a, b) => b.n - a.n);
  const rest = inds.slice(3);
  const restN = rest.reduce((a, r) => a + r.n, 0);
  const top = inds[0];
  const topShareN = top ? top.n / total : 0;
  const rows: HRow[] = [
    ...inds.slice(0, 3).map((r, i) => ({
      key: r.key || 'none', label: r.key ? VSIC[r.key] ?? `Mã ${r.key}` : 'Chưa ghi ngành', sub: r.key ? `Mã ${r.key} · ${fmtPct(r.amount_vnd / amountTotal)} số tiền` : undefined,
      value: r.n, valueText: fmtPct(r.n / total), note: `${fmtInt(r.n)} hồ sơ`, color: i === 0 && topShareN > 0.5 ? WARN : tint(55),
    })),
    ...(restN ? [{ key: 'rest', label: `${rest.length} ngành khác`, value: restN, valueText: fmtPct(restN / total), note: `${fmtInt(restN)} hồ sơ`, color: MUTED }] : []),
  ];
  return (
    <Question n={2} q="Kết quả và rủi ro của danh mục?"
      answer={<>Cứ 10 quyết định cuối thì khoảng {ar.rate == null ? '–' : Math.round(ar.rate * 10)} được duyệt. Rủi ro lớn nhất là tập trung: <b>{fmtPct(topShareN)}</b> số hồ sơ thuộc một ngành.</>}>
      <div className={styles.split}>
        <Gauge value={ar.rate} label="Tỷ lệ phê duyệt" sub={`${ar.approved}/${ar.final} quyết định cuối; trả lại bổ sung chưa tính`} color={OK} />
        <div className={styles.block}>
          <h3 className={styles.subTitle}>{fmtInt(d.decisions.reduce((a, x) => a + x.n, 0))} quyết định đã ghi</h3>
          <StackBar
            data={DECISION_ORDER.map((o) => ({ key: o.key, label: DECISION_PARTS.find((p) => p.key === o.key)!.label, value: d.decisions.find((x) => x.key === o.key)?.n ?? 0, color: o.color, ink: o.color === MUTED || o.color === '#7DBF97' ? DARK_INK : undefined }))}
            unit="quyết định" ariaLabel="Tỷ trọng các loại quyết định tín dụng"
          />
        </div>
      </div>
      <div className={styles.block}>
        <h3 className={styles.subTitle}>Tập trung ngành<span>theo số hồ sơ, mã VSIC 2018</span></h3>
        <HBars rows={rows} ariaLabel="Tỷ trọng hồ sơ theo ngành" />
        <p className={styles.footnote} style={{ marginTop: 'var(--s4)' }}>CS-TD-SME/2025 §5.2: dư nợ một ngành không vượt hạn mức tỷ trọng do Rủi ro cấu hình. Hệ thống chưa có giá trị hạn mức nên chỉ hiện tỷ trọng, không kết luận vượt hay không.</p>
      </div>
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
const AGENT_ORDER = ['credit', 'compliance', 'operations', 'validation', 'document', 'planner'];

function Ops({ s }: { s: AgentCaseStats }) {
  const failed = s.tools.filter((t) => t.failed > 0).sort((a, b) => b.failed - a.failed);
  const failedN = failed.reduce((a, t) => a + t.failed, 0);
  const rate = failedN / Math.max(1, s.tool_calls);
  const states = Object.entries(s.by_state).sort((a, b) => b[1] - a[1]);
  const head = states.slice(0, 3);
  const restN = states.slice(3).reduce((a, [, v]) => a + v, 0);
  const stateColor = (k: string, i: number) => (k === 'Rejected' ? BAD : k === 'Completed' ? OK : tint([100, 60][i] ?? 40));
  const outcome = [
    ...head.map(([k, v], i) => ({ key: k, label: stateLabel(k), value: v, color: stateColor(k, i), ink: inkFor(stateColor(k, i)) })),
    ...(restN ? [{ key: 'rest', label: 'Khác', value: restN, color: MUTED, ink: DARK_INK, detail: states.slice(3).map(([k, v]) => `${stateLabel(k)} ${v}`).join(' · ') }] : []),
  ];
  const agents = [...s.agents].filter((a) => a.tasks > 0).sort((a, b) => AGENT_ORDER.indexOf(a.agent) - AGENT_ORDER.indexOf(b.agent));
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
      <div className={styles.block}>
        <h3 className={styles.subTitle}>Đội agent kết luận gì<span>trạng thái hiện tại của {fmtInt(s.cases)} lượt chạy</span></h3>
        <StackBar data={outcome} unit="lượt" ariaLabel="Tỷ trọng lượt chạy theo trạng thái" />
      </div>
      <div className={styles.block}>
        <h3 className={styles.subTitle}>Khối lượng theo chuyên gia<span>số lần gọi công cụ</span></h3>
        <HBars ariaLabel="Số lần gọi công cụ theo chuyên gia" rows={agents.map((a) => ({
          key: a.agent, label: agentName(a.agent), sub: `${fmtInt(a.tasks)} việc đã làm`, value: a.tool_calls, valueText: `${fmtInt(a.tool_calls)} lần`,
          note: a.errors ? `${a.errors} lỗi` : 'không lỗi', noteTone: a.errors ? 'bad' as const : undefined, color: BRAND,
        }))} />
      </div>
      <p className={styles.footnote}>Chi tiết từng lượt chạy, từng công cụ và dấu vết: trang Đội agent.</p>
    </Question>
  );
}
