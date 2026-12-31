import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Badge, Card, LinkButton } from "@/components/ui";
import { Ring } from "@/components/Ring";
import { CountdownTiles } from "@/components/Countdown";
import { Icon } from "@/components/Icon";
import { requirePage } from "@/lib/auth/guard";
import { streak, studentSettings } from "@/lib/activity";
import { timetableFor, syllabusTree } from "@/lib/trackers";
import { upcomingTests } from "@/lib/next-test";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { fmtDateTime, todayIST } from "@/lib/format";
import { quoteFor } from "@/lib/quotes";
import { subjectName } from "@/lib/labels";
import { TodaySlots } from "./today/TodaySlots";
import { StudyTimer } from "./today/StudyTimer";
import { DailyQuizCard } from "./today/DailyQuizCard";

export const metadata: Metadata = { title: "Today" };
export const dynamic = "force-dynamic";

const daysUntil = (date: string, today: string) => Math.max(0, Math.round((Date.parse(date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000));
const TRACKED_KINDS = ["study", "revision", "test", "buffer"];

export default async function TodayPage() {
  const ctx = await requirePage();
  if (ctx.profile.role !== "student") redirect("/coach");
  const today = todayIST();
  const [settings, st, tt, tests, tree, daily] = await Promise.all([
    studentSettings(),
    streak(ctx.userId),
    timetableFor(ctx.userId, today, today),
    upcomingTests(ctx.userId, 2),
    syllabusTree(ctx.userId),
    supabaseAdmin().from("quizzes").select("id, quiz_attempts(correct, total, submitted_at)").eq("student_id", ctx.userId).eq("kind", "daily").eq("quiz_date", today).maybeSingle(),
  ]);
  const day = tt.days[0];
  const next = tests[0];
  const dq = daily.data as unknown as { id: string; quiz_attempts: { correct: number; total: number; submitted_at: string | null }[] } | null;
  const dqDone = dq?.quiz_attempts.find((a) => a.submitted_at) ?? null;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const studyH = Math.round(st.today.studyMinutes / 6) / 10;
  const targetH = Math.round(st.today.targetMinutes / 6) / 10;
  const focus = [...new Set(day.slots.filter((s) => s.slot.activity === "study").map((s) => s.slot.title.split(":")[0].trim()))];
  const nextTestDate = next ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(next.startsAt)) : null;
  const revisionsDue = tree.revisionsDue.length;

  const tracked = day.slots.filter((s) => TRACKED_KINDS.includes(s.slot.activity) && !(s.slot as { virtual?: boolean }).virtual);
  const slotsDone = tracked.filter((s) => s.log && s.log.status !== "skipped").length;
  const mission = [
    { label: "Daily quiz", done: !!dqDone, icon: "zap" },
    { label: `${targetH} h study`, done: targetH > 0 && studyH >= targetH, icon: "clock" },
    { label: `Slots ${slotsDone}/${tracked.length}`, done: tracked.length > 0 && slotsDone >= tracked.length, icon: "check" },
  ];
  const missionDone = mission.filter((m) => m.done).length;
  const daysMain = daysUntil(settings.jeeMainDate, today);
  const daysAdv = daysUntil(settings.jeeAdvancedDate, today);
  const nextBadge = st.badges.find((b) => !b.earned);
  const hoursPct = targetH ? Math.min(100, (studyH / targetH) * 100) : 0;

  return (
    <AppShell profile={ctx.profile}>
      {/* Academic Summary Header */}
      <section className="card mb-5 p-5 sm:p-6">
        <div className="grid gap-5 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
              {greet}, {settings.studentName}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-muted sm:text-base">“{quoteFor(today)}”</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="rounded-md border border-line bg-surface2 px-2.5 py-1 text-xs font-semibold text-fg">Target: IIT 2028</span>
              <span className="rounded-md border border-line bg-surface2 px-2.5 py-1 text-xs font-semibold tabular-nums text-muted">JEE Advanced in {daysAdv} days</span>
            </div>
          </div>
          <div className="flex items-center justify-center rounded-xl border border-line bg-surface2 px-6 py-4 text-center">
            <div>
              <div className="text-4xl font-bold tabular-nums leading-none text-brand">{daysMain}</div>
              <div className="mt-1 text-xs font-semibold uppercase tracking-wider text-muted">Days to JEE Main</div>
            </div>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4">
          <div className="rounded-lg border border-line bg-surface2/60 p-3 text-center">
            <div className="text-xl font-bold tabular-nums text-fg sm:text-2xl">{nextTestDate ? daysUntil(nextTestDate, today) : "—"}</div>
            <div className="text-xs font-medium text-muted">Days to next exam</div>
          </div>
          <div className="rounded-lg border border-line bg-surface2/60 p-3 text-center">
            <div className="text-xl font-bold tabular-nums text-fg sm:text-2xl">{st.current}</div>
            <div className="text-xs font-medium text-muted">Day streak · best {st.best}</div>
          </div>
          <div className="rounded-lg border border-line bg-surface2/60 p-3 text-center">
            <div className="text-xl font-bold tabular-nums text-fg sm:text-2xl">
              {studyH}
              <span className="text-sm font-medium text-muted"> / {targetH}h</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-brand" style={{ width: `${hoursPct}%` }} />
            </div>
            <div className="mt-1 text-xs font-medium text-muted">Hours studied today</div>
          </div>
        </div>
      </section>

      {/* Today's mission */}
      <section className="card mb-5 p-4 sm:p-5" aria-label="Today's mission">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface2 text-brand">
              <Icon name="target" className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-fg">Today&apos;s mission</h2>
              <p className="text-sm text-muted">{missionDone === 3 ? "All three targets completed." : `${missionDone} of 3 complete`}</p>
            </div>
          </div>
          <div className="text-2xl font-bold tabular-nums text-brand">{Math.round((missionDone / 3) * 100)}%</div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface2">
          <div className="h-full rounded-full bg-brand" style={{ width: `${(missionDone / 3) * 100}%` }} />
        </div>
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {mission.map((m) => (
            <li key={m.label} className={`flex items-center gap-2 rounded-lg border p-2.5 text-sm font-medium ${m.done ? "border-ok/40 bg-ok/10 text-ok" : "border-line bg-surface2/50 text-fg"}`}>
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${m.done ? "bg-ok text-white" : "bg-line/70 text-muted"}`}>
                <Icon name={m.done ? "check" : m.icon} className="h-3.5 w-3.5" strokeWidth={2.4} />
              </span>
              <span className="min-w-0 truncate">{m.label}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="stagger grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {next && (
            <section className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="bg-grad flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-lg">
                    <Icon name="exam" className="h-6 w-6" />
                  </span>
                  <div>
                    <div className="text-xs font-bold uppercase tracking-widest text-brand">Next exam</div>
                    <h2 className="text-xl font-extrabold">{next.title}</h2>
                    <p className="text-sm text-muted">
                      {fmtDateTime(next.startsAt)} · {next.durationMinutes / 60} h{next.target ? ` · target ${next.target}` : ""}
                      {next.level ? ` · level ${next.level}` : ""}
                    </p>
                  </div>
                </div>
                {next.attempt?.status === "in_progress" ? (
                  <LinkButton href={`/exam/${next.attempt.id}`} variant="ok">
                    Continue exam
                  </LinkButton>
                ) : next.status === "draft" ? (
                  <Badge>Paper coming soon</Badge>
                ) : (
                  <LinkButton href={`/tests/${next.id}`}>{Date.parse(next.startsAt) <= Date.now() ? "Start exam" : "Instructions"}</LinkButton>
                )}
              </div>
              {Date.parse(next.startsAt) > Date.now() && (
                <div className="mt-4">
                  <CountdownTiles to={next.startsAt} />
                </div>
              )}
              {next.chapters.length > 0 && (
                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between text-sm">
                    <span>
                      Syllabus ready: <b>{next.completed}</b> of {next.chapters.length} chapters
                    </span>
                    <b className="text-ok">{Math.round((next.completed / next.chapters.length) * 100)}%</b>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-surface2">
                    <div className="bg-grad-ok h-full rounded-full" style={{ width: `${(next.completed / next.chapters.length) * 100}%` }} />
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {next.chapters.filter((c) => c.isNew || next.chapters.length <= 12).map((c) => (
                      <li key={c.id}>
                        <Badge tone={c.done ? "ok" : c.status === "needs_restudy" ? "bad" : "neutral"}>
                          {c.done ? "✓ " : ""}
                          {subjectName(c.subject).slice(0, 4)} · {c.name.replace(/\s*\(.*\)$/, "")}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                  {next.chapters.length > 12 && <p className="mt-1 text-xs text-muted">Showing the new chapters; this test also covers everything studied so far.</p>}
                </div>
              )}
            </section>
          )}

          <Card title={`Today's timetable${focus.length ? ` · ${focus.slice(0, 3).join(", ")}` : ""}`}>
            <TodaySlots date={today} slots={day.slots.map((s) => ({ ...s.slot, minutes: s.minutes, log: s.log ? { status: s.log.status, actualMinutes: s.log.actualMinutes } : null }))} />
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              <Link href="/timetable" className="inline-flex items-center gap-1 font-semibold text-brand">
                Week & 57-day view <Icon name="arrow" className="h-4 w-4" />
              </Link>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <DailyQuizCard quizId={dq?.id ?? null} done={dqDone ? { correct: dqDone.correct, total: dqDone.total } : null} />
          <Card title="Study time today">
            <div className="flex items-center gap-4">
              <Ring value={hoursPct} label="Hours" sub={`${studyH} of ${targetH} h`} tone={studyH >= targetH ? "ok" : "mark"} size={96} />
              <p className="text-sm text-muted">Ticked slots and the timer both count (not twice). Every focused hour takes you closer to IIT!</p>
            </div>
            <StudyTimer />
          </Card>
          <Card title="Streak & badges">
            <div className="mb-3 flex items-center gap-3">
              <span className="bg-grad-fire flex h-14 w-14 items-center justify-center rounded-2xl text-3xl shadow-lg">
                <span className="flame">🔥</span>
              </span>
              <div>
                <div className="text-2xl font-extrabold">{st.current} days</div>
                <div className="text-sm text-muted">{nextBadge ? `${Math.max(0, nextBadge.days - st.current)} more for the ${nextBadge.days}-day badge` : "All badges earned — legend!"}</div>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5" aria-label="Last 5 weeks">
              {st.calendar.map((d) => (
                <span
                  key={d.date}
                  title={`${d.date}: ${d.qualifies ? "streak day" : "not counted"}`}
                  className={`aspect-square rounded-md ${d.qualifies ? "bg-grad-fire shadow-[0_0_8px_rgb(var(--gold)/0.6)]" : d.date === today ? "border-2 border-brand bg-surface2" : "bg-surface2"}`}
                />
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {st.badges.map((b) => (
                <span
                  key={b.days}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold ${b.earned ? "bg-grad-fire text-white shadow-[0_6px_16px_-6px_rgb(var(--gold))]" : "border border-line text-muted"}`}
                >
                  <Icon name={b.earned ? "medal" : "lock"} className="h-4 w-4" /> {b.days}-day
                </span>
              ))}
            </div>
          </Card>
          <Card title="Syllabus">
            <div className="flex justify-around">
              {tree.subjects.map((s) => (
                <Ring key={s.code} value={s.percent} size={76} stroke={8} label={s.name} tone={s.code === "PHY" ? "brand" : s.code === "CHE" ? "ok" : "mark"} />
              ))}
            </div>
            <p className="mt-3 text-sm">
              Overall <b className="text-grad text-base">{tree.overallPercent}%</b>
              {revisionsDue ? (
                <>
                  {" "}
                  ·{" "}
                  <Link href="/syllabus" className="font-semibold text-brand">
                    {revisionsDue} revision{revisionsDue === 1 ? "" : "s"} due
                  </Link>
                </>
              ) : null}
            </p>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
