/** Server copy of a running attempt, used to resume after refresh, crash or device change. */
import { NextResponse } from "next/server";
import { ApiError, must, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student");
  const { id } = await params;
  const db = supabaseAdmin();
  const a = must(
    await db
      .from("test_attempts")
      .select("id, test_id, student_id, status, ends_at, shuffle_seed, violation_count, session_id, attempt_snapshots(seq, responses)")
      .eq("id", id)
      .maybeSingle(),
    "load the attempt",
  ) as {
    id: string;
    test_id: string;
    student_id: string;
    status: string;
    ends_at: string;
    shuffle_seed: number;
    violation_count: number;
    session_id: string | null;
    attempt_snapshots: { seq: number; responses: Record<string, unknown> } | null;
  } | null;
  if (!a || a.student_id !== ctx.userId) throw new ApiError(404, "NOT_FOUND", "Attempt not found.");

  return NextResponse.json(
    {
      attemptId: a.id,
      testId: a.test_id,
      status: a.status,
      serverNow: new Date().toISOString(),
      endsAt: a.ends_at,
      shuffleSeed: a.shuffle_seed,
      violationCount: a.violation_count,
      onThisDevice: a.session_id === ctx.profile.active_session_id,
      seq: a.attempt_snapshots?.seq ?? 0,
      responses: a.attempt_snapshots?.responses ?? {},
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
