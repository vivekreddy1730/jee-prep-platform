/**
 * Upload questions from the Excel/CSV template. Valid rows become DRAFT questions (never
 * published automatically); bad rows are reported with row number, column and reason;
 * duplicates (same text and options) are skipped.
 */
import { NextResponse } from "next/server";
import { ApiError, badRequest, must, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit, rateLimit } from "@/lib/audit";
import { readSheet } from "@/lib/sheets";
import { contentHash } from "@/lib/questions";
import { isBlankRow, normalizeRow, type RowError } from "@/core/importers/common";
import { parseQuestionRow, type DraftQuestion, type SyllabusLookup } from "@/core/importers/questions";

export const POST = route(async (req: Request) => {
  const ctx = await requireApi(...STAFF);
  if (!(await rateLimit(`import-q:${ctx.userId}`, 20, 600))) throw new ApiError(429, "RATE_LIMITED", "Too many uploads. Wait a few minutes.");

  const form = await req.formData();
  const file = form.get("file");
  const dryRun = form.get("dryRun") === "true";
  if (!(file instanceof File)) throw badRequest("Choose a file to upload.");
  const rows = await readSheet(file);
  if (!rows.length) throw badRequest("The file has no question rows.");

  const db = supabaseAdmin();
  const [subjects, chapters, topics] = await Promise.all([
    db.from("subjects").select("id, code, name"),
    db.from("chapters").select("id, subject_id, name"),
    db.from("topics").select("id, chapter_id, name"),
  ]);
  const syllabus: SyllabusLookup = {
    subjects: must(subjects, "load subjects") as SyllabusLookup["subjects"],
    chapters: (must(chapters, "load chapters") as { id: string; subject_id: string; name: string }[]).map((c) => ({ id: c.id, subjectId: c.subject_id, name: c.name })),
    topics: (must(topics, "load topics") as { id: string; chapter_id: string; name: string }[]).map((t) => ({ id: t.id, chapterId: t.chapter_id, name: t.name })),
  };

  const errors: RowError[] = [];
  const warnings: string[] = [];
  const valid: { row: number; q: DraftQuestion; hash: string }[] = [];
  const hashes = new Map<string, number>();
  rows.forEach((raw, i) => {
    const rowNo = i + 2;
    const row = normalizeRow(raw);
    if (isBlankRow(row)) return;
    const r = parseQuestionRow(row, rowNo, syllabus);
    if (!r.ok) return errors.push(...r.errors);
    warnings.push(...r.warnings);
    const hash = contentHash(r.value);
    if (hashes.has(hash)) return errors.push({ row: rowNo, column: "question_text", message: `Duplicate of row ${hashes.get(hash)} in this file` });
    hashes.set(hash, rowNo);
    valid.push({ row: rowNo, q: r.value, hash });
  });

  // Duplicates already in the bank
  const duplicates: { row: number; existingId: string }[] = [];
  if (valid.length) {
    const existing = must(await db.from("questions").select("id, content_hash").in("content_hash", valid.map((v) => v.hash)), "check duplicates") as {
      id: string;
      content_hash: string;
    }[];
    const byHash = new Map(existing.map((e) => [e.content_hash, e.id]));
    for (let i = valid.length - 1; i >= 0; i--) {
      const id = byHash.get(valid[i].hash);
      if (id) {
        duplicates.push({ row: valid[i].row, existingId: id });
        valid.splice(i, 1);
      }
    }
  }

  if (dryRun) {
    return NextResponse.json({ jobId: null, total: rows.length, drafted: 0, ready: valid.length, errors, warnings, duplicates });
  }

  const job = must(
    await db
      .from("import_jobs")
      .insert({ kind: file.name.toLowerCase().endsWith(".csv") ? "csv" : "xlsx", file_name: file.name, total_rows: rows.length, ok_rows: valid.length, errors, created_by: ctx.userId })
      .select("id")
      .single(),
    "record the upload",
  ) as { id: string };

  // Create new topics first (once per chapter + name).
  const topicIds = new Map<string, string>();
  for (const v of valid) {
    if (!v.q.newTopicName) continue;
    const k = `${v.q.chapterId}|${v.q.newTopicName.toLowerCase()}`;
    if (!topicIds.has(k)) {
      const t = must(
        await db.from("topics").upsert({ chapter_id: v.q.chapterId, name: v.q.newTopicName }, { onConflict: "chapter_id,name" }).select("id").single(),
        "create a topic",
      ) as { id: string };
      topicIds.set(k, t.id);
    }
    v.q.topicId = topicIds.get(k)!;
  }

  // Insert in chunks of 200 (one round trip each).
  let drafted = 0;
  const uploadStart = Date.now();
  for (let i = 0; i < valid.length; i += 200) {
    const chunk = valid.slice(i, i + 200);
    const inserted = must(
      await db
        .from("questions")
        .insert(
          chunk.map(({ q, hash }, k) => ({
            // Distinct timestamps keep the paper in the same order as the uploaded file.
            created_at: new Date(uploadStart + i + k).toISOString(),
            subject_id: q.subjectId,
            chapter_id: q.chapterId,
            topic_id: q.topicId,
            question_type: q.questionType,
            difficulty: q.difficulty,
            body: q.body,
            image_url: q.imageUrl,
            options: q.options,
            marks: q.marks,
            negative_marks: q.negativeMarks,
            source: q.source,
            pyq_year: q.pyqYear,
            pyq_session: q.pyqSession,
            status: "draft",
            content_hash: hash,
            created_by: ctx.userId,
            import_job_id: job.id,
          })),
        )
        .select("id, content_hash"),
      "save questions",
    ) as { id: string; content_hash: string }[];
    const idByHash = new Map(inserted.map((r) => [r.content_hash, r.id]));
    must(
      await db.from("question_keys").insert(chunk.map(({ q, hash }) => ({ question_id: idByHash.get(hash)!, answer: q.answer, solution: q.solution }))),
      "save answer keys",
    );
    drafted += inserted.length;
  }

  await audit(ctx.userId, "import_questions", "import_job", job.id, { file: file.name, drafted, errors: errors.length, duplicates: duplicates.length });
  return NextResponse.json({ jobId: job.id, total: rows.length, drafted, ready: drafted, errors, warnings, duplicates });
});
