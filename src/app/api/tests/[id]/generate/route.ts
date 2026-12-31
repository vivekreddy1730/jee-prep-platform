import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, must, notFound, readJson, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/format";
import { markingSchemeSchema } from "@/core/marking/types";
import { generateTest, type PoolQuestion, type SectionRule } from "@/core/generator";

const Body = z.object({
  seed: z.number().int().optional(),
  excludeUsedWithinDays: z.number().int().min(0).max(365).optional(),
  difficulty: z.object({ easy: z.number().min(0), medium: z.number().min(0), hard: z.number().min(0) }).optional(),
  /** Applies to every section of the matching subject. Empty = any chapter. */
  chapterMix: z.array(z.object({ chapterId: z.string().uuid(), percent: z.number().min(0).max(100) })).max(60).optional(),
  /** Optional per-section overrides. */
  rules: z
    .array(
      z.object({
        sectionKey: z.string(),
        chapterMix: z.array(z.object({ chapterId: z.string().uuid(), percent: z.number().min(0).max(100) })).optional(),
        difficulty: z.object({ easy: z.number().min(0), medium: z.number().min(0), hard: z.number().min(0) }).optional(),
      }),
    )
    .optional(),
});

/** Proposes questions for every section of a draft test. Nothing is saved; the page then saves with PUT /questions. */
export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  await requireApi(...STAFF);
  const { id } = await params;
  const b = await readJson(req, Body);
  const db = supabaseAdmin();
  const test = must(await db.from("tests").select("status, marking_scheme, syllabus_coverage").eq("id", id).maybeSingle(), "load the test") as {
    status: string;
    marking_scheme: unknown;
    syllabus_coverage: string[];
  } | null;
  if (!test) throw notFound("Test not found");
  if (test.status !== "draft") throw new ApiError(409, "NOT_DRAFT", "Unpublish the test before changing its questions.");
  const scheme = markingSchemeSchema.parse(test.marking_scheme);

  const [{ data: qs }, { data: usage }, { data: chapters }] = await Promise.all([
    db.from("questions").select("id, question_type, difficulty, chapter_id, subjects!inner(code)").eq("status", "published").limit(20000),
    db.from("question_usage").select("question_id, used_count, last_used_at"),
    db.from("chapters").select("id, subjects!inner(code)"),
  ]);
  const use = new Map(((usage ?? []) as { question_id: string; used_count: number; last_used_at: string | null }[]).map((u) => [u.question_id, u]));
  const pool: PoolQuestion[] = ((qs ?? []) as unknown as { id: string; question_type: string; difficulty: PoolQuestion["difficulty"]; chapter_id: string | null; subjects: { code: string } }[]).map((q) => ({
    id: q.id,
    subject: q.subjects.code,
    type: q.question_type,
    chapterId: q.chapter_id,
    difficulty: q.difficulty,
    usedCount: use.get(q.id)?.used_count ?? 0,
    lastUsedAt: use.get(q.id)?.last_used_at ?? null,
  }));
  const subjectOfChapter = new Map(((chapters ?? []) as unknown as { id: string; subjects: { code: string } }[]).map((c) => [c.id, c.subjects.code]));
  // Default chapter mix: the test's syllabus coverage (equal weights), else the request's mix.
  const globalMix = b.chapterMix?.length ? b.chapterMix : (test.syllabus_coverage ?? []).map((chapterId) => ({ chapterId, percent: 1 }));

  const rules: SectionRule[] = scheme.sections.map((s) => {
    const o = b.rules?.find((r) => r.sectionKey === s.key);
    const mix = (o?.chapterMix ?? globalMix).filter((m) => subjectOfChapter.get(m.chapterId) === s.subject);
    return {
      sectionKey: s.key,
      subject: s.subject,
      type: s.question_type,
      count: s.question_count,
      chapterMix: mix,
      difficulty: o?.difficulty ?? b.difficulty,
      excludeUsedWithinDays: b.excludeUsedWithinDays,
    };
  });
  const picks = generateTest(rules, pool, todayIST(), b.seed ?? Math.floor(Math.random() * 1e6));
  return NextResponse.json({ sections: picks, poolSize: pool.length });
});
