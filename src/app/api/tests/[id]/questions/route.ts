/** Replace the questions of a draft test, section by section. Only published questions of the right subject and type. */
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, badRequest, must, notFound, readJson, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";
import { markingSchemeSchema } from "@/core/marking/types";

const Body = z.object({
  sections: z.array(z.object({ sectionKey: z.string(), questionIds: z.array(z.string().uuid()).max(200) })).min(1),
});

export const PUT = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi(...STAFF);
  const { id } = await params;
  const { sections } = await readJson(req, Body);
  const db = supabaseAdmin();

  const test = must(await db.from("tests").select("status, marking_scheme").eq("id", id).maybeSingle(), "load the test") as {
    status: string;
    marking_scheme: unknown;
  } | null;
  if (!test) throw notFound("Test not found");
  if (test.status !== "draft") throw new ApiError(409, "NOT_DRAFT", "Unpublish the test before changing its questions.");
  const scheme = markingSchemeSchema.parse(test.marking_scheme);

  const dbSections = must(await db.from("test_sections").select("id, section_key, subject_id, question_type").eq("test_id", id), "load sections") as {
    id: string;
    section_key: string;
    subject_id: string;
    question_type: string;
  }[];

  const allIds = sections.flatMap((s) => s.questionIds);
  if (new Set(allIds).size !== allIds.length) throw badRequest("A question appears more than once in this test");
  const qs = allIds.length
    ? (must(await db.from("questions").select("id, subject_id, question_type, status").in("id", allIds), "load questions") as {
        id: string;
        subject_id: string;
        question_type: string;
        status: string;
      }[])
    : [];
  const byId = new Map(qs.map((q) => [q.id, q]));

  const rows: { test_id: string; question_id: string; section_id: string; position: number }[] = [];
  const mismatches: { sectionKey: string; expected: number; got: number }[] = [];
  for (const s of sections) {
    const sec = dbSections.find((d) => d.section_key === s.sectionKey);
    if (!sec) throw badRequest(`Unknown section ${s.sectionKey}`);
    s.questionIds.forEach((qid, i) => {
      const q = byId.get(qid);
      if (!q) throw badRequest("A selected question no longer exists");
      if (q.status !== "published") throw badRequest("Only published questions can be added to a test");
      if (q.subject_id !== sec.subject_id || q.question_type !== sec.question_type) {
        throw badRequest(`A question in ${s.sectionKey} does not match the section's subject or question type`);
      }
      rows.push({ test_id: id, question_id: qid, section_id: sec.id, position: i + 1 });
    });
    const expected = scheme.sections.find((x) => x.key === s.sectionKey)?.question_count ?? 0;
    if (expected !== s.questionIds.length) mismatches.push({ sectionKey: s.sectionKey, expected, got: s.questionIds.length });
  }

  const touched = dbSections.filter((d) => sections.some((s) => s.sectionKey === d.section_key)).map((d) => d.id);
  must(await db.from("test_questions").delete().eq("test_id", id).in("section_id", touched), "clear old questions");
  if (rows.length) must(await db.from("test_questions").insert(rows), "save questions");
  await audit(ctx.userId, "set_test_questions", "test", id, { count: rows.length });
  return NextResponse.json({ ok: true, mismatches });
});
