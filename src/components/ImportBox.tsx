"use client";
/**
 * Upload box with a mandatory dry run: "Check file" shows what will happen and every bad row,
 * then "Import" does it. Extra form fields (batch, dates…) are passed in by the page.
 */
import { useState, type ReactNode } from "react";
import { Alert, Button, Table } from "@/components/ui";

export interface ImportResult {
  errors?: { row: number; column: string; message: string }[];
  [k: string]: unknown;
}

export function ImportBox({
  endpoint,
  accept = ".xlsx,.csv",
  extra,
  ready = true,
  summary,
  onDone,
  label = "Import",
}: {
  endpoint: string;
  accept?: string;
  extra?: () => Record<string, string>;
  ready?: boolean;
  summary: (r: ImportResult, dryRun: boolean) => ReactNode;
  onDone?: (r: ImportResult) => void;
  label?: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<{ r: ImportResult; dry: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function send(dryRun: boolean) {
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("dryRun", String(dryRun));
      for (const [k, v] of Object.entries(extra?.() ?? {})) fd.append(k, v);
      const res = await fetch(endpoint, { method: "POST", body: fd });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Upload failed");
      setResult({ r: body, dry: dryRun });
      if (!dryRun) onDone?.(body);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const errors = result?.r.errors ?? [];
  return (
    <div className="space-y-3">
      <input
        type="file"
        accept={accept}
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null);
          setResult(null);
        }}
        className="block w-full text-sm file:mr-3 file:min-h-tap file:rounded-lg file:border-0 file:bg-brand file:px-4 file:text-white"
        aria-label="Choose file"
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => send(true)} disabled={!file || busy || !ready}>
          {busy && !result ? "Checking…" : "1. Check file"}
        </Button>
        <Button onClick={() => send(false)} disabled={!file || busy || !ready || !result?.dry}>
          {busy && result ? "Importing…" : `2. ${label}`}
        </Button>
      </div>
      {err && <Alert kind="error">{err}</Alert>}
      {result && (
        <Alert kind={result.dry ? "info" : "ok"}>
          <div className="font-semibold">{result.dry ? "Check complete. Nothing saved yet." : "Imported."}</div>
          {summary(result.r, result.dry)}
        </Alert>
      )}
      {errors.length > 0 && (
        <details open={errors.length < 15}>
          <summary className="cursor-pointer font-semibold">
            {errors.length} row{errors.length === 1 ? "" : "s"} with problems
          </summary>
          <Table>
            <thead>
              <tr>
                <th>Row</th>
                <th>Column</th>
                <th>Problem</th>
              </tr>
            </thead>
            <tbody>
              {errors.slice(0, 200).map((e, i) => (
                <tr key={i}>
                  <td>{e.row}</td>
                  <td>{e.column}</td>
                  <td>{e.message}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </details>
      )}
    </div>
  );
}
