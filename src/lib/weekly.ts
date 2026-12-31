import "server-only";
/**
 * Weekly improvement report: combines the week's tests, quizzes, study hours and syllabus changes into
 * strengths, weaknesses and a plan for next week. Uses the free LLM for wording when available,
 * otherwise clear rule-based text. Always positive in tone.
 */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { studentId } from "@/lib/auth/guard";
import { generateJson, llmEnabled } from "@/lib/llm";
import { dayStats } from "@/lib/activity";
import { studentSlots } from "@/lib/trackers";
import { todayIST } from "@/lib/format";
import { addDays, expandSlots, weekdayOf } from "@/core/trackers";
import type { LabelledGroup } from "@/core/analytics";
import type { QuizQuestion, GradedQuestion } from "@/core/quiz";

export interface WeeklyReport {
  weekStart: string;
  weekEnd: string;
  stats: {
    studyHours: number;
    plannedHours: number;
    streakDays: number;
    quizzes: number;
    quizAccuracy: number | null;
    tests: { title: string; score: number; max: number; percent: number }[];
    slotsDone: number;
    slotsPlanned: number;
  };
  strengths: string[];
  weaknesses: string[];
  plan: string[];
  message: string;
  source: string;
}

export function mondayOf(date: string): string {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

export async function buildWeeklyReport(weekStart = mondayOf(addDays(todayIST(), -1)), explicitStudentId?: string): Promise<WeeklyReport> {
  const db = supabaseAdmin();
  const sid = await studentId(explicitStudentId);
  const weekEnd = addDays(weekStart, 6);
  const fromTs = new Date(weekStart + "T00:00:00+05:30").toISOString();
  const toTs = new Date(addDays(weekEnd, 1) + "T00:00:00+05:30").toISOString();
  const [days, results, quizzes, nextSlots] = await Promise.all([
    dayStats(weekStart, weekEnd, sid ?? undefined),
    sid
      ? db
          .from("attempt_results")
          .select("total_score, max_score, by_chapter, test_attempts!inner(student_id, submitted_at, tests!inner(title))")
          .eq("test_attempts.student_id", sid)
          .gte("test_attempts.submitted_at", fromTs)
          .lt("test_attempts.submitted_at", toTs)
      : Promise.resolve({ data: [] }),
    sid
      ? db.from("quiz_attempts").select("results, correct, total, quizzes!inner(questions)").eq("student_id", sid).not("submitted_at", "is", null).gte("submitted_at", fromTs).lt("submitted_at", toTs)
      : Promise.resolve({ data: [] }),
    sid ? studentSlots(sid, addDays(weekEnd, 1), addDays(weekEnd, 7)) : Promise.resolve([]),
  ]);

  // Chapter accuracy from tests + quizzes this week.
  const chapterAcc = new Map<string, { correct: number; attempted: number }>();
  const add = (name: string, correct: number, attempted: number) => {
    if (!name) return;
    const c = chapterAcc.get(name) ?? { correct: 0, attempted: 0 };
    c.correct += correct;
    c.attempted += attempted;
    chapterAcc.set(name, c);
  };
  const tests = ((results.data ?? []) as unknown as { total_score: number; max_score: number; by_chapter: LabelledGroup[]; test_attempts: { tests: { title: string } } }[]).map((r) => {
    for (const g of r.by_chapter ?? []) add(g.name, g.correct, g.attempted);
    return { title: r.test_attempts.tests.title, score: Number(r.total_score), max: Number(r.max_score), percent: Math.round((Number(r.total_score) / Number(r.max_score)) * 1000) / 10 };
  });
  let qCorrect = 0;
  let qTotal = 0;
  for (const qa of (quizzes.data ?? []) as unknown as { results: GradedQuestion[]; correct: number; total: number; quizzes: { questions: QuizQuestion[] } }[]) {
    qCorrect += qa.correct;
    qTotal += qa.total;
    for (const r of qa.results) {
      const q = qa.quizzes.questions.find((x) => x.id === r.id);
      if (q && r.outcome !== "unattempted") add(q.chapter, r.outcome === "correct" ? 1 : 0, 1);
    }
  }
  const ranked = [...chapterAcc.entries()].filter(([, v]) => v.attempted >= 2).map(([name, v]) => ({ name, acc: Math.round((v.correct / v.attempted) * 100), n: v.attempted }));
  const strongCh = ranked.filter((r) => r.acc >= 75).sort((a, b) => b.acc - a.acc).slice(0, 5);
  const weakCh = ranked.filter((r) => r.acc < 50).sort((a, b) => a.acc - b.acc).slice(0, 5);

  const studyMin = days.reduce((a, d) => a + d.studyMinutes, 0);
  const plannedMin = days.reduce((a, d) => a + d.plannedMinutes, 0);
  const stats = {
    studyHours: Math.round(studyMin / 6) / 10,
    plannedHours: Math.round(plannedMin / 6) / 10,
    streakDays: days.filter((d) => d.qualifies).length,
    quizzes: (quizzes.data ?? []).length,
    quizAccuracy: qTotal ? Math.round((qCorrect / qTotal) * 100) : null,
    tests,
    slotsDone: days.reduce((a, d) => a + d.slotsDone, 0),
    slotsPlanned: days.reduce((a, d) => a + d.slotsPlanned, 0),
  };
  const nextChapters = [...new Set(expandSlots(nextSlots, addDays(weekEnd, 1), addDays(weekEnd, 7)).flatMap((d) => d.slots.map((s) => (s.slot as { chapter?: string | null }).chapter).filter(Boolean) as string[]))];

  // Rule-based text (always available).
  const strengths = [
    ...strongCh.map((c) => `${c.name}: ${c.acc}% accuracy over ${c.n} questions.`),
    ...(stats.studyHours >= stats.plannedHours * 0.8 && stats.plannedHours ? [`Followed the timetable well: ${stats.studyHours} of ${stats.plannedHours} planned hours.`] : []),
    ...(stats.streakDays >= 4 ? [`${stats.streakDays} streak days this week.`] : []),
  ];
  const weaknesses = [
    ...weakCh.map((c) => `${c.name}: ${c.acc}% accuracy over ${c.n} questions.`),
    ...(stats.plannedHours && stats.studyHours < stats.plannedHours * 0.6 ? [`Study time was ${stats.studyHours} h against ${stats.plannedHours} h planned.`] : []),
    ...(stats.quizzes < 5 ? [`Only ${stats.quizzes} quiz${stats.quizzes === 1 ? "" : "zes"} this week; the daily revision quiz keeps topics fresh.`] : []),
  ];
  const plan = [
    ...weakCh.slice(0, 3).map((c) => `Re-study ${c.name} in the night slot and take a topic quiz on it (target 75%+).`),
    ...(nextChapters.length ? [`Timetable next week: ${nextChapters.slice(0, 5).join(", ")}.`] : []),
    "Take the daily revision quiz every day to keep the streak going.",
  ];
  const improved = tests.length >= 1 ? tests[tests.length - 1] : null;
  let message = improved ? `Great effort this week: ${improved.title} done at ${improved.percent}%. Every test is a step up.` : "Steady work this week. Keep showing up every day: small daily progress adds up.";
  const source = "rules";

  if (llmEnabled()) {
    try {
      const { value, provider } = await generateJson(
        `Student's week (JSON): ${JSON.stringify({ stats, strongChapters: strongCh, weakChapters: weakCh, nextWeekChapters: nextChapters })}
Write {"strengths":[3-5 short points],"weaknesses":[3-5 short points],"plan":[4-6 concrete actions for next week that fit the timetable],"message":"one warm, encouraging sentence that highlights improvement, never shaming"}.`,
        "You are a kind, precise JEE mentor writing a weekly review for a Class 11 student. Use only the numbers given. Answer with JSON only.",
        (v) => {
          const o = v as { strengths?: string[]; weaknesses?: string[]; plan?: string[]; message?: string };
          if (!Array.isArray(o.strengths) || !Array.isArray(o.weaknesses) || !Array.isArray(o.plan) || typeof o.message !== "string") throw new Error("missing fields");
          return o as { strengths: string[]; weaknesses: string[]; plan: string[]; message: string };
        },
      );
      return { weekStart, weekEnd, stats, strengths: value.strengths.slice(0, 6), weaknesses: value.weaknesses.slice(0, 6), plan: value.plan.slice(0, 8), message: value.message, source: `ai:${provider}` };
    } catch (e) {
      console.error("weekly report AI failed, using rules", (e as Error).message);
    }
  }
  if (!strengths.length) strengths.push("You kept going this week. Consistency is the biggest strength in JEE preparation.");
  if (!weaknesses.length) weaknesses.push("No clear weak area this week. Push the difficulty up with tough quizzes.");
  message ||= "Keep going!";
  return { weekStart, weekEnd, stats, strengths, weaknesses, plan, message, source };
}

export async function saveWeeklyReport(weekStart?: string, explicitStudentId?: string) {
  const sid = await studentId(explicitStudentId);
  const r = await buildWeeklyReport(weekStart, sid ?? undefined);
  if (sid) {
    await supabaseAdmin().from("weekly_reports").upsert({ student_id: sid, week_start: r.weekStart, content: r, source: r.source }, { onConflict: "student_id,week_start" });
  }
  return r;
}
