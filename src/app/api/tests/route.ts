import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, must, readJson, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";
import { testFieldsSchema, toRow } from "@/lib/tests";
import { markingSchemeSchema } from "@/core/marking/types";

export const GET = route(async () => {
  const ctx = await requireApi();
  const db = supabaseAdmin();
  if (ctx.profile.role === "student") {
    // Only tests assigned to the student's batches, never drafts, never the paper itself.
    const batches = must(await db.from("batch_members").select("batch_id").eq("user_id", ctx.userId), "load batches") as { batch_id: string }[];
    if (!batches.length) return NextResponse.json([]);
    const rows = must(
      await db
        .from("tests")
        .select("id, title, test_kind, starts_at, closes_at, duration_minutes, timing_mode, allowed_devices, status, test_batches!inner(batch_id), test_attempts(id, status)")
        .in("test_batches.batch_id", batches.map((b) => b.batch_id))
        .neq("status", "draft")
        .eq("test_attempts.student_id", ctx.userId)
        .order("starts_at", { ascending: false }),
      "load tests",
    );
    return NextResponse.json(rows);
  }
  if (!STAFF.includes(ctx.profile.role)) return NextResponse.json([]);
  const rows = must(
    await db
      .from("tests")
      .select("id, title, test_kind, starts_at, duration_minutes, status, result_release, results_released_at, test_batches(batches(name)), test_attempts(count)")
      .order("starts_at", { ascending: false })
      .limit(200),
    "load tests",
  );
  return NextResponse.json(rows);
});

const CreateBody = testFieldsSchema.and(z.object({ patternId: z.string().uuid() }));

export const POST = route(async (req: Request) => {
  const ctx = await requireApi(...STAFF);
  const b = await readJson(req, CreateBody);
  const db = supabaseAdmin();

  const pattern = must(await db.from("exam_patterns").select("id, marking_scheme").eq("id", b.patternId).maybeSingle(), "load the pattern") as {
    id: string;
    marking_scheme: unknown;
  } | null;
  if (!pattern) throw badRequest("Pattern not found");
  const scheme = markingSchemeSchema.parse(pattern.marking_scheme);

  const subjects = must(await db.from("subjects").select("id, code"), "load subjects") as { id: string; code: string }[];
  const missing = scheme.sections.filter((s) => !subjects.some((x) => x.code === s.subject));
  if (missing.length) throw badRequest(`Unknown subject code(s) in the pattern: ${[...new Set(missing.map((m) => m.subject))].join(", ")}`);

  const test = must(
    await db
      .from("tests")
      .insert({ ...toRow(b), pattern_id: pattern.id, marking_scheme: scheme, status: "draft", created_by: ctx.userId })
      .select("id")
      .single(),
    "create the test",
  ) as { id: string };

  must(await db.from("test_batches").insert(b.batchIds.map((batch_id) => ({ test_id: test.id, batch_id }))), "assign batches");
  must(
    await db.from("test_sections").insert(
      scheme.sections.map((s, i) => ({
        test_id: test.id,
        section_key: s.key,
        title: s.title,
        subject_id: subjects.find((x) => x.code === s.subject)!.id,
        question_type: s.question_type,
        sort_order: i + 1,
      })),
    ),
    "create sections",
  );
  await audit(ctx.userId, "create_test", "test", test.id, { title: b.title });
  return NextResponse.json({ id: test.id }, { status: 201 });
});
