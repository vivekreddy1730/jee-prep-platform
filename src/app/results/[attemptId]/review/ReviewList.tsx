"use client";
/** Review mode: filter questions, see solutions, tag mistakes, save to the Error Notebook. */
import { useMemo, useState } from "react";
import { MathText } from "@/components/math/MathText";
import { Alert, Badge, Button, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/client-api";
import { fmtSeconds, MISTAKE_LABEL, MISTAKE_TYPES, OUTCOME_TEXT, OUTCOME_TONE, subjectName } from "@/lib/labels";
import type { ReviewQuestion } from "@/lib/review";
import type { Answer, AnswerKey } from "@/core/scoring";

type Filter = "all" | "wrong" | "unattempted" | "correct";

export function ReviewList({ attemptId, questions, isStudent }: { attemptId: string; questions: ReviewQuestion[]; isStudent: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [subject, setSubject] = useState("");
  const [items, setItems] = useState(questions);
  const subjects = useMemo(() => [...new Set(questions.map((q) => q.subject))], [questions]);
  const shown = items.filter(
    (q) =>
      (!subject || q.subject === subject) &&
      (filter === "all" ||
        (filter === "wrong" && (q.outcome === "wrong" || q.outcome === "partial")) ||
        (filter === "unattempted" && q.outcome === "unattempted") ||
        (filter === "correct" && q.outcome === "correct")),
  );
  const count = (f: Filter) =>
    f === "all" ? items.length : items.filter((q) => (f === "wrong" ? q.outcome === "wrong" || q.outcome === "partial" : q.outcome === f)).length;

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-2" role="group" aria-label="Filter questions">
        {(["all", "wrong", "unattempted", "correct"] as Filter[]).map((f) => (
          <Button key={f} variant={filter === f ? "primary" : "secondary"} onClick={() => setFilter(f)} aria-pressed={filter === f}>
            {{ all: "All", wrong: "Wrong", unattempted: "Not attempted", correct: "Correct" }[f]} ({count(f)})
          </Button>
        ))}
        <label className="ml-auto flex items-center gap-2">
          <span className="text-sm text-muted">Subject</span>
          <Select value={subject} onChange={(e) => setSubject(e.target.value)} className="w-auto">
            <option value="">All</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {subjectName(s)}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {shown.length === 0 && <Alert>No questions match this filter.</Alert>}
      {shown.map((q) => (
        <QuestionCard key={q.id} q={q} attemptId={attemptId} isStudent={isStudent} onChange={(nq) => setItems((all) => all.map((x) => (x.id === nq.id ? nq : x)))} />
      ))}
    </div>
  );
}

function keysOf(a: Answer | AnswerKey | null): string[] {
  return a && "keys" in a ? a.keys.map((k) => k.toUpperCase()) : [];
}

function valueText(a: Answer | AnswerKey | null): string {
  if (!a) return "—";
  if ("keys" in a) return a.keys.join(", ") || "—";
  if ("min" in a) return `${a.min} to ${a.max}`;
  return String(a.value);
}

function QuestionCard({ q, attemptId, isStudent, onChange }: { q: ReviewQuestion; attemptId: string; isStudent: boolean; onChange: (q: ReviewQuestion) => void }) {
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [panel, setPanel] = useState<"" | "note" | "doubt">("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const yours = keysOf(q.yourAnswer);
  const correct = keysOf(q.correctAnswer);
  const wentWrong = q.outcome === "wrong" || q.outcome === "partial" || q.outcome === "unattempted";

  async function tag(mistakeType: string) {
    setMsg(null);
    try {
      await api(`/api/attempts/${attemptId}/mistakes`, { method: "PATCH", json: { items: [{ questionId: q.id, mistakeType: mistakeType || null }] } });
      onChange({ ...q, mistakeType: mistakeType || null });
      setMsg({ kind: "ok", text: "Saved." });
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    }
  }

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      if (panel === "note") {
        await api("/api/mistakes", { method: "POST", json: { questionId: q.id, attemptId, note: text, mistakeType: q.mistakeType } });
        onChange({ ...q, inNotebook: true });
        setMsg({ kind: "ok", text: "Saved to your Error Notebook. It will remind you to revisit it in 3 days." });
      } else {
        await api("/api/doubts", { method: "POST", json: { questionId: q.id, attemptId, body: text } });
        setMsg({ kind: "ok", text: "Doubt sent to your faculty. You will see the reply under Doubts." });
      }
      setPanel("");
      setText("");
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="rounded-xl border border-line bg-surface p-4 sm:p-5" aria-labelledby={`q-${q.id}`}>
      <header className="mb-3 flex flex-wrap items-center gap-2 border-b border-line pb-2">
        <h2 id={`q-${q.id}`} className="font-semibold">
          {q.label}
        </h2>
        <Badge tone={OUTCOME_TONE[q.outcome ?? "unattempted"]}>{OUTCOME_TEXT[q.outcome ?? "unattempted"]}</Badge>
        <span className="text-sm text-muted">
          {q.marks !== null ? `${q.marks > 0 ? "+" : ""}${q.marks} marks` : ""} · {fmtSeconds(q.timeSpent)} · {q.difficulty}
          {q.chapter ? ` · ${q.chapter}` : ""}
          {q.topic ? ` → ${q.topic}` : ""}
        </span>
      </header>

      <MathText text={q.body} />
      {q.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={q.imageUrl} alt="Figure for this question" className="mt-2 max-h-72 max-w-full rounded border border-line bg-white" loading="lazy" />
      )}

      {q.type === "numerical" ? (
        <dl className="mt-3 grid grid-cols-[auto,1fr] gap-x-3 gap-y-1">
          <dt className="text-muted">Your answer</dt>
          <dd className={q.outcome === "correct" ? "font-semibold text-ok" : q.outcome === "wrong" ? "font-semibold text-bad" : ""}>{valueText(q.yourAnswer)}</dd>
          <dt className="text-muted">Correct answer</dt>
          <dd className="font-semibold text-ok">{valueText(q.correctAnswer)}</dd>
        </dl>
      ) : (
        <ul className="mt-3 space-y-2">
          {q.options.map((o) => {
            const isCorrect = correct.includes(o.key);
            const isYours = yours.includes(o.key);
            return (
              <li
                key={o.key}
                className={`flex items-start gap-3 rounded-lg border-2 p-2 ${isCorrect ? "border-ok bg-ok/10" : isYours ? "border-bad bg-bad/10" : "border-line"}`}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line font-semibold">{o.key}</span>
                <MathText text={o.text} className="flex-1" />
                <span className="shrink-0 text-sm font-semibold">
                  {isCorrect && <span className="text-ok">✓ Correct</span>}
                  {isYours && !isCorrect && <span className="text-bad">✗ Your choice</span>}
                  {isYours && isCorrect && <span className="ml-1 text-ok">(your choice)</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {q.solution && (
        <details className="mt-3 rounded-lg bg-bg p-3" open={wentWrong}>
          <summary className="cursor-pointer font-semibold">Solution</summary>
          <MathText text={q.solution} className="mt-2" />
        </details>
      )}

      {isStudent && (
        <div className="no-print mt-3 flex flex-wrap items-center gap-2">
          {wentWrong && (
            <label className="flex items-center gap-2">
              <span className="text-sm">Why did it go wrong?</span>
              <Select value={q.mistakeType ?? ""} onChange={(e) => tag(e.target.value)} className="w-auto">
                <option value="">Choose…</option>
                {MISTAKE_TYPES.map((m) => (
                  <option key={m} value={m}>
                    {MISTAKE_LABEL[m]}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <Button variant="secondary" onClick={() => setPanel(panel === "note" ? "" : "note")} aria-expanded={panel === "note"}>
            {q.inNotebook ? "In notebook ✓ (update note)" : "Save to Error Notebook"}
          </Button>
        </div>
      )}
      {panel && (
        <div className="mt-3 space-y-2">
          <label htmlFor={`t-${q.id}`} className="block font-medium">
            {panel === "note" ? "Your note (what to remember next time)" : "Your doubt (what is not clear?)"}
          </label>
          <Textarea id={`t-${q.id}`} rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} />
          <div className="flex gap-2">
            <Button onClick={submit} disabled={busy || (panel === "doubt" && text.trim().length < 3)}>
              {panel === "note" ? "Save" : "Send doubt"}
            </Button>
            <Button variant="ghost" onClick={() => setPanel("")}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {msg && (
        <p role={msg.kind === "error" ? "alert" : "status"} className={`mt-2 text-sm ${msg.kind === "error" ? "text-bad" : "text-ok"}`}>
          {msg.text}
        </p>
      )}
    </article>
  );
}
