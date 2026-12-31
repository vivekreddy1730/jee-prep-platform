/**
 * Builds data/timetable_days.csv and data/timetable_slots.csv from the coach's workbook
 * (sheet "57 Days Daily Timetable"). Run once, or again after the workbook changes:
 *
 *   npx tsx scripts/build-timetable-csv.mts "../JEE_2028_Class11_Timetable.xlsx"
 */
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { findHeader, parseTimetable, minutesBetween } from "../src/core/importers/timetable";
import type { ChapterRef } from "../src/core/syllabus/match";

const file = process.argv[2] ?? path.resolve(process.cwd(), "../JEE_2028_Class11_Timetable.xlsx");
const out = path.resolve(process.cwd(), "data");

const chapters = Papa.parse<Record<string, string>>(fs.readFileSync(path.join(out, "chapters.csv"), "utf8"), { header: true, skipEmptyLines: true }).data;
const refs: (ChapterRef & { code: string })[] = chapters.map((c) => ({ id: c.code, code: c.code, name: c.name, subject: c.subject, aliases: c.aliases.split("|").filter(Boolean) }));

const cellText = (v: ExcelJS.CellValue): string => {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object" && "richText" in v) return v.richText.map((t) => t.text).join("");
  if (typeof v === "object" && "result" in v) return String(v.result ?? "");
  return String(v);
};

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(file);
const ws = wb.getWorksheet("57 Days Daily Timetable") ?? wb.worksheets.find((w) => /timetable/i.test(w.name));
if (!ws) throw new Error("Sheet '57 Days Daily Timetable' not found");
const grid: string[][] = [];
ws.eachRow({ includeEmpty: true }, (row, n) => {
  const r: string[] = [];
  row.eachCell({ includeEmpty: true }, (c, col) => (r[col - 1] = cellText(c.value).trim()));
  grid[n - 1] = Array.from(r, (x) => x ?? "");
});
for (let i = 0; i < grid.length; i++) grid[i] ??= [];

const header = findHeader(grid)!;
const hdr = grid[header.row].map((h) => h.toLowerCase());
const dayCol = hdr.findIndex((h) => h.startsWith("day #"));
const weekCol = hdr.findIndex((h) => h.startsWith("week #"));
const { slots, errors } = parseTimetable(grid, refs);
if (errors.length) console.warn(`${errors.length} rows skipped:`, errors.slice(0, 5));

const rows = slots.map((s) => {
  const raw = grid[s.row - 1];
  return {
    day_no: Number((raw[dayCol] ?? "").replace(/\D/g, "")) || "",
    week_no: Number((raw[weekCol] ?? "").replace(/\D/g, "")) || "",
    date: s.date,
    start: s.start,
    end: s.end,
    activity: s.activity,
    subject: s.subject ?? "",
    chapter_code: s.chapterId ?? "",
    topic: s.title,
    details: s.details,
    target: s.target,
    remarks: s.notes,
  };
});
fs.writeFileSync(path.join(out, "timetable_slots.csv"), "﻿" + Papa.unparse(rows));

const COUNTED = new Set(["study", "revision", "test", "buffer"]);
const days = new Map<string, { day_no: number | string; week_no: number | string; date: string; weekday: string; planned_minutes: number; focus: string[] }>();
for (const r of rows) {
  const d = days.get(r.date!) ?? { day_no: r.day_no, week_no: r.week_no, date: r.date!, weekday: new Date(r.date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }), planned_minutes: 0, focus: [] };
  if (COUNTED.has(r.activity)) d.planned_minutes += minutesBetween(r.start, r.end);
  if (r.activity === "study" && d.focus.length < 3) d.focus.push(r.topic.split(":")[0].trim());
  days.set(r.date!, d);
}
fs.writeFileSync(
  path.join(out, "timetable_days.csv"),
  "﻿" +
    Papa.unparse(
      [...days.values()].map((d) => ({
        day_no: d.day_no,
        week_no: d.week_no,
        date: d.date,
        weekday: d.weekday,
        planned_study_hours: Math.round((d.planned_minutes / 60) * 10) / 10,
        focus: [...new Set(d.focus)].join(" · "),
      })),
    ),
);
console.log(`Wrote ${rows.length} slots over ${days.size} days (${rows.filter((r) => r.chapter_code).length} linked to chapters).`);
