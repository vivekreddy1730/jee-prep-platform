import "server-only";
/**
 * Scoring service: loads an attempt's data, runs the pure scorer from src/core/scoring,
 * and stores the result once in attempt_results (reports read from there).
 */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ApiError, must } from "@/lib/api";
import {
  percentileOf,
  rankOf,
  scoreAttempt,
  type AnswerKey,
  type AttemptScore,
  type QStatus,
  type QuestionMeta,
  type ResponseInput,
  type SectionInput,
} from "@/core/scoring";
import { markingSchemeSchema } from "@/core/marking/types";
import { linkReportToTrackers } from "@/lib/trackers";
import { notify } from "@/lib/notify";
import {
  analyseAttempt,
  DEFAULT_SETTINGS,
  DEFAULT_THRESHOLDS,
  type AnalyticsQuestion,
  type AnalyticsSettings,
  type Thresholds,
  type Weightage,
} from "@/core/analytics";

export interface QuestionInfo {
  type: string;
  chapterName: string | null;
  chapterWeightage: Weightage;
  topicName: string | null;
}

/** Report thresholds and analytics settings from app_settings (falls back to defaults). */
export async function loadAnalyticsSettings(): Promise<{ thresholds: Thresholds; settings: AnalyticsSettings }> {
  const { data } = await supabaseAdmin().from("app_settings").select("key, value").in("key", ["report_thresholds", "analytics"]);
  const get = (k: string) => (data ?? []).find((r) => r.key === k)?.value as Record<string, unknown> | undefined;
  const t = get("report_thresholds");
  const a = get("analytics");
  return {
    thresholds: { strong: Number(t?.strong ?? DEFAULT_THRESHOLDS.strong), weak: Number(t?.weak ?? DEFAULT_THRESHOLDS.weak) },
    settings: {
      guessSeconds: Number(a?.guess_seconds ?? DEFAULT_SETTINGS.guessSeconds),
      tooLongFactor: Number(a?.too_long_factor ?? DEFAULT_SETTINGS.tooLongFactor),
      expectedSeconds: (a?.expected_seconds as Record<string, number>) ?? DEFAULT_SETTINGS.expectedSeconds,
    },
  };
}

interface TestQuestionRow {
  question_id: string;
  position: number;
  marks_override: number | null;
  negative_override: number | null;
  test_sections: { section_key: string; sort_order: number };
  questions: {
    question_type: string;
    difficulty: "easy" | "medium" | "hard";
    chapter_id: string | null;
    topic_id: string | null;
    marks: number | null;
    negative_marks: number | null;
    subjects: { code: string };
    chapters: { name: string; weightage: Weightage } | null;
    topics: { name: string } | null;
    question_keys: { answer: AnswerKey } | null;
  };
}

/** Everything needed to score any attempt of one test (loaded once per test). */
export async function loadTestScoringData(testId: string) {
  const db = supabaseAdmin();
  const test = must(
    await db.from("tests").select("id, marking_scheme, result_release, results_released_at").eq("id", testId).single(),
    "load the test",
  ) as { id: string; marking_scheme: unknown; result_release: string; results_released_at: string | null };
  const scheme = markingSchemeSchema.parse(test.marking_scheme);
  const rows = must(
    await db
      .from("test_questions")
      .select(
        "question_id, position, marks_override, negative_override, test_sections!inner(section_key, sort_order), questions!inner(question_type, difficulty, chapter_id, topic_id, marks, negative_marks, subjects!inner(code), chapters(name, weightage), topics(name), question_keys(answer))",
      )
      .eq("test_id", testId),
    "load test questions",
  ) as unknown as TestQuestionRow[];

  const keys: Record<string, AnswerKey> = {};
  const meta: Record<string, QuestionMeta> = {};
  const info: Record<string, QuestionInfo> = {};
  const bySection = new Map<string, TestQuestionRow[]>();
  for (const r of rows) {
    if (r.questions.question_keys) keys[r.question_id] = r.questions.question_keys.answer;
    meta[r.question_id] = {
      subject: r.questions.subjects.code,
      chapterId: r.questions.chapter_id,
      topicId: r.questions.topic_id,
      difficulty: r.questions.difficulty,
      marksOverride: r.marks_override ?? r.questions.marks,
      negativeOverride: r.negative_override ?? r.questions.negative_marks,
    };
    info[r.question_id] = {
      type: r.questions.question_type,
      chapterName: r.questions.chapters?.name ?? null,
      chapterWeightage: r.questions.chapters?.weightage ?? null,
      topicName: r.questions.topics?.name ?? null,
    };
    const k = r.test_sections.section_key;
    if (!bySection.has(k)) bySection.set(k, []);
    bySection.get(k)!.push(r);
  }

  const sections: SectionInput[] = scheme.sections.map((s) => ({
    key: s.key,
    type: s.question_type,
    rule: s.marking,
    attemptLimit: s.attempt_limit,
    questionIds: (bySection.get(s.key) ?? []).sort((a, b) => a.position - b.position).map((r) => r.question_id),
  }));

  const analytics = await loadAnalyticsSettings();
  return { test, sections, keys, meta, info, analytics };
}

type ScoringData = Awaited<ReturnType<typeof loadTestScoringData>>;

/** Score one submitted attempt and save it (responses + attempt_results). */
export async function scoreAndStore(attemptId: string, data?: ScoringData): Promise<AttemptScore> {
  const db = supabaseAdmin();
  const attempt = must(await db.from("test_attempts").select("id, test_id, status").eq("id", attemptId).single(), "load the attempt") as {
    id: string;
    test_id: string;
    status: string;
  };
  if (attempt.status === "in_progress") throw new ApiError(409, "NOT_SUBMITTED", "This attempt has not been submitted yet.");
  const d = data ?? (await loadTestScoringData(attempt.test_id));

  const respRows = must(
    await db.from("responses").select("question_id, answer, status, time_spent_seconds, first_seen_order").eq("attempt_id", attemptId),
    "load responses",
  ) as { question_id: string; answer: ResponseInput["answer"]; status: QStatus; time_spent_seconds: number; first_seen_order: number | null }[];
  const responses: Record<string, ResponseInput> = {};
  for (const r of respRows) responses[r.question_id] = { answer: r.answer, status: r.status, timeSpent: r.time_spent_seconds };

  const score = scoreAttempt(d.sections, d.keys, d.meta, responses);
  const sectionRule = new Map(d.sections.map((s) => [s.key, s.rule]));
  const aq: AnalyticsQuestion[] = score.perQuestion.map((q) => {
    const m = d.meta[q.questionId];
    const i = d.info[q.questionId];
    return {
      questionId: q.questionId,
      sectionKey: q.sectionKey,
      subject: m.subject,
      type: i?.type ?? "single",
      difficulty: m.difficulty,
      chapterId: m.chapterId,
      chapterName: i?.chapterName ?? null,
      chapterWeightage: i?.chapterWeightage ?? null,
      topicId: m.topicId,
      topicName: i?.topicName ?? null,
      outcome: q.outcome,
      marks: q.marks,
      maxMarks: Number(m.marksOverride ?? sectionRule.get(q.sectionKey)?.correct ?? 0),
      timeSpent: q.timeSpent,
      order: respRows.find((r) => r.question_id === q.questionId)?.first_seen_order ?? null,
    };
  });
  const an = analyseAttempt(aq, d.analytics.thresholds, d.analytics.settings);

  // Store per-question marks/outcome (one batched upsert).
  const updates = score.perQuestion.map((q) => {
    const r = respRows.find((x) => x.question_id === q.questionId);
    return {
      attempt_id: attemptId,
      question_id: q.questionId,
      answer: r?.answer ?? null,
      status: r?.status ?? "not_visited",
      time_spent_seconds: r?.time_spent_seconds ?? 0,
      marks_awarded: q.marks,
      outcome: q.outcome,
    };
  });
  if (updates.length) must(await db.from("responses").upsert(updates, { onConflict: "attempt_id,question_id" }), "save marks");

  must(
    await db.from("attempt_results").upsert(
      {
        attempt_id: attemptId,
        total_score: score.total,
        max_score: score.maxMarks,
        accuracy: score.accuracy,
        attempt_rate: score.attemptRate,
        counts: score.counts,
        negative_marks: score.negativeMarks,
        by_section: score.bySection,
        by_subject: score.bySubject,
        by_difficulty: score.byDifficulty,
        by_chapter: an.byChapter,
        by_topic: an.byTopic,
        time_analysis: an.time,
        flags: an.flags,
        action_plan: an.actionPlan,
        computed_at: new Date().toISOString(),
      },
      { onConflict: "attempt_id" },
    ),
    "save the result",
  );
  // Immediate-result tests: the student sees the report now, so link it to the trackers now.
  if (d.test.result_release === "immediate" || d.test.results_released_at) {
    await linkReportToTrackers(attemptId).catch((e) => console.error("tracker link failed", e));
    const { fillErrorNotebook } = await import("@/lib/performance-report");
    await fillErrorNotebook(attemptId).catch((e) => console.error("error notebook fill failed", e));
  }
  return score;
}

/** Recompute rank and percentile for every scored attempt of a test. */
export async function updateRanks(testId: string) {
  const db = supabaseAdmin();
  const rows = must(
    await db.from("attempt_results").select("attempt_id, total_score, test_attempts!inner(test_id)").eq("test_attempts.test_id", testId),
    "load scores",
  ) as unknown as { attempt_id: string; total_score: number }[];
  const scores = rows.map((r) => Number(r.total_score));
  for (const r of rows) {
    const s = Number(r.total_score);
    must(
      await db.from("attempt_results").update({ rank: rankOf(s, scores), percentile: percentileOf(s, scores) }).eq("attempt_id", r.attempt_id),
      "save rank",
    );
  }
  return rows.length;
}

/** Faculty action: close any expired attempts, score everything, rank, and release. */
export async function releaseResults(testId: string) {
  const db = supabaseAdmin();
  must(await db.rpc("finalize_expired_attempts"), "close expired attempts");
  const attempts = must(
    await db.from("test_attempts").select("id").eq("test_id", testId).neq("status", "in_progress"),
    "load attempts",
  ) as { id: string }[];
  const data = await loadTestScoringData(testId);
  for (const a of attempts) await scoreAndStore(a.id, data);
  await updateRanks(testId);
  must(
    await db.from("tests").update({ results_released_at: new Date().toISOString(), status: "results_out" }).eq("id", testId),
    "release results",
  );
  // Weak areas → syllabus flags + revision suggestions, and tell every student their result is out.
  for (const a of attempts) await linkReportToTrackers(a.id).catch((e) => console.error("tracker link failed", e));
  const { data: rows } = await db.from("test_attempts").select("id, student_id, tests!inner(title)").eq("test_id", testId).neq("status", "in_progress");
  for (const r of (rows ?? []) as unknown as { id: string; student_id: string; tests: { title: string } }[]) {
    await notify([r.student_id], {
      kind: "result",
      title: `Result out: ${r.tests.title}`,
      body: "Open your report to see your score, rank and what to revise next.",
      link: `/results/${r.id}`,
      dedupeKey: `result:${r.id}`,
      channels: { push: true, email: true },
    });
  }
  return attempts.length;
}
