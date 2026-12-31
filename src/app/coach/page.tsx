import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Alert, Badge, Card, LinkButton, PageHeader } from "@/components/ui";
import { Stat } from "@/components/charts";
import { requirePage, COACH, studentId } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { streak } from "@/lib/activity";
import { syllabusTree } from "@/lib/trackers";
import { llmStatus } from "@/lib/llm";
import { fmtDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Coach" };
export const dynamic = "force-dynamic";

export default async function CoachHome() {
  const ctx = await requirePage(...COACH);
  const sid = await studentId();
  const db = supabaseAdmin();
  const [st, tree, { data: upcoming }, { data: recent }, { count: flags }] = await Promise.all([
    streak(),
    sid ? syllabusTree(sid) : Promise.resolve(null),
    db.from("tests").select("id, title, starts_at, status").not("code", "is", null).gte("starts_at", new Date(Date.now() - 4 * 3600_000).toISOString()).order("starts_at").limit(4),
    sid
      ? db.from("test_attempts").select("id, submitted_at, tests!inner(title), attempt_results(total_score, max_score)").eq("student_id", sid).neq("status", "in_progress").order("submitted_at", { ascending: false }).limit(5)
      : Promise.resolve({ data: [] }),
    db.from("violations").select("id", { count: "exact", head: true }).in("kind", ["no_face", "multi_face"]).not("snapshot_path", "is", null),
  ]);
  const ai = llmStatus();
  const h = (m: number) => Math.round(m / 6) / 10;

  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Coach" subtitle={`Exam Organizer / Controller: ${process.env.COACH_NAME || "Academic Coordinator"}`} />
      {!ai.enabled && (
        <div className="mb-4">
          <Alert kind="warn">
            AI quizzes are off. Add a free <b>GEMINI_API_KEY</b> (aistudio.google.com → Get API key) to the server environment; optionally <b>GROQ_API_KEY</b> as a fallback. Until then quizzes use your question bank.
          </Alert>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Streak" value={`🔥 ${st.current}`} hint={`best ${st.best}`} />
        <Stat label="Studied today" value={`${h(st.today.studyMinutes)} h`} hint={`target ${h(st.today.targetMinutes)} h`} />
        <Stat label="Daily quiz today" value={st.today.quizDone ? "Done ✓" : "Not yet"} />
        <Stat label="Syllabus" value={tree ? `${tree.overallPercent}%` : "—"} hint={tree ? `${tree.weak.length} weak from exams` : undefined} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Upcoming exams">
          <ul className="divide-y divide-line">
            {((upcoming ?? []) as { id: string; title: string; starts_at: string; status: string }[]).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="flex-1">
                  <b>{t.title}</b>
                  <div className="text-sm text-muted">{fmtDateTime(t.starts_at)}</div>
                </span>
                {t.status === "draft" ? <Badge tone="bad">needs paper</Badge> : <Badge tone="ok">ready</Badge>}
                <LinkButton href={`/coach/tests/${t.id}`} variant={t.status === "draft" ? "primary" : "secondary"}>
                  {t.status === "draft" ? "Upload paper" : "Open"}
                </LinkButton>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Latest reports">
          {(recent ?? []).length === 0 ? (
            <p className="text-muted">No online exams yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {((recent ?? []) as unknown as { id: string; submitted_at: string; tests: { title: string }; attempt_results: { total_score: number; max_score: number } | null }[]).map((r) => (
                <li key={r.id} className="flex items-center gap-2 py-2">
                  <Link href={`/results/${r.id}`} className="flex-1 underline">
                    {r.tests.title}
                  </Link>
                  {r.attempt_results && (
                    <b>
                      {Number(r.attempt_results.total_score)}/{Number(r.attempt_results.max_score)}
                    </b>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Quick actions">
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/coach/tests">Exams & papers</LinkButton>
            <LinkButton href="/coach/library" variant="secondary">
              Upload to Library
            </LinkButton>
            <LinkButton href="/coach/resources" variant="secondary">
              Pin resources
            </LinkButton>
            <LinkButton href="/coach/questions" variant="secondary">
              Question bank / PYQs
            </LinkButton>
            <LinkButton href="/coach/webcam" variant="secondary">
              Camera flags{flags ? ` (${flags})` : ""}
            </LinkButton>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
