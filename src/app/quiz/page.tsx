import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { listQuizzes } from "@/lib/quiz";
import { syllabusTree } from "@/lib/trackers";
import { llmStatus } from "@/lib/llm";
import { fmtDateTime, todayIST } from "@/lib/format";
import { QuizMaker } from "./QuizMaker";
import { DailyQuizCard } from "../today/DailyQuizCard";

export const metadata: Metadata = { title: "Quiz" };
export const dynamic = "force-dynamic";

export default async function QuizPage({ searchParams }: { searchParams: Promise<{ chapter?: string }> }) {
  const { chapter } = await searchParams;
  const ctx = await requirePage("student");
  const [quizzes, tree] = await Promise.all([listQuizzes(60, ctx.userId), syllabusTree(ctx.userId)]);
  const ai = llmStatus();
  const today = todayIST();
  const daily = quizzes.find((q) => q.kind === "daily" && q.quizDate === today) ?? null;
  const chapters = tree.subjects.map((s) => ({
    code: s.code,
    name: s.name,
    chapters: s.chapters.map((c) => ({ id: c.id, name: c.name, done: ["completed", "studied", "revised", "in_progress"].includes(c.status), status: c.status })),
  }));

  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Quiz" subtitle="Instant quizzes on topics you have completed: previous-year questions from the bank plus fresh practice questions, with step-by-step solutions." />
      {!ai.enabled && (
        <div className="mb-4">
          <Alert kind="warn">
            AI questions are not switched on yet (the coach adds a free Gemini key). Until then quizzes use the coach&apos;s question bank.
          </Alert>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <QuizMaker subjects={chapters} initial={chapter && /^[0-9a-f-]{36}$/.test(chapter) ? [chapter] : []} />
        </div>
        <div className="space-y-4">
          <DailyQuizCard quizId={daily?.id ?? null} done={daily?.attempt ? { correct: daily.attempt.correct, total: daily.attempt.total } : null} />
          <Card title="Weekly improvement report">
            <p className="text-sm">Strengths, weaknesses and next week&apos;s plan from all your quizzes and exams.</p>
            <Link href="/progress#weekly" className="mt-2 inline-block font-medium text-brand underline">
              Open
            </Link>
          </Card>
        </div>
      </div>
      <Card title="Past quizzes" className="mt-4">
        {quizzes.length === 0 ? (
          <p className="text-muted">No quizzes yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {quizzes.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center gap-2 py-2">
                <Link href={`/quiz/${q.id}`} className="font-medium underline">
                  {q.title}
                </Link>
                <Badge>{q.count} Q</Badge>
                <Badge tone={q.source.startsWith("ai") || q.source === "mixed" ? "mark" : "neutral"}>{q.source === "bank" ? "question bank" : q.source === "mixed" ? "PYQ + AI" : "AI"}</Badge>
                <span className="ml-auto text-sm text-muted">
                  {q.attempt ? (
                    <b className="text-fg">
                      {q.attempt.correct}/{q.attempt.total} correct
                    </b>
                  ) : (
                    "not done yet"
                  )}{" "}
                  · {fmtDateTime(q.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </AppShell>
  );
}
