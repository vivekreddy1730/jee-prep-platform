import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Alert, Badge, Card, LinkButton, PageHeader, Table } from "@/components/ui";
import { LineChart } from "@/components/charts";
import { requirePage } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { fmtDate } from "@/lib/format";

export const metadata: Metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const ctx = await requirePage("student", "admin");
  const db = supabaseAdmin();
  const { data: sid } = ctx.profile.role === "student" ? { data: { id: ctx.userId } } : await db.from("profiles").select("id").eq("role", "student").limit(1).maybeSingle();
  const [{ data: attempts }, { data: past }, { data: files }] = await Promise.all([
    db
      .from("test_attempts")
      .select("id, status, submitted_at, tests!inner(title, starts_at, marking_scheme, target_score), attempt_results(total_score, max_score, accuracy)")
      .eq("student_id", sid?.id ?? "00000000-0000-0000-0000-000000000000")
      .neq("status", "in_progress")
      .order("submitted_at", { ascending: true }),
    db.from("past_results").select("*").order("taken_on"),
    db.from("library_items").select("id, title, created_at").eq("category", "reports").order("created_at"),
  ]);
  const rows = ((attempts ?? []) as unknown as {
    id: string;
    submitted_at: string;
    tests: { title: string; starts_at: string; marking_scheme: { name?: string }; target_score: number | null };
    attempt_results: { total_score: number; max_score: number; accuracy: number } | null;
  }[]).map((a) => ({
    id: a.id,
    title: a.tests.title,
    date: a.tests.starts_at,
    pattern: /advanced/i.test(a.tests.marking_scheme?.name ?? "") ? "advanced" : "main",
    score: a.attempt_results ? Number(a.attempt_results.total_score) : null,
    max: a.attempt_results ? Number(a.attempt_results.max_score) : null,
    accuracy: a.attempt_results ? Number(a.attempt_results.accuracy) : null,
    target: a.tests.target_score,
  }));
  const pastRows = (past ?? []) as { code: string; name: string; taken_on: string; pattern: string; score: number; max_marks: number }[];
  const series = (pattern: "main" | "advanced") => [
    ...pastRows.filter((p) => p.pattern === pattern).map((p) => ({ short: p.name.replace(/ – .*/, "").replace("Weekly Test ", "W").replace("Grand Test ", "G"), value: Math.round((p.score / p.max_marks) * 1000) / 10 })),
    ...rows.filter((r) => r.pattern === pattern && r.score !== null).map((r) => ({ short: r.title.replace(/ – .*/, "").replace("Weekly Test ", "W").replace("Grand Test ", "G"), value: Math.round(((r.score as number) / (r.max as number)) * 1000) / 10 })),
  ];

  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Reports" subtitle="Every exam report, in the same format as the coach's Performance Analysis Report." />
      <div className="space-y-4">
        {(["main", "advanced"] as const).map((p) => {
          const s = series(p);
          return s.length > 1 ? (
            <Card key={p} title={`${p === "main" ? "JEE Main" : "JEE Advanced"} — score % over time`}>
              <LineChart points={s} />
            </Card>
          ) : null;
        })}
        <Card title="Exam reports">
          {rows.length === 0 && pastRows.length === 0 ? (
            <Alert>Your first online exam report will appear here right after you submit.</Alert>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Exam</th>
                  <th>Date</th>
                  <th>Score</th>
                  <th>Target</th>
                  <th>Accuracy</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pastRows.map((p) => (
                  <tr key={p.code}>
                    <td>
                      {p.name} <Badge>baseline · on paper</Badge>
                    </td>
                    <td>{fmtDate(p.taken_on)}</td>
                    <td>
                      {Number(p.score)} / {Number(p.max_marks)}
                    </td>
                    <td>—</td>
                    <td>—</td>
                    <td>{files?.[0] ? <Link className="underline" href={`/library?open=${files[0].id}`}>PDF report</Link> : null}</td>
                  </tr>
                ))}
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.title}</td>
                    <td>{fmtDate(r.date)}</td>
                    <td>{r.score !== null ? `${r.score} / ${r.max}` : "—"}</td>
                    <td>{r.target ? <Badge tone={r.score !== null && r.score >= Number(r.target) ? "ok" : "neutral"}>{r.target}</Badge> : "—"}</td>
                    <td>{r.accuracy !== null ? `${r.accuracy}%` : "—"}</td>
                    <td>
                      <LinkButton href={`/results/${r.id}`} variant="secondary">
                        Open report
                      </LinkButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        {(files ?? []).length > 0 && (
          <Card title="Past report files">
            <ul className="space-y-1">
              {(files ?? []).map((f) => (
                <li key={f.id}>
                  <Link className="underline" href={`/library?open=${f.id}`}>
                    {f.title}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
