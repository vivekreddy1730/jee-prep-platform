"use client";
/** Take a quiz (answers kept on the device until submitted), then see results with solutions. */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MathText } from "@/components/math/MathText";
import { Alert, Badge, Button, Card, Input } from "@/components/ui";

type Answer = { keys: string[] } | { value: string } | null;
type Key = { keys: string[] } | { value: number } | { min: number; max: number };
interface Q {
  id: string;
  type: "single" | "multi" | "numerical";
  question: string;
  options: { key: string; text: string }[];
  difficulty: string;
  label: string;
  chapter: string;
  topic: string;
  answer?: Key;
  solution?: string;
}
interface Quiz {
  id: string;
  submitted: boolean;
  attempt: { correct: number; total: number; score: number; answers: Record<string, Answer>; results: { id: string; outcome: string; marks: number }[] } | null;
  questions: Q[];
}

const keyText = (k: Key | Answer | undefined) => (!k ? "—" : "keys" in k ? k.keys.join(", ") || "—" : "min" in k ? `${k.min} to ${k.max}` : String(k.value));

export function QuizRunner({ quiz, readOnly }: { quiz: Quiz; readOnly: boolean }) {
  const router = useRouter();
  const store = `quiz:${quiz.id}`;
  const [answers, setAnswers] = useState<Record<string, Answer>>(quiz.attempt?.answers ?? {});
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (quiz.submitted) return;
    try {
      const saved = localStorage.getItem(store);
      if (saved) setAnswers(JSON.parse(saved));
    } catch {}
  }, [quiz.submitted, store]);
  const save = (a: Record<string, Answer>) => {
    setAnswers(a);
    try {
      localStorage.setItem(store, JSON.stringify(a));
    } catch {}
  };

  async function submit() {
    const blank = quiz.questions.filter((q) => !answers[q.id]).length;
    if (blank && !confirm(`${blank} question${blank === 1 ? " is" : "s are"} not answered. Submit anyway?`)) return;
    setBusy(true);
    setErr("");
    const res = await fetch(`/api/quiz/${quiz.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers }) });
    setBusy(false);
    if (!res.ok) return setErr((await res.json().catch(() => null))?.error?.message ?? "Could not submit. Check the internet and try again.");
    try {
      localStorage.removeItem(store);
    } catch {}
    router.refresh();
  }

  if (quiz.submitted && quiz.attempt) {
    const res = new Map(quiz.attempt.results.map((r) => [r.id, r]));
    const pct = Math.round((quiz.attempt.correct / quiz.attempt.total) * 100);
    return (
      <div className="space-y-4">
        <Card>
          <p className="text-2xl font-extrabold">
            {quiz.attempt.correct} / {quiz.attempt.total} correct · {quiz.attempt.score} marks
          </p>
          <p className="mt-1">{pct >= 80 ? "Excellent! These topics are strong. 🌟" : pct >= 50 ? "Good work — read the solutions of the ones you missed. 💪" : "Every miss here is a mark saved in the real exam. Go through each solution once. 📖"}</p>
        </Card>
        {quiz.questions.map((q, n) => {
          const r = res.get(q.id);
          const tone = r?.outcome === "correct" ? "ok" : r?.outcome === "partial" ? "brand" : r?.outcome === "wrong" ? "bad" : "neutral";
          return (
            <Card key={q.id}>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                <b>Q{n + 1}</b>
                <Badge tone={tone}>{r?.outcome === "unattempted" ? "Not answered" : r?.outcome}</Badge>
                <Badge tone={q.label.startsWith("PYQ") ? "ok" : q.label.startsWith("AI") ? "mark" : "neutral"}>{q.label}</Badge>
                <span className="text-muted">
                  {q.chapter}
                  {q.topic ? ` · ${q.topic}` : ""} · {q.difficulty}
                </span>
              </div>
              <MathText text={q.question} />
              {q.options.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {q.options.map((o) => {
                    const right = q.answer && "keys" in q.answer && q.answer.keys.includes(o.key);
                    const mine = (answers[q.id] as { keys?: string[] } | null)?.keys?.includes(o.key);
                    return (
                      <li key={o.key} className={`flex gap-2 rounded-lg border-2 p-2 ${right ? "border-ok bg-ok/10" : mine ? "border-bad bg-bad/10" : "border-line"}`}>
                        <b>{o.key}.</b> <MathText as="span" text={o.text} />
                        {right && <span className="ml-auto text-sm font-semibold text-ok">✓</span>}
                        {mine && !right && <span className="ml-auto text-sm font-semibold text-bad">your answer</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {q.type === "numerical" && (
                <p className="mt-2 text-sm">
                  Your answer: <b>{keyText(answers[q.id])}</b> · Correct: <b className="text-ok">{keyText(q.answer)}</b>
                </p>
              )}
              {q.solution && (
                <details className="mt-2 rounded-lg bg-bg p-3" open={r?.outcome !== "correct"}>
                  <summary className="cursor-pointer font-semibold">Step-by-step solution</summary>
                  <MathText text={q.solution} className="mt-2" />
                </details>
              )}
            </Card>
          );
        })}
      </div>
    );
  }

  if (readOnly) return <Alert>Not attempted yet.</Alert>;
  const q = quiz.questions[i];
  const a = answers[q.id] ?? null;
  const keys = a && "keys" in a ? a.keys : [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Questions">
        {quiz.questions.map((x, n) => (
          <button key={x.id} type="button" onClick={() => setI(n)} aria-current={n === i} className={`h-10 w-10 rounded-lg border text-sm font-semibold ${n === i ? "border-brand ring-2 ring-brand" : "border-line"} ${answers[x.id] ? "bg-ok text-white" : "bg-surface"}`}>
            {n + 1}
          </button>
        ))}
      </div>
      <Card>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <b>
            Question {i + 1} of {quiz.questions.length}
          </b>
          <Badge tone={q.label.startsWith("PYQ") ? "ok" : q.label.startsWith("AI") ? "mark" : "neutral"}>{q.label}</Badge>
          <span className="text-muted">
            {q.type === "multi" ? "One or more correct" : q.type === "numerical" ? "Numerical answer" : "Single correct"} · {q.difficulty}
          </span>
        </div>
        <MathText text={q.question} className="text-lg" />
        {q.type === "numerical" ? (
          <div className="mt-3 max-w-xs">
            <label htmlFor="qv" className="block text-sm font-medium">
              Your answer
            </label>
            <Input id="qv" inputMode="decimal" value={a && "value" in a ? a.value : ""} onChange={(e) => save({ ...answers, [q.id]: e.target.value.trim() ? { value: e.target.value } : null })} />
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {q.options.map((o) => {
              const on = keys.includes(o.key);
              return (
                <li key={o.key}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      const next = q.type === "multi" ? (on ? keys.filter((k) => k !== o.key) : [...keys, o.key].sort()) : on ? [] : [o.key];
                      save({ ...answers, [q.id]: next.length ? { keys: next } : null });
                    }}
                    className={`flex w-full items-start gap-3 rounded-lg border-2 p-3 text-left ${on ? "border-brand bg-brand/10" : "border-line"}`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line font-semibold">{o.key}</span>
                    <MathText text={o.text} className="flex-1" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" disabled={i === 0} onClick={() => setI(i - 1)}>
            ← Previous
          </Button>
          {i < quiz.questions.length - 1 ? (
            <Button onClick={() => setI(i + 1)}>Next →</Button>
          ) : (
            <Button variant="ok" onClick={submit} disabled={busy}>
              {busy ? "Submitting…" : "Submit quiz"}
            </Button>
          )}
          {i < quiz.questions.length - 1 && (
            <Button variant="ghost" onClick={submit} disabled={busy}>
              Submit now
            </Button>
          )}
        </div>
        {err && (
          <div className="mt-2">
            <Alert kind="error">{err}</Alert>
          </div>
        )}
      </Card>
    </div>
  );
}
