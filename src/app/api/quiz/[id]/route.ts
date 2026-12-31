import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { quizForStudent, submitQuiz } from "@/lib/quiz";
import { todayIST } from "@/lib/format";
import { ApiError } from "@/lib/api";

export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student", "admin");
  return NextResponse.json(await quizForStudent((await params).id, ctx.profile.role === "student" ? ctx.userId : undefined));
});

const Answer = z.union([z.object({ keys: z.array(z.string().max(1)).max(4) }), z.object({ value: z.string().max(30) }), z.null()]);
const Body = z.object({ answers: z.record(Answer) });

/** Submit answers → graded results with answers and solutions. */
export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student");
  const { id } = await params;
  const quiz = await quizForStudent(id, ctx.userId);
  if (quiz.kind === "daily" && quiz.quizDate && quiz.quizDate < todayIST()) {
    // Old daily quizzes can still be practised, but only today's counts for the streak (handled by the date).
  }
  if (quiz.submitted) throw new ApiError(409, "ALREADY_SUBMITTED", "Already submitted.");
  const { answers } = await readJson(req, Body);
  return NextResponse.json(await submitQuiz(id, answers, ctx.userId));
});
