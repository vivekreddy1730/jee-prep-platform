"use client";
/** Edit a question with a live KaTeX preview, then save and (optionally) publish. */
import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { MathText } from "@/components/math/MathText";
import { api, ClientApiError, type SyllabusTree } from "@/lib/client-api";

type QType = "single" | "multi" | "numerical" | "matching";
interface Loaded {
  id: string;
  subject_id: string;
  chapter_id: string | null;
  topic_id: string | null;
  question_type: QType;
  difficulty: "easy" | "medium" | "hard";
  body: string;
  image_url: string | null;
  options: { key: "A" | "B" | "C" | "D"; text: string }[];
  marks: number | null;
  negative_marks: number | null;
  source: "own" | "pyq" | "book";
  pyq_year: number | null;
  pyq_session: string | null;
  status: string;
  question_keys: { answer: { keys?: string[]; value?: number; min?: number; max?: number }; solution: string | null } | null;
  warnings: string[];
}

const KEYS = ["A", "B", "C", "D"] as const;

export function QuestionEditor({ id }: { id: string }) {
  const [tree, setTree] = useState<SyllabusTree | null>(null);
  const [q, setQ] = useState<Loaded | null>(null);
  const [subjectId, setSubjectId] = useState("");
  const [answerKeys, setAnswerKeys] = useState<string[]>([]);
  const [numMode, setNumMode] = useState<"value" | "range">("value");
  const [numValue, setNumValue] = useState("");
  const [numMin, setNumMin] = useState("");
  const [numMax, setNumMax] = useState("");
  const [solution, setSolution] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error" | "warn"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([api<SyllabusTree>("/api/syllabus/tree"), api<Loaded>(`/api/questions/${id}`)])
      .then(([t, data]) => {
        setTree(t);
        const opts = KEYS.map((k) => data.options.find((o) => o.key === k) ?? { key: k, text: "" });
        setQ({ ...data, options: opts });
        setSubjectId(data.subject_id);
        const a = data.question_keys?.answer ?? {};
        setAnswerKeys(a.keys ?? []);
        if (a.min !== undefined) {
          setNumMode("range");
          setNumMin(String(a.min));
          setNumMax(String(a.max));
        } else if (a.value !== undefined) setNumValue(String(a.value));
        setSolution(data.question_keys?.solution ?? "");
      })
      .catch((e) => setMsg({ kind: "error", text: e instanceof ClientApiError ? e.message : "Could not load the question" }));
  }, [id]);

  const chapters = useMemo(() => tree?.subjects.find((s) => s.id === subjectId)?.chapters ?? [], [tree, subjectId]);
  const topics = chapters.find((c) => c.id === q?.chapter_id)?.topics ?? [];

  if (!q) return msg ? <Alert kind="error">{msg.text}</Alert> : <p>Loading…</p>;
  const set = <K extends keyof Loaded>(k: K, v: Loaded[K]) => setQ({ ...q, [k]: v });
  const isNum = q.question_type === "numerical";

  function buildAnswer() {
    if (!isNum) return { keys: answerKeys };
    if (numMode === "range") return { min: Number(numMin), max: Number(numMax) };
    return { value: Number(numValue) };
  }

  async function save(publish: boolean) {
    if (!q) return;
    setBusy(true);
    setMsg(null);
    try {
      if (!q.chapter_id) throw new ClientApiError("X", "Choose a chapter");
      await api(`/api/questions/${id}`, {
        method: "PATCH",
        json: {
          chapterId: q.chapter_id,
          topicId: q.topic_id || null,
          questionType: q.question_type,
          difficulty: q.difficulty,
          body: q.body,
          imageUrl: q.image_url || null,
          options: isNum ? [] : q.options,
          answer: buildAnswer(),
          solution: solution || null,
          marks: q.marks,
          negativeMarks: q.negative_marks === null ? null : -Math.abs(q.negative_marks),
          source: q.source,
          pyqYear: q.pyq_year,
          pyqSession: q.pyq_session || null,
        },
      });
      if (publish) {
        const r = await api<{ published: string[]; blocked: { reasons: string[] }[] }>("/api/questions/publish", { method: "POST", json: { ids: [id], action: "publish" } });
        if (r.blocked.length) setMsg({ kind: "warn", text: `Saved, but not published: ${r.blocked[0].reasons.join(", ")}` });
        else {
          setQ({ ...q, status: "published" });
          setMsg({ kind: "ok", text: "Saved and published." });
        }
      } else setMsg({ kind: "ok", text: "Saved." });
    } catch (e) {
      const details = e instanceof ClientApiError ? (e.details as { fieldErrors?: Record<string, string[]>; formErrors?: string[] } | undefined) : undefined;
      const extra = details ? [...(details.formErrors ?? []), ...Object.entries(details.fieldErrors ?? {}).map(([f, m]) => `${f}: ${m.join(", ")}`)].join("; ") : "";
      setMsg({ kind: "error", text: `${e instanceof Error ? e.message : "Save failed"}${extra ? ` (${extra})` : ""}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Edit">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Badge tone={q.status === "published" ? "ok" : "neutral"}>{q.status}</Badge>
            {q.warnings.map((w) => <Badge key={w} tone="bad">{w}</Badge>)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="subject" label="Subject">
              <Select id="subject" value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setQ({ ...q, chapter_id: null, topic_id: null }); }}>
                {tree?.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field id="chapter" label="Chapter">
              <Select id="chapter" value={q.chapter_id ?? ""} onChange={(e) => setQ({ ...q, chapter_id: e.target.value || null, topic_id: null })}>
                <option value="">Choose…</option>
                {chapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field id="topic" label="Topic (optional)">
              <Select id="topic" value={q.topic_id ?? ""} onChange={(e) => set("topic_id", e.target.value || null)}>
                <option value="">None</option>
                {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
            <Field id="difficulty" label="Difficulty">
              <Select id="difficulty" value={q.difficulty} onChange={(e) => set("difficulty", e.target.value as Loaded["difficulty"])}>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </Select>
            </Field>
            <Field id="type" label="Question type">
              <Select id="type" value={q.question_type} onChange={(e) => { set("question_type", e.target.value as QType); setAnswerKeys([]); }}>
                <option value="single">Single correct</option>
                <option value="multi">One or more correct</option>
                <option value="numerical">Numerical value</option>
                <option value="matching">Match the list</option>
              </Select>
            </Field>
            <Field id="source" label="Source">
              <Select id="source" value={q.source} onChange={(e) => set("source", e.target.value as Loaded["source"])}>
                <option value="own">Own question</option>
                <option value="pyq">Previous-year question (PYQ)</option>
                <option value="book">Book</option>
              </Select>
            </Field>
          </div>
          {q.source === "pyq" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="year" label="PYQ year">
                <Input id="year" type="number" value={q.pyq_year ?? ""} onChange={(e) => set("pyq_year", e.target.value ? Number(e.target.value) : null)} />
              </Field>
              <Field id="session" label="Session, date and shift" hint="e.g. Session 2 (April) · 07-04-2025 · Shift 2">
                <Input id="session" value={q.pyq_session ?? ""} onChange={(e) => set("pyq_session", e.target.value)} />
              </Field>
            </div>
          )}
          <Field id="body" label="Question text" hint="Maths in LaTeX: $x^2$ inline, $$\frac{a}{b}$$ on its own line">
            <Textarea id="body" rows={6} value={q.body} onChange={(e) => set("body", e.target.value)} className="font-mono text-sm" />
          </Field>
          <Field id="img" label="Image link (optional, https://)">
            <Input id="img" value={q.image_url ?? ""} onChange={(e) => set("image_url", e.target.value || null)} />
          </Field>

          {!isNum && (
            <fieldset className="space-y-2">
              <legend className="font-medium">Options — tick the correct one{q.question_type === "multi" ? "s" : ""}</legend>
              {q.options.map((o, i) => (
                <div key={o.key} className="flex items-center gap-2">
                  <input
                    type={q.question_type === "multi" ? "checkbox" : "radio"}
                    name="correct"
                    aria-label={`Option ${o.key} is correct`}
                    className="h-5 w-5"
                    checked={answerKeys.includes(o.key)}
                    onChange={(e) =>
                      setAnswerKeys(q.question_type === "multi" ? (e.target.checked ? [...answerKeys, o.key] : answerKeys.filter((k) => k !== o.key)) : [o.key])
                    }
                  />
                  <span className="w-6 font-semibold">{o.key}</span>
                  <Input
                    aria-label={`Option ${o.key} text`}
                    value={o.text}
                    onChange={(e) => set("options", q.options.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                  />
                </div>
              ))}
            </fieldset>
          )}
          {isNum && (
            <fieldset className="space-y-2">
              <legend className="font-medium">Correct answer</legend>
              <div className="flex gap-4">
                <label className="flex items-center gap-2"><input type="radio" checked={numMode === "value"} onChange={() => setNumMode("value")} /> Exact value</label>
                <label className="flex items-center gap-2"><input type="radio" checked={numMode === "range"} onChange={() => setNumMode("range")} /> Range</label>
              </div>
              {numMode === "value" ? (
                <Input aria-label="Correct value" inputMode="decimal" value={numValue} onChange={(e) => setNumValue(e.target.value)} />
              ) : (
                <div className="flex gap-2">
                  <Input aria-label="Minimum" inputMode="decimal" placeholder="min" value={numMin} onChange={(e) => setNumMin(e.target.value)} />
                  <Input aria-label="Maximum" inputMode="decimal" placeholder="max" value={numMax} onChange={(e) => setNumMax(e.target.value)} />
                </div>
              )}
            </fieldset>
          )}

          <Field id="solution" label="Solution (shown to students after results)">
            <Textarea id="solution" rows={4} value={solution} onChange={(e) => setSolution(e.target.value)} className="font-mono text-sm" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="marks" label="Marks override (optional)" hint="Leave empty to use the section's marks">
              <Input id="marks" type="number" value={q.marks ?? ""} onChange={(e) => set("marks", e.target.value === "" ? null : Number(e.target.value))} />
            </Field>
            <Field id="neg" label="Negative marks override (optional)" hint="e.g. 1 means −1">
              <Input id="neg" type="number" value={q.negative_marks === null ? "" : Math.abs(q.negative_marks)} onChange={(e) => set("negative_marks", e.target.value === "" ? null : Number(e.target.value))} />
            </Field>
          </div>

          {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => save(false)}>Save</Button>
            <Button variant="ok" disabled={busy} onClick={() => save(true)}>Save and publish</Button>
          </div>
        </div>
      </Card>

      <Card title="Preview (as students see it)" className="h-fit lg:sticky lg:top-4">
        <MathText text={q.body || "_"} className="text-lg" />
        {q.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={q.image_url} alt="Question figure preview" className="mt-3 max-h-64 rounded border border-line" />
        )}
        {!isNum && (
          <ol className="mt-4 space-y-2">
            {q.options.map((o) => (
              <li key={o.key} className={`flex gap-2 rounded-lg border-2 p-2 ${answerKeys.includes(o.key) ? "border-ok" : "border-line"}`}>
                <b>({o.key})</b>
                <MathText text={o.text || "—"} as="span" />
                {answerKeys.includes(o.key) && <span className="ml-auto text-sm text-ok">correct</span>}
              </li>
            ))}
          </ol>
        )}
        {isNum && <p className="mt-4">Answer: <b>{numMode === "range" ? `${numMin} to ${numMax}` : numValue || "—"}</b></p>}
        {solution && (
          <div className="mt-4 border-t border-line pt-3">
            <div className="mb-1 text-sm font-semibold text-muted">Solution</div>
            <MathText text={solution} />
          </div>
        )}
      </Card>
    </div>
  );
}
