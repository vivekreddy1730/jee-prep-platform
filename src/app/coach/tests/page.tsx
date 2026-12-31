import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { Badge, LinkButton, PageHeader, Table } from "@/components/ui";
import { requirePage, COACH, studentId } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { fmtDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Exams & papers" };
export const dynamic = "force-dynamic";

export default async function CoachTestsPage() {
  const ctx = await requirePage(...COACH);
  const sid = await studentId();
  const { data } = await supabaseAdmin()
    .from("tests")
    .select("id, title, code, starts_at, status, target_score, level, test_questions(count), test_attempts(id, status, student_id, attempt_results(total_score, max_score))")
    .order("starts_at");
  const tests = (data ?? []) as unknown as {
    id: string;
    title: string;
    code: string | null;
    starts_at: string;
    status: string;
    target_score: number | null;
    level: number | null;
    test_questions: { count: number }[];
    test_attempts: { id: string; status: string; student_id: string; attempt_results: { total_score: number; max_score: number } | null }[];
  }[];

  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Exams & papers" subtitle="Weekend calendar from data/tests.csv. Upload each paper, review it, place it, publish." actions={<LinkButton href="/coach/tests/new" variant="secondary">Extra exam</LinkButton>} />
      <Table>
        <thead>
          <tr>
            <th>Exam</th>
            <th>When</th>
            <th>Level / target</th>
            <th>Questions</th>
            <th>Paper</th>
            <th>Her result</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {tests.map((t) => {
            const a = t.test_attempts.find((x) => x.student_id === sid);
            return (
              <tr key={t.id}>
                <td className="font-medium">{t.title}</td>
                <td>{fmtDateTime(t.starts_at)}</td>
                <td>
                  {t.level ? `L${t.level}` : "—"} · {t.target_score ?? "—"}
                </td>
                <td>{t.test_questions[0]?.count ?? 0}</td>
                <td>{t.status === "draft" ? <Badge tone="bad">needs paper</Badge> : <Badge tone="ok">published</Badge>}</td>
                <td>
                  {a ? (
                    a.status === "in_progress" ? (
                      <Badge tone="brand">in progress</Badge>
                    ) : a.attempt_results ? (
                      <a className="underline" href={`/results/${a.id}`}>
                        {Number(a.attempt_results.total_score)}/{Number(a.attempt_results.max_score)}
                      </a>
                    ) : (
                      "submitted"
                    )
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  <LinkButton href={`/coach/tests/${t.id}`} variant={t.status === "draft" ? "primary" : "secondary"}>
                    {t.status === "draft" ? "Upload paper" : "Open"}
                  </LinkButton>
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </AppShell>
  );
}
