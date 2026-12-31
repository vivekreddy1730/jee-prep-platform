/**
 * Timetable importer (pure). Reads a grid of cells from any sheet and finds the header row itself,
 * so it accepts both the simple template and the institute's "57 Days Daily Timetable" layout:
 *   Day # | Week # | Date | Day of Week | Time Window | Subject | Topic to Cover… | Activity & Problem… | Specific Target | Done | Remarks
 */
import { headingOf, matchChapter, subjectCode, type ChapterRef } from "../syllabus/match";

export const TIMETABLE_COLUMNS = ["date", "weekday", "start", "end", "activity", "subject", "chapter", "topic", "details", "target", "notes"] as const;
export const ACTIVITIES = ["study", "revision", "test", "college", "routine", "break", "buffer"] as const;
export type Activity = (typeof ACTIVITIES)[number];

export interface ParsedSlot {
  row: number;
  date: string | null; // YYYY-MM-DD
  weekday: number | null; // 0 = Sunday
  start: string; // HH:MM
  end: string;
  activity: Activity;
  subject: string | null;
  chapterId: string | null;
  chapterName: string | null;
  title: string;
  details: string;
  target: string;
  notes: string;
}

export interface RowError {
  row: number;
  column: string;
  message: string;
}

type Field = "date" | "weekday" | "window" | "start" | "end" | "activity" | "subject" | "chapter" | "topic" | "details" | "target" | "notes";

function fieldFor(header: string): Field | null {
  const h = header.toLowerCase().replace(/\s+/g, " ").trim();
  if (!h) return null;
  if (h === "date" || h === "slot date" || h === "slot_date") return "date";
  if (["weekday", "day of week", "day of the week", "week day"].includes(h)) return "weekday";
  if (h.startsWith("time window") || h === "time" || h === "slot" || h === "timing") return "window";
  if (["start", "starts at", "start time", "starts_at", "from"].includes(h)) return "start";
  if (["end", "ends at", "end time", "ends_at", "to"].includes(h)) return "end";
  if (h === "activity" || h === "type" || h === "activity type") return "activity";
  if (h.startsWith("activity &") || h.startsWith("activity and") || h === "details" || h === "progression") return "details";
  if (h === "subject") return "subject";
  if (h === "chapter") return "chapter";
  if (h.startsWith("topic") || h === "title" || h === "what to cover") return "topic";
  if (h.includes("target")) return "target";
  if (h.startsWith("remark") || h === "notes" || h === "note") return "notes";
  return null;
}

/** Find the header row in the first 15 rows: the one that maps the most known columns, needing a time and a day. */
export function findHeader(grid: string[][]): { row: number; map: Map<number, Field> } | null {
  let best: { row: number; map: Map<number, Field> } | null = null;
  for (let r = 0; r < Math.min(15, grid.length); r++) {
    const map = new Map<number, Field>();
    grid[r].forEach((cell, c) => {
      const f = fieldFor(cell ?? "");
      if (f && ![...map.values()].includes(f)) map.set(c, f);
    });
    const fields = new Set(map.values());
    const hasTime = fields.has("window") || (fields.has("start") && fields.has("end"));
    const hasDay = fields.has("date") || fields.has("weekday");
    if (hasTime && hasDay && (!best || map.size > best.map.size)) best = { row: r, map };
  }
  return best;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, "0");

export function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); // DD/MM/YYYY (India)
  if (m) return valid(+m[3], +m[2], +m[1]);
  m = s.match(/^(?:[a-z]+,?\s+)?(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*[\s,-]+(\d{4})$/i); // 5 Nov 2026 / Thu 5 November 2026
  if (m && MONTHS[m[2].toLowerCase()]) return valid(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  m = s.match(/^([a-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})$/i); // Nov 5, 2026
  if (m && MONTHS[m[1].toLowerCase()]) return valid(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  return null;
}

function valid(y: number, mo: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

/** "4:15 AM", "16:00", "4 pm", "4.30pm" → "HH:MM" (24 h). */
export function parseTime(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, "");
  const m = s.match(/^(\d{1,2})(?:[:.](\d{2}))?(am|pm)?$/);
  if (!m) return null;
  let h = +m[1];
  const min = m[2] ? +m[2] : 0;
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    if (m[3] === "am" && h === 12) h = 0;
    if (m[3] === "pm" && h !== 12) h += 12;
  } else if (h > 23) return null;
  return `${pad(h)}:${pad(min)}`;
}

export function parseWindow(raw: string): { start: string; end: string } | null {
  const parts = raw.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
  if (parts.length !== 2) return null;
  let start = parseTime(parts[0]);
  const end = parseTime(parts[1]);
  // "9:30 - 11:00 PM": the first time borrows the second's am/pm, unless that would put it after
  // the end ("11:00 - 1:00 PM" stays 11 AM).
  const bare = /^\d{1,2}([:.]\d{2})?$/.test(parts[0].trim());
  const suffix = /pm/i.test(parts[1]) ? "pm" : /am/i.test(parts[1]) ? "am" : "";
  if (bare && suffix && end && Number(parts[0].trim().split(/[:.]/)[0]) <= 12) {
    const borrowed = parseTime(parts[0] + suffix);
    if (borrowed && borrowed <= end) start = borrowed;
  }
  return start && end ? { start, end } : null;
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export function parseWeekday(raw: string): number | null {
  const s = raw.trim().toLowerCase().slice(0, 3);
  const i = WEEKDAYS.indexOf(s);
  if (i >= 0) return i;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : null;
}

/** Decide the slot type from the activity column, or from the subject/topic text when there is none. */
export function activityFor(activityCell: string, subjectCell: string, topic: string): Activity | null {
  const a = activityCell.trim().toLowerCase();
  if (a) {
    if ((ACTIVITIES as readonly string[]).includes(a)) return a as Activity;
    if (a.startsWith("rev")) return "revision";
    if (a.startsWith("test") || a.includes("exam")) return "test";
    if (a.startsWith("coll") || a.includes("school")) return "college";
    if (a.startsWith("break") || a.includes("meal")) return "break";
    if (a.startsWith("buff") || a.includes("catch")) return "buffer";
    if (a.startsWith("stud") || a.includes("class") || a.includes("lecture")) return "study";
    return null;
  }
  const s = subjectCell.trim().toLowerCase();
  const t = topic.toLowerCase();
  if (subjectCode(subjectCell)) return /^(weekly )?revision\b|spaced revision|^r\d/.test(t) ? "revision" : "study";
  if (s.startsWith("revision")) return "revision";
  if (s.startsWith("test")) return "test";
  if (s.startsWith("buffer")) return "buffer";
  if (s.startsWith("college")) return "college";
  if (s.startsWith("break")) return "break";
  if (s === "routine" || s === "") {
    if (t.includes("college") || t.includes("school")) return "college";
    if (/\b(break|breakfast|lunch|dinner|snack|rest|walk|refresh|relax|travel)\b/.test(t)) return "break";
    return "routine";
  }
  return "study";
}

export function minutesBetween(start: string, end: string): number {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  let d = eh * 60 + em - (sh * 60 + sm);
  if (d <= 0) d += 24 * 60; // crosses midnight (e.g. sleep)
  return d;
}

export function parseTimetable(grid: string[][], chapters: ChapterRef[]): { slots: ParsedSlot[]; errors: RowError[]; headerRow: number | null } {
  const header = findHeader(grid);
  if (!header) {
    return { slots: [], errors: [{ row: 1, column: "-", message: "Could not find the header row. It needs a Date (or Weekday) column and a Time Window (or Start and End) column." }], headerRow: null };
  }
  const slots: ParsedSlot[] = [];
  const errors: RowError[] = [];
  const cols = [...header.map.entries()];

  for (let r = header.row + 1; r < grid.length; r++) {
    const rowNo = r + 1;
    const get = (f: Field) => {
      const c = cols.find(([, ff]) => ff === f)?.[0];
      return c === undefined ? "" : String(grid[r][c] ?? "").trim();
    };
    const raw = grid[r].map((c) => String(c ?? "").trim());
    if (raw.every((c) => !c)) continue;
    // Skip repeated section titles / day banners: no time information at all.
    if (!get("window") && !get("start")) continue;

    const err = (column: string, message: string) => errors.push({ row: rowNo, column, message });
    const date = get("date") ? parseDate(get("date")) : null;
    const weekday = !date && get("weekday") ? parseWeekday(get("weekday")) : null;
    if (get("date") && !date) err("date", `Could not read the date "${get("date")}". Use 5 Nov 2026, 2026-11-05 or 05/11/2026.`);
    if (!date && weekday === null) {
      if (!get("date")) err("date", "Needs a date or a weekday.");
      continue;
    }
    const win = get("window") ? parseWindow(get("window")) : (() => {
      const s = parseTime(get("start"));
      const e = parseTime(get("end"));
      return s && e ? { start: s, end: e } : null;
    })();
    if (!win) {
      err(get("window") ? "time window" : "start/end", `Could not read the time "${get("window") || `${get("start")} - ${get("end")}`}". Use 4:15 AM - 5:45 AM or 16:00 - 17:30.`);
      continue;
    }
    const topic = get("topic");
    const activity = activityFor(get("activity"), get("subject"), topic);
    if (!activity) {
      err("activity", `Unknown activity "${get("activity")}". Use: ${ACTIVITIES.join(", ")}.`);
      continue;
    }
    const subject = subjectCode(get("subject"));
    let chapter: ChapterRef | null = null;
    if (get("chapter")) {
      chapter = matchChapter(get("chapter"), chapters, subject);
      if (!chapter) err("chapter", `Chapter "${get("chapter")}" is not in the syllabus. The slot is kept without a chapter.`);
    } else if (subject && topic && (activity === "study" || activity === "revision")) {
      chapter = matchChapter(headingOf(topic), chapters, subject);
    }
    slots.push({
      row: rowNo,
      date,
      weekday,
      start: win.start,
      end: win.end,
      activity,
      subject: subject ?? chapter?.subject ?? null,
      chapterId: chapter?.id ?? null,
      chapterName: chapter?.name ?? null,
      title: topic.slice(0, 500),
      details: get("details").slice(0, 1000),
      target: get("target").slice(0, 300),
      notes: get("notes").slice(0, 1000),
    });
  }
  return { slots, errors, headerRow: header.row + 1 };
}
