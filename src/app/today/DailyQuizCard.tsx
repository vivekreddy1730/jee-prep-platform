"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, LinkButton } from "@/components/ui";

/** Daily revision quiz: made on first open (from yesterday's timetable topics + completed chapters). */
export function DailyQuizCard({ quizId, done }: { quizId: string | null; done: { correct: number; total: number } | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function open() {
    if (quizId) return router.push(`/quiz/${quizId}`);
    setBusy(true);
    setErr("");
    const res = await fetch("/api/quiz/daily", { method: "POST" });
    const b = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) return setErr(b?.error?.message ?? "Could not make the quiz. Try again in a minute.");
    router.push(`/quiz/${b.id}`);
  }
  return (
    <Card title="Daily revision quiz" className={done ? "" : "glow-pulse"}>
      {done ? (
        <>
          <div className="flex items-center gap-3">
            <span className="bg-grad-ok flex h-12 w-12 items-center justify-center rounded-2xl text-2xl text-white">✓</span>
            <p className="text-lg font-extrabold text-ok">
              Done! {done.correct} / {done.total} correct
            </p>
          </div>
          <p className="text-sm text-muted">Today counts for your streak once the study hours are in too.</p>
          {quizId && (
            <LinkButton href={`/quiz/${quizId}`} variant="secondary" className="mt-2">
              See answers
            </LinkButton>
          )}
        </>
      ) : (
        <>
          <div className="mb-2 flex items-center gap-3">
            <span className="bg-grad-fire flex h-12 w-12 items-center justify-center rounded-2xl text-2xl text-white">⚡</span>
            <p className="font-bold">10 questions · ~15 min</p>
          </div>
          <p className="text-sm text-muted">10 questions from yesterday&apos;s topics and your completed chapters. Open until midnight.</p>
          <Button className="mt-2 w-full" onClick={open} disabled={busy}>
            {busy ? "Preparing your quiz…" : quizId ? "Continue the quiz" : "Start today's quiz"}
          </Button>
          {err && (
            <p role="alert" className="mt-2 text-sm text-bad">
              {err}
            </p>
          )}
        </>
      )}
    </Card>
  );
}
