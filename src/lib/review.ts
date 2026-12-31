import "server-only";
/**
 * Review mode: every question of a submitted attempt with the student's answer, the correct
 * answer, marks, time and solution. Students see it only after results are released.
 */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ApiError, must } from "@/lib/api";
import type { AuthContext } from "@/lib/auth/guard";
import type { Answer, AnswerKey, Outcome } from "@/core/scoring";

export interface ReviewQuestion {
  id: string;
  label: string;
  sectionTitle: string;
  subject: string;
  type: string;
  difficulty: string;
  chapterId: string | null;
  chapter: string | null;
  topic: string | null;
  body: string;
  imageUrl: string | null;
  options: { key: string; text: string }[];
  yourAnswer: Answer;
  correctAnswer: AnswerKey | null;
  outcome: Outcome | null;
  marks: number | null;
  timeSpent: number;
  visits: number;
  solution: string | null;
  mistakeType: string | null;
  inNotebook: boolean;
}

export interface Review {
  attemptId: string;
  studentId: string;
  test: { id: string; title: string };
  questions: ReviewQuestion[];
}

const STAFF = new Set(["faculty", "admin"]);

/** Loads an attempt and checks the caller may review it. */
export async function loadReviewableAttempt(attemptId: string, ctx: AuthContext) {
  const a = must(
    await supabaseAdmin()
      .from("test_attempts")
      .select("id, test_id, student_id, status, tests!inner(id, title, result_release, results_released_at)")
      .eq("id", attemptId)
      .maybeSingle(),
    "load the attempt",
  ) as {
    id: string;
    test_id: string;
    student_id: string;
    status: string;
    tests: { id: string; title: string; result_release: string; results_released_at: string | null };
  } | null;
  const staff = STAFF.has(ctx.profile.role);
  if (!a || (!staff && a.student_id !== ctx.userId)) throw new ApiError(404, "NOT_FOUND", "Attempt not found.");
  if (a.status === "in_progress") throw new ApiError(409, "NOT_SUBMITTED", "This test has not been submitted yet.");
  const released = !!a.tests.results_released_at || a.tests.result_release === "immediate";
  if (!staff && !released) throw new ApiError(403, "NOT_RELEASED", "Answers and solutions appear after results are released.");
  return a;
}

export async function buildReview(attemptId: string, ctx: AuthContext): Promise<Review> {
  const a = await loadReviewableAttempt(attemptId, ctx);
  const db = supabaseAdmin();
  const [tq, resp, notes] = await Promise.all([
    db
      .from("test_questions")
      .select(
        "question_id, position, test_sections!inner(title, sort_order), questions!inner(id, body, image_url, options, question_type, difficulty, chapter_id, subjects!inner(code), chapters(name), topics(name), question_keys(answer, solution))",
      )
      .eq("test_id", a.test_id),
    db.from("responses").select("question_id, answer, outcome, marks_awarded, time_spent_seconds, visit_count, mistake_type").eq("attempt_id", a.id),
    db.from("mistake_notes").select("question_id").eq("student_id", a.student_id),
  ]);
  const rows = must(tq, "load questions") as unknown as {
    question_id: string;
    position: number;
    test_sections: { title: string; sort_order: number };
    questions: {
      id: string;
      body: string;
      image_url: string | null;
      options: { key: string; text: string }[];
      question_type: string;
      difficulty: string;
      chapter_id: string | null;
      subjects: { code: string };
      chapters: { name: string } | null;
      topics: { name: string } | null;
      question_keys: { answer: AnswerKey; solution: string | null } | null;
    };
  }[];
  const byQ = new Map(
    ((resp.data ?? []) as { question_id: string; answer: Answer; outcome: Outcome | null; marks_awarded: number | null; time_spent_seconds: number; visit_count: number; mistake_type: string | null }[]).map(
      (r) => [r.question_id, r],
    ),
  );
  const inBook = new Set(((notes.data ?? []) as { question_id: string }[]).map((n) => n.question_id));

  rows.sort((x, y) => x.test_sections.sort_order - y.test_sections.sort_order || x.position - y.position);
  const counter = new Map<string, number>();
  const questions = rows.map((r) => {
    const n = (counter.get(r.test_sections.title) ?? 0) + 1;
    counter.set(r.test_sections.title, n);
    const q = r.questions;
    const res = byQ.get(r.question_id);
    return {
      id: q.id,
      label: `${r.test_sections.title} · Q${n}`,
      sectionTitle: r.test_sections.title,
      subject: q.subjects.code,
      type: q.question_type,
      difficulty: q.difficulty,
      chapterId: q.chapter_id,
      chapter: q.chapters?.name ?? null,
      topic: q.topics?.name ?? null,
      body: q.body,
      imageUrl: q.image_url,
      options: q.options ?? [],
      yourAnswer: res?.answer ?? null,
      correctAnswer: q.question_keys?.answer ?? null,
      outcome: res?.outcome ?? "unattempted",
      marks: res?.marks_awarded !== undefined && res?.marks_awarded !== null ? Number(res.marks_awarded) : null,
      timeSpent: res?.time_spent_seconds ?? 0,
      visits: res?.visit_count ?? 0,
      solution: q.question_keys?.solution ?? null,
      mistakeType: res?.mistake_type ?? null,
      inNotebook: inBook.has(q.id),
    };
  });
  return { attemptId: a.id, studentId: a.student_id, test: { id: a.tests.id, title: a.tests.title }, questions };
}

export function answerText(a: Answer | AnswerKey | null): string {
  if (!a) return "—";
  if ("keys" in a) return a.keys.length ? a.keys.join(", ") : "—";
  if ("min" in a) return `${a.min} to ${a.max}`;
  return String(a.value);
}
