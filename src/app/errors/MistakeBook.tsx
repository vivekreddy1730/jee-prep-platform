"use client";
import { useState } from "react";
import { MathText } from "@/components/math/MathText";
import { Alert, Badge, Button, Input, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/client-api";
import { MISTAKE_LABEL, MISTAKE_TYPES, subjectName, type MistakeType } from "@/lib/labels";
import type { MistakeNote } from "@/lib/mistakes";

export function MistakeBook({ initial, today }: { initial: MistakeNote[]; today: string }) {
  const [notes, setNotes] = useState(initial);
  const [view, setView] = useState<"due" | "open" | "resolved">("open");
  const [subject, setSubject] = useState("");
  const subjects = [...new Set(initial.map((n) => n.subject))];
  const due = (n: MistakeNote) => !n.resolved && !!n.revisitOn && n.revisitOn <= today;
  const shown = notes.filter((n) => (!subject || n.subject === subject) && (view === "due" ? due(n) : view === "open" ? !n.resolved : n.resolved));

  async function patch(id: string, body: Record<string, unknown>) {
    await api(`/api/mistakes/${id}`, { method: "PATCH", json: body });
    setNotes((all) =>
      all.map((n) =>
        n.id === id
          ? {
              ...n,
              ...(body.note !== undefined ? { note: body.note as string } : {}),
              ...(body.resolved !== undefined ? { resolved: body.resolved as boolean } : {}),
              ...(body.revisitOn !== undefined ? { revisitOn: body.revisitOn as string } : {}),
              ...(body.mistakeType !== undefined ? { mistakeType: body.mistakeType as string | null } : {}),
            }
          : n,
      ),
    );
  }

  async function remove(id: string) {
    if (!confirm("Remove this question from your notebook?")) return;
    await api(`/api/mistakes/${id}`, { method: "DELETE" });
    setNotes((all) => all.filter((n) => n.id !== id));
  }

  if (!notes.length) return <Alert>Your notebook is empty. In a test review, press “Save to mistake notebook” on any question you want to revisit.</Alert>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter notes">
        <Button variant={view === "due" ? "primary" : "secondary"} onClick={() => setView("due")} aria-pressed={view === "due"}>
          Due today ({notes.filter(due).length})
        </Button>
        <Button variant={view === "open" ? "primary" : "secondary"} onClick={() => setView("open")} aria-pressed={view === "open"}>
          To revise ({notes.filter((n) => !n.resolved).length})
        </Button>
        <Button variant={view === "resolved" ? "primary" : "secondary"} onClick={() => setView("resolved")} aria-pressed={view === "resolved"}>
          Mastered ({notes.filter((n) => n.resolved).length})
        </Button>
        <Select value={subject} onChange={(e) => setSubject(e.target.value)} className="ml-auto w-auto" aria-label="Subject">
          <option value="">All subjects</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {subjectName(s)}
            </option>
          ))}
        </Select>
      </div>
      {shown.length === 0 && <Alert>Nothing here.</Alert>}
      {shown.map((n) => (
        <Note key={n.id} n={n} isDue={due(n)} onPatch={(b) => patch(n.id, b)} onRemove={() => remove(n.id)} />
      ))}
    </div>
  );
}

function Note({ n, isDue, onPatch, onRemove }: { n: MistakeNote; isDue: boolean; onPatch: (b: Record<string, unknown>) => Promise<void>; onRemove: () => void }) {
  const [note, setNote] = useState(n.note);
  const [show, setShow] = useState(false);
  const [saved, setSaved] = useState("");
  const answer = n.correctAnswer ? ("keys" in n.correctAnswer ? n.correctAnswer.keys.join(", ") : "min" in n.correctAnswer ? `${n.correctAnswer.min} to ${n.correctAnswer.max}` : String(n.correctAnswer.value)) : "—";
  const run = async (b: Record<string, unknown>, text = "Saved.") => {
    try {
      await onPatch(b);
      setSaved(text);
    } catch (e) {
      setSaved((e as Error).message);
    }
  };
  return (
    <article className="rounded-xl border border-line bg-surface p-4">
      <header className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <Badge tone="brand">{subjectName(n.subject)}</Badge>
        {n.chapter && <span className="text-muted">{n.chapter}</span>}
        {n.mistakeType && <Badge>{MISTAKE_LABEL[n.mistakeType as MistakeType]}</Badge>}
        {isDue && <Badge tone="mark">Revise today</Badge>}
        {n.resolved && <Badge tone="ok">Mastered</Badge>}
        <span className="ml-auto text-muted">Revisit on {n.revisitOn ?? "—"}</span>
      </header>
      <MathText text={n.body} />
      {n.options.length > 0 && (
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {n.options.map((o) => (
            <li key={o.key} className="flex gap-2 text-sm">
              <b>{o.key}.</b> <MathText as="span" text={o.text} />
            </li>
          ))}
        </ul>
      )}
      <Button variant="ghost" className="mt-2" onClick={() => setShow(!show)} aria-expanded={show}>
        {show ? "Hide answer" : "Try it again, then show the answer"}
      </Button>
      {show && (
        <div className="mt-2 rounded-lg bg-bg p-3">
          <p>
            Correct answer: <b>{answer}</b>
          </p>
          {n.solution && <MathText text={n.solution} className="mt-1" />}
        </div>
      )}
      <div className="mt-3 space-y-2">
        <label className="block text-sm font-medium" htmlFor={`n-${n.id}`}>
          My note
        </label>
        <Textarea id={`n-${n.id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== n.note && run({ note })} />
        <div className="flex flex-wrap items-center gap-2">
          <Select value={n.mistakeType ?? ""} onChange={(e) => run({ mistakeType: e.target.value || null })} className="w-auto" aria-label="Mistake type">
            <option value="">Mistake type…</option>
            {MISTAKE_TYPES.map((m) => (
              <option key={m} value={m}>
                {MISTAKE_LABEL[m]}
              </option>
            ))}
          </Select>
          <label className="flex items-center gap-1 text-sm">
            Revisit
            <Input type="date" value={n.revisitOn ?? ""} onChange={(e) => run({ revisitOn: e.target.value || null })} className="w-auto" />
          </label>
          {n.resolved ? (
            <Button variant="secondary" onClick={() => run({ resolved: false }, "Moved back to revise.")}>
              Revise again
            </Button>
          ) : (
            <Button variant="ok" onClick={() => run({ resolved: true }, "Marked as mastered.")}>
              I have mastered this
            </Button>
          )}
          <Button variant="ghost" onClick={onRemove}>
            Remove
          </Button>
          {saved && (
            <span role="status" className="text-sm text-muted">
              {saved}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
