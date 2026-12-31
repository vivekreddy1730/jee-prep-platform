"use client";
import { useState } from "react";
import { Alert, Badge, Button, Card } from "@/components/ui";
import type { WeeklyReport } from "@/lib/weekly";

export function WeeklyReportCard({ reports: initial, canGenerate }: { reports: WeeklyReport[]; canGenerate: boolean }) {
  const [reports, setReports] = useState(initial);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function generate() {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/weekly", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const b = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) return setErr(b?.error?.message ?? "Could not build the report.");
    setReports((all) => [b, ...all.filter((x) => x.weekStart !== b.weekStart)]);
    setI(0);
  }
  const r = reports[i];
  return (
    <Card title="Weekly improvement report">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {reports.map((x, n) => (
          <Button key={x.weekStart} variant={n === i ? "primary" : "secondary"} onClick={() => setI(n)}>
            Week of {new Date(x.weekStart + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}
          </Button>
        ))}
        {canGenerate && (
          <Button variant="ghost" onClick={generate} disabled={busy}>
            {busy ? "Building…" : "Build this week's report now"}
          </Button>
        )}
      </div>
      {err && <Alert kind="error">{err}</Alert>}
      {!r ? (
        <p className="text-muted">The first report is built automatically on Sunday night, or press the button above.</p>
      ) : (
        <div className="space-y-3">
          <p className="rounded-xl bg-ok/10 p-3 font-semibold text-ok">🌟 {r.message}</p>
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge>
              Study {r.stats.studyHours} / {r.stats.plannedHours} h
            </Badge>
            <Badge>{r.stats.streakDays} streak days</Badge>
            <Badge>
              {r.stats.quizzes} quizzes{r.stats.quizAccuracy !== null ? ` · ${r.stats.quizAccuracy}%` : ""}
            </Badge>
            {r.stats.tests.map((t) => (
              <Badge key={t.title} tone="brand">
                {t.title}: {t.score}/{t.max}
              </Badge>
            ))}
            <Badge tone={r.source.startsWith("ai") ? "mark" : "neutral"}>{r.source.startsWith("ai") ? "written with AI" : "auto summary"}</Badge>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-line p-3">
              <h3 className="mb-1 font-bold text-ok">Strengths</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {r.strengths.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-line p-3">
              <h3 className="mb-1 font-bold text-bad">To work on</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {r.weaknesses.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-line p-3">
              <h3 className="mb-1 font-bold text-brand">Plan for next week</h3>
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {r.plan.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
