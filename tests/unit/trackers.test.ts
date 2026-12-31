import { describe, expect, it } from "vitest";
import { headingOf, matchChapter, subjectCode, type ChapterRef } from "../../src/core/syllabus/match";
import { activityFor, findHeader, parseDate, parseTime, parseTimetable, parseWindow } from "../../src/core/importers/timetable";
import { parseSyllabus } from "../../src/core/importers/syllabus";
import { parseExamSchedule } from "../../src/core/importers/exam-schedule";
import { adherence, chapterPercent, EMPTY_CHECKLIST, expandSlots, proposeRevisionSlot, subjectPercent, type SlotDef } from "../../src/core/trackers";

const CH: ChapterRef[] = [
  { id: "wpe", name: "Work, Power and Energy", subject: "PHY", aliases: ["WPE"] },
  { id: "rot", name: "System of Particles & Rotational Motion", subject: "PHY", aliases: ["Rotational Motion"] },
  { id: "thp", name: "Thermodynamics & KTG", subject: "PHY", aliases: ["Thermodynamics", "KTG"] },
  { id: "thc", name: "Chemical Thermodynamics & Thermochemistry", subject: "CHE", aliases: ["Thermodynamics", "Thermochemistry"] },
  { id: "atom", name: "Structure of Atom (Quantum Mechanical)", subject: "CHE", aliases: ["Structure of Atom"] },
  { id: "trig", name: "Trigonometric Functions & Equations", subject: "MAT", aliases: ["Trigonometry"] },
  { id: "fn", name: "Functions (Injectivity, Surjectivity, Inverse)", subject: "MAT", aliases: ["Relations and Functions"] },
];

describe("chapter matching", () => {
  it("matches names, aliases and headings within the subject", () => {
    expect(matchChapter("Work, Power and Energy", CH, "PHY")?.id).toBe("wpe");
    expect(matchChapter("WPE", CH)?.id).toBe("wpe");
    expect(matchChapter("Rotational Motion", CH, "PHY")?.id).toBe("rot");
    expect(matchChapter("Structure of Atom", CH, "CHE")?.id).toBe("atom");
    expect(matchChapter("Trigonometry", CH, "MAT")?.id).toBe("trig");
    expect(matchChapter("Relations and Functions", CH, "MAT")?.id).toBe("fn");
    expect(matchChapter("Thermodynamics", CH, "CHE")?.id).toBe("thc");
    expect(matchChapter("Thermodynamics", CH, "PHY")?.id).toBe("thp");
  });
  it("refuses weak matches", () => {
    expect(matchChapter("Breakfast and college preparation", CH)).toBeNull();
    expect(matchChapter("Weekly Revision", CH, "PHY")).toBeNull();
  });
  it("reads headings and subject names", () => {
    expect(headingOf("Work, Power and Energy: Collisions in 1D")).toBe("Work, Power and Energy");
    expect(subjectCode("Mathematics")).toBe("MAT");
    expect(subjectCode("Routine")).toBeNull();
  });
});

describe("timetable parsing", () => {
  it("reads dates, times and windows", () => {
    expect(parseDate("5 Nov 2026")).toBe("2026-11-05");
    expect(parseDate("2026-11-05")).toBe("2026-11-05");
    expect(parseDate("05/11/2026")).toBe("2026-11-05");
    expect(parseDate("31 Feb 2026")).toBeNull();
    expect(parseTime("4:15 AM")).toBe("04:15");
    expect(parseTime("12:00 PM")).toBe("12:00");
    expect(parseTime("12:30 am")).toBe("00:30");
    expect(parseTime("16:00")).toBe("16:00");
    expect(parseWindow("4:00 AM - 4:15 AM")).toEqual({ start: "04:00", end: "04:15" });
    expect(parseWindow("9:30 - 11:00 PM")).toEqual({ start: "21:30", end: "23:00" });
    expect(parseWindow("10:00 AM – 1:00 PM")).toEqual({ start: "10:00", end: "13:00" });
  });

  it("decides activities from the subject column like the institute sheet", () => {
    expect(activityFor("", "Physics", "Work, Power and Energy: Work done")).toBe("study");
    expect(activityFor("", "Physics", "Weekly Revision: Physics - Units")).toBe("revision");
    expect(activityFor("", "Routine", "Breakfast and college preparation")).toBe("college");
    expect(activityFor("", "Routine", "Break")).toBe("break");
    expect(activityFor("", "Routine", "Wake up, freshen up")).toBe("routine");
    expect(activityFor("", "Test", "Weekly Test 1")).toBe("test");
    expect(activityFor("", "Buffer", "Weekly Buffer / Catch-up Block")).toBe("buffer");
    expect(activityFor("revision", "", "")).toBe("revision");
    expect(activityFor("nonsense", "", "")).toBeNull();
  });

  it("parses the institute's 57-day layout with a title block above the header", () => {
    const grid = [
      ["JEE 2028 CLASS 11 COMPLETE 57-DAY DAILY TIMETABLE"],
      ["Chronological Operational Plan"],
      [],
      ["Day #", "Week #", "Date", "Day of Week", "Time Window", "Subject", "Topic to Cover & Micro-Syllabus", "Activity & Problem Progression", "Specific Target", "Done (Y/N)", "Remarks / Operational Notes"],
      ["Day 1", "Week 1", "5 Nov 2026", "Thursday", "4:00 AM - 4:15 AM", "Routine", "Wake up, freshen up", "Hydration", "Ready by 4:15 AM", "[  ]", "Day 1 baseline"],
      ["Day 1", "Week 1", "5 Nov 2026", "Thursday", "4:15 AM - 5:45 AM", "Physics", "Work, Power and Energy: Work done by constant & variable forces", "Concept derivation + 12 problems", "12 problems solved", "[  ]", ""],
      ["Day 1", "Week 1", "5 Nov 2026", "Thursday", "6:00 AM - 7:00 AM", "Chemistry", "Structure of Atom: Dual nature of matter", "8 numericals", "8 numericals complete", "[  ]", ""],
      ["Day 1", "Week 1", "5 Nov 2026", "Thursday", "7:00 AM - 8:30 AM", "Routine", "Breakfast and college preparation", "", "", "[  ]", ""],
      ["Day 2", "Week 1", "6 Nov 2026", "Friday", "bad time", "Physics", "x", "", "", "", ""],
    ];
    expect(findHeader(grid)?.row).toBe(3);
    const { slots, errors, headerRow } = parseTimetable(grid, CH);
    expect(headerRow).toBe(4);
    expect(slots).toHaveLength(4);
    expect(slots[1]).toMatchObject({ date: "2026-11-05", start: "04:15", end: "05:45", activity: "study", subject: "PHY", chapterId: "wpe", target: "12 problems solved" });
    expect(slots[2].chapterId).toBe("atom");
    expect(slots[3].activity).toBe("college");
    expect(errors).toHaveLength(1);
    expect(errors[0].row).toBe(9);
  });

  it("parses the simple weekly template", () => {
    const grid = [
      ["date", "weekday", "start", "end", "activity", "subject", "chapter", "topic"],
      ["", "Sunday", "9:00 AM", "12:00 PM", "test", "", "", "Weekly test"],
      ["", "Mon", "16:00", "17:30", "study", "MAT", "Trigonometry", "Compound angles"],
    ];
    const { slots, errors } = parseTimetable(grid, CH);
    expect(errors).toEqual([]);
    expect(slots[0]).toMatchObject({ weekday: 0, date: null, activity: "test" });
    expect(slots[1]).toMatchObject({ weekday: 1, chapterId: "trig", start: "16:00" });
  });
});

describe("syllabus and exam schedule parsing", () => {
  it("accepts the Chapter Completion Tracker sheet", () => {
    const grid = [
      ["CLASS 11 CHAPTER COMPLETION & MASTERY TRACKER"],
      [],
      [],
      ["Subject", "Chapter Name", "Theory Re-check", "Mastery Status"],
      ["Physics", "Units, Dimensions & Measurements", "[  ] Done", "Pending"],
      ["Mathematics", "Parabola", "", ""],
      ["Biology", "Cells", "", ""],
    ];
    const { rows, errors } = parseSyllabus(grid);
    expect(rows.map((r) => [r.subject, r.chapter])).toEqual([
      ["PHY", "Units, Dimensions & Measurements"],
      ["MAT", "Parabola"],
    ]);
    expect(errors).toHaveLength(1);
  });
  it("reads weightage, priority, hours and aliases", () => {
    const { rows } = parseSyllabus([
      ["subject", "chapter", "topic", "class", "weightage", "priority", "planned_hours", "aliases"],
      ["PHY", "Work, Power and Energy", "Collisions", "11", "Highest (8%)", "Must", "18.0 h", "WPE; Work Energy"],
    ]);
    expect(rows[0]).toMatchObject({ topic: "Collisions", classLevel: "11", weightage: "High", priority: "Must", plannedHours: 18, aliases: ["WPE", "Work Energy"] });
  });
  it("validates exam schedule rows", () => {
    const { rows, errors } = parseExamSchedule([
      { title: "Weekly Test 5", kind: "weekly", date: "6 Dec 2026", start: "9:00 AM", duration_minutes: "180", pattern: "JEE Main (NTA 2025)", batch: "A", chapters: "Fluids; Complex Numbers" },
      { title: "Bad", kind: "monthly", date: "6 Dec 2026", start: "9", duration_minutes: "180", pattern: "x", batch: "A", chapters: "" },
    ]);
    expect(rows[0]).toMatchObject({ date: "2026-12-06", start: "09:00", durationMinutes: 180, chapters: ["Fluids", "Complex Numbers"] });
    expect(errors[0]).toMatchObject({ row: 3, column: "kind" });
  });
});

describe("tracker maths", () => {
  it("combines topics and the 5-step checklist into one chapter percentage", () => {
    expect(chapterPercent([], EMPTY_CHECKLIST)).toBe(0);
    expect(chapterPercent([], { ...EMPTY_CHECKLIST, theory: true, concept_problems: true })).toBe(40);
    expect(chapterPercent(["completed", "in_progress", "not_started"], { ...EMPTY_CHECKLIST, theory: true })).toBe(Math.round((1.5 + 1) / 8 * 100));
    expect(subjectPercent([{ percent: 100, plannedHours: 30 }, { percent: 0, plannedHours: 10 }])).toBe(75);
    expect(subjectPercent([{ percent: 100 }, { percent: 0, plannedHours: 10 }])).toBe(50);
  });

  const slots: SlotDef[] = [
    { id: "a", weekday: null, slotDate: "2026-11-05", start: "04:15", end: "05:45", activity: "study" },
    { id: "b", weekday: null, slotDate: "2026-11-05", start: "08:30", end: "15:30", activity: "college" },
    { id: "c", weekday: 5, slotDate: null, validFrom: "2026-11-01", validTo: "2026-11-30", start: "18:00", end: "19:00", activity: "revision" }, // Fridays
    { id: "d", weekday: null, slotDate: "2026-11-07", start: "18:00", end: "19:00", activity: "buffer" },
  ];

  it("expands dated and weekly slots", () => {
    const days = expandSlots(slots, "2026-11-05", "2026-11-07");
    expect(days.map((d) => d.slots.map((s) => s.slot.id))).toEqual([["a", "b"], ["c"], ["d"]]);
  });

  it("computes adherence and a streak, ignoring college and future days", () => {
    const days = expandSlots(slots, "2026-11-05", "2026-11-07");
    const st = adherence(
      days,
      [
        { slotId: "a", date: "2026-11-05", status: "done", actualMinutes: null },
        { slotId: "c", date: "2026-11-06", status: "partial", actualMinutes: 20 },
      ],
      "2026-11-06",
    );
    expect(st.plannedMinutes).toBe(150);
    expect(st.actualMinutes).toBe(110);
    expect(st.percent).toBe(73);
    expect(st.byDay.map((d) => d.percent)).toEqual([100, 33]);
    expect(st.streak).toBe(1); // today (33%) is still in progress, yesterday was a full day
  });

  it("proposes the first free buffer/revision slot, else a default time tomorrow without clashes", () => {
    const days = expandSlots(slots, "2026-11-05", "2026-11-12");
    expect(proposeRevisionSlot(days, new Set(), "2026-11-05")).toEqual({ date: "2026-11-06", start: "18:00", end: "19:00", bufferSlotId: "c" });
    expect(proposeRevisionSlot(days, new Set(["c|2026-11-06"]), "2026-11-05").bufferSlotId).toBe("d");
    const none = expandSlots([{ id: "s", weekday: null, slotDate: "2026-11-06", start: "18:00", end: "19:30", activity: "study" }], "2026-11-05", "2026-11-12");
    expect(proposeRevisionSlot(none, new Set(), "2026-11-05")).toEqual({ date: "2026-11-06", start: "19:30", end: "20:15", bufferSlotId: null });
  });
});
