import { useState, type ReactNode } from 'react';
import styles from './analytics.module.css';

/*
 * Biểu đồ tối giản không khung (SVG/HTML thuần, không thư viện): donut, vòng tiến độ, cột, cột nhóm, ô vuông,
 * thanh 100%, lollipop, dumbbell. Số luôn hiện bằng chữ cạnh màu (không chỉ dựa vào màu); rê chuột hoặc Tab có chú giải.
 * Màu dùng biến --v1…--v7 (bảng đã kiểm tra mù màu, xem analytics.module.css).
 */

export interface Datum { key: string; label: string; value: number; color: string; detail?: string }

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

function TipBody({ title, lines }: { title: ReactNode; lines: ReactNode[] }) {
  return <><b>{title}</b>{lines.filter(Boolean).map((l, i) => <span key={i} className={i ? styles.tipSub : undefined}>{l}</span>)}</>;
}

/** Chú thích dạng danh sách: chấm màu, tên, số, %. */
function Legend({ data, unit, total }: { data: Datum[]; unit: string; total: number }) {
  return (
    <ul className={styles.legend}>
      {data.map((d) => (
        <li key={d.key}>
          <i className={styles.swatch} style={{ background: d.color }} aria-hidden />
          <span className={styles.legendLabel}>{d.label}</span>
          <b>{int(d.value)}</b>
          <small>{pctOf(d.value, total)}</small>
        </li>
      ))}
      <li className={styles.srOnly}>Đơn vị: {unit}</li>
    </ul>
  );
}

/** Donut ≤ 5 phần, số tổng ở giữa, chú thích bên cạnh. Khe 2px giữa các phần. */
export function Donut({ data, unit, center, ariaLabel }: { data: Datum[]; unit: string; center: { value: string; label: string }; ariaLabel: string }) {
  const { bind, node } = useTip();
  const total = data.reduce((a, d) => a + d.value, 0);
  const R = 70;
  const C = 2 * Math.PI * R;
  const gap = data.filter((d) => d.value).length > 1 ? 3 : 0;
  let acc = 0;
  return (
    <div className={styles.donutWrap} data-chart>
      <svg viewBox="0 0 180 180" className={styles.donut} role="img" aria-label={ariaLabel}>
        <circle cx="90" cy="90" r={R} className={styles.donutTrack} />
        {data.filter((d) => d.value).map((d) => {
          const len = (d.value / total) * C;
          const seg = (
            <circle
              key={d.key}
              cx="90" cy="90" r={R}
              className={styles.donutSeg}
              stroke={d.color}
              strokeDasharray={`${Math.max(0.5, len - gap)} ${C}`}
              strokeDashoffset={-acc}
              transform="rotate(-90 90 90)"
              {...bind(<TipBody title={d.label} lines={[`${int(d.value)} ${unit} · ${pctOf(d.value, total)}`, d.detail]} />)}
            />
          );
          acc += len;
          return seg;
        })}
        <text x="90" y="88" className={styles.donutValue}>{center.value}</text>
        <text x="90" y="108" className={styles.donutLabel}>{center.label}</text>
      </svg>
      <Legend data={data} unit={unit} total={total} />
      {node}
    </div>
  );
}

/** Vòng tiến độ đơn (tỷ lệ 0–1), số lớn ở giữa. */
export function Gauge({ value, label, sub, color }: { value: number | null; label: string; sub?: string; color: string }) {
  const R = 64;
  const C = 2 * Math.PI * R;
  const v = Math.max(0, Math.min(1, value ?? 0));
  return (
    <figure className={styles.gauge}>
      <svg viewBox="0 0 160 160" role="img" aria-label={`${label}: ${value == null ? 'chưa có' : pctOf(v, 1)}`}>
        <circle cx="80" cy="80" r={R} className={styles.ringTrack} />
        <circle cx="80" cy="80" r={R} className={styles.ringFill} stroke={color} strokeDasharray={`${v * C} ${C}`} transform="rotate(-90 80 80)" />
        <text x="80" y="86" className={styles.gaugeValue}>{value == null ? '–' : pctOf(v, 1)}</text>
      </svg>
      <figcaption><b>{label}</b>{sub && <span>{sub}</span>}</figcaption>
    </figure>
  );
}

export interface RingPair { key: string; label: string; multi: number | null; single: number | null; format: (v: number) => string; max?: number }

/** Cặp vòng đồng tâm: vòng ngoài = đội agent, vòng trong = mô hình đơn lẻ. */
export function RingPairs({ items }: { items: RingPair[] }) {
  const { bind, node } = useTip();
  return (
    <div className={styles.rings} data-chart>
      {items.map((it) => {
        const max = it.max ?? 1;
        const ring = (r: number, v: number | null, cls: string, who: string) => {
          const C = 2 * Math.PI * r;
          const f = Math.max(0, Math.min(1, (v ?? 0) / max));
          return (
            <g {...bind(<TipBody title={`${it.label} · ${who}`} lines={[v == null ? '–' : it.format(v)]} />)}>
              <circle cx="70" cy="70" r={r} className={styles.ringTrack} />
              <circle cx="70" cy="70" r={r} className={`${styles.ringFill} ${cls}`} strokeDasharray={`${f * C} ${C}`} transform="rotate(-90 70 70)" />
            </g>
          );
        };
        return (
          <figure key={it.key} className={styles.ringItem}>
            <svg viewBox="0 0 140 140" role="img" aria-label={`${it.label}: đội agent ${it.multi == null ? '–' : it.format(it.multi)}, mô hình đơn lẻ ${it.single == null ? '–' : it.format(it.single)}`}>
              {ring(58, it.multi, styles.strokeMulti, 'Đội agent')}
              {ring(42, it.single, styles.strokeSingle, 'Mô hình đơn lẻ')}
            </svg>
            <figcaption>
              <span className={styles.ringLabel}>{it.label}</span>
              <span className={styles.ringVals}>
                <b className={styles.inkMulti}>{it.multi == null ? '–' : it.format(it.multi)}</b>
                <span className={styles.inkSingle}>{it.single == null ? '–' : it.format(it.single)}</span>
              </span>
            </figcaption>
          </figure>
        );
      })}
      {node}
    </div>
  );
}

/** Cột đứng: số ngay trên đầu cột, nhãn dưới chân. Mỗi cột có màu riêng (theo ý nghĩa) hoặc cùng một màu. */
export function Columns({ data, unit, ariaLabel, height = 200, axisNote }: { data: Datum[]; unit: string; ariaLabel: string; height?: number; axisNote?: string }) {
  const { bind, node } = useTip();
  const max = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <div className={styles.chartBox} data-chart>
      <ol className={styles.cols} style={{ height }} aria-label={ariaLabel}>
        {data.map((d) => (
          <li key={d.key} className={styles.col} {...bind(<TipBody title={d.label} lines={[`${int(d.value)} ${unit} · ${pctOf(d.value, total)}`, d.detail]} />)}>
            <span className={styles.colValue}>{d.value ? int(d.value) : ''}</span>
            <span className={styles.colBar} style={{ height: `${d.value ? Math.max(1.5, (d.value / max) * 100) : 0}%`, background: d.color }} aria-hidden />
          </li>
        ))}
      </ol>
      <ol className={styles.colLabels} aria-hidden>
        {data.map((d) => <li key={d.key}>{d.label}</li>)}
      </ol>
      {axisNote && <div className={styles.axisNote}>{axisNote}</div>}
      {node}
    </div>
  );
}

export interface PairGroup { key: string; label: string; sub?: string; single: number | null; multi: number | null }

/** Cột nhóm 0–100%: mỗi nhóm hai cột (đội agent, mô hình đơn lẻ), số trên đầu cột. */
export function GroupedColumns({ groups, ariaLabel, height = 210 }: { groups: PairGroup[]; ariaLabel: string; height?: number }) {
  const { bind, node } = useTip();
  const f = (v: number | null) => (v == null ? '–' : pctOf(v, 1));
  return (
    <div className={styles.chartBox} data-chart>
      <div className={styles.gcPlot} style={{ height }}>
        {[25, 50, 75, 100].map((t) => <i key={t} className={styles.gcGrid} style={{ bottom: `${t}%` }}><em>{t}%</em></i>)}
        <ol className={styles.gc} aria-label={ariaLabel}>
          {groups.map((g) => (
            <li key={g.key} className={styles.gcGroup} {...bind(<TipBody title={`${g.label}${g.sub ? ` · ${g.sub}` : ''}`} lines={[`Đội agent ${f(g.multi)}`, `Mô hình đơn lẻ ${f(g.single)}`]} />)}>
              {(['multi', 'single'] as const).map((m) => (
                <span key={m} className={styles.gcCol}>
                  <span className={styles.colValue}>{f(g[m])}</span>
                  <span className={`${styles.colBar} ${m === 'multi' ? styles.fillMulti : styles.fillSingle}`} style={{ height: `${(g[m] ?? 0) * 100}%` }} aria-hidden />
                </span>
              ))}
            </li>
          ))}
        </ol>
      </div>
      <ol className={styles.colLabels} aria-hidden>
        {groups.map((g) => <li key={g.key}>{g.label}{g.sub && <small>{g.sub}</small>}</li>)}
      </ol>
      {node}
    </div>
  );
}

/** Lưới 10×10 ô: mỗi ô ≈ 1% tổng; chú thích có số thật. */
export function Waffle({ data, unit, ariaLabel }: { data: Datum[]; unit: string; ariaLabel: string }) {
  const { bind, node } = useTip();
  const total = data.reduce((a, d) => a + d.value, 0);
  // Phân 100 ô theo phần dư lớn nhất để tổng đúng 100.
  const raw = data.map((d) => (total ? (d.value / total) * 100 : 0));
  const cells = raw.map(Math.floor);
  let left = 100 - cells.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0 && data[i].value) { cells[i] += 1; left -= 1; } });
  const flat = data.flatMap((d, i) => Array.from({ length: cells[i] }, () => d));
  return (
    <div className={styles.waffleWrap} data-chart>
      <div className={styles.waffle} role="img" aria-label={ariaLabel}>
        {flat.map((d, i) => (
          <span key={i} className={styles.cell} style={{ background: d.color }} {...bind(<TipBody title={d.label} lines={[`${int(d.value)} ${unit} · ${pctOf(d.value, total)}`, d.detail]} />)} tabIndex={-1} />
        ))}
      </div>
      <Legend data={data} unit={unit} total={total} />
      {node}
    </div>
  );
}

/** Một thanh 100% chia phần, nhãn số đặt ngay trong/dưới từng phần. */
export function StackBar({ data, unit, ariaLabel }: { data: Datum[]; unit: string; ariaLabel: string }) {
  const { bind, node } = useTip();
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <div className={styles.chartBox} data-chart>
      <div className={styles.stack} role="img" aria-label={ariaLabel}>
        {data.filter((d) => d.value).map((d) => (
          <span key={d.key} className={styles.stackSeg} style={{ flexGrow: d.value, background: d.color }}
            {...bind(<TipBody title={d.label} lines={[`${int(d.value)} ${unit} · ${pctOf(d.value, total)}`, d.detail]} />)}>
            {d.value / total > 0.08 ? pctOf(d.value, total, 0) : ''}
          </span>
        ))}
      </div>
      <Legend data={data} unit={unit} total={total} />
      {node}
    </div>
  );
}

/** Lollipop ngang: que mảnh, đầu tròn có màu, số bên phải. */
export function Lollipop({ data, unit, ariaLabel }: { data: Datum[]; unit: string; ariaLabel: string }) {
  const { bind, node } = useTip();
  const max = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <div className={styles.chartBox} data-chart>
      <ul className={styles.lolli} aria-label={ariaLabel}>
        {data.map((d) => (
          <li key={d.key} className={styles.lolliRow} {...bind(<TipBody title={d.label} lines={[`${int(d.value)} ${unit} · ${pctOf(d.value, total)}`, d.detail]} />)}>
            <span className={styles.lolliLabel} title={d.label}>{d.label}</span>
            <span className={styles.lolliTrack} aria-hidden>
              <span className={styles.lolliStem} style={{ width: `${(d.value / max) * 100}%`, background: d.color }} />
              <span className={styles.lolliDot} style={{ left: `${(d.value / max) * 100}%`, background: d.color }} />
            </span>
            <span className={styles.lolliValue}>{int(d.value)}</span>
          </li>
        ))}
      </ul>
      {node}
    </div>
  );
}

/** Dumbbell 0–100%: chấm hổ phách = mô hình đơn lẻ, chấm xanh = đội agent; đoạn nối là chênh lệch. */
export function Dumbbell({ rows, ariaLabel, highlightWorse = false }: { rows: PairGroup[]; ariaLabel: string; highlightWorse?: boolean }) {
  const { bind, node } = useTip();
  const f = (v: number | null) => (v == null ? '–' : pctOf(v, 1));
  return (
    <div className={styles.chartBox} data-chart>
      <div className={styles.dbAxis} aria-hidden>
        <span />
        <span className={styles.dbTicks}>{[0, 25, 50, 75, 100].map((t) => <i key={t} style={{ left: `${t}%` }}>{t}%</i>)}</span>
        <span />
      </div>
      <ul className={styles.db} aria-label={ariaLabel}>
        {rows.map((r) => {
          const s = r.single ?? 0;
          const m = r.multi ?? 0;
          const worse = highlightWorse && r.single != null && r.multi != null && r.multi < r.single;
          const d = r.single != null && r.multi != null ? (r.multi - r.single) * 100 : null;
          return (
            <li key={r.key} className={`${styles.dbRow} ${worse ? styles.dbWorse : ''}`}
              {...bind(<TipBody title={r.label} lines={[`Đội agent ${f(r.multi)} · Mô hình đơn lẻ ${f(r.single)}`, d == null ? null : `Chênh lệch ${d >= 0 ? '+' : '−'}${Math.abs(d).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} điểm %`]} />)}>
              <span className={styles.dbLabel}>{r.label}{worse && <small>đội agent thấp hơn</small>}</span>
              <span className={styles.dbTrack} aria-hidden>
                {[25, 50, 75].map((t) => <i key={t} className={styles.dbGrid} style={{ left: `${t}%` }} />)}
                <span className={styles.dbLink} style={{ left: `${Math.min(s, m) * 100}%`, width: `${Math.abs(m - s) * 100}%` }} />
                {r.single != null && <span className={`${styles.dbDot} ${styles.fillSingle}`} style={{ left: `${s * 100}%` }} />}
                {r.multi != null && <span className={`${styles.dbDot} ${styles.fillMulti}`} style={{ left: `${m * 100}%` }} />}
              </span>
              <span className={styles.dbVals}><b className={styles.inkMulti}>{f(r.multi)}</b><span className={styles.inkSingle}>{f(r.single)}</span></span>
            </li>
          );
        })}
      </ul>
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

/** Khối biểu đồ không khung: tiêu đề nhỏ, ghi chú, nội dung. */
export function Block({ title, note, children, span = 1 }: { title: string; note?: string; children: ReactNode; span?: 1 | 2 | 3 }) {
  return (
    <section className={`${styles.block} ${span > 1 ? styles[`span${span}`] : ''}`}>
      <header className={styles.blockHead}><h3>{title}</h3>{note && <span>{note}</span>}</header>
      {children}
    </section>
  );
}

export function Kpi({ label, value, note, color }: { label: string; value: ReactNode; note?: ReactNode; color?: string }) {
  return (
    <div className={styles.kpi}>
      <dt><i style={{ background: color ?? 'var(--rule-strong)' }} aria-hidden />{label}</dt>
      <dd>{value}</dd>
      {note && <dd className={styles.kpiNote}>{note}</dd>}
    </div>
  );
}
