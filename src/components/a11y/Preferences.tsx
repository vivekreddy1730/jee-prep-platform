"use client";
/**
 * Theme (light / dark / high contrast) and text size (A− / A+ up to 150%).
 * Default is Calm Academic Light; saved on this device and applied before paint by layout.tsx.
 */
import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "contrast";
const SCALES = [1, 1.125, 1.25, 1.375, 1.5];

export function Preferences({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useState<Theme>("light");
  const [scale, setScale] = useState(1);

  useEffect(() => {
    try {
      setTheme((localStorage.getItem("pref:theme") as Theme) || "light");
      setScale(Number(localStorage.getItem("pref:scale")) || 1);
    } catch {
      /* storage blocked */
    }
  }, []);

  const apply = (t: Theme, s: number) => {
    document.documentElement.dataset.theme = t;
    document.documentElement.style.setProperty("--font-scale", String(s));
    try {
      localStorage.setItem("pref:theme", t);
      localStorage.setItem("pref:scale", String(s));
    } catch {
      /* ignore */
    }
  };

  const step = (dir: 1 | -1) => {
    const i = SCALES.indexOf(scale);
    const next = SCALES[Math.min(SCALES.length - 1, Math.max(0, (i === -1 ? 0 : i) + dir))];
    setScale(next);
    apply(theme, next);
  };

  return (
    <div className="flex items-center gap-1.5" role="group" aria-label="Display settings">
      <button type="button" onClick={() => step(-1)} className="hidden min-h-tap min-w-tap rounded-lg border border-line bg-surface px-2 text-sm font-medium text-fg transition hover:bg-surface2 sm:inline-block" aria-label="Smaller text">
        A−
      </button>
      <button type="button" onClick={() => step(1)} className="hidden min-h-tap min-w-tap rounded-lg border border-line bg-surface px-2 text-base font-medium text-fg transition hover:bg-surface2 sm:inline-block" aria-label="Larger text">
        A+
      </button>
      {!compact && (
        <select
          aria-label="Colour theme"
          value={theme}
          onChange={(e) => {
            const t = e.target.value as Theme;
            setTheme(t);
            apply(t, scale);
          }}
          className="min-h-tap rounded-lg border border-line bg-surface px-2.5 text-sm font-medium text-fg"
        >
          <option value="light">Light</option>
          <option value="dark">Dark</option>
          <option value="contrast">High contrast</option>
        </select>
      )}
    </div>
  );
}

/** Inline script (runs before React) so the saved theme/size apply without a flash. */
export const PREFERENCES_BOOT_SCRIPT = `try{var t=localStorage.getItem('pref:theme')||'light';document.documentElement.dataset.theme=t;var s=localStorage.getItem('pref:scale');if(s)document.documentElement.style.setProperty('--font-scale',s);}catch(e){}`;
