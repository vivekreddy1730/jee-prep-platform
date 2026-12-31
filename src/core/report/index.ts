/**
 * Performance Analysis Report (pure). Reproduces the coach's report format
 * ("JEE_Weekly_Test_1_Performance_Report.pdf"):
 *   header + 4 stat cards
 *   1. Subject-wise scorecard (+ section-wise, difficulty-wise, PYQ line; plus target vs actual and comparison)
 *   2. Key observations
 *   3. Topic-wise strength map (Strong ≥ 75% secured · Moderate 50–74% · Weak < 50%)
 *   4. Strong fundamentals vs weak areas (priority order)
 *   5. Mistake analysis (every wrong answer) + error-type summary
 *   6. Unattempted questions – marks left on the table (+ potential score)
 *   7. Action plan for next week (fits the timetable) + exam strategy + target
 *   8. Question-wise response sheet
 */
import type { AnswerKey, Answer, Outcome } from "../scoring";

export type Level = "easy" | "medium" | "hard";
export const SUBJECT_NAME: Record<string, string> = { PHY: "Physics", CHE: "Chemistry", MAT: "Mathematics" };

export interface ReportQuestion {
  no: number; // 1..N in paper order
  id: string;
  subject: string; // PHY | CHE | MAT
  sectionKey: string;
  sectionLabel: string; // "Section A – MCQ"
  type: string; // single | multi | numerical | matching
  topic: string; // topic name, else chapter name
  chapterId: string | null;
  chapter: string;
  level: Level;
  pyq: boolean;
  key: AnswerKey | null;
  marked: Answer;
  outcome: Outcome;
  marks: number;
  maxMarks: number;
  timeSeconds: number;
  order: number | null;
  mistakeType: string | null;
  solution: string | null;
}

export interface PlanSlot {
  date: string;
  start: string;
  end: string;
  label: string; // "Night slot" / "Chemistry block" / "Saturday buffer"
  chapterId: string | null;
  activity: string;
}

export interface CompareRow {
  name: string;
  date: string;
  score: number;
  max: number;
  current?: boolean;
}

export interface ReportInput {
  testTitle: string;
  pattern: "main" | "advanced";
  examDate: string; // YYYY-MM-DD
  durationMinutes: number;
  coordinator: string;
  target: number | null;
  questions: ReportQuestion[];
  history: CompareRow[]; // earlier tests of the same pattern, oldest first (incl. baseline)
  nextTest: { title: string; target: number | null; date: string } | null;
  upcomingSlots: PlanSlot[]; // next 7 days of the timetable (study / revision / buffer)
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);

export function keyText(k: AnswerKey | Answer | null, type: string): string {
  if (!k) return "—";
  if ("keys" in k) {
    if (!k.keys.length) return "—";
    return k.keys.map((x) => `(${"ABCD".indexOf(x.toUpperCase()) + 1 || x})`).join(type === "multi" ? "" : ", ");
  }
  if ("min" in k) return `${k.min}–${k.max}`;
  return String(k.value);
}

export function statusOf(secured: number, total: number): "Strong" | "Moderate" | "Weak" {
  const p = total ? secured / total : 0;
  return p >= 0.75 ? "Strong" : p >= 0.5 ? "Moderate" : "Weak";
}

function sectionGroupLabel(type: string, pattern: "main" | "advanced"): string {
  if (pattern === "main") return type === "numerical" ? "Section B – Numerical" : "Section A – MCQ";
  return { single: "Single-correct MCQ", multi: "One or more correct", numerical: "Numerical value", matching: "Match the List" }[type] ?? type;
}

const FIX: Record<string, string> = {
  concept: "Re-learn the idea from notes/NCERT, then solve 10 fresh problems on it without the key.",
  calculation: "Write each limit, substitution and sign on its own line; do a 30-second re-check before marking.",
  misread: "Underline every condition in the question (units, 'not', given values) before solving.",
  time_pressure: "Use the three-round method so this type is reached with enough time.",
  guess: "Mark only when you can eliminate at least two options; otherwise leave it.",
};
const ERROR_LABEL: Record<string, string> = { concept: "Conceptual", calculation: "Calculation", misread: "Misread", time_pressure: "Time pressure", guess: "Guess" };

export interface PerformanceReport {
  header: { title: string; patternLabel: string; subjects: string; date: string; duration: string; maxMarks: number; marking: string; coordinator: string };
  cards: { score: number; max: number; percentOfMax: number; attempted: number; total: number; unattempted: number; accuracy: number; correct: number; negative: number; wrong: number };
  message: string;
  targetLine: string | null;
  subjects: { subject: string; name: string; score: number; max: number; correct: number; wrong: number; unattempted: number; accuracy: number; sections: { label: string; marks: number; max: number }[]; timeSeconds: number; verdict: string; tone: "bad" | "warn" | "ok" }[];
  sectionColumns: string[];
  totals: { score: number; correct: number; wrong: number; unattempted: number; accuracy: number; sections: { label: string; marks: number; max: number }[]; timeSeconds: number };
  sectionWise: { label: string; questions: number; correct: number; wrong: number; unattempted: number; marks: number; max: number }[];
  difficultyWise: { level: string; questions: number; correct: number; wrong: number; unattempted: number; marks: number }[];
  pyq: { count: number; correct: number; wrong: number; unattempted: number; items: { no: number; outcome: Outcome }[] };
  comparison: CompareRow[];
  observations: { lead: string; text: string }[];
  topicMap: { subject: string; name: string; rows: { topic: string; questions: { no: number; outcome: Outcome }[]; correct: number; wrong: number; unattempted: number; secured: number; total: number; status: "Strong" | "Moderate" | "Weak" }[] }[];
  strong: { subject: string; topics: string[] }[];
  weak: { title: string; detail: string }[];
  mistakes: { no: number; topic: string; marked: string; key: string; errorType: string; wrong: string; fix: string }[];
  errorSummary: string;
  unattempted: { no: number; subject: string; topic: string; level: string; key: string }[];
  potential: string;
  plan: { when: string; task: string; target: string }[];
  strategy: string[];
  nextTarget: string;
  sheet: { no: number; pyq: boolean; subject: string; topic: string; level: string; key: string; marked: string; result: string; outcome: Outcome; marks: number; time: number }[];
  totalMarks: number;
  timeline: { attemptOrder: number[]; slowWrong: number[] };
}

export function buildPerformanceReport(r: ReportInput): PerformanceReport {
  const qs = [...r.questions].sort((a, b) => a.no - b.no);
  const attempted = qs.filter((q) => q.outcome !== "unattempted");
  const correct = qs.filter((q) => q.outcome === "correct");
  const partial = qs.filter((q) => q.outcome === "partial");
  const wrong = qs.filter((q) => q.outcome === "wrong");
  const unatt = qs.filter((q) => q.outcome === "unattempted");
  const score = Math.round(sum(qs, (q) => q.marks) * 100) / 100;
  const max = sum(qs, (q) => q.maxMarks);
  const negative = -Math.round(sum(qs.filter((q) => q.marks < 0), (q) => q.marks) * 100) / 100;
  const accuracy = pct(correct.length + partial.length * 0.5, attempted.length);
  const subjectsPresent = ["PHY", "CHE", "MAT"].filter((s) => qs.some((q) => q.subject === s));
  const sectionColumns = [...new Set(qs.map((q) => sectionGroupLabel(q.type, r.pattern)))];

  const subjects = subjectsPresent.map((s) => {
    const sq = qs.filter((q) => q.subject === s);
    const sAtt = sq.filter((q) => q.outcome !== "unattempted");
    const sCor = sq.filter((q) => q.outcome === "correct").length;
    return {
      subject: s,
      name: SUBJECT_NAME[s] ?? s,
      score: Math.round(sum(sq, (q) => q.marks) * 100) / 100,
      max: sum(sq, (q) => q.maxMarks),
      correct: sCor,
      wrong: sq.filter((q) => q.outcome === "wrong").length,
      unattempted: sq.length - sAtt.length,
      accuracy: pct(sCor + sq.filter((q) => q.outcome === "partial").length * 0.5, sAtt.length),
      sections: sectionColumns.map((label) => {
        const x = sq.filter((q) => sectionGroupLabel(q.type, r.pattern) === label);
        return { label, marks: Math.round(sum(x, (q) => q.marks) * 100) / 100, max: sum(x, (q) => q.maxMarks) };
      }),
      timeSeconds: sum(sq, (q) => q.timeSeconds),
      verdict: "",
      tone: "warn" as "bad" | "warn" | "ok",
    };
  });
  const best = [...subjects].sort((a, b) => b.score / b.max - a.score / a.max)[0];
  for (const s of subjects) {
    const p = s.max ? s.score / s.max : 0;
    if (s === best && p >= 0.55) Object.assign(s, { verdict: "Strongest subject", tone: "ok" });
    else if (p < 0.4) Object.assign(s, { verdict: "Needs urgent work", tone: "bad" });
    else if (p >= 0.7) Object.assign(s, { verdict: "Strong", tone: "ok" });
    else Object.assign(s, { verdict: "Average – improvable", tone: "warn" });
  }

  const sectionWise = sectionColumns.map((label) => {
    const x = qs.filter((q) => sectionGroupLabel(q.type, r.pattern) === label);
    return { label, questions: x.length, correct: x.filter((q) => q.outcome === "correct").length, wrong: x.filter((q) => q.outcome === "wrong").length, unattempted: x.filter((q) => q.outcome === "unattempted").length, marks: Math.round(sum(x, (q) => q.marks) * 100) / 100, max: sum(x, (q) => q.maxMarks) };
  });
  const difficultyWise = (["easy", "medium", "hard"] as Level[])
    .map((lv) => {
      const x = qs.filter((q) => q.level === lv);
      return { level: lv[0].toUpperCase() + lv.slice(1), questions: x.length, correct: x.filter((q) => q.outcome === "correct").length, wrong: x.filter((q) => q.outcome === "wrong").length, unattempted: x.filter((q) => q.outcome === "unattempted").length, marks: Math.round(sum(x, (q) => q.marks) * 100) / 100 };
    })
    .filter((d) => d.questions);
  const pyqQs = qs.filter((q) => q.pyq);
  const pyq = { count: pyqQs.length, correct: pyqQs.filter((q) => q.outcome === "correct").length, wrong: pyqQs.filter((q) => q.outcome === "wrong").length, unattempted: pyqQs.filter((q) => q.outcome === "unattempted").length, items: pyqQs.map((q) => ({ no: q.no, outcome: q.outcome })) };

  // ---- topic map
  const topicMap = subjectsPresent.map((s) => {
    const groups = new Map<string, ReportQuestion[]>();
    for (const q of qs.filter((x) => x.subject === s)) groups.set(q.topic, [...(groups.get(q.topic) ?? []), q]);
    return {
      subject: s,
      name: SUBJECT_NAME[s] ?? s,
      rows: [...groups.entries()].map(([topic, x]) => {
        const c = x.filter((q) => q.outcome === "correct").length;
        return { topic, questions: x.map((q) => ({ no: q.no, outcome: q.outcome })), correct: c, wrong: x.filter((q) => q.outcome === "wrong").length, unattempted: x.filter((q) => q.outcome === "unattempted").length, secured: c, total: x.length, status: statusOf(c, x.length) };
      }),
    };
  });
  const allTopics = topicMap.flatMap((t) => t.rows.map((row) => ({ ...row, subject: t.subject, name: t.name })));
  const strong = topicMap.map((t) => ({ subject: t.name, topics: t.rows.filter((x) => x.status === "Strong").map((x) => x.topic) })).filter((t) => t.topics.length);
  const lostOf = (topic: string, subject: string) => {
    const x = qs.filter((q) => q.topic === topic && q.subject === subject);
    return sum(x, (q) => q.maxMarks - Math.max(0, q.marks)) + sum(x, (q) => (q.marks < 0 ? -q.marks : 0));
  };
  const weakTopics = allTopics
    .filter((t) => t.status === "Weak")
    .map((t) => ({ ...t, lost: lostOf(t.topic, t.subject) }))
    .sort((a, b) => b.lost - a.lost);
  const weak = weakTopics.slice(0, 8).map((t) => {
    const nums = t.questions.filter((q) => q.outcome !== "correct").map((q) => q.no);
    const why = t.correct === 0 && t.unattempted === t.total ? `0 of ${t.total} attempted` : `${t.secured} of ${t.total} secured`;
    return { title: `${t.name} – ${t.topic}`, detail: `${why} (Q.${nums.join(", ")}).` };
  });
  const numSkipped = sectionWise.find((s) => /numerical/i.test(s.label));
  if (numSkipped && numSkipped.unattempted >= Math.ceil(numSkipped.questions / 2)) weak.push({ title: "Exam skill – numericals and time management", detail: `${numSkipped.unattempted} of ${numSkipped.questions} numerical questions left blank.` });

  // ---- mistakes
  const mistakes = wrong.concat(partial).sort((a, b) => a.no - b.no).map((q) => {
    const auto = q.timeSeconds > 0 && q.timeSeconds < 15 ? "guess" : null;
    const type = q.mistakeType ?? auto;
    const first = (q.solution ?? "").replace(/\s+/g, " ").split(/(?<=[.;])\s/)[0]?.slice(0, 220) ?? "";
    return {
      no: q.no,
      topic: q.topic,
      marked: keyText(q.marked, q.type),
      key: keyText(q.key, q.type),
      errorType: type ? ERROR_LABEL[type] ?? type : "Not tagged yet",
      wrong: `${q.outcome === "partial" ? "Partly correct: " : ""}Marked ${keyText(q.marked, q.type)}, correct is ${keyText(q.key, q.type)}.${first ? ` Key idea: ${first}` : ""}${q.timeSeconds ? ` (${Math.round(q.timeSeconds)} s spent)` : ""}`,
      fix: type ? FIX[type] ?? FIX.concept : "Tag the reason in Review answers, then re-solve it without the key.",
    };
  });
  const counts = new Map<string, number>();
  for (const m of mistakes) counts.set(m.errorType, (counts.get(m.errorType) ?? 0) + 1);
  const slips = (counts.get("Calculation") ?? 0) + (counts.get("Misread") ?? 0);
  const errorSummary = mistakes.length
    ? `Error-type summary: ${[...counts.entries()].map(([k, v]) => `${k}: ${v}`).join(" · ")}. ${slips ? `${slips} were calculation / reading slips on questions she knew how to solve; a 30-second check of limits, substitutions and conditions before marking fixes these.` : ""}${counts.get("Not tagged yet") ? " Open Review answers to tag the untagged ones; the next report will use the tags." : ""}`
    : "No wrong answers in this paper. Excellent accuracy.";

  // ---- unattempted + potential
  const unattempted = unatt.map((q) => ({ no: q.no, subject: SUBJECT_NAME[q.subject] ?? q.subject, topic: q.topic, level: q.level[0].toUpperCase() + q.level.slice(1), key: keyText(q.key, q.type) }));
  const easyLeft = unatt.filter((q) => q.level === "easy");
  const slipMarks = wrong.filter((q) => q.mistakeType === "calculation" || q.mistakeType === "misread").reduce((s, q) => s + q.maxMarks - q.marks, 0);
  const gain = sum(easyLeft, (q) => q.maxMarks) + slipMarks;
  const potential = unatt.length
    ? `${unatt.length} questions were not attempted (${easyLeft.length} Easy, ${unatt.filter((q) => q.level === "medium").length} Medium${unatt.some((q) => q.level === "hard") ? `, ${unatt.filter((q) => q.level === "hard").length} Hard` : ""}). Securing just the Easy ones${slipMarks ? " and fixing the calculation/reading slips" : ""} would have added about ${gain} marks, taking the score to roughly ${Math.round(score + gain)} / ${max}.`
    : "Every question was attempted. Next step: convert wrong answers into correct ones.";

  // ---- observations
  const observations: { lead: string; text: string }[] = [];
  const byScore = [...subjects].sort((a, b) => b.score / b.max - a.score / a.max);
  if (byScore.length) {
    const s = byScore[0];
    const blankNum = qs.filter((q) => q.subject === s.subject && q.type === "numerical");
    const allBlank = blankNum.length > 0 && blankNum.every((q) => q.outcome === "unattempted");
    observations.push({ lead: `${s.name} is the strongest subject (${s.score}/${s.max}).`, text: `${s.correct} correct with ${s.accuracy}% accuracy.${allBlank ? ` However, all ${blankNum.length} ${s.name} numerical questions were left blank — check the time split so the last part is reached.` : ""}` });
  }
  if (byScore.length > 1) {
    const s = byScore[byScore.length - 1];
    const skippedBlock = topicMap.find((t) => t.subject === s.subject)?.rows.find((x) => x.unattempted === x.total && x.total >= 2);
    observations.push({ lead: `${s.name} needs the most work (${s.score}/${s.max}).`, text: `${s.unattempted} of ${s.unattempted + s.correct + s.wrong} questions were not attempted and ${s.wrong} attempts were wrong.${skippedBlock ? ` The entire ${skippedBlock.topic} block (Q.${skippedBlock.questions.map((q) => q.no).join(", ")}) was skipped and must be re-studied.` : ""}` });
  }
  if (byScore.length > 2) {
    const s = byScore[1];
    observations.push({ lead: `${s.name} is ${s.score / s.max >= 0.7 ? "good" : "average"} (${s.score}/${s.max}).`, text: `${s.correct} correct, ${s.wrong} wrong, ${s.unattempted} not attempted.` });
  }
  const numeric = qs.filter((q) => q.type === "numerical");
  if (numeric.length) {
    const nAtt = numeric.filter((q) => q.outcome !== "unattempted");
    const nMarks = Math.round(sum(numeric, (q) => q.marks) * 100) / 100;
    const nMax = sum(numeric, (q) => q.maxMarks);
    if (nMarks < nMax * 0.5) observations.push({ lead: "Numerical questions are the biggest score leak:", text: `only ${nAtt.length} of ${numeric.length} attempted, ${numeric.filter((q) => q.outcome === "correct").length} correct, net ${nMarks} / ${nMax}.` });
  }
  if (easyLeft.length) observations.push({ lead: "Easy questions were skipped:", text: `${easyLeft.map((q) => `${SUBJECT_NAME[q.subject]} Q.${q.no}`).join(", ")} are 'Easy' questions worth ${sum(easyLeft, (q) => q.maxMarks)} marks that were not attempted.` });
  if (attempted.length) {
    const left = sum(unatt, (q) => q.maxMarks);
    observations.push({
      lead: `Accuracy on attempted questions is ${accuracy >= 70 ? "good" : "an area to improve"} (${accuracy}%).`,
      text: left > negative ? `The score is limited more by unattempted questions (${unatt.length} = ${left} marks left on the table) than by negative marking (−${negative}).` : `Negative marking (−${negative}) cost more than skipped questions; attempt only when sure.`,
    });
  }
  const slowWrong = wrong.filter((q) => q.timeSeconds > 240).map((q) => q.no);
  if (slowWrong.length) observations.push({ lead: "Time sinks:", text: `Q.${slowWrong.join(", ")} took more than 4 minutes each and were still wrong. Move on sooner and come back in round 3.` });

  // ---- action plan mapped to the timetable
  const usedSlots = new Set<number>();
  const plan: { when: string; task: string; target: string }[] = [];
  const fmtWhen = (sl: PlanSlot) => `${sl.label} (${t12(sl.start)}–${t12(sl.end)}), ${dayLabel(sl.date)}`;
  for (const t of weakTopics.slice(0, 5)) {
    const chapterId = qs.find((q) => q.topic === t.topic && q.subject === t.subject)?.chapterId ?? null;
    let idx = r.upcomingSlots.findIndex((sl, i) => !usedSlots.has(i) && sl.chapterId && sl.chapterId === chapterId);
    if (idx < 0) idx = r.upcomingSlots.findIndex((sl, i) => !usedSlots.has(i) && (sl.activity === "revision" || sl.activity === "buffer"));
    if (idx >= 0) usedSlots.add(idx);
    const nums = t.questions.filter((q) => q.outcome !== "correct").map((q) => q.no);
    plan.push({
      when: idx >= 0 ? fmtWhen(r.upcomingSlots[idx]) : "Night slot, this week",
      task: `${t.name} – ${t.topic}: re-read the theory, then re-solve Q.${nums.join(", ")} without the key.`,
      target: `${t.total >= 4 ? 12 : 8} problems, ${t.unattempted === t.total ? "zero skipped" : "100% correct"}`,
    });
  }
  if (numeric.length && numeric.filter((q) => q.outcome === "unattempted").length) {
    const idx = r.upcomingSlots.findIndex((sl, i) => !usedSlots.has(i) && sl.activity === "buffer");
    if (idx >= 0) usedSlots.add(idx);
    plan.push({ when: idx >= 0 ? fmtWhen(r.upcomingSlots[idx]) : "Saturday buffer", task: `Numericals: re-solve all ${numeric.filter((q) => q.outcome !== "correct").length} missed numerical questions (Q.${numeric.filter((q) => q.outcome !== "correct").map((q) => q.no).join(", ")}).`, target: "All re-solved, answers checked" });
  }
  plan.push({ when: "Error Notebook", task: `Copy all ${wrong.length} wrong questions with the correct method, and the ${unatt.length} unattempted ones with a one-line key idea. Revise before the next test.`, target: `${wrong.length + unatt.length} entries logged` });

  const order = [...byScore].map((s) => s.name);
  const strategy = [
    "Three-round method: Round 1 – every question you are sure of in all three subjects (about 70 min). Round 2 – medium questions and numericals (about 80 min). Round 3 – review and hard questions (30 min).",
    `Start with ${order[0] ?? "the strongest subject"} to bank marks and confidence${order.length > 1 ? `, then ${order.slice(1).join(", then ")}` : ""}.`,
    "Read every question at least once; never leave an 'Easy-looking' question blank.",
    r.pattern === "advanced" ? "One-or-more MCQ: tick only options you are sure of (−2 for any wrong option)." : "Numericals: before entering an answer, re-check limits, the value substituted and the unit asked for.",
  ];
  const nextTarget = r.nextTest
    ? `Target for ${r.nextTest.title}: ${r.nextTest.target ?? Math.round(score * 1.1)}+ / ${max}${subjects.length ? ` — ${subjects.map((s) => `${s.name} ${Math.min(s.max, Math.ceil((s.score + (s.max - s.score) * 0.25) / 5) * 5)}+`).join(", ")}` : ""}.`
    : `Next target: ${Math.round(score * 1.1)}+ / ${max}.`;

  // ---- comparison and positive message
  const comparison: CompareRow[] = [...r.history, { name: r.testTitle, date: r.examDate, score, max, current: true }];
  const prev = r.history[r.history.length - 1];
  const prevPct = prev ? pct(prev.score, prev.max) : null;
  const nowPct = pct(score, max);
  let message: string;
  if (prev && nowPct > (prevPct ?? 0)) message = `Up from ${prev.score}/${prev.max} (${prevPct}%) in ${prev.name} to ${score}/${max} (${nowPct}%). Real progress — keep the same routine.`;
  else if (accuracy >= 75) message = `Accuracy ${accuracy}% shows strong fundamentals. Converting skipped questions is the fastest way up from here.`;
  else if (prev) message = `Every paper builds exam temperament. The action plan below targets exactly the marks that were missed — most of them are recoverable this week.`;
  else message = `First online paper done! This report is the baseline; each week's plan builds on it.`;
  const targetLine = r.target ? `Target ${r.target} · Actual ${score} · ${score >= r.target ? `Target achieved (+${Math.round((score - r.target) * 100) / 100})` : `${Math.round((r.target - score) * 100) / 100} marks to go`}` : null;

  const sheet = qs.map((q) => ({
    no: q.no,
    pyq: q.pyq,
    subject: SUBJECT_NAME[q.subject] ?? q.subject,
    topic: q.topic,
    level: q.level[0].toUpperCase() + q.level.slice(1),
    key: keyText(q.key, q.type),
    marked: q.outcome === "unattempted" ? "—" : keyText(q.marked, q.type),
    result: { correct: "Correct", partial: "Partly correct", wrong: "Wrong", unattempted: "Unattempted" }[q.outcome],
    outcome: q.outcome,
    marks: Math.round(q.marks * 100) / 100,
    time: Math.round(q.timeSeconds),
  }));

  return {
    header: {
      title: r.testTitle,
      patternLabel: r.pattern === "main" ? "JEE MAIN PATTERN" : "JEE ADVANCED PATTERN",
      subjects: subjectsPresent.map((s) => (SUBJECT_NAME[s] ?? s).toUpperCase()).join(" · "),
      date: r.examDate.split("-").reverse().join("-"),
      duration: r.durationMinutes % 60 === 0 ? `${r.durationMinutes / 60} Hours` : `${r.durationMinutes} minutes`,
      maxMarks: max,
      marking: r.pattern === "main" ? "+4 / −1 / 0" : "+3/−1 · +4/−2 (partial) · +4/0 · +3/−1",
      coordinator: r.coordinator,
    },
    cards: { score, max, percentOfMax: pct(score, max), attempted: attempted.length, total: qs.length, unattempted: unatt.length, accuracy, correct: correct.length, negative, wrong: wrong.length },
    message,
    targetLine,
    subjects,
    sectionColumns,
    totals: {
      score,
      correct: correct.length,
      wrong: wrong.length,
      unattempted: unatt.length,
      accuracy,
      sections: sectionColumns.map((label) => ({ label, marks: Math.round(sum(subjects, (s) => s.sections.find((x) => x.label === label)?.marks ?? 0) * 100) / 100, max: sum(subjects, (s) => s.sections.find((x) => x.label === label)?.max ?? 0) })),
      timeSeconds: sum(qs, (q) => q.timeSeconds),
    },
    sectionWise,
    difficultyWise,
    pyq,
    comparison,
    observations,
    topicMap,
    strong,
    weak,
    mistakes,
    errorSummary,
    unattempted,
    potential,
    plan,
    strategy,
    nextTarget,
    sheet,
    totalMarks: score,
    timeline: { attemptOrder: qs.filter((q) => q.order !== null).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((q) => q.no), slowWrong },
  };
}

function t12(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
function dayLabel(date: string): string {
  return new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}
