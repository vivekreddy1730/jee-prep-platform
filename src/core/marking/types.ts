/**
 * Marking-scheme types and validation.
 *
 * A marking scheme describes a whole paper as data: its sections, the question type in each,
 * how many questions, and the marks for correct / wrong / unattempted answers. Nothing about
 * JEE Main or Advanced is hard-coded elsewhere; presets.ts only supplies starting templates.
 */
import { z } from "zod";

export const QUESTION_TYPES = ["single", "multi", "numerical", "matching"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const partialRuleSchema = z.object({
  /** +points_per_option for each correct option chosen, only if no wrong option is chosen. */
  rule: z.literal("per_correct_option_if_no_wrong"),
  points_per_option: z.number().positive(),
  max_partial: z.number().positive(),
});

export const markingRuleSchema = z.object({
  correct: z.number(),
  wrong: z.number().max(0, "Wrong-answer marks must be 0 or negative"),
  unattempted: z.number().default(0),
  partial: partialRuleSchema.optional(),
});

export const sectionSchema = z.object({
  key: z.string().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/, "Use letters, digits, - or _"),
  title: z.string().min(1).max(120),
  /** Subject code, e.g. PHY / CHE / MAT. Must exist in the subjects table. */
  subject: z.string().min(1).max(10),
  question_type: z.enum(QUESTION_TYPES),
  question_count: z.number().int().positive().max(200),
  /** "Attempt any N of M" sections; null means all questions count. */
  attempt_limit: z.number().int().positive().nullable().default(null),
  marking: markingRuleSchema,
  numerical: z
    .object({ mode: z.literal("exact_or_range"), decimals: z.number().int().min(0).max(6).optional() })
    .optional(),
});

export const markingSchemeSchema = z
  .object({
    version: z.literal(1),
    name: z.string().min(1).max(120),
    duration_minutes: z.number().int().positive().max(600),
    sections: z.array(sectionSchema).min(1).max(30),
  })
  .superRefine((scheme, ctx) => {
    const keys = new Set<string>();
    scheme.sections.forEach((s, i) => {
      if (keys.has(s.key)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["sections", i, "key"], message: `Duplicate section key "${s.key}"` });
      }
      keys.add(s.key);
      if (s.attempt_limit !== null && s.attempt_limit > s.question_count) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["sections", i, "attempt_limit"], message: "Attempt limit cannot exceed question count" });
      }
      if (s.marking.partial && s.question_type !== "multi") {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["sections", i, "marking", "partial"], message: "Partial marking applies only to multi-correct sections" });
      }
    });
  });

export type PartialRule = z.infer<typeof partialRuleSchema>;
export type MarkingRule = z.infer<typeof markingRuleSchema>;
export type SchemeSection = z.infer<typeof sectionSchema>;
export type MarkingScheme = z.infer<typeof markingSchemeSchema>;

/** Highest possible score for a scheme (counts attempt limits). */
export function maxMarks(scheme: MarkingScheme): number {
  return scheme.sections.reduce((sum, s) => sum + (s.attempt_limit ?? s.question_count) * s.marking.correct, 0);
}
