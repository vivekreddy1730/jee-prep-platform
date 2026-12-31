import "server-only";
/** Loads everything the Performance Analysis Report needs and builds it (src/core/report). */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ApiError, must } from "@/lib/api";
import { scoreAndStore } from "@/lib/results";
import { studentSlots } from "@/lib/trackers";
import { markingSchemeSchema } from "@/core/marking/types";
import { buildPerformanceReport, type CompareRow, type PlanSlot, type ReportQuestion, type PerformanceReport } from "@/core/report";
import { addDays, expandSlots } from "@/core/trackers";
import type { Answer, AnswerKey, Outcome } from "@/core/scoring";
import type { AuthContext } from "@/lib/auth/guard";

export const COORDINATOR = () => process.env.COACH_NAME || "Academic Coordinator";

const istDate = (ts: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(ts));

function slotLabel(start: string, activity: string, subject: string | null): string {
  if (activity === "buffer") return "Buffer";
  if (activity === "revision") return start >= "19:00" ? "Night slot (revision)" : "Revision slot";
  if (start >= "19:00") return "Night slot";
  const s = subject === "PHY" ? "Physics" : subject === "CHE" ? "Chemistry" : subject === "MAT" ? "Maths" : "Study";
  return `${s} block`;
}

export async function loadPerformanceReport(attemptId: string, ctx: AuthContext): Promise<{ report: PerformanceReport; testId: string; attemptId: string; status: string } | null> {
  const db = supabaseAdmin();
  const { data: a } = await db
    .from("test_attempts")
    .select("id, student_id, status, submitted_at, started_at, tests!inner(id, title, code, starts_at, duration_minutes, marking_scheme, target_score, result_release, results_released_at)")
    .eq("id", attemptId)
    .maybeSingle();
  if (!a) return null;
  const att = a as unknown as {
    id: string;
    student_id: string;
    status: string;
    submitted_at: string | null;
    started_at: string;
    tests: { id: string; title: string; code: string | null; starts_at: string; duration_minutes: number; marking_scheme: unknown; target_score: number | null };
  };
  if (ctx.profile.role === "student" && att.student_id !== ctx.userId) return null;
  if (att.status === "in_progress") throw new ApiError(409, "NOT_SUBMITTED", "This test has not been submitted yet.");

  // Make sure marks/outcomes exist (instant report on submit; re-scored once if missing).
  const { data: hasResult } = await db.from("attempt_results").select("attempt_id, time_analysis").eq("attempt_id", attemptId).maybeSingle();
  if (!hasResult || !hasResult.time_analysis || !("totalSeconds" in (hasResult.time_analysis as object))) await scoreAndStore(attemptId);

  const scheme = markingSchemeSchema.parse(att.tests.marking_scheme);
  const pattern: "main" | "advanced" = /advanced/i.test(scheme.name) || att.tests.code?.endsWith("-ADV") ? "advanced" : "main";
  const [tq, resp] = await Promise.all([
    db
      .from("test_questions")
      .select("question_id, position, marks_override, test_sections!inner(section_key, title, sort_order, question_type), questions!inner(id, question_type, difficulty, source, chapter_id, marks, subjects!inner(code), chapters(name), topics(name), question_keys(answer, solution))")
      .eq("test_id", att.tests.id),
    db.from("responses").select("question_id, answer, outcome, marks_awarded, time_spent_seconds, first_seen_order, mistake_type").eq("attempt_id", attemptId),
  ]);
  const rows = must(tq, "load questions") as unknown as {
    question_id: string;
    position: number;
    marks_override: number | null;
    test_sections: { section_key: string; title: string; sort_order: number; question_type: string };
    questions: { id: string; question_type: string; difficulty: "easy" | "medium" | "hard"; source: string; chapter_id: string | null; marks: number | null; subjects: { code: string }; chapters: { name: string } | null; topics: { name: string } | null; question_keys: { answer: AnswerKey; solution: string | null } | null };
  }[];
  rows.sort((x, y) => x.test_sections.sort_order - y.test_sections.sort_order || x.position - y.position);
  const byQ = new Map(((resp.data ?? []) as { question_id: string; answer: Answer; outcome: Outcome | null; marks_awarded: number | null; time_spent_seconds: number; first_seen_order: number | null; mistake_type: string | null }[]).map((r) => [r.question_id, r]));
  const questions: ReportQuestion[] = rows.map((r, i) => {
    const res = byQ.get(r.question_id);
    const sec = scheme.sections.find((s) => s.key === r.test_sections.section_key);
    return {
      no: i + 1,
      id: r.question_id,
      subject: r.questions.subjects.code,
      sectionKey: r.test_sections.section_key,
      sectionLabel: r.test_sections.title,
      type: r.questions.question_type,
      topic: r.questions.topics?.name ?? r.questions.chapters?.name ?? "General",
      chapterId: r.questions.chapter_id,
      chapter: r.questions.chapters?.name ?? "",
      level: r.questions.difficulty,
      pyq: r.questions.source === "pyq",
      key: r.questions.question_keys?.answer ?? null,
      marked: res?.answer ?? null,
      outcome: res?.outcome ?? "unattempted",
      marks: Number(res?.marks_awarded ?? 0),
      maxMarks: Number(r.marks_override ?? r.questions.marks ?? sec?.marking.correct ?? 4),
      timeSeconds: res?.time_spent_seconds ?? 0,
      order: res?.first_seen_order ?? null,
      mistakeType: res?.mistake_type ?? null,
      solution: r.questions.question_keys?.solution ?? null,
    };
  });

  // History: baseline results + earlier online attempts of the same pattern.
  const [{ data: past }, { data: earlier }, { data: next }] = await Promise.all([
    db.from("past_results").select("name, taken_on, score, max_marks, pattern").eq("pattern", pattern).order("taken_on"),
    db
      .from("attempt_results")
      .select("total_score, max_score, test_attempts!inner(student_id, submitted_at, tests!inner(title, starts_at, marking_scheme))")
      .eq("test_attempts.student_id", att.student_id)
      .lt("test_attempts.submitted_at", att.submitted_at ?? new Date().toISOString()),
    db.from("tests").select("title, target_score, starts_at, marking_scheme").gt("starts_at", att.tests.starts_at).not("code", "is", null).order("starts_at").limit(6),
  ]);
  const history: CompareRow[] = [
    ...((past ?? []) as { name: string; taken_on: string; score: number; max_marks: number }[]).map((p) => ({ name: p.name, date: p.taken_on, score: Number(p.score), max: Number(p.max_marks) })),
    ...((earlier ?? []) as unknown as { total_score: number; max_score: number; test_attempts: { submitted_at: string; tests: { title: string; starts_at: string; marking_scheme: { name?: string } } } }[])
      .filter((e) => (/advanced/i.test(e.test_attempts.tests.marking_scheme?.name ?? "") ? "advanced" : "main") === pattern)
      .map((e) => ({ name: e.test_attempts.tests.title, date: istDate(e.test_attempts.tests.starts_at), score: Number(e.total_score), max: Number(e.max_score) })),
  ].sort((x, y) => x.date.localeCompare(y.date));
  const nextSame = ((next ?? []) as { title: string; target_score: number | null; starts_at: string; marking_scheme: { name?: string } }[]).find((t) => (/advanced/i.test(t.marking_scheme?.name ?? "") ? "advanced" : "main") === pattern);

  // Timetable for the 7 days after the exam (for the action plan).
  const examDate = istDate(att.submitted_at ?? att.tests.starts_at);
  const from = addDays(examDate, 1);
  const to = addDays(examDate, 7);
  const slots = expandSlots(await studentSlots(att.student_id, from, to), from, to);
  const upcomingSlots: PlanSlot[] = slots.flatMap((d) =>
    d.slots
      .filter((s) => ["study", "revision", "buffer"].includes(s.slot.activity) && !s.slot.virtual)
      .map((s) => ({ date: d.date, start: s.slot.start, end: s.slot.end, label: slotLabel(s.slot.start, s.slot.activity, (s.slot as { subject?: string | null }).subject ?? null), chapterId: (s.slot as { chapterId?: string | null }).chapterId ?? null, activity: s.slot.activity })),
  );

  const report = buildPerformanceReport({
    testTitle: att.tests.title,
    pattern,
    examDate: istDate(att.tests.starts_at),
    durationMinutes: att.tests.duration_minutes,
    coordinator: COORDINATOR(),
    target: att.tests.target_score !== null ? Number(att.tests.target_score) : null,
    questions,
    history,
    nextTest: nextSame ? { title: nextSame.title, target: nextSame.target_score !== null ? Number(nextSame.target_score) : null, date: istDate(nextSame.starts_at) } : null,
    upcomingSlots,
  });
  return { report, testId: att.tests.id, attemptId, status: att.status };
}

/** Wrong and skipped questions go into the Error Notebook automatically (once per question). */
export async function fillErrorNotebook(attemptId: string) {
  const db = supabaseAdmin();
  const { data: a } = await db.from("test_attempts").select("student_id").eq("id", attemptId).maybeSingle();
  if (!a) return 0;
  const { data: rows } = await db.from("responses").select("question_id, outcome, mistake_type").eq("attempt_id", attemptId).in("outcome", ["wrong", "partial", "unattempted"]);
  if (!rows?.length) return 0;
  const revisit = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const { error, count } = await db.from("mistake_notes").upsert(
    rows.map((r) => ({ student_id: a.student_id, question_id: r.question_id, attempt_id: attemptId, note: r.outcome === "unattempted" ? "Skipped in the test" : "", mistake_type: r.mistake_type, revisit_on: revisit, resolved: false })),
    { onConflict: "student_id,question_id", ignoreDuplicates: true, count: "exact" },
  );
  if (error) console.error("error notebook fill failed", error);
  return count ?? 0;
}
