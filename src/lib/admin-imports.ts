import "server-only";
/** Admin importers (Phase 3): syllabus, timetable, exam schedule. Each supports a dry run. */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { badRequest, must } from "@/lib/api";
import { audit } from "@/lib/audit";
import { readGrid, readSheet } from "@/lib/sheets";
import { loadChapters } from "@/lib/trackers";
import { ensurePresets } from "@/lib/patterns";
import { fromLocalInput } from "@/lib/format";
import { matchChapter, normalise } from "@/core/syllabus/match";
import { parseSyllabus } from "@/core/importers/syllabus";
import { findHeader, parseTimetable, type ParsedSlot } from "@/core/importers/timetable";
import { parseExamSchedule } from "@/core/importers/exam-schedule";
import { markingSchemeSchema } from "@/core/marking/types";

type RowError = { row: number; column: string; message: string };

// ---------------------------------------------------------------------------- syllabus

export async function importSyllabus(file: File, opts: { dryRun: boolean; sheet?: string | null }, actorId: string) {
  const sheets = await readGrid(file);
  const parsed = sheets.map((s) => ({ name: s.name, ...parseSyllabus(s.grid) }));
  // Prefer the named sheet; else a "chapter … tracker/completion" sheet, then any "chapter" sheet, then
  // "syllabus", then the sheet with the most rows. (Workbooks often also have notes sheets mentioning the syllabus.)
  const rank = (name: string) => (/chapter/i.test(name) && /track|complet|master/i.test(name) ? 4 : /chapter/i.test(name) ? 3 : /^syllabus$|syllabus (master|list)/i.test(name) ? 2 : /syllabus/i.test(name) ? 1 : 0);
  const pick =
    (opts.sheet && parsed.find((p) => p.name === opts.sheet)) ||
    [...parsed].filter((p) => p.rows.length).sort((a, b) => rank(b.name) - rank(a.name) || b.rows.length - a.rows.length)[0] ||
    parsed[0];
  if (!pick || !pick.rows.length) return { sheet: pick?.name ?? null, sheets: parsed.map((p) => p.name), total: 0, chaptersNew: 0, chaptersUpdated: 0, topicsNew: 0, errors: pick?.errors ?? [] };

  const db = supabaseAdmin();
  const { data: subjects } = await db.from("subjects").select("id, code");
  const subjectId = new Map((subjects ?? []).map((s) => [s.code, s.id]));
  const chapters = await loadChapters();
  const { data: topicRows } = await db.from("topics").select("chapter_id, name");
  const topicSet = new Set((topicRows ?? []).map((t) => `${t.chapter_id}|${normalise(t.name)}`));

  let chaptersNew = 0;
  let chaptersUpdated = 0;
  let topicsNew = 0;
  const errors: RowError[] = [...pick.errors];
  const created = new Map<string, string>(); // subject|normalised name → id (for dry-run counting and repeats)
  const touched = new Set<string>();

  for (const r of pick.rows) {
    const sid = subjectId.get(r.subject);
    if (!sid) {
      errors.push({ row: r.row, column: "subject", message: `Subject ${r.subject} is not set up.` });
      continue;
    }
    const exact = chapters.find((c) => c.subject === r.subject && (normalise(c.name) === normalise(r.chapter) || (c.aliases ?? []).some((a) => normalise(a) === normalise(r.chapter))));
    const key = `${r.subject}|${normalise(r.chapter)}`;
    let chapterId = exact?.id ?? created.get(key) ?? null;
    if (!chapterId) {
      chaptersNew++;
      if (opts.dryRun) {
        chapterId = `new:${key}`;
      } else {
        const row = must(
          await db
            .from("chapters")
            .insert({ subject_id: sid, name: r.chapter, class_level: r.classLevel, weightage: r.weightage, priority: r.priority, planned_hours: r.plannedHours, aliases: r.aliases, sort_order: 100 + chaptersNew })
            .select("id")
            .single(),
          "create a chapter",
        ) as { id: string };
        chapterId = row.id;
      }
      created.set(key, chapterId);
    } else if (exact && !touched.has(exact.id)) {
      touched.add(exact.id);
      const patch: Record<string, unknown> = {};
      if (r.classLevel) patch.class_level = r.classLevel;
      if (r.weightage) patch.weightage = r.weightage;
      if (r.priority) patch.priority = r.priority;
      if (r.plannedHours !== null) patch.planned_hours = r.plannedHours;
      if (r.aliases.length) patch.aliases = [...new Set([...(exact.aliases ?? []), ...r.aliases])];
      if (Object.keys(patch).length) {
        chaptersUpdated++;
        if (!opts.dryRun) must(await db.from("chapters").update(patch).eq("id", exact.id), "update a chapter");
      }
    }
    if (r.topic && !topicSet.has(`${chapterId}|${normalise(r.topic)}`)) {
      topicSet.add(`${chapterId}|${normalise(r.topic)}`);
      topicsNew++;
      if (!opts.dryRun && !chapterId.startsWith("new:")) must(await db.from("topics").insert({ chapter_id: chapterId, name: r.topic, sort_order: 100 + topicsNew }), "create a topic");
    }
  }
  if (!opts.dryRun) await audit(actorId, "import_syllabus", "syllabus", null, { file: file.name, sheet: pick.name, chaptersNew, chaptersUpdated, topicsNew });
  return { sheet: pick.name, sheets: parsed.map((p) => p.name), total: pick.rows.length, chaptersNew, chaptersUpdated, topicsNew, errors };
}

// ---------------------------------------------------------------------------- timetable

export interface TimetableImportOptions {
  dryRun: boolean;
  batchId: string;
  name: string;
  validFrom?: string | null;
  validTo?: string | null;
  sheet?: string | null;
  replace?: boolean; // deactivate the batch's other timetables
}

export async function importTimetable(file: File, o: TimetableImportOptions, actorId: string) {
  const db = supabaseAdmin();
  const { data: batch } = await db.from("batches").select("id, name").eq("id", o.batchId).maybeSingle();
  if (!batch) throw badRequest("Choose a batch.");
  const sheets = await readGrid(file);
  const chapters = await loadChapters();
  const candidates = sheets.filter((s) => findHeader(s.grid)).map((s) => ({ name: s.name, ...parseTimetable(s.grid, chapters) }));
  const pick = (o.sheet && candidates.find((c) => c.name === o.sheet)) || [...candidates].sort((a, b) => b.slots.length - a.slots.length)[0];
  if (!pick) throw badRequest("No sheet has a Date (or Weekday) column and a Time Window (or Start and End) column. Download the template to see the layout.");

  const dated = pick.slots.filter((s) => s.date).map((s) => s.date!) as string[];
  const validFrom = o.validFrom || (dated.length ? dated.reduce((a, b) => (a < b ? a : b)) : null);
  const validTo = o.validTo || (dated.length ? dated.reduce((a, b) => (a > b ? a : b)) : null);
  if (!validFrom || !validTo) throw badRequest("Weekly timetables need 'valid from' and 'valid to' dates.");

  const byActivity: Record<string, number> = {};
  for (const s of pick.slots) byActivity[s.activity] = (byActivity[s.activity] ?? 0) + 1;
  const studyRows = pick.slots.filter((s) => s.activity === "study");
  const unmatched = [...new Set(studyRows.filter((s) => !s.chapterId).map((s) => s.title.split(":")[0].trim()))].slice(0, 20);
  const summary = {
    sheet: pick.name,
    sheets: candidates.map((c) => c.name),
    headerRow: pick.headerRow,
    total: pick.slots.length,
    days: new Set(dated).size,
    validFrom,
    validTo,
    byActivity,
    chaptersLinked: new Set(pick.slots.filter((s) => s.chapterId).map((s) => s.chapterId)).size,
    studySlotsWithoutChapter: studyRows.filter((s) => !s.chapterId).length,
    unmatchedHeadings: unmatched,
    errors: pick.errors.slice(0, 200),
    errorCount: pick.errors.length,
    preview: pick.slots.slice(0, 8).map(previewRow),
    created: 0,
    templateId: null as string | null,
  };
  if (o.dryRun) return summary;

  if (o.replace) must(await db.from("timetable_templates").update({ is_active: false }).eq("batch_id", o.batchId), "deactivate old timetables");
  const tpl = must(
    await db.from("timetable_templates").insert({ batch_id: o.batchId, name: o.name || file.name, valid_from: validFrom, valid_to: validTo, created_by: actorId }).select("id").single(),
    "create the timetable",
  ) as { id: string };
  const { data: subjects } = await db.from("subjects").select("id, code");
  const sid = new Map((subjects ?? []).map((s) => [s.code, s.id]));
  const rows = pick.slots.map((s) => ({
    template_id: tpl.id,
    slot_date: s.date,
    weekday: s.date ? null : s.weekday,
    starts_at: s.start,
    ends_at: s.end,
    activity: s.activity,
    subject_id: s.subject ? sid.get(s.subject) ?? null : null,
    chapter_id: s.chapterId,
    title: s.title,
    details: s.details,
    target: s.target,
    notes: s.notes,
  }));
  for (let i = 0; i < rows.length; i += 500) must(await db.from("timetable_slots").insert(rows.slice(i, i + 500)), "save timetable slots");
  await audit(actorId, "import_timetable", "timetable", tpl.id, { file: file.name, batch: batch.name, slots: rows.length });
  return { ...summary, created: rows.length, templateId: tpl.id };
}

function previewRow(s: ParsedSlot) {
  return { date: s.date, weekday: s.weekday, start: s.start, end: s.end, activity: s.activity, subject: s.subject, chapter: s.chapterName, title: s.title.slice(0, 80) };
}

// ---------------------------------------------------------------------------- exam schedule

export async function importExamSchedule(file: File, opts: { dryRun: boolean }, actorId: string) {
  await ensurePresets();
  const db = supabaseAdmin();
  const { rows, errors } = parseExamSchedule(await readSheet(file));
  const [{ data: patterns }, { data: batches }, { data: subjects }, chapters] = await Promise.all([
    db.from("exam_patterns").select("id, name, marking_scheme"),
    db.from("batches").select("id, name"),
    db.from("subjects").select("id, code"),
    loadChapters(),
  ]);
  const errs: RowError[] = [...errors];
  const ready: { row: (typeof rows)[number]; patternId: string; scheme: ReturnType<typeof markingSchemeSchema.parse>; batchId: string; chapterIds: string[] }[] = [];
  for (const r of rows) {
    const p = (patterns ?? []).find((x) => normalise(x.name) === normalise(r.pattern));
    if (!p) {
      errs.push({ row: r.row, column: "pattern", message: `Pattern "${r.pattern}" not found. Available: ${(patterns ?? []).map((x) => x.name).join(" | ")}` });
      continue;
    }
    const b = (batches ?? []).find((x) => normalise(x.name) === normalise(r.batch));
    if (!b) {
      errs.push({ row: r.row, column: "batch", message: `Batch "${r.batch}" not found.` });
      continue;
    }
    const chapterIds: string[] = [];
    for (const c of r.chapters) {
      const m = matchChapter(c, chapters);
      if (m) chapterIds.push(m.id);
      else errs.push({ row: r.row, column: "chapters", message: `Chapter "${c}" not found; the test is still created.` });
    }
    ready.push({ row: r, patternId: p.id, scheme: markingSchemeSchema.parse(p.marking_scheme), batchId: b.id, chapterIds });
  }
  if (opts.dryRun) return { total: rows.length, valid: ready.length, createdTests: 0, errors: errs };

  let created = 0;
  for (const t of ready) {
    const startsAt = fromLocalInput(`${t.row.date}T${t.row.start}`);
    const test = must(
      await db
        .from("tests")
        .insert({
          title: t.row.title,
          test_kind: t.row.kind,
          pattern_id: t.patternId,
          marking_scheme: t.scheme,
          starts_at: startsAt,
          duration_minutes: t.row.durationMinutes,
          late_entry_minutes: 15,
          timing_mode: "fixed",
          result_release: "manual",
          allowed_devices: t.row.kind === "grand" ? "pc_tablet" : "any",
          syllabus_coverage: t.chapterIds,
          status: "draft",
          created_by: actorId,
        })
        .select("id")
        .single(),
      "create a test",
    ) as { id: string };
    must(await db.from("test_batches").insert({ test_id: test.id, batch_id: t.batchId }), "assign the batch");
    must(
      await db.from("test_sections").insert(
        t.scheme.sections.map((s, i) => ({
          test_id: test.id,
          section_key: s.key,
          title: s.title,
          subject_id: (subjects ?? []).find((x) => x.code === s.subject)?.id ?? null,
          question_type: s.question_type,
          sort_order: i + 1,
        })),
      ),
      "create sections",
    );
    created++;
  }
  await audit(actorId, "import_exam_schedule", "test", null, { file: file.name, created });
  return { total: rows.length, valid: ready.length, createdTests: created, errors: errs };
}
