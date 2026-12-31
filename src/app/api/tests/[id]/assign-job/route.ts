/**
 * Puts the questions of one uploaded paper (an import job) into a draft exam, section by section
 * (subject + type, in upload order). Refuses while any question of the upload is still unreviewed,
 * so parsed questions can never reach the student without the coach's review.
 * The exam's section counts are set to match the uploaded paper.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, must, notFound, readJson, route } from "@/lib/api";
import { requireApi, COACH } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";
import { markingSchemeSchema } from "@/core/marking/types";
import { PRESETS } from "@/core/marking/presets";

const Body = z.object({ jobId: z.string().uuid() });

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi(...COACH);
  const { id } = await params;
  const { jobId } = await readJson(req, Body);
  const db = supabaseAdmin();
  const test = must(await db.from("tests").select("id, status, marking_scheme").eq("id", id).maybeSingle(), "load the exam") as { id: string; status: string; marking_scheme: unknown } | null;
  if (!test) throw notFound("Exam not found");
  if (test.status !== "draft") throw new ApiError(409, "NOT_DRAFT", "Unpublish the exam before changing its paper.");
  const scheme = markingSchemeSchema.parse(test.marking_scheme);

  const qs = must(
    await db.from("questions").select("id, status, question_type, created_at, subjects!inner(code)").eq("import_job_id", jobId).neq("status", "archived").order("created_at").order("id"),
    "load the uploaded questions",
  ) as unknown as { id: string; status: string; question_type: string; subjects: { code: string } }[];
  if (!qs.length) throw new ApiError(404, "EMPTY", "That upload has no questions.");
  const drafts = qs.filter((q) => q.status !== "published");
  if (drafts.length) throw new ApiError(409, "NOT_REVIEWED", `${drafts.length} question(s) of this upload are not reviewed and published yet. Open the review screen, fix them and publish, then try again.`);

  // Start from the full pattern (Main / Advanced preset of the same name) so a later upload can use
  // sections an earlier one left out; make sure every pattern section exists for this exam.
  const base = PRESETS.find((p) => p.scheme.name === scheme.name)?.scheme ?? scheme;
  const { data: subjects } = await db.from("subjects").select("id, code");
  const subjectId = new Map((subjects ?? []).map((s) => [s.code, s.id]));
  const existing = must(await db.from("test_sections").select("section_key").eq("test_id", id), "load sections") as { section_key: string }[];
  const missing = base.sections.filter((s) => !existing.some((e) => e.section_key === s.key));
  if (missing.length) {
    must(
      await db.from("test_sections").insert(missing.map((s) => ({ test_id: id, section_key: s.key, title: s.title, subject_id: subjectId.get(s.subject) ?? null, question_type: s.question_type, sort_order: base.sections.indexOf(s) + 1 }))),
      "restore sections",
    );
  }
  const sections = must(await db.from("test_sections").select("id, section_key, question_type, subject_id, subjects(code)").eq("test_id", id), "load sections") as unknown as {
    id: string;
    section_key: string;
    question_type: string;
    subjects: { code: string } | null;
  }[];
  const placement = new Map<string, string[]>();
  const unplaced: string[] = [];
  for (const q of qs) {
    const type = q.question_type === "matching" ? "matching" : q.question_type;
    const sec = sections.find((s) => s.subjects?.code === q.subjects.code && s.question_type === type) ?? sections.find((s) => s.subjects?.code === q.subjects.code && type === "single" && s.question_type === "matching");
    if (!sec) unplaced.push(q.id);
    else placement.set(sec.id, [...(placement.get(sec.id) ?? []), q.id]);
  }
  if (unplaced.length) throw new ApiError(400, "NO_SECTION", `${unplaced.length} question(s) do not fit any section of this exam pattern (check their subject and type).`);

  must(await db.from("test_questions").delete().eq("test_id", id), "clear old questions");
  const rows = [...placement.entries()].flatMap(([section_id, ids]) => ids.map((question_id, i) => ({ test_id: id, question_id, section_id, position: i + 1 })));
  must(await db.from("test_questions").insert(rows), "place questions");

  // Section counts follow the real paper; sections the paper does not use are left out of this exam.
  const countOf = (key: string) => {
    const sec = sections.find((x) => x.section_key === key);
    return sec ? placement.get(sec.id)?.length ?? 0 : 0;
  };
  const newScheme = { ...base, sections: base.sections.filter((s) => countOf(s.key) > 0).map((s) => ({ ...s, question_count: countOf(s.key) })) };
  const empty = sections.filter((s) => !placement.get(s.id)?.length).map((s) => s.id);
  if (empty.length) must(await db.from("test_sections").delete().in("id", empty), "drop unused sections");
  must(await db.from("tests").update({ marking_scheme: newScheme }).eq("id", id), "update section counts");
  await audit(ctx.userId, "assign_paper", "test", id, { jobId, questions: rows.length });
  return NextResponse.json({ placed: rows.length, sections: newScheme.sections.map((s) => ({ key: s.key, count: s.question_count })) });
});
