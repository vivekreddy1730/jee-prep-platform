import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { Card, PageHeader } from "@/components/ui";
import { Stat } from "@/components/charts";
import { requirePage, studentId } from "@/lib/auth/guard";
import { dayStats, streak } from "@/lib/activity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/format";
import { addDays } from "@/core/trackers";
import { mondayOf, type WeeklyReport } from "@/lib/weekly";
import { HoursChart } from "./HoursChart";
import { WeeklyReportCard } from "./WeeklyReportCard";

export const metadata: Metadata = { title: "Progress" };
export const dynamic = "force-dynamic";

export default async function ProgressPage() {
  const ctx = await requirePage("student", "admin");
  const sid = ctx.profile.role === "student" ? ctx.userId : await studentId();
  if (!sid) return null;
  const today = todayIST();
  const from = addDays(today, -89);
  const [days, st, { data: weekly }] = await Promise.all([
    dayStats(from, today, sid),
    streak(sid),
    supabaseAdmin().from("weekly_reports").select("week_start, content").eq("student_id", sid).order("week_start", { ascending: false }).limit(8),
  ]);
  const h = (m: number) => Math.round(m / 6) / 10;
  const last7 = days.slice(-7);
  const last30 = days.slice(-30);
  const weeks = new Map<string, { study: number; target: number; quizzes: number }>();
  for (const d of days) {
    const w = mondayOf(d.date);
    const x = weeks.get(w) ?? { study: 0, target: 0, quizzes: 0 };
    x.study += d.studyMinutes;
    x.target += d.targetMinutes;
    x.quizzes += d.quizzes;
    weeks.set(w, x);
  }
  const months = new Map<string, { study: number; target: number }>();
  for (const d of days) {
    const m = d.date.slice(0, 7);
    const x = months.get(m) ?? { study: 0, target: 0 };
    x.study += d.studyMinutes;
    x.target += d.targetMinutes;
    months.set(m, x);
  }
  const firstLogins = last7.filter((d) => d.firstSeen).map((d) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).format(new Date(d.firstSeen!)));

  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Progress" subtitle="Study hours, streak, app time and the weekly improvement report." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Current streak" value={`🔥 ${st.current}`} hint={`best ${st.best} days`} />
        <Stat label="Study this week" value={`${h(last7.reduce((a, d) => a + d.studyMinutes, 0))} h`} hint={`target ${h(last7.reduce((a, d) => a + d.targetMinutes, 0))} h`} />
        <Stat label="Quizzes this week" value={last7.reduce((a, d) => a + d.quizzes, 0)} />
        <Stat label="App time this week" value={`${h(last7.reduce((a, d) => a + d.activeMinutes, 0) )} h`} hint={firstLogins.length ? `first login today ${firstLogins[firstLogins.length - 1] ?? "—"}` : undefined} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Daily study hours (last 30 days)">
          <HoursChart bars={last30.map((d) => ({ label: d.date.slice(8), value: h(d.studyMinutes), target: h(d.targetMinutes), good: d.qualifies }))} />
          <p className="mt-1 text-xs text-muted">Green = streak day (daily quiz done + target hours). Line = target.</p>
        </Card>
        <Card title="Weekly study hours">
          <HoursChart bars={[...weeks.entries()].slice(-10).map(([w, x]) => ({ label: w.slice(5), value: h(x.study), target: h(x.target), good: x.study >= x.target * 0.9 }))} />
        </Card>
        <Card title="Monthly study hours">
          <HoursChart bars={[...months.entries()].map(([m, x]) => ({ label: new Date(m + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }), value: h(x.study), target: h(x.target), good: x.study >= x.target * 0.9 }))} />
        </Card>
        <Card title="Streak calendar (last 5 weeks)">
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
              <span key={i}>{d}</span>
            ))}
            {Array.from({ length: (new Date(st.calendar[0].date + "T00:00:00Z").getUTCDay() + 6) % 7 }).map((_, i) => (
              <span key={`pad${i}`} />
            ))}
            {st.calendar.map((d) => (
              <span key={d.date} title={d.date} className={`flex h-8 items-center justify-center rounded ${d.qualifies ? "bg-ok font-bold text-white" : d.date === today ? "border-2 border-brand" : "bg-bg"}`}>
                {Number(d.date.slice(8))}
              </span>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            {st.badges.map((b) => (
              <span key={b.days} className={`rounded-full border px-3 py-1 text-xs font-bold ${b.earned ? "border-mark bg-mark/10 text-mark" : "border-line text-muted"}`}>
                {b.earned ? "🏅" : "🔒"} {b.days}-day streak
              </span>
            ))}
          </div>
        </Card>
      </div>

      <Card title="Last 7 days" className="mt-4">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm [&_td]:border-t [&_td]:border-line [&_td]:px-2 [&_td]:py-1.5 [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left">
            <thead>
              <tr>
                <th>Day</th>
                <th>Study</th>
                <th>Target</th>
                <th>Slots ticked</th>
                <th>Daily quiz</th>
                <th>App time</th>
                <th>First seen</th>
                <th>Streak</th>
              </tr>
            </thead>
            <tbody>
              {[...last7].reverse().map((d) => (
                <tr key={d.date}>
                  <td>{new Date(d.date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</td>
                  <td>{h(d.studyMinutes)} h</td>
                  <td>{h(d.targetMinutes)} h</td>
                  <td>
                    {d.slotsDone} / {d.slotsPlanned}
                  </td>
                  <td>{d.quizDone ? "✓" : "—"}</td>
                  <td>{d.activeMinutes} min</td>
                  <td>{d.firstSeen ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).format(new Date(d.firstSeen)) : "—"}</td>
                  <td>{d.qualifies ? "🔥" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div id="weekly" className="mt-4">
        <WeeklyReportCard reports={((weekly ?? []) as { week_start: string; content: WeeklyReport }[]).map((w) => w.content)} canGenerate />
      </div>
    </AppShell>
  );
}
