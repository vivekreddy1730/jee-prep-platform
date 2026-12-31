import "server-only";
/**
 * Syllabus + timetable tracker service (Phase 3), and the report → tracker link:
 * weak areas from a released report are flagged in the syllabus and offered as revision slots.
 */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ApiError, must, notFound } from "@/lib/api";
import { batchIdsOf } from "@/lib/access";
import { notify } from "@/lib/notify";
import { todayIST } from "@/lib/format";
import { nextRevision, type ActionItem, type LabelledGroup } from "@/core/analytics";
import type { ChapterRef } from "@/core/syllabus/match";
import {
  adherence,
  addDays,
  chapterPercent,
  CHECKLIST,
  EMPTY_CHECKLIST,
  expandSlots,
  isMastered,
  proposeRevisionSlot,
  subjectPercent,
  type AdherenceStats,
  type Checklist,
  type ChecklistKey,
  type LogEntry,
  type SlotDef,
  type TopicStatus,
  hideOverlapping,
  plusMinutes,
} from "@/core/trackers";
import type { Activity } from "@/core/importers/timetable";

// ---------------------------------------------------------------------------- settings

export async function trackerSettings() {
  const { data } = await supabaseAdmin().from("app_settings").select("key, value").in("key", ["revision", "trackers"]);
  const get = (k: string) => ((data ?? []).find((r) => r.key === k)?.value ?? {}) as Record<string, unknown>;
  const rev = get("revision");
  const tr = get("trackers");
  return {
    revisionDays: (rev.days as number[]) ?? [1, 3, 7, 21, 45],
    defaultStart: (rev.default_start as string) ?? "18:00",
    defaultMinutes: Number(rev.default_minutes ?? 45),
    lowSyllabus: Number(tr.low_syllabus_percent ?? 40),
    lowAdherence: Number(tr.low_adherence_percent ?? 50),
    windowDays: Number(tr.adherence_window_days ?? 14),
  };
}

// ---------------------------------------------------------------------------- syllabus master

export async function loadChapters(): Promise<(ChapterRef & { plannedHours: number | null })[]> {
  const { data } = await supabaseAdmin().from("chapters").select("id, name, aliases, planned_hours, subjects!inner(code)");
  return ((data ?? []) as unknown as { id: string; name: string; aliases: string[]; planned_hours: number | null; subjects: { code: string } }[]).map((c) => ({
    id: c.id,
    name: c.name,
    subject: c.subjects.code,
    aliases: c.aliases ?? [],
    plannedHours: c.planned_hours !== null ? Number(c.planned_hours) : null,
  }));
}

// ---------------------------------------------------------------------------- syllabus tracker

export interface TopicNode {
  id: string;
  name: string;
  status: TopicStatus;
  completedOn: string | null;
  nextRevisionOn: string | null;
  revisionCount: number;
  flaggedWeak: boolean;
}
export type ChapterStatus = "not_recorded" | "not_started" | "in_progress" | "studied" | "completed" | "needs_restudy" | "revised";
export const STATUS_PERCENT: Record<ChapterStatus, number> = { not_recorded: 0, not_started: 0, in_progress: 40, studied: 75, completed: 100, needs_restudy: 25, revised: 100 };

export interface ChapterNode {
  id: string;
  code: string | null;
  status: ChapterStatus;
  needsRevision: boolean;
  note: string;
  revisionCount: number;
  name: string;
  weightage: string | null;
  priority: string | null;
  plannedHours: number | null;
  classLevel: string | null;
  topics: TopicNode[];
  checklist: Checklist;
  completedOn: string | null;
  nextRevisionOn: string | null;
  flaggedWeak: boolean;
  mastered: boolean;
  percent: number;
}
export interface SubjectNode {
  id: string;
  code: string;
  name: string;
  percent: number;
  chapters: ChapterNode[];
}
export interface SyllabusTree {
  subjects: SubjectNode[];
  overallPercent: number;
  revisionsDue: { kind: "topic" | "chapter"; id: string; name: string; chapter: string; due: string }[];
  weak: { kind: "topic" | "chapter"; id: string; name: string; chapter: string }[];
}

export async function syllabusTree(studentId: string): Promise<SyllabusTree> {
  const db = supabaseAdmin();
  const [subjects, tp, cp] = await Promise.all([
    db
      .from("subjects")
      .select("id, code, name, sort_order, chapters(id, code, name, weightage, priority, planned_hours, class_level, sort_order, topics(id, name, sort_order))")
      .order("sort_order"),
    db.from("syllabus_progress").select("topic_id, status, completed_on, next_revision_on, revision_count, flagged_weak").eq("student_id", studentId),
    db.from("chapter_progress").select("*").eq("student_id", studentId),
  ]);
  const topicMap = new Map(((tp.data ?? []) as { topic_id: string; status: TopicStatus; completed_on: string | null; next_revision_on: string | null; revision_count: number; flagged_weak: boolean }[]).map((r) => [r.topic_id, r]));
  const chapMap = new Map(((cp.data ?? []) as Record<string, unknown>[]).map((r) => [r.chapter_id as string, r]));
  const today = todayIST();
  const revisionsDue: SyllabusTree["revisionsDue"] = [];
  const weak: SyllabusTree["weak"] = [];

  const tree: SubjectNode[] = ((subjects.data ?? []) as unknown as {
    id: string;
    code: string;
    name: string;
    chapters: { id: string; code: string | null; name: string; weightage: string | null; priority: string | null; planned_hours: number | null; class_level: string | null; sort_order: number; topics: { id: string; name: string; sort_order: number }[] }[];
  }[]).map((s) => {
    const chapters: ChapterNode[] = [...s.chapters]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => {
        const topics: TopicNode[] = [...c.topics]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((t) => {
            const p = topicMap.get(t.id);
            const node: TopicNode = {
              id: t.id,
              name: t.name,
              status: p?.status ?? "not_started",
              completedOn: p?.completed_on ?? null,
              nextRevisionOn: p?.next_revision_on ?? null,
              revisionCount: p?.revision_count ?? 0,
              flaggedWeak: p?.flagged_weak ?? false,
            };
            if (node.nextRevisionOn && node.nextRevisionOn <= today) revisionsDue.push({ kind: "topic", id: t.id, name: t.name, chapter: c.name, due: node.nextRevisionOn });
            if (node.flaggedWeak) weak.push({ kind: "topic", id: t.id, name: t.name, chapter: c.name });
            return node;
          });
        const row = chapMap.get(c.id);
        const checklist: Checklist = { ...EMPTY_CHECKLIST };
        for (const k of CHECKLIST) checklist[k] = !!row?.[k];
        const status = ((row?.status as ChapterStatus) ?? "not_recorded") as ChapterStatus;
        const node: ChapterNode = {
          id: c.id,
          code: c.code,
          status,
          needsRevision: !!row?.needs_revision,
          note: (row?.note as string) ?? "",
          revisionCount: Number(row?.revision_count ?? 0),
          name: c.name,
          weightage: c.weightage,
          priority: c.priority,
          plannedHours: c.planned_hours !== null ? Number(c.planned_hours) : null,
          classLevel: c.class_level,
          topics,
          checklist,
          completedOn: (row?.completed_on as string) ?? null,
          nextRevisionOn: (row?.next_revision_on as string) ?? null,
          flaggedWeak: !!row?.flagged_weak,
          mastered: isMastered(checklist),
          percent: Math.max(STATUS_PERCENT[status], chapterPercent(topics.map((t) => t.status), checklist)),
        };
        if (node.nextRevisionOn && node.nextRevisionOn <= today) revisionsDue.push({ kind: "chapter", id: c.id, name: c.name, chapter: c.name, due: node.nextRevisionOn });
        if (node.flaggedWeak) weak.push({ kind: "chapter", id: c.id, name: c.name, chapter: c.name });
        return node;
      });
    return { id: s.id, code: s.code, name: s.name, chapters, percent: subjectPercent(chapters) };
  });
  const all = tree.flatMap((s) => s.chapters);
  return { subjects: tree, overallPercent: subjectPercent(all), revisionsDue: revisionsDue.sort((a, b) => a.due.localeCompare(b.due)), weak };
}

export async function setTopicStatus(studentId: string, topicId: string, status: TopicStatus) {
  const db = supabaseAdmin();
  const { data: topic } = await db.from("topics").select("id").eq("id", topicId).maybeSingle();
  if (!topic) throw notFound("Topic not found");
  const { data: cur } = await db.from("syllabus_progress").select("*").eq("student_id", studentId).eq("topic_id", topicId).maybeSingle();
  const today = todayIST();
  const s = await trackerSettings();
  const row: Record<string, unknown> = { student_id: studentId, topic_id: topicId, status };
  if (status === "completed") {
    row.completed_on = cur?.completed_on ?? today;
    row.next_revision_on = nextRevision(row.completed_on as string, addDays(today, 1), s.revisionDays);
  } else if (status === "revised") {
    const base = cur?.completed_on ?? today;
    row.completed_on = base;
    row.revision_count = (cur?.revision_count ?? 0) + 1;
    row.next_revision_on = nextRevision(base, addDays(today, 1), s.revisionDays);
    row.flagged_weak = false; // revised after being flagged: clear it
  } else {
    row.completed_on = null;
    row.next_revision_on = null;
  }
  must(await db.from("syllabus_progress").upsert(row, { onConflict: "student_id,topic_id" }), "save topic status");
  return row;
}

export async function setChapterCheck(studentId: string, chapterId: string, changes: Partial<Checklist> & { revised?: boolean; clearWeak?: boolean }) {
  const db = supabaseAdmin();
  const { data: ch } = await db.from("chapters").select("id").eq("id", chapterId).maybeSingle();
  if (!ch) throw notFound("Chapter not found");
  const { data: cur } = await db.from("chapter_progress").select("*").eq("student_id", studentId).eq("chapter_id", chapterId).maybeSingle();
  const next: Checklist = { ...EMPTY_CHECKLIST };
  for (const k of CHECKLIST) next[k] = changes[k] ?? !!cur?.[k];
  const today = todayIST();
  const s = await trackerSettings();
  const row: Record<string, unknown> = { student_id: studentId, chapter_id: chapterId, ...next };
  if (isMastered(next)) {
    row.completed_on = cur?.completed_on ?? today;
    row.next_revision_on = cur?.next_revision_on ?? nextRevision(row.completed_on as string, addDays(today, 1), s.revisionDays);
  } else {
    row.completed_on = null;
    row.next_revision_on = cur?.flagged_weak ? cur.next_revision_on : null;
  }
  if (changes.revised) {
    row.revision_count = (cur?.revision_count ?? 0) + 1;
    row.next_revision_on = nextRevision((row.completed_on as string) ?? today, addDays(today, 1), s.revisionDays);
    row.flagged_weak = false;
  }
  if (changes.clearWeak) row.flagged_weak = false;
  must(await db.from("chapter_progress").upsert(row, { onConflict: "student_id,chapter_id" }), "save chapter progress");
  return row;
}

/** Chapter status as in the coach's syllabus record; completing or revising schedules spaced revision. */
export async function setChapterStatus(studentId: string, chapterId: string, changes: { status?: ChapterStatus; needsRevision?: boolean; note?: string }) {
  const db = supabaseAdmin();
  const { data: ch } = await db.from("chapters").select("id").eq("id", chapterId).maybeSingle();
  if (!ch) throw notFound("Chapter not found");
  const { data: cur } = await db.from("chapter_progress").select("*").eq("student_id", studentId).eq("chapter_id", chapterId).maybeSingle();
  const today = todayIST();
  const s = await trackerSettings();
  const row: Record<string, unknown> = { student_id: studentId, chapter_id: chapterId };
  if (changes.note !== undefined) row.note = changes.note.slice(0, 500);
  if (changes.needsRevision !== undefined) row.needs_revision = changes.needsRevision;
  if (changes.status) {
    row.status = changes.status;
    row.status_updated_at = new Date().toISOString();
    if (changes.status === "completed") {
      row.completed_on = cur?.completed_on ?? today;
      row.next_revision_on = nextRevision(row.completed_on as string, addDays(today, 1), s.revisionDays);
    } else if (changes.status === "revised") {
      row.revision_count = Number(cur?.revision_count ?? 0) + 1;
      row.completed_on = cur?.completed_on ?? today;
      row.next_revision_on = nextRevision(row.completed_on as string, addDays(today, 1), s.revisionDays);
      row.needs_revision = false;
      row.flagged_weak = false;
    } else if (changes.status === "needs_restudy") {
      row.needs_revision = true;
    }
  }
  must(await db.from("chapter_progress").upsert(row, { onConflict: "student_id,chapter_id" }), "save the chapter status");
  return row;
}

// ---------------------------------------------------------------------------- timetable

export interface TimetableSlot extends SlotDef {
  id: string;
  title: string;
  details: string;
  target: string;
  notes: string;
  subject: string | null;
  chapter: string | null;
  chapterId: string | null;
  topicId: string | null;
  templateName: string | null;
}

export interface TimetableDay {
  date: string;
  slots: { slot: TimetableSlot; minutes: number; log: LogEntry & { note?: string } | null }[];
}

const SLOT_SELECT =
  "id, template_id, owner_id, weekday, slot_date, starts_at, ends_at, activity, subject_id, chapter_id, topic_id, title, details, target, notes, subjects(code), chapters(name), timetable_templates(name, valid_from, valid_to)";

type SlotRow = {
  id: string;
  template_id: string | null;
  owner_id: string | null;
  weekday: number | null;
  slot_date: string | null;
  starts_at: string;
  ends_at: string;
  activity: Activity;
  chapter_id: string | null;
  topic_id: string | null;
  title: string;
  details: string;
  target: string;
  notes: string;
  subjects: { code: string } | null;
  chapters: { name: string } | null;
  timetable_templates: { name: string; valid_from: string; valid_to: string } | null;
};

function toSlot(r: SlotRow): TimetableSlot {
  return {
    id: r.id,
    weekday: r.weekday,
    slotDate: r.slot_date,
    validFrom: r.timetable_templates?.valid_from ?? null,
    validTo: r.timetable_templates?.valid_to ?? null,
    start: r.starts_at.slice(0, 5),
    end: r.ends_at.slice(0, 5),
    activity: r.activity,
    personal: !!r.owner_id,
    title: r.title,
    details: r.details,
    target: r.target,
    notes: r.notes,
    subject: r.subjects?.code ?? null,
    chapter: r.chapters?.name ?? null,
    chapterId: r.chapter_id,
    topicId: r.topic_id,
    templateName: r.timetable_templates?.name ?? null,
  };
}

/** All slots that apply to a student between two dates (batch templates + personal slots). */
export async function studentSlots(studentId: string, from: string, to: string): Promise<TimetableSlot[]> {
  const db = supabaseAdmin();
  const batchIds = await batchIdsOf(studentId);
  const out: TimetableSlot[] = [];
  if (batchIds.length) {
    const { data: templates } = await db
      .from("timetable_templates")
      .select("id")
      .in("batch_id", batchIds)
      .eq("is_active", true)
      .lte("valid_from", to)
      .gte("valid_to", from);
    const ids = (templates ?? []).map((t) => t.id);
    if (ids.length) {
      const { data } = await db
        .from("timetable_slots")
        .select(SLOT_SELECT)
        .in("template_id", ids)
        .or(`slot_date.is.null,and(slot_date.gte.${from},slot_date.lte.${to})`)
        .limit(5000);
      out.push(...((data ?? []) as unknown as SlotRow[]).map(toSlot));
    }
  }
  const { data: personal } = await db
    .from("timetable_slots")
    .select(SLOT_SELECT)
    .eq("owner_id", studentId)
    .or(`slot_date.is.null,and(slot_date.gte.${from},slot_date.lte.${to})`);
  out.push(...((personal ?? []) as unknown as SlotRow[]).map(toSlot));
  return withCalendarTests(out, from, to);
}

/**
 * Weekend tests from the calendar replace the timetable slots they overlap (Saturday evening buffer,
 * Sunday test slot) and appear as an "Exam" slot linked to the test.
 */
async function withCalendarTests(slots: TimetableSlot[], from: string, to: string): Promise<TimetableSlot[]> {
  const fromTs = new Date(from + "T00:00:00+05:30").toISOString();
  const toTs = new Date(addDays(to, 1) + "T00:00:00+05:30").toISOString();
  const { data: tests } = await supabaseAdmin()
    .from("tests")
    .select("id, title, code, starts_at, duration_minutes, target_score, syllabus_note, status")
    .not("code", "is", null)
    .gte("starts_at", fromTs)
    .lt("starts_at", toTs);
  for (const t of (tests ?? []) as { id: string; title: string; code: string; starts_at: string; duration_minutes: number; target_score: number | null; syllabus_note: string | null; status: string }[]) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(t.starts_at));
    const g = (k: string) => parts.find((p) => p.type === k)?.value ?? "00";
    const date = `${g("year")}-${g("month")}-${g("day")}`;
    const start = `${g("hour")}:${g("minute")}`;
    const end = plusMinutes(start, t.duration_minutes);
    hideOverlapping(slots, date, start, end);
    slots.push({
      id: `test:${t.id}`,
      weekday: null,
      slotDate: date,
      start,
      end,
      activity: "test",
      virtual: true,
      title: t.title,
      details: t.syllabus_note ?? "",
      target: t.target_score ? `Target ${t.target_score}` : "",
      notes: t.status === "draft" ? "Paper not uploaded yet" : "",
      subject: null,
      chapter: null,
      chapterId: null,
      topicId: null,
      templateName: "Weekend test calendar",
      testId: t.id,
    } as TimetableSlot);
  }
  return slots;
}

async function studentLogs(studentId: string, from: string, to: string): Promise<(LogEntry & { note: string })[]> {
  const { data } = await supabaseAdmin()
    .from("timetable_logs")
    .select("slot_id, log_date, status, actual_minutes, note")
    .eq("student_id", studentId)
    .gte("log_date", from)
    .lte("log_date", to);
  return ((data ?? []) as { slot_id: string; log_date: string; status: LogEntry["status"]; actual_minutes: number | null; note: string }[]).map((l) => ({
    slotId: l.slot_id,
    date: l.log_date,
    status: l.status,
    actualMinutes: l.actual_minutes,
    note: l.note,
  }));
}

export async function timetableFor(studentId: string, from: string, to: string): Promise<{ days: TimetableDay[]; stats: AdherenceStats }> {
  const [slots, logs] = await Promise.all([studentSlots(studentId, from, to), studentLogs(studentId, from, to)]);
  const expanded = expandSlots(slots, from, to);
  const byKey = new Map(logs.map((l) => [`${l.slotId}|${l.date}`, l]));
  const days: TimetableDay[] = expanded.map((d) => ({
    date: d.date,
    slots: d.slots.map((s) => ({ slot: s.slot, minutes: s.minutes, log: byKey.get(`${s.slot.id}|${d.date}`) ?? null })),
  }));
  return { days, stats: adherence(expanded, logs, todayIST()) };
}

export async function adherenceFor(studentId: string, days = 14): Promise<AdherenceStats> {
  const today = todayIST();
  const from = addDays(today, -(days - 1));
  const [slots, logs] = await Promise.all([studentSlots(studentId, from, today), studentLogs(studentId, from, today)]);
  return adherence(expandSlots(slots, from, today), logs, today);
}

export async function logSlot(studentId: string, slotId: string, date: string, status: LogEntry["status"], actualMinutes: number | null, note = "") {
  const today = todayIST();
  if (date > today) throw new ApiError(400, "FUTURE_DATE", "You can only log today or earlier.");
  if (date < addDays(today, -14)) throw new ApiError(400, "TOO_OLD", "You can log up to 14 days back.");
  const slots = await studentSlots(studentId, date, date);
  const day = expandSlots(slots, date, date)[0];
  if (!day.slots.some((s) => s.slot.id === slotId)) throw new ApiError(404, "NOT_FOUND", "This slot is not in your timetable on that day.");
  const row = must(
    await supabaseAdmin()
      .from("timetable_logs")
      .upsert({ slot_id: slotId, student_id: studentId, log_date: date, status, actual_minutes: actualMinutes, note }, { onConflict: "slot_id,student_id,log_date" })
      .select()
      .single(),
    "save the log",
  );
  return row;
}

export async function clearLog(studentId: string, slotId: string, date: string) {
  must(await supabaseAdmin().from("timetable_logs").delete().eq("student_id", studentId).eq("slot_id", slotId).eq("log_date", date), "clear the log");
}

// ---------------------------------------------------------------------------- revision suggestions

export interface Suggestion {
  id: string;
  title: string;
  reason: string;
  chapterId: string | null;
  topicId: string | null;
  attemptId: string | null;
  testTitle: string | null;
  proposed: { date: string; start: string; end: string; buffer: boolean };
  status: string;
}

export async function listSuggestions(studentId: string, status = "pending"): Promise<Suggestion[]> {
  const { data } = await supabaseAdmin()
    .from("revision_suggestions")
    .select("id, title, reason, chapter_id, topic_id, attempt_id, proposed_date, proposed_start, proposed_end, buffer_slot_id, status, test_attempts(tests(title))")
    .eq("student_id", studentId)
    .eq("status", status)
    .order("proposed_date");
  return ((data ?? []) as unknown as {
    id: string;
    title: string;
    reason: string;
    chapter_id: string | null;
    topic_id: string | null;
    attempt_id: string | null;
    proposed_date: string;
    proposed_start: string;
    proposed_end: string;
    buffer_slot_id: string | null;
    status: string;
    test_attempts: { tests: { title: string } | null } | null;
  }[]).map((s) => ({
    id: s.id,
    title: s.title,
    reason: s.reason,
    chapterId: s.chapter_id,
    topicId: s.topic_id,
    attemptId: s.attempt_id,
    testTitle: s.test_attempts?.tests?.title ?? null,
    proposed: { date: s.proposed_date, start: s.proposed_start.slice(0, 5), end: s.proposed_end.slice(0, 5), buffer: !!s.buffer_slot_id },
    status: s.status,
  }));
}

export async function acceptSuggestion(studentId: string, id: string, override?: { date?: string; start?: string; end?: string }) {
  const db = supabaseAdmin();
  const { data: s } = await db.from("revision_suggestions").select("*").eq("id", id).eq("student_id", studentId).maybeSingle();
  if (!s) throw notFound("Suggestion not found");
  if (s.status !== "pending") throw new ApiError(409, "ALREADY_DONE", "This suggestion was already handled.");
  const { data: chapter } = s.chapter_id ? await db.from("chapters").select("subject_id").eq("id", s.chapter_id).maybeSingle() : { data: null };
  const date = override?.date ?? s.proposed_date;
  const slot = must(
    await db
      .from("timetable_slots")
      .insert({
        owner_id: studentId,
        slot_date: date,
        starts_at: override?.start ?? s.proposed_start,
        ends_at: override?.end ?? s.proposed_end,
        activity: "revision",
        subject_id: chapter?.subject_id ?? null,
        chapter_id: s.chapter_id,
        topic_id: s.topic_id,
        title: `Revise: ${s.title}`,
        details: s.reason,
        target: "Re-solve the questions you got wrong, then 10 fresh ones",
      })
      .select("id")
      .single(),
    "add the revision slot",
  ) as { id: string };
  must(await db.from("revision_suggestions").update({ status: "accepted", created_slot_id: slot.id }).eq("id", id), "accept the suggestion");
  if (s.topic_id) await db.from("syllabus_progress").upsert({ student_id: studentId, topic_id: s.topic_id, next_revision_on: date, flagged_weak: true }, { onConflict: "student_id,topic_id" });
  else if (s.chapter_id) await db.from("chapter_progress").upsert({ student_id: studentId, chapter_id: s.chapter_id, next_revision_on: date, flagged_weak: true }, { onConflict: "student_id,chapter_id" });
  return { ok: true, slotId: slot.id };
}

export async function dismissSuggestion(studentId: string, id: string) {
  const rows = must(
    await supabaseAdmin().from("revision_suggestions").update({ status: "dismissed" }).eq("id", id).eq("student_id", studentId).eq("status", "pending").select("id"),
    "dismiss",
  ) as unknown[];
  if (!rows.length) throw notFound("Suggestion not found");
  return { ok: true };
}

/** Remove a personal slot (e.g. an accepted revision the student no longer wants). */
export async function deletePersonalSlot(studentId: string, slotId: string) {
  must(await supabaseAdmin().from("timetable_slots").delete().eq("id", slotId).eq("owner_id", studentId), "remove the slot");
}

// ---------------------------------------------------------------------------- report → trackers

/**
 * Called when a student's result becomes visible. Flags weak topics/chapters in the syllabus tracker
 * (and clears flags for areas that are now strong), then creates up to 4 revision suggestions.
 * Idempotent: running it twice for the same attempt changes nothing.
 */
export async function linkReportToTrackers(attemptId: string): Promise<{ flagged: number; suggested: number }> {
  const db = supabaseAdmin();
  const { data: res } = await db
    .from("attempt_results")
    .select("by_chapter, by_topic, action_plan, test_attempts!inner(student_id, tests!inner(title))")
    .eq("attempt_id", attemptId)
    .maybeSingle();
  if (!res) return { flagged: 0, suggested: 0 };
  const r = res as unknown as { by_chapter: LabelledGroup[]; by_topic: LabelledGroup[]; action_plan: ActionItem[]; test_attempts: { student_id: string; tests: { title: string } } };
  const studentId = r.test_attempts.student_id;

  const weakTopics = (r.by_topic ?? []).filter((t) => t.label === "weak");
  const strongTopics = (r.by_topic ?? []).filter((t) => t.label === "strong");
  const weakChapters = (r.by_chapter ?? []).filter((c) => c.label === "weak");
  const strongChapters = (r.by_chapter ?? []).filter((c) => c.label === "strong");

  if (weakTopics.length)
    await db.from("syllabus_progress").upsert(
      weakTopics.map((t) => ({ student_id: studentId, topic_id: t.key, flagged_weak: true, weak_attempt_id: attemptId })),
      { onConflict: "student_id,topic_id" },
    );
  if (strongTopics.length)
    await db.from("syllabus_progress").update({ flagged_weak: false }).eq("student_id", studentId).in("topic_id", strongTopics.map((t) => t.key));
  if (weakChapters.length)
    await db.from("chapter_progress").upsert(
      weakChapters.map((c) => ({ student_id: studentId, chapter_id: c.key, flagged_weak: true, needs_revision: true, weak_attempt_id: attemptId })),
      { onConflict: "student_id,chapter_id" },
    );
  if (strongChapters.length)
    await db.from("chapter_progress").update({ flagged_weak: false }).eq("student_id", studentId).in("chapter_id", strongChapters.map((c) => c.key));

  // Suggestions for the top action-plan items.
  const plan = (r.action_plan ?? []).slice(0, 4);
  const { data: existing } = await db.from("revision_suggestions").select("topic_id, chapter_id, buffer_slot_id, proposed_date, attempt_id, status").eq("student_id", studentId);
  const already = new Set(((existing ?? []) as { topic_id: string | null; chapter_id: string | null; attempt_id: string | null }[]).filter((e) => e.attempt_id === attemptId).map((e) => e.topic_id ?? e.chapter_id));
  const taken = new Set(
    ((existing ?? []) as { buffer_slot_id: string | null; proposed_date: string; status: string }[]).filter((e) => e.buffer_slot_id && e.status !== "dismissed").map((e) => `${e.buffer_slot_id}|${e.proposed_date}`),
  );
  const s = await trackerSettings();
  const today = todayIST();
  const horizon = addDays(today, 10);
  const days = expandSlots(await studentSlots(studentId, today, horizon), today, horizon);
  let suggested = 0;
  for (const item of plan) {
    const key = item.topicId ?? item.chapterId;
    if (!key || already.has(key)) continue;
    const p = proposeRevisionSlot(days, taken, today, { start: s.defaultStart, minutes: s.defaultMinutes });
    if (p.bufferSlotId) taken.add(`${p.bufferSlotId}|${p.date}`);
    const { error } = await db.from("revision_suggestions").insert({
      student_id: studentId,
      chapter_id: item.chapterId,
      topic_id: item.topicId,
      attempt_id: attemptId,
      title: item.title,
      reason: `${r.test_attempts.tests.title}: ${item.reason}`,
      proposed_date: p.date,
      proposed_start: p.start,
      proposed_end: p.end,
      buffer_slot_id: p.bufferSlotId,
    });
    if (!error) suggested++;
    else if (error.code !== "23505") console.error("suggestion insert", error);
  }
  if (suggested) {
    await notify([studentId], {
      kind: "revision_suggestion",
      title: `${suggested} revision slot${suggested === 1 ? "" : "s"} suggested`,
      body: `Based on ${r.test_attempts.tests.title}. Accept the ones you want in your timetable.`,
      link: "/timetable#suggestions",
      dedupeKey: `suggest:${attemptId}`,
    });
  }
  return { flagged: weakTopics.length + weakChapters.length, suggested };
}

// ---------------------------------------------------------------------------- summaries for faculty / parents

export async function syllabusPercentOf(studentId: string): Promise<number> {
  return (await syllabusTree(studentId)).overallPercent;
}
