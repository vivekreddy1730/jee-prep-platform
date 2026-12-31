"use client";
/** Today's slots: tick Done / Partly / Skipped, live countdown to the next slot, exam slots link to the exam. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import { subjectName } from "@/lib/labels";

type Status = "done" | "partial" | "skipped";
interface Slot {
  id: string;
  start: string;
  end: string;
  activity: string;
  title: string;
  details: string;
  target: string;
  subject: string | null;
  minutes: number;
  virtual?: boolean;
  testId?: string;
  notes?: string;
  log: { status: Status; actualMinutes: number | null } | null;
}

const TRACK = new Set(["study", "revision", "test", "buffer"]);
const COLOR: Record<string, string> = { study: "border-l-brand", revision: "border-l-mark", test: "border-l-bad", buffer: "border-l-gold" };

function nowHM() {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
}

export function TodaySlots({ date, slots: initial }: { date: string; slots: Slot[] }) {
  const [slots, setSlots] = useState(initial);
  const [showAll, setShowAll] = useState(false);
  const [now, setNow] = useState(nowHM());
  const [err, setErr] = useState("");
  useEffect(() => {
    const id = setInterval(() => setNow(nowHM()), 20_000);
    return () => clearInterval(id);
  }, []);

  const visible = slots.filter((s) => showAll || TRACK.has(s.activity));
  const current = slots.find((s) => TRACK.has(s.activity) && s.start <= now && now < s.end);
  const next = slots.find((s) => TRACK.has(s.activity) && s.start > now);
  const toNext = next ? diffMin(now, next.start) : null;

  async function log(s: Slot, status: Status | null, minutes?: number) {
    setErr("");
    const prev = s.log;
    setSlots((all) => all.map((x) => (x.id === s.id ? { ...x, log: status ? { status, actualMinutes: minutes ?? null } : null } : x)));
    const res = status
      ? await fetch(`/api/timetable/slots/${s.id}/log`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, status, actualMinutes: minutes ?? null }) })
      : await fetch(`/api/timetable/slots/${s.id}/log?date=${date}`, { method: "DELETE" });
    if (!res.ok) {
      setSlots((all) => all.map((x) => (x.id === s.id ? { ...x, log: prev } : x)));
      setErr((await res.json().catch(() => null))?.error?.message ?? "Could not save. Check the internet and try again.");
    }
  }

  if (!slots.length) return <p className="text-muted">No timetable for today. Enjoy a lighter day — or revise from your Error Notebook.</p>;
  return (
    <div>
      <div className="mb-3 rounded-2xl border border-brand/30 bg-gradient-to-r from-brand/15 via-mark/10 to-brand2/10 p-3 text-sm" aria-live="polite">
        {current ? (
          <>
            <b>Now:</b> {current.title.split(":")[0]} <span className="text-muted">(until {fmtTime(current.end)})</span>
          </>
        ) : next ? (
          <>
            <b>Next slot in {toNext! >= 60 ? `${Math.floor(toNext! / 60)} h ${toNext! % 60} min` : `${toNext} min`}:</b> {next.title.split(":")[0]} at {fmtTime(next.start)}
          </>
        ) : (
          <b>All slots for today are over. Great work — tick anything you finished.</b>
        )}
      </div>
      {err && (
        <p role="alert" className="mb-2 text-sm text-bad">
          {err}
        </p>
      )}
      <ol className="space-y-2">
        {visible.map((s) => {
          const past = s.start <= now;
          return (
            <li key={s.id} className={`rounded-2xl border border-line border-l-4 p-3 transition ${COLOR[s.activity] ?? "border-l-line"} ${current?.id === s.id ? "bg-brand/10 ring-2 ring-brand/50" : "bg-surface2/40"}`}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <b className="tabular-nums">
                  {fmtTime(s.start)}–{fmtTime(s.end)}
                </b>
                {s.subject && <Badge tone="brand">{subjectName(s.subject)}</Badge>}
                {s.activity !== "study" && <Badge tone={s.activity === "test" ? "bad" : s.activity === "revision" ? "mark" : "neutral"}>{s.activity}</Badge>}
                {s.log && <Badge tone={s.log.status === "done" ? "ok" : s.log.status === "partial" ? "brand" : "bad"}>{s.log.status === "done" ? "Done ✓" : s.log.status === "partial" ? "Partly" : "Skipped"}</Badge>}
              </div>
              <div className="mt-1 font-medium">{s.title}</div>
              {(s.details || s.target) && (
                <div className="text-sm text-muted">
                  {s.details}
                  {s.target ? ` · 🎯 ${s.target}` : ""}
                </div>
              )}
              {s.virtual ? (
                <div className="mt-2 text-sm">
                  {s.notes ? <span className="text-muted">{s.notes}. </span> : null}
                  {s.testId && (
                    <Link href={`/tests/${s.testId}`} className="font-semibold text-brand underline">
                      Open the exam
                    </Link>
                  )}
                </div>
              ) : (
                TRACK.has(s.activity) && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <SlotButton on={s.log?.status === "done"} tone="ok" disabled={!past} onClick={() => log(s, s.log?.status === "done" ? null : "done")}>
                      ✓ Done
                    </SlotButton>
                    <SlotButton on={s.log?.status === "partial"} tone="brand" disabled={!past} onClick={() => log(s, s.log?.status === "partial" ? null : "partial", Math.round(s.minutes / 2))}>
                      ½ Partly
                    </SlotButton>
                    <SlotButton on={s.log?.status === "skipped"} tone="bad" disabled={!past} onClick={() => log(s, s.log?.status === "skipped" ? null : "skipped")}>
                      Skipped
                    </SlotButton>
                    {!past && <span className="self-center text-xs text-muted">Tick after it starts</span>}
                  </div>
                )
              )}
            </li>
          );
        })}
      </ol>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
        Show college, meals and breaks too
      </label>
    </div>
  );
}

function SlotButton({ on, tone, disabled, onClick, children }: { on: boolean; tone: "ok" | "brand" | "bad"; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  const active = { ok: "border-transparent bg-grad-ok text-white shadow-[0_6px_16px_-8px_rgb(var(--ok))]", brand: "border-transparent bg-grad text-white", bad: "border-bad bg-bad text-white" }[tone];
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} className={`btn-press min-h-tap rounded-xl border px-3 text-sm font-semibold transition disabled:opacity-40 ${on ? active : "border-line bg-surface hover:border-brand/60"}`}>
      {children}
    </button>
  );
}

function diffMin(a: string, b: string) {
  const [ah, am] = a.split(":").map(Number);
  const [bh, bm] = b.split(":").map(Number);
  return bh * 60 + bm - (ah * 60 + am);
}
