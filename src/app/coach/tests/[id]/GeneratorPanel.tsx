"use client";
/** Auto-pick questions for a draft test from the published bank, following a chapter mix and difficulty split. */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Card, Field, Input } from "@/components/ui";
import { api, type SyllabusTree } from "@/lib/client-api";

interface Pick {
  sectionKey: string;
  questionIds: string[];
  shortfall: number;
  notes: string[];
  breakdown: { chapterId: string | null; difficulty: string; count: number }[];
}

export function GeneratorPanel({ testId, subjects, coverage }: { testId: string; subjects: string[]; coverage: string[] }) {
  const router = useRouter();
  const [tree, setTree] = useState<SyllabusTree | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set(coverage));
  const [split, setSplit] = useState({ easy: 30, medium: 50, hard: 20 });
  const [exclude, setExclude] = useState(60);
  const [picks, setPicks] = useState<Pick[] | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error" | "warn"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<SyllabusTree>("/api/syllabus/tree").then(setTree).catch(() => undefined);
  }, []);
  const chapterName = useMemo(() => new Map(tree?.subjects.flatMap((s) => s.chapters.map((c) => [c.id, c.name] as const)) ?? []), [tree]);

  async function generate(seed?: number) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ sections: Pick[]; poolSize: number }>(`/api/tests/${testId}/generate`, {
        method: "POST",
        json: { seed, excludeUsedWithinDays: exclude || undefined, difficulty: split, chapterMix: [...chosen].map((chapterId) => ({ chapterId, percent: 1 })) },
      });
      setPicks(r.sections);
      const short = r.sections.reduce((a, s) => a + s.shortfall, 0);
      setMsg(short ? { kind: "warn", text: `${short} question(s) could not be filled. See the notes, or publish more questions.` } : { kind: "ok", text: `Proposal ready from ${r.poolSize} published questions. Check it, then press “Use these questions”.` });
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!picks) return;
    setBusy(true);
    try {
      const r = await api<{ ok: boolean; mismatches?: { sectionKey: string; expected: number; got: number }[] }>(`/api/tests/${testId}/questions`, {
        method: "PUT",
        json: { sections: picks.map((p) => ({ sectionKey: p.sectionKey, questionIds: p.questionIds })) },
      });
      setMsg({ kind: r.mismatches?.length ? "warn" : "ok", text: r.mismatches?.length ? `Saved. Some sections still need questions: ${r.mismatches.map((m) => `${m.sectionKey} ${m.got}/${m.expected}`).join(", ")}` : "Questions saved to the test. You can still swap any question below." });
      setPicks(null);
      router.refresh();
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Auto-pick questions">
      <p className="mb-3 text-sm text-muted">
        Picks published questions for every section: from the chapters you tick (equal share), with this difficulty split, preferring questions used least and skipping ones used recently.
        It replaces the current questions only when you press “Use these questions”.
      </p>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field id="g-easy" label="Easy %">
          <Input id="g-easy" type="number" min={0} max={100} value={split.easy} onChange={(e) => setSplit({ ...split, easy: Number(e.target.value) })} />
        </Field>
        <Field id="g-med" label="Medium %">
          <Input id="g-med" type="number" min={0} max={100} value={split.medium} onChange={(e) => setSplit({ ...split, medium: Number(e.target.value) })} />
        </Field>
        <Field id="g-hard" label="Hard %">
          <Input id="g-hard" type="number" min={0} max={100} value={split.hard} onChange={(e) => setSplit({ ...split, hard: Number(e.target.value) })} />
        </Field>
        <Field id="g-ex" label="Skip if used in the last (days)">
          <Input id="g-ex" type="number" min={0} max={365} value={exclude} onChange={(e) => setExclude(Number(e.target.value))} />
        </Field>
      </div>
      <details className="mt-3" open={chosen.size === 0}>
        <summary className="cursor-pointer font-medium">Chapters ({chosen.size ? `${chosen.size} chosen` : "any chapter"})</summary>
        <div className="mt-2 grid gap-3 md:grid-cols-3">
          {tree?.subjects
            .filter((s) => subjects.includes(s.code))
            .map((s) => (
              <fieldset key={s.id}>
                <legend className="font-semibold">{s.name}</legend>
                <ul className="max-h-60 space-y-1 overflow-y-auto pr-1">
                  {s.chapters.map((c) => (
                    <li key={c.id}>
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          checked={chosen.has(c.id)}
                          onChange={(e) => {
                            const n = new Set(chosen);
                            if (e.target.checked) n.add(c.id);
                            else n.delete(c.id);
                            setChosen(n);
                          }}
                        />
                        {c.name}
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ))}
        </div>
      </details>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => generate()} disabled={busy}>
          {picks ? "Try another selection" : "Propose questions"}
        </Button>
        {picks && (
          <Button onClick={apply} disabled={busy}>
            Use these questions
          </Button>
        )}
      </div>
      {msg && (
        <div className="mt-3">
          <Alert kind={msg.kind}>{msg.text}</Alert>
        </div>
      )}
      {picks && (
        <ul className="mt-3 space-y-2">
          {picks.map((p) => (
            <li key={p.sectionKey} className="rounded-lg border border-line p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <b>{p.sectionKey}</b>
                <Badge tone={p.shortfall ? "bad" : "ok"}>
                  {p.questionIds.length} picked{p.shortfall ? `, ${p.shortfall} short` : ""}
                </Badge>
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {p.breakdown.map((b, i) => (
                  <Badge key={i}>
                    {b.chapterId ? chapterName.get(b.chapterId) ?? "chapter" : "no chapter"} · {b.difficulty} × {b.count}
                  </Badge>
                ))}
              </div>
              {p.notes.map((n) => (
                <div key={n} className="mt-1 text-muted">
                  {n}
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
