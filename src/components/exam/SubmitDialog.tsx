"use client";
/** Final confirmation with a per-section summary, as in the NTA interface. */
import { useEffect, useRef } from "react";
import type { PaperSection } from "@/core/paper";
import type { Entry, FlatItem } from "@/lib/exam/store";
import { countStatuses } from "./Palette";

export function SubmitDialog({
  sections,
  flat,
  responses,
  onCancel,
  onConfirm,
  busy,
}: {
  sections: PaperSection[];
  flat: FlatItem[];
  responses: Record<string, Entry>;
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  const rows = sections.map((s, i) => ({ title: s.title, total: s.questions.length, c: countStatuses(flat.filter((f) => f.sectionIndex === i), responses) }));
  const all = countStatuses(flat, responses);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="submit-title">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-surface p-5 shadow-xl">
        <h2 id="submit-title" className="text-xl font-bold">
          Submit the test?
        </h2>
        <p className="mt-1 text-muted">You cannot change your answers after submitting.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm [&_td]:border-t [&_td]:border-line [&_td]:px-2 [&_td]:py-2 [&_th]:px-2 [&_th]:py-2 [&_th]:text-left">
            <thead>
              <tr>
                <th>Section</th>
                <th>Questions</th>
                <th>Answered</th>
                <th>Not answered</th>
                <th>Marked</th>
                <th>Answered &amp; marked</th>
                <th>Not visited</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.title}>
                  <td>{r.title}</td>
                  <td>{r.total}</td>
                  <td>{r.c.answered}</td>
                  <td>{r.c.not_answered}</td>
                  <td>{r.c.marked}</td>
                  <td>{r.c.answered_marked}</td>
                  <td>{r.c.not_visited}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td>Total</td>
                <td>{flat.length}</td>
                <td>{all.answered}</td>
                <td>{all.not_answered}</td>
                <td>{all.marked}</td>
                <td>{all.answered_marked}</td>
                <td>{all.not_visited}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted">Answered and “answered &amp; marked for review” questions will be evaluated.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onCancel} disabled={busy} className="min-h-tap rounded-lg border border-line px-4">
            Go back to the test
          </button>
          <button type="button" onClick={onConfirm} disabled={busy} className="min-h-tap rounded-lg bg-bad px-4 font-semibold text-white">
            {busy ? "Submitting…" : "Yes, submit"}
          </button>
        </div>
      </div>
    </div>
  );
}
