"use client";
import { useState } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { api } from "@/lib/client-api";

export function StudentSettings({ initial }: { initial: Record<string, unknown> }) {
  const [f, setF] = useState({
    student_name: String(initial.student_name ?? "Student"),
    streak_hours_weekday: String(initial.streak_hours_weekday ?? 4.5),
    streak_hours_sunday: String(initial.streak_hours_sunday ?? 9.5),
    jee_main_date: String(initial.jee_main_date ?? "2028-01-21"),
    jee_advanced_date: String(initial.jee_advanced_date ?? "2028-05-21"),
  });
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  async function save() {
    setMsg(null);
    try {
      await api("/api/admin/settings", {
        method: "PUT",
        json: { student: { ...f, streak_hours_weekday: Number(f.streak_hours_weekday), streak_hours_sunday: Number(f.streak_hours_sunday) } },
      });
      setMsg({ kind: "ok", text: "Saved." });
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    }
  }
  return (
    <Card title="Student, streak and countdowns">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field id="ss-name" label="Student's first name (shown on her Today screen)">
          <Input id="ss-name" value={f.student_name} onChange={set("student_name")} />
        </Field>
        <Field id="ss-wd" label="Streak: study hours needed Mon–Sat">
          <Input id="ss-wd" type="number" step="0.5" value={f.streak_hours_weekday} onChange={set("streak_hours_weekday")} />
        </Field>
        <Field id="ss-sun" label="Streak: study hours needed on Sunday" hint="Capped at what the timetable plans that day">
          <Input id="ss-sun" type="number" step="0.5" value={f.streak_hours_sunday} onChange={set("streak_hours_sunday")} />
        </Field>
        <Field id="ss-main" label="JEE Main 2028 date (countdown)" hint="Update when NTA announces it">
          <Input id="ss-main" type="date" value={f.jee_main_date} onChange={set("jee_main_date")} />
        </Field>
        <Field id="ss-adv" label="JEE Advanced 2028 date (countdown)">
          <Input id="ss-adv" type="date" value={f.jee_advanced_date} onChange={set("jee_advanced_date")} />
        </Field>
      </div>
      <Button className="mt-3" onClick={save}>
        Save
      </Button>
      {msg && (
        <div className="mt-3">
          <Alert kind={msg.kind}>{msg.text}</Alert>
        </div>
      )}
    </Card>
  );
}
