"use client";
/**
 * Upload this exam's paper: 1) upload (Excel/CSV/Word/PDF) → drafts, 2) mandatory review screen,
 * 3) place the reviewed questions in this exam, 4) publish (unlocks at the scheduled time).
 * Scans/photos: use Question bank → "Upload from Word, PDF or scanned pages" (OCR on this device), then pick it below.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Badge, Button, buttonClass, Card } from "@/components/ui";

export interface UploadJob {
  id: string;
  fileName: string;
  createdAt: string;
  total: number;
  published: number;
  drafts: number;
}

export function PaperPanel({ testId, editable, jobs }: { testId: string; editable: boolean; jobs: UploadJob[] }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error" | "warn" | "info"; text: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const isSheet = (f: File) => /\.(xlsx|csv)$/i.test(f.name);

  async function upload(dryRun: boolean) {
    if (!file) return;
    setBusy(dryRun ? "Checking the file…" : "Saving as drafts…");
    setMsg(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("dryRun", String(dryRun));
    fd.append("source", "own");
    const res = await fetch(isSheet(file) ? "/api/questions/import" : "/api/questions/parse", { method: "POST", body: fd });
    const b = await res.json().catch(() => null);
    setBusy("");
    if (!res.ok) return setMsg({ kind: "error", text: b?.error?.message ?? "Upload failed" });
    if (b.scanned) return setMsg({ kind: "warn", text: "This PDF is a scan. Use Question bank → “Upload from Word, PDF or scanned pages” to read it with OCR, then come back and pick the upload below." });
    if (dryRun) {
      const ready = b.ready ?? 0;
      const problems = (b.errors?.length ?? 0) + (b.preview?.filter((p: { warnings: string[] }) => p.warnings.length).length ?? 0);
      setPreview(`${b.total} questions found · ${ready} ready${b.duplicates?.length ? ` · ${b.duplicates.length} already in the bank` : ""}${problems ? ` · ${problems} need attention in review` : ""}`);
    } else {
      setMsg({ kind: "ok", text: `Saved ${b.drafted} questions as drafts. Now review them (step 2).` });
      setPreview(null);
      setFile(null);
      router.refresh();
    }
  }

  async function place(jobId: string) {
    setBusy("Placing questions…");
    setMsg(null);
    const res = await fetch(`/api/tests/${testId}/assign-job`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId }) });
    const b = await res.json().catch(() => null);
    setBusy("");
    if (!res.ok) return setMsg({ kind: "error", text: b?.error?.message ?? "Could not place the questions." });
    setMsg({ kind: "ok", text: `Placed ${b.placed} questions (${b.sections.filter((s: { count: number }) => s.count).map((s: { key: string; count: number }) => `${s.key}: ${s.count}`).join(", ")}). Check below, then press Publish.` });
    router.refresh();
  }

  if (!editable) return null;
  return (
    <Card title="Question paper for this exam">
      <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm">
        <li>Upload the paper (Excel/CSV template, Word .docx or text PDF). Every question becomes a <b>draft</b>.</li>
        <li>
          <b>Review screen:</b> open the drafts, check each formula, answer and chapter, then publish them. Unreviewed questions cannot go into a paper.
        </li>
        <li>Press <b>Place in this exam</b>: questions go to the sections by subject and type, in paper order.</li>
        <li>Press <b>Publish</b> (below). The exam unlocks for her at the scheduled time; answers never reach her browser before she submits.</li>
      </ol>
      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <a className={buttonClass("secondary")} href="/api/templates/questions?format=xlsx">
          Excel template
        </a>
        <Link className={buttonClass("ghost")} href="/coach/questions">
          Scans / photos (OCR) → Question bank
        </Link>
      </div>
      <input
        type="file"
        accept=".xlsx,.csv,.docx,.pdf,.txt"
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null);
          setPreview(null);
        }}
        className="block w-full text-sm file:mr-3 file:min-h-tap file:rounded-lg file:border-0 file:bg-brand file:px-4 file:text-white"
        aria-label="Question paper file"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!file || !!busy} onClick={() => upload(true)}>
          1. Check file
        </Button>
        <Button disabled={!file || !preview || !!busy} onClick={() => upload(false)}>
          Save as drafts
        </Button>
      </div>
      {preview && <p className="mt-2 text-sm">{preview}</p>}
      {busy && (
        <p role="status" className="mt-2 text-sm">
          {busy}
        </p>
      )}
      {msg && (
        <div className="mt-2">
          <Alert kind={msg.kind}>{msg.text}</Alert>
        </div>
      )}

      <h3 className="mb-2 mt-4 font-semibold">Uploads</h3>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted">No uploads yet.</p>
      ) : (
        <ul className="space-y-2">
          {jobs.map((j) => (
            <li key={j.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3 text-sm">
              <b className="flex-1">{j.fileName}</b>
              <span className="text-muted">{new Date(j.createdAt).toLocaleString("en-IN")}</span>
              <Badge>{j.total} questions</Badge>
              {j.drafts ? <Badge tone="bad">{j.drafts} to review</Badge> : <Badge tone="ok">all reviewed</Badge>}
              <Link className={buttonClass("secondary")} href={`/coach/questions?importJob=${j.id}&status=${j.drafts ? "draft" : "published"}`}>
                2. Review
              </Link>
              <Button disabled={!!j.drafts || !!busy} onClick={() => place(j.id)} title={j.drafts ? "Review and publish all questions first" : undefined}>
                3. Place in this exam
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
