"use client";
/** Syllabus tracker: 39 chapters with status, revision flag, note, rings per subject, checklist and topics. */
import { useMemo, useState } from "react";
import { Alert, Badge, Button, Card, Select } from "@/components/ui";
import { Ring } from "@/components/Ring";
import { CHECKLIST, CHECKLIST_LABEL, chapterPercent, isMastered, subjectPercent, type ChecklistKey } from "@/core/trackers";
import type { ChapterNode, ChapterStatus, SyllabusTree } from "@/lib/trackers";

const STATUS: { key: ChapterStatus; label: string; tone: "neutral" | "bad" | "brand" | "ok" | "mark" }[] = [
  { key: "not_recorded", label: "Not recorded", tone: "neutral" },
  { key: "not_started", label: "Not started", tone: "neutral" },
  { key: "in_progress", label: "In progress", tone: "brand" },
  { key: "studied", label: "Studied", tone: "brand" },
  { key: "completed", label: "Completed", tone: "ok" },
  { key: "needs_restudy", label: "Needs re-study", tone: "bad" },
  { key: "revised", label: "Revised", tone: "mark" },
];
const PCT: Record<ChapterStatus, number> = { not_recorded: 0, not_started: 0, in_progress: 40, studied: 75, completed: 100, needs_restudy: 25, revised: 100 };
const statusOf = (k: ChapterStatus) => STATUS.find((s) => s.key === k)!;

export function SyllabusTracker({ tree: initial, readOnly }: { tree: SyllabusTree; readOnly: boolean }) {
  const [tree, setTree] = useState(initial);
  const [subject, setSubject] = useState(initial.subjects[0]?.code ?? "");
  const [filter, setFilter] = useState<"all" | "todo" | "revision" | "done">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const recompute = (c: ChapterNode): ChapterNode => ({ ...c, mastered: isMastered(c.checklist), percent: Math.max(PCT[c.status], chapterPercent(c.topics.map((t) => t.status), c.checklist)) });
  function update(id: string, fn: (c: ChapterNode) => ChapterNode) {
    setTree((t) => {
      const subjects = t.subjects.map((s) => {
        const chs = s.chapters.map((c) => (c.id === id ? recompute(fn(c)) : c));
        return { ...s, chapters: chs, percent: subjectPercent(chs) };
      });
      return { ...t, subjects, overallPercent: subjectPercent(subjects.flatMap((s) => s.chapters)) };
    });
  }
  async function patch(c: ChapterNode, body: Record<string, unknown>, optimistic: (c: ChapterNode) => ChapterNode) {
    setErr("");
    const before = c;
    update(c.id, optimistic);
    const res = await fetch(`/api/syllabus/chapters/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) {
      update(c.id, () => before);
      setErr((await res.json().catch(() => null))?.error?.message ?? "Could not save.");
      return;
    }
    const row = await res.json();
    update(c.id, (x) => ({ ...x, nextRevisionOn: row.next_revision_on ?? x.nextRevisionOn, completedOn: row.completed_on ?? x.completedOn, needsRevision: row.needs_revision ?? x.needsRevision, flaggedWeak: row.flagged_weak ?? x.flaggedWeak }));
  }

  const current = tree.subjects.find((s) => s.code === subject);
  const chapters = useMemo(
    () =>
      (current?.chapters ?? []).filter((c) =>
        filter === "all" ? true : filter === "revision" ? c.needsRevision || c.flaggedWeak || !!(c.nextRevisionOn && c.nextRevisionOn <= new Date().toISOString().slice(0, 10)) : filter === "done" ? c.status === "completed" || c.status === "revised" : !["completed", "revised"].includes(c.status),
      ),
    [current, filter],
  );

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-around gap-4">
          <Ring value={tree.overallPercent} size={104} stroke={11} label="Overall" tone="ok" />
          {tree.subjects.map((s) => (
            <Ring key={s.code} value={s.percent} label={s.name} sub={`${s.chapters.filter((c) => c.status === "completed" || c.status === "revised").length}/${s.chapters.length} completed`} tone={s.code === "PHY" ? "brand" : s.code === "CHE" ? "ok" : "mark"} />
          ))}
        </div>
        <p className="mt-3 text-center text-xs text-muted">Completed / Revised = 100% · Studied = 75% · In progress = 40% · Needs re-study = 25% · Not recorded = not confirmed yet (update it when you know).</p>
      </Card>

      {(tree.revisionsDue.length > 0 || tree.weak.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {tree.revisionsDue.length > 0 && (
            <Card title={`🔁 Revise today (${tree.revisionsDue.length})`}>
              <ul className="space-y-1 text-sm">
                {tree.revisionsDue.slice(0, 8).map((r) => (
                  <li key={r.kind + r.id}>
                    <b>{r.name}</b> <span className="text-muted">(due {r.due})</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">Spaced revision: day 1, 7 and 21 after completing. Mark “Revised” when done.</p>
            </Card>
          )}
          {tree.weak.length > 0 && (
            <Card title={`⚠️ Weak in exams (${tree.weak.length})`}>
              <ul className="flex flex-wrap gap-2">
                {tree.weak.map((w) => (
                  <li key={w.kind + w.id}>
                    <Badge tone="bad">{w.name}</Badge>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">From your exam reports. Revise and mark “Revised” — a strong score in a later exam also clears it.</p>
            </Card>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Subject">
        {tree.subjects.map((s) => (
          <Button key={s.code} role="tab" aria-selected={subject === s.code} variant={subject === s.code ? "primary" : "secondary"} onClick={() => setSubject(s.code)}>
            {s.name}
          </Button>
        ))}
        <Select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="ml-auto w-auto" aria-label="Show">
          <option value="all">All chapters</option>
          <option value="todo">Not completed</option>
          <option value="revision">Needs revision</option>
          <option value="done">Completed</option>
        </Select>
      </div>
      {err && <Alert kind="error">{err}</Alert>}

      <ul className="space-y-2">
        {chapters.map((c) => {
          const st = statusOf(c.status);
          const expanded = open === c.id;
          return (
            <li key={c.id} className="rounded-2xl border border-line bg-surface">
              <div className="flex flex-wrap items-center gap-2 p-3">
                <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : c.id)}>
                  <span className="font-semibold">{c.name}</span>
                  <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                    {c.priority && <Badge tone={c.priority === "Must" ? "brand" : "neutral"}>{c.priority}</Badge>}
                    {(c.needsRevision || c.flaggedWeak) && <Badge tone="bad">needs revision</Badge>}
                    {c.nextRevisionOn && <Badge tone="mark">revise {c.nextRevisionOn}</Badge>}
                  </span>
                  {c.note && <span className="mt-0.5 block text-xs text-muted">{c.note}</span>}
                </button>
                {readOnly ? (
                  <Badge tone={st.tone}>{st.label}</Badge>
                ) : (
                  <Select
                    value={c.status}
                    aria-label={`Status of ${c.name}`}
                    className={`w-auto ${c.status === "not_recorded" ? "text-muted" : ""}`}
                    onChange={(e) => {
                      const status = e.target.value as ChapterStatus;
                      void patch(c, { status }, (x) => ({ ...x, status, needsRevision: status === "revised" ? false : status === "needs_restudy" ? true : x.needsRevision }));
                    }}
                  >
                    {STATUS.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                )}
                <span className="w-12 text-right text-sm font-bold tabular-nums">{c.percent}%</span>
              </div>
              {expanded && (
                <div className="space-y-3 border-t border-line p-3">
                  {!readOnly && (
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex min-h-tap items-center gap-2 text-sm">
                        <input type="checkbox" className="h-5 w-5" checked={c.needsRevision} onChange={(e) => patch(c, { needsRevision: e.target.checked }, (x) => ({ ...x, needsRevision: e.target.checked }))} />
                        Needs revision
                      </label>
                      <NoteBox value={c.note} onSave={(note) => patch(c, { note }, (x) => ({ ...x, note }))} />
                    </div>
                  )}
                  <fieldset>
                    <legend className="mb-1 text-sm font-semibold">Mastery checklist</legend>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                      {CHECKLIST.map((k: ChecklistKey) => (
                        <label key={k} className={`flex min-h-tap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${c.checklist[k] ? "border-ok bg-ok/10" : "border-line"}`}>
                          <input type="checkbox" className="h-5 w-5" checked={c.checklist[k]} disabled={readOnly} onChange={() => patch(c, { [k]: !c.checklist[k] }, (x) => ({ ...x, checklist: { ...x.checklist, [k]: !x.checklist[k] } }))} />
                          {CHECKLIST_LABEL[k]}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {c.topics.length > 0 && (
                    <p className="text-sm text-muted">
                      <b className="text-fg">Topics:</b> {c.topics.map((t) => t.name).join(" · ")}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-3 text-sm">
                    <a className="text-brand underline" href={`/resources?chapter=${c.id}`}>
                      ▶ Lectures & resources
                    </a>
                    {!readOnly && (
                      <a className="text-brand underline" href={`/quiz?chapter=${c.id}`}>
                        ⚡ Quiz me on this
                      </a>
                    )}
                    {c.plannedHours ? <span className="text-muted">Planned: {c.plannedHours} h</span> : null}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function NoteBox({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <input
      className="min-h-tap flex-1 rounded-lg border border-line bg-surface px-3 text-sm"
      placeholder="Note (e.g. mole concept numericals need practice)"
      value={v}
      maxLength={500}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v)}
      aria-label="Chapter note"
    />
  );
}
