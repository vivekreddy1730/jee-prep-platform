"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Card, Field, Input, Select } from "@/components/ui";

interface Subj {
  code: string;
  name: string;
  chapters: { id: string; name: string; done: boolean; status: string }[];
}

export function QuizMaker({ subjects, initial = [] }: { subjects: Subj[]; initial?: string[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set(initial));
  const [topics, setTopics] = useState("");
  const [count, setCount] = useState(12);
  const [onlyDone, setOnlyDone] = useState(initial.length === 0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function make() {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chapterIds: [...picked], topics, count }) });
    const b = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) return setErr(b?.error?.message ?? "Could not make the quiz.");
    router.push(`/quiz/${b.id}`);
  }

  return (
    <Card title="Make a topic quiz">
      <label className="mb-2 flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={onlyDone} onChange={(e) => setOnlyDone(e.target.checked)} />
        Show only chapters I have studied
      </label>
      <div className="grid gap-3 md:grid-cols-3">
        {subjects.map((s) => (
          <fieldset key={s.code}>
            <legend className="mb-1 font-semibold">{s.name}</legend>
            <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
              {s.chapters
                .filter((c) => !onlyDone || c.done)
                .map((c) => (
                  <li key={c.id}>
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4"
                        checked={picked.has(c.id)}
                        onChange={(e) => {
                          const n = new Set(picked);
                          if (e.target.checked) n.add(c.id);
                          else n.delete(c.id);
                          setPicked(n);
                        }}
                      />
                      {c.name}
                    </label>
                  </li>
                ))}
              {onlyDone && !s.chapters.some((c) => c.done) && <li className="text-sm text-muted">None marked studied yet.</li>}
            </ul>
          </fieldset>
        ))}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr,140px]">
        <Field id="qz-topics" label="Or type topics (comma separated)" hint="e.g. moment of inertia, de Broglie wavelength, domain of functions">
          <Input id="qz-topics" value={topics} onChange={(e) => setTopics(e.target.value)} maxLength={500} />
        </Field>
        <Field id="qz-n" label="Questions">
          <Select id="qz-n" value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[5, 10, 12, 15, 20].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Button className="mt-3" onClick={make} disabled={busy || (!picked.size && !topics.trim())}>
        {busy ? "Making your quiz (up to a minute)…" : "Make my quiz"}
      </Button>
      {err && (
        <div className="mt-3">
          <Alert kind="error">{err}</Alert>
        </div>
      )}
      <p className="mt-3 text-xs text-muted">
        Labels: <b>PYQ</b> = real previous-year question from the coach&apos;s bank (with year). <b>AI · PYQ-style</b> / <b>AI · Tough</b> = new practice questions written by AI, never real PYQs.
      </p>
    </Card>
  );
}
