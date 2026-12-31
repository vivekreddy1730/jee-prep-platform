import { NextResponse } from "next/server";
import { badRequest, must, notFound, readJson, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";
import { contentHash, publishProblems, questionEditSchema } from "@/lib/questions";

const SELECT =
  "id, subject_id, chapter_id, topic_id, question_type, difficulty, body, image_url, options, marks, negative_marks, source, pyq_year, pyq_session, status, created_at, question_keys(answer, solution)";

export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  await requireApi(...STAFF);
  const { id } = await params;
  const { data } = await supabaseAdmin().from("questions").select(SELECT).eq("id", id).maybeSingle();
  if (!data) throw notFound("Question not found");
  const keys = Array.isArray(data.question_keys) ? data.question_keys[0] : data.question_keys;
  return NextResponse.json({ ...data, question_keys: keys ?? null, warnings: publishProblems({ ...data, question_keys: keys ?? null }) });
});

export const PATCH = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi(...STAFF);
  const { id } = await params;
  const b = await readJson(req, questionEditSchema);
  const db = supabaseAdmin();

  const chapter = must(await db.from("chapters").select("id, subject_id").eq("id", b.chapterId).maybeSingle(), "load the chapter") as { id: string; subject_id: string } | null;
  if (!chapter) throw badRequest("Chapter not found");
  if (b.topicId) {
    const topic = must(await db.from("topics").select("chapter_id").eq("id", b.topicId).maybeSingle(), "load the topic") as { chapter_id: string } | null;
    if (!topic || topic.chapter_id !== b.chapterId) throw badRequest("Topic does not belong to the chapter");
  }
  const options = b.questionType === "numerical" ? [] : b.options;

  const { error } = await db
    .from("questions")
    .update({
      subject_id: chapter.subject_id,
      chapter_id: b.chapterId,
      topic_id: b.topicId,
      question_type: b.questionType,
      difficulty: b.difficulty,
      body: b.body,
      image_url: b.imageUrl,
      options,
      marks: b.marks,
      negative_marks: b.negativeMarks,
      source: b.source,
      pyq_year: b.pyqYear,
      pyq_session: b.pyqSession,
      content_hash: contentHash({ body: b.body, options, questionType: b.questionType }),
    })
    .eq("id", id);
  if (error) throw badRequest(error.code === "23505" ? "Another question has exactly the same text and options" : "Could not save the question");

  must(await db.from("question_keys").upsert({ question_id: id, answer: b.answer, solution: b.solution }), "save the answer key");
  await audit(ctx.userId, "edit_question", "question", id);
  return NextResponse.json({ ok: true });
});
