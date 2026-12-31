/**
 * Match free text ("Rotational Motion: torque and MOI", "WPE", "Trigonometry") to a chapter.
 * Pure: the caller passes the chapter list. Matching is within the subject when one is known.
 */
export interface ChapterRef {
  id: string;
  name: string;
  subject: string; // PHY | CHE | MAT
  aliases?: string[];
}

const STOP = new Set(["and", "of", "the", "in", "a", "an", "to", "intro", "introduction", "basic", "basics", "part", "complete", "full"]);

export function normalise(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\([^)]*\)/g, " ") // drop bracketed notes: "Oscillations (Simple Harmonic Motion)" → "oscillations"
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokens(s: string): string[] {
  return normalise(s)
    .split(" ")
    .filter((t) => t && !STOP.has(t))
    .map((t) => (t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t)); // crude singular
}

export function subjectCode(s: string | null | undefined): string | null {
  if (!s) return null;
  const n = normalise(s);
  if (["phy", "physics", "p"].includes(n)) return "PHY";
  if (["che", "chem", "chemistry", "c"].includes(n)) return "CHE";
  if (["mat", "math", "maths", "mathematics", "m"].includes(n)) return "MAT";
  return null;
}

/** Score 0..1 for how well `text` names `candidate`. */
function score(text: string, candidate: string): number {
  const a = normalise(text);
  const b = normalise(candidate);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ta = tokens(text);
  const tb = tokens(candidate);
  if (!ta.length || !tb.length) return 0;
  const setA = new Set(ta);
  const inter = tb.filter((t) => setA.has(t)).length;
  if (inter === 0) return 0;
  // All of the candidate's words appear in the text ("Rotational Motion" inside a longer heading).
  if (inter === tb.length) return 0.9 - Math.max(0, ta.length - tb.length) * 0.01;
  // All of the text's words appear in the candidate ("Gravitation" vs "Gravitation and Satellites").
  if (inter === ta.length) return 0.8;
  return (inter / new Set([...ta, ...tb]).size) * 0.75; // Jaccard, capped below the containment cases
}

/** Best chapter for the text, or null when nothing is a confident match (score ≥ 0.6). */
export function matchChapter(text: string, chapters: ChapterRef[], subject?: string | null): ChapterRef | null {
  const pool = subject ? chapters.filter((c) => c.subject === subject) : chapters;
  let best: ChapterRef | null = null;
  let bestScore = 0;
  for (const c of pool) {
    const s = Math.max(score(text, c.name), ...(c.aliases ?? []).map((al) => score(text, al)));
    if (s > bestScore) {
      best = c;
      bestScore = s;
    }
  }
  return bestScore >= 0.6 ? best : null;
}

/** Chapter heading of a timetable cell: "Work, Power and Energy: Collisions in 1D" → "Work, Power and Energy". */
export function headingOf(text: string): string {
  const i = text.indexOf(":");
  return (i > 0 ? text.slice(0, i) : text).trim();
}
