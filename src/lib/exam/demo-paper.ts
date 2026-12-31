/**
 * Practice paper for the demo test (/demo). Runs entirely in the browser — nothing is sent
 * to the server — so first-timers can learn the interface as often as they like.
 */
import type { Paper } from "@/core/paper";
import type { AnswerKey, QuestionMeta, SectionInput } from "@/core/scoring";

const MAIN = { correct: 4, wrong: -1, unattempted: 0 };

export const DEMO_PAPER: Paper = {
  testId: "demo",
  title: "Demo Test – learn the test screen",
  durationMinutes: 15,
  shuffleQuestions: false,
  shuffleOptions: false,
  maxViolations: 3,
  sections: [
    {
      key: "PHY-A",
      title: "Physics – Section A",
      subject: "PHY",
      questionType: "single",
      marking: MAIN,
      attemptLimit: null,
      questions: [
        {
          id: "d1",
          type: "single",
          body: "A body of mass $2\\,\\text{kg}$ starts from rest and reaches a speed of $5\\,\\text{m s}^{-1}$. The work done by the net force is",
          imageUrl: null,
          options: [
            { key: "A", text: "10 J" },
            { key: "B", text: "50 J" },
            { key: "C", text: "25 J" },
            { key: "D", text: "5 J" },
          ],
        },
        {
          id: "d2",
          type: "single",
          body: "The dimensional formula of power is",
          imageUrl: null,
          options: [
            { key: "A", text: "$[ML^2T^{-2}]$" },
            { key: "B", text: "$[MLT^{-3}]$" },
            { key: "C", text: "$[ML^2T^{-1}]$" },
            { key: "D", text: "$[ML^2T^{-3}]$" },
          ],
        },
      ],
    },
    {
      key: "CHE-A",
      title: "Chemistry – Section A",
      subject: "CHE",
      questionType: "single",
      marking: MAIN,
      attemptLimit: null,
      questions: [
        {
          id: "d3",
          type: "single",
          body: "The orbital with $n = 4$ and $l = 2$ is",
          imageUrl: null,
          options: [
            { key: "A", text: "4f" },
            { key: "B", text: "4p" },
            { key: "C", text: "4d" },
            { key: "D", text: "4s" },
          ],
        },
      ],
    },
    {
      key: "MAT-B",
      title: "Mathematics – Section B (numerical)",
      subject: "MAT",
      questionType: "numerical",
      marking: MAIN,
      attemptLimit: null,
      questions: [
        {
          id: "d4",
          type: "numerical",
          body: "The total number of relations on the set $A = \\{1, 2, 3\\}$ is $2^k$. Enter $k$.",
          imageUrl: null,
          options: [],
        },
      ],
    },
  ],
};

export const DEMO_KEYS: Record<string, AnswerKey> = {
  d1: { keys: ["C"] },
  d2: { keys: ["D"] },
  d3: { keys: ["C"] },
  d4: { value: 9 },
};

export const DEMO_META: Record<string, QuestionMeta> = {
  d1: { subject: "PHY", chapterId: null, topicId: null, difficulty: "easy" },
  d2: { subject: "PHY", chapterId: null, topicId: null, difficulty: "easy" },
  d3: { subject: "CHE", chapterId: null, topicId: null, difficulty: "easy" },
  d4: { subject: "MAT", chapterId: null, topicId: null, difficulty: "easy" },
};

export const DEMO_SECTIONS: SectionInput[] = DEMO_PAPER.sections.map((s) => ({
  key: s.key,
  type: s.questionType,
  rule: s.marking,
  attemptLimit: s.attemptLimit,
  questionIds: s.questions.map((q) => q.id),
}));
