/**
 * The student's paper, downloaded once at test start (gzip-compressed by the host).
 * Only for the attempt's owner, on the device that holds the attempt, while it is running.
 */
import { NextResponse } from "next/server";
import { ApiError, must, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sebCheck } from "@/lib/seb";

export const GET = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student");
  const { id } = await params;
  const db = supabaseAdmin();
  const attempt = must(
    await db.from("test_attempts").select("test_id, student_id, status, session_id").eq("id", id).maybeSingle(),
    "load the attempt",
  ) as { test_id: string; student_id: string; status: string; session_id: string | null } | null;
  if (!attempt || attempt.student_id !== ctx.userId) throw new ApiError(404, "NOT_FOUND", "Attempt not found.");
  if (attempt.status !== "in_progress") throw new ApiError(409, "ALREADY_SUBMITTED", "This test is already submitted.");
  if (attempt.session_id !== ctx.profile.active_session_id) throw new ApiError(409, "ACTIVE_ON_ANOTHER_DEVICE", "This test is open on another device.");

  const test = must(await db.from("tests").select("paper_json, require_seb, seb_config_key, seb_browser_exam_key").eq("id", attempt.test_id).single(), "load the paper") as {
    paper_json: unknown;
    require_seb: boolean;
    seb_config_key: string | null;
    seb_browser_exam_key: string | null;
  };
  // Safe Exam Browser: no paper outside SEB (or with the wrong SEB settings).
  const u = new URL(req.url);
  const seb = sebCheck(req.headers, u.pathname + u.search, test);
  if (!seb.ok) throw new ApiError(403, seb.reason!, "This test must be taken in Safe Exam Browser.");
  return NextResponse.json(test.paper_json, { headers: { "Cache-Control": "private, no-store" } });
});
