import "server-only";
/**
 * Word / PDF / OCR-text upload → draft questions with suggested chapter + topic tags.
 * Every question is saved as a DRAFT with a review note; faculty check and publish.
 */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { badRequest, must } from "@/lib/api";
import { audit } from "@/lib/audit";
import { contentHash } from "@/lib/questions";
import { llmEnabled, llmTag } from "@/lib/llm";
import { parseDocument, type ParsedQuestion } from "@/core/importers/document";
import { tagQuestion, type TagChapter } from "@/core/syllabus/tagging";
import { matchChapter, normalise } from "@/core/syllabus/match";

export const MAX_DOC_BYTES = 10 * 1024 * 1024;

export async function extractText(file: File): Promise<{ text: string; kind: "docx" | "pdf" | "txt"; pages?: number; scanned: boolean }> {
  if (file.size > MAX_DOC_BYTES) throw badRequest("File is larger than 10 MB. Split it into smaller files.");
  const name = file.name.toLowerCase();
  const buf = new Uint8Array(await file.arrayBuffer());
  if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(buf) });
    return { text: value, kind: "docx", scanned: false };
  }
  if (name.endsWith(".pdf")) {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(buf);
    const { totalPages, text } = await pdfText(pdf, { mergePages: false });
    const pages = Array.isArray(text) ? text : [text];
    const joined = pages.join("\n\n");
    // Scanned PDFs have (almost) no text layer.
    const scanned = joined.replace(/\s/g, "").length < Math.max(80, totalPages * 40);
    return { text: joined, kind: "pdf", pages: totalPages, scanned };
  }
  if (name.endsWith(".txt") || name.endsWith(".md")) return { text: new TextDecoder().decode(buf), kind: "txt", scanned: false };
  if (name.endsWith(".doc")) throw badRequest("Old .doc files are not supported. In Word, use File → Save As → .docx.");
  throw badRequest("Upload a .docx, .pdf or .txt file (or a photo/scan, which is read on your device first).");
}

export interface DocImportOptions {
  dryRun: boolean;
  subjectId: string | null; // used when the document has no subject headings
  difficulty: "easy" | "medium" | "hard";
  source: "own" | "pyq" | "book";
  pyqYear: number | null;
  pyqSession: string | null;
  useLlm: boolean;
}

export interface DocPreview {
  number: number;
  subject: string | null;
  chapter: string | null;
  topic: string | null;
  confidence: number;
  type: string;
  answer: string | null;
  options: number;
  body: string;
  warnings: string[];
  duplicateOf?: string;
}

async function loadTagChapters(): Promise<TagChapter[]> {
  const { data } = await supabaseAdmin().from("chapters").select("id, name, aliases, subjects!inner(code), topics(id, name)");
  return ((data ?? []) as unknown as { id: string; name: string; aliases: string[]; subjects: { code: string }; topics: { id: string; name: string }[] }[]).map((c) => ({
    id: c.id,
    name: c.name,
    subject: c.subjects.code,
    aliases: c.aliases ?? [],
    topics: c.topics,
  }));
}

const answerText = (q: ParsedQuestion) =>
  !q.answer ? null : "keys" in q.answer ? q.answer.keys.join(",") : "min" in q.answer ? `${q.answer.min}-${q.answer.max}` : String(q.answer.value);

export async function importDocumentText(text: string, fileName: string, kind: "docx" | "pdf" | "txt" | "image", o: DocImportOptions, actorId: string) {
  const db = supabaseAdmin();
  const { questions, warnings } = parseDocument(text);
  const [chapters, { data: subjects }] = await Promise.all([loadTagChapters(), db.from("subjects").select("id, code")]);
  const subjectCode = o.subjectId ? (subjects ?? []).find((s) => s.id === o.subjectId)?.code ?? null : null;
  const subjectId = new Map((subjects ?? []).map((s) => [s.code, s.id]));

  // Optional LLM tagging (falls back to keywords per question).
  let llm: Awaited<ReturnType<typeof llmTag>> = [];
  if (o.useLlm && llmEnabled() && questions.length) {
    const syllabus = chapters.map((c) => `${c.subject} | ${c.name}${c.topics.length ? `: ${c.topics.map((t) => t.name).join("; ")}` : ""}`).join("\n");
    llm = await llmTag(questions.map((q) => `${q.body}\n${q.options.map((x) => `(${x.key}) ${x.text}`).join(" ")}`), syllabus);
  }

  const preview: DocPreview[] = [];
  const ready: { q: ParsedQuestion; subject: string; chapterId: string | null; topicId: string | null; confidence: number; note: string; hash: string }[] = [];
  const seen = new Map<string, number>();
  for (const [i, q] of questions.entries()) {
    const full = `${q.body} ${q.options.map((x) => x.text).join(" ")} ${q.solution ?? ""}`;
    let tag = tagQuestion(full, chapters, q.subject ?? subjectCode);
    const l = llm[i];
    if (l?.chapter) {
      const ch = matchChapter(l.chapter, chapters, q.subject ?? subjectCode);
      if (ch) {
        const tc = chapters.find((c) => c.id === ch.id)!;
        const tp = l.topic ? tc.topics.find((t) => normalise(t.name) === normalise(l.topic!)) : undefined;
        tag = { chapterId: ch.id, topicId: tp?.id ?? null, subject: ch.subject, confidence: 0.85, matched: ["AI"] };
      }
    }
    const subject = q.subject ?? subjectCode ?? tag.subject;
    const ch = chapters.find((c) => c.id === tag.chapterId);
    const w = [...q.warnings];
    if (!subject) w.push("Subject unknown: choose a default subject or add PHYSICS / CHEMISTRY / MATHEMATICS headings.");
    if (!tag.chapterId) w.push("Chapter not detected: set it in review.");
    else if (tag.confidence < 0.5) w.push(`Chapter guess is uncertain (${Math.round(tag.confidence * 100)}%).`);
    const hash = contentHash({ body: q.body, options: q.options, questionType: q.type });
    const p: DocPreview = {
      number: q.number,
      subject,
      chapter: ch?.name ?? null,
      topic: ch?.topics.find((t) => t.id === tag.topicId)?.name ?? null,
      confidence: tag.confidence,
      type: q.type,
      answer: answerText(q),
      options: q.options.length,
      body: q.body.slice(0, 160),
      warnings: w,
    };
    if (seen.has(hash)) {
      p.warnings.push(`Same as question ${seen.get(hash)} in this file; skipped.`);
      preview.push(p);
      continue;
    }
    seen.set(hash, q.number);
    preview.push(p);
    if (subject && q.body) {
      const note = [
        `Imported from ${fileName}${kind === "image" || (kind === "txt" && /ocr/i.test(fileName)) ? " (OCR)" : ""}.`,
        tag.chapterId ? `Chapter suggested by ${tag.matched.includes("AI") ? "AI" : `keywords (${tag.matched.join(", ")})`}, ${Math.round(tag.confidence * 100)}% sure.` : "",
        ...w,
      ]
        .filter(Boolean)
        .join(" ");
      ready.push({ q, subject, chapterId: tag.chapterId, topicId: tag.topicId, confidence: tag.confidence, note, hash });
    }
  }

  // Already in the bank?
  if (ready.length) {
    const { data: existing } = await db.from("questions").select("id, content_hash").in("content_hash", ready.map((r) => r.hash));
    const byHash = new Map((existing ?? []).map((e) => [e.content_hash, e.id]));
    for (let i = ready.length - 1; i >= 0; i--) {
      const id = byHash.get(ready[i].hash);
      if (id) {
        const p = preview.find((x) => x.number === ready[i].q.number && x.body === ready[i].q.body.slice(0, 160));
        if (p) p.duplicateOf = id;
        ready.splice(i, 1);
      }
    }
  }

  const summary = {
    total: questions.length,
    ready: ready.length,
    withAnswer: questions.filter((q) => q.answer).length,
    tagged: preview.filter((p) => p.chapter).length,
    duplicates: preview.filter((p) => p.duplicateOf).length,
    warnings,
    preview,
    drafted: 0,
    jobId: null as string | null,
    aiUsed: llm.some(Boolean),
  };
  if (o.dryRun || !ready.length) return summary;

  const job = must(
    await db
      .from("import_jobs")
      .insert({ kind, file_name: fileName, total_rows: questions.length, ok_rows: ready.length, errors: preview.filter((p) => p.warnings.length).map((p) => ({ row: p.number, column: "-", message: p.warnings.join(" ") })), created_by: actorId })
      .select("id")
      .single(),
    "record the upload",
  ) as { id: string };

  const uploadStart = Date.now();
  for (let i = 0; i < ready.length; i += 200) {
    const chunk = ready.slice(i, i + 200);
    const inserted = must(
      await db
        .from("questions")
        .insert(
          chunk.map((r, k) => ({
            // Distinct timestamps keep the paper in the same order as the uploaded file.
            created_at: new Date(uploadStart + i + k).toISOString(),
            subject_id: subjectId.get(r.subject)!,
            chapter_id: r.chapterId,
            topic_id: r.topicId,
            question_type: r.q.type,
            difficulty: o.difficulty,
            body: r.q.body,
            options: r.q.options,
            source: o.source,
            pyq_year: o.pyqYear,
            pyq_session: o.pyqSession,
            status: "draft",
            content_hash: r.hash,
            created_by: actorId,
            import_job_id: job.id,
            review_note: r.note,
            tag_confidence: r.confidence,
          })),
        )
        .select("id, content_hash"),
      "save questions",
    ) as { id: string; content_hash: string }[];
    const idByHash = new Map(inserted.map((x) => [x.content_hash, x.id]));
    const keys = chunk.filter((r) => r.q.answer).map((r) => ({ question_id: idByHash.get(r.hash)!, answer: r.q.answer, solution: r.q.solution }));
    if (keys.length) must(await db.from("question_keys").insert(keys), "save answer keys");
    const tags = chunk.flatMap((r) => {
      const t = [{ question_id: idByHash.get(r.hash)!, tag: `from-${kind}` }];
      if (r.note.includes("uncertain") || r.note.includes("not detected") || !r.q.answer || r.q.warnings.length) t.push({ question_id: idByHash.get(r.hash)!, tag: "needs-review" });
      return t;
    });
    await db.from("question_tags").upsert(tags, { onConflict: "question_id,tag", ignoreDuplicates: true });
    summary.drafted += inserted.length;
  }
  summary.jobId = job.id;
  await audit(actorId, "import_document", "import_job", job.id, { file: fileName, drafted: summary.drafted, kind });
  return summary;
}
