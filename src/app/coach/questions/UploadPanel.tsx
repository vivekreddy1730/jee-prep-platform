"use client";
/** Excel/CSV question upload: "Check file" (dry run) shows problems first; "Upload as drafts" saves the valid rows. */
import { useRef, useState } from "react";
import { Alert, Button, Card, Table, buttonClass } from "@/components/ui";
import { api, ClientApiError } from "@/lib/client-api";

interface ImportResult {
  jobId: string | null;
  total: number;
  drafted: number;
  ready: number;
  errors: { row: number; column: string; message: string }[];
  warnings: string[];
  duplicates: { row: number; existingId: string }[];
}

export function UploadPanel() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send(dryRun: boolean) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    form.append("dryRun", String(dryRun));
    try {
      const r = await api<ImportResult>("/api/questions/import", { method: "POST", body: form });
      setResult(r);
      if (!dryRun) {
        window.dispatchEvent(new Event("questions:changed"));
        setFile(null);
        if (fileRef.current) fileRef.current.value = "";
      }
    } catch (e) {
      setError(e instanceof ClientApiError ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Upload questions" className="mb-6">
      <p className="mb-3 text-muted">
        Download the template, fill one question per row (maths in LaTeX between <code>$…$</code>), then upload the .xlsx or .csv file.
      </p>
      <div className="mb-4 flex flex-wrap gap-2">
        <a className={buttonClass("secondary")} href="/api/templates/questions?format=xlsx">Download Excel template</a>
        <a className={buttonClass("ghost")} href="/api/templates/questions?format=csv">CSV template</a>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="qfile" className="sr-only">Question file</label>
        <input
          ref={fileRef}
          id="qfile"
          type="file"
          accept=".xlsx,.csv"
          className="min-h-tap max-w-full"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setResult(null);
          }}
        />
        <Button variant="secondary" disabled={!file || busy} onClick={() => send(true)}>{busy ? "Working…" : "Check file"}</Button>
        <Button disabled={!file || busy} onClick={() => send(false)}>Upload as drafts</Button>
      </div>

      {error && <div className="mt-4"><Alert kind="error">{error}</Alert></div>}
      {result && (
        <div className="mt-4 space-y-3">
          <Alert kind={result.errors.length ? "warn" : "ok"}>
            {result.jobId
              ? `${result.drafted} question(s) saved as drafts. Review them below and publish.`
              : `${result.ready} row(s) are ready to upload.`}{" "}
            {result.errors.length > 0 && `${result.errors.length} problem(s) found — those rows are skipped.`}{" "}
            {result.duplicates.length > 0 && `${result.duplicates.length} duplicate(s) of existing questions skipped.`}
          </Alert>
          {result.warnings.length > 0 && (
            <ul className="list-disc pl-5 text-sm text-muted">{result.warnings.slice(0, 20).map((w) => <li key={w}>{w}</li>)}</ul>
          )}
          {result.errors.length > 0 && (
            <Table>
              <thead><tr><th>Row</th><th>Column</th><th>Problem</th></tr></thead>
              <tbody>
                {result.errors.slice(0, 200).map((e, i) => (
                  <tr key={i}><td>{e.row}</td><td><code>{e.column}</code></td><td>{e.message}</td></tr>
                ))}
              </tbody>
            </Table>
          )}
          {result.duplicates.length > 0 && <p className="text-sm text-muted">Duplicate rows: {result.duplicates.map((d) => d.row).join(", ")}</p>}
        </div>
      )}
    </Card>
  );
}
