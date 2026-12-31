/**
 * Pure report analytics (Phase 2). No database, no network.
 *
 * Takes the per-question results of one scored attempt plus question metadata and produces:
 * chapter- and topic-wise summaries with Strong / Average / Weak labels, time analysis,
 * flags (silly mistakes, probable guesses, risky attempts) and a short action plan.
 */
import type { Outcome } from "../scoring";

export type Label = "strong" | "average" | "weak";
export type Weightage = "High" | "Medium" | "Low" | null;

export interface Thresholds {
  strong: number; // accuracy % at or above = strong
  weak: number; // accuracy % below = weak
}

export interface AnalyticsSettings {
  guessSeconds: number; // answered faster than this = probable guess
  tooLongFactor: number; // spent more than expected × factor = "too long"
  expectedSeconds: Record<string, number>; // per question type
}

export const DEFAULT_THRESHOLDS: Thresholds = { strong: 80, weak: 50 };
export const DEFAULT_SETTINGS: AnalyticsSettings = {
  guessSeconds: 15,
  tooLongFactor: 1.5,
  expectedSeconds: { single: 120, multi: 180, numerical: 180, matching: 150 },
};

export interface AnalyticsQuestion {
  questionId: string;
  sectionKey: string;
  subject: string;
  type: string;
  difficulty: "easy" | "medium" | "hard";
  chapterId: string | null;
  chapterName: string | null;
  chapterWeightage?: Weightage;
  topicId: string | null;
  topicName: string | null;
  outcome: Outcome;
  marks: number;
  maxMarks: number;
  timeSpent: number;
  order?: number | null; // order in which the student first opened the question
}

export interface LabelledGroup {
  key: string;
  name: string;
  subject: string;
  parent?: string; // chapter name, for topics
  total: number;
  attempted: number;
  correct: number;
  partial: number;
  wrong: number;
  unattempted: number;
  marks: number;
  maxMarks: number;
  accuracy: number;
  seconds: number;
  label: Label;
}

export interface TimeAnalysis {
  totalSeconds: number;
  perSubject: { key: string; seconds: number; attempted: number; correct: number; avgSecondsPerAttempt: number }[];
  perQuestion: { questionId: string; seconds: number; outcome: Outcome; subject: string; expected: number }[];
  tooLongAndWrong: string[];
  attemptOrder: string[];
}

export interface Flags {
  sillyMistakes: string[];
  probableGuesses: string[];
  riskyAttempts: string[];
}

export interface ActionItem {
  key: string;
  kind: "topic" | "chapter";
  chapterId: string | null;
  topicId: string | null;
  title: string;
  subject: string;
  reason: string;
  practiceCount: number;
  label: Label;
}

export interface AttemptAnalytics {
  byChapter: LabelledGroup[];
  byTopic: LabelledGroup[];
  time: TimeAnalysis;
  flags: Flags;
  actionPlan: ActionItem[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function labelFor(accuracy: number, attempted: number, t: Thresholds = DEFAULT_THRESHOLDS): Label {
  if (attempted === 0) return "weak"; // skipped everything in this area
  if (accuracy >= t.strong) return "strong";
  if (accuracy < t.weak) return "weak";
  return "average";
}

function group(
  qs: AnalyticsQuestion[],
  keyOf: (q: AnalyticsQuestion) => string | null,
  nameOf: (q: AnalyticsQuestion) => string,
  t: Thresholds,
  parentOf?: (q: AnalyticsQuestion) => string | undefined,
): LabelledGroup[] {
  const map = new Map<string, LabelledGroup>();
  for (const q of qs) {
    const key = keyOf(q);
    if (!key) continue;
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        name: nameOf(q),
        subject: q.subject,
        parent: parentOf?.(q),
        total: 0,
        attempted: 0,
        correct: 0,
        partial: 0,
        wrong: 0,
        unattempted: 0,
        marks: 0,
        maxMarks: 0,
        accuracy: 0,
        seconds: 0,
        label: "weak",
      };
      map.set(key, g);
    }
    g.total++;
    g[q.outcome]++;
    if (q.outcome !== "unattempted") g.attempted++;
    g.marks += q.marks;
    g.maxMarks += q.maxMarks;
    g.seconds += q.timeSpent;
  }
  return [...map.values()].map((g) => {
    const accuracy = g.attempted ? round2((g.correct / g.attempted) * 100) : 0;
    return { ...g, marks: round2(g.marks), accuracy, label: labelFor(accuracy, g.attempted, t) };
  });
}

const LABEL_ORDER: Record<Label, number> = { weak: 0, average: 1, strong: 2 };
const WEIGHT_ORDER: Record<string, number> = { High: 0, Medium: 1, Low: 2 };

export function analyseAttempt(
  questions: AnalyticsQuestion[],
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
  settings: AnalyticsSettings = DEFAULT_SETTINGS,
): AttemptAnalytics {
  const byChapter = group(questions, (q) => q.chapterId, (q) => q.chapterName ?? "Unknown chapter", thresholds).sort(
    (a, b) => LABEL_ORDER[a.label] - LABEL_ORDER[b.label] || a.accuracy - b.accuracy,
  );
  const byTopic = group(
    questions,
    (q) => q.topicId,
    (q) => q.topicName ?? "Unknown topic",
    thresholds,
    (q) => q.chapterName ?? undefined,
  ).sort((a, b) => LABEL_ORDER[a.label] - LABEL_ORDER[b.label] || a.accuracy - b.accuracy);

  // ---- time
  const expectedOf = (q: AnalyticsQuestion) => settings.expectedSeconds[q.type] ?? 150;
  const subjMap = new Map<string, { seconds: number; attempted: number; correct: number }>();
  for (const q of questions) {
    const s = subjMap.get(q.subject) ?? { seconds: 0, attempted: 0, correct: 0 };
    s.seconds += q.timeSpent;
    if (q.outcome !== "unattempted") s.attempted++;
    if (q.outcome === "correct") s.correct++;
    subjMap.set(q.subject, s);
  }
  const time: TimeAnalysis = {
    totalSeconds: questions.reduce((s, q) => s + q.timeSpent, 0),
    perSubject: [...subjMap.entries()].map(([key, s]) => ({
      key,
      ...s,
      avgSecondsPerAttempt: s.attempted ? Math.round(s.seconds / s.attempted) : 0,
    })),
    perQuestion: questions.map((q) => ({ questionId: q.questionId, seconds: q.timeSpent, outcome: q.outcome, subject: q.subject, expected: expectedOf(q) })),
    tooLongAndWrong: questions
      .filter((q) => (q.outcome === "wrong" || q.outcome === "partial") && q.timeSpent > expectedOf(q) * settings.tooLongFactor)
      .map((q) => q.questionId),
    attemptOrder: questions
      .filter((q) => typeof q.order === "number")
      .sort((a, b) => (a.order as number) - (b.order as number))
      .map((q) => q.questionId),
  };

  // ---- flags
  const flags: Flags = {
    // Wrong on an easy question despite spending real time on it.
    sillyMistakes: questions.filter((q) => q.outcome === "wrong" && q.difficulty === "easy" && q.timeSpent >= settings.guessSeconds).map((q) => q.questionId),
    // Answered (right or wrong) faster than anyone can read and solve.
    probableGuesses: questions.filter((q) => q.outcome !== "unattempted" && q.timeSpent < settings.guessSeconds).map((q) => q.questionId),
    // Hard question answered wrong with a negative mark: the attempt cost marks.
    riskyAttempts: questions.filter((q) => q.outcome === "wrong" && q.marks < 0 && q.difficulty === "hard").map((q) => q.questionId),
  };

  // ---- action plan: weakest areas first, topic level where we have topics, else chapter level.
  const topicChapterIds = new Set(questions.filter((q) => q.topicId).map((q) => q.chapterId));
  const weightOf = (chapterId: string | null) => questions.find((q) => q.chapterId === chapterId)?.chapterWeightage ?? null;
  const candidates: (LabelledGroup & { kind: "topic" | "chapter"; chapterId: string | null; topicId: string | null })[] = [
    ...byTopic.map((g) => ({ ...g, kind: "topic" as const, topicId: g.key, chapterId: questions.find((q) => q.topicId === g.key)?.chapterId ?? null })),
    // Chapters whose questions had no topic tag at all.
    ...byChapter
      .filter((g) => !topicChapterIds.has(g.key))
      .map((g) => ({ ...g, kind: "chapter" as const, topicId: null, chapterId: g.key })),
  ];
  const actionPlan: ActionItem[] = candidates
    .filter((g) => g.label !== "strong")
    .sort(
      (a, b) =>
        LABEL_ORDER[a.label] - LABEL_ORDER[b.label] ||
        b.maxMarks - b.marks - (a.maxMarks - a.marks) ||
        (WEIGHT_ORDER[weightOf(a.chapterId) ?? "Low"] ?? 3) - (WEIGHT_ORDER[weightOf(b.chapterId) ?? "Low"] ?? 3),
    )
    .slice(0, 6)
    .map((g) => ({
      key: g.key,
      kind: g.kind,
      chapterId: g.chapterId,
      topicId: g.topicId,
      title: g.kind === "topic" && g.parent ? `${g.parent} → ${g.name}` : g.name,
      subject: g.subject,
      label: g.label,
      practiceCount: g.label === "weak" ? 15 : 8,
      reason:
        g.attempted === 0
          ? `Not attempted (${g.total} question${g.total === 1 ? "" : "s"}). Revise the basics first.`
          : `Accuracy ${g.accuracy}% (${g.correct} of ${g.attempted} correct); lost ${round2(g.maxMarks - g.marks)} marks.`,
    }));

  return { byChapter, byTopic, time, flags, actionPlan };
}

// ---------------------------------------------------------------------------- trends

export interface TrendPoint {
  testId: string;
  title: string;
  date: string;
  score: number;
  maxMarks: number;
  percent: number;
  accuracy: number;
  rank: number | null;
  percentile: number | null;
}

/** True if the last `n` tests show a drop of at least `dropPercent` percentage points. */
export function isDeclining(points: TrendPoint[], dropPercent = 10, n = 2): boolean {
  if (points.length < n + 1) return false;
  const recent = points.slice(-(n + 1));
  for (let i = 1; i < recent.length; i++) if (recent[i].percent >= recent[i - 1].percent) return false;
  return recent[0].percent - recent[recent.length - 1].percent >= dropPercent;
}

// ---------------------------------------------------------------------------- spaced revision

/** Dates for spaced revision after finishing a topic (default 1, 3, 7, 21, 45 days). */
export function revisionDates(completedOn: string, days: number[] = [1, 3, 7, 21, 45]): string[] {
  const base = Date.parse(completedOn + "T00:00:00Z");
  return days.map((d) => new Date(base + d * 86_400_000).toISOString().slice(0, 10));
}

/** Next revision date after `today`, or null when all revisions are done. */
export function nextRevision(completedOn: string, today: string, days?: number[]): string | null {
  return revisionDates(completedOn, days).find((d) => d >= today) ?? null;
}
