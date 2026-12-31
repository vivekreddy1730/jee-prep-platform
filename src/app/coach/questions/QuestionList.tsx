"use client";
/** Question bank list with filters, rendered preview, and bulk publish / archive. */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Alert, Badge, Button, Card, Select } from "@/components/ui";
import { MathText } from "@/components/math/MathText";
import { api, ClientApiError, type SyllabusTree } from "@/lib/client-api";

interface Item {
  id: string;
  question_type: string;
  difficulty: string;
  body: string;
  status: string;
  source: string;
  pyq_year: number | null;
  subjects: { code: string } | null;
  chapters: { name: string } | null;
  topics: { name: string } | null;
  tags?: string[];
  used_count?: number;
  last_used_at?: string | null;
  tag_confidence?: number | null;
}

export function QuestionList() {
  const [tree, setTree] = useState<SyllabusTree | null>(null);
  const urlParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const [importJob, setImportJob] = useState(urlParams?.get("importJob") ?? "");
  const [status, setStatus] = useState(urlParams?.get("status") ?? "draft");
  const [subject, setSubject] = useState("");
  const [chapter, setChapter] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [tag, setTag] = useState("");
  const [source, setSource] = useState("");
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Item[]; total: number; pageSize: number } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ kind: "ok" | "error" | "warn"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<SyllabusTree>("/api/syllabus/tree").then(setTree).catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    const p = new URLSearchParams({ status, page: String(page) });
    if (subject) p.set("subject", subject);
    if (chapter) p.set("chapter", chapter);
    if (difficulty) p.set("difficulty", difficulty);
    if (tag) p.set("tag", tag);
    if (importJob) p.set("importJob", importJob);
    if (source) p.set("source", source);
    if (text.trim()) p.set("q", text.trim());
    try {
      setData(await api(`/api/questions?${p}`));
      setSelected(new Set());
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ClientApiError ? e.message : "Could not load questions" });
    }
  }, [status, subject, chapter, difficulty, tag, source, text, importJob, page]);

  useEffect(() => {
    void load();
    const onChange = () => void load();
    window.addEventListener("questions:changed", onChange);
    return () => window.removeEventListener("questions:changed", onChange);
  }, [load]);

  async function act(action: "publish" | "archive" | "draft") {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ published: string[]; blocked: { id: string; reasons: string[] }[]; updated?: number }>("/api/questions/publish", {
        method: "POST",
        json: { ids: [...selected], action },
      });
      if (action === "publish") {
        setMsg({
          kind: r.blocked.length ? "warn" : "ok",
          text: `${r.published.length} published.` + (r.blocked.length ? ` ${r.blocked.length} need fixing first: ${r.blocked.map((b) => b.reasons.join(", ")).slice(0, 3).join(" | ")}` : ""),
        });
      } else setMsg({ kind: "ok", text: `${r.updated} updated.` });
      await load();
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ClientApiError ? e.message : "Action failed" });
    } finally {
      setBusy(false);
    }
  }

  const chapters = tree?.subjects.find((s) => s.id === subject)?.chapters ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const allIds = data?.items.map((i) => i.id) ?? [];

  return (
    <Card title="Question bank">
      {importJob && (
        <div className="mb-3">
          <Alert kind="info">
            Showing one upload only (review screen). Fix each draft with “Review / edit”, then select all and press “Publish selected”.{" "}
            <button type="button" className="underline" onClick={() => setImportJob("")}>
              Show the whole bank
            </button>
          </Alert>
        </div>
      )}
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="draft">Drafts (need review)</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </Select>
        <Select aria-label="Subject" value={subject} onChange={(e) => { setSubject(e.target.value); setChapter(""); setPage(1); }}>
          <option value="">All subjects</option>
          {tree?.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select aria-label="Chapter" value={chapter} onChange={(e) => { setChapter(e.target.value); setPage(1); }} disabled={!subject}>
          <option value="">All chapters</option>
          {chapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select aria-label="Difficulty" value={difficulty} onChange={(e) => { setDifficulty(e.target.value); setPage(1); }}>
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </Select>
        <Select aria-label="Tag" value={tag} onChange={(e) => { setTag(e.target.value); setPage(1); }}>
          <option value="">Any tag</option>
          <option value="needs-review">Needs review (from Word/PDF/OCR)</option>
          <option value="from-docx">From Word</option>
          <option value="from-pdf">From PDF</option>
          <option value="from-image">From scans / photos (OCR)</option>
        </Select>
        <Select aria-label="Source" value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }}>
          <option value="">Any source</option>
          <option value="own">Own</option>
          <option value="pyq">Previous years (PYQ)</option>
          <option value="book">Book</option>
        </Select>
        <input
          aria-label="Search text"
          placeholder="Search question text…"
          className="min-h-tap w-full rounded-lg border border-line bg-surface px-3 py-2 sm:col-span-2"
          defaultValue={text}
          onKeyDown={(e) => { if (e.key === "Enter") { setText((e.target as HTMLInputElement).value); setPage(1); } }}
          onBlur={(e) => { if (e.target.value !== text) { setText(e.target.value); setPage(1); } }}
        />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex min-h-tap items-center gap-2">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={allIds.length > 0 && allIds.every((id) => selected.has(id))}
            onChange={(e) => setSelected(e.target.checked ? new Set(allIds) : new Set())}
          />
          Select all on this page
        </label>
        <span className="text-sm text-muted">{selected.size} selected · {data?.total ?? 0} total</span>
        <span className="flex-1" />
        {status !== "published" && <Button variant="ok" disabled={!selected.size || busy} onClick={() => act("publish")}>Publish selected</Button>}
        {status !== "archived" && <Button variant="secondary" disabled={!selected.size || busy} onClick={() => act("archive")}>Archive</Button>}
        {status !== "draft" && <Button variant="secondary" disabled={!selected.size || busy} onClick={() => act("draft")}>Move to drafts</Button>}
      </div>
      {msg && <div className="mb-3"><Alert kind={msg.kind}>{msg.text}</Alert></div>}

      <ul className="space-y-3">
        {data?.items.map((q) => (
          <li key={q.id} className="rounded-lg border border-line p-3">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5"
                aria-label="Select question"
                checked={selected.has(q.id)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(q.id);
                  else next.delete(q.id);
                  setSelected(next);
                }}
              />
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap gap-1">
                  <Badge tone="brand">{q.subjects?.code}</Badge>
                  <Badge>{q.chapters?.name ?? "No chapter"}</Badge>
                  {q.topics && <Badge>{q.topics.name}</Badge>}
                  <Badge>{q.question_type}</Badge>
                  <Badge tone={q.difficulty === "hard" ? "bad" : q.difficulty === "easy" ? "ok" : "neutral"}>{q.difficulty}</Badge>
                  {q.source === "pyq" && <Badge tone="mark">PYQ {q.pyq_year ?? ""}</Badge>}
                  {q.tags?.includes("needs-review") && <Badge tone="bad">needs review</Badge>}
                  {typeof q.tag_confidence === "number" && q.tag_confidence < 0.5 && <Badge tone="bad">chapter guess {Math.round(q.tag_confidence * 100)}%</Badge>}
                  {(q.used_count ?? 0) > 0 && <Badge tone="ok">used in {q.used_count} test{q.used_count === 1 ? "" : "s"}{q.last_used_at ? ` · last ${q.last_used_at.slice(0, 10)}` : ""}</Badge>}
                </div>
                <MathText text={q.body.length > 400 ? q.body.slice(0, 400) + "…" : q.body} />
              </div>
              <Link href={`/coach/questions/${q.id}`} className="min-h-tap shrink-0 rounded-lg border border-line px-3 py-2 text-sm">
                Review / edit
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {data && data.items.length === 0 && <p className="text-muted">No questions here.</p>}

      <div className="mt-4 flex items-center justify-center gap-2">
        <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
        <span className="text-sm">Page {page} of {pages}</span>
        <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
      </div>
    </Card>
  );
}
