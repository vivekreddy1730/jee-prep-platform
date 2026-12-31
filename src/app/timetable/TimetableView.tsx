"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Input } from "@/components/ui";
import { Stat } from "@/components/charts";
import { api } from "@/lib/client-api";
import { fmtDay, fmtTime } from "@/lib/format";
import { subjectName } from "@/lib/labels";
import { addDays, TRACKED, type AdherenceStats } from "@/core/trackers";
import type { Suggestion, TimetableDay } from "@/lib/trackers";

const ACT: Record<string, { label: string; cls: string }> = {
  study: { label: "Study", cls: "border-l-brand" },
  revision: { label: "Revision", cls: "border-l-mark" },
  test: { label: "Test", cls: "border-l-bad" },
  buffer: { label: "Buffer", cls: "border-l-amber-500" },
  college: { label: "College", cls: "border-l-line" },
  routine: { label: "Routine", cls: "border-l-line" },
  break: { label: "Break", cls: "border-l-line" },
};

type LogStatus = "done" | "partial" | "skipped";

export function TimetableView({
  days: initialDays,
  weekStats,
  recent,
  suggestions: initialSuggestions,
  today,
  monday,
  readOnly,
  studentParam,
}: {
  days: TimetableDay[];
  weekStats: AdherenceStats;
  recent: AdherenceStats;
  suggestions: Suggestion[];
  today: string;
  monday: string;
  readOnly: boolean;
  studentParam: string | null;
}) {
  const router = useRouter();
  const [days, setDays] = useState(initialDays);
  const [suggestions, setSuggestions] = useState(initialSuggestions);
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState(initialDays.some((d) => d.date === today) ? today : initialDays[0]?.date);
  const [err, setErr] = useState("");
  useEffect(() => setDays(initialDays), [initialDays]);

  const q = (w: string) => `?week=${w}${studentParam ? `&student=${studentParam}` : ""}`;
  const day = days.find((d) => d.date === selected);
  const visible = (day?.slots ?? []).filter((s) => showAll || TRACKED.includes(s.slot.activity));

  async function log(date: string, slotId: string, status: LogStatus | null, minutes?: number) {
    setErr("");
    try {
      if (status === null) await api(`/api/timetable/slots/${slotId}/log?date=${date}`, { method: "DELETE" });
      else await api(`/api/timetable/slots/${slotId}/log`, { method: "PUT", json: { date, status, actualMinutes: minutes ?? null } });
      setDays((all) =>
        all.map((d) =>
          d.date !== date
            ? d
            : { ...d, slots: d.slots.map((s) => (s.slot.id !== slotId ? s : { ...s, log: status === null ? null : { slotId, date, status, actualMinutes: minutes ?? null } })) },
        ),
      );
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function decide(s: Suggestion, action: "accept" | "dismiss") {
    setErr("");
    try {
      await api(`/api/timetable/suggestions/${s.id}/${action}`, { method: "POST", json: {} });
      setSuggestions((all) => all.filter((x) => x.id !== s.id));
      if (action === "accept") router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function removePersonal(slotId: string) {
    if (!confirm("Remove this revision slot from your timetable?")) return;
    await api(`/api/timetable/slots/${slotId}`, { method: "DELETE" });
    router.refresh();
  }

  const empty = days.every((d) => d.slots.length === 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Followed (last 14 days)" value={recent.percent === null ? "—" : `${recent.percent}%`} hint={`${Math.round(recent.actualMinutes / 6) / 10} of ${Math.round(recent.plannedMinutes / 6) / 10} h`} />
        <Stat label="Streak" value={`${recent.streak} day${recent.streak === 1 ? "" : "s"}`} hint="Days with half or more done" />
        <Stat label="This week" value={weekStats.percent === null ? "—" : `${weekStats.percent}%`} hint={`${weekStats.loggedSlots} of ${weekStats.plannedSlots} slots logged`} />
        <Stat label="Study planned this week" value={`${Math.round(days.reduce((a, d) => a + d.slots.filter((s) => TRACKED.includes(s.slot.activity)).reduce((b, s) => b + s.minutes, 0), 0) / 6) / 10} h`} />
      </div>

      {!readOnly && suggestions.length > 0 && (
        <Card title={`Suggested revision slots (${suggestions.length})`}>
          <div id="suggestions" className="space-y-2">
            <p className="text-sm text-muted">From your test reports. Nothing is added to your timetable until you accept.</p>
            {suggestions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{s.title}</div>
                  <div className="text-sm text-muted">{s.reason}</div>
                  <div className="text-sm">
                    {fmtDay(s.proposed.date)} · {fmtTime(s.proposed.start)}–{fmtTime(s.proposed.end)}
                    {s.proposed.buffer ? " · in your buffer/revision slot" : ""}
                  </div>
                </div>
                <Button variant="ok" onClick={() => decide(s, "accept")}>
                  Add to timetable
                </Button>
                <Button variant="ghost" onClick={() => decide(s, "dismiss")}>
                  No thanks
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Link href={q(addDays(monday, -7))} className="min-h-tap rounded-lg border border-line bg-surface px-3 py-2">
          ← Previous week
        </Link>
        <Link href={q(today)} className="min-h-tap rounded-lg border border-line bg-surface px-3 py-2">
          This week
        </Link>
        <Link href={q(addDays(monday, 7))} className="min-h-tap rounded-lg border border-line bg-surface px-3 py-2">
          Next week →
        </Link>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Show college, routine and breaks
        </label>
      </div>

      {empty ? (
        <Alert>No timetable for this week. Your institute uploads the timetable under Admin → Timetable.</Alert>
      ) : (
        <>
          <div className="grid grid-cols-7 gap-1" role="tablist" aria-label="Day">
            {days.map((d) => {
              const tracked = d.slots.filter((s) => TRACKED.includes(s.slot.activity));
              const done = tracked.filter((s) => s.log?.status === "done" || s.log?.status === "partial").length;
              const isToday = d.date === today;
              return (
                <button
                  key={d.date}
                  type="button"
                  role="tab"
                  aria-selected={selected === d.date}
                  onClick={() => setSelected(d.date)}
                  className={`flex min-h-tap flex-col items-center rounded-lg border px-1 py-2 text-xs sm:text-sm ${selected === d.date ? "border-brand bg-brand text-white dark:text-black" : "border-line bg-surface"}`}
                >
                  <span className="font-semibold">{fmtDay(d.date).split(",")[0]}</span>
                  <span>{fmtDay(d.date).split(",")[1]}</span>
                  <span className="mt-0.5 tabular-nums">
                    {tracked.length ? `${done}/${tracked.length}` : "—"}
                    {isToday ? " •" : ""}
                  </span>
                </button>
              );
            })}
          </div>
          {err && <Alert kind="error">{err}</Alert>}
          <Card title={day ? `${fmtDay(day.date)}${day.date === today ? " (today)" : ""}` : ""}>
            {visible.length === 0 ? (
              <p className="text-muted">Nothing planned{showAll ? "" : " (study slots)"}.</p>
            ) : (
              <ol className="space-y-2">
                {visible.map(({ slot, minutes, log: lg }) => {
                  const canLog = !readOnly && !slot.virtual && TRACKED.includes(slot.activity) && day!.date <= today && day!.date >= addDays(today, -14);
                  return (
                    <li key={slot.id} className={`rounded-lg border border-line border-l-4 bg-surface p-3 ${ACT[slot.activity]?.cls ?? ""}`}>
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <b className="tabular-nums">
                          {fmtTime(slot.start)}–{fmtTime(slot.end)}
                        </b>
                        <Badge tone={slot.activity === "test" ? "bad" : slot.activity === "revision" ? "mark" : slot.activity === "study" ? "brand" : "neutral"}>{ACT[slot.activity]?.label}</Badge>
                        {slot.subject && <Badge>{subjectName(slot.subject)}</Badge>}
                        {slot.personal && <Badge tone="mark">Added by you</Badge>}
                        <span className="text-muted">{minutes} min</span>
                        {lg && <Badge tone={lg.status === "done" ? "ok" : lg.status === "partial" ? "brand" : "bad"}>{lg.status === "done" ? "Done ✓" : lg.status === "partial" ? "Partly done" : "Skipped"}</Badge>}
                      </div>
                      <div className="mt-1 font-medium">{slot.title}</div>
                      {(slot.details || slot.target) && (
                        <div className="text-sm text-muted">
                          {slot.details}
                          {slot.target && <> · Target: {slot.target}</>}
                        </div>
                      )}
                      {slot.chapter && <div className="text-xs text-muted">Chapter: {slot.chapter}</div>}
                      {slot.virtual && (slot as { testId?: string }).testId && (
                        <Link href={`/tests/${(slot as { testId?: string }).testId}`} className="mt-1 inline-block text-sm font-semibold text-brand underline">
                          {slot.notes ? `${slot.notes} · ` : ""}Open the exam
                        </Link>
                      )}
                      {canLog && <LogButtons current={lg?.status ?? null} minutes={minutes} onLog={(st, m) => log(day!.date, slot.id, st, m)} />}
                      {!readOnly && slot.personal && (
                        <Button variant="ghost" className="mt-1 text-sm" onClick={() => removePersonal(slot.id)}>
                          Remove this slot
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </>
      )}
      {recent.byDay.length > 0 && (
        <Card title="Last 14 days">
          <div className="flex h-28 items-end gap-1" role="img" aria-label="Daily adherence for the last 14 days">
            {recent.byDay.map((d) => (
              <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end" title={`${d.date}: ${d.percent ?? "-"}%`}>
                <span className="text-[10px] tabular-nums text-muted">{d.percent ?? ""}</span>
                <div className={`w-full rounded-t ${d.percent === null ? "bg-bg" : d.percent >= 50 ? "bg-ok" : "bg-bad"}`} style={{ height: `${d.percent ?? 4}%`, minHeight: 3 }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-1">
            {recent.byDay.map((d) => (
              <span key={d.date} className="flex-1 text-center text-[10px] text-muted">
                {d.date.slice(8)}
              </span>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function LogButtons({ current, minutes, onLog }: { current: LogStatus | null; minutes: number; onLog: (s: LogStatus | null, m?: number) => void }) {
  const [partial, setPartial] = useState(false);
  const [mins, setMins] = useState(Math.round(minutes / 2));
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Button variant={current === "done" ? "ok" : "secondary"} onClick={() => onLog(current === "done" ? null : "done")} aria-pressed={current === "done"}>
        ✓ Done
      </Button>
      <Button variant={current === "partial" ? "primary" : "secondary"} onClick={() => setPartial(!partial)} aria-pressed={current === "partial"}>
        Partly
      </Button>
      <Button variant={current === "skipped" ? "danger" : "secondary"} onClick={() => onLog(current === "skipped" ? null : "skipped")} aria-pressed={current === "skipped"}>
        Skipped
      </Button>
      {partial && (
        <span className="flex items-center gap-2">
          <label className="text-sm" htmlFor="mins">
            Minutes studied
          </label>
          <Input id="mins" type="number" min={0} max={minutes} value={mins} onChange={(e) => setMins(Number(e.target.value))} className="w-24" />
          <Button
            onClick={() => {
              onLog("partial", Math.max(0, Math.min(minutes, mins)));
              setPartial(false);
            }}
          >
            Save
          </Button>
        </span>
      )}
    </div>
  );
}
