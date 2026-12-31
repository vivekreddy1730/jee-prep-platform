"use client";
import { useState } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { api } from "@/lib/client-api";

type S = Record<string, Record<string, unknown>>;

export function SettingsForm({ initial }: { initial: S }) {
  const rt = initial.report_thresholds ?? {};
  const an = initial.analytics ?? {};
  const rv = initial.revision ?? {};
  const tr = initial.trackers ?? {};
  const re = initial.retention ?? {};
  const [f, setF] = useState({
    strong: String(rt.strong ?? 80),
    weak: String(rt.weak ?? 50),
    guess: String(an.guess_seconds ?? 15),
    tooLong: String(an.too_long_factor ?? 1.5),
    days: ((rv.days as number[]) ?? [1, 3, 7, 21, 45]).join(", "),
    revStart: String(rv.default_start ?? "18:00"),
    revMinutes: String(rv.default_minutes ?? 45),
    lowSyl: String(tr.low_syllabus_percent ?? 40),
    lowAdh: String(tr.low_adherence_percent ?? 50),
    window: String(tr.adherence_window_days ?? 14),
    snapshot: String(re.snapshot_days ?? 30),
  });
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function save() {
    setMsg(null);
    try {
      await api("/api/admin/settings", {
        method: "PUT",
        json: {
          report_thresholds: { strong: Number(f.strong), weak: Number(f.weak) },
          analytics: { guess_seconds: Number(f.guess), too_long_factor: Number(f.tooLong), expected_seconds: (an.expected_seconds as Record<string, number>) ?? { single: 120, multi: 180, numerical: 180, matching: 150 } },
          revision: { days: f.days.split(/[,\s]+/).filter(Boolean).map(Number), default_start: f.revStart, default_minutes: Number(f.revMinutes) },
          trackers: { low_syllabus_percent: Number(f.lowSyl), low_adherence_percent: Number(f.lowAdh), adherence_window_days: Number(f.window) },
          retention: { snapshot_days: Number(f.snapshot) },
        },
      });
      setMsg({ kind: "ok", text: "Saved. New thresholds apply to results computed from now on." });
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    }
  }

  return (
    <Card title="Reports, revision and alerts">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field id="s-strong" label="Strong at accuracy ≥ (%)">
          <Input id="s-strong" type="number" value={f.strong} onChange={set("strong")} />
        </Field>
        <Field id="s-weak" label="Weak below accuracy (%)">
          <Input id="s-weak" type="number" value={f.weak} onChange={set("weak")} />
        </Field>
        <Field id="s-guess" label="Probable guess if answered within (seconds)">
          <Input id="s-guess" type="number" value={f.guess} onChange={set("guess")} />
        </Field>
        <Field id="s-long" label="“Took too long” at expected time ×">
          <Input id="s-long" type="number" step="0.1" value={f.tooLong} onChange={set("tooLong")} />
        </Field>
        <Field id="s-days" label="Spaced revision after (days)" hint="e.g. 1, 3, 7, 21, 45">
          <Input id="s-days" value={f.days} onChange={set("days")} />
        </Field>
        <Field id="s-rs" label="Suggested revision time">
          <Input id="s-rs" type="time" value={f.revStart} onChange={set("revStart")} />
        </Field>
        <Field id="s-rm" label="Suggested revision length (min)">
          <Input id="s-rm" type="number" value={f.revMinutes} onChange={set("revMinutes")} />
        </Field>
        <Field id="s-ls" label="Flag “behind on syllabus” below (%)">
          <Input id="s-ls" type="number" value={f.lowSyl} onChange={set("lowSyl")} />
        </Field>
        <Field id="s-la" label="Flag “not following timetable” below (%)">
          <Input id="s-la" type="number" value={f.lowAdh} onChange={set("lowAdh")} />
        </Field>
        <Field id="s-w" label="Timetable window (days)">
          <Input id="s-w" type="number" value={f.window} onChange={set("window")} />
        </Field>
        <Field id="s-sn" label="Delete reviewed webcam snapshots after (days)">
          <Input id="s-sn" type="number" value={f.snapshot} onChange={set("snapshot")} />
        </Field>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Button onClick={save}>Save settings</Button>
      </div>
      {msg && (
        <div className="mt-3">
          <Alert kind={msg.kind}>{msg.text}</Alert>
        </div>
      )}
    </Card>
  );
}
