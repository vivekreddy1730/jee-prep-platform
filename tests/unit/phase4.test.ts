import { describe, expect, it } from "vitest";
import { parseAnswer, parseDocument, parseKeyTable, splitInlineOptions } from "../../src/core/importers/document";
import { tagQuestion, type TagChapter } from "../../src/core/syllabus/tagging";
import { apportion, generateTest, type PoolQuestion } from "../../src/core/generator";

describe("document parser", () => {
  it("reads answers", () => {
    expect(parseAnswer("B", true)).toEqual({ keys: ["B"] });
    expect(parseAnswer("(A, C)", true)).toEqual({ keys: ["A", "C"] });
    expect(parseAnswer("A and D", true)).toEqual({ keys: ["A", "D"] });
    expect(parseAnswer("(3)", true)).toEqual({ keys: ["C"] });
    expect(parseAnswer("2.5", false)).toEqual({ value: 2.5 });
    expect(parseAnswer("2.4 - 2.6", false)).toEqual({ min: 2.4, max: 2.6 });
    expect(parseAnswer("maybe", true)).toBeNull();
  });

  it("splits inline options, including NTA (1)–(4)", () => {
    expect(splitInlineOptions("(A) 2 J (B) 10 J (C) 6 J (D) 26 J")?.map((o) => o.text)).toEqual(["2 J", "10 J", "6 J", "26 J"]);
    expect(splitInlineOptions("(1) 0 (2) 2 (3) 1 (4) 3")?.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    expect(splitInlineOptions("The value (A) is not an option list")).toBeNull();
  });

  it("parses a key table", () => {
    const m = parseKeyTable(["1. (B)  2. C  3 (A,D)", "4: 2.5   5-1"]);
    expect([...m.entries()]).toEqual([[1, "B"], [2, "C"], [3, "A,D"], [4, "2.5"], [5, "1"]]);
  });

  it("parses a typical Word paper with subjects, sections, answers, solutions and multi-line text", () => {
    const text = `JEE Main Mock Test
Time: 3 hours

PHYSICS
SECTION A
1. A force $\\vec F = 3\\hat i$ N moves a body by 2 m along x.
The work done is
(A) 2 J
(B) 6 J
(C) 3 J
(D) 12 J
Ans: B
Solution: $W = Fd = 6$ J.
Q2. Which force is non-conservative?
(A) Friction (B) Gravity (C) Spring (D) Coulomb
Answer: A

SECTION B (Numerical Value)
3. The escape velocity from Earth in km/s is (nearest integer)
Ans: 11

CHEMISTRY
1. Radial nodes in a 3p orbital are
(1) 0
(2) 2
(3) 1
(4) 3
Ans. (3)
2. Which are paramagnetic?
(A) O2 (B) N2 (C) B2 (D) C2
Answer: A, C`;
    const { questions, warnings } = parseDocument(text);
    expect(warnings).toEqual([]);
    expect(questions).toHaveLength(5);
    const [q1, q2, q3, c1, c2] = questions;
    expect(q1).toMatchObject({ number: 1, subject: "PHY", type: "single", answer: { keys: ["B"] } });
    expect(q1.body).toContain("The work done is");
    expect(q1.options.map((o) => o.text)).toEqual(["2 J", "6 J", "3 J", "12 J"]);
    expect(q1.solution).toBe("$W = Fd = 6$ J.");
    expect(q2.options).toHaveLength(4);
    expect(q2.answer).toEqual({ keys: ["A"] });
    expect(q3).toMatchObject({ type: "numerical", answer: { value: 11 }, options: [] });
    expect(c1).toMatchObject({ number: 1, subject: "CHE", answer: { keys: ["C"] } });
    expect(c1.options.map((o) => o.text)).toEqual(["0", "2", "1", "3"]);
    expect(c2).toMatchObject({ type: "multi", answer: { keys: ["A", "C"] } });
  });

  it("uses an answer key at the end and warns about missing answers", () => {
    const { questions } = parseDocument(`1. What is 2+2?
(A) 3 (B) 4 (C) 5 (D) 6
2. Find x if 2x = 6.
3. Pick the prime
(A) 4 (B) 6 (C) 7 (D) 9

ANSWER KEY
1. (B) 2. 3`);
    expect(questions[0].answer).toEqual({ keys: ["B"] });
    expect(questions[1]).toMatchObject({ type: "numerical", answer: { value: 3 } });
    expect(questions[2].answer).toBeNull();
    expect(questions[2].warnings.join(" ")).toMatch(/No answer/);
  });

  it("does not split on numbered lines inside a solution or a list that is not in sequence", () => {
    const { questions } = parseDocument(`1. Evaluate the series.
(A) 1 (B) 2 (C) 3 (D) 4
Ans: A
Solution: Steps:
5. this is step five, not a question
2. Next question here
(A) a (B) b (C) c (D) d
Ans: D`);
    expect(questions).toHaveLength(2);
    expect(questions[0].solution).toContain("step five");
    expect(questions[1].answer).toEqual({ keys: ["D"] });
  });
});

describe("keyword tagging", () => {
  const ch: TagChapter[] = [
    { id: "wpe", name: "Work, Power and Energy", subject: "PHY", aliases: ["WPE"], topics: [{ id: "t-col", name: "Collisions" }, { id: "t-pow", name: "Power" }] },
    { id: "rot", name: "System of Particles & Rotational Motion", subject: "PHY", topics: [{ id: "t-moi", name: "Moment of Inertia" }] },
    { id: "atom", name: "Structure of Atom (Quantum Mechanical)", subject: "CHE", topics: [{ id: "t-qn", name: "Quantum Numbers" }] },
    { id: "bond", name: "Chemical Bonding & Molecular Structure", subject: "CHE", topics: [{ id: "t-mot", name: "Molecular Orbital Theory" }] },
    { id: "pnc", name: "Permutations and Combinations", subject: "MAT", topics: [] },
  ];
  it("finds the chapter and topic from keywords", () => {
    const a = tagQuestion("Two balls undergo a perfectly elastic collision. The coefficient of restitution is", ch);
    expect(a.chapterId).toBe("wpe");
    expect(a.confidence).toBeGreaterThan(0.3);
    expect(tagQuestion("The moment of inertia of a ring about its diameter and the torque required", ch)).toMatchObject({ chapterId: "rot", topicId: "t-moi" });
    expect(tagQuestion("The number of radial nodes and the quantum numbers of a 3p orbital", ch, "CHE")).toMatchObject({ chapterId: "atom", topicId: "t-qn" });
    expect(tagQuestion("Bond order of O2 by molecular orbital theory; which is paramagnetic", ch).chapterId).toBe("bond");
    expect(tagQuestion("In how many ways can a committee of 5 be selected from 9 people", ch).chapterId).toBe("pnc");
  });
  it("returns nothing when unsure", () => {
    expect(tagQuestion("Read the passage and answer", ch).chapterId).toBeNull();
  });
});

describe("generator", () => {
  it("apportions with largest remainder", () => {
    expect(apportion(5, [1, 1, 1])).toEqual([2, 2, 1]);
    expect(apportion(20, [30, 50, 20])).toEqual([6, 10, 4]);
    expect(apportion(3, [0, 0])).toEqual([0, 0]);
  });

  const pool: PoolQuestion[] = [];
  let n = 0;
  for (const ch of ["c1", "c2"]) for (const d of ["easy", "medium", "hard"] as const) for (let i = 0; i < 4; i++) pool.push({ id: `q${n++}`, subject: "PHY", type: "single", chapterId: ch, difficulty: d, usedCount: i, lastUsedAt: i === 0 ? null : "2026-11-15T00:00:00Z" });
  pool.push({ id: "num1", subject: "PHY", type: "numerical", chapterId: "c1", difficulty: "medium", usedCount: 0, lastUsedAt: null });

  it("follows the chapter mix and difficulty split, never repeats, prefers least-used", () => {
    const [a] = generateTest([{ sectionKey: "PHY-A", subject: "PHY", type: "single", count: 10, chapterMix: [{ chapterId: "c1", percent: 1 }, { chapterId: "c2", percent: 1 }], difficulty: { easy: 30, medium: 50, hard: 20 } }], pool, "2026-11-21", 42);
    expect(a.questionIds).toHaveLength(10);
    expect(new Set(a.questionIds).size).toBe(10);
    expect(a.shortfall).toBe(0);
    const chosen = pool.filter((q) => a.questionIds.includes(q.id));
    expect(chosen.filter((q) => q.chapterId === "c1")).toHaveLength(5);
    expect(chosen.filter((q) => q.difficulty === "medium").length).toBeGreaterThanOrEqual(4);
    expect(chosen.every((q) => q.usedCount <= 2)).toBe(true);
  });

  it("excludes recently used questions and reports shortfalls", () => {
    const picks = generateTest(
      [
        { sectionKey: "PHY-A", subject: "PHY", type: "single", count: 8, excludeUsedWithinDays: 30 },
        { sectionKey: "PHY-B", subject: "PHY", type: "numerical", count: 3 },
      ],
      pool,
      "2026-11-21",
      7,
    );
    expect(picks[0].questionIds).toHaveLength(6); // only the 6 never-used questions are eligible
    expect(picks[0].shortfall).toBe(2);
    expect(picks[0].notes.join(" ")).toMatch(/skipped/);
    expect(picks[1]).toMatchObject({ questionIds: ["num1"], shortfall: 2 });
  });

  it("is deterministic for a seed", () => {
    const r = (seed: number) => generateTest([{ sectionKey: "S", subject: "PHY", type: "single", count: 5 }], pool, "2026-11-21", seed)[0].questionIds;
    expect(r(3)).toEqual(r(3));
  });
});
