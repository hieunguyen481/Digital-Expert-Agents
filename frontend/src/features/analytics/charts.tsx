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

export interface PipeStep { key: string; label: string; value: number; parts: { label: string; value: number }[]; open: number; overdue: number }
export interface PipeEnd { key: string; label: string; value: number; color: string }

/** Thanh quy trình tín dụng: các bước theo đúng thứ tự, mỗi bước có số hồ sơ, trạng thái con và số bước quá hạn; cuối là kết quả. */
export function Pipeline({ steps, ends }: { steps: PipeStep[]; ends: PipeEnd[] }) {
  const max = Math.max(1, ...steps.map((s) => s.value), ...ends.map((e) => e.value));
  const endTotal = ends.reduce((a, e) => a + e.value, 0);
  return (
    <ol className={styles.pipe} aria-label="Hồ sơ theo bước của quy trình tín dụng">
      {steps.map((s, i) => (
        <li key={s.key} className={styles.pipeStep}>
          <span className={styles.pipeNo}>{String(i + 1).padStart(2, '0')}</span>
          <span className={styles.pipeLabel}>{s.label}</span>
          <b className={styles.pipeValue}>{int(s.value)}</b>
          <span className={styles.pipeBar} aria-hidden><i style={{ width: `${(s.value / max) * 100}%` }} /></span>
          <span className={`${styles.pipeSla} ${s.overdue ? styles.pipeLate : ''}`}>
            {s.open ? (s.overdue ? `${s.overdue}/${s.open} bước đang mở quá hạn` : `${s.open} bước đang mở, đúng hạn`) : 'Không có bước đang mở'}
          </span>
        </li>
      ))}
      <li className={styles.pipeEnd}>
        <span className={styles.pipeNo}>Kết thúc</span>
        <span className={styles.pipeLabel}>{int(endTotal)} hồ sơ đã có kết quả</span>
        {ends.map((e) => (
          <span key={e.key} className={styles.pipeEndRow}>
            <i style={{ background: e.color }} aria-hidden />
            <span>{e.label}</span>
            <b>{int(e.value)}</b>
            <small>{pctOf(e.value, endTotal)}</small>
          </span>
        ))}
      </li>
    </ol>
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

export interface HRow { key: string; label: string; sub?: string; value: number; valueText: string; note?: string; color: string; noteTone?: 'bad' }

/** Thanh ngang: nhãn bên trái, thanh dài theo giá trị, số bên phải; ghi chú nhỏ dưới số. */
export function HBars({ rows, ariaLabel }: { rows: HRow[]; ariaLabel: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={styles.hb} aria-label={ariaLabel}>
      {rows.map((r) => (
        <li key={r.key} className={styles.hbRow}>
          <span className={styles.hbLabel}><b title={r.label}>{r.label}</b>{r.sub && <small>{r.sub}</small>}</span>
          <span className={styles.hbTrack} aria-hidden><i style={{ width: `${(r.value / max) * 100}%`, background: r.color }} /></span>
          <span className={styles.hbVal}><b>{r.valueText}</b>{r.note && <small className={r.noteTone === 'bad' ? styles.down : undefined}>{r.note}</small>}</span>
        </li>
      ))}
    </ul>
  );
}
