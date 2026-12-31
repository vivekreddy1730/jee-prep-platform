import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Card, PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { DEVICE_RULE, fmtDateTime } from "@/lib/format";
import { MathText } from "@/components/math/MathText";
import { markingSchemeSchema, maxMarks } from "@/core/marking/types";
import { StartPanel } from "./StartPanel";
import { testCoverage } from "@/lib/coverage";
import { headers } from "next/headers";
import { sebCheck } from "@/lib/seb";
import { Alert, LinkButton } from "@/components/ui";
import { subjectName } from "@/lib/labels";

export const metadata: Metadata = { title: "Test instructions" };
export const dynamic = "force-dynamic";

export default async function InstructionsPage({ params }: { params: Promise<{ testId: string }> }) {
  const { testId } = await params;
  const ctx = await requirePage("student");
  const db = supabaseAdmin();

  // Only tests assigned to one of the student's batches, and never drafts.
  const { data: memberships } = await db.from("batch_members").select("batch_id").eq("user_id", ctx.userId);
  const { data: test } = await db
    .from("tests")
    .select("id, title, starts_at, closes_at, duration_minutes, late_entry_minutes, timing_mode, allowed_devices, max_violations, instructions, marking_scheme, status, require_seb, seb_config_key, webcam_checks, test_batches!inner(batch_id)")
    .eq("id", testId)
    .in("test_batches.batch_id", (memberships ?? []).map((m) => m.batch_id))
    .neq("status", "draft")
    .maybeSingle();
  if (!test) notFound();

  const { data: attempt } = await db.from("test_attempts").select("id, status").eq("test_id", testId).eq("student_id", ctx.userId).maybeSingle();
  const scheme = markingSchemeSchema.parse(test.marking_scheme);
  const extra = ctx.profile.accommodations.extra_time_percent ?? 0;
  const coverage = await testCoverage(testId, ctx.userId);
  const seb = sebCheck(await headers(), `/tests/${testId}`, { require_seb: test.require_seb, seb_config_key: test.seb_config_key });

  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title={test.title} subtitle={`${fmtDateTime(test.starts_at)} · ${test.duration_minutes} minutes · ${maxMarks(scheme)} marks`} />
      <div className="grid gap-4 lg:grid-cols-[1fr,360px]">
        <div className="space-y-4">
          <Card title="Paper pattern">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm [&_td]:border-t [&_td]:border-line [&_td]:px-2 [&_td]:py-2 [&_th]:px-2 [&_th]:py-2 [&_th]:text-left">
                <thead>
                  <tr><th>Section</th><th>Questions</th><th>Correct</th><th>Wrong</th></tr>
                </thead>
                <tbody>
                  {scheme.sections.map((s) => (
                    <tr key={s.key}>
                      <td>{s.title}</td>
                      <td>{s.attempt_limit ? `${s.question_count} (attempt any ${s.attempt_limit})` : s.question_count}</td>
                      <td>+{s.marking.correct}{s.marking.partial ? " (partial marks)" : ""}</td>
                      <td>{s.marking.wrong}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {coverage.chapters.length > 0 && (
            <Card title={`Syllabus for this test (you have completed ${coverage.averagePercent}%)`}>
              <ul className="space-y-1 text-sm">
                {coverage.chapters.map((c) => (
                  <li key={c.id} className="flex items-center gap-2">
                    <span className="flex-1">
                      {c.name} <span className="text-muted">· {subjectName(c.subject)}</span>
                      {c.weak && <span className="ml-1 font-semibold text-bad">(weak)</span>}
                    </span>
                    <span className="h-2 w-20 overflow-hidden rounded-full bg-bg" aria-hidden="true">
                      <span className="block h-full bg-brand" style={{ width: `${c.percent}%` }} />
                    </span>
                    <span className="w-10 text-right tabular-nums">{c.percent}%</span>
                  </li>
                ))}
              </ul>
              <a className="mt-2 inline-block text-sm underline" href="/syllabus">Open your syllabus tracker</a>
            </Card>
          )}

          <Card title="Instructions">
            <ul className="list-disc space-y-1 pl-5">
              <li>The timer is set by the server. {test.timing_mode === "fixed" ? `Entry closes ${test.late_entry_minutes} minutes after the start; late entry gets no extra time.` : "The timer starts when you press Start."}</li>
              {extra > 0 && <li><b>You have {extra}% extra time</b> (accommodation set by your institute).</li>}
              <li>Device: <b>{DEVICE_RULE[test.allowed_devices]}</b>.</li>
              <li>Check your device before the test: <a className="underline" href="/system-check">run the system check</a> (10 seconds).</li>
              <li>Choosing an option does not save it. Use <b>Save &amp; Next</b> or <b>Mark for Review &amp; Next</b>.</li>
              <li><b>Answered &amp; Marked for Review</b> answers are evaluated; <b>Marked for Review</b> without an answer is not.</li>
              <li>The test runs in full screen. Leaving full screen, switching tabs or apps is recorded{test.max_violations > 0 ? `; after ${test.max_violations} times the test is submitted automatically` : ""}.</li>
              <li>This browser lockdown discourages cheating but cannot block other apps or devices. Your institute may also review recorded warnings.</li>
              <li>If your internet drops, keep answering — answers are saved on this device and sent when the connection returns.</li>
              <li>The test is submitted automatically when the time ends.</li>
            </ul>
            {test.instructions && <MathText text={test.instructions} className="mt-4 border-t border-line pt-4" />}
          </Card>
        </div>

        {seb.ok ? (
          <div className="space-y-3">
            {test.webcam_checks && (
              <Alert kind="info">
                This test uses <b>webcam checks</b>. You will be asked to allow the camera. The camera only checks that one face is visible; a small photo is saved
                only if no face or more than one face is seen, and it is deleted after review. No video is recorded.
              </Alert>
            )}
            <StartPanel
              testId={test.id}
              startsAt={test.starts_at}
              allowedDevices={test.allowed_devices}
              existingAttempt={attempt ? { id: attempt.id, status: attempt.status } : null}
            />
          </div>
        ) : (
          <Card title="Open this test in Safe Exam Browser">
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li>Install Safe Exam Browser (free) from safeexambrowser.org on a Windows or Mac computer.</li>
              <li>Download the test file below and open it. SEB starts and shows this page.</li>
              <li>Sign in with your roll number inside SEB and press Start.</li>
            </ol>
            <div className="mt-3">
              <LinkButton href={`/api/tests/${test.id}/seb-config`}>Download test file (.seb)</LinkButton>
            </div>
            {seb.reason === "SEB_CONFIG_MISMATCH" && <p className="mt-2 text-sm text-bad">SEB is open but with different settings. Download the file again and open it.</p>}
          </Card>
        )}
      </div>
    </AppShell>
  );
}
