import { describe, expect, it } from "vitest";
import { buildPerformanceReport, keyText, statusOf, type ReportQuestion } from "../../src/core/report";
import { gradeQuiz, validateAiQuiz, type QuizQuestion } from "../../src/core/quiz";
import { expandSlots, hideOverlapping, type SlotDef } from "../../src/core/trackers";

function q(no: number, over: Partial<ReportQuestion>): ReportQuestion {
  return {
    no,
    id: `q${no}`,
    subject: "PHY",
    sectionKey: "PHY-A",
    sectionLabel: "Physics – Section A",
    type: "single",
    topic: "Work by constant / variable force",
    chapterId: "wpe",
    chapter: "Work, Power and Energy",
    level: "easy",
    pyq: false,
    key: { keys: ["A"] },
    marked: { keys: ["A"] },
    outcome: "correct",
    marks: 4,
    maxMarks: 4,
    timeSeconds: 90,
    order: no,
    mistakeType: null,
    solution: "Use W = F·d.",
    ...over,
  };
}

describe("performance report (sample format)", () => {
  // A small paper shaped like Weekly Test 1: two subjects, MCQ + numerical, one PYQ, one skipped block.
  const questions: ReportQuestion[] = [
    q(1, {}),
    q(2, { outcome: "wrong", marked: { keys: ["A"] }, key: { keys: ["B"] }, marks: -1, mistakeType: "calculation" }),
    q(3, { topic: "Conservative forces & PE curves", outcome: "unattempted", marked: null, marks: 0, pyq: true }),
    q(4, { topic: "Conservative forces & PE curves", outcome: "unattempted", marked: null, marks: 0, level: "medium" }),
    q(5, { type: "numerical", sectionKey: "PHY-B", topic: "Power", key: { value: 72 }, marked: { value: "36" }, outcome: "wrong", marks: -1, level: "medium", timeSeconds: 300 }),
    q(6, { subject: "MAT", sectionKey: "MAT-A", topic: "Domain of functions", chapterId: "fn", chapter: "Functions" }),
    q(7, { subject: "MAT", sectionKey: "MAT-A", topic: "Domain of functions", chapterId: "fn", chapter: "Functions" }),
    q(8, { subject: "MAT", sectionKey: "MAT-B", type: "numerical", topic: "Domain of functions", chapterId: "fn", chapter: "Functions", key: { value: 4 }, marked: null, outcome: "unattempted", marks: 0, level: "medium" }),
  ];
  const r = buildPerformanceReport({
    testTitle: "Weekly Test 3 – JEE Main",
    pattern: "main",
    examDate: "2026-11-21",
    durationMinutes: 180,
    coordinator: "Demo Coordinator",
    target: 20,
    questions,
    history: [{ name: "Sample Test 1 – JEE Main", date: "2026-11-01", score: 168, max: 300 }],
    nextTest: { title: "Grand Test 1 – JEE Main", target: 175, date: "2026-11-28" },
    upcomingSlots: [
      { date: "2026-11-23", start: "19:45", end: "20:15", label: "Night slot", chapterId: "wpe", activity: "study" },
      { date: "2026-11-24", start: "18:00", end: "19:30", label: "Buffer", chapterId: null, activity: "buffer" },
    ],
  });

  it("fills the header and the four cards like the sample", () => {
    expect(r.header).toMatchObject({ patternLabel: "JEE MAIN PATTERN", date: "21-11-2026", duration: "3 Hours", maxMarks: 32, marking: "+4 / −1 / 0", coordinator: "Demo Coordinator" });
    expect(r.cards).toMatchObject({ score: 10, max: 32, attempted: 5, total: 8, unattempted: 3, correct: 3, wrong: 2, negative: 2 });
    expect(r.cards.accuracy).toBe(60);
  });

  it("builds the subject scorecard with section columns and verdicts", () => {
    expect(r.sectionColumns).toEqual(["Section A – MCQ", "Section B – Numerical"]);
    const phy = r.subjects.find((s) => s.subject === "PHY")!;
    expect(phy).toMatchObject({ score: 2, max: 20, correct: 1, wrong: 2, unattempted: 2 });
    expect(phy.sections).toEqual([{ label: "Section A – MCQ", marks: 3, max: 16 }, { label: "Section B – Numerical", marks: -1, max: 4 }]);
    expect(phy.verdict).toBe("Needs urgent work");
    expect(r.subjects.find((s) => s.subject === "MAT")!.verdict).toBe("Strongest subject");
    expect(r.pyq).toMatchObject({ count: 1, unattempted: 1 });
  });

  it("maps topics with the Strong ≥ 75% / Moderate / Weak rule", () => {
    expect(statusOf(3, 4)).toBe("Strong");
    expect(statusOf(2, 4)).toBe("Moderate");
    expect(statusOf(1, 3)).toBe("Weak");
    const phy = r.topicMap.find((t) => t.subject === "PHY")!;
    expect(phy.rows.find((x) => x.topic === "Conservative forces & PE curves")).toMatchObject({ secured: 0, total: 2, status: "Weak", unattempted: 2 });
    expect(r.weak[0].title).toMatch(/Physics/);
  });

  it("explains every wrong answer and counts error types", () => {
    expect(r.mistakes.map((m) => m.no)).toEqual([2, 5]);
    expect(r.mistakes[0]).toMatchObject({ marked: "(1)", key: "(2)", errorType: "Calculation" });
    expect(r.mistakes[1].errorType).toBe("Not tagged yet");
    expect(r.errorSummary).toMatch(/Calculation: 1/);
  });

  it("lists unattempted questions and the potential score", () => {
    expect(r.unattempted.map((u) => u.no)).toEqual([3, 4, 8]);
    expect(r.potential).toMatch(/1 Easy/);
  });

  it("writes observations, maps the plan onto real timetable slots, and keeps a positive message", () => {
    expect(r.observations.some((o) => /skipped/i.test(o.text) && /Conservative forces/.test(o.text))).toBe(true);
    expect(r.observations.some((o) => /Time sinks/.test(o.lead))).toBe(true);
    expect(r.plan[0].when).toMatch(/Night slot/);
    expect(r.plan.at(-1)!.task).toMatch(/Error Notebook|Copy all/);
    expect(r.nextTarget).toMatch(/Grand Test 1 – JEE Main: 175\+/);
    expect(r.comparison).toHaveLength(2);
    expect(r.targetLine).toMatch(/10 marks to go/);
    expect(r.message.length).toBeGreaterThan(20);
    expect(r.sheet[2]).toMatchObject({ pyq: true, result: "Unattempted", marked: "—" });
  });

  it("formats keys like the sample: options as (1)–(4)", () => {
    expect(keyText({ keys: ["C"] }, "single")).toBe("(3)");
    expect(keyText({ keys: ["A", "C"] }, "multi")).toBe("(1)(3)");
    expect(keyText({ value: 2.5 }, "numerical")).toBe("2.5");
    expect(keyText({ min: 2.4, max: 2.6 }, "numerical")).toBe("2.4–2.6");
  });
});

describe("quiz validation and grading", () => {
  const good = {
    type: "single",
    question: "A body of mass 2 kg moves at 3 m/s. Its kinetic energy is",
    options: [
      { key: "A", text: "9 J" },
      { key: "B", text: "6 J" },
      { key: "C", text: "18 J" },
      { key: "D", text: "3 J" },
    ],
    answer: { keys: ["A"] },
    solution: "KE = ½mv² = ½·2·9 = 9 J.",
    difficulty: "easy",
    style: "pyq_style",
  };
  it("keeps valid questions and drops broken ones", () => {
    const bad = { ...good, options: [...good.options.slice(0, 3), { key: "D", text: "9 J" }] }; // duplicate option
    const noAnswer = { ...good, answer: { value: 3 } };
    const num = { type: "numerical", question: "Find x if 2x = 7. Give the value.", options: [], answer: { value: 3.5 }, solution: "x = 7/2 = 3.5 exactly." };
    const out = validateAiQuiz({ questions: [good, bad, noAnswer, num] }, 2);
    expect(out).toHaveLength(2);
    expect(() => validateAiQuiz({ questions: [bad] }, 1)).toThrow(/valid questions/);
  });
  it("grades with JEE marking", () => {
    const qs: QuizQuestion[] = [
      { id: "1", type: "single", question: "", options: [], answer: { keys: ["A"] }, solution: "", difficulty: "easy", label: "AI", origin: "ai", chapter: "", topic: "" },
      { id: "2", type: "multi", question: "", options: [], answer: { keys: ["A", "C"] }, solution: "", difficulty: "hard", label: "AI", origin: "ai", chapter: "", topic: "" },
      { id: "3", type: "numerical", question: "", options: [], answer: { value: 5 }, solution: "", difficulty: "easy", label: "AI", origin: "ai", chapter: "", topic: "" },
    ];
    const g = gradeQuiz(qs, { "1": { keys: ["B"] }, "2": { keys: ["A"] }, "3": { value: "5" } });
    expect(g.results.map((r) => [r.outcome, r.marks])).toEqual([["wrong", -1], ["partial", 1], ["correct", 4]]);
    expect(g).toMatchObject({ correct: 1, total: 3, score: 4, max: 12 });
  });
});

describe("weekend tests override the timetable", () => {
  it("hides overlapping slots on the test day only", () => {
    const slots: SlotDef[] = [
      { id: "buf", weekday: null, slotDate: "2026-11-21", start: "18:00", end: "19:30", activity: "buffer" },
      { id: "rev", weekday: null, slotDate: "2026-11-21", start: "19:45", end: "20:15", activity: "revision" },
      { id: "late", weekday: null, slotDate: "2026-11-21", start: "21:00", end: "21:30", activity: "study" },
      { id: "wk", weekday: 6, slotDate: null, start: "18:30", end: "19:00", activity: "study" }, // every Saturday
    ];
    hideOverlapping(slots, "2026-11-21", "17:45", "20:45");
    slots.push({ id: "test:x", weekday: null, slotDate: "2026-11-21", start: "17:45", end: "20:45", activity: "test", virtual: true });
    const day = expandSlots(slots, "2026-11-21", "2026-11-28");
    expect(day[0].slots.map((s) => s.slot.id)).toEqual(["test:x", "late"]);
    expect(day[7].slots.map((s) => s.slot.id)).toEqual(["wk"]); // next Saturday unaffected
  });
});
