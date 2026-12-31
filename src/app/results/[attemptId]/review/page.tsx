import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Alert, LinkButton, PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { buildReview } from "@/lib/review";
import { ApiError } from "@/lib/api";
import { ReviewList } from "./ReviewList";

export const metadata: Metadata = { title: "Review answers" };
export const dynamic = "force-dynamic";

export default async function ReviewPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  const ctx = await requirePage("student", "faculty", "admin");
  let review;
  try {
    review = await buildReview(attemptId, ctx);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    if (e instanceof ApiError && (e.code === "NOT_RELEASED" || e.code === "NOT_SUBMITTED")) {
      return (
        <AppShell profile={ctx.profile}>
          <Alert>{e.message}</Alert>
        </AppShell>
      );
    }
    throw e;
  }
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader
        title={`Review: ${review.test.title}`}
        subtitle="Your answer, the correct answer and the solution for every question."
        actions={<LinkButton href={`/results/${attemptId}`} variant="secondary">Back to report</LinkButton>}
      />
      <ReviewList attemptId={attemptId} questions={review.questions} isStudent={ctx.profile.role === "student"} />
    </AppShell>
  );
}
