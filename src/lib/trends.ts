import "server-only";
/** Score history for one student (released results only, oldest first). */
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { TrendPoint } from "@/core/analytics";
import type { GroupSummary } from "@/core/scoring";

export interface StudentTrendPoint extends TrendPoint {
  attemptId: string;
  bySubject: GroupSummary[];
}

export async function studentTrends(studentId: string, opts: { includeUnreleased?: boolean } = {}): Promise<StudentTrendPoint[]> {
  const { data } = await supabaseAdmin()
    .from("attempt_results")
    .select(
      "attempt_id, total_score, max_score, accuracy, rank, percentile, by_subject, test_attempts!inner(student_id, submitted_at, tests!inner(id, title, starts_at, result_release, results_released_at))",
    )
    .eq("test_attempts.student_id", studentId);
  const rows = (data ?? []) as unknown as {
    attempt_id: string;
    total_score: number;
    max_score: number;
    accuracy: number;
    rank: number | null;
    percentile: number | null;
    by_subject: GroupSummary[];
    test_attempts: { submitted_at: string | null; tests: { id: string; title: string; starts_at: string; result_release: string; results_released_at: string | null } };
  }[];
  return rows
    .filter((r) => opts.includeUnreleased || r.test_attempts.tests.results_released_at || r.test_attempts.tests.result_release === "immediate")
    .map((r) => {
      const max = Number(r.max_score);
      const score = Number(r.total_score);
      return {
        attemptId: r.attempt_id,
        testId: r.test_attempts.tests.id,
        title: r.test_attempts.tests.title,
        date: r.test_attempts.tests.starts_at,
        score,
        maxMarks: max,
        percent: max ? Math.round((score / max) * 1000) / 10 : 0,
        accuracy: Number(r.accuracy),
        rank: r.rank,
        percentile: r.percentile !== null ? Number(r.percentile) : null,
        bySubject: r.by_subject ?? [],
      };
    })
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

/** Very rough JEE Main percentile range from recent test percentiles (optional feature; low confidence by design). */
export function predictPercentile(points: StudentTrendPoint[]): { range: [number, number]; basedOn: number; confidence: "low" | "medium" } | null {
  const recent = points.filter((p) => p.percentile !== null).slice(-5);
  if (recent.length < 2) return null;
  const vals = recent.map((p) => p.percentile as number);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const spread = Math.max(3, (Math.max(...vals) - Math.min(...vals)) / 2);
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n * 10) / 10));
  return { range: [clamp(avg - spread), clamp(avg + spread)], basedOn: vals.length, confidence: vals.length >= 4 ? "medium" : "low" };
}
