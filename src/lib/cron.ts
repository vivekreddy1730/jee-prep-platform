import "server-only";
/**
 * Scheduled jobs (GitHub Actions or any cron, with the x-cron-secret header). All idempotent.
 *   reminders      (morning + evening): tests today/tomorrow, today's plan + daily quiz, revisions due,
 *                  error-notebook revisits, and an evening "streak at risk" nudge
 *   weekly-digest  (Sunday night): builds the weekly improvement report
 *   retention      (daily): old notifications, reviewed webcam photos older than the window
 */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { notify } from "@/lib/notify";
import { studentSlots } from "@/lib/trackers";
import { dayStats } from "@/lib/activity";
import { ensureDailyQuiz } from "@/lib/quiz";
import { mondayOf, saveWeeklyReport } from "@/lib/weekly";
import { fmtDateTime, fmtTime, todayIST } from "@/lib/format";
import { addDays, expandSlots, TRACKED } from "@/core/trackers";

async function activeStudentIds(): Promise<string[]> {
  const { data } = await supabaseAdmin().from("profiles").select("id").eq("role", "student").eq("is_active", true);
  return (data ?? []).map((s) => s.id);
}

export async function runReminders() {
  const db = supabaseAdmin();
  const sids = await activeStudentIds();
  if (!sids.length) return { skipped: "no student account" };
  const today = todayIST();
  const hourIST = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const out: Record<string, number | string> = {};

  // Tests in the next 36 hours that have a paper (status scheduled).
  const now = new Date();
  const { data: tests } = await db
    .from("tests")
    .select("id, title, starts_at, status")
    .in("status", ["scheduled", "draft"])
    .gte("starts_at", now.toISOString())
    .lte("starts_at", new Date(now.getTime() + 36 * 3600_000).toISOString());
  out.tests = 0;
  for (const t of (tests ?? []) as { id: string; title: string; starts_at: string; status: string }[]) {
    if (t.status !== "scheduled") continue;
    out.tests = (out.tests as number) + (await notify(sids, {
      kind: "test_reminder",
      title: `Exam soon: ${t.title}`,
      body: `Starts ${fmtDateTime(t.starts_at)}. Use a laptop/PC, keep the camera ready, sign in 10 minutes early.`,
      link: `/tests/${t.id}`,
      dedupeKey: `test:${t.id}:${today}`,
      channels: { push: true, email: true },
    }));
  }

  if (hourIST < 12) {
    let plans = 0;
    let quizzes = 0;
    let revisions = 0;
    let errors = 0;
    for (const sId of sids) {
      const day = expandSlots(await studentSlots(sId, today, today), today, today)[0];
      const tracked = day.slots.filter((x) => TRACKED.includes(x.slot.activity));
      if (tracked.length) {
        const first = tracked[0].slot as { start: string; title?: string };
        plans += await notify([sId], {
          kind: "study_plan",
          title: `Today: ${tracked.length} study slots (${Math.round(tracked.reduce((a, x) => a + x.minutes, 0) / 6) / 10} h)`,
          body: `First at ${fmtTime(first.start)}: ${String(first.title ?? "").split(":")[0]}. Tick each slot when done.`,
          link: "/",
          dedupeKey: `plan:${today}`,
          channels: { push: true },
        });
      }
      try {
        await ensureDailyQuiz(today, sId);
        quizzes += await notify([sId], { kind: "daily_quiz", title: "Your daily revision quiz is ready", body: "10 questions from yesterday's topics. Open until midnight.", link: "/quiz", dedupeKey: `quiz:${today}`, channels: { push: true } });
      } catch {
        // Skip student if no bank/AI questions exist for their chapters yet.
      }
      const { data: due } = await db.from("chapter_progress").select("chapters(name)").eq("student_id", sId).eq("next_revision_on", today);
      const names = ((due ?? []) as unknown as { chapters: { name: string } | null }[]).map((d) => d.chapters?.name).filter(Boolean) as string[];
      if (names.length) revisions += await notify([sId], { kind: "revision_due", title: `Revise today: ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}`, link: "/syllabus", dedupeKey: `revise:${today}`, channels: { push: true } });
      const { count } = await db.from("mistake_notes").select("id", { count: "exact", head: true }).eq("student_id", sId).eq("resolved", false).lte("revisit_on", today);
      if (count) errors += await notify([sId], { kind: "mistake_revisit", title: `${count} question${count === 1 ? "" : "s"} to revisit in your Error Notebook`, link: "/errors", dedupeKey: `errors:${today}` });
    }
    out.students = sids.length;
    out.plan = plans;
    out.dailyQuiz = quizzes;
    out.revisions = revisions;
    out.errors = errors;
  } else {
    // Evening: streak at risk? (scoped per student)
    let nudged = 0;
    for (const sId of sids) {
      const [d] = await dayStats(today, today, sId);
      if (!d.qualifies) {
        const missing = [!d.quizDone ? "the daily quiz" : null, d.studyMinutes < d.targetMinutes ? `${Math.round((d.targetMinutes - d.studyMinutes) / 6) / 10} h more study` : null].filter(Boolean).join(" and ");
        nudged += await notify([sId], { kind: "streak", title: "Keep your streak alive today", body: `Still to do: ${missing}.`, link: "/", dedupeKey: `streak:${today}`, channels: { push: true } });
      }
    }
    if (nudged) out.streak = nudged;
  }
  return out;
}

export async function runWeeklyDigest() {
  const sids = await activeStudentIds();
  const weekStart = mondayOf(todayIST());
  let lastSource = "rules";
  for (const sId of sids) {
    const r = await saveWeeklyReport(weekStart, sId);
    lastSource = r.source;
    await notify([sId], { kind: "weekly_digest", title: "Your weekly improvement report is ready", body: r.message, link: "/progress#weekly", dedupeKey: `weekly:${r.weekStart}`, channels: { push: true } });
  }
  return { weekStart, students: sids.length, source: lastSource };
}

/** Housekeeping: old read notifications, rate-limit windows, reviewed webcam snapshots. */
export async function runRetention() {
  const db = supabaseAdmin();
  const { data: setting } = await db.from("app_settings").select("value").eq("key", "retention").maybeSingle();
  const days = Number((setting?.value as { snapshot_days?: number })?.snapshot_days ?? 30);
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const r1 = await db.from("notifications").delete({ count: "exact" }).not("read_at", "is", null).lt("created_at", new Date(Date.now() - 90 * 86_400_000).toISOString());
  const r2 = await db.from("rate_limits").delete({ count: "exact" }).lt("window_start", new Date(Date.now() - 86_400_000).toISOString());
  // Snapshots older than the window are deleted whether or not they were reviewed.
  const { data: old } = await db.from("violations").select("id, snapshot_path").not("snapshot_path", "is", null).lt("occurred_at", cutoff).limit(500);
  const paths = (old ?? []).filter((v) => v.snapshot_path);
  if (paths.length) {
    await db.storage.from("webcam-snapshots").remove(paths.map((p) => p.snapshot_path as string));
    await db.from("violations").update({ snapshot_path: null }).in("id", paths.map((p) => p.id));
  }
  return { notifications: r1.count ?? 0, rateLimits: r2.count ?? 0, snapshots: paths.length, windowDays: days, through: addDays(todayIST(), 0) };
}
