"use client";
/**
 * Word / PDF / scanned-page upload. Text files are parsed on the server; photos and scanned PDFs are
 * read ON THIS DEVICE with Tesseract OCR (loaded from a CDN only when needed), then the text is sent.
 * Faculty can correct the text before checking. Everything becomes a DRAFT for review.
 */
import { useState } from "react";
import { Alert, Badge, Button, Card, Field, Input, Select, Table, Textarea } from "@/components/ui";
import { subjectName } from "@/lib/labels";

const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
// SHA-384 Subresource Integrity hash computed from exact CDN bytes (66,695 bytes).
const TESSERACT_SRI = "sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F";
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build";

interface Preview {
  number: number;
  subject: string | null;
  chapter: string | null;
  topic: string | null;
  confidence: number;
  type: string;
  answer: string | null;
  options: number;
  body: string;
  warnings: string[];
  duplicateOf?: string;
}
interface Result {
  scanned?: boolean;
  pages?: number;
  total: number;
  ready: number;
  withAnswer?: number;
  tagged?: number;
  duplicates?: number;
  drafted?: number;
  warnings: string[];
  preview: Preview[];
  aiUsed?: boolean;
}

declare global {
  interface Window {
    Tesseract?: { recognize: (img: HTMLCanvasElement | File | Blob, lang: string, opts?: { logger?: (m: { status: string; progress: number }) => void }) => Promise<{ data: { text: string } }> };
  }
}

function loadScript(src: string, integrity?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    if (integrity) {
      s.integrity = integrity;
      s.crossOrigin = "anonymous";
    }
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load the OCR engine. Check the internet connection."));
    document.head.appendChild(s);
  });
}

export function DocumentUpload({ subjects, aiAvailable }: { subjects: { id: string; code: string; name: string }[]; aiAvailable: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState<string | null>(null); // OCR or edited text
  const [subjectId, setSubjectId] = useState("");
  const [difficulty, setDifficulty] = useState("medium");
  const [source, setSource] = useState("own");
  const [year, setYear] = useState("");
  const [session, setSession] = useState("");
  const [useLlm, setUseLlm] = useState(false);
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [done, setDone] = useState<Result | null>(null);
  const [err, setErr] = useState("");

  const isImage = !!file && /\.(png|jpe?g|webp)$/i.test(file.name);

  async function send(dryRun: boolean, overrideText?: string) {
    if (!file && !overrideText && text === null) return;
    setErr("");
    setBusy(dryRun ? "Reading the document…" : "Saving drafts…");
    try {
      const fd = new FormData();
      const t = overrideText ?? text;
      if (t !== null && t !== undefined) {
        fd.append("text", t);
        fd.append("fileName", file?.name ?? "pasted.txt");
      } else fd.append("file", file!);
      fd.append("dryRun", String(dryRun));
      if (subjectId) fd.append("subjectId", subjectId);
      fd.append("difficulty", difficulty);
      fd.append("source", source);
      if (year) fd.append("pyqYear", year);
      if (session) fd.append("pyqSession", session);
      fd.append("useLlm", String(useLlm));
      const res = await fetch("/api/questions/parse", { method: "POST", body: fd });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Upload failed");
      if (dryRun) setResult(body);
      else {
        setDone(body);
        setResult(null);
        window.dispatchEvent(new Event("questions:changed"));
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function ocrImage(f: File) {
    setBusy("Loading the OCR engine (first time takes a moment)…");
    await loadScript(TESSERACT, TESSERACT_SRI);
    setBusy("Reading the photo…");
    const r = await window.Tesseract!.recognize(f, "eng", { logger: (m) => m.status === "recognizing text" && setBusy(`Reading the photo… ${Math.round(m.progress * 100)}%`) });
    return r.data.text;
  }

  async function ocrPdf(f: File) {
    setBusy("Loading the PDF reader and OCR engine…");
    await loadScript(TESSERACT, TESSERACT_SRI);
    const pdfjs = await import(/* webpackIgnore: true */ `${PDFJS}/pdf.min.mjs`);
    pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.mjs`;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
    const out: string[] = [];
    const max = Math.min(pdf.numPages, 40);
    for (let i = 1; i <= max; i++) {
      setBusy(`Reading page ${i} of ${max}…`);
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
      const r = await window.Tesseract!.recognize(canvas, "eng");
      out.push(r.data.text);
    }
    return out.join("\n\n");
  }

  async function check() {
    setResult(null);
    setDone(null);
    try {
      if (isImage && text === null) {
        const t = await ocrImage(file!);
        setText(t);
        return send(true, t);
      }
      await send(true);
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  }

  async function runPdfOcr() {
    try {
      const t = await ocrPdf(file!);
      setText(t);
      await send(true, t);
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  }

  return (
    <Card title="Upload from Word, PDF or scanned pages" className="mb-4">
      <details>
        <summary className="cursor-pointer text-sm text-muted">How to lay out the file (click to open)</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>Number each question: <code>1.</code> or <code>Q1.</code> Options: <code>(A) … (D)</code> or <code>(1) … (4)</code>, on separate lines or one line.</li>
          <li>Answer: a line <code>Ans: B</code> (or <code>Answer: A, C</code> / <code>Ans: 2.5</code>) after the question, or an <b>ANSWER KEY</b> table at the end (<code>1. B 2. C …</code>).</li>
          <li>Solution: a line starting <code>Solution:</code> or <code>Sol.</code></li>
          <li>Headings <code>PHYSICS</code> / <code>CHEMISTRY</code> / <code>MATHEMATICS</code> set the subject; <code>Section B</code> marks numerical questions.</li>
          <li>Maths written as LaTeX between <code>$…$</code> is kept. Equations made with Word&apos;s equation editor come through as plain text; fix them in review.</li>
          <li>Photos / scans are read on this device (OCR). Check every question carefully; formulas need manual fixing.</li>
        </ul>
      </details>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field id="doc-file" label="File (.docx, .pdf, .txt, or a photo)">
          <input
            id="doc-file"
            type="file"
            accept=".docx,.pdf,.txt,.png,.jpg,.jpeg,.webp"
            className="block w-full text-sm file:mr-3 file:min-h-tap file:rounded-lg file:border-0 file:bg-brand file:px-4 file:text-white"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setText(null);
              setResult(null);
              setDone(null);
            }}
          />
        </Field>
        <Field id="doc-subject" label="Subject (if the file has no headings)">
          <Select id="doc-subject" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">Detect automatically</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="doc-diff" label="Difficulty for all">
          <Select id="doc-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </Select>
        </Field>
        <Field id="doc-source" label="Source">
          <Select id="doc-source" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="own">Own</option>
            <option value="pyq">Previous year paper (PYQ)</option>
            <option value="book">Book</option>
          </Select>
        </Field>
        {source === "pyq" && (
          <>
            <Field id="doc-year" label="Year">
              <Input id="doc-year" type="number" min={1978} max={2100} value={year} onChange={(e) => setYear(e.target.value)} />
            </Field>
            <Field id="doc-session" label="Session / shift">
              <Input id="doc-session" value={session} onChange={(e) => setSession(e.target.value)} placeholder="Session 1 (January) · 24-01-2025 · Shift 1" />
            </Field>
          </>
        )}
      </div>
      {aiAvailable && (
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={useLlm} onChange={(e) => setUseLlm(e.target.checked)} />
          Use AI to suggest chapters and topics (sends question text only, not student data)
        </label>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={check} disabled={!file || !!busy}>
          1. Check file
        </Button>
        <Button onClick={() => send(false)} disabled={!result || !result.ready || !!busy}>
          2. Save {result?.ready ?? ""} as drafts
        </Button>
      </div>
      {busy && (
        <p role="status" className="mt-2 text-sm">
          {busy}
        </p>
      )}
      {err && (
        <div className="mt-2">
          <Alert kind="error">{err}</Alert>
        </div>
      )}
      {result?.scanned && (
        <div className="mt-3">
          <Alert kind="warn">
            This PDF is a scan ({result.pages} pages, no text inside).{" "}
            <Button variant="secondary" className="ml-2" onClick={runPdfOcr} disabled={!!busy}>
              Read scanned pages on this device
            </Button>
          </Alert>
        </div>
      )}
      {done && (
        <div className="mt-3">
          <Alert kind="ok">
            Saved <b>{done.drafted}</b> questions as drafts. Filter by the tag <b>needs review</b> below to see the ones that need attention first.
          </Alert>
        </div>
      )}
      {text !== null && (
        <details className="mt-3" open={!!result && result.total === 0}>
          <summary className="cursor-pointer font-semibold">Recognised text (edit it, then press Check again)</summary>
          <Textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} className="mt-2 font-mono text-xs" />
          <Button variant="secondary" className="mt-2" onClick={() => send(true)} disabled={!!busy}>
            Check edited text
          </Button>
        </details>
      )}
      {result && !result.scanned && (
        <div className="mt-3 space-y-2">
          <Alert kind={result.ready ? "info" : "warn"}>
            Found <b>{result.total}</b> questions · <b>{result.ready}</b> ready to save · {result.withAnswer} with answers · {result.tagged} with a chapter
            {result.duplicates ? ` · ${result.duplicates} already in the bank` : ""}
            {result.aiUsed ? " · AI tagging used" : ""}. Nothing is saved yet.
            {result.warnings.map((w) => (
              <div key={w} className="text-sm">
                {w}
              </div>
            ))}
          </Alert>
          {result.preview.length > 0 && (
            <Table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Subject</th>
                  <th>Chapter (suggested)</th>
                  <th>Type</th>
                  <th>Answer</th>
                  <th>Question</th>
                  <th>Check</th>
                </tr>
              </thead>
              <tbody>
                {result.preview.map((p, i) => (
                  <tr key={i}>
                    <td>{p.number}</td>
                    <td>{p.subject ? subjectName(p.subject) : "—"}</td>
                    <td>
                      {p.chapter ?? "—"}
                      {p.topic && <div className="text-xs text-muted">{p.topic}</div>}
                      {p.chapter && <div className="text-xs text-muted">{Math.round(p.confidence * 100)}% sure</div>}
                    </td>
                    <td>{p.type}</td>
                    <td>{p.answer ?? <span className="text-bad">missing</span>}</td>
                    <td className="max-w-xs truncate" title={p.body}>
                      {p.body}
                    </td>
                    <td>
                      {p.duplicateOf ? <Badge>already in bank</Badge> : p.warnings.length ? <span className="text-xs text-bad">{p.warnings.join(" ")}</span> : <Badge tone="ok">ok</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      )}
    </Card>
  );
}
