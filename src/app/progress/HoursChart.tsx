/** Bars for hours with a target tick on each bar; numbers printed for screen readers and small screens. */
export function HoursChart({ bars }: { bars: { label: string; value: number; target: number; good: boolean }[] }) {
  if (!bars.length) return <p className="text-muted">No data yet.</p>;
  const max = Math.max(1, ...bars.map((b) => Math.max(b.value, b.target)));
  return (
    <div>
      <div className="flex h-40 items-end gap-1" role="img" aria-label={bars.map((b) => `${b.label}: ${b.value} of ${b.target} hours`).join("; ")}>
        {bars.map((b, i) => (
          <div key={i} className="relative flex h-full flex-1 flex-col items-center justify-end" title={`${b.label}: ${b.value} h of ${b.target} h`}>
            <span className="text-[9px] tabular-nums text-muted">{b.value || ""}</span>
            <div className={`w-full rounded-t ${b.good ? "bg-ok" : "bg-brand/70"}`} style={{ height: `${(b.value / max) * 100}%`, minHeight: b.value ? 2 : 0 }} />
            {b.target > 0 && <div className="absolute left-0 right-0 border-t-2 border-dashed border-mark" style={{ bottom: `${(b.target / max) * 100}%` }} />}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1">
        {bars.map((b, i) => (
          <span key={i} className="flex-1 truncate text-center text-[9px] text-muted">
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}
