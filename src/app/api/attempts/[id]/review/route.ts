import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { buildReview } from "@/lib/review";

/** Question-by-question review with answers and solutions (students: after results release). */
export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student", "faculty", "admin");
  const { id } = await params;
  return NextResponse.json(await buildReview(id, ctx));
});
