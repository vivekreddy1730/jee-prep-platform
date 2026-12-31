"use client";
import { useEffect, useState } from "react";
import { formatRemaining } from "@/core/timer";

/** "Starts in 2d 03:15:09". Display only; the server decides when the test opens. */
export function Countdown({ to }: { to: string }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setLeft(Math.max(0, Date.parse(to) - Date.now()));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [to]);
  if (left === null) return null;
  if (left === 0) return <span className="text-sm font-semibold text-ok">Open now — refresh the page</span>;
  const days = Math.floor(left / 86_400_000);
  return (
    <span className="text-sm text-muted" aria-live="off">
      Starts in {days > 0 ? `${days}d ` : ""}
      {formatRemaining(left % 86_400_000)}
    </span>
  );
}

/** Big D : H : M : S tiles for the next-exam card. */
export function CountdownTiles({ to }: { to: string }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setLeft(Math.max(0, Date.parse(to) - Date.now()));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [to]);
  if (left === null) return <div className="h-[68px]" />;
  if (left === 0) return <span className="text-sm font-semibold text-ok">Open now — refresh the page</span>;
  const parts = [
    [Math.floor(left / 86_400_000), "days"],
    [Math.floor(left / 3_600_000) % 24, "hrs"],
    [Math.floor(left / 60_000) % 60, "min"],
    [Math.floor(left / 1000) % 60, "sec"],
  ] as const;
  return (
    <div className="flex gap-2" aria-label={`Starts in ${parts[0][0]} days ${parts[1][0]} hours ${parts[2][0]} minutes`}>
      {parts.map(([n, l]) => (
        <div key={l} className="min-w-[60px] rounded-2xl border border-line bg-surface2/80 px-2 py-1.5 text-center">
          <div className="text-grad text-2xl font-extrabold tabular-nums leading-tight">{String(n).padStart(2, "0")}</div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-muted">{l}</div>
        </div>
      ))}
    </div>
  );
}
