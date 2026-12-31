/**
 * The paper sent to students (built by the SQL function build_paper at publish time).
 * It never contains answers or solutions.
 */
import type { MarkingRule, QuestionType } from "./marking/types";

export interface PaperOption {
  key: string;
  text: string;
}

export interface PaperQuestion {
  id: string;
  type: QuestionType;
  body: string;
  imageUrl: string | null;
  options: PaperOption[];
}

export interface PaperSection {
  key: string;
  title: string;
  subject: string;
  questionType: QuestionType;
  marking: MarkingRule;
  attemptLimit: number | null;
  questions: PaperQuestion[];
}

export interface Paper {
  testId: string;
  title: string;
  durationMinutes: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  maxViolations: number;
  requireSeb?: boolean;
  webcamChecks?: boolean;
  sections: PaperSection[];
}
