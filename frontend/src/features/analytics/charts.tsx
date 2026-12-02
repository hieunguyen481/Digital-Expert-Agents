import { useState, type ReactNode } from 'react';
import styles from './analytics.module.css';

/*
 * Biểu đồ của trang Phân tích (SVG/HTML thuần, không thư viện). Màu theo ý nghĩa: đang xử lý dùng màu chủ đạo của app,
 * kết quả dùng màu ngữ nghĩa, so sánh benchmark dùng cặp xanh / hổ phách. Số luôn hiện bằng chữ; rê chuột hoặc Tab có chú giải.
 */

export interface Datum { key: string; label: string; value: number; color: string; detail?: string; /** Màu chữ % trên nền nhạt. */ ink?: string }

interface Tip { x: number; y: number; text: ReactNode }

function useTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const at = (el: Element, x: number, y: number, text: ReactNode) => {
    const box = (el.closest('[data-chart]') as HTMLElement).getBoundingClientRect();
    setTip({ x: x - box.left, y: y - box.top, text });
  };
  const bind = (text: ReactNode) => ({
    tabIndex: 0,
    onMouseMove: (e: React.MouseEvent<Element>) => at(e.currentTarget, e.clientX, e.clientY, text),
    onMouseLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent<Element>) => {
      const r = e.currentTarget.getBoundingClientRect();
      at(e.currentTarget, r.left + r.width / 2, r.top, text);
    },
    onBlur: () => setTip(null),
  });
  const node = tip ? <div className={styles.tip} style={{ left: tip.x, top: tip.y }} role="status">{tip.text}</div> : null;
  return { bind, node };
}

const int = (v: number) => v.toLocaleString('vi-VN');
const pctOf = (v: number, total: number, digits = 1) =>
  total ? `${((v / total) * 100).toLocaleString('vi-VN', { maximumFractionDigits: digits })}%` : '–';

function TipBody({ title, lines }: { title: ReactNode; lines: (ReactNode | null | undefined)[] }) {
  return <><b>{title}</b>{lines.filter(Boolean).map((l, i) => <span key={i} className={i ? styles.tipSub : undefined}>{l}</span>)}</>;
}

export function Kpi({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'warn' }) {
  return (
    <div className={styles.kpi}>
      <dt>{label}</dt>
      <dd className={tone === 'warn' ? styles.kpiWarn : undefined}>{value}</dd>
      {note && <dd className={styles.kpiNote}>{note}</dd>}
    </div>
  );
}

/** Một thanh 100% chia phần, % trong phần đủ rộng, chú thích có số bên dưới. */
export function StackBar({ data, unit, ariaLabel }: { data: Datum[]; unit: string; ariaLabel: string }) {
  const { bind, node } = useTip();
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <div className={styles.chartBox} data-chart>
      <div className={styles.stack} role="img" aria-label={ariaLabel}>
        {data.filter((d) => d.value).map((d) => (
          <span key={d.key} className={styles.stackSeg} style={{ flexGrow: d.value, background: d.color, ...(d.ink ? { color: d.ink, textShadow: 'none' } : {}) }}
            {...bind(<TipBody title={d.label} lines={[`${int(d.value)} ${unit} · ${pctOf(d.value, total)}`, d.detail]} />)}>
            {d.value / total > 0.08 ? pctOf(d.value, total, 0) : ''}
          </span>
        ))}
      </div>
      <ul className={styles.legend}>
        {data.map((d) => (
          <li key={d.key}>
            <i className={styles.swatch} style={{ background: d.color }} aria-hidden />
            <span className={styles.legendLabel}>{d.label}</span>
            <b>{int(d.value)}</b>
            <small>{pctOf(d.value, total)}</small>
          </li>
        ))}
      </ul>
      {node}
    </div>
  );
}

/** Chấm theo hàng: mỗi hàng một ca, hai chấm có nhãn số phía trên, lưới dọc mảnh, cột chênh lệch bên phải. */
export function DotRows({ rows, ariaLabel }: { rows: { key: string; label: string; single: number | null; multi: number | null }[]; ariaLabel: string }) {
  const { bind, node } = useTip();
  const f = (v: number | null) => (v == null ? '–' : pctOf(v, 1));
  return (
    <div className={styles.chartBox} data-chart>
      <div className={styles.drHead} aria-hidden>
        <span>Hồ sơ</span>
        <span className={styles.drTicks}>{[0, 25, 50, 75, 100].map((t) => <i key={t} style={{ left: `${t}%` }}>{t}%</i>)}</span>
        <span>Chênh lệch</span>
      </div>
      <ol className={styles.dr} aria-label={ariaLabel}>
        {rows.map((r, i) => {
          const d = r.single != null && r.multi != null ? (r.multi - r.single) * 100 : null;
          return (
            <li key={r.key} className={styles.drRow} {...bind(<TipBody title={r.label} lines={[`Đội agent ${f(r.multi)}`, `Mô hình đơn lẻ ${f(r.single)}`]} />)}>
              <span className={styles.drLabel}><em>{i + 1}</em>{r.label}</span>
              <span className={styles.drTrack} aria-hidden>
                {[25, 50, 75].map((t) => <i key={t} className={styles.drGrid} style={{ left: `${t}%` }} />)}
                <span className={styles.drLink} style={{ left: `${Math.min(r.single ?? 0, r.multi ?? 0) * 100}%`, width: `${Math.abs((r.multi ?? 0) - (r.single ?? 0)) * 100}%` }} />
                {r.single != null && <span className={styles.drDot} style={{ left: `${r.single * 100}%` }}><b className={styles.inkSingle}>{f(r.single)}</b><i className={styles.fillSingle} /></span>}
                {r.multi != null && <span className={styles.drDot} style={{ left: `${r.multi * 100}%` }}><b className={styles.inkMultiStrong}>{f(r.multi)}</b><i className={styles.fillMulti} /></span>}
              </span>
              <span className={`${styles.drDelta} ${d == null ? '' : d > 0 ? styles.up : d < 0 ? styles.down : styles.flat}`}>
                {d == null ? '–' : `${d > 0 ? '↑' : d < 0 ? '↓' : ''}${Math.abs(d).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}`}
              </span>
            </li>
          );
        })}
      </ol>
      {node}
    </div>
  );
}

export function PairLegend() {
  return (
    <ul className={styles.pairLegend}>
      <li><i className={`${styles.legendDot} ${styles.fillMulti}`} aria-hidden />Đội agent</li>
      <li><i className={`${styles.legendDot} ${styles.fillSingle}`} aria-hidden />Mô hình đơn lẻ</li>
    </ul>
  );
}

/** Vòng tỷ lệ 0–1, số lớn ở giữa, nhãn dưới. */
export function Gauge({ value, label, sub, color }: { value: number | null; label: string; sub?: string; color: string }) {
  const R = 52;
  const C = 2 * Math.PI * R;
  const v = Math.max(0, Math.min(1, value ?? 0));
  return (
    <figure className={styles.gauge}>
      <svg viewBox="0 0 128 128" role="img" aria-label={`${label}: ${value == null ? 'chưa có' : pctOf(v, 1)}`}>
        <circle cx="64" cy="64" r={R} className={styles.gaugeTrack} />
        <circle cx="64" cy="64" r={R} className={styles.gaugeFill} stroke={color} strokeDasharray={`${v * C} ${C}`} transform="rotate(-90 64 64)" />
        <text x="64" y="70" className={styles.gaugeValue}>{value == null ? '–' : pctOf(v, 1)}</text>
      </svg>
      <figcaption><b>{label}</b>{sub && <span>{sub}</span>}</figcaption>
    </figure>
  );
}

export interface VCol { key: string; label: string; value: number; color: string; valueText?: string; badge?: string; sub?: string; subTone?: 'bad'; detail?: string }

/** Cột đứng: số trên đầu cột, nhãn dưới chân, nhãn nổi bật (badge) trên cột cần chú ý, một dòng phụ dưới nhãn. */
export function VColumns({ cols, ariaLabel, height = 260, unit }: { cols: VCol[]; ariaLabel: string; height?: number; unit: string }) {
  const { bind, node } = useTip();
  const max = Math.max(1, ...cols.map((c) => c.value));
  return (
    <div className={styles.chartBox} data-chart>
      <ol className={styles.vc} style={{ height }} aria-label={ariaLabel}>
        {cols.map((c) => (
          <li key={c.key} className={styles.vcCol} {...bind(<TipBody title={c.label} lines={[`${int(c.value)} ${unit}`, c.detail]} />)}>
            {c.badge && <span className={styles.vcBadge}>{c.badge}</span>}
            <span className={styles.vcValue}>{c.valueText ?? int(c.value)}</span>
            <span className={styles.vcBar} style={{ height: `${(c.value / max) * 100}%`, background: c.color }} aria-hidden />
          </li>
        ))}
      </ol>
      <ol className={styles.vcLabels} aria-hidden>
        {cols.map((c) => (
          <li key={c.key}>
            <b>{c.label}</b>
            {c.sub && <small className={c.subTone === 'bad' ? styles.down : undefined}>{c.sub}</small>}
          </li>
        ))}
      </ol>
      {node}
    </div>
  );
}

export interface LineSeries { key: string; label: string; color: string; values: number[] }

/** Biểu đồ đường SVG: lưới ngang mảnh, chấm tại mỗi điểm, số tại điểm cuối, chú giải theo cột dọc khi rê chuột. */
export function LineChart({ xLabels, series, ariaLabel, height = 220, unit }: { xLabels: string[]; series: LineSeries[]; ariaLabel: string; height?: number; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const pad = { l: 34, r: 40, t: 16, b: 28 };
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const top = Math.ceil(max / 10) * 10 || 10;
  const n = xLabels.length;
  const x = (i: number) => pad.l + (n <= 1 ? 0 : (i * (W - pad.l - pad.r)) / (n - 1));
  const y = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const ticks = [0, top / 2, top];
  return (
    <div className={styles.chartBox}>
      <svg viewBox={`0 0 ${W} ${H}`} className={styles.line} role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className={styles.lineGrid} />
            <text x={pad.l - 8} y={y(t) + 4} className={styles.lineTick} textAnchor="end">{int(t)}</text>
          </g>
        ))}
        {xLabels.map((l, i) => <text key={l} x={x(i)} y={H - 8} className={styles.lineTick} textAnchor="middle">{l}</text>)}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} className={styles.lineCross} />}
        {series.map((s) => (
          <g key={s.key}>
            <path d={s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ')} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 5 : 3.5} fill={s.color} stroke="#fff" strokeWidth={1.5} />)}
            <text x={x(n - 1) + 8} y={y(s.values[n - 1] ?? 0) + 4} className={styles.lineEnd} fill={s.color}>{int(s.values[n - 1] ?? 0)}</text>
          </g>
        ))}
        {xLabels.map((l, i) => (
          <rect key={`h${l}`} x={x(i) - (W - pad.l - pad.r) / Math.max(1, n - 1) / 2} y={pad.t} width={(W - pad.l - pad.r) / Math.max(1, n - 1)} height={H - pad.t - pad.b}
            fill="transparent" onMouseEnter={() => setHover(i)} tabIndex={0} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
            aria-label={`${l}: ${series.map((s) => `${s.label} ${s.values[i]}`).join(', ')}`} />
        ))}
      </svg>
      {hover != null && (
        <div className={styles.tip} style={{ left: `${(x(hover) / W) * 100}%`, top: 0 }} role="status">
          <b>{xLabels[hover]}</b>
          {series.map((s) => <span key={s.key} className={styles.tipSub}>{s.label}: {int(s.values[hover] ?? 0)} {unit}</span>)}
        </div>
      )}
      <ul className={styles.legend}>
        {series.map((s) => <li key={s.key}><i className={styles.swatch} style={{ background: s.color }} aria-hidden /><span className={styles.legendLabel}>{s.label}</span><b>{int(s.values.reduce((a, b) => a + b, 0))}</b></li>)}
      </ul>
    </div>
  );
}
