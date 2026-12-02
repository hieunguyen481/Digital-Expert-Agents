import { useState, type ReactNode } from 'react';
import styles from './analytics.module.css';

/*
 * Biểu đồ của trang Phân tích (SVG/HTML thuần, không thư viện). Màu theo ý nghĩa: đang xử lý dùng màu chủ đạo của app,
 * kết quả dùng màu ngữ nghĩa, so sánh benchmark dùng cặp xanh / hổ phách. Số luôn hiện bằng chữ; rê chuột hoặc Tab có chú giải.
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

function TipBody({ title, lines }: { title: ReactNode; lines: (ReactNode | null | undefined)[] }) {
  return <><b>{title}</b>{lines.filter(Boolean).map((l, i) => <span key={i} className={i ? styles.tipSub : undefined}>{l}</span>)}</>;
}

/** Nút chuyển chế độ dạng viên. */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className={styles.seg} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? styles.segOn : undefined} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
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
          <span className={styles.pipeParts}>{s.parts.filter((p) => p.value).map((p) => `${p.label} ${int(p.value)}`).join(' · ') || '—'}</span>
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
            <span>{e.label}</span>
            <span className={styles.pipeBar} aria-hidden><i style={{ width: `${(e.value / max) * 100}%`, background: e.color }} /></span>
            <b>{int(e.value)}</b>
          </span>
        ))}
      </li>
    </ol>
  );
}

/** Cột đứng: số ngay trên đầu cột, nhãn dưới chân. `valueLabels` để hiện số thật khi chiều cao theo thang log. */
export function Columns({ data, unit, ariaLabel, height = 200, axisNote, valueLabels }: { data: Datum[]; unit: string; ariaLabel: string; height?: number; axisNote?: string; valueLabels?: string[] }) {
  const { bind, node } = useTip();
  const max = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <div className={styles.chartBox} data-chart>
      <ol className={styles.cols} style={{ height }} aria-label={ariaLabel}>
        {data.map((d, i) => (
          <li key={d.key} className={styles.col} {...bind(<TipBody title={d.label} lines={valueLabels ? [d.detail] : [`${int(d.value)} ${unit} · ${pctOf(d.value, total)}`, d.detail]} />)}>
            <span className={styles.colValue}>{valueLabels ? (d.value ? valueLabels[i] : '') : d.value ? int(d.value) : ''}</span>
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

/** Một thanh 100% chia phần, % trong phần đủ rộng, chú thích có số bên dưới. */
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

export interface RankItem { key: string; name: string; sub?: string; value: string; note?: string; change?: { text: string; dir: 'up' | 'down' | 'flat' } }

/** Bảng xếp hạng 2 cột: số thứ tự, tên + dòng phụ, giá trị bên phải, chip tăng/giảm bên dưới. */
export function Leaderboard({ items, ariaLabel }: { items: RankItem[]; ariaLabel: string }) {
  return (
    <ol className={styles.lb} aria-label={ariaLabel} style={{ '--rows': Math.ceil(items.length / 2) } as React.CSSProperties}>
      {items.map((it, i) => (
        <li key={it.key} className={styles.lbRow}>
          <span className={styles.lbRank}>{i + 1}.</span>
          <span className={styles.lbName}><b title={it.name}>{it.name}</b>{it.sub && <small>{it.sub}</small>}</span>
          <span className={styles.lbVal}>
            <b>{it.value}</b>
            {it.change ? <small className={styles[it.change.dir]}>{it.change.dir === 'up' ? '↑' : it.change.dir === 'down' ? '↓' : ''}{it.change.text}</small>
              : it.note && <small>{it.note}</small>}
          </span>
        </li>
      ))}
    </ol>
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
      <ol className={`${styles.colLabels} ${styles.gcLabels}`} aria-hidden>
        {groups.map((g) => <li key={g.key}>{g.label}{g.sub && <small>{g.sub}</small>}</li>)}
      </ol>
      {node}
    </div>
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
          const fr = Math.max(0, Math.min(1, (v ?? 0) / max));
          return (
            <g {...bind(<TipBody title={`${it.label} · ${who}`} lines={[v == null ? '–' : it.format(v)]} />)}>
              <circle cx="70" cy="70" r={r} className={styles.ringTrack} />
              <circle cx="70" cy="70" r={r} className={`${styles.ringFill} ${cls}`} strokeDasharray={`${fr * C} ${C}`} transform="rotate(-90 70 70)" />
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
