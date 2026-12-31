/**
 * Validates one row of the question upload template and turns it into a draft question.
 * Pure function: the caller passes the syllabus lookups and does the database work.
 *
 * correct_answer formats:
 *   single / matching : A
 *   multi             : A,C   (any separator: comma, space, semicolon)
 *   numerical         : 2.5   or a range 2.4-2.6  (also "2.4 to 2.6")
 */
import { DIFFICULTIES, QUESTION_TYPES, type Difficulty, type QuestionType } from "../marking/types";
import type { AnswerKey } from "../scoring";
import { looseKey, type RowError, type RowResult } from "./common";

export const QUESTION_COLUMNS = [
  "subject",
  "chapter",
  "topic",
  "difficulty",
  "question_type",
  "question_text",
  "image_url",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "correct_answer",
  "marks",
  "negative_marks",
  "solution_text",
  "source",
  "year",
  "pyq_session",
] as const;

export const REQUIRED_QUESTION_COLUMNS = ["subject", "chapter", "difficulty", "question_type", "question_text", "correct_answer"] as const;

export interface SyllabusLookup {
  subjects: { id: string; code: string; name: string }[];
  chapters: { id: string; subjectId: string; name: string }[];
  topics: { id: string; chapterId: string; name: string }[];
}

export interface DraftQuestion {
  subjectId: string;
  chapterId: string;
  /** Existing topic id, or null with newTopicName set when the topic must be created. */
  topicId: string | null;
  newTopicName: string | null;
  difficulty: Difficulty;
  questionType: QuestionType;
  body: string;
  imageUrl: string | null;
  options: { key: string; text: string }[];
  answer: AnswerKey;
  marks: number | null;
  negativeMarks: number | null;
  solution: string | null;
  source: "own" | "pyq" | "book";
  pyqYear: number | null;
  pyqSession: string | null;
}

const TYPE_ALIASES: Record<string, QuestionType> = {
  single: "single",
  scq: "single",
  mcq: "single",
  single_correct: "single",
  multi: "multi",
  multiple: "multi",
  mcq_multi: "multi",
  multi_correct: "multi",
  numerical: "numerical",
  numeric: "numerical",
  integer: "numerical",
  nvq: "numerical",
  matching: "matching",
  match: "matching",
  match_the_list: "matching",
};

const OPTION_KEYS = ["A", "B", "C", "D"] as const;

function num(s: string): number | null {
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function parseAnswer(type: QuestionType, raw: string, optionKeys: string[]): { answer?: AnswerKey; error?: string } {
  const s = raw.trim();
  if (type === "numerical") {
    const range = s.match(/^\s*([-+]?\d*\.?\d+)\s*(?:-|to|–)\s*([-+]?\d*\.?\d+)\s*$/i);
    if (range) {
      const min = Number(range[1]);
      const max = Number(range[2]);
      if (min > max) return { error: `Range "${s}" has min greater than max` };
      return { answer: { min, max } };
    }
    const n = Number(s);
    if (s === "" || !Number.isFinite(n)) return { error: `"${s}" is not a number or a range like 2.4-2.6` };
    return { answer: { value: n } };
  }
  const keys = [...new Set(s.toUpperCase().split(/[\s,;/|]+/).filter(Boolean))];
  if (keys.length === 0) return { error: "Correct answer is empty" };
  const bad = keys.filter((k) => !optionKeys.includes(k));
  if (bad.length) return { error: `Answer ${bad.join(", ")} is not one of the options (${optionKeys.join(", ")})` };
  if ((type === "single" || type === "matching") && keys.length !== 1) {
    return { error: `A ${type} question needs exactly one correct option, got ${keys.join(",")}` };
  }
  return { answer: { keys } };
}

/**
 * @param row     normalised row (see normalizeRow)
 * @param rowNo   spreadsheet row number, for error messages
 */
export function parseQuestionRow(row: Record<string, string>, rowNo: number, syllabus: SyllabusLookup): RowResult<DraftQuestion> {
  const errors: RowError[] = [];
  const warnings: string[] = [];
  const err = (column: string, message: string) => errors.push({ row: rowNo, column, message });
  const get = (c: string) => row[c] ?? "";

  for (const c of REQUIRED_QUESTION_COLUMNS) if (!get(c)) err(c, "Required");

  // Subject: code (PHY) or name (Physics)
  const subjectRaw = looseKey(get("subject"));
  const subject = syllabus.subjects.find((s) => looseKey(s.code) === subjectRaw || looseKey(s.name) === subjectRaw);
  if (get("subject") && !subject) err("subject", `Unknown subject "${get("subject")}". Use ${syllabus.subjects.map((s) => s.code).join(", ")}`);

  // Chapter must exist under that subject (the syllabus master is managed by admin)
  let chapterId: string | null = null;
  if (subject && get("chapter")) {
    const ch = syllabus.chapters.find((c) => c.subjectId === subject.id && looseKey(c.name) === looseKey(get("chapter")));
    if (!ch) err("chapter", `Chapter "${get("chapter")}" not found under ${subject.name}. Check spelling or ask admin to add it`);
    else chapterId = ch.id;
  }

  // Topic is optional; an unknown topic is created under the chapter (with a warning)
  let topicId: string | null = null;
  let newTopicName: string | null = null;
  if (chapterId && get("topic")) {
    const tp = syllabus.topics.find((t) => t.chapterId === chapterId && looseKey(t.name) === looseKey(get("topic")));
    if (tp) topicId = tp.id;
    else {
      newTopicName = get("topic");
      warnings.push(`Row ${rowNo}: new topic "${newTopicName}" will be created`);
    }
  }

  const difficulty = get("difficulty").toLowerCase() as Difficulty;
  if (get("difficulty") && !DIFFICULTIES.includes(difficulty)) err("difficulty", `Use one of: ${DIFFICULTIES.join(", ")}`);

  const typeKey = get("question_type").toLowerCase().replace(/[\s-]+/g, "_");
  const questionType = TYPE_ALIASES[typeKey];
  if (get("question_type") && !questionType) err("question_type", `Use one of: ${QUESTION_TYPES.join(", ")}`);

  // Options: all four for single / multi / matching; none for numerical
  const options: { key: string; text: string }[] = [];
  if (questionType && questionType !== "numerical") {
    for (const k of OPTION_KEYS) {
      const text = get(`option_${k.toLowerCase()}`);
      if (!text) err(`option_${k.toLowerCase()}`, `Required for ${questionType} questions`);
      else options.push({ key: k, text });
    }
  } else if (questionType === "numerical" && OPTION_KEYS.some((k) => get(`option_${k.toLowerCase()}`))) {
    warnings.push(`Row ${rowNo}: options ignored for a numerical question`);
  }

  let answer: AnswerKey | undefined;
  if (questionType && get("correct_answer")) {
    const parsed = parseAnswer(questionType, get("correct_answer"), options.map((o) => o.key));
    if (parsed.error) err("correct_answer", parsed.error);
    answer = parsed.answer;
  }

  const marks = num(get("marks"));
  const negativeMarks = num(get("negative_marks"));
  if (Number.isNaN(marks)) err("marks", "Must be a number");
  if (Number.isNaN(negativeMarks)) err("negative_marks", "Must be a number");
  // Accept "1" or "-1" for negative marks; store as a negative number.
  const negative = negativeMarks === null || Number.isNaN(negativeMarks) ? null : -Math.abs(negativeMarks);

  const imageUrl = get("image_url") || null;
  if (imageUrl && !/^https:\/\//i.test(imageUrl)) err("image_url", "Must be an https:// link");

  const sourceRaw = get("source").toLowerCase();
  const source: DraftQuestion["source"] = sourceRaw === "" ? "own" : sourceRaw.includes("pyq") ? "pyq" : sourceRaw === "book" ? "book" : "own";
  const year = num(get("year"));
  if (Number.isNaN(year) || (year !== null && (year < 1978 || year > 2100))) err("year", "Must be a year like 2024");
  if (source === "pyq" && year === null) warnings.push(`Row ${rowNo}: PYQ without a year`);

  if (get("question_text").length > 20_000) err("question_text", "Too long (max 20,000 characters)");

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    warnings,
    value: {
      subjectId: subject!.id,
      chapterId: chapterId!,
      topicId,
      newTopicName,
      difficulty,
      questionType,
      body: get("question_text"),
      imageUrl,
      options,
      answer: answer!,
      marks: marks === null || Number.isNaN(marks) ? null : marks,
      negativeMarks: negative,
      solution: get("solution_text") || null,
      source,
      pyqYear: year === null || Number.isNaN(year) ? null : year,
      pyqSession: get("pyq_session") || null,
    },
  };
}

/**
 * Text used for duplicate detection: case, spacing and punctuation differences are ignored,
 * so the same question uploaded twice with tiny edits is still caught. Hash it on the server.
 */
export function questionFingerprint(q: Pick<DraftQuestion, "body" | "options" | "questionType">): string {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N}$\\^_{}+\-*/=<>(). ]/gu, "").trim();
  return [q.questionType, norm(q.body), ...q.options.map((o) => norm(o.text))].join("|");
}
