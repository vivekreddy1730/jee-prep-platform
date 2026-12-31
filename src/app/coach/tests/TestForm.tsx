"use client";
/** Create a test (choose a pattern) or edit a draft test's settings. */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { api, ClientApiError } from "@/lib/client-api";
import { fromLocalInput, toLocalInput } from "@/lib/format";

export interface TestFormValues {
  title: string;
  kind: "weekly" | "grand" | "custom" | "practice";
  batchIds: string[];
  startsAt: string; // ISO
  closesAt: string | null;
  durationMinutes: number;
  lateEntryMinutes: number;
  timingMode: "fixed" | "flexible";
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  maxViolations: number;
  allowedDevices: "any" | "pc_tablet" | "pc_only";
  resultRelease: "immediate" | "manual";
  instructions: string | null;
  requireSeb?: boolean;
  webcamChecks?: boolean;
  sebConfigKey?: string | null;
}

interface Pattern { id: string; name: string; exam_family: string; marking_scheme: { duration_minutes: number } }
interface Batch { id: string; name: string; students: number }

function defaults(): TestFormValues {
  const d = new Date(Date.now() + 2 * 86_400_000);
  d.setUTCHours(3, 0, 0, 0); // 8:30 AM IST
  d.setUTCMinutes(0);
  return {
    title: "",
    kind: "weekly",
    batchIds: [],
    startsAt: d.toISOString(),
    closesAt: null,
    durationMinutes: 180,
    lateEntryMinutes: 15,
    timingMode: "fixed",
    shuffleQuestions: false,
    shuffleOptions: false,
    maxViolations: 5,
    allowedDevices: "any",
    resultRelease: "manual",
    instructions: "",
    requireSeb: false,
    webcamChecks: false,
    sebConfigKey: "",
  };
}

export function TestForm({ testId, initial }: { testId?: string; initial?: TestFormValues }) {
  const router = useRouter();
  const [v, setV] = useState<TestFormValues>(initial ?? defaults());
  const [patternId, setPatternId] = useState("");
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    api<Batch[]>("/api/admin/batches").then(setBatches).catch(() => undefined);
    if (!testId) api<Pattern[]>("/api/patterns").then(setPatterns).catch(() => undefined);
  }, [testId]);

  const set = <K extends keyof TestFormValues>(k: K, val: TestFormValues[K]) => setV({ ...v, [k]: val });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const body = { ...v, closesAt: v.timingMode === "flexible" ? v.closesAt : null, instructions: v.instructions || null };
      if (testId) {
        await api(`/api/tests/${testId}`, { method: "PATCH", json: body });
        setMsg({ kind: "ok", text: "Settings saved." });
        router.refresh();
      } else {
        const r = await api<{ id: string }>("/api/tests", { method: "POST", json: { ...body, patternId } });
        router.push(`/coach/tests/${r.id}`);
      }
    } catch (err) {
      const d = err instanceof ClientApiError ? (err.details as { fieldErrors?: Record<string, string[]> } | undefined) : undefined;
      const extra = d?.fieldErrors ? Object.entries(d.fieldErrors).map(([f, m]) => `${f}: ${m.join(", ")}`).join("; ") : "";
      setMsg({ kind: "error", text: `${err instanceof Error ? err.message : "Save failed"}${extra ? ` (${extra})` : ""}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title={testId ? "Settings" : "New test"}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Field id="title" label="Title">
            <Input id="title" required minLength={3} value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="Weekly Test 3 – Mains" />
          </Field>
          <Field id="kind" label="Type">
            <Select id="kind" value={v.kind} onChange={(e) => set("kind", e.target.value as TestFormValues["kind"])}>
              <option value="weekly">Weekly test</option>
              <option value="grand">Grand test</option>
              <option value="custom">Custom</option>
              <option value="practice">Practice</option>
            </Select>
          </Field>
          {!testId && (
            <Field id="pattern" label="Exam pattern" hint="Sections and marking are copied from the pattern">
              <Select
                id="pattern"
                required
                value={patternId}
                onChange={(e) => {
                  setPatternId(e.target.value);
                  const p = patterns.find((x) => x.id === e.target.value);
                  if (p) set("durationMinutes", p.marking_scheme.duration_minutes);
                }}
              >
                <option value="">Choose…</option>
                {patterns.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
          )}
          <Field id="starts" label="Start date and time (IST)">
            <Input id="starts" type="datetime-local" required value={toLocalInput(v.startsAt)} onChange={(e) => e.target.value && set("startsAt", fromLocalInput(e.target.value))} />
          </Field>
          <Field id="duration" label="Duration (minutes)">
            <Input id="duration" type="number" min={1} max={600} required value={v.durationMinutes} onChange={(e) => set("durationMinutes", Number(e.target.value))} />
          </Field>
          <Field id="timing" label="Timing" hint="Fixed: everyone ends at the same time. Flexible: timer starts when each student starts.">
            <Select id="timing" value={v.timingMode} onChange={(e) => set("timingMode", e.target.value as TestFormValues["timingMode"])}>
              <option value="fixed">Fixed window (weekend / grand tests)</option>
              <option value="flexible">Flexible window (practice)</option>
            </Select>
          </Field>
          {v.timingMode === "fixed" ? (
            <Field id="late" label="Late entry allowed (minutes)" hint="Late students get no extra time">
              <Input id="late" type="number" min={0} max={180} value={v.lateEntryMinutes} onChange={(e) => set("lateEntryMinutes", Number(e.target.value))} />
            </Field>
          ) : (
            <Field id="closes" label="Last time to start (IST)">
              <Input id="closes" type="datetime-local" value={v.closesAt ? toLocalInput(v.closesAt) : ""} onChange={(e) => set("closesAt", e.target.value ? fromLocalInput(e.target.value) : null)} />
            </Field>
          )}
          <Field id="devices" label="Allowed devices">
            <Select id="devices" value={v.allowedDevices} onChange={(e) => set("allowedDevices", e.target.value as TestFormValues["allowedDevices"])}>
              <option value="any">Phone, tablet or computer</option>
              <option value="pc_tablet">Computer or tablet</option>
              <option value="pc_only">Computer only (recommended for grand tests)</option>
            </Select>
          </Field>
          <Field id="viol" label="Auto-submit after this many warnings" hint="0 = never auto-submit (warnings are still recorded)">
            <Input id="viol" type="number" min={0} max={50} value={v.maxViolations} onChange={(e) => set("maxViolations", Number(e.target.value))} />
          </Field>
          <Field id="release" label="Results">
            <Select id="release" value={v.resultRelease} onChange={(e) => set("resultRelease", e.target.value as TestFormValues["resultRelease"])}>
              <option value="manual">Release later (I click &ldquo;Release results&rdquo;)</option>
              <option value="immediate">Show each student&apos;s result right after they submit</option>
            </Select>
          </Field>
        </div>

        <fieldset>
          <legend className="mb-2 font-medium">Batches</legend>
          <div className="flex flex-wrap gap-3">
            {batches.map((b) => (
              <label key={b.id} className="flex min-h-tap items-center gap-2 rounded-lg border border-line px-3">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={v.batchIds.includes(b.id)}
                  onChange={(e) => set("batchIds", e.target.checked ? [...v.batchIds, b.id] : v.batchIds.filter((x) => x !== b.id))}
                />
                {b.name} <span className="text-sm text-muted">({b.students})</span>
              </label>
            ))}
            {batches.length === 0 && <span className="text-muted">No batches yet — an admin must create one.</span>}
          </div>
        </fieldset>

        <div className="flex flex-wrap gap-4">
          <label className="flex min-h-tap items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={v.shuffleQuestions} onChange={(e) => set("shuffleQuestions", e.target.checked)} /> Shuffle question order per student</label>
          <label className="flex min-h-tap items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={v.shuffleOptions} onChange={(e) => set("shuffleOptions", e.target.checked)} /> Shuffle options</label>
        </div>

        <fieldset className="space-y-2 rounded-lg border border-line p-3">
          <legend className="px-1 font-medium">Extra security (optional)</legend>
          <label className="flex min-h-tap items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={!!v.requireSeb} onChange={(e) => set("requireSeb", e.target.checked)} />
            Require Safe Exam Browser (Windows / macOS; students open the test from the .seb file)
          </label>
          {v.requireSeb && (
            <Field id="sebkey" label="SEB Config Key (optional)" hint="From SEB Config Tool → Exam → 'Use Browser Exam Key and Config Key'. Leave empty to only check that SEB is used.">
              <Input id="sebkey" value={v.sebConfigKey ?? ""} onChange={(e) => set("sebConfigKey", e.target.value.trim())} placeholder="64 hex characters" />
            </Field>
          )}
          <label className="flex min-h-tap items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={!!v.webcamChecks} onChange={(e) => set("webcamChecks", e.target.checked)} />
            Webcam checks: flag &quot;no face&quot; or &quot;more than one face&quot; (needs student consent; one small photo is kept only when flagged; never video)
          </label>
        </fieldset>

        <Field id="instr" label="Extra instructions (optional)">
          <Textarea id="instr" rows={3} value={v.instructions ?? ""} onChange={(e) => set("instructions", e.target.value)} />
        </Field>

        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        <Button type="submit" disabled={busy || (!testId && !patternId) || v.batchIds.length === 0}>
          {busy ? "Saving…" : testId ? "Save settings" : "Create test"}
        </Button>
      </form>
    </Card>
  );
}
