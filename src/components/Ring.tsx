/** Progress ring (SVG, gradient stroke, animates in) with the number in the middle. Text label for screen readers. */
const GRADS: Record<string, [string, string]> = {
  brand: ["rgb(var(--brand))", "rgb(var(--mark))"],
  ok: ["rgb(var(--ok))", "rgb(var(--accent))"],
  mark: ["rgb(var(--mark))", "rgb(var(--brand2))"],
  bad: ["rgb(var(--gold))", "rgb(var(--bad))"],
};

export function Ring({ value, size = 88, stroke = 9, label, sub, tone = "brand" }: { value: number; size?: number; stroke?: number; label: string; sub?: string; tone?: "brand" | "ok" | "mark" | "bad" }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  const id = `ring-${tone}`;
  const [a, b] = GRADS[tone];
  return (
    <figure className="flex flex-col items-center gap-1" role="img" aria-label={`${label}: ${Math.round(v)}%${sub ? `, ${sub}` : ""}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="ring-anim drop-shadow-[0_0_10px_rgb(var(--brand)/0.25)]">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={a} />
            <stop offset="100%" stopColor={b} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} className="stroke-surface2" strokeWidth={stroke} fill="none" />
        {v > 0 && <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(v / 100) * c} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />}
        <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="fill-fg font-extrabold" style={{ fontSize: Math.max(13, size * 0.22) }}>
          {Math.round(v)}%
        </text>
      </svg>
      <figcaption className="text-center text-xs font-semibold">
        {label}
        {sub && <div className="font-normal text-muted">{sub}</div>}
      </figcaption>
    </figure>
  );
}
