import "server-only";
/** Read uploaded .xlsx / .csv files into rows, and build the downloadable templates. */
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { badRequest } from "@/lib/api";
import { QUESTION_COLUMNS } from "@/core/importers/questions";
import { ACTIVITIES, TIMETABLE_COLUMNS } from "@/core/importers/timetable";
import { SYLLABUS_COLUMNS } from "@/core/importers/syllabus";
import { EXAM_SCHEDULE_COLUMNS } from "@/core/importers/exam-schedule";

export const TEMPLATE_NAMES = ["questions", "syllabus", "timetable", "exam_schedule"] as const;
export type TemplateName = (typeof TEMPLATE_NAMES)[number];
const COLUMNS: Record<TemplateName, readonly string[]> = {
  questions: QUESTION_COLUMNS,
  syllabus: SYLLABUS_COLUMNS,
  timetable: TIMETABLE_COLUMNS,
  exam_schedule: EXAM_SCHEDULE_COLUMNS,
};
import { DIFFICULTIES, QUESTION_TYPES } from "@/core/marking/types";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 2000;

/** Returns rows as objects keyed by the header row (first row). */
export async function readSheet(file: File): Promise<Record<string, string>[]> {
  if (file.size > MAX_UPLOAD_BYTES) throw badRequest("File is larger than 5 MB. Split it into smaller files.");
  const name = file.name.toLowerCase();

  if (name.endsWith(".csv")) {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), { header: true, skipEmptyLines: "greedy" });
    if (parsed.errors.length && !parsed.data.length) throw badRequest(`Could not read CSV: ${parsed.errors[0].message}`);
    return limit(parsed.data);
  }

  if (name.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(await file.arrayBuffer());
    } catch {
      throw badRequest("Could not read the Excel file. Save it as .xlsx and try again.");
    }
    const ws = wb.worksheets[0];
    if (!ws) throw badRequest("The Excel file has no sheets.");
    const headers: string[] = [];
    ws.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => (headers[col] = cell.text.trim()));
    const rows: Record<string, string>[] = [];
    ws.eachRow({ includeEmpty: true }, (row, rowNo) => {
      if (rowNo === 1) return;
      const obj: Record<string, string> = {};
      headers.forEach((h, col) => {
        if (h) obj[h] = row.getCell(col).text ?? "";
      });
      rows.push(obj);
    });
    return limit(rows);
  }

  throw badRequest("Upload an .xlsx or .csv file.");
}

/** Every sheet as a grid of cell texts (header row not assumed). Dates become YYYY-MM-DD, times HH:MM. */
export async function readGrid(file: File, maxRows = 5000): Promise<{ name: string; grid: string[][] }[]> {
  if (file.size > MAX_UPLOAD_BYTES) throw badRequest("File is larger than 5 MB. Split it into smaller files.");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) {
    const parsed = Papa.parse<string[]>((await file.text()).replace(/^﻿/, ""), { skipEmptyLines: "greedy" });
    return [{ name: "CSV", grid: parsed.data.slice(0, maxRows).map((r) => r.map((c) => String(c ?? ""))) }];
  }
  if (!name.endsWith(".xlsx")) throw badRequest("Upload an .xlsx or .csv file.");
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(await file.arrayBuffer());
  } catch {
    throw badRequest("Could not read the Excel file. Save it as .xlsx and try again.");
  }
  return wb.worksheets.map((ws) => {
    const grid: string[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, rowNo) => {
      if (rowNo > maxRows) return;
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => (cells[col - 1] = cellText(cell)));
      grid[rowNo - 1] = Array.from(cells, (c) => c ?? "");
    });
    return { name: ws.name, grid: Array.from(grid, (r) => r ?? []) };
  });
}

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v instanceof Date) {
    // Excel stores times as dates on 1899-12-30; real dates otherwise.
    if (v.getUTCFullYear() < 1901) return `${String(v.getUTCHours()).padStart(2, "0")}:${String(v.getUTCMinutes()).padStart(2, "0")}`;
    return v.toISOString().slice(0, 10);
  }
  if (v && typeof v === "object" && "result" in v && v.result instanceof Date) return v.result.toISOString().slice(0, 10);
  return (cell.text ?? "").trim();
}

function limit(rows: Record<string, string>[]) {
  if (rows.length > MAX_ROWS) throw badRequest(`Too many rows (${rows.length}). The limit is ${MAX_ROWS} per file.`);
  return rows;
}

// ---------------------------------------------------------------------------- templates

const EXAMPLES: Record<string, Record<string, string | number>[]> = {
  questions: [
    {
      subject: "PHY", chapter: "Work, Power and Energy", topic: "Power", difficulty: "easy", question_type: "single",
      question_text: "A pump lifts 50 kg of water through 10 m in 10 s. Its power is ($g = 10\\,m\\,s^{-2}$)",
      option_a: "50 W", option_b: "5000 W", option_c: "250 W", option_d: "500 W", correct_answer: "D",
      marks: "", negative_marks: "", solution_text: "$P = mgh/t = 500$ W", source: "own", year: "", pyq_session: "",
    },
    {
      subject: "MAT", chapter: "Relations and Functions", topic: "Types of Relations", difficulty: "medium", question_type: "numerical",
      question_text: "The number of equivalence relations on $\\{1,2,3\\}$ is", correct_answer: "5",
      solution_text: "Partitions of a 3-element set: 5", source: "pyq", year: 2023, pyq_session: "Session 1 (January) · 24-01-2023 · Shift 1",
    },
    {
      subject: "CHE", chapter: "Structure of Atom", topic: "Quantum Numbers", difficulty: "hard", question_type: "multi",
      question_text: "Which statements are correct?", option_a: "...", option_b: "...", option_c: "...", option_d: "...",
      correct_answer: "A,C", source: "own",
    },
  ],
  syllabus: [
    { subject: "PHY", chapter: "Work, Power and Energy", topic: "Collisions", class: 11, weightage: "High", priority: "Must", planned_hours: 18, aliases: "WPE; Work Energy" },
    { subject: "PHY", chapter: "Work, Power and Energy", topic: "Power", class: 11, weightage: "High", priority: "Must", planned_hours: 18, aliases: "" },
    { subject: "MAT", chapter: "Complex Numbers", topic: "", class: 11, weightage: "High", priority: "Must", planned_hours: 12, aliases: "Complex" },
  ],
  timetable: [
    { date: "2026-11-05", weekday: "", start: "4:15 AM", end: "5:45 AM", activity: "study", subject: "PHY", chapter: "Work, Power and Energy", topic: "Work done by variable forces", details: "Derivation + 12 problems", target: "12 problems", notes: "" },
    { date: "", weekday: "Sunday", start: "9:00 AM", end: "12:00 PM", activity: "test", subject: "", chapter: "", topic: "Weekly test", details: "", target: "", notes: "Repeats every Sunday" },
    { date: "2026-11-05", weekday: "", start: "8:30 AM", end: "3:30 PM", activity: "college", subject: "", chapter: "", topic: "College", details: "", target: "", notes: "" },
  ],
  exam_schedule: [
    { title: "Weekly Test 5", kind: "weekly", date: "2026-12-06", start: "9:00 AM", duration_minutes: 180, pattern: "JEE Main (NTA 2025)", batch: "JEE 2028 - Batch A", chapters: "Mechanical Properties of Fluids; Chemical Thermodynamics & Thermochemistry; Complex Numbers" },
  ],
};

const NOTES: Record<string, string[]> = {
  questions: [
    "Required: subject, chapter, difficulty, question_type, question_text, correct_answer.",
    "subject: PHY / CHE / MAT (or the full name). chapter must match the syllabus exactly (case and spaces do not matter).",
    `question_type: ${QUESTION_TYPES.join(", ")}.  difficulty: ${DIFFICULTIES.join(", ")}.`,
    "correct_answer: single/matching = A; multi = A,C; numerical = 2.5 or a range 2.4-2.6.",
    "Maths: write LaTeX between $...$ (inline) or $$...$$ (display). Example: $\\frac{1}{2}mv^2$.",
    "image_url: optional https:// link to an image. marks / negative_marks: optional, override the section's marking.",
    "source: own / pyq / book. For PYQs fill year and pyq_session (e.g. Session 2 (April) · 07-04-2025 · Shift 2).",
    "Every uploaded question is a DRAFT until faculty review and publish it.",
  ],
  syllabus: [
    "One row per topic. Leave topic empty for a chapter-only row.",
    "subject: PHY / CHE / MAT (or the full name). Existing chapters are matched by name (case, & and spacing do not matter) and updated.",
    "weightage: High / Medium / Low.  priority: Must / Should / Stretch.  planned_hours: number.",
    "aliases: other names for the chapter separated by ; (used to match timetable rows, e.g. WPE; Work Energy).",
    "You can also upload the institute's Chapter Completion Tracker sheet directly (Subject + Chapter Name columns).",
  ],
  timetable: [
    "Each row is one slot. Give a date (one day) OR a weekday (repeats every week within the valid dates you choose when uploading).",
    "start / end: 4:15 AM, 16:00 or 4 PM. Or one 'Time Window' column like 4:15 AM - 5:45 AM.",
    `activity: ${ACTIVITIES.join(", ")}. Only study, revision, test and buffer slots count towards adherence.`,
    "subject + chapter link the slot to the syllabus. If chapter is empty, the text before ':' in topic is matched (e.g. 'Work, Power and Energy: Collisions').",
    "You can upload the institute's 57-day timetable workbook as it is: the importer finds the 'Date' and 'Time Window' header row by itself.",
  ],
  exam_schedule: [
    "Each row creates a DRAFT test. Faculty then add questions and publish it.",
    "kind: weekly / grand / custom / practice.  date: 2026-12-06 or 6 Dec 2026.  start: 9:00 AM.",
    "pattern must match an exam pattern name exactly (see Tests > Create).  batch must already exist.",
    "chapters: optional, separated by ; (syllabus covered; shown to students before the test).",
  ],
};

export async function buildTemplate(name: TemplateName, format: "xlsx" | "csv"): Promise<{ body: Uint8Array; type: string; filename: string }> {
  const columns = [...COLUMNS[name]];
  const examples = EXAMPLES[name];

  if (format === "csv") {
    const csv = Papa.unparse({ fields: columns, data: examples.map((e) => columns.map((c) => e[c] ?? "")) });
    return { body: new TextEncoder().encode("﻿" + csv), type: "text/csv; charset=utf-8", filename: `${name}_template.csv` };
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(name[0].toUpperCase() + name.slice(1).replace("_", " "));
  ws.columns = columns.map((c) => ({ header: c, key: c, width: ["question_text", "solution_text", "topic", "details", "chapters"].includes(c) ? 45 : 18 }));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF12355B" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  examples.forEach((e) => ws.addRow(e));

  // Drop-downs to prevent typos.
  const listFor: Record<string, string[]> = (
    {
      questions: { difficulty: [...DIFFICULTIES], question_type: [...QUESTION_TYPES], subject: ["PHY", "CHE", "MAT"], source: ["own", "pyq", "book"] },
      syllabus: { subject: ["PHY", "CHE", "MAT"], weightage: ["High", "Medium", "Low"], priority: ["Must", "Should", "Stretch"] },
      timetable: { activity: [...ACTIVITIES], subject: ["PHY", "CHE", "MAT"], weekday: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] },
      exam_schedule: { kind: ["weekly", "grand", "custom", "practice"] },
    } as Record<TemplateName, Record<string, string[]>>
  )[name];
  for (const [col, values] of Object.entries(listFor)) {
    const idx = columns.indexOf(col as never) + 1;
    for (let r = 2; r <= 1000; r++) {
      ws.getCell(r, idx).dataValidation = { type: "list", allowBlank: true, formulae: [`"${values.join(",")}"`] };
    }
  }

  const help = wb.addWorksheet("How to fill");
  help.getColumn(1).width = 120;
  help.addRow(["How to fill this template"]).font = { bold: true, size: 13 };
  NOTES[name].forEach((n) => help.addRow([n]));

  const buf = await wb.xlsx.writeBuffer();
  return {
    body: new Uint8Array(buf as ArrayBuffer),
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    filename: `${name}_template.xlsx`,
  };
}
