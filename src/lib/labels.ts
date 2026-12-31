/** Shared display labels (safe for client and server). */
export const MISTAKE_TYPES = ["concept", "calculation", "misread", "time_pressure", "guess"] as const;
export type MistakeType = (typeof MISTAKE_TYPES)[number];

export const MISTAKE_LABEL: Record<MistakeType, string> = {
  concept: "Concept not clear",
  calculation: "Calculation error",
  misread: "Misread the question",
  time_pressure: "Time pressure",
  guess: "Guessed",
};

export const SUBJECT_NAME: Record<string, string> = { PHY: "Physics", CHE: "Chemistry", MAT: "Mathematics" };
export const subjectName = (code: string) => SUBJECT_NAME[code] ?? code;

export const LABEL_TEXT: Record<string, string> = { strong: "Strong", average: "Average", weak: "Weak" };
export const LABEL_TONE: Record<string, "ok" | "brand" | "bad"> = { strong: "ok", average: "brand", weak: "bad" };

export const OUTCOME_TEXT: Record<string, string> = { correct: "Correct", partial: "Partly correct", wrong: "Wrong", unattempted: "Not attempted" };
export const OUTCOME_TONE: Record<string, "ok" | "brand" | "bad" | "neutral"> = { correct: "ok", partial: "brand", wrong: "bad", unattempted: "neutral" };

export const VIOLATION_TEXT: Record<string, string> = {
  fullscreen_exit: "Left full screen",
  tab_switch: "Switched tab or app",
  blur: "Window lost focus",
  copy: "Tried to copy",
  paste: "Tried to paste",
  shortcut: "Blocked shortcut",
  context_menu: "Right-click",
  devtools: "Developer tools",
  no_face: "No face on camera",
  multi_face: "More than one face",
};

export function fmtSeconds(s: number): string {
  if (!s) return "0s";
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return m ? `${m}m ${sec}s` : `${sec}s`;
}
