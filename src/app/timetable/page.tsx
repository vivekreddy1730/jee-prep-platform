import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";
import { requirePage, studentId as findStudent } from "@/lib/auth/guard";
import { adherenceFor, listSuggestions, studentSlots, timetableFor } from "@/lib/trackers";
import { dayStats } from "@/lib/activity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/format";
import { addDays, expandSlots, weekdayOf } from "@/core/trackers";
import { TimetableView } from "./TimetableView";

export const metadata: Metadata = { title: "Timetable" };
export const dynamic = "force-dynamic";

export default async function TimetablePage({ searchParams }: { searchParams: Promise<{ week?: string; view?: string }> }) {
  const ctx = await requirePage("student", "admin", "faculty");
  const { week, view } = await searchParams;
  const sid = ctx.profile.role === "student" ? ctx.userId : await findStudent();
  if (!sid)
    return (
      <AppShell profile={ctx.profile}>
        <Alert>No student account yet.</Alert>
      </AppShell>
    );
  const readOnly = ctx.profile.role !== "student";
  const today = todayIST();
  const tabs = (
    <nav className="mb-4 flex gap-2" aria-label="View">
      <Link href="/timetable" aria-current={view !== "all" ? "page" : undefined} className={`min-h-tap rounded-lg border px-3 py-2 ${view !== "all" ? "border-brand bg-brand text-white dark:text-black" : "border-line bg-surface"}`}>
        Week
      </Link>
      <Link href="/timetable?view=all" aria-current={view === "all" ? "page" : undefined} className={`min-h-tap rounded-lg border px-3 py-2 ${view === "all" ? "border-brand bg-brand text-white dark:text-black" : "border-line bg-surface"}`}>
        Full plan (all days)
      </Link>
    </nav>
  );

  if (view === "all") {
    const { data: tpl } = await supabaseAdmin().from("timetable_templates").select("valid_from, valid_to").eq("is_active", true).order("valid_from").limit(1).maybeSingle();
    const from = tpl?.valid_from ?? today;
    const to = tpl?.valid_to ?? addDays(today, 30);
    const [stats, slots] = await Promise.all([dayStats(from, to < today ? to : to), studentSlots(sid, from, to)]);
    const days = expandSlots(slots, from, to);
    const h = (m: number) => Math.round(m / 6) / 10;
    const planned = stats.reduce((a, d) => a + d.plannedMinutes, 0);
    const actual = stats.filter((d) => d.date <= today).reduce((a, d) => a + d.studyMinutes, 0);
    const plannedSoFar = stats.filter((d) => d.date <= today).reduce((a, d) => a + d.plannedMinutes, 0);
    return (
      <AppShell profile={ctx.profile}>
        <PageHeader title="Timetable · full plan" subtitle={`${from} → ${to}`} />
        {tabs}
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
          <Card>
            <div className="text-sm text-muted">Planned (whole plan)</div>
            <div className="text-2xl font-bold">{h(planned)} h</div>
          </Card>
          <Card>
            <div className="text-sm text-muted">Planned so far</div>
            <div className="text-2xl font-bold">{h(plannedSoFar)} h</div>
          </Card>
          <Card>
            <div className="text-sm text-muted">Actual so far</div>
            <div className="text-2xl font-bold">{h(actual)} h</div>
          </Card>
        </div>
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm [&_td]:border-t [&_td]:border-line [&_td]:px-2 [&_td]:py-1.5 [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Focus</th>
                  <th>Planned</th>
                  <th>Actual</th>
                  <th>Slots</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d, i) => {
                  const s = stats.find((x) => x.date === d.date);
                  const exam = d.slots.find((x) => x.slot.virtual);
                  const focus = [...new Set(d.slots.filter((x) => x.slot.activity === "study").map((x) => String((x.slot as { title?: string }).title ?? "").split(":")[0]))].slice(0, 3);
                  return (
                    <tr key={d.date} className={d.date === today ? "bg-brand/5" : ""}>
                      <td className="whitespace-nowrap">
                        <Link className="underline" href={`/timetable?week=${d.date}`}>
                          Day {i + 1} · {new Date(d.date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
                        </Link>
                      </td>
                      <td>
                        {exam && <Badge tone="bad">{String((exam.slot as { title?: string }).title)}</Badge>} {focus.join(" · ")}
                      </td>
                      <td>{s ? h(s.plannedMinutes) : 0} h</td>
                      <td>{d.date <= today && s ? `${h(s.studyMinutes)} h` : "—"}</td>
                      <td>{s ? `${s.slotsDone}/${s.slotsPlanned}` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </AppShell>
    );
  }

  const anchor = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : today;
  const monday = addDays(anchor, -((weekdayOf(anchor) + 6) % 7));
  const [tt, recent, suggestions] = await Promise.all([timetableFor(sid, monday, addDays(monday, 6)), adherenceFor(sid, 14), readOnly ? Promise.resolve([]) : listSuggestions(sid)]);
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title={readOnly ? "Her timetable" : "My timetable"} subtitle="Weekend exams from the calendar replace the Saturday-evening buffer and Sunday test slot." />
      {tabs}
      <TimetableView days={tt.days} weekStats={tt.stats} recent={recent} suggestions={suggestions} today={today} monday={monday} readOnly={readOnly} studentParam={null} />
    </AppShell>
  );
}
