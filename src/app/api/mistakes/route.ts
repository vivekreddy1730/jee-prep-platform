import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, must, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MISTAKE_TYPES } from "@/lib/labels";
import { listMistakes } from "@/lib/mistakes";

export const GET = route(async (req: Request) => {
  const ctx = await requireApi("student");
  const url = new URL(req.url);
  const resolved = url.searchParams.get("resolved");
  return NextResponse.json(
    await listMistakes(ctx.userId, { subject: url.searchParams.get("subject") ?? undefined, resolved: resolved === null ? undefined : resolved === "true" }),
  );
});

const Body = z.object({
  questionId: z.string().uuid(),
  attemptId: z.string().uuid().nullable().optional(),
  note: z.string().max(4000).default(""),
  mistakeType: z.enum(MISTAKE_TYPES).nullable().optional(),
  revisitOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

/** Add (or update) a question in the student's mistake notebook. Only questions from their own tests. */
export const POST = route(async (req: Request) => {
  const ctx = await requireApi("student");
  const b = await readJson(req, Body);
  const db = supabaseAdmin();
  const { data: seen } = await db
    .from("responses")
    .select("attempt_id, test_attempts!inner(student_id)")
    .eq("question_id", b.questionId)
    .eq("test_attempts.student_id", ctx.userId)
    .limit(1);
  if (!seen?.length) throw new ApiError(403, "FORBIDDEN", "You can only save questions from your own tests.");
  const revisit = b.revisitOn ?? new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const row = must(
    await db
      .from("mistake_notes")
      .upsert(
        {
          student_id: ctx.userId,
          question_id: b.questionId,
          attempt_id: b.attemptId ?? seen[0].attempt_id,
          note: b.note,
          mistake_type: b.mistakeType ?? null,
          revisit_on: revisit,
          resolved: false,
        },
        { onConflict: "student_id,question_id" },
      )
      .select()
      .single(),
    "save the note",
  );
  return NextResponse.json(row, { status: 201 });
});
