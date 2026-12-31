/**
 * Negative RLS & RBAC proof suite for Phase 1 multi-user isolation.
 *
 * SAFETY GUARD: Only runs when TEST_SUPABASE_URL points to a local database
 * (localhost / 127.0.0.1 / ::1). Never runs against hosted/production Supabase.
 */
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertLocalSupabaseUrl } from "../helpers/assert-local-supabase";

const url = process.env.TEST_SUPABASE_URL ?? "";
const anonKey = process.env.TEST_SUPABASE_ANON_KEY ?? "";
const serviceKey = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ?? "";
const jwtSecret = process.env.TEST_SUPABASE_JWT_SECRET ?? "";

const isLocal = assertLocalSupabaseUrl(url);

function signJwt(userId: string, email: string): string {
  const b64 = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: userId,
    email,
    role: "authenticated",
    aud: "authenticated",
    iat: now,
    exp: now + 3600,
  })}`;
  return `${body}.${createHmac("sha256", jwtSecret).update(body).digest("base64url")}`;
}

const canRun = Boolean(isLocal && anonKey && serviceKey && jwtSecret);

describe.skipIf(!canRun)("Phase 1 multi-user RLS & RBAC isolation (local PostgreSQL)", () => {
  let adminDb: SupabaseClient;
  let anonDb: SupabaseClient;
  let studentADb: SupabaseClient;
  let studentBDb: SupabaseClient;
  let teacherADb: SupabaseClient;
  let adminUserDb: SupabaseClient;

  const ids = {
    studentA: "",
    studentB: "",
    teacherA: "",
    adminUser: "",
    batchA: "",
    batchB: "",
    libAll: "",
    libA: "",
    libB: "",
    resB: "",
    studyB: "",
    quizB: "",
  };
  const tag = randomUUID().slice(0, 8);
  const today = "2026-12-31";
  const week = "2026-12-28";

  async function makeUser(label: string, role: "student" | "faculty" | "admin"): Promise<{ id: string; client: SupabaseClient }> {
    const email = `${label}-${tag}@example.local`;
    const created = await adminDb.auth.admin.createUser({ email, password: `Pw-${randomUUID()}!`, email_confirm: true });
    if (created.error || !created.data.user) throw created.error;
    const id = created.data.user.id;
    const { error } = await adminDb.from("profiles").upsert({ id, role, full_name: label, email, is_active: true });
    if (error) throw error;
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${signJwt(id, email)}` } },
    });
    return { id, client };
  }

  beforeAll(async () => {
    adminDb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    anonDb = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

    const sA = await makeUser("student-a", "student");
    const sB = await makeUser("student-b", "student");
    const tA = await makeUser("teacher-a", "faculty");
    const adm = await makeUser("admin", "admin");
    ids.studentA = sA.id;
    ids.studentB = sB.id;
    ids.teacherA = tA.id;
    ids.adminUser = adm.id;
    studentADb = sA.client;
    studentBDb = sB.client;
    teacherADb = tA.client;
    adminUserDb = adm.client;

    const { data: bA } = await adminDb.from("batches").insert({ name: `RLS-A-${tag}` }).select("id").single();
    const { data: bB } = await adminDb.from("batches").insert({ name: `RLS-B-${tag}` }).select("id").single();
    ids.batchA = bA!.id;
    ids.batchB = bB!.id;
    await adminDb.from("batch_members").insert([
      { batch_id: ids.batchA, user_id: ids.studentA, member_role: "student" },
      { batch_id: ids.batchA, user_id: ids.teacherA, member_role: "faculty" },
      { batch_id: ids.batchB, user_id: ids.studentB, member_role: "student" },
    ]);

    // Seed personal rows for Student A & Student B.
    await adminDb.from("daily_activity").insert([
      { student_id: ids.studentA, day: today, active_seconds: 100, logins: 1 },
      { student_id: ids.studentB, day: today, active_seconds: 200, logins: 2 },
    ]);
    await adminDb.from("weekly_reports").insert([
      { student_id: ids.studentA, week_start: week, content: { student: "A" }, source: "rules" },
      { student_id: ids.studentB, week_start: week, content: { student: "B" }, source: "rules" },
    ]);
    const { data: sRowB } = await adminDb
      .from("study_sessions")
      .insert({ student_id: ids.studentB, started_at: new Date().toISOString(), minutes: 45, source: "timer" })
      .select("id")
      .single();
    ids.studyB = sRowB!.id;

    await adminDb.from("past_results").insert([
      { code: `PR-A-${tag}`, student_id: ids.studentA, name: "A", taken_on: today, pattern: "main", score: 120, max_marks: 300 },
      { code: `PR-B-${tag}`, student_id: ids.studentB, name: "B", taken_on: today, pattern: "main", score: 210, max_marks: 300 },
    ]);

    const { data: qB } = await adminDb
      .from("quizzes")
      .insert({ student_id: ids.studentB, kind: "topic", title: "B Secret Quiz", source: "bank", questions: [] })
      .select("id")
      .single();
    ids.quizB = qB!.id;

    // Library & resource visibility: public ('all'), Batch A, Batch B.
    const { data: lAll } = await adminDb.from("library_items").insert({ category: "notes", title: `All-${tag}`, url: "https://example.org/all", visibility: "all" }).select("id").single();
    const { data: lA } = await adminDb.from("library_items").insert({ category: "notes", title: `A-${tag}`, url: "https://example.org/a", visibility: "batch", batch_id: ids.batchA }).select("id").single();
    const { data: lB } = await adminDb.from("library_items").insert({ category: "notes", title: `B-${tag}`, url: "https://example.org/b", visibility: "batch", batch_id: ids.batchB }).select("id").single();
    const { data: rB } = await adminDb.from("resources").insert({ title: `RB-${tag}`, url: "https://example.org/rb", visibility: "batch", batch_id: ids.batchB }).select("id").single();
    ids.libAll = lAll!.id;
    ids.libA = lA!.id;
    ids.libB = lB!.id;
    ids.resB = rB!.id;
  });

  afterAll(async () => {
    if (!canRun) return;
    await adminDb.from("library_items").delete().in("id", [ids.libAll, ids.libA, ids.libB].filter(Boolean));
    if (ids.resB) await adminDb.from("resources").delete().eq("id", ids.resB);
    await adminDb.from("past_results").delete().in("code", [`PR-A-${tag}`, `PR-B-${tag}`]);
    await adminDb.from("batches").delete().in("id", [ids.batchA, ids.batchB].filter(Boolean));
    for (const uid of [ids.studentA, ids.studentB, ids.teacherA, ids.adminUser]) {
      if (uid) {
        await adminDb.from("profiles").delete().eq("id", uid);
        await adminDb.auth.admin.deleteUser(uid);
      }
    }
  });

  it("Student A sees own rows and CANNOT read Student B's personal rows", async () => {
    const act = await studentADb.from("daily_activity").select("student_id");
    expect(act.data?.every((r) => r.student_id === ids.studentA)).toBe(true);
    expect(act.data?.some((r) => r.student_id === ids.studentB)).toBe(false);

    const wk = await studentADb.from("weekly_reports").select("student_id");
    expect(wk.data?.every((r) => r.student_id === ids.studentA)).toBe(true);

    const st = await studentADb.from("study_sessions").select("id").eq("id", ids.studyB);
    expect(st.data).toEqual([]);

    const pr = await studentADb.from("past_results").select("student_id").eq("student_id", ids.studentB);
    expect(pr.data).toEqual([]);

    const prof = await studentADb.from("profiles").select("id").eq("id", ids.studentB);
    expect(prof.data).toEqual([]);
  });

  it("Student A CANNOT read Batch B library items or resources, CAN read 'all' and Batch A", async () => {
    const lib = await studentADb.from("library_items").select("id").in("id", [ids.libAll, ids.libA, ids.libB]);
    const libIds = (lib.data ?? []).map((r) => r.id);
    expect(libIds).toContain(ids.libAll);
    expect(libIds).toContain(ids.libA);
    expect(libIds).not.toContain(ids.libB);

    const res = await studentADb.from("resources").select("id").eq("id", ids.resB);
    expect(res.data).toEqual([]);
  });

  it("Student A CANNOT read quizzes directly (answers remain server-only)", async () => {
    const q = await studentADb.from("quizzes").select("id").eq("id", ids.quizB);
    expect(q.data).toEqual([]);
  });

  it("Student A CANNOT escalate role to admin or write directly", async () => {
    const esc = await studentADb.from("profiles").update({ role: "admin" }).eq("id", ids.studentA).select("role");
    expect(esc.error !== null || (esc.data ?? []).length === 0).toBe(true);
    const { data: real } = await adminDb.from("profiles").select("role").eq("id", ids.studentA).single();
    expect(real?.role).toBe("student");
  });

  it("Teacher A can read Student A (Batch A) but CANNOT read Student B (Batch B)", async () => {
    const profA = await teacherADb.from("profiles").select("id").eq("id", ids.studentA);
    expect(profA.data?.length).toBe(1);
    const profB = await teacherADb.from("profiles").select("id").eq("id", ids.studentB);
    expect(profB.data).toEqual([]);

    const actA = await teacherADb.from("daily_activity").select("student_id").eq("student_id", ids.studentA);
    expect(actA.data?.length).toBe(1);
    const actB = await teacherADb.from("daily_activity").select("student_id").eq("student_id", ids.studentB);
    expect(actB.data).toEqual([]);
  });

  it("Admin can read both Student A and Student B", async () => {
    const profs = await adminUserDb.from("profiles").select("id").in("id", [ids.studentA, ids.studentB]);
    expect(profs.data?.length).toBe(2);
  });

  it("Anonymous (anon) CANNOT read any student personal rows", async () => {
    for (const table of ["daily_activity", "weekly_reports", "study_sessions", "past_results", "profiles", "quizzes"]) {
      const r = await anonDb.from(table).select("*").limit(5);
      expect(r.error !== null || (r.data ?? []).length === 0, `${table} must deny anon`).toBe(true);
    }
  });
});
