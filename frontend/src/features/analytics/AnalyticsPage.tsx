import { useQueries, useQuery } from '@tanstack/react-query';
import { Skeleton } from 'antd';
import { RequireRole } from '@/auth/RequireRole';
import { StateBlock } from '@/components/ui';
import { PageHead } from '@/features/shell/PageHead';
import { BLIND_RUNS } from '@/features/dashboard/blindRuns';
import { agentName, stateLabel, toolLabel } from '@/features/dashboard/agentTrace';
import { getAgentCaseStats } from '@/services/agentCaseService';
import { getPortfolioAnalytics } from '@/services/analyticsService';
import { getBenchmarkRun } from '@/services/benchmarkService';
import { fmtDay, fmtDec, fmtInt, fmtPct, fmtSec } from '@/utils/format';
import type { BenchmarkRun } from '@/types/dashboard';
import {
  DECISION_PARTS, approvalRate, caseRows, industryRows, metricPairs, runPoints, stageRows, termRows, tierRows,
  type MetricPair, type Row,
} from './analyticsData';
import { Block, Columns, Donut, Dumbbell, Gauge, GroupedColumns, Kpi, Lollipop, PairLegend, RingPairs, StackBar, Waffle, type Datum } from './charts';
import styles from './analytics.module.css';

/** Bảng màu phân loại (đã kiểm tra mù màu theo thứ tự kề nhau): xanh mòng két, san hô, chàm, vàng nghệ, hồng, lam, lục. */
const V = ['var(--v1)', 'var(--v2)', 'var(--v3)', 'var(--v4)', 'var(--v5)', 'var(--v6)', 'var(--v7)'];
const MUTED = 'var(--v-muted)';
const paint = (rows: Row[], colors: string[] = V): Datum[] => rows.map((r, i) => ({ ...r, color: colors[i % colors.length] }));

/** Gộp phần đuôi thành "Khác" để donut tối đa `n` phần (giữ màu phân biệt được). */
function topN(rows: Row[], n: number): Row[] {
  if (rows.length <= n) return rows;
  const head = rows.slice(0, n - 1);
  const rest = rows.slice(n - 1);
  return [...head, { key: 'rest', label: 'Khác', value: rest.reduce((a, r) => a + r.value, 0), detail: rest.map((r) => `${r.label}: ${r.value}`).join(' · ') }];
}

/**
 * Phân tích (chỉ Trưởng phòng): EDA danh mục hồ sơ của phòng, benchmark đội agent so với mô hình đơn lẻ,
 * vận hành đội agent. Mọi số lấy trực tiếp từ DB qua API khi mở trang; chỉ số gộp, không tên khách.
 */
export default function AnalyticsPage() {
  return (
    <RequireRole allow={['truongphong']} pageName="Phân tích">
      <div className={styles.page}>
        <PageHead title="Phân tích" facts={['Danh mục hồ sơ của phòng, benchmark và vận hành đội agent', 'Số đã gộp, lấy trực tiếp từ cơ sở dữ liệu khi mở trang']} />
        <nav className={styles.jump} aria-label="Các mục của trang">
          <a href="#danh-muc">01 Danh mục hồ sơ</a>
          <a href="#benchmark">02 Benchmark</a>
          <a href="#van-hanh">03 Vận hành đội agent</a>
        </nav>
        <div className={styles.body}>
          <PortfolioSection />
          <BenchmarkSection />
          <OpsSection />
        </div>
      </div>
    </RequireRole>
  );
}

function SectionHead({ id, n, title, lead }: { id: string; n: string; title: string; lead: string }) {
  return (
    <header className={styles.sectionHead}>
      <span className={styles.sectionNo}>{n}</span>
      <h2 id={id}>{title}</h2>
      <p>{lead}</p>
    </header>
  );
}

const Loading = () => <div className={styles.loading}><Skeleton active paragraph={{ rows: 6 }} /></div>;

/* ---------- 1. Danh mục hồ sơ ---------- */

const STAGE_COLOR: Record<string, string> = {
  // Đang xử lý: một màu chàm; kết thúc: duyệt lục, từ chối san hô, rút xám (nhãn và số luôn hiện dưới/trên cột).
  intake: 'var(--v3)', appraisal: 'var(--v3)', risk: 'var(--v3)', approval: 'var(--v3)',
  approved: 'var(--v7)', rejected: 'var(--v2)', withdrawn: MUTED, other: MUTED,
};
const DECISION_COLOR: Record<string, string> = {
  APPROVED: 'var(--v1)', REJECTED: 'var(--v2)', APPROVED_WITH_CONDITIONS: 'var(--v3)', RETURN_FOR_SUPPLEMENT: 'var(--v4)',
};
const DECISION_ORDER = ['APPROVED', 'REJECTED', 'APPROVED_WITH_CONDITIONS', 'RETURN_FOR_SUPPLEMENT'];

function PortfolioSection() {
  const q = useQuery({ queryKey: ['analytics', 'portfolio'], queryFn: getPortfolioAnalytics, staleTime: 60_000 });
  return (
    <section className={styles.section} aria-labelledby="danh-muc">
      <SectionHead id="danh-muc" n="01" title="Danh mục hồ sơ" lead="Hồ sơ vay trong phạm vi phòng: đang ở giai đoạn nào, xin bao nhiêu tiền, thuộc ngành gì, cấp nào phê duyệt và kết quả ra sao." />
      {q.isLoading ? <Loading /> : q.isError || !q.data ? (
        <StateBlock kind="error" title="Không tải được số liệu danh mục" description="Thử tải lại trang." />
      ) : (() => {
        const d = q.data;
        const ar = approvalRate(d.decisions);
        const highFlags = d.open_flags.find((f) => f.key === 'HIGH')?.n ?? 0;
        const decisionTotal = d.decisions.reduce((a, x) => a + x.n, 0);
        const decisions: Datum[] = DECISION_ORDER.map((k) => {
          const p = DECISION_PARTS.find((x) => x.key === k)!;
          return { key: k, label: p.label, value: d.decisions.find((x) => x.key === k)?.n ?? 0, color: DECISION_COLOR[k] };
        });
        const tiers = tierRows(d.by_tier).map((r, i) => ({ ...r, color: r.key === 'none' ? MUTED : V[i] }));
        return (
          <>
            <dl className={styles.kpis}>
              <Kpi label="Tổng hồ sơ" value={fmtInt(d.total)} color="var(--v1)" />
              <Kpi label="Tổng số tiền đề nghị" value={<>{fmtDec(d.total_amount_vnd / 1e9, 1)}<small> tỷ đồng</small></>} color="var(--v3)" />
              <Kpi label="Trung vị mỗi hồ sơ" value={d.median_amount_vnd == null ? '–' : <>{fmtDec(d.median_amount_vnd / 1e9, 1)}<small> tỷ đồng</small></>} color="var(--v6)" />
              <Kpi label="Bước đang mở quá hạn" value={<>{d.open_steps.overdue}<small>/{d.open_steps.open}</small></>} note={d.open_steps.paused ? `${d.open_steps.paused} bước tạm dừng chờ bổ sung` : 'theo hạn ngày làm việc'} color="var(--v2)" />
              <Kpi label="Cờ mức cao đang mở" value={fmtInt(highFlags)} note="không tính ngoại lệ danh mục hồ sơ" color="var(--v5)" />
            </dl>
            <div className={styles.grid}>
              <Block title="Hồ sơ theo giai đoạn" note="theo thứ tự quy trình" span={2}>
                <Columns data={stageRows(d.by_status).map((r) => ({ ...r, color: STAGE_COLOR[r.key] ?? MUTED }))} unit="hồ sơ" ariaLabel="Số hồ sơ theo giai đoạn xử lý" />
              </Block>
              <Block title="Tỷ lệ phê duyệt" note="trên quyết định cuối">
                <Gauge value={ar.rate} label={`${ar.approved}/${ar.final} hồ sơ được duyệt`} sub="Duyệt và duyệt có điều kiện, so với cộng thêm từ chối. Trả lại bổ sung chưa tính." color="var(--v7)" />
              </Block>
              <Block title="Kết quả quyết định">
                <Donut data={decisions} unit="quyết định" center={{ value: fmtInt(decisionTotal), label: 'quyết định' }} ariaLabel="Tỷ lệ các loại quyết định tín dụng" />
              </Block>
              <Block title="Phân bố số tiền đề nghị" note="tỷ đồng mỗi hồ sơ" span={2}>
                <Columns data={d.amount_buckets.map((b) => ({ key: b.key, label: b.key, value: b.n, color: 'var(--v6)' }))} unit="hồ sơ" ariaLabel="Số hồ sơ theo khoảng số tiền đề nghị" axisNote="tỷ đồng" />
              </Block>
              <Block title="Ngành của khách hàng" note="mã VSIC 2018, mỗi ô ≈ 1%">
                <Waffle data={paint(industryRows(d.by_industry), [V[0], V[1], V[2], MUTED])} unit="hồ sơ" ariaLabel="Tỷ trọng hồ sơ theo ngành của khách hàng" />
              </Block>
              <Block title="Cấp phê duyệt" note="theo tổng cấp tín dụng">
                <StackBar data={tiers} unit="hồ sơ" ariaLabel="Tỷ trọng hồ sơ theo cấp phê duyệt" />
              </Block>
              <Block title="Kỳ hạn đề nghị">
                <StackBar data={paint(termRows(d.by_term), [V[5], V[0], V[3]])} unit="hồ sơ" ariaLabel="Tỷ trọng hồ sơ theo kỳ hạn đề nghị" />
              </Block>
            </div>
            <p className={styles.footnote}>
              Đây là dữ liệu mẫu nên phân bố lệch rõ: phần lớn hồ sơ có kỳ hạn 24 tháng và thuộc ngành 1702. Biểu đồ phản ánh đúng dữ liệu đang có,
              không phải danh mục thật của một ngân hàng.
            </p>
          </>
        );
      })()}
    </section>
  );
}

/* ---------- 2. Benchmark ---------- */

const RUN_IDS = Object.keys(BLIND_RUNS);

function fmtMetric(p: MetricPair, v: number | null): string {
  if (v == null) return '–';
  if (p.format === 'pct') return fmtPct(v);
  if (p.format === 'sec') return fmtSec(v);
  if (p.format === 'usd') return `${fmtDec(v, 5)} USD`;
  return p.key === 'gate' ? fmtInt(v) : fmtDec(v, 3);
}

function BenchmarkSection() {
  const qs = useQueries({
    queries: RUN_IDS.map((id) => ({ queryKey: ['benchmark-run', id], queryFn: () => getBenchmarkRun(id), staleTime: 300_000 })),
  });
  const loading = qs.some((q) => q.isLoading);
  const runs = qs.map((q) => q.data?.run).filter((r): r is BenchmarkRun => !!r);
  const points = runPoints(runs);
  const l4 = runs.length ? [...runs].sort((a, b) => a.created_at.localeCompare(b.created_at))[runs.length - 1] : null;
  const l4b = l4 ? BLIND_RUNS[l4.run_id]?.b : undefined;
  const last = points[points.length - 1]?.label ?? '';
  const pairs = l4 ? metricPairs(l4) : [];
  const get = (k: string) => pairs.find((p) => p.key === k);
  const runsN = l4?.summary.multi?.runs ?? 30;

  return (
    <section className={styles.section} aria-labelledby="benchmark">
      <SectionHead id="benchmark" n="02" title="Benchmark: đội agent và mô hình đơn lẻ" lead="Cùng mô hình chuyên gia, cùng công cụ, cùng 10 hồ sơ mẫu J1–J10, mỗi ca 3 lần cho mỗi chế độ. Bộ chấm dùng quy tắc, không dùng LLM." />
      {loading ? <Loading /> : !l4 ? (
        <StateBlock kind="empty" title="Chưa có lượt benchmark đã lưu" description="Kết quả sẽ hiện khi có lượt đo được nạp vào hệ thống." />
      ) : (
        <>
          <PairLegend />
          <div className={styles.grid}>
            <Block title="Độ phủ phát hiện qua 4 lượt đo" note={`${last} là số chính`} span={2}>
              <GroupedColumns groups={points.map((p) => ({ key: p.key, label: p.label, sub: fmtDay(p.date), single: p.single, multi: p.multi }))} ariaLabel="Độ phủ phát hiện của đội agent và mô hình đơn lẻ qua bốn lượt đo" />
            </Block>
            <Block title={`Lượt ${last}: ba chỉ số chất lượng`} note="vòng ngoài: đội agent">
              <RingPairs items={[
                { key: 'recall', label: 'Độ phủ phát hiện', multi: get('recall')?.multi ?? null, single: get('recall')?.single ?? null, format: (v) => fmtPct(v) },
                { key: 'gate', label: 'Chọn đúng hướng', multi: get('gate')?.multi ?? null, single: get('gate')?.single ?? null, max: runsN, format: (v) => `${fmtInt(v)}/${runsN}` },
                { key: 'citation', label: 'Trích nguồn', multi: get('citation')?.multi ?? null, single: get('citation')?.single ?? null, format: (v) => fmtPct(v) },
              ]} />
            </Block>
            <Block title="Độ phủ phát hiện theo từng hồ sơ" note={`lượt ${last}, trung bình 3 lần mỗi ca`} span={2}>
              <Dumbbell rows={caseRows(l4).map((c) => ({ key: c.key, label: c.label, single: c.single, multi: c.multi }))} ariaLabel="Độ phủ phát hiện theo từng hồ sơ mẫu" highlightWorse />
            </Block>
            <Block title="Chi phí, tốc độ, phát hiện sai" note="số nhỏ hơn là tốt hơn">
              <dl className={styles.duel}>
                {['false', 'latency', 'cost'].map((k) => {
                  const p = get(k);
                  if (!p) return null;
                  const max = Math.max(p.multi ?? 0, p.single ?? 0) || 1;
                  return (
                    <div key={k} className={styles.duelItem}>
                      <dt>{p.label}</dt>
                      <dd>
                        <span className={styles.duelRow}><i className={styles.fillMulti} style={{ width: `${((p.multi ?? 0) / max) * 100}%` }} /><b>{fmtMetric(p, p.multi)}</b></span>
                        <span className={styles.duelRow}><i className={styles.fillSingle} style={{ width: `${((p.single ?? 0) / max) * 100}%` }} /><b>{fmtMetric(p, p.single)}</b></span>
                      </dd>
                    </div>
                  );
                })}
              </dl>
              {l4b && (
                <p className={styles.blockNote}>
                  Không tính 2 loại đáp án viết theo cách tính cũ: đội agent <b>{fmtPct(l4b.multi.mean)}</b>, mô hình đơn lẻ <b>{fmtPct(l4b.single.mean)}</b>.
                </p>
              )}
            </Block>
          </div>
          <p className={styles.footnote}>
            J7 là ca duy nhất đội agent thấp hơn, vẫn được báo cáo. Tỷ lệ chọn đúng hướng của đội agent phần lớn đến từ cổng quyết định tất định;
            mô hình đơn lẻ không có cổng này. Cách đo và tệp gốc: <code>docs/agent/benchmark-v3-research.md</code>; chi tiết từng lượt ở tab So sánh của trang Đội agent.
          </p>
        </>
      )}
    </section>
  );
}

/* ---------- 3. Vận hành đội agent ---------- */

const AGENT_ORDER = ['credit', 'compliance', 'operations', 'validation', 'document', 'planner'];

function OpsSection() {
  const q = useQuery({ queryKey: ['agent-case-stats'], queryFn: getAgentCaseStats, staleTime: 60_000 });
  return (
    <section className={styles.section} aria-labelledby="van-hanh">
      <SectionHead id="van-hanh" n="03" title="Vận hành đội agent" lead="Các lượt phân tích đội agent đã chạy trên hồ sơ trong phạm vi bạn được xem: trạng thái, khối lượng việc của từng chuyên gia và công cụ được gọi." />
      {q.isLoading ? <Loading /> : q.isError || !q.data ? (
        <StateBlock kind="error" title="Không tải được số liệu đội agent" description="Dịch vụ đội agent có thể đang khởi động; thử tải lại sau." />
      ) : (() => {
        const s = q.data;
        const failedTools = s.tools.reduce((a, t) => a + t.failed, 0);
        const states = topN(Object.entries(s.by_state).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: stateLabel(k), value: v })), 4);
        const agents = [...s.agents]
          .filter((a) => a.tasks > 0)
          .sort((a, b) => AGENT_ORDER.indexOf(a.agent) - AGENT_ORDER.indexOf(b.agent))
          .map((a, i) => ({ key: a.agent, label: agentName(a.agent), value: a.tasks, color: V[i], detail: `${fmtInt(a.tool_calls)} lần gọi công cụ · ${a.errors} lỗi` }));
        return (
          <>
            <dl className={styles.kpis}>
              <Kpi label="Lượt phân tích" value={fmtInt(s.cases)} color="var(--v1)" />
              <Kpi label="Thời gian trung bình" value={s.avg_seconds == null ? '–' : fmtSec(s.avg_seconds)} note="từ lúc chạy tới khi có kết luận" color="var(--v6)" />
              <Kpi label="Lần gọi mô hình" value={fmtInt(s.llm_calls)} color="var(--v3)" />
              <Kpi label="Chi phí mô hình" value={s.cost_usd == null ? '–' : <>{fmtDec(s.cost_usd, 2)}<small> USD</small></>} note="cộng dồn mọi lượt" color="var(--v4)" />
              <Kpi label="Lần gọi công cụ MCP" value={fmtInt(s.tool_calls)} note={failedTools ? `${fmtInt(failedTools)} lần lỗi (${fmtPct(failedTools / Math.max(1, s.tool_calls), 2)})` : 'không có lần lỗi'} color="var(--v2)" />
              <Kpi label="Lần Validation phản biện" value={fmtInt(s.challenges)} color="var(--v5)" />
            </dl>
            <div className={styles.grid}>
              <Block title="Lượt chạy theo trạng thái">
                <Donut data={paint(states, [V[0], V[1], V[2], MUTED])} unit="lượt" center={{ value: fmtInt(s.cases), label: 'lượt chạy' }} ariaLabel="Tỷ lệ lượt chạy theo trạng thái" />
              </Block>
              <Block title="Việc đã làm theo chuyên gia" note="rê chuột để xem số lỗi" span={2}>
                <Columns data={agents} unit="việc" ariaLabel="Số việc đã hoàn thành theo chuyên gia" height={180} />
              </Block>
              <Block title="Công cụ MCP được gọi nhiều nhất" note="8 công cụ đầu" span={3}>
                <Lollipop data={s.tools.slice(0, 8).map((t) => ({ key: t.tool, label: toolLabel(t.tool), value: t.n, color: t.failed ? 'var(--v2)' : 'var(--v1)', detail: t.failed ? `${t.failed} lần lỗi` : 'không lỗi' }))} unit="lần" ariaLabel="Số lần gọi theo công cụ" />
                <p className={`${styles.blockNote} ${styles.keyNote}`}><i className={styles.dotInline} style={{ background: 'var(--v2)' }} aria-hidden /> công cụ có lần gọi lỗi · <i className={styles.dotInline} style={{ background: 'var(--v1)' }} aria-hidden /> không lỗi</p>
              </Block>
            </div>
          </>
        );
      })()}
    </section>
  );
}
