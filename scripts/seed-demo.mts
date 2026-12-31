/**
 * Safe fake-data seeder & reset script for a DEDICATED DEMO or LOCAL Supabase project.
 *
 * SAFETY GUARDS:
 *   - Requires DEMO_SEED_CONFIRM=yes (refuses to run otherwise).
 *   - For --reset, refuses to run on non-local hosts unless DEMO_ALLOW_REMOTE_RESET=yes is also set.
 *   - Uses 100% synthetic data ("Alex Demo", original practice questions — NO copyrighted PYQs).
 *   - Never touches AI APIs, emails, or push notifications.
 *
 * Usage (local Supabase):
 *   DEMO_SEED_CONFIRM=yes npm run seed:demo -- --reset
 */
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

if (process.env.DEMO_SEED_CONFIRM !== "yes") {
  console.error("Refusing to run: set DEMO_SEED_CONFIRM=yes to confirm this is a DEMO or LOCAL database.");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!url || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const isLocal = (() => {
  try {
    const h = new URL(url).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
  } catch {
    return false;
  }
})();

const doReset = process.argv.includes("--reset");
if (doReset && !isLocal && process.env.DEMO_ALLOW_REMOTE_RESET !== "yes") {
  console.error("Refusing --reset on a non-local database. Set DEMO_ALLOW_REMOTE_RESET=yes ONLY for a dedicated demo Supabase project.");
  process.exit(1);
}

const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const studentEmail = process.env.SUPABASE_STUDENT_EMAIL || "demo-student@example.local";
const studentPassword = process.env.SUPABASE_STUDENT_PASSWORD || randomBytes(24).toString("base64url");

const QUESTIONS = [
  { subj: "PHY", type: "single", diff: "easy", body: "A car accelerates uniformly from rest at $2\\,\\text{m/s}^2$ for $5\\,\\text{s}$. What is its final speed?", options: [{ key: "A", text: "$5\\,\\text{m/s}$" }, { key: "B", text: "$10\\,\\text{m/s}$" }, { key: "C", text: "$15\\,\\text{m/s}$" }, { key: "D", text: "$20\\,\\text{m/s}$" }], answer: { keys: ["B"] }, sol: "$v = u + at = 0 + 2 \\times 5 = 10\\,\\text{m/s}$." },
  { subj: "PHY", type: "single", diff: "medium", body: "A $2\\,\\text{kg}$ block moves with velocity $3\\,\\text{m/s}$. What is its kinetic energy?", options: [{ key: "A", text: "$3\\,\\text{J}$" }, { key: "B", text: "$6\\,\\text{J}$" }, { key: "C", text: "$9\\,\\text{J}$" }, { key: "D", text: "$18\\,\\text{J}$" }], answer: { keys: ["C"] }, sol: "$KE = \\tfrac{1}{2}mv^2 = \\tfrac{1}{2}(2)(3^2) = 9\\,\\text{J}$." },
  { subj: "PHY", type: "numerical", diff: "easy", body: "What is the equivalent resistance (in $\\Omega$) of two $6\\,\\Omega$ resistors connected in parallel?", options: [], answer: { value: 3 }, sol: "$R = \\frac{6 \\times 6}{6 + 6} = 3\\,\\Omega$." },
  { subj: "CHE", type: "single", diff: "easy", body: "What is the pH of a neutral aqueous solution at $25^\\circ\\text{C}$?", options: [{ key: "A", text: "$5$" }, { key: "B", text: "$6$" }, { key: "C", text: "$7$" }, { key: "D", text: "$14$" }], answer: { keys: ["C"] }, sol: "At $25^\\circ\\text{C}$, $[\\text{H}^+] = 10^{-7}\\,\\text{M}$, so $\\text{pH} = 7$." },
  { subj: "CHE", type: "single", diff: "medium", body: "How many moles are present in $36\\,\\text{g}$ of water ($\\text{H}_2\\text{O}$, molar mass $18\\,\\text{g/mol}$)?", options: [{ key: "A", text: "$1$" }, { key: "B", text: "$2$" }, { key: "C", text: "$3$" }, { key: "D", text: "$4$" }], answer: { keys: ["B"] }, sol: "$n = 36 / 18 = 2\\,\\text{mol}$." },
  { subj: "CHE", type: "numerical", diff: "easy", body: "What is the atomic number of Carbon?", options: [], answer: { value: 6 }, sol: "Carbon has 6 protons, so its atomic number is 6." },
  { subj: "MAT", type: "single", diff: "easy", body: "If $f(x) = 3x - 2$, what is $f(4)$?", options: [{ key: "A", text: "$8$" }, { key: "B", text: "$10$" }, { key: "C", text: "$12$" }, { key: "D", text: "$14$" }], answer: { keys: ["B"] }, sol: "$f(4) = 3(4) - 2 = 10$." },
  { subj: "MAT", type: "single", diff: "medium", body: "What is the derivative of $x^3 + 2x$ with respect to $x$?", options: [{ key: "A", text: "$3x^2 + 2$" }, { key: "B", text: "$x^2 + 2$" }, { key: "C", text: "$3x + 2$" }, { key: "D", text: "$3x^2$" }], answer: { keys: ["A"] }, sol: "$\\frac{d}{dx}(x^3 + 2x) = 3x^2 + 2$." },
  { subj: "MAT", type: "numerical", diff: "easy", body: "Find the positive root of $x^2 - 16 = 0$.", options: [], answer: { value: 4 }, sol: "$x^2 = 16 \\Rightarrow x = 4$ (positive root)." },
];

async function ensureDemoStudent(): Promise<string> {
  const { data: list } = await db.auth.admin.listUsers({ perPage: 200 });
  const existing = list?.users.find((u) => u.email?.toLowerCase() === studentEmail.toLowerCase());
  let uid: string;
  if (existing) {
    uid = existing.id;
    await db.auth.admin.updateUserById(uid, { password: studentPassword, email_confirm: true });
  } else {
    const created = await db.auth.admin.createUser({ email: studentEmail, password: studentPassword, email_confirm: true });
    if (created.error || !created.data.user) throw created.error ?? new Error("Could not create demo student");
    uid = created.data.user.id;
  }
  await db.from("profiles").upsert({ id: uid, role: "student", full_name: "Alex Demo", email: studentEmail, is_active: true });
  return uid;
}

async function resetDemoTables() {
  console.log("Resetting demo rows...");
  const wipe = ["attempt_results", "responses", "violations", "attempt_snapshots", "test_attempts", "quiz_attempts", "quizzes", "mistake_notes", "study_sessions", "daily_activity", "weekly_reports", "notifications", "test_questions", "test_sections", "test_batches", "tests", "question_keys", "questions", "library_items", "resources", "past_results"];
  for (const t of wipe) {
    await db.from(t).delete().neq("id", "00000000-0000-0000-0000-000000000000").then(() => undefined, () => undefined);
  }
  await db.from("daily_activity").delete().gte("day", "2000-01-01");
  await db.from("weekly_reports").delete().gte("week_start", "2000-01-01");
  await db.from("past_results").delete().neq("code", "__none__");
  await db.from("question_keys").delete().neq("question_id", "00000000-0000-0000-0000-000000000000");
  // Clean up any leftover ephemeral demo guest accounts.
  const { data: guests } = await db.from("profiles").select("id").like("email", "guest-%@demo.invalid");
  for (const g of guests ?? []) await db.auth.admin.deleteUser(g.id).catch(() => undefined);
}

async function main() {
  if (doReset) await resetDemoTables();
  const sid = await ensureDemoStudent();

  // Subjects + minimal chapters.
  const subjectIds: Record<string, string> = {};
  for (const [code, name, order] of [["PHY", "Physics", 1], ["CHE", "Chemistry", 2], ["MAT", "Mathematics", 3]] as const) {
    const { data: existing } = await db.from("subjects").select("id").eq("code", code).maybeSingle();
    if (existing) subjectIds[code] = existing.id;
    else {
      const { data } = await db.from("subjects").insert({ code, name, sort_order: order }).select("id").single();
      subjectIds[code] = data!.id;
    }
  }

  const chapterIds: Record<string, string> = {};
  for (const [code, subj, name, status] of [
    ["P01", "PHY", "Kinematics (Demo)", "completed"],
    ["C01", "CHE", "Mole Concept & pH (Demo)", "studied"],
    ["M01", "MAT", "Functions & Calculus (Demo)", "in_progress"],
  ] as const) {
    const { data: ex } = await db.from("chapters").select("id").eq("code", code).maybeSingle();
    let cid = ex?.id;
    if (!cid) {
      const { data } = await db.from("chapters").insert({ code, subject_id: subjectIds[subj], name, class_level: "11", weightage: "High" }).select("id").single();
      cid = data!.id;
    }
    chapterIds[subj] = cid;
    await db.from("chapter_progress").upsert({ student_id: sid, chapter_id: cid, status, needs_revision: status === "studied", note: "Sample demo note." });
  }

  // Batch + membership (required by start_attempt).
  const { data: exBatch } = await db.from("batches").select("id").eq("name", "Demo Batch").maybeSingle();
  const batchId = exBatch?.id ?? (await db.from("batches").insert({ name: "Demo Batch" }).select("id").single()).data!.id;
  await db.from("batch_members").upsert({ batch_id: batchId, user_id: sid, member_role: "student" });

  // Original synthetic questions + keys.
  const qIds: { id: string; subj: string; type: string }[] = [];
  for (const q of QUESTIONS) {
    const { data: row, error } = await db.from("questions").insert({
      subject_id: subjectIds[q.subj],
      chapter_id: chapterIds[q.subj],
      question_type: q.type,
      difficulty: q.diff,
      body: q.body,
      options: q.options,
      status: "published",
      source: "own",
      created_by: sid,
    }).select("id").single();
    if (error || !row) throw error;
    await db.from("question_keys").insert({ question_id: row.id, answer: q.answer, solution: q.sol });
    qIds.push({ id: row.id, subj: q.subj, type: q.type });
  }

  // Live demo test (available right away) with valid markingSchemeSchema v1.
  const now = new Date();
  const schemeSections = ["PHY", "CHE", "MAT"].flatMap((subj) => {
    const label = subj === "PHY" ? "Physics" : subj === "CHE" ? "Chemistry" : "Mathematics";
    return [
      { key: `${subj}-A`, title: `${label} – Section A (MCQ)`, subject: subj, question_type: "single", question_count: 2, attempt_limit: null, marking: { correct: 4, wrong: -1, unattempted: 0 } },
      { key: `${subj}-B`, title: `${label} – Section B (Numerical)`, subject: subj, question_type: "numerical", question_count: 1, attempt_limit: null, marking: { correct: 4, wrong: 0, unattempted: 0 }, numerical: { mode: "exact_or_range", decimals: 2 } },
    ];
  });
  const scheme = { version: 1, name: "Demo Mini-Test", duration_minutes: 30, sections: schemeSections };
  const { data: liveTest, error: tErr } = await db.from("tests").insert({
    code: `DEMO-LIVE-${randomUUID().slice(0, 6)}`,
    title: "Demo Mock Test (Sample Questions)",
    test_kind: "weekly",
    timing_mode: "flexible",
    status: "live",
    starts_at: new Date(now.getTime() - 3600_000).toISOString(),
    // Always open: flexible mode with closes_at = null never expires.
    closes_at: null,
    duration_minutes: 30,
    late_entry_minutes: 0,
    max_violations: 3,
    webcam_checks: false,
    result_release: "immediate",
    marking_scheme: scheme,
    created_by: sid,
  }).select("id").single();
  if (tErr || !liveTest) throw tErr;

  await db.from("test_batches").insert({ test_id: liveTest.id, batch_id: batchId });
  for (const [idx, sDef] of schemeSections.entries()) {
    const { data: sec } = await db.from("test_sections").insert({
      test_id: liveTest.id,
      section_key: sDef.key,
      title: sDef.title,
      subject_id: subjectIds[sDef.subject],
      question_type: sDef.question_type,
      sort_order: idx + 1,
    }).select("id").single();
    const list = qIds.filter((q) => q.subj === sDef.subject && q.type === sDef.question_type);
    for (const [pos, q] of list.entries()) {
      await db.from("test_questions").insert({ test_id: liveTest.id, section_id: sec!.id, question_id: q.id, position: pos + 1 });
    }
  }
  const built = await db.rpc("build_paper", { p_test_id: liveTest.id });
  if (built.error) throw built.error;
  await db.from("tests").update({ paper_json: built.data }).eq("id", liveTest.id);

  // Sample past result & student settings.
  await db.from("past_results").upsert({
    code: "SAMPLE-W1",
    student_id: sid,
    name: "Sample Practice Test 1",
    taken_on: "2026-11-01",
    pattern: "main",
    score: 168,
    max_marks: 300,
    details: { sample: true },
  });
  await db.from("app_settings").upsert({
    key: "student",
    value: { student_name: "Alex Demo", streak_hours_weekday: 4, streak_hours_sunday: 6, jee_main_date: "2028-01-21", jee_advanced_date: "2028-05-21" },
  });
  console.log("Demo seed complete! Live demo test ID:", liveTest.id);
}

main().catch((e) => {
  console.error("seed-demo failed:", e);
  process.exit(1);
});
