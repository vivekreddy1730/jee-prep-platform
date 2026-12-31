import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { AnswerKey } from "@/core/scoring";

export interface MistakeNote {
  id: string;
  questionId: string;
  attemptId: string | null;
  note: string;
  mistakeType: string | null;
  revisitOn: string | null;
  resolved: boolean;
  createdAt: string;
  subject: string;
  chapter: string | null;
  body: string;
  options: { key: string; text: string }[];
  correctAnswer: AnswerKey | null;
  solution: string | null;
}

/** Mistake notebook with the question, answer and solution (the student has already seen these in review). */
export async function listMistakes(studentId: string, f: { subject?: string; resolved?: boolean } = {}): Promise<MistakeNote[]> {
  let q = supabaseAdmin()
    .from("mistake_notes")
    .select(
      "id, question_id, attempt_id, note, mistake_type, revisit_on, resolved, created_at, questions!inner(body, options, subjects!inner(code), chapters(name), question_keys(answer, solution))",
    )
    .eq("student_id", studentId)
    .order("resolved")
    .order("revisit_on", { ascending: true, nullsFirst: false })
    .limit(500);
  if (f.resolved !== undefined) q = q.eq("resolved", f.resolved);
  if (f.subject) q = q.eq("questions.subjects.code", f.subject);
  const { data } = await q;
  return ((data ?? []) as unknown as {
    id: string;
    question_id: string;
    attempt_id: string | null;
    note: string;
    mistake_type: string | null;
    revisit_on: string | null;
    resolved: boolean;
    created_at: string;
    questions: {
      body: string;
      options: { key: string; text: string }[];
      subjects: { code: string };
      chapters: { name: string } | null;
      question_keys: { answer: AnswerKey; solution: string | null } | null;
    };
  }[]).map((r) => ({
    id: r.id,
    questionId: r.question_id,
    attemptId: r.attempt_id,
    note: r.note,
    mistakeType: r.mistake_type,
    revisitOn: r.revisit_on,
    resolved: r.resolved,
    createdAt: r.created_at,
    subject: r.questions.subjects.code,
    chapter: r.questions.chapters?.name ?? null,
    body: r.questions.body,
    options: r.questions.options ?? [],
    correctAnswer: r.questions.question_keys?.answer ?? null,
    solution: r.questions.question_keys?.solution ?? null,
  }));
}
