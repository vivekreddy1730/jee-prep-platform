"use client";
/** Question palette for the current section, with the five NTA states and their counts. */
import type { QStatus } from "@/core/scoring";
import type { Entry, FlatItem } from "@/lib/exam/store";

export const STATUS_LABEL: Record<QStatus, string> = {
  not_visited: "Not visited",
  not_answered: "Not answered",
  answered: "Answered",
  marked: "Marked for review",
  answered_marked: "Answered & marked for review",
};
const ORDER: QStatus[] = ["answered", "not_answered", "not_visited", "marked", "answered_marked"];

export function countStatuses(items: FlatItem[], responses: Record<string, Entry>): Record<QStatus, number> {
  const c: Record<QStatus, number> = { not_visited: 0, not_answered: 0, answered: 0, marked: 0, answered_marked: 0 };
  for (const it of items) c[responses[it.qid]?.s ?? "not_visited"] += 1;
  return c;
}

export function Palette({
  items,
  responses,
  current,
  onJump,
}: {
  items: FlatItem[];
  responses: Record<string, Entry>;
  current: number;
  onJump: (index: number) => void;
}) {
  const counts = countStatuses(items, responses);
  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-2 gap-2 text-sm" aria-label="Status counts">
        {ORDER.map((s) => (
          <li key={s} className="flex items-center gap-2">
            <span className={`pal pal-${s} !h-8 !w-8 text-xs`} aria-hidden="true">
              {counts[s]}
            </span>
            <span>
              {STATUS_LABEL[s]} <span className="sr-only">: {counts[s]}</span>
            </span>
          </li>
        ))}
      </ul>
      <nav aria-label="Questions in this section">
        <ol className="grid grid-cols-5 gap-2">
          {items.map((it) => {
            const s = responses[it.qid]?.s ?? "not_visited";
            const flatIndex = it.number - 1;
            const isCurrent = flatIndex === current;
            return (
              <li key={it.qid}>
                <button
                  type="button"
                  onClick={() => onJump(flatIndex)}
                  className={`pal pal-${s} ${isCurrent ? "pal-current" : ""}`}
                  aria-label={`Question ${it.number}, ${STATUS_LABEL[s]}${isCurrent ? ", current question" : ""}`}
                  aria-current={isCurrent ? "true" : undefined}
                >
                  {it.number}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
