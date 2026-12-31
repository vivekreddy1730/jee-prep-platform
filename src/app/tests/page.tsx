import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Alert, Badge, Card, LinkButton, PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { fmtDateTime } from "@/lib/format";
import { Countdown } from "@/components/Countdown";
import { isDemoMode } from "@/lib/demo-mode";

export const metadata: Metadata = { title: "Exams" };
export const dynamic = "force-dynamic";

export default async function ExamsPage() {
  const ctx = await requirePage("student");
  const { data } = await supabaseAdmin()
    .from("tests")
    .select("id, title, code, weekend, starts_at, closes_at, duration_minutes, status, target_score, level, syllabus_note, marking_scheme, test_attempts(id, status, student_id, attempt_results(total_score, max_score))")
    .not("code", "is", null)
    .order("starts_at");
  const tests = ((data ?? []) as unknown as {
    id: string;
    title: string;
    code: string;
    weekend: string | null;
    starts_at: string;
    closes_at: string | null;
    duration_minutes: number;
    status: string;
    target_score: number | null;
    level: number | null;
    syllabus_note: string | null;
    test_attempts: { id: string; status: string; student_id: string; attempt_results: { total_score: number; max_score: number } | null }[];
  }[]).map((t) => ({ ...t, attempt: t.test_attempts.find((a) => a.student_id === ctx.userId) ?? null }));
  const now = Date.now();
  const weekends = [...new Set(tests.map((t) => t.weekend))];

  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Exams" subtitle="Weekend calendar · Saturday 5:45 PM JEE Main (300) · Sunday 8:30 AM JEE Advanced (180)" actions={<LinkButton href="/demo" variant="secondary">Practise the exam screen</LinkButton>} />
      <Alert kind="info">
        <b>Take full exams on a laptop or PC</b> with the camera on. The exam opens full screen; leaving it, switching tabs or apps is recorded and after 3 warnings the paper is submitted automatically.
        A website cannot block other apps completely — that is why the camera and the warning log are used. Check your device first: <Link className="underline" href="/system-check">device check</Link>.
      </Alert>
      <div className="mt-4 space-y-4">
        {weekends.map((w) => {
          const pair = tests.filter((t) => t.weekend === w);
          return (
            <Card key={w}>
              <h2 className="mb-1 text-lg font-bold">{pair[0].title.split(" – ")[0]}</h2>
              <p className="mb-3 text-sm text-muted">{pair[0].syllabus_note}</p>
              <div className="grid gap-3 md:grid-cols-2">
                {pair.map((t) => {
                  const end = Date.parse(t.starts_at) + t.duration_minutes * 60_000;
                  const alwaysOpen = isDemoMode() && t.status === "live" && !t.closes_at;
                  const res = t.attempt?.attempt_results;
                  const done = t.attempt && t.attempt.status !== "in_progress";
                  return (
                    <div key={t.id} className="rounded-xl border border-line p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <b>{/advanced/i.test(t.title) ? "JEE Advanced" : "JEE Main"}</b>
                        {t.level && <Badge>Level {t.level}</Badge>}
                        {t.target_score && <Badge tone="brand">Target {t.target_score}</Badge>}
                      </div>
                      <p className="text-sm text-muted">
                        {fmtDateTime(t.starts_at)} · {t.duration_minutes / 60} h
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {done ? (
                          <>
                            <Badge tone="ok">
                              {res ? `Scored ${Number(res.total_score)} / ${Number(res.max_score)}` : "Submitted"}
                            </Badge>
                            <LinkButton href={`/results/${t.attempt!.id}`}>Report</LinkButton>
                          </>
                        ) : t.attempt?.status === "in_progress" ? (
                          <LinkButton href={`/exam/${t.attempt.id}`} variant="ok">
                            Continue exam
                          </LinkButton>
                        ) : t.status === "draft" ? (
                          <Badge>{now > end ? "Not held (no paper)" : "Paper coming soon"}</Badge>
                        ) : now > end && !alwaysOpen ? (
                          <Badge tone="bad">Missed</Badge>
                        ) : (
                          <>
                            <LinkButton href={`/tests/${t.id}`} variant={alwaysOpen || Date.parse(t.starts_at) <= now ? "primary" : "secondary"}>
                              {alwaysOpen || Date.parse(t.starts_at) <= now ? "Start" : "Instructions"}
                            </LinkButton>
                            {!alwaysOpen && Date.parse(t.starts_at) > now && <Countdown to={t.starts_at} />}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>
    </AppShell>
  );
}
