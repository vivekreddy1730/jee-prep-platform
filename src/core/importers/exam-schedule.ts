/**
 * Exam schedule importer (pure). Each row becomes a DRAFT test:
 *   title | kind | date | start | duration_minutes | pattern | batch | chapters
 * chapters: optional list separated by ; listing the syllabus covered.
 */
import { parseDate, parseTime } from "./timetable";

export const EXAM_SCHEDULE_COLUMNS = ["title", "kind", "date", "start", "duration_minutes", "pattern", "batch", "chapters"] as const;

export interface ExamRow {
  row: number;
  title: string;
  kind: "weekly" | "grand" | "custom" | "practice";
  date: string;
  start: string;
  durationMinutes: number;
  pattern: string;
  batch: string;
  chapters: string[];
}

export function parseExamSchedule(rows: Record<string, string>[], firstDataRow = 2): { rows: ExamRow[]; errors: { row: number; column: string; message: string }[] } {
  const out: ExamRow[] = [];
  const errors: { row: number; column: string; message: string }[] = [];
  rows.forEach((raw, i) => {
    const row = i + firstDataRow;
    const get = (k: string) => String(Object.entries(raw).find(([h]) => h.trim().toLowerCase() === k)?.[1] ?? "").trim();
    if (Object.values(raw).every((v) => !String(v ?? "").trim())) return;
    const err = (column: string, message: string) => errors.push({ row, column, message });
    const title = get("title");
    if (!title) return err("title", "Title is required.");
    const k = (get("kind") || "weekly").toLowerCase();
    const kind = (["weekly", "grand", "custom", "practice"].includes(k) ? k : null) as ExamRow["kind"] | null;
    if (!kind) return err("kind", `Kind must be weekly, grand, custom or practice (got "${get("kind")}").`);
    const date = parseDate(get("date"));
    if (!date) return err("date", `Could not read the date "${get("date")}".`);
    const start = parseTime(get("start") || "9:00 AM");
    if (!start) return err("start", `Could not read the start time "${get("start")}".`);
    const duration = Number(get("duration_minutes") || 180);
    if (!Number.isInteger(duration) || duration < 1 || duration > 600) return err("duration_minutes", "Duration must be 1–600 minutes.");
    const pattern = get("pattern");
    if (!pattern) return err("pattern", "Pattern is required (for example: JEE Main (NTA 2025)).");
    const batch = get("batch");
    if (!batch) return err("batch", "Batch is required.");
    out.push({
      row,
      title: title.slice(0, 150),
      kind,
      date,
      start,
      durationMinutes: duration,
      pattern,
      batch,
      chapters: get("chapters")
        .split(/[;|]/)
        .map((c) => c.trim())
        .filter(Boolean),
    });
  });
  return { rows: out, errors };
}
