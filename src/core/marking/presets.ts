/**
 * Starting templates for exam patterns. Admins copy these into exam_patterns and edit them;
 * tests always keep their own copy, so later edits never change old results.
 *
 * Patterns follow the latest official papers known when this was written. NTA/IIT can change
 * them every year, which is exactly why they are data and not code.
 */
import type { MarkingRule, MarkingScheme, QuestionType, SchemeSection } from "./types";

const SUBJECTS = [
  { code: "PHY", name: "Physics" },
  { code: "CHE", name: "Chemistry" },
  { code: "MAT", name: "Mathematics" },
] as const;

type Part = { suffix: string; label: string; type: QuestionType; count: number; marking: MarkingRule };

function build(name: string, duration: number, parts: Part[]): MarkingScheme {
  const sections: SchemeSection[] = [];
  for (const subject of SUBJECTS) {
    for (const p of parts) {
      sections.push({
        key: `${subject.code}-${p.suffix}`,
        title: `${subject.name} – ${p.label}`,
        subject: subject.code,
        question_type: p.type,
        question_count: p.count,
        attempt_limit: null,
        marking: p.marking,
        ...(p.type === "numerical" ? { numerical: { mode: "exact_or_range" as const, decimals: 2 } } : {}),
      });
    }
  }
  return { version: 1, name, duration_minutes: duration, sections };
}

/** JEE Main (NTA, 2025 onward): Section B also has −1 for a wrong answer. 75 Q, 300 marks. */
export const JEE_MAIN_2025 = build("JEE Main (NTA 2025 pattern)", 180, [
  { suffix: "A", label: "Section A (single correct)", type: "single", count: 20, marking: { correct: 4, wrong: -1, unattempted: 0 } },
  { suffix: "B", label: "Section B (numerical value)", type: "numerical", count: 5, marking: { correct: 4, wrong: -1, unattempted: 0 } },
]);

/** Same as above, but no negative marks in Section B (the older NTA rule, as in the original brief). */
export const JEE_MAIN_NO_NEG_B = build("JEE Main (Section B no negative)", 180, [
  { suffix: "A", label: "Section A (single correct)", type: "single", count: 20, marking: { correct: 4, wrong: -1, unattempted: 0 } },
  { suffix: "B", label: "Section B (numerical value)", type: "numerical", count: 5, marking: { correct: 4, wrong: 0, unattempted: 0 } },
]);

const MULTI_PARTIAL: MarkingRule = {
  correct: 4,
  wrong: -2,
  unattempted: 0,
  partial: { rule: "per_correct_option_if_no_wrong", points_per_option: 1, max_partial: 3 },
};

/** JEE Advanced Paper 1 style: 17 Q per subject, 60 marks per subject, 180 total. */
export const JEE_ADV_PAPER_1 = build("JEE Advanced – Paper 1", 180, [
  { suffix: "1", label: "Section 1 (single correct)", type: "single", count: 4, marking: { correct: 3, wrong: -1, unattempted: 0 } },
  { suffix: "2", label: "Section 2 (one or more correct)", type: "multi", count: 3, marking: MULTI_PARTIAL },
  { suffix: "3", label: "Section 3 (numerical value)", type: "numerical", count: 6, marking: { correct: 4, wrong: 0, unattempted: 0 } },
  { suffix: "4", label: "Section 4 (match the list)", type: "matching", count: 4, marking: { correct: 3, wrong: -1, unattempted: 0 } },
]);

/** JEE Advanced Paper 2 style: Section 4 is paragraph-based single-correct questions with no negative marks. */
export const JEE_ADV_PAPER_2 = build("JEE Advanced – Paper 2", 180, [
  { suffix: "1", label: "Section 1 (single correct)", type: "single", count: 4, marking: { correct: 3, wrong: -1, unattempted: 0 } },
  { suffix: "2", label: "Section 2 (one or more correct)", type: "multi", count: 3, marking: MULTI_PARTIAL },
  { suffix: "3", label: "Section 3 (numerical value)", type: "numerical", count: 6, marking: { correct: 4, wrong: 0, unattempted: 0 } },
  { suffix: "4", label: "Section 4 (paragraph based)", type: "single", count: 4, marking: { correct: 3, wrong: 0, unattempted: 0 } },
]);

export const PRESETS = [
  { examFamily: "main", scheme: JEE_MAIN_2025 },
  { examFamily: "main", scheme: JEE_MAIN_NO_NEG_B },
  { examFamily: "advanced", scheme: JEE_ADV_PAPER_1 },
  { examFamily: "advanced", scheme: JEE_ADV_PAPER_2 },
] as const;
