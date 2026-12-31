"use client";
/** Publish / unpublish, live attempt monitor (extra time, free a stuck student), release results. */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Input, Table } from "@/components/ui";
import { api, ClientApiError } from "@/lib/client-api";
import { fmtDateTime } from "@/lib/format";

interface Attempt {
  id: string;
  studentId: string;
  name: string;
  rollNo: string;
  status: string;
  startedAt: string;
  endsAt: string;
  device: string | null;
  violations: number;
  lastSyncedAt: string;
  score: number | null;
  rank: number | null;
}

export function TestControls({
  testId,
  status,
  resultRelease,
  resultsReleasedAt,
  attempts,
}: {
  testId: string;
  status: string;
  resultRelease: string;
  resultsReleasedAt: string | null;
  attempts: Attempt[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error" | "warn"; text: string; problems?: string[] } | null>(null);
  const [extraFor, setExtraFor] = useState<Attempt | null>(null);
  const [minutes, setMinutes] = useState(10);
  const [reason, setReason] = useState("");

  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setMsg(null);
    try {
      setMsg({ kind: "ok", text: await fn() });
      router.refresh();
    } catch (e) {
      const problems = e instanceof ClientApiError ? (e.details as { problems?: string[] } | undefined)?.problems : undefined;
      setMsg({ kind: "error", text: e instanceof Error ? e.message : "Failed", problems });
    } finally {
      setBusy(false);
    }
  }

  const live = attempts.filter((a) => a.status === "in_progress");
  return (
    <Card title="Status and actions">
      <div className="flex flex-wrap gap-2">
        {status === "draft" && (
          <Button variant="ok" disabled={busy} onClick={() => run(async () => { await api(`/api/tests/${testId}/publish`, { method: "POST" }); return "Published. Students can see it on their dashboard."; })}>
            Publish test
          </Button>
        )}
        {(status === "scheduled" || status === "live") && attempts.length === 0 && (
          <Button variant="secondary" disabled={busy} onClick={() => run(async () => { await api(`/api/tests/${testId}/publish`, { method: "DELETE" }); return "Unpublished. You can edit it again."; })}>
            Unpublish
          </Button>
        )}
        {status !== "draft" && (
          <Button
            disabled={busy}
            onClick={() => {
              if (live.length && !confirm(`${live.length} student(s) are still writing. Release anyway? Their attempts will be scored when they finish or time runs out.`)) return;
              void run(async () => {
                const r = await api<{ scored: number }>(`/api/tests/${testId}/release-results`, { method: "POST" });
                return `Results released. ${r.scored} attempt(s) scored and ranked.`;
              });
            }}
          >
            {resultsReleasedAt ? "Re-score and release again" : "Release results"}
          </Button>
        )}
        <span className="self-center text-sm text-muted">
          Results: {resultRelease === "immediate" ? "shown right after each submission" : resultsReleasedAt ? `released ${fmtDateTime(resultsReleasedAt)}` : "not released"}
        </span>
      </div>
      {msg && (
        <div className="mt-3">
          <Alert kind={msg.kind}>
            {msg.text}
            {msg.problems && <ul className="mt-1 list-disc pl-5">{msg.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
          </Alert>
        </div>
      )}

      {attempts.length > 0 && (
        <div className="mt-5">
          <h3 className="mb-2 font-semibold">Attempts ({attempts.length}) — {live.length} writing now</h3>
          <Table>
            <thead>
              <tr><th>Student</th><th>Status</th><th>Device</th><th>Warnings</th><th>Started</th><th>Ends</th><th>Score</th><th></th></tr>
            </thead>
            <tbody>
              {attempts.map((a) => {
                const silent = a.status === "in_progress" && Date.now() - Date.parse(a.lastSyncedAt) > 90_000;
                return (
                  <tr key={a.id}>
                    <td>{a.name} <span className="text-muted">{a.rollNo}</span></td>
                    <td>
                      <Badge tone={a.status === "in_progress" ? "brand" : a.status === "violation_submitted" ? "bad" : "ok"}>{a.status.replace("_", " ")}</Badge>
                      {silent && <span className="ml-1 text-xs text-bad">offline</span>}
                    </td>
                    <td>{a.device ?? "—"}</td>
                    <td className={a.violations ? "font-semibold text-bad" : ""}>{a.violations}</td>
                    <td>{fmtDateTime(a.startedAt)}</td>
                    <td>{fmtDateTime(a.endsAt)}</td>
                    <td>{a.score !== null ? `${a.score}${a.rank ? ` (#${a.rank})` : ""}` : "—"}</td>
                    <td className="space-x-1 whitespace-nowrap">
                      {a.status === "in_progress" ? (
                        <>
                          <Button variant="secondary" className="text-sm" onClick={() => setExtraFor(a)}>Extra time</Button>
                          <Button
                            variant="ghost"
                            className="text-sm"
                            onClick={() =>
                              run(async () => {
                                await api("/api/session/release", { method: "POST", json: { studentId: a.studentId } });
                                return `${a.name} can now sign in on another device and continue.`;
                              })
                            }
                          >
                            Free device
                          </Button>
                        </>
                      ) : (
                        <Link className="underline" href={`/results/${a.id}`}>Result</Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
      )}

      {extraFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="extra-title">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-surface p-5">
            <h2 id="extra-title" className="text-lg font-bold">Extra time for {extraFor.name}</h2>
            <label className="block">Minutes <Input type="number" min={1} max={180} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} /></label>
            <label className="block">Reason (logged) <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. power cut at centre" /></label>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setExtraFor(null)}>Cancel</Button>
              <Button
                disabled={reason.trim().length < 3 || busy}
                onClick={() => {
                  const a = extraFor;
                  setExtraFor(null);
                  void run(async () => {
                    const r = await api<{ newEndsAt: string }>(`/api/tests/${testId}/extra-time`, { method: "POST", json: { studentId: a.studentId, minutes, reason } });
                    setReason("");
                    return `${a.name} now ends at ${fmtDateTime(r.newEndsAt)}.`;
                  });
                }}
              >
                Give time
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
