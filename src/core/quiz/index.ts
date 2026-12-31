/**
 * Quiz questions (pure): schema for AI output, validation, and grading.
 * Labels: "PYQ" questions come ONLY from the coach's uploaded PYQ bank (with their real year/session);
 * AI questions are labelled "AI · PYQ-style" or "AI · Tough" and never carry a year.
 */
import { z } from "zod";
import { scoreResponse, type Answer, type AnswerKey } from "../scoring";

export const quizQuestionSchema = z
  .object({
    type: z.enum(["single", "multi", "numerical"]),
    question: z.string().min(10).max(3000),
    options: z.array(z.object({ key: z.enum(["A", "B", "C", "D"]), text: z.string().min(1).max(1000) })).max(4).default([]),
    answer: z.union([z.object({ keys: z.array(z.enum(["A", "B", "C", "D"])).min(1).max(4) }), z.object({ value: z.number() }), z.object({ min: z.number(), max: z.number() })]),
    solution: z.string().min(10).max(5000),
    difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
    style: z.enum(["pyq_style", "tough", "concept"]).default("concept"),
    chapter: z.string().max(200).default(""),
    topic: z.string().max(200).default(""),
  })
  .superRefine((q, ctx) => {
    if (q.type === "numerical") {
      if ("keys" in q.answer) ctx.addIssue({ code: "custom", message: "numerical question needs a number answer" });
      return;
    }
    if (q.options.length !== 4) ctx.addIssue({ code: "custom", message: "MCQ needs exactly 4 options A-D" });
    const keys = q.options.map((o) => o.key).join("");
    if (keys !== "ABCD") ctx.addIssue({ code: "custom", message: "options must be keyed A, B, C, D in order" });
    const texts = q.options.map((o) => o.text.trim().toLowerCase());
    if (new Set(texts).size !== texts.length) ctx.addIssue({ code: "custom", message: "duplicate options" });
    if (!("keys" in q.answer)) ctx.addIssue({ code: "custom", message: "MCQ needs answer.keys" });
    else if (q.type === "single" && q.answer.keys.length !== 1) ctx.addIssue({ code: "custom", message: "single-correct needs exactly one key" });
  });

export type AiQuestion = z.infer<typeof quizQuestionSchema>;

export interface QuizQuestion {
  id: string;
  type: "single" | "multi" | "numerical";
  question: string;
  options: { key: string; text: string }[];
  answer: AnswerKey;
  solution: string;
  difficulty: "easy" | "medium" | "hard";
  label: string; // "PYQ 2024 · Session 1 …" | "AI · PYQ-style" | "AI · Tough" | "AI" | "Question bank"
  origin: "pyq_bank" | "bank" | "ai";
  chapter: string;
  topic: string;
}

/** Parses the model's JSON ({questions:[...]}) keeping only valid questions. */
export function validateAiQuiz(v: unknown, min: number): AiQuestion[] {
  const arr = (v as { questions?: unknown[] })?.questions;
  if (!Array.isArray(arr)) throw new Error("expected {questions:[...]}");
  const ok: AiQuestion[] = [];
  const errors: string[] = [];
  for (const q of arr) {
    const r = quizQuestionSchema.safeParse(q);
    if (r.success) ok.push(r.data);
    else errors.push(r.error.issues[0]?.message ?? "invalid");
  }
  const seen = new Set<string>();
  const unique = ok.filter((q) => {
    const k = q.question.trim().toLowerCase().slice(0, 120);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (unique.length < min) throw new Error(`only ${unique.length} valid questions (${errors.slice(0, 3).join("; ")})`);
  return unique;
}

export function labelFor(q: AiQuestion): string {
  return q.style === "pyq_style" ? "AI · PYQ-style" : q.style === "tough" ? "AI · Tough" : "AI";
}

export interface GradedQuestion {
  id: string;
  outcome: "correct" | "partial" | "wrong" | "unattempted";
  marks: number;
  yourAnswer: Answer;
  correctAnswer: AnswerKey;
}

/** JEE-style marking for practice: +4 / −1 (multi: +4 / partial / −2, numerical: +4 / 0). */
export function gradeQuiz(questions: QuizQuestion[], answers: Record<string, Answer>): { results: GradedQuestion[]; correct: number; total: number; score: number; max: number } {
  const results = questions.map((q) => {
    const a = answers[q.id] ?? null;
    const rule =
      q.type === "multi"
        ? { correct: 4, wrong: -2, unattempted: 0, partial: { rule: "per_correct_option_if_no_wrong" as const, points_per_option: 1, max_partial: 3 } }
        : q.type === "numerical"
          ? { correct: 4, wrong: 0, unattempted: 0 }
          : { correct: 4, wrong: -1, unattempted: 0 };
    const r = scoreResponse(q.type, q.answer, a, rule);
    return { id: q.id, outcome: r.outcome, marks: r.marks, yourAnswer: a, correctAnswer: q.answer };
  });
  return {
    results,
    correct: results.filter((r) => r.outcome === "correct").length,
    total: questions.length,
    score: results.reduce((s, r) => s + r.marks, 0),
    max: questions.length * 4,
  };
}

export const QUIZ_SYSTEM_PROMPT = `You are an expert JEE Main and JEE Advanced paper setter for Class 11 Physics, Chemistry and Mathematics.
Write original questions with correct answers and clear step-by-step solutions. Use LaTeX between $...$ for maths.
Never claim a question is a real previous-year question and never add a year or session.
Answer with JSON only, no commentary.`;

export function quizPrompt(opts: { topics: string[]; count: number; toughShare?: number }): string {
  const tough = Math.round(opts.count * (opts.toughShare ?? 0.3));
  const pyqStyle = Math.max(0, opts.count - tough - Math.round(opts.count * 0.2));
  return `Create ${opts.count} questions on these completed topics:
${opts.topics.map((t) => `- ${t}`).join("\n")}

Mix: about ${pyqStyle} in the style of recent JEE Main/Advanced previous-year questions ("style":"pyq_style"), about ${tough} tough multi-concept questions ("style":"tough"), the rest concept checks ("style":"concept").
Types: mostly "single" (4 options, one correct), some "numerical" (answer is a number), and a few "multi" (one or more correct).
Return exactly:
{"questions":[{"type":"single"|"multi"|"numerical","question":"...","options":[{"key":"A","text":"..."},{"key":"B","text":"..."},{"key":"C","text":"..."},{"key":"D","text":"..."}],"answer":{"keys":["B"]} or {"value":2.5},"solution":"step-by-step","difficulty":"easy"|"medium"|"hard","style":"pyq_style"|"tough"|"concept","chapter":"...","topic":"..."}]}
Numerical questions have "options":[]. All four options must be different. Check every answer before replying.`;
}
