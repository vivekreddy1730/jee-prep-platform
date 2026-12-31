import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { createTopicQuiz, listQuizzes } from "@/lib/quiz";
import { rateLimit } from "@/lib/audit";

export const maxDuration = 60;

export const GET = route(async () => {
  const ctx = await requireApi("student", "admin");
  return NextResponse.json(await listQuizzes(60, ctx.profile.role === "student" ? ctx.userId : undefined));
});

const Body = z.object({ chapterIds: z.array(z.string().uuid()).max(20).default([]), topics: z.string().max(500).default(""), count: z.number().int().min(5).max(20).default(12) });

/** Make a topic quiz now (PYQs from the bank + AI questions, or the question bank when AI is off). */
export const POST = route(async (req: Request) => {
  const ctx = await requireApi("student");
  if (!(await rateLimit(`quiz:${ctx.userId}`, 15, 3600))) throw new ApiError(429, "RATE_LIMITED", "That is a lot of quizzes for one hour. Take a short break, then try again.");
  const b = await readJson(req, Body);
  const id = await createTopicQuiz(b.chapterIds ?? [], b.topics ?? "", b.count ?? 12, ctx.userId);
  return NextResponse.json({ id }, { status: 201 });
});
