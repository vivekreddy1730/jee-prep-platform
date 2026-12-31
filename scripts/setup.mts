/**
 * One-command setup / re-seed (safe to run again):
 *   npm run setup
 *
 *  1. .env.local: adds STUDENT/COACH login hashes and random backing passwords if missing
 *     (student and coach logins default to student_demo / coach_demo with random generated passwords unless provided via env)
 *  2. Supabase: creates the student + coach accounts, removes old demo accounts and demo tests/questions
 *  3. Loads data/: chapters, syllabus status, the 57-day timetable, the weekend test calendar + scope, past results
 *  4. Adds the coach's previous papers / keys / reports from ../Weekly Tests to the Library (if present)
 * Migrations must be applied first: npx supabase db push --db-url "<connection string>"
 */
import fs from "node:fs";
import path from "node:path";
import { randomBytes, scryptSync } from "node:crypto";
import Papa from "papaparse";
import { createClient } from "@supabase/supabase-js";
import { JEE_ADV_PAPER_1, JEE_MAIN_2025 } from "../src/core/marking/presets";

const ROOT = process.cwd();
const ENV = path.join(ROOT, ".env.local");
const DATA = path.join(ROOT, "data");
const SOURCES = path.resolve(ROOT, "..");
const log = (...a: unknown[]) => console.log("•", ...a);

// ---------------------------------------------------------------------------- env
const envText = fs.existsSync(ENV) ? fs.readFileSync(ENV, "utf8") : "";
const env: Record<string, string> = {};
for (const l of envText.split(/\r?\n/)) {
  const i = l.indexOf("=");
  if (i > 0 && !l.startsWith("#")) env[l.slice(0, i).trim()] = l.slice(i + 1).trim();
}
const hash = (pw: string) => {
  const salt = randomBytes(16);
  return `scrypt:${salt.toString("base64")}:${scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 }).toString("base64")}`;
};
const additions: string[] = [];
let printedCoach: string | null = null;
const ensure = (k: string, v: () => string) => {
  if (!env[k]) {
    env[k] = v();
    additions.push(`${k}=${env[k]}`);
  }
};
ensure("STUDENT_LOGIN_ID", () => process.env.STUDENT_LOGIN_ID || "student_demo");
ensure("STUDENT_PASSWORD_HASH", () => hash(process.env.STUDENT_PASSWORD || randomBytes(8).toString("base64url")));
ensure("COACH_LOGIN_ID", () => process.env.COACH_LOGIN_ID || "coach_demo");
ensure("COACH_PASSWORD_HASH", () => {
  printedCoach = process.env.COACH_PASSWORD || `coach-${randomBytes(4).toString("hex")}`;
  return hash(printedCoach);
});
ensure("COACH_NAME", () => "Academic Coordinator");
ensure("SUPABASE_STUDENT_EMAIL", () => "student@example.local");
ensure("SUPABASE_STUDENT_PASSWORD", () => randomBytes(24).toString("base64url"));
ensure("SUPABASE_COACH_EMAIL", () => "coach@example.local");
ensure("SUPABASE_COACH_PASSWORD", () => randomBytes(24).toString("base64url"));
ensure("SESSION_DAYS", () => "90");
if (additions.length) {
  fs.appendFileSync(ENV, `\n# --- added by npm run setup (${new Date().toISOString().slice(0, 10)}) ---\n${additions.join("\n")}\n`);
  log(`added ${additions.length} settings to .env.local`);
}

const url = env.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
const db = createClient(url, key, { auth: { persistSession: false } });
const must = <T>(r: { data: T; error: { message: string } | null }, what: string): T => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};
const csv = (f: string) => Papa.parse<Record<string, string>>(fs.readFileSync(path.join(DATA, f), "utf8").replace(/^﻿/, ""), { header: true, skipEmptyLines: true }).data;

// ---------------------------------------------------------------------------- accounts
async function ensureAccount(email: string, password: string, role: "student" | "admin", name: string): Promise<string> {
  const { data: list } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  let user = list?.users.find((u) => u.email === email);
  if (!user) user = must(await db.auth.admin.createUser({ email, password, email_confirm: true }), `create ${email}`).user!;
  else await db.auth.admin.updateUserById(user.id, { password });
  must(await db.from("profiles").upsert({ id: user.id, role, full_name: name, email, must_change_password: false, is_active: true }, { onConflict: "id" }), `profile ${email}`);
  return user.id;
}

async function main() {
  // Old demo / test accounts from the earlier multi-user build.
  const { data: list } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const keep = new Set([env.SUPABASE_STUDENT_EMAIL, env.SUPABASE_COACH_EMAIL]);
  const old = (list?.users ?? []).filter((u) => u.email && !keep.has(u.email));
  // Tests from the demo era (no calendar code) and everything attached to them.
  const { data: oldTests } = await db.from("tests").select("id").is("code", null);
  if (oldTests?.length) {
    must(await db.from("tests").delete().in("id", oldTests.map((t) => t.id)), "remove demo tests");
    log(`removed ${oldTests.length} demo tests`);
  }
  for (const u of old) await db.auth.admin.deleteUser(u.id);
  if (old.length) log(`removed ${old.length} old demo accounts (${old.map((u) => u.email).join(", ")})`);
  // Demo questions (not used by any calendar test).
  const { data: used } = await db.from("test_questions").select("question_id");
  const usedIds = new Set((used ?? []).map((u) => u.question_id));
  const { data: qs } = await db.from("questions").select("id");
  const demoQ = (qs ?? []).map((q) => q.id).filter((id) => !usedIds.has(id));
  for (let i = 0; i < demoQ.length; i += 200) await db.from("questions").delete().in("id", demoQ.slice(i, i + 200));
  if (demoQ.length) log(`removed ${demoQ.length} demo questions`);
  await db.from("notifications").delete().neq("kind", "__none__");
  await db.from("batches").delete().neq("name", "Home");

  const settings = must(await db.from("app_settings").select("value").eq("key", "student").maybeSingle(), "settings") as { value: Record<string, unknown> } | null;
  const studentName = String(settings?.value?.student_name ?? "Student");
  const studentId = await ensureAccount(env.SUPABASE_STUDENT_EMAIL, env.SUPABASE_STUDENT_PASSWORD, "student", studentName);
  await ensureAccount(env.SUPABASE_COACH_EMAIL, env.SUPABASE_COACH_PASSWORD, "admin", env.COACH_NAME);
  log("student + coach accounts ready");

  let batch = must(await db.from("batches").select("id").eq("name", "Home").maybeSingle(), "batch") as { id: string } | null;
  if (!batch) batch = must(await db.from("batches").insert({ name: "Home", academic_year: "2026-28" }).select("id").single(), "create batch") as { id: string };
  await db.from("batch_members").upsert({ batch_id: batch.id, user_id: studentId, member_role: "student" }, { onConflict: "batch_id,user_id" });

  // ---------------------------------------------------------------- chapters
  const subjects = must(await db.from("subjects").select("id, code"), "subjects") as { id: string; code: string }[];
  const sid = new Map(subjects.map((s) => [s.code, s.id]));
  const chRows = csv("chapters.csv");
  const existing = must(await db.from("chapters").select("id, name, subject_id, code"), "chapters") as { id: string; name: string; subject_id: string; code: string | null }[];
  const codeToId = new Map<string, string>();
  for (const [i, c] of chRows.entries()) {
    const found = existing.find((e) => e.code === c.code) ?? existing.find((e) => e.subject_id === sid.get(c.subject) && e.name === c.name);
    const row = {
      subject_id: sid.get(c.subject),
      name: c.name,
      code: c.code,
      class_level: c.class || "11",
      weightage: c.weightage || null,
      priority: c.priority || null,
      planned_hours: c.planned_hours ? Number(c.planned_hours) : null,
      aliases: c.aliases.split("|").map((a) => a.replace(/^"|"$/g, "")).filter(Boolean),
      sort_order: i + 1,
    };
    const id = found
      ? (must(await db.from("chapters").update(row).eq("id", found.id).select("id").single(), `update ${c.code}`) as { id: string }).id
      : (must(await db.from("chapters").insert(row).select("id").single(), `insert ${c.code}`) as { id: string }).id;
    codeToId.set(c.code, id);
  }
  log(`${codeToId.size} chapters`);

  // ---------------------------------------------------------------- syllabus status (only rows not yet updated by her)
  const progress = csv("syllabus_progress.csv");
  const { data: current } = await db.from("chapter_progress").select("chapter_id, status_updated_at").eq("student_id", studentId);
  const touched = new Set((current ?? []).filter((c) => c.status_updated_at).map((c) => c.chapter_id));
  let seeded = 0;
  for (const p of progress) {
    const chapterId = codeToId.get(p.chapter_code);
    if (!chapterId || touched.has(chapterId)) continue;
    must(await db.from("chapter_progress").upsert({ student_id: studentId, chapter_id: chapterId, status: p.status, needs_revision: p.needs_revision === "true", note: p.note }, { onConflict: "student_id,chapter_id" }), "syllabus status");
    seeded++;
  }
  log(`syllabus status: ${seeded} chapters from data/syllabus_progress.csv (as of ${progress[0]?.as_of}); others "not recorded"`);

  // ---------------------------------------------------------------- timetable
  const slots = csv("timetable_slots.csv");
  const dates = slots.map((s) => s.date).sort();
  await db.from("timetable_templates").delete().eq("batch_id", batch.id).eq("name", "57-day plan (5 Nov – 31 Dec 2026)");
  const tpl = must(await db.from("timetable_templates").insert({ batch_id: batch.id, name: "57-day plan (5 Nov – 31 Dec 2026)", valid_from: dates[0], valid_to: dates[dates.length - 1] }).select("id").single(), "timetable") as { id: string };
  await db.from("timetable_templates").update({ is_active: false }).eq("batch_id", batch.id).neq("id", tpl.id);
  const rows = slots.map((s) => ({
    template_id: tpl.id,
    slot_date: s.date,
    starts_at: s.start,
    ends_at: s.end,
    activity: s.activity,
    subject_id: s.subject ? sid.get(s.subject) ?? null : null,
    chapter_id: s.chapter_code ? codeToId.get(s.chapter_code) ?? null : null,
    title: s.topic,
    details: s.details,
    target: s.target,
    notes: s.remarks,
  }));
  for (let i = 0; i < rows.length; i += 400) must(await db.from("timetable_slots").insert(rows.slice(i, i + 400)), "timetable slots");
  log(`timetable: ${rows.length} slots, ${new Set(dates).size} days`);

  // ---------------------------------------------------------------- weekend test calendar
  const tests = csv("tests.csv");
  const scope = csv("test_scope.csv");
  await db.from("test_scope").delete().neq("weekend", "__none__");
  const scopeRows = scope.flatMap((s) => (s.chapter_code === "*" ? [...codeToId.values()].map((id) => ({ weekend: s.weekend, chapter_id: id, is_new: false })) : codeToId.get(s.chapter_code) ? [{ weekend: s.weekend, chapter_id: codeToId.get(s.chapter_code)!, is_new: s.is_new === "true" }] : []));
  const dedup = new Map(scopeRows.map((r) => [`${r.weekend}|${r.chapter_id}`, r]));
  // A chapter listed as new keeps is_new even if "*" also lists it.
  for (const r of scopeRows) if (r.is_new) dedup.set(`${r.weekend}|${r.chapter_id}`, r);
  must(await db.from("test_scope").insert([...dedup.values()]), "test scope");
  for (const t of tests) {
    const scheme = t.pattern === "advanced" ? JEE_ADV_PAPER_1 : JEE_MAIN_2025;
    const coverage = [...dedup.values()].filter((r) => r.weekend === t.weekend).map((r) => r.chapter_id);
    const startsAt = new Date(`${t.date}T${t.start_time}:00+05:30`).toISOString();
    const row = {
      title: t.name,
      code: t.code,
      weekend: t.weekend,
      level: Number(t.level),
      target_score: Number(t.target_score),
      difficulty_mix: { easy: Number(t.easy_pct), medium: Number(t.medium_pct), hard: Number(t.hard_pct) },
      syllabus_note: t.syllabus,
      test_kind: t.kind === "grand" ? "grand" : "weekly",
      starts_at: startsAt,
      duration_minutes: Number(t.duration_min),
      late_entry_minutes: 30,
      timing_mode: "fixed",
      max_violations: 3,
      allowed_devices: "any",
      webcam_checks: true,
      result_release: "immediate",
      syllabus_coverage: coverage,
      instructions: `${t.syllabus}\nDifficulty level ${t.level} (Easy ${t.easy_pct}% · Medium ${t.medium_pct}% · Hard ${t.hard_pct}%). Target: ${t.target_score} / ${t.max_marks}.`,
    };
    const { data: ex } = await db.from("tests").select("id, status").eq("code", t.code).maybeSingle();
    let testId: string;
    if (ex) {
      // Keep the coach's paper: only refresh calendar fields while it is still a draft.
      testId = ex.id;
      if (ex.status === "draft") must(await db.from("tests").update(row).eq("id", ex.id), `update ${t.code}`);
    } else {
      testId = (must(await db.from("tests").insert({ ...row, marking_scheme: scheme, status: "draft" }).select("id").single(), `insert ${t.code}`) as { id: string }).id;
      must(
        await db.from("test_sections").insert(scheme.sections.map((s, i) => ({ test_id: testId, section_key: s.key, title: s.title, subject_id: sid.get(s.subject), question_type: s.question_type, sort_order: i + 1 }))),
        `sections ${t.code}`,
      );
    }
    await db.from("test_batches").upsert({ test_id: testId, batch_id: batch.id }, { onConflict: "test_id,batch_id" });
  }
  log(`weekend calendar: ${tests.length} tests (paper status: draft until the coach uploads)`);

  // ---------------------------------------------------------------- past results
  const past = JSON.parse(fs.readFileSync(path.join(DATA, "past_results.json"), "utf8")) as { code: string; name: string; date: string; pattern: string; score: number; max_marks: number }[];
  for (const p of past) must(await db.from("past_results").upsert({ code: p.code, name: p.name, taken_on: p.date, pattern: p.pattern, score: p.score, max_marks: p.max_marks, details: p }, { onConflict: "code" }), "past results");
  log(`past results: ${past.map((p) => `${p.name} ${p.score}/${p.max_marks}`).join(", ")}`);

  // ---------------------------------------------------------------- library: previous papers / keys / reports
  const weekly = path.join(SOURCES, "Weekly Tests");
  if (fs.existsSync(weekly)) {
    const files: string[] = [];
    const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.toLowerCase().endsWith(".pdf") && files.push(path.join(d, e.name))));
    walk(weekly);
    const { data: have } = await db.from("library_items").select("title");
    const haveTitles = new Set((have ?? []).map((h) => h.title));
    let added = 0;
    for (const f of files) {
      const base = path.basename(f, ".pdf").replace(/_/g, " ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
      if (haveTitles.has(base)) continue;
      const category = /report/i.test(base) ? "reports" : "papers";
      const storagePath = `${category}/${Date.now()}-${path.basename(f).replace(/[^A-Za-z0-9._-]+/g, "_")}`;
      const up = await db.storage.from("library").upload(storagePath, fs.readFileSync(f), { contentType: "application/pdf" });
      if (up.error) {
        console.warn("  could not upload", f, up.error.message);
        continue;
      }
      must(await db.from("library_items").insert({ category, title: base, description: path.relative(SOURCES, f).replace(/\\/g, "/"), file_path: storagePath, mime_type: "application/pdf", size_bytes: fs.statSync(f).size, first_seen_at: new Date().toISOString() }), "library item");
      added++;
    }
    log(`library: ${added} files added from "Weekly Tests"`);
  }

  console.log("\nDone.");
  console.log(`  Student login: ${env.STUDENT_LOGIN_ID} / ${process.env.STUDENT_PASSWORD ? "(from STUDENT_PASSWORD)" : "(generated — set STUDENT_PASSWORD=… to choose your own)"}`);
  console.log(`  Coach login:   ${env.COACH_LOGIN_ID} / ${printedCoach ?? "(unchanged — set COACH_PASSWORD=… and delete COACH_PASSWORD_HASH from .env.local to change it)"}`);
}

await main();
