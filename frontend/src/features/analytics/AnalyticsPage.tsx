import { useEffect, useState, type ReactNode } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Skeleton } from 'antd';
import {
  ApartmentOutlined, AppstoreOutlined, BarChartOutlined, CheckCircleOutlined, DashboardOutlined, DollarOutlined,
  ExperimentOutlined, FieldTimeOutlined, ShopOutlined, ToolOutlined, TrophyOutlined,
} from '@ant-design/icons';
import { RequireRole } from '@/auth/RequireRole';
import { StateBlock } from '@/components/ui';
import { PageHead } from '@/features/shell/PageHead';
import { BLIND_RUNS } from '@/features/dashboard/blindRuns';
import { agentName, stateLabel, toolLabel } from '@/features/dashboard/agentTrace';
import { getAgentCaseStats, type AgentCaseStats } from '@/services/agentCaseService';
import { getPortfolioAnalytics, type PortfolioAnalytics } from '@/services/analyticsService';
import { getBenchmarkRun } from '@/services/benchmarkService';
import { fmtDay, fmtDec, fmtInt, fmtPct, fmtSec } from '@/utils/format';
import type { BenchmarkRun } from '@/types/dashboard';
import {
  DECISION_PARTS, STAGES, VSIC, approvalRate, caseRows, dailyMatrix, metricPairs, runPoints, stageOf, statusTree, termRows, tierRows,
} from './analyticsData';
import {
  Columns, DotRows, GroupedColumns, Kpi, Leaderboard, PairLegend, RingPairs, Segmented, StackBar, StackedColumns, Treemap,
  type Datum, type Series,
} from './charts';
import styles from './analytics.module.css';

/*
 * Phân tích (chỉ Trưởng phòng). Bố cục học từ trang xếp hạng của OpenRouter: menu mục con dính bên trái, mỗi mục một biểu đồ
 * lớn toàn bề rộng có nút chuyển chế độ ở góc phải, bảng xếp hạng 2 cột bên dưới. Số lấy trực tiếp từ DB khi mở trang.
 */

/* Màu theo giai đoạn và loại quyết định: thứ tự kề nhau đã qua bộ kiểm mù màu (dataviz validate_palette.js). */
const STAGE_COLOR: Record<string, string> = {
  intake: '#D99A1E', appraisal: '#5B5BD6', risk: '#D6588C', approval: '#3F7FD9',
  approved: '#2E9B5E', rejected: '#E0663A', withdrawn: '#B9C3C8', other: '#B9C3C8',
};
const STAGE_SERIES: Series[] = STAGES.map((s) => ({ key: s.key, label: s.label, color: STAGE_COLOR[s.key] }));
const DECISION_COLOR: Record<string, string> = {
  APPROVED: '#2E9B5E', APPROVED_WITH_CONDITIONS: '#3F7FD9', REJECTED: '#E0663A', RETURN_FOR_SUPPLEMENT: '#5B5BD6',
};
const DECISION_SERIES: Series[] = ['APPROVED', 'APPROVED_WITH_CONDITIONS', 'REJECTED', 'RETURN_FOR_SUPPLEMENT'].map((k) => ({
  key: k, label: DECISION_PARTS.find((p) => p.key === k)!.label, color: DECISION_COLOR[k],
}));
const V = ['#00869C', '#E0663A', '#5B5BD6', '#D99A1E', '#D6588C', '#3F7FD9', '#2E9B5E'];
const MUTED = '#B9C3C8';

const NAV: { group: string; items: { id: string; label: string; icon: ReactNode }[] }[] = [
  { group: 'Danh mục hồ sơ', items: [
    { id: 'tong-quan', label: 'Tổng quan', icon: <DashboardOutlined /> },
    { id: 'ho-so-moi', label: 'Hồ sơ mới theo ngày', icon: <BarChartOutlined /> },
    { id: 'trang-thai', label: 'Trạng thái hồ sơ', icon: <AppstoreOutlined /> },
    { id: 'quyet-dinh', label: 'Quyết định', icon: <CheckCircleOutlined /> },
    { id: 'so-tien', label: 'Số tiền đề nghị', icon: <DollarOutlined /> },
    { id: 'nganh', label: 'Ngành, cấp, kỳ hạn', icon: <ShopOutlined /> },
  ] },
  { group: 'Benchmark', items: [
    { id: 'bm-luot', label: 'Bốn lượt đo', icon: <TrophyOutlined /> },
    { id: 'bm-ca', label: 'Từng hồ sơ mẫu', icon: <ExperimentOutlined /> },
    { id: 'bm-chi-phi', label: 'Chi phí và tốc độ', icon: <FieldTimeOutlined /> },
  ] },
  { group: 'Vận hành đội agent', items: [
    { id: 'vh-tong-quan', label: 'Lượt chạy', icon: <ApartmentOutlined /> },
    { id: 'vh-cong-cu', label: 'Chuyên gia và công cụ', icon: <ToolOutlined /> },
  ] },
];
const ALL_IDS = NAV.flatMap((g) => g.items.map((i) => i.id));

function useActiveSection(ids: string[], ready: boolean): string {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    if (!ready) return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActive(vis[0].target.id);
      },
      { rootMargin: '-80px 0px -60% 0px' },
    );
    ids.forEach((id) => { const el = document.getElementById(id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [ids, ready]);
  return active;
}

export default function AnalyticsPage() {
  const portfolio = useQuery({ queryKey: ['analytics', 'portfolio'], queryFn: getPortfolioAnalytics, staleTime: 60_000 });
  const stats = useQuery({ queryKey: ['agent-case-stats'], queryFn: getAgentCaseStats, staleTime: 60_000 });
  const active = useActiveSection(ALL_IDS, !portfolio.isLoading && !stats.isLoading);
  return (
    <RequireRole allow={['truongphong']} pageName="Phân tích">
      <div className={styles.page}>
        <PageHead title="Phân tích" facts={['Danh mục hồ sơ của phòng, benchmark và vận hành đội agent', 'Số đã gộp, lấy trực tiếp từ cơ sở dữ liệu khi mở trang']} />
        <div className={styles.layout}>
          <nav className={styles.subnav} aria-label="Các mục phân tích">
            {NAV.map((g) => (
              <div key={g.group} className={styles.subnavGroup}>
                <span className={styles.subnavTitle}>{g.group}</span>
                {g.items.map((it) => (
                  <a key={it.id} href={`#${it.id}`} className={active === it.id ? styles.subnavOn : undefined} aria-current={active === it.id ? 'true' : undefined}>
                    <span aria-hidden>{it.icon}</span>{it.label}
                  </a>
                ))}
              </div>
            ))}
          </nav>
          <div className={styles.content}>
            {portfolio.isLoading ? <Loading /> : portfolio.isError || !portfolio.data
              ? <StateBlock kind="error" title="Không tải được số liệu danh mục" description="Thử tải lại trang." />
              : <Portfolio d={portfolio.data} />}
            <Benchmark />
            {stats.isLoading ? <Loading /> : stats.isError || !stats.data
              ? <StateBlock kind="error" title="Không tải được số liệu đội agent" description="Dịch vụ đội agent có thể đang khởi động; thử tải lại sau." />
              : <Ops s={stats.data} />}
          </div>
        </div>
      </div>
    </RequireRole>
  );
}

const Loading = () => <div className={styles.loading}><Skeleton active paragraph={{ rows: 6 }} /></div>;

function Section({ id, icon, title, desc, control, children }: { id: string; icon: ReactNode; title: string; desc: string; control?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className={styles.sec} aria-labelledby={`${id}-h`}>
      <header className={styles.secHead}>
        <div>
          <h2 id={`${id}-h`}><span aria-hidden>{icon}</span>{title}</h2>
          <p>{desc}</p>
        </div>
        {control}
      </header>
      {children}
    </section>
  );
}

/* ---------- Danh mục hồ sơ ---------- */

function Portfolio({ d }: { d: PortfolioAnalytics }) {
  const [createdMode, setCreatedMode] = useState<'abs' | 'pct'>('abs');
  const [decisionMode, setDecisionMode] = useState<'abs' | 'pct'>('abs');
  const [scale, setScale] = useState<'lin' | 'log'>('lin');
  const ar = approvalRate(d.decisions);
  const highFlags = d.open_flags.find((f) => f.key === 'HIGH')?.n ?? 0;
  const created = dailyMatrix(d.daily_created, stageOf);
  const decided = dailyMatrix(d.daily_decisions);
  const stageTotals = STAGES.map((s) => ({ ...s, n: d.by_status.filter((c) => s.statuses.includes(c.key)).reduce((a, c) => a + c.n, 0) }));
  const decTotal = d.decisions.reduce((a, x) => a + x.n, 0);
  const amountMax = Math.max(1, ...d.amount_buckets.map((b) => b.n));
  const industries = [...d.by_industry].sort((a, b) => b.n - a.n);
  const indTop = industries.slice(0, 5);
  const indRest = industries.slice(5);
  const restN = indRest.reduce((a, c) => a + c.n, 0);

  return (
    <>
      <Section id="tong-quan" icon={<DashboardOutlined />} title="Tổng quan danh mục" desc="Hồ sơ vay trong phạm vi phòng tại thời điểm mở trang.">
        <dl className={styles.kpis}>
          <Kpi label="Tổng hồ sơ" value={fmtInt(d.total)} color="#00869C" />
          <Kpi label="Tổng số tiền đề nghị" value={<>{fmtDec(d.total_amount_vnd / 1e9, 1)}<small> tỷ đồng</small></>} color="#5B5BD6" />
          <Kpi label="Trung vị mỗi hồ sơ" value={d.median_amount_vnd == null ? '–' : <>{fmtDec(d.median_amount_vnd / 1e9, 1)}<small> tỷ đồng</small></>} color="#3F7FD9" />
          <Kpi label="Tỷ lệ phê duyệt" value={ar.rate == null ? '–' : fmtPct(ar.rate)} note={`${ar.approved}/${ar.final} quyết định cuối`} color="#2E9B5E" />
          <Kpi label="Bước đang mở quá hạn" value={<>{d.open_steps.overdue}<small>/{d.open_steps.open}</small></>} note={d.open_steps.paused ? `${d.open_steps.paused} bước tạm dừng chờ bổ sung` : 'theo hạn ngày làm việc'} color="#E0663A" />
          <Kpi label="Cờ mức cao đang mở" value={fmtInt(highFlags)} note="không tính ngoại lệ danh mục" color="#D6588C" />
        </dl>
      </Section>

      <Section id="ho-so-moi" icon={<BarChartOutlined />} title="Hồ sơ mới theo ngày" desc="Số hồ sơ tạo mỗi ngày, tô màu theo giai đoạn hiện tại của hồ sơ."
        control={<Segmented label="Chế độ hiển thị" value={createdMode} onChange={setCreatedMode} options={[{ value: 'abs', label: 'Số lượng' }, { value: 'pct', label: 'Tỷ lệ' }]} />}>
        <StackedColumns days={created} series={STAGE_SERIES} mode={createdMode} unit="hồ sơ" ariaLabel="Số hồ sơ mới theo ngày, xếp chồng theo giai đoạn" />
        <Leaderboard ariaLabel="Số hồ sơ theo giai đoạn" items={stageTotals.filter((s) => s.n).map((s) => ({
          key: s.key, name: s.label, color: STAGE_COLOR[s.key], value: `${fmtInt(s.n)} hồ sơ`, note: fmtPct(s.n / Math.max(1, d.total)),
        }))} />
      </Section>

      <Section id="trang-thai" icon={<AppstoreOutlined />} title="Trạng thái hồ sơ" desc="Mỗi khối là một trạng thái; khối cùng màu thuộc cùng một giai đoạn, diện tích theo số hồ sơ.">
        <Treemap groups={statusTree(d.by_status).map((g) => ({ ...g, color: STAGE_COLOR[g.key] }))} unit="hồ sơ" ariaLabel="Treemap số hồ sơ theo trạng thái" />
      </Section>

      <Section id="quyet-dinh" icon={<CheckCircleOutlined />} title="Quyết định theo ngày" desc={`${fmtInt(decTotal)} quyết định đã ghi. Tỷ lệ phê duyệt ${ar.rate == null ? '–' : fmtPct(ar.rate)} trên quyết định cuối (không tính trả lại bổ sung).`}
        control={<Segmented label="Chế độ hiển thị" value={decisionMode} onChange={setDecisionMode} options={[{ value: 'abs', label: 'Số lượng' }, { value: 'pct', label: 'Tỷ lệ' }]} />}>
        <StackedColumns days={decided} series={DECISION_SERIES} mode={decisionMode} unit="quyết định" ariaLabel="Số quyết định theo ngày, xếp chồng theo loại" height={260} />
        <Leaderboard ariaLabel="Số quyết định theo loại" items={DECISION_SERIES.map((s) => {
          const n = d.decisions.find((x) => x.key === s.key)?.n ?? 0;
          return { key: s.key, name: s.label, color: s.color, value: `${fmtInt(n)} quyết định`, note: fmtPct(n / Math.max(1, decTotal)) };
        })} />
      </Section>

      <Section id="so-tien" icon={<DollarOutlined />} title="Số tiền đề nghị" desc="Số hồ sơ theo khoảng số tiền (tỷ đồng). Thang log giúp thấy các khoảng ít hồ sơ."
        control={<Segmented label="Thang" value={scale} onChange={setScale} options={[{ value: 'lin', label: 'Tuyến tính' }, { value: 'log', label: 'Log' }]} />}>
        <Columns
          data={d.amount_buckets.map((b) => ({
            key: b.key, label: b.key, color: '#3F7FD9',
            value: scale === 'lin' ? b.n : b.n ? (Math.log10(b.n + 1) / Math.log10(amountMax + 1)) * amountMax : 0,
            detail: `${fmtInt(b.n)} hồ sơ · ${fmtPct(b.n / Math.max(1, d.total))}`,
          }))}
          valueLabels={d.amount_buckets.map((b) => fmtInt(b.n))}
          unit="hồ sơ" ariaLabel="Số hồ sơ theo khoảng số tiền đề nghị" axisNote="tỷ đồng" height={240}
        />
      </Section>

      <Section id="nganh" icon={<ShopOutlined />} title="Ngành, cấp phê duyệt, kỳ hạn" desc="Ngành theo mã VSIC 2018 của khách hàng; cấp phê duyệt theo tổng cấp tín dụng.">
        <Leaderboard ariaLabel="Số hồ sơ theo ngành" items={[
          ...indTop.map((c, i) => ({ key: c.key || 'none', name: c.key ? VSIC[c.key] ?? 'Ngành khác' : 'Chưa ghi ngành', sub: c.key ? `Mã ${c.key}` : undefined, color: V[i], value: `${fmtInt(c.n)} hồ sơ`, note: fmtPct(c.n / Math.max(1, d.total)) })),
          ...(restN ? [{ key: 'rest', name: `${indRest.length} ngành khác`, sub: 'mỗi ngành 1–2 hồ sơ', color: MUTED, value: `${fmtInt(restN)} hồ sơ`, note: fmtPct(restN / Math.max(1, d.total)) }] : []),
        ]} />
        <div className={styles.pair}>
          <div>
            <h3 className={styles.miniTitle}>Cấp phê duyệt</h3>
            <StackBar data={tierRows(d.by_tier).map((r, i): Datum => ({ ...r, color: r.key === 'none' ? MUTED : V[i] }))} unit="hồ sơ" ariaLabel="Tỷ trọng hồ sơ theo cấp phê duyệt" />
          </div>
          <div>
            <h3 className={styles.miniTitle}>Kỳ hạn đề nghị</h3>
            <StackBar data={termRows(d.by_term).map((r, i): Datum => ({ ...r, color: [V[5], V[0], V[3]][i % 3] }))} unit="hồ sơ" ariaLabel="Tỷ trọng hồ sơ theo kỳ hạn đề nghị" />
          </div>
        </div>
        <p className={styles.footnote}>Dữ liệu mẫu nên phân bố lệch rõ (phần lớn kỳ hạn 24 tháng, ngành 1702); biểu đồ phản ánh đúng dữ liệu đang có, không phải danh mục thật của một ngân hàng.</p>
      </Section>
    </>
  );
}

/* ---------- Benchmark ---------- */

const RUN_IDS = Object.keys(BLIND_RUNS);

function Benchmark() {
  const [order, setOrder] = useState<'id' | 'delta'>('id');
  const qs = useQueries({ queries: RUN_IDS.map((id) => ({ queryKey: ['benchmark-run', id], queryFn: () => getBenchmarkRun(id), staleTime: 300_000 })) });
  if (qs.some((q) => q.isLoading)) return <Loading />;
  const runs = qs.map((q) => q.data?.run).filter((r): r is BenchmarkRun => !!r);
  const l4 = runs.length ? [...runs].sort((a, b) => a.created_at.localeCompare(b.created_at))[runs.length - 1] : null;
  if (!l4) return <StateBlock kind="empty" title="Chưa có lượt benchmark đã lưu" description="Kết quả sẽ hiện khi có lượt đo được nạp vào hệ thống." />;
  const points = runPoints(runs);
  const last = points[points.length - 1]?.label ?? '';
  const pairs = metricPairs(l4);
  const get = (k: string) => pairs.find((p) => p.key === k);
  const runsN = l4.summary.multi?.runs ?? 30;
  const l4b = BLIND_RUNS[l4.run_id]?.b;
  const cases = caseRows(l4);
  const sorted = order === 'id' ? cases : [...cases].sort((a, b) => ((b.multi ?? 0) - (b.single ?? 0)) - ((a.multi ?? 0) - (a.single ?? 0)));
  const fmtP = (k: 'false' | 'latency' | 'cost', v: number | null) => (v == null ? '–' : k === 'latency' ? fmtSec(v) : k === 'cost' ? `${fmtDec(v, 5)} USD` : fmtDec(v, 3));

  return (
    <>
      <Section id="bm-luot" icon={<TrophyOutlined />} title="Benchmark: bốn lượt đo" desc="Đội agent và mô hình đơn lẻ: cùng mô hình chuyên gia, cùng công cụ, cùng 10 hồ sơ mẫu, mỗi ca 3 lần. Bộ chấm quy tắc, không dùng LLM."
        control={<PairLegend />}>
        <GroupedColumns groups={points.map((p) => ({ key: p.key, label: p.label, sub: fmtDay(p.date), single: p.single, multi: p.multi }))} ariaLabel="Độ phủ phát hiện qua bốn lượt đo" height={240} />
        <RingPairs items={[
          { key: 'recall', label: `Độ phủ phát hiện (${last})`, multi: get('recall')?.multi ?? null, single: get('recall')?.single ?? null, format: (v) => fmtPct(v) },
          { key: 'gate', label: 'Chọn đúng hướng xử lý', multi: get('gate')?.multi ?? null, single: get('gate')?.single ?? null, max: runsN, format: (v) => `${fmtInt(v)}/${runsN}` },
          { key: 'citation', label: 'Độ phủ trích nguồn', multi: get('citation')?.multi ?? null, single: get('citation')?.single ?? null, format: (v) => fmtPct(v) },
          ...(l4b ? [{ key: 'b', label: 'Độ phủ, bỏ 2 loại đáp án cũ', multi: l4b.multi.mean, single: l4b.single.mean, format: (v: number) => fmtPct(v) }] : []),
        ]} />
      </Section>

      <Section id="bm-ca" icon={<ExperimentOutlined />} title="Độ phủ theo từng hồ sơ mẫu" desc={`Lượt ${last}, trung bình 3 lần mỗi ca. Cột phải là chênh lệch điểm phần trăm của đội agent so với mô hình đơn lẻ.`}
        control={<Segmented label="Sắp xếp" value={order} onChange={setOrder} options={[{ value: 'id', label: 'Theo mã ca' }, { value: 'delta', label: 'Theo chênh lệch' }]} />}>
        <DotRows rows={sorted} ariaLabel="Độ phủ phát hiện theo từng hồ sơ mẫu" />
        <p className={styles.footnote}>J7 là ca duy nhất đội agent thấp hơn và vẫn được báo cáo. Tỷ lệ chọn đúng hướng của đội agent phần lớn đến từ cổng quyết định tất định, mô hình đơn lẻ không có cổng này.</p>
      </Section>

      <Section id="bm-chi-phi" icon={<FieldTimeOutlined />} title="Chi phí, tốc độ, phát hiện sai" desc={`Lượt ${last}, trung bình mỗi lượt chạy. Số nhỏ hơn là tốt hơn.`}>
        <Leaderboard ariaLabel="So sánh chi phí, độ trễ, phát hiện sai" items={(['cost', 'latency', 'false'] as const).flatMap((k) => {
          const p = get(k);
          if (!p) return [];
          const dir: 'up' | 'down' | 'flat' = p.multi == null || p.single == null || p.multi === p.single ? 'flat' : p.multi < p.single ? 'up' : 'down';
          const rel = p.multi != null && p.single ? ((p.multi - p.single) / p.single) * 100 : null;
          return [
            { key: `${k}-m`, name: p.label, sub: 'Đội agent', color: '#00869C', value: fmtP(k, p.multi),
              change: rel == null || !Number.isFinite(rel) ? { text: dir === 'up' ? 'tốt hơn đơn lẻ' : 'bằng đơn lẻ', dir } : { text: `${rel > 0 ? 'cao' : 'thấp'} hơn ${fmtDec(Math.abs(rel), 1)}%`, dir } },
            { key: `${k}-s`, name: p.label, sub: 'Mô hình đơn lẻ', color: '#B5741A', value: fmtP(k, p.single) },
          ];
        })} />
        <p className={styles.footnote}>Mũi tên xanh: đội agent tốt hơn; mũi tên đỏ: đội agent kém hơn (ví dụ chi phí cao hơn). Cách đo, tệp gốc: <code>docs/agent/benchmark-v3-research.md</code>.</p>
      </Section>
    </>
  );
}

/* ---------- Vận hành đội agent ---------- */

const AGENT_ORDER = ['credit', 'compliance', 'operations', 'validation', 'document', 'planner'];

function Ops({ s }: { s: AgentCaseStats }) {
  const failedTools = s.tools.reduce((a, t) => a + t.failed, 0);
  const states = Object.entries(s.by_state).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <Section id="vh-tong-quan" icon={<ApartmentOutlined />} title="Vận hành đội agent" desc="Các lượt phân tích đội agent đã chạy trên hồ sơ trong phạm vi bạn được xem.">
        <dl className={styles.kpis}>
          <Kpi label="Lượt phân tích" value={fmtInt(s.cases)} color="#00869C" />
          <Kpi label="Thời gian trung bình" value={s.avg_seconds == null ? '–' : fmtSec(s.avg_seconds)} note="tới khi có kết luận" color="#3F7FD9" />
          <Kpi label="Lần gọi mô hình" value={fmtInt(s.llm_calls)} color="#5B5BD6" />
          <Kpi label="Chi phí mô hình" value={s.cost_usd == null ? '–' : <>{fmtDec(s.cost_usd, 2)}<small> USD</small></>} note="cộng dồn mọi lượt" color="#D99A1E" />
          <Kpi label="Lần gọi công cụ MCP" value={fmtInt(s.tool_calls)} note={`${fmtInt(failedTools)} lần lỗi (${fmtPct(failedTools / Math.max(1, s.tool_calls), 2)})`} color="#E0663A" />
          <Kpi label="Lần Validation phản biện" value={fmtInt(s.challenges)} color="#D6588C" />
        </dl>
        <h3 className={styles.miniTitle}>Lượt chạy theo trạng thái</h3>
        <StackBar data={states.map(([k, v], i) => ({ key: k, label: stateLabel(k), value: v, color: i < 4 ? V[i] : MUTED }))} unit="lượt" ariaLabel="Tỷ trọng lượt chạy theo trạng thái" />
      </Section>

      <Section id="vh-cong-cu" icon={<ToolOutlined />} title="Chuyên gia và công cụ" desc="Việc mỗi chuyên gia đã làm, và các công cụ MCP được gọi nhiều nhất kèm số lần lỗi.">
        <Leaderboard ariaLabel="Việc theo chuyên gia" items={[...s.agents].filter((a) => a.tasks > 0)
          .sort((a, b) => AGENT_ORDER.indexOf(a.agent) - AGENT_ORDER.indexOf(b.agent))
          .map((a, i) => ({ key: a.agent, name: agentName(a.agent), sub: `${fmtInt(a.tool_calls)} lần gọi công cụ`, color: V[i], value: `${fmtInt(a.tasks)} việc`, change: { text: a.errors ? `${a.errors} lỗi` : 'không lỗi', dir: a.errors ? 'down' as const : 'flat' as const } }))} />
        <h3 className={styles.miniTitle}>Công cụ MCP được gọi nhiều nhất</h3>
        <Leaderboard ariaLabel="Số lần gọi theo công cụ" items={s.tools.slice(0, 10).map((t) => ({
          key: t.tool, name: toolLabel(t.tool), sub: t.tool, value: `${fmtInt(t.n)} lần`,
          change: { text: t.failed ? `${t.failed} lỗi (${fmtPct(t.failed / t.n, 1)})` : 'không lỗi', dir: t.failed ? 'down' as const : 'flat' as const },
        }))} />
      </Section>
    </>
  );
}
