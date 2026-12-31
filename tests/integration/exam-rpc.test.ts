/**
 * PostgreSQL RPC concurrency & security integration tests.
 *
 * SAFETY GUARD: These tests write temporary rows and ONLY run when TEST_SUPABASE_URL
 * explicitly points to a local database (localhost / 127.0.0.1 / ::1).
 * They NEVER run against a hosted/production Supabase project.
 *
 * Run locally with:
 *   npx supabase start
 *   TEST_SUPABASE_URL=http://127.0.0.1:54321 \
 *   TEST_SUPABASE_ANON_KEY=... \
 *   TEST_SUPABASE_SERVICE_ROLE_KEY=... \
 *   npm run test:integration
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

function signLocalJwt(userId: string, email: string, secret: string): string {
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
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

const canRun = Boolean(isLocal && anonKey && serviceKey);

describe.skipIf(!canRun)("Exam RPC invariants (local PostgreSQL)", () => {
  let admin: SupabaseClient;
  let student: SupabaseClient;
  let studentId = "";
  let studentEmail = "";
  let testId = "";
  let sectionId = "";
  let questionId = "";
  let batchId = "";
  const sessionA = randomUUID();
  const sessionB = randomUUID();
  let attemptId = "";

  beforeAll(async () => {
    admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    studentEmail = `rpc-test-${randomUUID()}@example.local`;
    const password = `Test-${randomUUID()}!`;

    const created = await admin.auth.admin.createUser({ email: studentEmail, password, email_confirm: true });
    if (created.error || !created.data.user) throw created.error ?? new Error("Could not create test user");
    studentId = created.data.user.id;

    await admin.from("profiles").upsert({
      id: studentId,
      role: "student",
      full_name: "RPC Test Student",
      email: studentEmail,
      active_session_id: sessionA,
      is_active: true,
    });

    if (jwtSecret) {
      const token = signLocalJwt(studentId, studentEmail, jwtSecret);
      student = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
    } else {
      student = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const signedIn = await student.auth.signInWithPassword({ email: studentEmail, password });
      if (signedIn.error) throw signedIn.error;
    }

    let subjectId = "";
    const { data: subj } = await admin.from("subjects").select("id").limit(1).maybeSingle();
    if (subj) {
      subjectId = subj.id;
    } else {
      const { data: createdSubj, error: subjErr } = await admin
        .from("subjects")
        .insert({ code: `T${randomUUID().slice(0, 6).toUpperCase()}`, name: "Test Subject" })
        .select("id")
        .single();
      if (subjErr || !createdSubj) throw subjErr;
      subjectId = createdSubj.id;
    }

    const { data: q, error: qErr } = await admin
      .from("questions")
      .insert({
        subject_id: subjectId,
        question_type: "single",
        difficulty: "easy",
        body: "Integration test Q1",
        options: [
          { key: "A", text: "1" },
          { key: "B", text: "2" },
        ],
        status: "published",
        created_by: studentId,
      })
      .select("id")
      .single();
    if (qErr || !q) throw qErr;
    questionId = q.id;

    await admin.from("question_keys").insert({ question_id: questionId, answer: { key: "A" }, solution: "Test" });

    const now = new Date();
    const { data: t, error: tErr } = await admin
      .from("tests")
      .insert({
        title: `RPC Test ${randomUUID()}`,
        test_kind: "weekly",
        timing_mode: "flexible",
        status: "live",
        starts_at: new Date(now.getTime() - 60_000).toISOString(),
        closes_at: new Date(now.getTime() + 3600_000).toISOString(),
        duration_minutes: 60,
        late_entry_minutes: 60,
        max_violations: 3,
        result_release: "immediate",
        marking_scheme: { sections: [] },
        created_by: studentId,
      })
      .select("id")
      .single();
    if (tErr || !t) throw tErr;
    testId = t.id;

    const { data: sec, error: sErr } = await admin
      .from("test_sections")
      .insert({ test_id: testId, section_key: "PHY_A", title: "Physics", subject_id: subjectId, sort_order: 1, question_type: "single" })
      .select("id")
      .single();
    if (sErr || !sec) throw sErr;
    sectionId = sec.id;

    await admin.from("test_questions").insert({ test_id: testId, section_id: sectionId, question_id: questionId, position: 1 });

    // Build and store paper_json (required by start_attempt).
    const built = await admin.rpc("build_paper", { p_test_id: testId });
    if (built.error) throw built.error;
    await admin.from("tests").update({ paper_json: built.data }).eq("id", testId);

    // start_attempt checks batch membership for the test.
    const { data: batch, error: bErr } = await admin
      .from("batches")
      .insert({ name: `RPC Test Batch ${randomUUID().slice(0, 6)}` })
      .select("id")
      .single();
    if (bErr || !batch) throw bErr;
    batchId = batch.id;
    await admin.from("batch_members").insert({ batch_id: batch.id, user_id: studentId, member_role: "student" });
    await admin.from("test_batches").insert({ test_id: testId, batch_id: batch.id });

    const started = await student.rpc("start_attempt", { p_test_id: testId, p_session_id: sessionA, p_device: { test: true } });
    if (started.error) throw started.error;
    attemptId = (started.data as { attempt_id?: string; id?: string }).attempt_id ?? (started.data as { id: string }).id;
  });

  afterAll(async () => {
    if (!canRun) return;
    if (testId) await admin.from("tests").delete().eq("id", testId);
    if (batchId) await admin.from("batches").delete().eq("id", batchId);
    if (questionId) await admin.from("questions").delete().eq("id", questionId);
    if (studentId) {
      await admin.from("profiles").delete().eq("id", studentId);
      await admin.auth.admin.deleteUser(studentId);
    }
  });

  it("rejects sync from a mismatched device session (SESSION_MISMATCH)", async () => {
    const res = await student.rpc("sync_attempt", {
      p_attempt_id: attemptId,
      p_session_id: sessionB,
      p_seq: 1,
      p_responses: { [questionId]: { a: "A", s: "answered", t: 5, v: 1 } },
      p_violations: [],
    });
    expect(res.error?.message).toContain("SESSION_MISMATCH");
  });

  it("ignores stale out-of-order snapshots (lower seq cannot overwrite newer seq)", async () => {
    const rNew = await student.rpc("sync_attempt", {
      p_attempt_id: attemptId,
      p_session_id: sessionA,
      p_seq: 10,
      p_responses: { [questionId]: { a: "B", s: "answered", t: 10, v: 1 } },
      p_violations: [],
    });
    expect(rNew.error).toBeNull();
    expect((rNew.data as { accepted_seq: number }).accepted_seq).toBe(10);

    const rStale = await student.rpc("sync_attempt", {
      p_attempt_id: attemptId,
      p_session_id: sessionA,
      p_seq: 5,
      p_responses: { [questionId]: { a: "A", s: "answered", t: 2, v: 1 } },
      p_violations: [],
    });
    expect(rStale.error).toBeNull();
    expect((rStale.data as { accepted_seq: number }).accepted_seq).toBe(10);

    const { data: snap } = await admin.from("attempt_snapshots").select("responses, seq").eq("attempt_id", attemptId).single();
    expect(snap?.seq).toBe(10);
    expect((snap?.responses as Record<string, { a: string }>)[questionId].a).toBe("B");
  });

  it("does NOT count camera events toward force_submit", async () => {
    await admin.from("violations").insert([
      { attempt_id: attemptId, kind: "no_face", occurred_at: new Date().toISOString() },
      { attempt_id: attemptId, kind: "multi_face", occurred_at: new Date().toISOString() },
      { attempt_id: attemptId, kind: "camera_off", occurred_at: new Date().toISOString() },
    ]);
    const res = await student.rpc("sync_attempt", {
      p_attempt_id: attemptId,
      p_session_id: sessionA,
      p_seq: 11,
      p_responses: { [questionId]: { a: "B", s: "answered", t: 11, v: 1 } },
      p_violations: [],
    });
    expect(res.error).toBeNull();
    expect((res.data as { violation_count: number; force_submit: boolean }).violation_count).toBe(0);
    expect((res.data as { violation_count: number; force_submit: boolean }).force_submit).toBe(false);
  });

  it("returns force_submit = true after 3 lockdown warnings", async () => {
    const t = new Date().toISOString();
    const res = await student.rpc("sync_attempt", {
      p_attempt_id: attemptId,
      p_session_id: sessionA,
      p_seq: 12,
      p_responses: { [questionId]: { a: "B", s: "answered", t: 12, v: 1 } },
      p_violations: [
        { kind: "fullscreen_exit", at: t },
        { kind: "tab_switch", at: new Date(Date.now() + 1000).toISOString() },
        { kind: "blur", at: new Date(Date.now() + 2000).toISOString() },
      ],
    });
    expect(res.error).toBeNull();
    expect((res.data as { violation_count: number; force_submit: boolean }).violation_count).toBe(3);
    expect((res.data as { violation_count: number; force_submit: boolean }).force_submit).toBe(true);
  });

  it("auto-submits when the database clock passes ends_at + grace", async () => {
    await admin.from("test_attempts").update({ ends_at: new Date(Date.now() - 120_000).toISOString() }).eq("id", attemptId);
    const res = await student.rpc("sync_attempt", {
      p_attempt_id: attemptId,
      p_session_id: sessionA,
      p_seq: 13,
      p_responses: { [questionId]: { a: "A", s: "answered", t: 13, v: 1 } },
      p_violations: [],
    });
    expect(res.error).toBeNull();
    expect((res.data as { status: string; accepted_seq: number }).status).toBe("auto_submitted");
    expect((res.data as { status: string; accepted_seq: number }).accepted_seq).toBe(-1);
  });
});
