import { NextResponse } from "next/server";
import { ApiError, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { buildReport } from "@/lib/report";
import { canViewStudent } from "@/lib/access";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Full report: score, rank, chapter/topic analysis, time, flags, action plan. */
export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student", "faculty", "admin", "parent");
  const { id } = await params;
  if (ctx.profile.role === "parent") {
    const { data } = await supabaseAdmin().from("test_attempts").select("student_id").eq("id", id).maybeSingle();
    if (!data || !(await canViewStudent(ctx, data.student_id))) throw new ApiError(404, "NOT_FOUND", "Result not found.");
    // A parent sees exactly what the student sees.
    return NextResponse.json(await buildReport(id, { userId: data.student_id, profile: { ...ctx.profile, role: "student" } }));
  }
  return NextResponse.json(await buildReport(id, ctx));
});
