/**
 * Gràfiques SVG sense dependències. Es renderitzen al servidor i s'escalen al
 * contenidor (viewBox); els colors segueixen els tokens del tema, així que
 * funcionen igual en mode clar i fosc. El detall de cada punt és un <title>
 * (tooltip natiu).
 */

/** Ordre fix de colors categòrics (identitat = jugador, no posició). */
export const SERIES_COLORS = [
  'oklch(62% 0.17 45)',
  'oklch(58% 0.14 250)',
  'oklch(60% 0.15 152)',
  'oklch(60% 0.18 330)',
  'oklch(66% 0.14 95)',
  'oklch(58% 0.16 25)',
  'oklch(60% 0.12 200)',
  'oklch(56% 0.15 290)',
];

const W = 640;

interface LineSeries {
  name: string;
  color: string;
  values: number[];
  bold?: boolean;
}

/** Línies per ronda. `invert` posa el 1 a dalt (posicions). */
export function LineChart({
  labels,
  series,
  invert = false,
  height = 280,
  yLabel,
}: {
  labels: string[];
  series: LineSeries[];
  invert?: boolean;
  height?: number;
  yLabel?: string;
}) {
  const padL = 34, padR = 8, padT = 10, padB = 26;
  const all = series.flatMap((s) => s.values).filter((v) => v > 0 || !invert);
  if (all.length === 0 || labels.length === 0) return null;
  const lo = invert ? 1 : Math.min(0, ...all);
  const hi = Math.max(...all, lo + 1);
  const x = (i: number) => padL + (labels.length === 1 ? (W - padL - padR) / 2 : (i * (W - padL - padR)) / (labels.length - 1));
  const y = (v: number) => {
    const t = (v - lo) / (hi - lo);
    return padT + (invert ? t : 1 - t) * (height - padT - padB);
  };
  const ticks = invert
    ? Array.from({ length: Math.min(hi, 6) }, (_, i) => Math.round(1 + (i * (hi - 1)) / Math.max(1, Math.min(hi, 6) - 1)))
    : Array.from({ length: 5 }, (_, i) => Math.round(lo + (i * (hi - lo)) / 4));
  const labelEvery = Math.ceil(labels.length / 12);

  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full h-auto" role="img" aria-label={yLabel}>
      {[...new Set(ticks)].map((t) => (
        <g key={t}>
          <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="var(--color-border)" strokeWidth="1" />
          <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-ink-3)">{t}</text>
        </g>
      ))}
      {labels.map((l, i) =>
        i % labelEvery === 0 ? (
          <text key={l} x={x(i)} y={height - 8} textAnchor="middle" fontSize="11" fill="var(--color-ink-3)">{l}</text>
        ) : null
      )}
      {series.map((s) => {
        const pts = s.values.map((v, i) => ({ v, i })).filter(({ v }) => !invert || v > 0);
        return (
          <g key={s.name}>
            <polyline
              fill="none"
              stroke={s.color}
              strokeWidth={s.bold ? 3 : 2}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={pts.map(({ v, i }) => `${x(i)},${y(v)}`).join(' ')}
            />
            {pts.map(({ v, i }) => (
              <circle key={i} cx={x(i)} cy={y(v)} r={s.bold ? 4 : 3.5} fill={s.color} stroke="var(--color-surface)" strokeWidth="2">
                <title>{`${s.name} · ${labels[i]}: ${v}`}</title>
              </circle>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

/** Columnes (histogrames, evolució per ronda…). */
export function ColumnChart({
  items,
  height = 200,
  color = 'var(--color-accent)',
  highlight,
}: {
  items: Array<{ label: string; value: number; tip?: string }>;
  height?: number;
  color?: string;
  /** Índex de columna destacada (p. ex. la del màxim). */
  highlight?: number;
}) {
  if (items.length === 0) return null;
  const padL = 30, padR = 4, padT = 14, padB = 26;
  const max = Math.max(...items.map((i) => i.value), 1);
  const slot = (W - padL - padR) / items.length;
  const bw = Math.max(4, Math.min(48, slot - 2));
  const labelEvery = Math.ceil(items.length / 14);
  const h = height - padT - padB;

  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full h-auto" role="img">
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={padL} x2={W - padR} y1={padT + h * (1 - f)} y2={padT + h * (1 - f)} stroke="var(--color-border)" />
          <text x={padL - 6} y={padT + h * (1 - f) + 4} textAnchor="end" fontSize="11" fill="var(--color-ink-3)">
            {Math.round(max * f)}
          </text>
        </g>
      ))}
      {items.map((it, i) => {
        const bh = (it.value / max) * h;
        const cx = padL + slot * i + slot / 2;
        return (
          <g key={i}>
            <rect
              x={cx - bw / 2}
              y={padT + h - bh}
              width={bw}
              height={Math.max(bh, it.value > 0 ? 1 : 0)}
              rx="3"
              fill={highlight === i ? 'var(--color-win)' : color}
            >
              <title>{it.tip ?? `${it.label}: ${it.value}`}</title>
            </rect>
            {i % labelEvery === 0 && (
              <text x={cx} y={height - 8} textAnchor="middle" fontSize="11" fill="var(--color-ink-3)">{it.label}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Núvol de punts: valoració BARRUF (x) contra mitjana de punts (y). */
export function ScatterChart({ points, height = 260 }: { points: Array<{ name: string; x: number; y: number }>; height?: number }) {
  if (points.length < 3) return null;
  const padL = 40, padR = 10, padT = 10, padB = 28;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const sx = (v: number) => padL + ((v - x0) / Math.max(1, x1 - x0)) * (W - padL - padR);
  const sy = (v: number) => padT + (1 - (v - y0) / Math.max(1, y1 - y0)) * (height - padT - padB);

  // Recta de regressió
  const n = points.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  const sxx = xs.reduce((a, v) => a + (v - mx) ** 2, 0);
  const slope = sxx ? xs.reduce((a, v, i) => a + (v - mx) * (ys[i] - my), 0) / sxx : 0;
  const icpt = my - slope * mx;

  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full h-auto" role="img">
      <line x1={padL} x2={W - padR} y1={height - padB} y2={height - padB} stroke="var(--color-border)" />
      <line x1={padL} x2={padL} y1={padT} y2={height - padB} stroke="var(--color-border)" />
      {[x0, x1].map((v) => (
        <text key={v} x={sx(v)} y={height - 8} textAnchor="middle" fontSize="11" fill="var(--color-ink-3)">{v}</text>
      ))}
      {[y0, y1].map((v) => (
        <text key={v} x={padL - 6} y={sy(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-ink-3)">{Math.round(v)}</text>
      ))}
      {x1 > x0 && (
        <line x1={sx(x0)} y1={sy(slope * x0 + icpt)} x2={sx(x1)} y2={sy(slope * x1 + icpt)} stroke="var(--color-ink-3)" strokeDasharray="4 4" />
      )}
      {points.map((p) => (
        <circle key={p.name} cx={sx(p.x)} cy={sy(p.y)} r="5" fill="var(--color-p2)" stroke="var(--color-surface)" strokeWidth="2">
          <title>{`${p.name}: BARRUF ${p.x}, mitjana ${p.y.toFixed(0)}`}</title>
        </circle>
      ))}
    </svg>
  );
}
