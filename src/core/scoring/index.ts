/**
 * Pure scoring logic. No database, no network: everything comes in as plain data.
 *
 * Answers are stored by question id and option key ("A".."D"), never by on-screen position,
 * so shuffling questions or options never affects scoring.
 */
import type { MarkingRule, QuestionType } from "../marking/types";

/** What the student submitted. */
export type Answer = { keys: string[] } | { value: string } | null;

/** The correct answer, from question_keys.answer. */
export type AnswerKey = { keys: string[] } | { value: number } | { min: number; max: number };

export type Outcome = "correct" | "partial" | "wrong" | "unattempted";

export type QStatus = "not_visited" | "not_answered" | "answered" | "marked" | "answered_marked";

export interface ScoredResponse {
  outcome: Outcome;
  marks: number;
}

const EPSILON = 1e-6;

/** True when the answer actually contains something. */
export function hasAnswer(answer: Answer): boolean {
  if (!answer) return false;
  if ("keys" in answer) return answer.keys.length > 0;
  return answer.value.trim() !== "";
}

/**
 * NTA rule: only "Answered" and "Answered & Marked for Review" are evaluated.
 * "Marked for Review" without an answer, or a draft selection never saved, is not evaluated.
 */
export function isEvaluated(status: QStatus | undefined, answer: Answer): boolean {
  return (status === "answered" || status === "answered_marked") && hasAnswer(answer);
}

function parseNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function numericalMatches(key: AnswerKey, value: number): boolean {
  if ("min" in key) return value >= key.min - EPSILON && value <= key.max + EPSILON;
  if ("value" in key) return Math.abs(value - key.value) <= EPSILON * Math.max(1, Math.abs(key.value));
  return false;
}

/** Score one response against its key using the section's marking rule. */
export function scoreResponse(
  type: QuestionType,
  key: AnswerKey,
  answer: Answer,
  rule: MarkingRule,
): ScoredResponse {
  if (!hasAnswer(answer)) return { outcome: "unattempted", marks: rule.unattempted ?? 0 };

  if (type === "numerical") {
    if (!answer || !("value" in answer)) return { outcome: "wrong", marks: rule.wrong };
    const n = parseNumber(answer.value);
    if (n === null) return { outcome: "wrong", marks: rule.wrong };
    return numericalMatches(key, n) ? { outcome: "correct", marks: rule.correct } : { outcome: "wrong", marks: rule.wrong };
  }

  if (!answer || !("keys" in answer) || !("keys" in key)) return { outcome: "wrong", marks: rule.wrong };
  const chosen = new Set(answer.keys.map((k) => k.toUpperCase()));
  const correct = new Set(key.keys.map((k) => k.toUpperCase()));

  if (type === "single" || type === "matching") {
    if (chosen.size !== 1) return { outcome: "wrong", marks: rule.wrong };
    const [only] = [...chosen];
    return correct.has(only) ? { outcome: "correct", marks: rule.correct } : { outcome: "wrong", marks: rule.wrong };
  }

  // multi-correct
  const anyWrong = [...chosen].some((k) => !correct.has(k));
  if (anyWrong) return { outcome: "wrong", marks: rule.wrong };
  if (chosen.size === correct.size) return { outcome: "correct", marks: rule.correct };
  // Only some of the correct options, and no wrong one.
  if (rule.partial) {
    const marks = Math.min(chosen.size * rule.partial.points_per_option, rule.partial.max_partial);
    return { outcome: "partial", marks };
  }
  return { outcome: "wrong", marks: rule.wrong };
}

// ---------------------------------------------------------------------------
// Whole-attempt scoring
// ---------------------------------------------------------------------------

export interface QuestionMeta {
  subject: string;
  chapterId: string | null;
  topicId: string | null;
  difficulty: "easy" | "medium" | "hard";
  /** Per-question override of the section's correct / wrong marks. */
  marksOverride?: number | null;
  negativeOverride?: number | null;
}

export interface SectionInput {
  key: string;
  type: QuestionType;
  rule: MarkingRule;
  attemptLimit: number | null;
  /** Question ids in paper order (used for attempt limits). */
  questionIds: string[];
}

export interface ResponseInput {
  answer: Answer;
  status: QStatus;
  timeSpent: number;
}

export interface QuestionResult extends ScoredResponse {
  questionId: string;
  sectionKey: string;
  timeSpent: number;
}

export interface Counts {
  correct: number;
  partial: number;
  wrong: number;
  unattempted: number;
}

export interface GroupSummary extends Counts {
  key: string;
  marks: number;
  maxMarks: number;
  attempted: number;
  accuracy: number;
}

export interface AttemptScore {
  total: number;
  maxMarks: number;
  negativeMarks: number;
  counts: Counts;
  attempted: number;
  totalQuestions: number;
  accuracy: number;
  attemptRate: number;
  perQuestion: QuestionResult[];
  bySection: GroupSummary[];
  bySubject: GroupSummary[];
  byDifficulty: GroupSummary[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function emptyGroup(key: string): GroupSummary {
  return { key, marks: 0, maxMarks: 0, attempted: 0, accuracy: 0, correct: 0, partial: 0, wrong: 0, unattempted: 0 };
}

function addTo(group: GroupSummary, r: ScoredResponse, max: number) {
  group.marks += r.marks;
  group.maxMarks += max;
  group[r.outcome] += 1;
  if (r.outcome !== "unattempted") group.attempted += 1;
}

function finish(groups: Map<string, GroupSummary>): GroupSummary[] {
  return [...groups.values()].map((g) => ({
    ...g,
    marks: round2(g.marks),
    accuracy: g.attempted ? round2((g.correct / g.attempted) * 100) : 0,
  }));
}

/** Score a whole attempt. Accuracy = fully correct ÷ attempted × 100 (partial answers are not "correct"). */
export function scoreAttempt(
  sections: SectionInput[],
  keys: Record<string, AnswerKey>,
  meta: Record<string, QuestionMeta>,
  responses: Record<string, ResponseInput | undefined>,
): AttemptScore {
  const perQuestion: QuestionResult[] = [];
  const bySection = new Map<string, GroupSummary>();
  const bySubject = new Map<string, GroupSummary>();
  const byDifficulty = new Map<string, GroupSummary>();
  let total = 0;
  let maxTotal = 0;
  let negative = 0;
  const counts: Counts = { correct: 0, partial: 0, wrong: 0, unattempted: 0 };

  for (const section of sections) {
    let evaluatedSoFar = 0;
    for (const qid of section.questionIds) {
      const m = meta[qid];
      const key = keys[qid];
      const resp = responses[qid];
      const rule: MarkingRule = {
        ...section.rule,
        correct: m?.marksOverride ?? section.rule.correct,
        wrong: m?.negativeOverride ?? section.rule.wrong,
      };

      let answer: Answer = null;
      if (resp && isEvaluated(resp.status, resp.answer)) {
        // "Attempt any N": only the first N answered questions (paper order) are evaluated.
        if (section.attemptLimit === null || evaluatedSoFar < section.attemptLimit) {
          answer = resp.answer;
          evaluatedSoFar += 1;
        }
      }

      const scored: ScoredResponse = key
        ? scoreResponse(section.type, key, answer, rule)
        : { outcome: "unattempted", marks: 0 }; // missing key: never penalise the student

      total += scored.marks;
      if (scored.marks < 0) negative += -scored.marks;
      counts[scored.outcome] += 1;
      perQuestion.push({ ...scored, questionId: qid, sectionKey: section.key, timeSpent: resp?.timeSpent ?? 0 });

      const qMax = rule.correct;
      for (const [map, k] of [
        [bySection, section.key],
        [bySubject, m?.subject ?? "?"],
        [byDifficulty, m?.difficulty ?? "medium"],
      ] as const) {
        if (!map.has(k)) map.set(k, emptyGroup(k));
        addTo(map.get(k)!, scored, qMax);
      }
    }
    maxTotal += (section.attemptLimit ?? section.questionIds.length) * section.rule.correct;
  }

  const attempted = counts.correct + counts.partial + counts.wrong;
  const totalQuestions = perQuestion.length;
  return {
    total: round2(total),
    maxMarks: maxTotal,
    negativeMarks: round2(negative),
    counts,
    attempted,
    totalQuestions,
    accuracy: attempted ? round2((counts.correct / attempted) * 100) : 0,
    attemptRate: totalQuestions ? round2((attempted / totalQuestions) * 100) : 0,
    perQuestion,
    bySection: finish(bySection),
    bySubject: finish(bySubject),
    byDifficulty: finish(byDifficulty),
  };
}

// ---------------------------------------------------------------------------
// Rank and percentile
// ---------------------------------------------------------------------------

/** Competition ranking: equal scores share a rank (1, 2, 2, 4). */
export function rankOf(score: number, allScores: number[]): number {
  return 1 + allScores.filter((s) => s > score).length;
}

/** Percentile = students scoring below ÷ total students × 100. */
export function percentileOf(score: number, allScores: number[]): number {
  if (allScores.length === 0) return 0;
  return round2((allScores.filter((s) => s < score).length / allScores.length) * 100);
}
