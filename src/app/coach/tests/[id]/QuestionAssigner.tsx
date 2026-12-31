"use client";
/** Pick published questions for each section (matching subject and question type), reorder, save. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Select } from "@/components/ui";
import { MathText } from "@/components/math/MathText";
import { api, ClientApiError } from "@/lib/client-api";

interface Q { id: string; body: string; difficulty: string; chapter: string }
interface Section { key: string; title: string; subjectId: string; questionType: string; expected: number; questions: Q[] }

export function QuestionAssigner({ testId, editable, sections: initial }: { testId: string; editable: boolean; sections: Section[] }) {
  const router = useRouter();
  const [sections, setSections] = useState(initial);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [bank, setBank] = useState<(Q & { chapterId: string })[]>([]);
  const [chapterFilter, setChapterFilter] = useState("");
  const [diffFilter, setDiffFilter] = useState("");
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error" | "warn"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function openPicker(s: Section) {
    setOpenKey(s.key);
    setChapterFilter("");
    setDiffFilter("");
    try {
      const r = await api<{ items: { id: string; body: string; difficulty: string; chapter_id: string; chapters: { name: string } | null }[] }>(
        `/api/questions?status=published&subject=${s.subjectId}&type=${s.questionType}&pageSize=200`,
      );
      setBank(r.items.map((i) => ({ id: i.id, body: i.body, difficulty: i.difficulty, chapter: i.chapters?.name ?? "", chapterId: i.chapter_id })));
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ClientApiError ? e.message : "Could not load questions" });
    }
  }

  const update = (key: string, fn: (qs: Q[]) => Q[]) => {
    setSections((ss) => ss.map((s) => (s.key === key ? { ...s, questions: fn(s.questions) } : s)));
    setDirty(true);
  };

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ mismatches: { sectionKey: string; expected: number; got: number }[] }>(`/api/tests/${testId}/questions`, {
        method: "PUT",
        json: { sections: sections.map((s) => ({ sectionKey: s.key, questionIds: s.questions.map((q) => q.id) })) },
      });
      setDirty(false);
      setMsg(
        r.mismatches.length
          ? { kind: "warn", text: `Saved. Still needed before publishing: ${r.mismatches.map((m) => `${m.sectionKey} ${m.got}/${m.expected}`).join(", ")}` }
          : { kind: "ok", text: "Saved. Every section has the right number of questions — you can publish." },
      );
      router.refresh();
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ClientApiError ? e.message : "Save failed" });
    } finally {
      setBusy(false);
    }
  }

  const usedIds = new Set(sections.flatMap((s) => s.questions.map((q) => q.id)));
  const chapters = [...new Map(bank.map((b) => [b.chapterId, b.chapter])).entries()];

  return (
    <Card title="Questions">
      {!editable && <p className="mb-3 text-muted">The test is published, so its questions are locked. Unpublish it (only possible before anyone starts) to change them.</p>}
      <div className="space-y-4">
        {sections.map((s) => {
          const complete = s.questions.length === s.expected;
          return (
            <section key={s.key} className="rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {s.title} <Badge tone={complete ? "ok" : "bad"}>{s.questions.length} / {s.expected}</Badge>
                </h3>
                {editable && <Button variant="secondary" onClick={() => (openKey === s.key ? setOpenKey(null) : openPicker(s))}>{openKey === s.key ? "Close picker" : "Add questions"}</Button>}
              </div>
              <ol className="mt-2 space-y-2">
                {s.questions.map((q, i) => (
                  <li key={q.id} className="flex items-start gap-2 rounded border border-line p-2">
                    <span className="w-6 font-semibold">{i + 1}.</span>
                    <div className="min-w-0 flex-1">
                      <MathText text={q.body.length > 220 ? q.body.slice(0, 220) + "…" : q.body} className="text-sm" />
                      <div className="mt-1 flex gap-1"><Badge>{q.chapter}</Badge><Badge>{q.difficulty}</Badge></div>
                    </div>
                    {editable && (
                      <div className="flex shrink-0 gap-1">
                        <button className="min-h-tap min-w-tap rounded border border-line" aria-label="Move up" disabled={i === 0} onClick={() => update(s.key, (qs) => { const c = [...qs]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; })}>↑</button>
                        <button className="min-h-tap min-w-tap rounded border border-line" aria-label="Move down" disabled={i === s.questions.length - 1} onClick={() => update(s.key, (qs) => { const c = [...qs]; [c[i + 1], c[i]] = [c[i], c[i + 1]]; return c; })}>↓</button>
                        <button className="min-h-tap min-w-tap rounded border border-line text-bad" aria-label="Remove" onClick={() => update(s.key, (qs) => qs.filter((x) => x.id !== q.id))}>✕</button>
                      </div>
                    )}
                  </li>
                ))}
              </ol>

              {openKey === s.key && (
                <div className="mt-3 rounded-lg bg-bg p-3">
                  <div className="mb-2 flex flex-wrap gap-2">
                    <Select aria-label="Filter by chapter" value={chapterFilter} onChange={(e) => setChapterFilter(e.target.value)} className="max-w-xs">
                      <option value="">All chapters</option>
                      {chapters.map(([cid, name]) => <option key={cid} value={cid}>{name}</option>)}
                    </Select>
                    <Select aria-label="Filter by difficulty" value={diffFilter} onChange={(e) => setDiffFilter(e.target.value)} className="max-w-xs">
                      <option value="">Any difficulty</option>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </Select>
                  </div>
                  <ul className="max-h-96 space-y-2 overflow-y-auto">
                    {bank
                      .filter((b) => !usedIds.has(b.id) && (!chapterFilter || b.chapterId === chapterFilter) && (!diffFilter || b.difficulty === diffFilter))
                      .map((b) => (
                        <li key={b.id} className="flex items-start gap-2 rounded border border-line bg-surface p-2">
                          <div className="min-w-0 flex-1">
                            <MathText text={b.body.length > 220 ? b.body.slice(0, 220) + "…" : b.body} className="text-sm" />
                            <div className="mt-1 flex gap-1"><Badge>{b.chapter}</Badge><Badge>{b.difficulty}</Badge></div>
                          </div>
                          <Button variant="secondary" onClick={() => update(s.key, (qs) => [...qs, b])}>Add</Button>
                        </li>
                      ))}
                    {bank.length === 0 && <li className="text-muted">No published questions of this subject and type. Upload and publish some first.</li>}
                  </ul>
                </div>
              )}
            </section>
          );
        })}
      </div>
      {msg && <div className="mt-3"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
      {editable && (
        <div className="mt-4">
          <Button onClick={save} disabled={busy || !dirty}>{busy ? "Saving…" : "Save questions"}</Button>
        </div>
      )}
    </Card>
  );
}
