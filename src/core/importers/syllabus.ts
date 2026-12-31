/**
 * Syllabus importer (pure). One row per topic (or per chapter, with topic empty):
 *   subject | chapter | topic | class | weightage | priority | planned_hours | aliases
 * Also accepts the institute's "Chapter Completion Tracker" sheet (Subject | Chapter Name | …).
 */
import { normalise, subjectCode } from "../syllabus/match";

export const SYLLABUS_COLUMNS = ["subject", "chapter", "topic", "class", "weightage", "priority", "planned_hours", "aliases"] as const;

export interface SyllabusRow {
  row: number;
  subject: string;
  chapter: string;
  topic: string | null;
  classLevel: "11" | "12" | null;
  weightage: "High" | "Medium" | "Low" | null;
  priority: "Must" | "Should" | "Stretch" | null;
  plannedHours: number | null;
  aliases: string[];
}

function headerKey(h: string): string | null {
  const s = h.toLowerCase().trim();
  if (s === "subject") return "subject";
  if (s === "chapter" || s === "chapter name" || s.startsWith("chapter /")) return "chapter";
  if (s === "topic" || s === "topic name") return "topic";
  if (s === "class" || s === "class level" || s === "class_level") return "class";
  if (s.includes("weightage")) return "weightage";
  if (s.includes("priority")) return "priority";
  if (s.includes("hours")) return "planned_hours";
  if (s === "aliases" || s === "alias" || s === "short names") return "aliases";
  return null;
}

export function parseSyllabus(grid: string[][]): { rows: SyllabusRow[]; errors: { row: number; column: string; message: string }[] } {
  let headerRow = -1;
  let map = new Map<string, number>();
  for (let r = 0; r < Math.min(15, grid.length); r++) {
    const m = new Map<string, number>();
    grid[r].forEach((c, i) => {
      const k = headerKey(String(c ?? ""));
      if (k && !m.has(k)) m.set(k, i);
    });
    if (m.has("subject") && m.has("chapter")) {
      headerRow = r;
      map = m;
      break;
    }
  }
  if (headerRow < 0) return { rows: [], errors: [{ row: 1, column: "-", message: "Could not find a header row with Subject and Chapter columns." }] };

  const rows: SyllabusRow[] = [];
  const errors: { row: number; column: string; message: string }[] = [];
  for (let r = headerRow + 1; r < grid.length; r++) {
    const get = (k: string) => (map.has(k) ? String(grid[r][map.get(k)!] ?? "").trim() : "");
    if (!get("subject") && !get("chapter")) continue;
    const rowNo = r + 1;
    const subject = subjectCode(get("subject"));
    if (!subject) {
      errors.push({ row: rowNo, column: "subject", message: `Unknown subject "${get("subject")}". Use PHY, CHE, MAT or the full name.` });
      continue;
    }
    if (!get("chapter")) {
      errors.push({ row: rowNo, column: "chapter", message: "Chapter is required." });
      continue;
    }
    const w = get("weightage").toLowerCase();
    const weightage = w.startsWith("high") ? "High" : w.startsWith("med") ? "Medium" : w.startsWith("low") ? "Low" : null;
    const p = get("priority").toLowerCase();
    const priority = p.startsWith("must") ? "Must" : p.startsWith("should") ? "Should" : p.startsWith("stretch") ? "Stretch" : null;
    const cl = get("class").replace(/\D/g, "");
    const hours = parseFloat(get("planned_hours").replace(/[^\d.]/g, ""));
    rows.push({
      row: rowNo,
      subject,
      chapter: get("chapter").slice(0, 150),
      topic: get("topic") ? get("topic").slice(0, 150) : null,
      classLevel: cl === "11" || cl === "12" ? cl : null,
      weightage: (w.includes("highest") ? "High" : weightage) as SyllabusRow["weightage"],
      priority,
      plannedHours: Number.isFinite(hours) ? hours : null,
      aliases: get("aliases")
        .split(/[;,|]/)
        .map((a) => a.trim())
        .filter(Boolean),
    });
  }
  return { rows, errors };
}

/** Same chapter written slightly differently ("Laws of Motion & Friction" vs "laws of motion and friction"). */
export function sameName(a: string, b: string): boolean {
  return normalise(a) === normalise(b);
}
