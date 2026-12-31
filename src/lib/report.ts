import "server-only";
/** Builds the basic score report for one attempt (used by the result API and the results page). */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ApiError, must } from "@/lib/api";
import { scoreAndStore } from "@/lib/results";
import { percentileOf, rankOf, type Counts, type GroupSummary } from "@/core/scoring";
import type { AuthContext } from "@/lib/auth/guard";
import type { ActionItem, Flags, LabelledGroup, TimeAnalysis } from "@/core/analytics";

export type ReportStatus = "pending" | "ready";

export interface BasicReport {
  status: ReportStatus;
  attemptId: string;
  test: { id: string; title: string; kind: string; startsAt: string; resultRelease: string };
  submittedAt: string | null;
  submitReason: string | null;
  total?: number;
  maxMarks?: number;
  rank?: number;
  totalStudents?: number;
  percentile?: number;
  provisional?: boolean;
  accuracy?: number;
  attemptRate?: number;
  counts?: Counts;
  negativeMarks?: number;
  bySubject?: GroupSummary[];
  bySection?: GroupSummary[];
  byDifficulty?: GroupSummary[];
  comparison?: { batchAverage: number; topper: number; previous: { title: string; total: number; maxMarks: number } | null };
  byChapter?: LabelledGroup[];
  byTopic?: LabelledGroup[];
  time?: TimeAnalysis;
  flags?: Flags;
  actionPlan?: ActionItem[];
  mistakeTypes?: Record<string, number>;
  /** Short human label per question id, e.g. "Physics – Section A · Q3". */
  questionLabels?: Record<string, string>;
  student?: { id: string; name: string; rollNo: string | null };
  released?: boolean;
}

/** "Section title · Qn" for every question of a test, in paper order. */
export async function questionLabels(testId: string): Promise<Record<string, string>> {
  const rows = must(
    await supabaseAdmin().from("test_questions").select("question_id, position, test_sections!inner(title, sort_order)").eq("test_id", testId),
    "load question order",
  ) as unknown as { question_id: string; position: number; test_sections: { title: string; sort_order: number } }[];
  rows.sort((a, b) => a.test_sections.sort_order - b.test_sections.sort_order || a.position - b.position);
  const out: Record<string, string> = {};
  const counter = new Map<string, number>();
  for (const r of rows) {
    const n = (counter.get(r.test_sections.title) ?? 0) + 1;
    counter.set(r.test_sections.title, n);
    out[r.question_id] = `${r.test_sections.title} · Q${n}`;
  }
  return out;
}

export async function buildReport(attemptId: string, ctx: AuthContext): Promise<BasicReport> {
  const db = supabaseAdmin();
  const a = must(
    await db
      .from("test_attempts")
      .select("id, student_id, status, submitted_at, submit_reason, tests!inner(id, title, test_kind, starts_at, result_release, results_released_at)")
      .eq("id", attemptId)
      .maybeSingle(),
    "load the attempt",
  ) as {
    id: string;
    student_id: string;
    status: string;
    submitted_at: string | null;
    submit_reason: string | null;
    tests: { id: string; title: string; test_kind: string; starts_at: string; result_release: string; results_released_at: string | null };
  } | null;

  const isStaff = ctx.profile.role === "faculty" || ctx.profile.role === "admin";
  if (!a || (!isStaff && a.student_id !== ctx.userId)) throw new ApiError(404, "NOT_FOUND", "Result not found.");
  if (a.status === "in_progress") throw new ApiError(409, "NOT_SUBMITTED", "This test has not been submitted yet.");

  const t = a.tests;
  const base: BasicReport = {
    status: "pending",
    attemptId: a.id,
    test: { id: t.id, title: t.title, kind: t.test_kind, startsAt: t.starts_at, resultRelease: t.result_release },
    submittedAt: a.submitted_at,
    submitReason: a.submit_reason,
  };
  const released = !!t.results_released_at || t.result_release === "immediate";
  if (!released && !isStaff) return base;

  let result = (await db.from("attempt_results").select("*").eq("attempt_id", a.id).maybeSingle()).data;
  // Results computed before the full report existed are re-scored once to fill the new fields.
  if (!result || !result.time_analysis || !("totalSeconds" in result.time_analysis)) {
    await scoreAndStore(a.id);
    result = must(await db.from("attempt_results").select("*").eq("attempt_id", a.id).single(), "load the result");
  }

  // Everyone scored so far in this test (for rank, average and topper).
  const all = must(
    await db.from("attempt_results").select("total_score, test_attempts!inner(test_id)").eq("test_attempts.test_id", t.id),
    "load scores",
  ) as unknown as { total_score: number }[];
  const scores = all.map((r) => Number(r.total_score));
  const total = Number(result.total_score);
  const provisional = !t.results_released_at; // immediate tests: rank can still change until results are released

  // The student's previous scored test, for comparison.
  const prev = (
    await db
      .from("attempt_results")
      .select("total_score, max_score, test_attempts!inner(student_id, submitted_at, tests!inner(title))")
      .eq("test_attempts.student_id", a.student_id)
      .lt("test_attempts.submitted_at", a.submitted_at ?? new Date().toISOString())
      .order("computed_at", { ascending: false })
      .limit(1)
  ).data?.[0] as unknown as { total_score: number; max_score: number; test_attempts: { tests: { title: string } } } | undefined;

  const [labels, mistakeRows, studentRow] = await Promise.all([
    questionLabels(t.id),
    db.from("responses").select("mistake_type").eq("attempt_id", a.id).not("mistake_type", "is", null),
    db.from("profiles").select("id, full_name, roll_no").eq("id", a.student_id).single(),
  ]);
  const mistakeTypes: Record<string, number> = {};
  for (const r of (mistakeRows.data ?? []) as { mistake_type: string }[]) mistakeTypes[r.mistake_type] = (mistakeTypes[r.mistake_type] ?? 0) + 1;

  return {
    ...base,
    status: "ready",
    released: !!t.results_released_at || t.result_release === "immediate",
    byChapter: result.by_chapter,
    byTopic: result.by_topic,
    time: result.time_analysis,
    flags: result.flags,
    actionPlan: result.action_plan,
    mistakeTypes,
    questionLabels: labels,
    student: studentRow.data ? { id: studentRow.data.id, name: studentRow.data.full_name, rollNo: studentRow.data.roll_no } : undefined,
    total,
    maxMarks: Number(result.max_score),
    rank: result.rank ?? rankOf(total, scores),
    totalStudents: scores.length,
    percentile: result.percentile !== null ? Number(result.percentile) : percentileOf(total, scores),
    provisional,
    accuracy: Number(result.accuracy),
    attemptRate: Number(result.attempt_rate),
    counts: result.counts,
    negativeMarks: Number(result.negative_marks),
    bySubject: result.by_subject,
    bySection: result.by_section,
    byDifficulty: result.by_difficulty,
    comparison: {
      batchAverage: scores.length ? Math.round((scores.reduce((s, x) => s + x, 0) / scores.length) * 100) / 100 : 0,
      topper: scores.length ? Math.max(...scores) : 0,
      previous: prev ? { title: prev.test_attempts.tests.title, total: Number(prev.total_score), maxMarks: Number(prev.max_score) } : null,
    },
  };
}
