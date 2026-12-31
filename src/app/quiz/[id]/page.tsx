import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PageHeader, LinkButton } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { quizForStudent } from "@/lib/quiz";
import { ApiError } from "@/lib/api";
import { QuizRunner } from "./QuizRunner";

export const metadata: Metadata = { title: "Quiz" };
export const dynamic = "force-dynamic";

export default async function QuizRunPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePage("student", "admin");
  let quiz;
  try {
    quiz = await quizForStudent((await params).id, ctx.profile.role === "student" ? ctx.userId : undefined);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title={quiz.title} subtitle={`${quiz.questions.length} questions · +4 correct, −1 wrong (multi −2, numerical 0)`} actions={<LinkButton href="/quiz" variant="secondary">All quizzes</LinkButton>} />
      <QuizRunner quiz={JSON.parse(JSON.stringify(quiz))} readOnly={ctx.profile.role !== "student"} />
    </AppShell>
  );
}
