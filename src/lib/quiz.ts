import "server-only";
/**
 * Quiz engine: topic quizzes and the daily revision quiz.
 *   1. Real PYQs from the coach's bank (source = 'pyq') for the chosen chapters: up to 30% of the quiz.
 *   2. The rest from the free LLM (Gemini → Groq → Ollama), validated and labelled "AI".
 *   3. If AI is not configured or fails, the rest comes from the published question bank.
 * Questions in upcoming (not yet taken) tests are never used, so papers never leak.
 */
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ApiError, must, notFound } from "@/lib/api";
import { todayIST } from "@/lib/format";
import { studentId } from "@/lib/auth/guard";
import { generateJson, llmEnabled } from "@/lib/llm";
import { studentSlots } from "@/lib/trackers";
import { addDays, expandSlots } from "@/core/trackers";
import { seededRandom, shuffle } from "@/core/shuffle";
import { gradeQuiz, labelFor, quizPrompt, QUIZ_SYSTEM_PROMPT, validateAiQuiz, type QuizQuestion } from "@/core/quiz";
import type { Answer, AnswerKey } from "@/core/scoring";

export interface QuizSummary {
  id: string;
  kind: "topic" | "daily";
  title: string;
  quizDate: string | null;
  source: string;
  count: number;
  createdAt: string;
  attempt: { id: string; correct: number; total: number; score: number; submittedAt: string | null } | null;
}

/** Question ids in tests she has not taken yet (never shown in quizzes). */
async function blockedQuestionIds(explicitStudentId?: string): Promise<Set<string>> {
  const db = supabaseAdmin();
  const sid = await studentId(explicitStudentId);
  const { data } = await db.from("test_questions").select("question_id, tests!inner(id, status)").in("tests.status", ["scheduled", "live", "draft"]).limit(20000);
  const { data: taken } = sid ? await db.from("test_attempts").select("test_id").eq("student_id", sid).neq("status", "in_progress") : { data: [] };
  const done = new Set((taken ?? []).map((t) => t.test_id));
  return new Set(((data ?? []) as unknown as { question_id: string; tests: { id: string } }[]).filter((r) => !done.has(r.tests.id)).map((r) => r.question_id));
}

async function bankQuestions(chapterIds: string[], count: number, pyqOnly: boolean, exclude: Set<string>, seed: number, explicitStudentId?: string): Promise<QuizQuestion[]> {
  if (count <= 0) return [];
  let q = supabaseAdmin()
    .from("questions")
    .select("id, question_type, difficulty, body, options, source, pyq_year, pyq_session, chapters(name), topics(name), question_keys(answer, solution)")
    .eq("status", "published")
    .in("question_type", ["single", "multi", "numerical"])
    .limit(400);
  if (chapterIds.length) q = q.in("chapter_id", chapterIds);
  if (pyqOnly) q = q.eq("source", "pyq");
  const [{ data }, blocked] = await Promise.all([q, blockedQuestionIds(explicitStudentId)]);
  const rows = ((data ?? []) as unknown as {
    id: string;
    question_type: "single" | "multi" | "numerical";
    difficulty: "easy" | "medium" | "hard";
    body: string;
    options: { key: string; text: string }[];
    source: string;
    pyq_year: number | null;
    pyq_session: string | null;
    chapters: { name: string } | null;
    topics: { name: string } | null;
    question_keys: { answer: AnswerKey; solution: string | null } | null;
  }[]).filter((r) => r.question_keys && !blocked.has(r.id) && !exclude.has(r.id));
  return shuffle(rows, seededRandom(seed))
    .slice(0, count)
    .map((r) => {
      exclude.add(r.id);
      return {
        id: r.id,
        type: r.question_type,
        question: r.body,
        options: r.options ?? [],
        answer: r.question_keys!.answer,
        solution: r.question_keys!.solution ?? "Solution not added yet.",
        difficulty: r.difficulty,
        label: r.source === "pyq" ? `PYQ${r.pyq_year ? ` ${r.pyq_year}` : ""}${r.pyq_session ? ` · ${r.pyq_session}` : ""}` : "Question bank",
        origin: r.source === "pyq" ? ("pyq_bank" as const) : ("bank" as const),
        chapter: r.chapters?.name ?? "",
        topic: r.topics?.name ?? "",
      };
    });
}

async function aiQuestions(topics: string[], count: number): Promise<{ questions: QuizQuestion[]; provider: string } | null> {
  if (!llmEnabled() || count <= 0 || !topics.length) return null;
  try {
    const { value, provider } = await generateJson(quizPrompt({ topics, count }), QUIZ_SYSTEM_PROMPT, (v) => validateAiQuiz(v, Math.max(1, Math.ceil(count * 0.6))));
    return {
      provider,
      questions: value.slice(0, count).map((q) => ({
        id: randomUUID(),
        type: q.type,
        question: q.question,
        options: q.type === "numerical" ? [] : q.options,
        answer: q.answer as AnswerKey,
        solution: q.solution,
        difficulty: q.difficulty,
        label: labelFor(q),
        origin: "ai" as const,
        chapter: q.chapter,
        topic: q.topic,
      })),
    };
  } catch (e) {
    console.error("AI quiz generation failed", (e as Error).message);
    return null;
  }
}

async function chapterNames(ids: string[]): Promise<{ id: string; name: string; subject: string }[]> {
  if (!ids.length) return [];
  const { data } = await supabaseAdmin().from("chapters").select("id, name, subjects!inner(code)").in("id", ids);
  return ((data ?? []) as unknown as { id: string; name: string; subjects: { code: string } }[]).map((c) => ({ id: c.id, name: c.name, subject: c.subjects.code }));
}

async function buildQuiz(opts: { chapterIds: string[]; topicText: string[]; count: number; seed: number; studentId?: string }) {
  const used = new Set<string>();
  const pyq = await bankQuestions(opts.chapterIds, Math.round(opts.count * 0.3), true, used, opts.seed, opts.studentId);
  const chapters = await chapterNames(opts.chapterIds);
  const topics = [...chapters.map((c) => `${c.subject === "PHY" ? "Physics" : c.subject === "CHE" ? "Chemistry" : "Mathematics"}: ${c.name}`), ...opts.topicText].slice(0, 25);
  const ai = await aiQuestions(topics, opts.count - pyq.length);
  let rest = ai?.questions ?? [];
  if (rest.length < opts.count - pyq.length) rest = [...rest, ...(await bankQuestions(opts.chapterIds, opts.count - pyq.length - rest.length, false, used, opts.seed + 1, opts.studentId))];
  const questions = [...pyq, ...rest];
  const source = ai ? (pyq.length || rest.some((q) => q.origin === "bank") ? "mixed" : `ai:${ai.provider}`) : "bank";
  return { questions, source, topics };
}

export async function createTopicQuiz(chapterIds: string[], topicText: string, count: number, explicitStudentId?: string) {
  const sid = await studentId(explicitStudentId);
  const free = topicText.split(/[,\n;]/).map((t) => t.trim()).filter(Boolean).slice(0, 10);
  if (!chapterIds.length && !free.length) throw new ApiError(400, "NO_TOPICS", "Choose at least one chapter or type a topic.");
  const { questions, source, topics } = await buildQuiz({ chapterIds, topicText: free, count, seed: Date.now() % 1e9, studentId: sid ?? undefined });
  if (!questions.length) {
    throw new ApiError(
      409,
      "NO_QUESTIONS",
      llmEnabled() ? "Could not make a quiz right now. Please try again in a minute." : "AI quizzes are not set up yet (the coach needs to add a free Gemini key), and the question bank has no questions for these chapters yet.",
    );
  }
  const title = topics.slice(0, 3).map((t) => t.replace(/^(Physics|Chemistry|Mathematics): /, "")).join(", ") + (topics.length > 3 ? ` +${topics.length - 3}` : "");
  const row = must(
    await supabaseAdmin().from("quizzes").insert({ student_id: sid, kind: "topic", title: `Quiz: ${title}`, chapter_ids: chapterIds, topics: free.join(", "), source, questions }).select("id").single(),
    "save the quiz",
  ) as { id: string };
  return row.id;
}

/** Today's revision quiz (created on first request of the day): yesterday's timetable topics + completed chapters. */
export async function ensureDailyQuiz(date = todayIST(), explicitStudentId?: string): Promise<string> {
  const db = supabaseAdmin();
  const sid = await studentId(explicitStudentId);
  let eq = db.from("quizzes").select("id").eq("kind", "daily").eq("quiz_date", date);
  if (sid) eq = eq.eq("student_id", sid);
  const { data: existing } = await eq.maybeSingle();
  if (existing) return existing.id;
  const yesterday = addDays(date, -1);
  const slots = sid ? expandSlots(await studentSlots(sid, yesterday, yesterday), yesterday, yesterday)[0].slots : [];
  const yTopics = slots.filter((s) => s.slot.activity === "study" || s.slot.activity === "revision").map((s) => String((s.slot as { title?: string }).title ?? "").slice(0, 160)).filter(Boolean);
  const yChapters = [...new Set(slots.map((s) => (s.slot as { chapterId?: string | null }).chapterId).filter(Boolean) as string[])];
  const { data: done } = sid ? await db.from("chapter_progress").select("chapter_id").eq("student_id", sid).in("status", ["completed", "studied", "revised"]) : { data: [] };
  const completed = shuffle((done ?? []).map((d) => d.chapter_id), seededRandom(Number(date.replace(/-/g, "")))).slice(0, 3);
  const chapterIds = [...new Set([...yChapters, ...completed])];
  const { questions, source } = await buildQuiz({ chapterIds, topicText: yTopics.slice(0, 6), count: 10, seed: Number(date.replace(/-/g, "")), studentId: sid ?? undefined });
  if (!questions.length) throw new ApiError(409, "NO_QUESTIONS", "The daily quiz could not be made yet: add a free Gemini key (coach settings) or publish questions for her completed chapters.");
  const { data, error } = await db
    .from("quizzes")
    .insert({ student_id: sid, kind: "daily", title: `Daily revision · ${date}`, quiz_date: date, chapter_ids: chapterIds, topics: yTopics.join(" | ").slice(0, 2000), source, questions })
    .select("id")
    .single();
  if (error) {
    // Created by a parallel request a moment ago.
    let againQ = db.from("quizzes").select("id").eq("kind", "daily").eq("quiz_date", date);
    if (sid) againQ = againQ.eq("student_id", sid);
    const { data: again } = await againQ.maybeSingle();
    if (again) return again.id;
    throw new ApiError(500, "DB_ERROR", "Could not save the daily quiz");
  }
  return data.id;
}

/** Quiz for the student: without answers until it is submitted. */
export async function quizForStudent(id: string, explicitStudentId?: string) {
  const db = supabaseAdmin();
  let qq = db.from("quizzes").select("id, student_id, kind, title, quiz_date, source, questions, created_at").eq("id", id);
  if (explicitStudentId) qq = qq.eq("student_id", explicitStudentId);
  const { data: q } = await qq.maybeSingle();
  if (!q) throw notFound("Quiz not found");
  const { data: attempt } = await db.from("quiz_attempts").select("*").eq("quiz_id", id).order("started_at", { ascending: false }).limit(1).maybeSingle();
  const questions = q.questions as QuizQuestion[];
  const submitted = !!attempt?.submitted_at;
  return {
    id: q.id,
    kind: q.kind,
    title: q.title,
    quizDate: q.quiz_date,
    source: q.source,
    submitted,
    attempt: attempt ? { id: attempt.id, correct: attempt.correct, total: attempt.total, score: Number(attempt.score), answers: attempt.answers, results: attempt.results, submittedAt: attempt.submitted_at } : null,
    questions: questions.map((x) => ({
      id: x.id,
      type: x.type,
      question: x.question,
      options: x.options,
      difficulty: x.difficulty,
      label: x.label,
      chapter: x.chapter,
      topic: x.topic,
      ...(submitted ? { answer: x.answer, solution: x.solution } : {}),
    })),
  };
}

export async function submitQuiz(id: string, answers: Record<string, Answer>, explicitStudentId?: string) {
  const db = supabaseAdmin();
  const sid = await studentId(explicitStudentId);
  let qq = db.from("quizzes").select("questions, student_id").eq("id", id);
  if (explicitStudentId) qq = qq.eq("student_id", explicitStudentId);
  const { data: q } = await qq.maybeSingle();
  if (!q) throw notFound("Quiz not found");
  const { data: prev } = await db.from("quiz_attempts").select("id").eq("quiz_id", id).not("submitted_at", "is", null).limit(1).maybeSingle();
  if (prev) throw new ApiError(409, "ALREADY_SUBMITTED", "This quiz is already submitted. Make a new quiz to practise again.");
  const g = gradeQuiz(q.questions as QuizQuestion[], answers);
  must(
    await db.from("quiz_attempts").insert({ student_id: sid ?? q.student_id, quiz_id: id, answers, results: g.results, correct: g.correct, total: g.total, score: g.score, submitted_at: new Date().toISOString() }),
    "save the quiz result",
  );
  return g;
}

export async function listQuizzes(limit = 60, explicitStudentId?: string): Promise<QuizSummary[]> {
  let q = supabaseAdmin()
    .from("quizzes")
    .select("id, kind, title, quiz_date, source, questions, created_at, quiz_attempts(id, correct, total, score, submitted_at)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (explicitStudentId) q = q.eq("student_id", explicitStudentId);
  const { data } = await q;
  return ((data ?? []) as unknown as {
    id: string;
    kind: "topic" | "daily";
    title: string;
    quiz_date: string | null;
    source: string;
    questions: unknown[];
    created_at: string;
    quiz_attempts: { id: string; correct: number; total: number; score: number; submitted_at: string | null }[];
  }[]).map((q) => {
    const a = q.quiz_attempts.find((x) => x.submitted_at) ?? null;
    return {
      id: q.id,
      kind: q.kind,
      title: q.title,
      quizDate: q.quiz_date,
      source: q.source,
      count: q.questions.length,
      createdAt: q.created_at,
      attempt: a ? { id: a.id, correct: a.correct, total: a.total, score: Number(a.score), submittedAt: a.submitted_at } : null,
    };
  });
}
