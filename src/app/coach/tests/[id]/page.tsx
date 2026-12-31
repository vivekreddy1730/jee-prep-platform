import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Badge, LinkButton, PageHeader } from "@/components/ui";
import { requirePage, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { fmtDateTime } from "@/lib/format";
import { markingSchemeSchema } from "@/core/marking/types";
import { TestForm, type TestFormValues } from "../TestForm";
import { QuestionAssigner } from "./QuestionAssigner";
import { TestControls } from "./TestControls";
import { GeneratorPanel } from "./GeneratorPanel";
import { PaperPanel, type UploadJob } from "./PaperPanel";

export const metadata: Metadata = { title: "Manage test" };
export const dynamic = "force-dynamic";

export default async function ManageTestPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePage(...STAFF);
  const { id } = await params;
  const db = supabaseAdmin();
  const { data: t } = await db
    .from("tests")
    .select("*, test_batches(batch_id), test_sections(id, section_key, title, question_type, sort_order, subject_id, test_questions(question_id, position, questions(body, difficulty, chapters(name))))")
    .eq("id", id)
    .maybeSingle();
  if (!t) notFound();

  const scheme = markingSchemeSchema.parse(t.marking_scheme);
  const sections = (t.test_sections as {
    id: string;
    section_key: string;
    title: string;
    question_type: string;
    sort_order: number;
    subject_id: string;
    test_questions: { question_id: string; position: number; questions: { body: string; difficulty: string; chapters: { name: string } | null } }[];
  }[])
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((s) => ({
      key: s.section_key,
      title: s.title,
      subjectId: s.subject_id,
      questionType: s.question_type,
      expected: scheme.sections.find((x) => x.key === s.section_key)?.question_count ?? 0,
      questions: s.test_questions
        .sort((a, b) => a.position - b.position)
        .map((q) => ({ id: q.question_id, body: q.questions.body, difficulty: q.questions.difficulty, chapter: q.questions.chapters?.name ?? "" })),
    }));

  const { data: attempts } = await db
    .from("test_attempts")
    .select("id, student_id, status, started_at, ends_at, submitted_at, device_type, violation_count, last_synced_at, profiles!test_attempts_student_id_fkey(full_name, roll_no), attempt_results(total_score, rank)")
    .eq("test_id", id)
    .order("started_at");

  const initial: TestFormValues = {
    title: t.title,
    kind: t.test_kind,
    batchIds: (t.test_batches as { batch_id: string }[]).map((b) => b.batch_id),
    startsAt: t.starts_at,
    closesAt: t.closes_at,
    durationMinutes: t.duration_minutes,
    lateEntryMinutes: t.late_entry_minutes,
    timingMode: t.timing_mode,
    shuffleQuestions: t.shuffle_questions,
    shuffleOptions: t.shuffle_options,
    maxViolations: t.max_violations,
    allowedDevices: t.allowed_devices,
    resultRelease: t.result_release,
    instructions: t.instructions,
    requireSeb: t.require_seb,
    webcamChecks: t.webcam_checks,
    sebConfigKey: t.seb_config_key ?? "",
  };
  const isDraft = t.status === "draft";
  // Recent uploads (import jobs) with how many questions are still drafts (need review).
  const { data: jobRows } = await db.from("import_jobs").select("id, file_name, created_at, questions(status)").order("created_at", { ascending: false }).limit(10);
  const jobs: UploadJob[] = ((jobRows ?? []) as unknown as { id: string; file_name: string | null; created_at: string; questions: { status: string }[] }[])
    .filter((j) => j.questions.length)
    .map((j) => ({
      id: j.id,
      fileName: j.file_name ?? "upload",
      createdAt: j.created_at,
      total: j.questions.filter((q) => q.status !== "archived").length,
      published: j.questions.filter((q) => q.status === "published").length,
      drafts: j.questions.filter((q) => q.status === "draft").length,
    }));

  return (
    <AppShell profile={ctx.profile}>
      <PageHeader
        title={t.title}
        subtitle={
          <>
            {scheme.name} · {fmtDateTime(t.starts_at)} · {t.duration_minutes} min · <Badge>{t.status.replace("_", " ")}</Badge>
          </>
        }
        actions={
          <>
            
            {t.require_seb && <LinkButton href={`/api/tests/${id}/seb-config`} variant="secondary">Download .seb file</LinkButton>}
          </>
        }
      />
      <div className="space-y-6">
        <TestControls
          testId={id}
          status={t.status}
          resultRelease={t.result_release}
          resultsReleasedAt={t.results_released_at}
          attempts={((attempts ?? []) as unknown as AttemptRow[]).map((a) => ({
            id: a.id,
            studentId: a.student_id,
            name: a.profiles?.full_name ?? "",
            rollNo: a.profiles?.roll_no ?? "",
            status: a.status,
            startedAt: a.started_at,
            endsAt: a.ends_at,
            device: a.device_type,
            violations: a.violation_count,
            lastSyncedAt: a.last_synced_at,
            score: a.attempt_results?.total_score ?? null,
            rank: a.attempt_results?.rank ?? null,
          }))}
        />
        <PaperPanel testId={id} editable={isDraft} jobs={jobs} />
        {isDraft && <GeneratorPanel testId={id} subjects={[...new Set(scheme.sections.map((x) => x.subject))]} coverage={(t.syllabus_coverage as string[]) ?? []} />}
        <QuestionAssigner testId={id} editable={isDraft} sections={sections} />
        {isDraft && <TestForm testId={id} initial={initial} />}
      </div>
    </AppShell>
  );
}

interface AttemptRow {
  id: string;
  student_id: string;
  status: string;
  started_at: string;
  ends_at: string;
  device_type: string | null;
  violation_count: number;
  last_synced_at: string;
  profiles: { full_name: string; roll_no: string | null } | null;
  attempt_results: { total_score: number; rank: number | null } | null;
}
