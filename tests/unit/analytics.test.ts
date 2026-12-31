import { describe, expect, it } from "vitest";
import { analyseAttempt, isDeclining, labelFor, nextRevision, revisionDates, type AnalyticsQuestion, type TrendPoint } from "../../src/core/analytics";

const q = (over: Partial<AnalyticsQuestion>): AnalyticsQuestion => ({
  questionId: "q",
  sectionKey: "PHY-A",
  subject: "PHY",
  type: "single",
  difficulty: "medium",
  chapterId: "c1",
  chapterName: "Work, Power and Energy",
  chapterWeightage: "High",
  topicId: "t1",
  topicName: "Power",
  outcome: "correct",
  marks: 4,
  maxMarks: 4,
  timeSpent: 60,
  order: 1,
  ...over,
});

describe("labelFor", () => {
  it("uses 80 / 50 thresholds", () => {
    expect(labelFor(80, 5)).toBe("strong");
    expect(labelFor(79.9, 5)).toBe("average");
    expect(labelFor(50, 5)).toBe("average");
    expect(labelFor(49, 5)).toBe("weak");
  });
  it("calls an area with nothing attempted weak", () => {
    expect(labelFor(0, 0)).toBe("weak");
  });
});

describe("analyseAttempt", () => {
  const qs = [
    q({ questionId: "a", outcome: "correct", timeSpent: 90, order: 2 }),
    q({ questionId: "b", outcome: "wrong", marks: -1, difficulty: "easy", timeSpent: 100, order: 1 }), // silly
    q({ questionId: "c", outcome: "wrong", marks: -1, difficulty: "hard", timeSpent: 400, topicId: "t2", topicName: "Collisions", order: 3 }), // risky + too long
    q({ questionId: "d", outcome: "correct", timeSpent: 5, chapterId: "c2", chapterName: "Gravitation", topicId: null, topicName: null, subject: "PHY", order: 4 }), // guess
    q({ questionId: "e", outcome: "unattempted", marks: 0, chapterId: "c3", chapterName: "Structure of Atom", subject: "CHE", topicId: null, topicName: null, timeSpent: 20, order: null }),
  ];
  const an = analyseAttempt(qs);

  it("groups by chapter with labels, weakest first", () => {
    const wpe = an.byChapter.find((c) => c.key === "c1")!;
    expect(wpe.total).toBe(3);
    expect(wpe.correct).toBe(1);
    expect(wpe.attempted).toBe(3);
    expect(wpe.accuracy).toBe(33.33);
    expect(wpe.label).toBe("weak");
    expect(an.byChapter.find((c) => c.key === "c2")!.label).toBe("strong");
    expect(an.byChapter[0].label).toBe("weak");
  });

  it("groups by topic and keeps the chapter name", () => {
    expect(an.byTopic.map((t) => t.key).sort()).toEqual(["t1", "t2"]);
    expect(an.byTopic.find((t) => t.key === "t2")!.parent).toBe("Work, Power and Energy");
  });

  it("finds flags", () => {
    expect(an.flags.sillyMistakes).toEqual(["b"]);
    expect(an.flags.riskyAttempts).toEqual(["c"]);
    expect(an.flags.probableGuesses).toEqual(["d"]);
  });

  it("finds too-long-and-wrong and attempt order", () => {
    expect(an.time.tooLongAndWrong).toEqual(["c"]);
    expect(an.time.attemptOrder).toEqual(["b", "a", "c", "d"]);
    expect(an.time.totalSeconds).toBe(615);
    expect(an.time.perSubject.find((s) => s.key === "PHY")!.attempted).toBe(4);
  });

  it("builds an action plan from weak topics and untagged weak chapters, never strong ones", () => {
    const keys = an.actionPlan.map((a) => a.key);
    expect(keys).toContain("t2");
    expect(keys).toContain("c3"); // chapter with no topic tags, not attempted
    expect(keys).not.toContain("c2"); // strong
    const c3 = an.actionPlan.find((a) => a.key === "c3")!;
    expect(c3.reason).toMatch(/Not attempted/);
    expect(c3.practiceCount).toBe(15);
  });
});

describe("trends and revision", () => {
  const p = (percent: number): TrendPoint => ({ testId: String(percent), title: "", date: "", score: 0, maxMarks: 100, percent, accuracy: 0, rank: null, percentile: null });
  it("detects a steady decline", () => {
    expect(isDeclining([p(70), p(60), p(50)])).toBe(true);
    expect(isDeclining([p(70), p(65), p(66)])).toBe(false);
    expect(isDeclining([p(70), p(68), p(65)])).toBe(false); // only 5 points
    expect(isDeclining([p(70), p(50)])).toBe(false); // not enough tests
  });
  it("schedules spaced revision", () => {
    expect(revisionDates("2026-11-01")).toEqual(["2026-11-02", "2026-11-04", "2026-11-08", "2026-11-22", "2026-12-16"]);
    expect(nextRevision("2026-11-01", "2026-11-05")).toBe("2026-11-08");
    expect(nextRevision("2026-11-01", "2027-01-01")).toBeNull();
  });
});
