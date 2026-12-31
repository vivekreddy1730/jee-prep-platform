import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { DIFFICULTIES, QUESTION_TYPES } from "@/core/marking/types";
import { questionFingerprint } from "@/core/importers/questions";

export function contentHash(q: Parameters<typeof questionFingerprint>[0]): string {
  return createHash("sha256").update(questionFingerprint(q)).digest("hex");
}

const optionSchema = z.object({ key: z.enum(["A", "B", "C", "D"]), text: z.string().trim().min(1).max(5000) });
export const answerKeySchema = z.union([
  z.object({ keys: z.array(z.enum(["A", "B", "C", "D"])).min(1).max(4) }),
  z.object({ value: z.number().finite() }),
  z.object({ min: z.number().finite(), max: z.number().finite() }).refine((r) => r.min <= r.max, "min must be ≤ max"),
]);

/** Body for editing a question in the review screen. */
export const questionEditSchema = z
  .object({
    chapterId: z.string().uuid(),
    topicId: z.string().uuid().nullable(),
    questionType: z.enum(QUESTION_TYPES),
    difficulty: z.enum(DIFFICULTIES),
    body: z.string().trim().min(1).max(20000),
    imageUrl: z.string().url().startsWith("https://").nullable(),
    options: z.array(optionSchema).max(4),
    answer: answerKeySchema,
    solution: z.string().max(20000).nullable(),
    marks: z.number().nullable(),
    negativeMarks: z.number().max(0).nullable(),
    source: z.enum(["own", "pyq", "book"]),
    pyqYear: z.number().int().min(1978).max(2100).nullable(),
    pyqSession: z.string().max(200).nullable(),
  })
  .superRefine((q, ctx) => {
    const isNum = q.questionType === "numerical";
    if (!isNum && q.options.length !== 4) ctx.addIssue({ code: "custom", path: ["options"], message: "Four options (A–D) are required" });
    if (isNum && "keys" in q.answer) ctx.addIssue({ code: "custom", path: ["answer"], message: "A numerical question needs a number or a range" });
    if (!isNum && !("keys" in q.answer)) ctx.addIssue({ code: "custom", path: ["answer"], message: "Choose the correct option(s)" });
    if ((q.questionType === "single" || q.questionType === "matching") && "keys" in q.answer && q.answer.keys.length !== 1) {
      ctx.addIssue({ code: "custom", path: ["answer"], message: "Exactly one correct option" });
    }
  });

/** Reasons a question cannot be published yet (shown in the review screen). */
export function publishProblems(q: {
  question_type: string;
  chapter_id: string | null;
  options: { key: string; text: string }[];
  question_keys: { answer: unknown } | null;
  body: string;
}): string[] {
  const p: string[] = [];
  if (!q.body.trim()) p.push("Question text is empty");
  if (!q.chapter_id) p.push("Chapter is missing");
  if (!q.question_keys?.answer) p.push("Answer key is missing");
  if (q.question_type !== "numerical" && (q.options?.length ?? 0) !== 4) p.push("Needs four options");
  if (q.question_type !== "numerical" && q.options?.some((o) => !o.text?.trim())) p.push("An option is empty");
  // Unbalanced $ usually means a broken formula.
  const dollars = (q.body.match(/(?<!\\)\$/g) ?? []).length;
  if (dollars % 2 === 1) p.push("Unbalanced $ in the question text (broken formula?)");
  return p;
}
