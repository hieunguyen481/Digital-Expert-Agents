import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Skeleton } from 'antd';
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
import { DECISION_PARTS, VSIC, approvalRate, caseRows, metricPairs, pipeline, runPoints, termRows, tierRows, topShare } from './analyticsData';
import { Columns, DotRows, GroupedColumns, Kpi, Leaderboard, PairLegend, Pipeline, RingPairs, Segmented, StackBar, type Datum } from './charts';
import styles from './analytics.module.css';

/*
 * Phân tích (chỉ Trưởng phòng). Lấy từ trang xếp hạng OpenRouter cách trình bày mục (tiêu đề, một dòng mô tả, nút chuyển chế độ
 * ở góc phải), bảng xếp hạng và biểu đồ chấm; phần còn lại theo bài toán tín dụng: quy trình có thứ tự, hạn xử lý, tập trung ngành.
 * Màu: đang xử lý dùng màu chủ đạo của app; kết quả dùng màu ngữ nghĩa; benchmark dùng cặp xanh / hổ phách.
 */

const BRAND = '#1A6E7E';
const tint = (pct: number) => `color-mix(in srgb, ${BRAND} ${pct}%, #ffffff)`;
const OK = '#2E9B5E';
const BAD = '#E0663A';
const MUTED = '#B9C3C8';

const NAV: { group: string; items: { id: string; label: string }[] }[] = [
  { group: 'Danh mục', items: [
    { id: 'tong-quan', label: 'Tổng quan' }, { id: 'quy-trinh', label: 'Quy trình' }, { id: 'quyet-dinh', label: 'Quyết định' },
    { id: 'so-tien', label: 'Số tiền' }, { id: 'nganh', label: 'Ngành và cấp' },
  ] },
  { group: 'Benchmark', items: [{ id: 'bm-luot', label: 'Bốn lượt đo' }, { id: 'bm-ca', label: 'Từng ca' }, { id: 'bm-chi-phi', label: 'Chi phí' }] },
  { group: 'Đội agent', items: [{ id: 'vh-tong-quan', label: 'Lượt chạy' }, { id: 'vh-cong-cu', label: 'Công cụ' }] },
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
      { rootMargin: '-120px 0px -60% 0px' },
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
        <nav className={styles.bar} aria-label="Các mục phân tích">
          {NAV.map((g, gi) => (
            <Fragment key={g.group}>
              {gi > 0 && <i className={styles.barSep} aria-hidden />}
              <span className={styles.barGroup}>{g.group}</span>
              {g.items.map((it) => (
                <a key={it.id} href={`#${it.id}`} className={active === it.id ? styles.barOn : undefined} aria-current={active === it.id ? 'true' : undefined}>{it.label}</a>
              ))}
            </Fragment>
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
    </RequireRole>
  );
}

const Loading = () => <div className={styles.loading}><Skeleton active paragraph={{ rows: 6 }} /></div>;

function Section({ id, title, desc, control, children }: { id: string; title: string; desc: ReactNode; control?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className={styles.sec} aria-labelledby={`${id}-h`}>
      <header className={styles.secHead}>
        <div>
          <h2 id={`${id}-h`}>{title}</h2>
          <p>{desc}</p>
        </div>
        {control}
      </header>
      {children}
    </section>
  );
}

/* ---------- Danh mục hồ sơ ---------- */

const DECISION_ORDER: { key: string; color: string }[] = [
  { key: 'APPROVED', color: OK }, { key: 'APPROVED_WITH_CONDITIONS', color: '#7DBF97' },
  { key: 'RETURN_FOR_SUPPLEMENT', color: MUTED }, { key: 'REJECTED', color: BAD },
];

function Portfolio({ d }: { d: PortfolioAnalytics }) {
  const [scale, setScale] = useState<'lin' | 'log'>('lin');
  const [indBy, setIndBy] = useState<'n' | 'amount'>('n');
  const ar = approvalRate(d.decisions);
  const highFlags = d.open_flags.find((f) => f.key === 'HIGH')?.n ?? 0;
  const pipe = pipeline(d.by_status, d.steps_by_code);
  const decTotal = d.decisions.reduce((a, x) => a + x.n, 0);
  const amountMax = Math.max(1, ...d.amount_buckets.map((b) => b.n));
  const indVal = (r: { n: number; amount_vnd: number }) => (indBy === 'n' ? r.n : r.amount_vnd);
  const indTotal = d.by_industry.reduce((a, r) => a + indVal(r), 0);
  const industries = [...d.by_industry].sort((a, b) => indVal(b) - indVal(a));
  const top = topShare(d.by_industry, indBy);
  const rest = industries.slice(5);
  const fmtInd = (v: number) => (indBy === 'n' ? `${fmtInt(v)} hồ sơ` : `${fmtDec(v / 1e9, 1)} tỷ đồng`);

  return (
    <>
      <Section id="tong-quan" title="Tổng quan danh mục" desc="Hồ sơ vay trong phạm vi phòng tại thời điểm mở trang.">
        <dl className={styles.kpis}>
          <Kpi label="Tổng hồ sơ" value={fmtInt(d.total)} />
          <Kpi label="Tổng số tiền đề nghị" value={<>{fmtDec(d.total_amount_vnd / 1e9, 1)}<small> tỷ đồng</small></>} />
          <Kpi label="Trung vị mỗi hồ sơ" value={d.median_amount_vnd == null ? '–' : <>{fmtDec(d.median_amount_vnd / 1e9, 1)}<small> tỷ đồng</small></>} />
          <Kpi label="Tỷ lệ phê duyệt" value={ar.rate == null ? '–' : fmtPct(ar.rate)} note={`${ar.approved}/${ar.final} quyết định cuối`} />
          <Kpi label="Bước đang mở quá hạn" value={<>{d.open_steps.overdue}<small>/{d.open_steps.open}</small></>} note={d.open_steps.paused ? `${d.open_steps.paused} bước tạm dừng chờ bổ sung` : 'theo hạn ngày làm việc'} tone={d.open_steps.overdue ? 'warn' : undefined} />
          <Kpi label="Cờ mức cao đang mở" value={fmtInt(highFlags)} note="không tính ngoại lệ danh mục" tone={highFlags ? 'warn' : undefined} />
        </dl>
      </Section>

      <Section id="quy-trinh" title="Hồ sơ theo quy trình" desc="Số hồ sơ ở từng bước theo đúng thứ tự xử lý, kèm số bước đang mở đã quá hạn để thấy hồ sơ tắc ở đâu.">
        <Pipeline
          steps={pipe.steps}
          ends={pipe.ends.map((e) => ({ ...e, color: e.key === 'approved' ? OK : e.key === 'rejected' ? BAD : MUTED }))}
        />
      </Section>

      <Section id="quyet-dinh" title="Kết quả quyết định" desc={<>{fmtInt(decTotal)} quyết định đã ghi. Tỷ lệ phê duyệt <b>{ar.rate == null ? '–' : fmtPct(ar.rate)}</b> tính trên quyết định cuối; trả lại bổ sung chưa phải quyết định cuối.</>}>
        <StackBar
          data={DECISION_ORDER.map((o) => ({ key: o.key, label: DECISION_PARTS.find((p) => p.key === o.key)!.label, value: d.decisions.find((x) => x.key === o.key)?.n ?? 0, color: o.color }))}
          unit="quyết định" ariaLabel="Tỷ trọng các loại quyết định tín dụng"
        />
      </Section>

      <Section id="so-tien" title="Số tiền đề nghị" desc="Số hồ sơ theo khoảng số tiền (tỷ đồng). Phân bố lệch mạnh nên có thang log để thấy các khoảng ít hồ sơ."
        control={<Segmented label="Thang" value={scale} onChange={setScale} options={[{ value: 'lin', label: 'Tuyến tính' }, { value: 'log', label: 'Log' }]} />}>
        <Columns
          data={d.amount_buckets.map((b) => ({
            key: b.key, label: b.key, color: BRAND,
            value: scale === 'lin' ? b.n : b.n ? (Math.log10(b.n + 1) / Math.log10(amountMax + 1)) * amountMax : 0,
            detail: `${fmtInt(b.n)} hồ sơ · ${fmtPct(b.n / Math.max(1, d.total))}`,
          }))}
          valueLabels={d.amount_buckets.map((b) => fmtInt(b.n))}
          unit="hồ sơ" ariaLabel="Số hồ sơ theo khoảng số tiền đề nghị" axisNote="tỷ đồng" height={220}
        />
      </Section>

      <Section id="nganh" title="Tập trung ngành và cấp phê duyệt" desc="Ngành theo mã VSIC 2018 của khách hàng; cấp phê duyệt theo tổng cấp tín dụng."
        control={<Segmented label="Tính tỷ trọng theo" value={indBy} onChange={setIndBy} options={[{ value: 'n', label: 'Số hồ sơ' }, { value: 'amount', label: 'Số tiền' }]} />}>
        {top && (
          <div className={`${styles.callout} ${top.share > 0.5 ? styles.calloutWarn : ''}`}>
            <b className={styles.calloutValue}>{fmtPct(top.share)}</b>
            <div>
              <p className={styles.calloutTitle}>{indBy === 'n' ? 'số hồ sơ' : 'số tiền đề nghị'} thuộc một ngành: {VSIC[top.key] ?? `mã ${top.key}`}</p>
              <p className={styles.calloutText}>
                Chính sách CS-TD-SME/2025 §5.2: dư nợ một ngành không vượt hạn mức tỷ trọng do Rủi ro cấu hình. Hệ thống chưa có giá trị hạn mức
                này nên trang chỉ hiện tỷ trọng, không kết luận vượt hay không.
              </p>
            </div>
          </div>
        )}
        <Leaderboard ariaLabel="Tỷ trọng theo ngành" items={[
          ...industries.slice(0, 5).map((c) => ({ key: c.key || 'none', name: c.key ? VSIC[c.key] ?? 'Ngành khác' : 'Chưa ghi ngành', sub: c.key ? `Mã ${c.key}` : undefined, value: fmtInd(indVal(c)), note: fmtPct(indVal(c) / Math.max(1, indTotal)) })),
          ...(rest.length ? [{ key: 'rest', name: `${rest.length} ngành khác`, sub: 'mỗi ngành 1–2 hồ sơ', value: fmtInd(rest.reduce((a, c) => a + indVal(c), 0)), note: fmtPct(rest.reduce((a, c) => a + indVal(c), 0) / Math.max(1, indTotal)) }] : []),
        ]} />
        <div className={styles.pair}>
          <div>
            <h3 className={styles.miniTitle}>Cấp phê duyệt</h3>
            <StackBar data={tierRows(d.by_tier).map((r, i): Datum => ({ ...r, color: r.key === 'none' ? MUTED : tint([100, 70, 45][i] ?? 45) }))} unit="hồ sơ" ariaLabel="Tỷ trọng hồ sơ theo cấp phê duyệt" />
          </div>
          <div>
            <h3 className={styles.miniTitle}>Kỳ hạn đề nghị</h3>
            <StackBar data={termRows(d.by_term).map((r, i): Datum => ({ ...r, color: tint([45, 100, 70][i % 3]) }))} unit="hồ sơ" ariaLabel="Tỷ trọng hồ sơ theo kỳ hạn đề nghị" />
          </div>
        </div>
        <p className={styles.footnote}>Đây là dữ liệu mẫu nên phân bố lệch rõ; biểu đồ phản ánh đúng dữ liệu đang có, không phải danh mục thật của một ngân hàng.</p>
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
      <Section id="bm-luot" title="Benchmark: đội agent và mô hình đơn lẻ" desc="Cùng mô hình chuyên gia, cùng công cụ, cùng 10 hồ sơ mẫu, mỗi ca 3 lần cho mỗi chế độ. Bộ chấm quy tắc, không dùng LLM." control={<PairLegend />}>
        <GroupedColumns groups={points.map((p) => ({ key: p.key, label: p.label, sub: fmtDay(p.date), single: p.single, multi: p.multi }))} ariaLabel="Độ phủ phát hiện qua bốn lượt đo" height={220} />
        <RingPairs items={[
          { key: 'recall', label: `Độ phủ phát hiện (${last})`, multi: get('recall')?.multi ?? null, single: get('recall')?.single ?? null, format: (v) => fmtPct(v) },
          { key: 'gate', label: 'Chọn đúng hướng xử lý', multi: get('gate')?.multi ?? null, single: get('gate')?.single ?? null, max: runsN, format: (v) => `${fmtInt(v)}/${runsN}` },
          { key: 'citation', label: 'Độ phủ trích nguồn', multi: get('citation')?.multi ?? null, single: get('citation')?.single ?? null, format: (v) => fmtPct(v) },
          ...(l4b ? [{ key: 'b', label: 'Độ phủ, bỏ 2 loại đáp án cũ', multi: l4b.multi.mean, single: l4b.single.mean, format: (v: number) => fmtPct(v) }] : []),
        ]} />
      </Section>

      <Section id="bm-ca" title="Độ phủ theo từng hồ sơ mẫu" desc={`Lượt ${last}, trung bình 3 lần mỗi ca. Cột phải là chênh lệch điểm phần trăm của đội agent so với mô hình đơn lẻ.`}
        control={<Segmented label="Sắp xếp" value={order} onChange={setOrder} options={[{ value: 'id', label: 'Theo mã ca' }, { value: 'delta', label: 'Theo chênh lệch' }]} />}>
        <DotRows rows={sorted} ariaLabel="Độ phủ phát hiện theo từng hồ sơ mẫu" />
        <p className={styles.footnote}>J7 là ca duy nhất đội agent thấp hơn và vẫn được báo cáo. Tỷ lệ chọn đúng hướng của đội agent phần lớn đến từ cổng quyết định tất định, mô hình đơn lẻ không có cổng này.</p>
      </Section>

      <Section id="bm-chi-phi" title="Chi phí, tốc độ, phát hiện sai" desc={`Lượt ${last}, trung bình mỗi lượt chạy. Số nhỏ hơn là tốt hơn.`}>
        <Leaderboard ariaLabel="So sánh chi phí, độ trễ, phát hiện sai" items={(['cost', 'latency', 'false'] as const).flatMap((k) => {
          const p = get(k);
          if (!p) return [];
          const dir: 'up' | 'down' | 'flat' = p.multi == null || p.single == null || p.multi === p.single ? 'flat' : p.multi < p.single ? 'up' : 'down';
          const rel = p.multi != null && p.single ? ((p.multi - p.single) / p.single) * 100 : null;
          return [
            { key: `${k}-m`, name: p.label, sub: 'Đội agent', value: fmtP(k, p.multi),
              change: rel == null || !Number.isFinite(rel) ? { text: dir === 'up' ? 'tốt hơn đơn lẻ' : 'bằng đơn lẻ', dir } : { text: `${rel > 0 ? 'cao' : 'thấp'} hơn ${fmtDec(Math.abs(rel), 1)}%`, dir } },
            { key: `${k}-s`, name: p.label, sub: 'Mô hình đơn lẻ', value: fmtP(k, p.single) },
          ];
        })} />
        <p className={styles.footnote}>Mũi tên xanh: đội agent tốt hơn; mũi tên đỏ: đội agent kém hơn (ví dụ chi phí cao hơn). Cách đo và tệp gốc: <code>docs/agent/benchmark-v3-research.md</code>.</p>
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
      <Section id="vh-tong-quan" title="Vận hành đội agent" desc="Các lượt phân tích đội agent đã chạy trên hồ sơ trong phạm vi bạn được xem.">
        <dl className={styles.kpis}>
          <Kpi label="Lượt phân tích" value={fmtInt(s.cases)} />
          <Kpi label="Thời gian trung bình" value={s.avg_seconds == null ? '–' : fmtSec(s.avg_seconds)} note="tới khi có kết luận" />
          <Kpi label="Lần gọi mô hình" value={fmtInt(s.llm_calls)} />
          <Kpi label="Chi phí mô hình" value={s.cost_usd == null ? '–' : <>{fmtDec(s.cost_usd, 2)}<small> USD</small></>} note="cộng dồn mọi lượt" />
          <Kpi label="Lần gọi công cụ MCP" value={fmtInt(s.tool_calls)} note={`${fmtInt(failedTools)} lần lỗi (${fmtPct(failedTools / Math.max(1, s.tool_calls), 2)})`} tone={failedTools ? 'warn' : undefined} />
          <Kpi label="Lần Validation phản biện" value={fmtInt(s.challenges)} />
        </dl>
        <h3 className={styles.miniTitle}>Lượt chạy theo trạng thái</h3>
        <StackBar data={states.map(([k, v], i) => ({ key: k, label: stateLabel(k), value: v, color: k === 'Rejected' ? BAD : k === 'Completed' ? OK : i < 3 ? tint([100, 70, 45][i]) : MUTED }))} unit="lượt" ariaLabel="Tỷ trọng lượt chạy theo trạng thái" />
      </Section>

      <Section id="vh-cong-cu" title="Chuyên gia và công cụ" desc="Việc mỗi chuyên gia đã làm, và các công cụ MCP được gọi nhiều nhất kèm số lần lỗi.">
        <Leaderboard ariaLabel="Việc theo chuyên gia" items={[...s.agents].filter((a) => a.tasks > 0)
          .sort((a, b) => AGENT_ORDER.indexOf(a.agent) - AGENT_ORDER.indexOf(b.agent))
          .map((a) => ({ key: a.agent, name: agentName(a.agent), sub: `${fmtInt(a.tool_calls)} lần gọi công cụ`, value: `${fmtInt(a.tasks)} việc`, change: { text: a.errors ? `${a.errors} lỗi` : 'không lỗi', dir: a.errors ? 'down' as const : 'flat' as const } }))} />
        <h3 className={styles.miniTitle}>Công cụ MCP được gọi nhiều nhất</h3>
        <Leaderboard ariaLabel="Số lần gọi theo công cụ" items={s.tools.slice(0, 10).map((t) => ({
          key: t.tool, name: toolLabel(t.tool), sub: t.tool, value: `${fmtInt(t.n)} lần`,
          change: { text: t.failed ? `${t.failed} lỗi (${fmtPct(t.failed / t.n, 1)})` : 'không lỗi', dir: t.failed ? 'down' as const : 'flat' as const },
        }))} />
      </Section>
    </>
  );
}
