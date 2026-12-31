import { describe, expect, it } from "vitest";
import { normalizeRow } from "@/core/importers/common";
import { parseQuestionRow, questionFingerprint, type SyllabusLookup } from "@/core/importers/questions";

const syllabus: SyllabusLookup = {
  subjects: [
    { id: "s-phy", code: "PHY", name: "Physics" },
    { id: "s-mat", code: "MAT", name: "Mathematics" },
  ],
  chapters: [
    { id: "c-wpe", subjectId: "s-phy", name: "Work, Power and Energy" },
    { id: "c-rel", subjectId: "s-mat", name: "Relations and Functions" },
  ],
  topics: [{ id: "t-power", chapterId: "c-wpe", name: "Power" }],
};

const base = {
  Subject: "Physics",
  Chapter: "work, power  and energy",
  Topic: "Power",
  Difficulty: "Easy",
  "Question Type": "single",
  "Question Text": "A pump lifts 50 kg through 10 m in 10 s. Power is",
  "Option A": "50 W",
  "Option B": "5000 W",
  "Option C": "250 W",
  "Option D": "500 W",
  "Correct Answer": "d",
};

describe("question importer", () => {
  it("accepts a valid row with loose headers and names", () => {
    const r = parseQuestionRow(normalizeRow(base), 2, syllabus);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.subjectId).toBe("s-phy");
    expect(r.value.chapterId).toBe("c-wpe");
    expect(r.value.topicId).toBe("t-power");
    expect(r.value.answer).toEqual({ keys: ["D"] });
    expect(r.value.options).toHaveLength(4);
    expect(r.value.source).toBe("own");
  });

  it("reports every problem with row and column", () => {
    const r = parseQuestionRow(
      normalizeRow({ ...base, Subject: "Biology", Difficulty: "tough", "Option C": "", "Correct Answer": "" }),
      7,
      syllabus,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const cols = r.errors.map((e) => e.column);
    expect(cols).toEqual(expect.arrayContaining(["subject", "difficulty", "correct_answer"]));
    expect(r.errors.every((e) => e.row === 7)).toBe(true);
  });

  it("rejects an unknown chapter with a helpful message", () => {
    const r = parseQuestionRow(normalizeRow({ ...base, Chapter: "Optics" }), 3, syllabus);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toContain("not found under Physics");
  });

  it("creates unknown topics with a warning", () => {
    const r = parseQuestionRow(normalizeRow({ ...base, Topic: "Collisions" }), 4, syllabus);
    expect(r.ok && r.value.newTopicName).toBe("Collisions");
    expect(r.ok && r.warnings.length).toBe(1);
  });

  it("parses multi-correct answers", () => {
    const r = parseQuestionRow(normalizeRow({ ...base, "Question Type": "multi", "Correct Answer": "A, c;D" }), 2, syllabus);
    expect(r.ok && r.value.answer).toEqual({ keys: ["A", "C", "D"] });
  });

  it("rejects two answers for a single-correct question", () => {
    const r = parseQuestionRow(normalizeRow({ ...base, "Correct Answer": "A,B" }), 2, syllabus);
    expect(r.ok).toBe(false);
  });

  it("parses numerical values and ranges, and ignores options", () => {
    const row = { ...base, Subject: "MAT", Chapter: "Relations and Functions", Topic: "", "Question Type": "integer" };
    const exact = parseQuestionRow(normalizeRow({ ...row, "Correct Answer": "5" }), 2, syllabus);
    expect(exact.ok && exact.value.answer).toEqual({ value: 5 });
    expect(exact.ok && exact.value.options).toEqual([]);
    const range = parseQuestionRow(normalizeRow({ ...row, "Correct Answer": "2.4 to 2.6" }), 2, syllabus);
    expect(range.ok && range.value.answer).toEqual({ min: 2.4, max: 2.6 });
    const bad = parseQuestionRow(normalizeRow({ ...row, "Correct Answer": "five" }), 2, syllabus);
    expect(bad.ok).toBe(false);
  });

  it("stores negative marks as a negative number and reads PYQ details", () => {
    const r = parseQuestionRow(
      normalizeRow({ ...base, Marks: "4", "Negative Marks": "1", Source: "PYQ", Year: "2025", "PYQ Session": "Session 2" }),
      2,
      syllabus,
    );
    expect(r.ok && r.value.negativeMarks).toBe(-1);
    expect(r.ok && r.value.source).toBe("pyq");
    expect(r.ok && r.value.pyqYear).toBe(2025);
  });

  it("fingerprints ignore spacing and case", () => {
    const a = questionFingerprint({ questionType: "single", body: "Find  X", options: [{ key: "A", text: "1 J" }] });
    const b = questionFingerprint({ questionType: "single", body: "find x", options: [{ key: "A", text: "1  j" }] });
    expect(a).toBe(b);
  });
});
