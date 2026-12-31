"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Badge, Button, buttonClass, Card, Input, Select } from "@/components/ui";
import { ImportBox } from "@/components/ImportBox";
import { api } from "@/lib/client-api";

export interface AdminChapter {
  id: string;
  name: string;
  classLevel: string | null;
  weightage: string | null;
  priority: string | null;
  plannedHours: number | null;
  aliases: string[];
  questions: number;
  topics: { id: string; name: string }[];
}
export interface AdminSubject {
  id: string;
  code: string;
  name: string;
  chapters: AdminChapter[];
}

export function SyllabusAdmin({ subjects }: { subjects: AdminSubject[] }) {
  const router = useRouter();
  const [subject, setSubject] = useState(subjects[0]?.id ?? "");
  const [newChapter, setNewChapter] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const current = subjects.find((s) => s.id === subject);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ kind: "ok", text: ok });
      router.refresh();
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    }
  };

  return (
    <div className="space-y-4">
      <Card title="Import from Excel">
        <p className="mb-2 text-sm text-muted">
          Upload the syllabus template, or the institute&apos;s timetable workbook: its <i>Chapter Completion Tracker</i> sheet is picked automatically. Existing chapters are matched by name and updated; nothing is deleted.
        </p>
        <div className="mb-3 flex flex-wrap gap-2">
          <a className={buttonClass("secondary")} href="/api/templates/syllabus?format=xlsx">
            Download template
          </a>
        </div>
        <ImportBox
          endpoint="/api/admin/syllabus/import"
          onDone={() => router.refresh()}
          summary={(r) => (
            <ul className="mt-1 list-disc pl-5 text-sm">
              <li>Sheet used: {String(r.sheet)}</li>
              <li>Rows read: {String(r.total)}</li>
              <li>New chapters: {String(r.chaptersNew)} · updated: {String(r.chaptersUpdated)}</li>
              <li>New topics: {String(r.topicsNew)}</li>
            </ul>
          )}
        />
      </Card>

      <div className="flex flex-wrap gap-2" role="tablist">
        {subjects.map((s) => (
          <Button key={s.id} role="tab" aria-selected={subject === s.id} variant={subject === s.id ? "primary" : "secondary"} onClick={() => setSubject(s.id)}>
            {s.name} ({s.chapters.length})
          </Button>
        ))}
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <Card title="Add a chapter">
        <div className="flex flex-wrap gap-2">
          <Input value={newChapter} onChange={(e) => setNewChapter(e.target.value)} placeholder="Chapter name" className="flex-1" aria-label="New chapter name" />
          <Button
            disabled={!newChapter.trim()}
            onClick={() =>
              run(async () => {
                await api("/api/admin/syllabus/chapters", { method: "POST", json: { subjectId: subject, name: newChapter.trim(), classLevel: "11" } });
                setNewChapter("");
              }, "Chapter added.")
            }
          >
            Add
          </Button>
        </div>
      </Card>

      <ul className="space-y-2">
        {current?.chapters.map((c) => (
          <ChapterRow key={c.id} c={c} run={run} />
        ))}
      </ul>
    </div>
  );
}

function ChapterRow({ c, run }: { c: AdminChapter; run: (fn: () => Promise<unknown>, ok: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: c.name, weightage: c.weightage ?? "", priority: c.priority ?? "", plannedHours: c.plannedHours?.toString() ?? "", classLevel: c.classLevel ?? "", aliases: c.aliases.join("; ") });
  const [topic, setTopic] = useState("");
  return (
    <li className="rounded-xl border border-line bg-surface">
      <button type="button" className="flex w-full flex-wrap items-center gap-2 p-3 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="flex-1 font-semibold">{c.name}</span>
        {c.priority && <Badge tone="brand">{c.priority}</Badge>}
        {c.weightage && <Badge>{c.weightage}</Badge>}
        <span className="text-sm text-muted">
          {c.topics.length} topics · {c.questions} questions
        </span>
        <span aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-line p-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-sm">
              Name
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </label>
            <label className="text-sm">
              Weightage
              <Select value={f.weightage} onChange={(e) => setF({ ...f, weightage: e.target.value })}>
                <option value="">—</option>
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </Select>
            </label>
            <label className="text-sm">
              Priority
              <Select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>
                <option value="">—</option>
                <option>Must</option>
                <option>Should</option>
                <option>Stretch</option>
              </Select>
            </label>
            <label className="text-sm">
              Planned hours
              <Input type="number" min={0} step={0.5} value={f.plannedHours} onChange={(e) => setF({ ...f, plannedHours: e.target.value })} />
            </label>
            <label className="text-sm">
              Class
              <Select value={f.classLevel} onChange={(e) => setF({ ...f, classLevel: e.target.value })}>
                <option value="">—</option>
                <option value="11">11</option>
                <option value="12">12</option>
              </Select>
            </label>
            <label className="text-sm">
              Other names (separate with ;)
              <Input value={f.aliases} onChange={(e) => setF({ ...f, aliases: e.target.value })} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                run(
                  () =>
                    api(`/api/admin/syllabus/chapters/${c.id}`, {
                      method: "PATCH",
                      json: {
                        name: f.name.trim(),
                        weightage: f.weightage || null,
                        priority: f.priority || null,
                        plannedHours: f.plannedHours ? Number(f.plannedHours) : null,
                        classLevel: f.classLevel || null,
                        aliases: f.aliases.split(";").map((a) => a.trim()).filter(Boolean),
                      },
                    }),
                  "Chapter saved.",
                )
              }
            >
              Save chapter
            </Button>
            <Button variant="ghost" onClick={() => confirm(`Delete "${c.name}"?`) && run(() => api(`/api/admin/syllabus/chapters/${c.id}`, { method: "DELETE" }), "Chapter deleted.")}>
              Delete chapter
            </Button>
          </div>
          <div>
            <h3 className="mb-1 font-semibold">Topics</h3>
            <ul className="flex flex-wrap gap-2">
              {c.topics.map((t) => (
                <li key={t.id} className="flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-sm">
                  {t.name}
                  <button
                    type="button"
                    className="ml-1 rounded px-1 text-muted hover:text-bad"
                    aria-label={`Delete topic ${t.name}`}
                    onClick={() => confirm(`Delete topic "${t.name}"?`) && run(() => api(`/api/admin/syllabus/topics/${t.id}`, { method: "DELETE" }), "Topic deleted.")}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex gap-2">
              <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="New topic" aria-label="New topic" />
              <Button
                variant="secondary"
                disabled={!topic.trim()}
                onClick={() =>
                  run(async () => {
                    await api("/api/admin/syllabus/topics", { method: "POST", json: { chapterId: c.id, name: topic.trim() } });
                    setTopic("");
                  }, "Topic added.")
                }
              >
                Add topic
              </Button>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}
