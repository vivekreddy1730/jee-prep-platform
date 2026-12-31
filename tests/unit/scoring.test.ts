import { describe, expect, it } from "vitest";
import {
  isEvaluated,
  percentileOf,
  rankOf,
  scoreAttempt,
  scoreResponse,
  type AnswerKey,
  type QuestionMeta,
  type SectionInput,
} from "@/core/scoring";
import { JEE_ADV_PAPER_1, JEE_MAIN_2025 } from "@/core/marking/presets";
import { markingSchemeSchema, maxMarks } from "@/core/marking/types";

const MAIN = { correct: 4, wrong: -1, unattempted: 0 };
const MULTI = {
  correct: 4,
  wrong: -2,
  unattempted: 0,
  partial: { rule: "per_correct_option_if_no_wrong" as const, points_per_option: 1, max_partial: 3 },
};

describe("scoreResponse – single correct", () => {
  const key: AnswerKey = { keys: ["B"] };
  it("correct", () => expect(scoreResponse("single", key, { keys: ["B"] }, MAIN)).toEqual({ outcome: "correct", marks: 4 }));
  it("is case-insensitive", () => expect(scoreResponse("single", key, { keys: ["b"] }, MAIN).outcome).toBe("correct"));
  it("wrong", () => expect(scoreResponse("single", key, { keys: ["A"] }, MAIN)).toEqual({ outcome: "wrong", marks: -1 }));
  it("unattempted", () => expect(scoreResponse("single", key, null, MAIN)).toEqual({ outcome: "unattempted", marks: 0 }));
  it("empty selection is unattempted", () => expect(scoreResponse("single", key, { keys: [] }, MAIN).outcome).toBe("unattempted"));
  it("two options chosen is wrong", () => expect(scoreResponse("single", key, { keys: ["A", "B"] }, MAIN).outcome).toBe("wrong"));
});

describe("scoreResponse – multi correct (JEE Advanced partial marking)", () => {
  const key: AnswerKey = { keys: ["A", "B", "D"] };
  it("all correct options → full marks", () => expect(scoreResponse("multi", key, { keys: ["D", "A", "B"] }, MULTI).marks).toBe(4));
  it("two of three, no wrong → +2", () => expect(scoreResponse("multi", key, { keys: ["A", "B"] }, MULTI)).toEqual({ outcome: "partial", marks: 2 }));
  it("one of three, no wrong → +1", () => expect(scoreResponse("multi", key, { keys: ["D"] }, MULTI).marks).toBe(1));
  it("any wrong option → −2", () => expect(scoreResponse("multi", key, { keys: ["A", "C"] }, MULTI)).toEqual({ outcome: "wrong", marks: -2 }));
  it("all four correct, three chosen → +3", () => {
    const four: AnswerKey = { keys: ["A", "B", "C", "D"] };
    expect(scoreResponse("multi", four, { keys: ["A", "B", "C"] }, MULTI).marks).toBe(3);
  });
  it("without a partial rule, an incomplete answer is wrong", () => {
    expect(scoreResponse("multi", key, { keys: ["A"] }, { correct: 4, wrong: -2, unattempted: 0 }).marks).toBe(-2);
  });
});

describe("scoreResponse – numerical", () => {
  it("exact value", () => expect(scoreResponse("numerical", { value: 5 }, { value: "5" }, MAIN).marks).toBe(4));
  it("decimal formatting differences", () => expect(scoreResponse("numerical", { value: 2.5 }, { value: "2.50" }, MAIN).marks).toBe(4));
  it("negative numbers", () => expect(scoreResponse("numerical", { value: -0.3 }, { value: "-0.3" }, MAIN).marks).toBe(4));
  it("inside a range (inclusive)", () => {
    expect(scoreResponse("numerical", { min: 2.4, max: 2.6 }, { value: "2.6" }, MAIN).marks).toBe(4);
    expect(scoreResponse("numerical", { min: 2.4, max: 2.6 }, { value: "2.61" }, MAIN).marks).toBe(-1);
  });
  it("garbage input is wrong", () => expect(scoreResponse("numerical", { value: 5 }, { value: "5..1" }, MAIN).outcome).toBe("wrong"));
  it("blank is unattempted", () => expect(scoreResponse("numerical", { value: 5 }, { value: "  " }, MAIN).outcome).toBe("unattempted"));
  it("float rounding (0.1 + 0.2)", () => expect(scoreResponse("numerical", { value: 0.3 }, { value: String(0.1 + 0.2) }, MAIN).marks).toBe(4));
});

describe("isEvaluated – NTA rules", () => {
  it("answered counts", () => expect(isEvaluated("answered", { keys: ["A"] })).toBe(true));
  it("answered & marked counts", () => expect(isEvaluated("answered_marked", { keys: ["A"] })).toBe(true));
  it("marked only does not count", () => expect(isEvaluated("marked", { keys: ["A"] })).toBe(false));
  it("not answered does not count", () => expect(isEvaluated("not_answered", null)).toBe(false));
});

describe("scoreAttempt", () => {
  const sections: SectionInput[] = [
    { key: "PHY-A", type: "single", rule: MAIN, attemptLimit: null, questionIds: ["p1", "p2", "p3"] },
    { key: "MAT-B", type: "numerical", rule: MAIN, attemptLimit: null, questionIds: ["m1", "m2"] },
  ];
  const keys: Record<string, AnswerKey> = {
    p1: { keys: ["A"] }, p2: { keys: ["B"] }, p3: { keys: ["C"] }, m1: { value: 10 }, m2: { min: 1, max: 2 },
  };
  const meta: Record<string, QuestionMeta> = {
    p1: { subject: "PHY", chapterId: "c1", topicId: null, difficulty: "easy" },
    p2: { subject: "PHY", chapterId: "c1", topicId: null, difficulty: "medium" },
    p3: { subject: "PHY", chapterId: "c2", topicId: null, difficulty: "hard" },
    m1: { subject: "MAT", chapterId: "c3", topicId: null, difficulty: "easy" },
    m2: { subject: "MAT", chapterId: "c3", topicId: null, difficulty: "medium" },
  };

  it("adds marks, counts and negative marks", () => {
    const r = scoreAttempt(sections, keys, meta, {
      p1: { answer: { keys: ["A"] }, status: "answered", timeSpent: 30 },
      p2: { answer: { keys: ["C"] }, status: "answered", timeSpent: 40 },
      p3: { answer: { keys: ["C"] }, status: "marked", timeSpent: 10 }, // marked only: not evaluated
      m1: { answer: { value: "10" }, status: "answered_marked", timeSpent: 60 },
    });
    expect(r.total).toBe(4 - 1 + 4);
    expect(r.maxMarks).toBe(20);
    expect(r.counts).toEqual({ correct: 2, partial: 0, wrong: 1, unattempted: 2 });
    expect(r.negativeMarks).toBe(1);
    expect(r.attempted).toBe(3);
    expect(r.accuracy).toBe(66.67);
    expect(r.attemptRate).toBe(60);
    expect(r.bySubject.find((s) => s.key === "PHY")!.marks).toBe(3);
    expect(r.bySubject.find((s) => s.key === "MAT")!.accuracy).toBe(100);
  });

  it("applies per-question overrides", () => {
    const r = scoreAttempt(sections, keys, { ...meta, p1: { ...meta.p1, marksOverride: 6 } }, {
      p1: { answer: { keys: ["A"] }, status: "answered", timeSpent: 1 },
    });
    expect(r.total).toBe(6);
  });

  it("never penalises a question with a missing key", () => {
    const { p1: _omit, ...rest } = keys;
    const r = scoreAttempt(sections, rest, meta, { p1: { answer: { keys: ["D"] }, status: "answered", timeSpent: 1 } });
    expect(r.total).toBe(0);
  });

  it("evaluates only the first N answers in an 'attempt any N' section", () => {
    const limited: SectionInput[] = [{ key: "X", type: "numerical", rule: MAIN, attemptLimit: 1, questionIds: ["m1", "m2"] }];
    const r = scoreAttempt(limited, keys, meta, {
      m1: { answer: { value: "999" }, status: "answered", timeSpent: 1 },
      m2: { answer: { value: "1.5" }, status: "answered", timeSpent: 1 },
    });
    expect(r.total).toBe(-1); // m1 counted (wrong), m2 ignored
    expect(r.maxMarks).toBe(4);
  });
});

describe("rank and percentile", () => {
  const scores = [120, 95, 95, 60, 10];
  it("competition ranking", () => {
    expect(rankOf(120, scores)).toBe(1);
    expect(rankOf(95, scores)).toBe(2);
    expect(rankOf(60, scores)).toBe(4);
  });
  it("percentile = below ÷ total × 100", () => {
    expect(percentileOf(120, scores)).toBe(80);
    expect(percentileOf(10, scores)).toBe(0);
    expect(percentileOf(50, [])).toBe(0);
  });
});

describe("presets", () => {
  it("JEE Main preset is valid and worth 300", () => {
    expect(markingSchemeSchema.parse(JEE_MAIN_2025)).toBeTruthy();
    expect(maxMarks(JEE_MAIN_2025)).toBe(300);
    expect(JEE_MAIN_2025.sections.reduce((n, s) => n + s.question_count, 0)).toBe(75);
  });
  it("JEE Advanced Paper 1 preset is valid and worth 180", () => {
    expect(markingSchemeSchema.parse(JEE_ADV_PAPER_1)).toBeTruthy();
    expect(maxMarks(JEE_ADV_PAPER_1)).toBe(180);
  });
  it("rejects duplicate section keys", () => {
    const bad = { ...JEE_MAIN_2025, sections: [JEE_MAIN_2025.sections[0], JEE_MAIN_2025.sections[0]] };
    expect(markingSchemeSchema.safeParse(bad).success).toBe(false);
  });
});
