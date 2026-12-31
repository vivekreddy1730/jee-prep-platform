import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { resolveStudent } from "@/lib/access";
import { syllabusTree } from "@/lib/trackers";

/** Syllabus tree with the student's progress (students: own; staff/parents: ?studentId). */
export const GET = route(async (req: Request) => {
  const ctx = await requireApi();
  const studentId = await resolveStudent(ctx, new URL(req.url).searchParams.get("studentId"));
  return NextResponse.json(await syllabusTree(studentId));
});
