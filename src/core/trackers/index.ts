/**
 * Pure tracker logic (Phase 3): syllabus percentages, timetable expansion, adherence + streak,
 * and choosing a slot for a revision suggestion. No I/O.
 */
import { minutesBetween, type Activity } from "../importers/timetable";

// ---------------------------------------------------------------------------- syllabus

export type TopicStatus = "not_started" | "in_progress" | "completed" | "revised";
export const CHECKLIST = ["theory", "concept_problems", "main_pyqs", "adv_pyqs", "error_log"] as const;
export type ChecklistKey = (typeof CHECKLIST)[number];
export const CHECKLIST_LABEL: Record<ChecklistKey, string> = {
  theory: "Theory re-check",
  concept_problems: "Concept problems (15+)",
  main_pyqs: "JEE Main PYQs",
  adv_pyqs: "JEE Advanced PYQs",
  error_log: "Error log cleared",
};

export type Checklist = Record<ChecklistKey, boolean>;
export const EMPTY_CHECKLIST: Checklist = { theory: false, concept_problems: false, main_pyqs: false, adv_pyqs: false, error_log: false };

const TOPIC_CREDIT: Record<TopicStatus, number> = { not_started: 0, in_progress: 0.5, completed: 1, revised: 1 };

/**
 * Chapter progress = topics (completed 1, in progress ½) + the 5 checklist steps, as one percentage.
 * A chapter with no topics is measured by its checklist alone.
 */
export function chapterPercent(topicStatuses: TopicStatus[], checklist: Checklist): number {
  const checks = CHECKLIST.filter((k) => checklist[k]).length;
  const topicUnits = topicStatuses.reduce((s, t) => s + TOPIC_CREDIT[t], 0);
  const total = topicStatuses.length + CHECKLIST.length;
  return Math.round(((topicUnits + checks) / total) * 100);
}

export function isMastered(checklist: Checklist): boolean {
  return CHECKLIST.every((k) => checklist[k]);
}

/** Average of chapter percentages, weighted by planned hours when every chapter has them. */
export function subjectPercent(chapters: { percent: number; plannedHours?: number | null }[]): number {
  if (!chapters.length) return 0;
  const weighted = chapters.every((c) => c.plannedHours && c.plannedHours > 0);
  const w = (c: (typeof chapters)[number]) => (weighted ? (c.plannedHours as number) : 1);
  const totalW = chapters.reduce((s, c) => s + w(c), 0);
  return Math.round(chapters.reduce((s, c) => s + c.percent * w(c), 0) / totalW);
}

// ---------------------------------------------------------------------------- timetable

export interface SlotDef {
  id: string;
  weekday: number | null;
  slotDate: string | null;
  validFrom?: string | null; // from the template, for weekly slots
  validTo?: string | null;
  start: string; // HH:MM
  end: string;
  activity: Activity;
  personal?: boolean;
  /** Dates on which this slot is replaced by something else (e.g. a weekend test from the calendar). */
  hiddenDates?: string[];
  /** Calendar exam shown in the timetable: not logged by hand (submitting the exam is the record). */
  virtual?: boolean;
  [k: string]: unknown;
}

export interface DaySlot<T extends SlotDef = SlotDef> {
  date: string;
  slot: T;
  minutes: number;
}

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(date + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
}

export function weekdayOf(date: string): number {
  return new Date(date + "T00:00:00Z").getUTCDay();
}

export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Expand dated + weekly slots into concrete days, sorted by date then start time. */
export function expandSlots<T extends SlotDef>(slots: T[], from: string, to: string): { date: string; slots: DaySlot<T>[] }[] {
  return dateRange(from, to).map((date) => {
    const wd = weekdayOf(date);
    const day = slots
      .filter(
        (s) =>
          !s.hiddenDates?.includes(date) &&
          (s.slotDate ? s.slotDate === date : s.weekday === wd && (!s.validFrom || date >= s.validFrom) && (!s.validTo || date <= s.validTo)),
      )
      .map((slot) => ({ date, slot, minutes: minutesBetween(slot.start, slot.end) }))
      .sort((a, b) => a.slot.start.localeCompare(b.slot.start));
    return { date, slots: day };
  });
}

/** Activities a student is expected to log (routine, college and breaks are shown but not counted). */
export const TRACKED: Activity[] = ["study", "revision", "test", "buffer"];

export interface LogEntry {
  slotId: string;
  date: string;
  status: "done" | "partial" | "skipped";
  actualMinutes: number | null;
}

export interface AdherenceStats {
  plannedMinutes: number;
  actualMinutes: number;
  percent: number | null; // null when nothing was planned
  loggedSlots: number;
  plannedSlots: number;
  byDay: { date: string; planned: number; actual: number; percent: number | null }[];
  streak: number; // consecutive days up to `today` with ≥ 50% done
}

function creditMinutes(log: LogEntry | undefined, planned: number): number {
  if (!log) return 0;
  if (log.status === "done") return log.actualMinutes ?? planned;
  if (log.status === "partial") return Math.min(planned, log.actualMinutes ?? Math.round(planned / 2));
  return 0;
}

/** Adherence over past days only (days after `today` are ignored; today counts what is logged so far). */
export function adherence(days: { date: string; slots: DaySlot[] }[], logs: LogEntry[], today: string): AdherenceStats {
  const byKey = new Map(logs.map((l) => [`${l.slotId}|${l.date}`, l]));
  const byDay: AdherenceStats["byDay"] = [];
  let planned = 0;
  let actual = 0;
  let loggedSlots = 0;
  let plannedSlots = 0;
  for (const d of days) {
    if (d.date > today) continue;
    let p = 0;
    let a = 0;
    for (const s of d.slots) {
      if (!TRACKED.includes(s.slot.activity) || s.slot.virtual) continue;
      const log = byKey.get(`${s.slot.id}|${d.date}`);
      // Today: only count slots already logged or already finished.
      if (d.date === today && !log) continue;
      p += s.minutes;
      a += creditMinutes(log, s.minutes);
      plannedSlots++;
      if (log) loggedSlots++;
    }
    planned += p;
    actual += a;
    byDay.push({ date: d.date, planned: p, actual: Math.min(a, p || a), percent: p ? Math.round((Math.min(a, p) / p) * 100) : null });
  }
  let streak = 0;
  for (let i = byDay.length - 1; i >= 0; i--) {
    const d = byDay[i];
    if (d.percent === null) {
      if (d.date === today) continue; // nothing due yet today
      continue; // rest day (nothing planned) does not break a streak
    }
    if (d.percent >= 50) streak++;
    else if (d.date === today) continue; // today still in progress
    else break;
  }
  return {
    plannedMinutes: planned,
    actualMinutes: Math.min(actual, planned || actual),
    percent: planned ? Math.round((Math.min(actual, planned) / planned) * 100) : null,
    loggedSlots,
    plannedSlots,
    byDay,
    streak,
  };
}

// ---------------------------------------------------------------------------- revision suggestions

export interface ProposedSlot {
  date: string;
  start: string;
  end: string;
  bufferSlotId: string | null;
}

/**
 * First free buffer or revision slot from tomorrow within `withinDays`, skipping slots already taken by
 * other suggestions. Otherwise: tomorrow at the default time (no clash with existing slots shifted by 30 min steps).
 */
export function proposeRevisionSlot(
  days: { date: string; slots: DaySlot[] }[],
  taken: Set<string>, // "slotId|date" already proposed
  today: string,
  defaults: { start: string; minutes: number } = { start: "18:00", minutes: 45 },
  withinDays = 7,
): ProposedSlot {
  const last = addDays(today, withinDays);
  for (const d of days) {
    if (d.date <= today || d.date > last) continue;
    for (const s of d.slots) {
      if ((s.slot.activity === "buffer" || s.slot.activity === "revision") && !taken.has(`${s.slot.id}|${d.date}`)) {
        return { date: d.date, start: s.slot.start, end: s.slot.end, bufferSlotId: s.slot.id };
      }
    }
  }
  const date = addDays(today, 1);
  const day = days.find((d) => d.date === date);
  let start = defaults.start;
  for (let tries = 0; tries < 12; tries++) {
    const end = plusMinutes(start, defaults.minutes);
    const clash = day?.slots.some((s) => TRACKED.includes(s.slot.activity) && overlaps(start, end, s.slot.start, s.slot.end));
    if (!clash) return { date, start, end, bufferSlotId: null };
    start = plusMinutes(start, 30);
  }
  return { date, start: defaults.start, end: plusMinutes(defaults.start, defaults.minutes), bufferSlotId: null };
}

export function plusMinutes(t: string, m: number): string {
  const [h, mi] = t.split(":").map(Number);
  const total = (h * 60 + mi + m) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function overlaps(aS: string, aE: string, bS: string, bE: string): boolean {
  return aS < bE && bS < aE;
}

/** Hide slots overlapping a window on a given date (calendar tests replace timetable slots). */
export function hideOverlapping<T extends SlotDef>(slots: T[], date: string, start: string, end: string): void {
  const wd = weekdayOf(date);
  for (const s of slots) {
    const applies = s.slotDate ? s.slotDate === date : s.weekday === wd && (!s.validFrom || date >= s.validFrom) && (!s.validTo || date <= s.validTo);
    if (applies && !s.virtual && s.start < end && start < s.end) s.hiddenDates = [...(s.hiddenDates ?? []), date];
  }
}
