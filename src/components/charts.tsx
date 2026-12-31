/**
 * Tiny dependency-free charts (SVG/CSS). Text-first: every chart also prints its numbers,
 * so it works with screen readers, in high-contrast mode and on slow phones.
 */
import type { ReactNode } from "react";

/** Horizontal bars with the value written next to each bar. */
export function BarList({
  rows,
  max,
  format = (v) => String(v),
  tone = () => "bg-brand",
}: {
  rows: { key: string; label: ReactNode; value: number; hint?: string }[];
  max?: number;
  format?: (v: number) => string;
  tone?: (row: { key: string; value: number }) => string;
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate">{r.label}</span>
            <span className="shrink-0 font-semibold tabular-nums">{format(r.value)}</span>
          </div>
          <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-bg" aria-hidden="true">
            <div className={`h-full rounded-full ${tone(r)}`} style={{ width: `${Math.max(0, Math.min(100, (Math.max(0, r.value) / top) * 100))}%` }} />
          </div>
          {r.hint && <div className="mt-0.5 text-xs text-muted">{r.hint}</div>}
        </li>
      ))}
    </ul>
  );
}

/** Line chart for score trends (values 0–100 by default). */
export function LineChart({
  points,
  height = 180,
  yMax = 100,
  yLabel = "%",
  series = [{ key: "value", label: "Score %", className: "stroke-brand", dotClass: "fill-brand" }],
}: {
  points: Record<string, number | string | null>[];
  height?: number;
  yMax?: number;
  yLabel?: string;
  series?: { key: string; label: string; className: string; dotClass: string }[];
}) {
  if (points.length === 0) return <p className="text-muted">No data yet.</p>;
  const w = 600;
  const pad = { l: 34, r: 12, t: 10, b: 24 };
  const iw = w - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - (Math.max(0, Math.min(yMax, v)) / yMax) * ih;
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${height}`} className="h-auto w-full" role="img" aria-label={`Trend chart, ${points.length} points`}>
        {[0, 25, 50, 75, 100].map((g) => (
          <g key={g}>
            <line x1={pad.l} x2={w - pad.r} y1={y((g / 100) * yMax)} y2={y((g / 100) * yMax)} className="stroke-line" strokeWidth={1} />
            <text x={pad.l - 6} y={y((g / 100) * yMax) + 4} textAnchor="end" className="fill-muted text-[11px]">
              {Math.round((g / 100) * yMax)}
              {g === 100 ? yLabel : ""}
            </text>
          </g>
        ))}
        {series.map((s) => {
          const pts = points.map((p, i) => (typeof p[s.key] === "number" ? `${x(i)},${y(p[s.key] as number)}` : null)).filter(Boolean);
          return (
            <g key={s.key}>
              <polyline points={pts.join(" ")} fill="none" className={s.className} strokeWidth={2.5} strokeLinejoin="round" />
              {points.map((p, i) =>
                typeof p[s.key] === "number" ? <circle key={i} cx={x(i)} cy={y(p[s.key] as number)} r={4} className={s.dotClass} /> : null,
              )}
            </g>
          );
        })}
        {points.map((p, i) => (
          <text key={i} x={x(i)} y={height - 6} textAnchor="middle" className="fill-muted text-[11px]">
            {String(p.short ?? i + 1)}
          </text>
        ))}
      </svg>
      {series.length > 1 && (
        <figcaption className="mt-1 flex flex-wrap gap-4 text-sm">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1">
              <svg width="18" height="8" aria-hidden="true">
                <line x1="0" x2="18" y1="4" y2="4" className={s.className} strokeWidth={3} />
              </svg>
              {s.label}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}

/** Vertical histogram (score distribution). */
export function Histogram({ buckets, highlight }: { buckets: { label: string; count: number; from: number; to: number }[]; highlight?: number }) {
  const max = Math.max(1, ...buckets.map((b) => b.count));
  return (
    <div>
      <div className="flex h-40 items-end gap-1" role="img" aria-label="Score distribution">
        {buckets.map((b) => {
          const mine = highlight !== undefined && highlight >= b.from && highlight <= b.to;
          return (
            <div key={b.label} className="flex h-full flex-1 flex-col items-center justify-end">
              <span className="text-xs tabular-nums text-muted">{b.count || ""}</span>
              <div className={`w-full rounded-t ${mine ? "bg-mark" : "bg-brand"}`} style={{ height: `${(b.count / max) * 100}%`, minHeight: b.count ? 4 : 0 }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1">
        {buckets.map((b) => (
          <span key={b.label} className="flex-1 truncate text-center text-[10px] text-muted">
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Accuracy cell colour for heatmaps (shape + number, not colour alone). */
export function heatClass(acc: number | null): string {
  if (acc === null) return "bg-bg text-muted";
  if (acc >= 80) return "bg-ok/25";
  if (acc >= 50) return "bg-amber-500/25";
  return "bg-bad/25";
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <div className="text-sm text-muted">{label}</div>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </div>
  );
}
