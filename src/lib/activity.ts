import "server-only";
/**
 * Daily activity, study hours and the streak.
 *   * A day counts towards the streak when she finishes that day's revision quiz AND studies at least
 *     the target hours (default 4.5 on weekdays, 9.5 on Sundays, capped at what the timetable plans that day).
 *   * Study hours for a day = the larger of (study-timer minutes) and (timetable slots logged done/partly),
 *     so running the timer during a slot never counts twice.
 */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/format";
import { studentId } from "@/lib/auth/guard";
import { addDays, dateRange, expandSlots, TRACKED, weekdayOf } from "@/core/trackers";
import { minutesBetween } from "@/core/importers/timetable";
import { studentSlots } from "@/lib/trackers";

let settingsCache: { at: number; value: Record<string, unknown> } | null = null;
/** Coach saves call this so new settings show at once (otherwise cached for 30 s). */
export function clearStudentSettingsCache() {
  settingsCache = null;
}

export async function studentSettings() {
  if (!settingsCache || Date.now() - settingsCache.at > 30_000) {
    const { data } = await supabaseAdmin().from("app_settings").select("value").eq("key", "student").maybeSingle();
    settingsCache = { at: Date.now(), value: (data?.value ?? {}) as Record<string, unknown> };
  }
  const data = { value: settingsCache.value };
  const v = (data?.value ?? {}) as Record<string, unknown>;
  return {
    weekdayHours: Number(v.streak_hours_weekday ?? 4.5),
    sundayHours: Number(v.streak_hours_sunday ?? 9.5),
    jeeMainDate: String(v.jee_main_date ?? "2028-01-21"),
    jeeAdvancedDate: String(v.jee_advanced_date ?? "2028-05-21"),
    studentName: String(v.student_name ?? "Student"),
  };
}

/** Records that the student is using the app now (login or a 60-second heartbeat). */
export async function touchActivity(opts: { login?: boolean; activeSeconds?: number } = {}, explicitStudentId?: string) {
  const sid = await studentId(explicitStudentId);
  if (!sid) return;
  const db = supabaseAdmin();
  const day = todayIST();
  const { data: row } = await db.from("daily_activity").select("*").eq("student_id", sid).eq("day", day).maybeSingle();
  const now = new Date().toISOString();
  if (!row) {
    await db.from("daily_activity").insert({ student_id: sid, day, first_seen_at: now, last_seen_at: now, active_seconds: Math.min(opts.activeSeconds ?? 0, 120), logins: opts.login ? 1 : 0 });
    return;
  }
  await db
    .from("daily_activity")
    .update({
      last_seen_at: now,
      active_seconds: row.active_seconds + Math.max(0, Math.min(opts.activeSeconds ?? 0, 120)),
      logins: row.logins + (opts.login ? 1 : 0),
    })
    .eq("student_id", sid)
    .eq("day", day);
}

export interface DayStats {
  date: string;
  plannedMinutes: number;
  targetMinutes: number;
  timerMinutes: number;
  slotMinutes: number;
  studyMinutes: number;
  slotsDone: number;
  slotsPlanned: number;
  quizDone: boolean;
  quizzes: number;
  activeMinutes: number;
  firstSeen: string | null;
  qualifies: boolean;
}

/** Per-day study, quiz and activity figures between two IST dates (inclusive). */
export async function dayStats(from: string, to: string, explicitStudentId?: string): Promise<DayStats[]> {
  const db = supabaseAdmin();
  const [sid, s] = await Promise.all([studentId(explicitStudentId), studentSettings()]);
  const fromTs = new Date(from + "T00:00:00+05:30").toISOString();
  const toTs = new Date(addDays(to, 1) + "T00:00:00+05:30").toISOString();
  const [sessions, logs, quizzes, activity, slots] = await Promise.all([
    sid ? db.from("study_sessions").select("started_at, minutes").eq("student_id", sid).gte("started_at", fromTs).lt("started_at", toTs) : Promise.resolve({ data: [] }),
    sid ? db.from("timetable_logs").select("slot_id, log_date, status, actual_minutes").eq("student_id", sid).gte("log_date", from).lte("log_date", to) : Promise.resolve({ data: [] }),
    sid ? db.from("quiz_attempts").select("submitted_at, quizzes!inner(kind, quiz_date)").eq("student_id", sid).not("submitted_at", "is", null).gte("submitted_at", fromTs).lt("submitted_at", toTs) : Promise.resolve({ data: [] }),
    sid ? db.from("daily_activity").select("*").eq("student_id", sid).gte("day", from).lte("day", to) : Promise.resolve({ data: [] }),
    sid ? studentSlots(sid, from, to) : Promise.resolve([]),
  ]);
  const istDay = (ts: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(ts));
  const days = expandSlots(slots, from, to);
  const slotById = new Map(slots.map((x) => [x.id, x]));
  return dateRange(from, to).map((date) => {
    const day = days.find((d) => d.date === date);
    const tracked = (day?.slots ?? []).filter((x) => TRACKED.includes(x.slot.activity) && !x.slot.virtual);
    const plannedMinutes = tracked.reduce((a, x) => a + x.minutes, 0);
    const timerMinutes = ((sessions.data ?? []) as { started_at: string; minutes: number | null }[]).filter((x) => istDay(x.started_at) === date).reduce((a, x) => a + (x.minutes ?? 0), 0);
    const dayLogs = ((logs.data ?? []) as { slot_id: string; log_date: string; status: string; actual_minutes: number | null }[]).filter((l) => l.log_date === date);
    let slotMinutes = 0;
    let slotsDone = 0;
    for (const l of dayLogs) {
      const sl = slotById.get(l.slot_id);
      const len = sl ? minutesBetween(sl.start, sl.end) : 0;
      if (l.status === "done") {
        slotMinutes += l.actual_minutes ?? len;
        slotsDone++;
      } else if (l.status === "partial") {
        slotMinutes += l.actual_minutes ?? Math.round(len / 2);
        slotsDone += 0.5;
      }
    }
    const dq = ((quizzes.data ?? []) as unknown as { submitted_at: string; quizzes: { kind: string; quiz_date: string | null } }[]).filter((q) => istDay(q.submitted_at) === date);
    const quizDone = dq.some((q) => q.quizzes.kind === "daily" && q.quizzes.quiz_date === date);
    const act = ((activity.data ?? []) as { day: string; active_seconds: number; first_seen_at: string }[]).find((a) => a.day === date);
    const configured = (weekdayOf(date) === 0 ? s.sundayHours : s.weekdayHours) * 60;
    const targetMinutes = plannedMinutes > 0 ? Math.min(configured, plannedMinutes) : configured;
    const studyMinutes = Math.max(timerMinutes, slotMinutes);
    return {
      date,
      plannedMinutes,
      targetMinutes,
      timerMinutes,
      slotMinutes,
      studyMinutes,
      slotsDone,
      slotsPlanned: tracked.length,
      quizDone,
      quizzes: dq.length,
      activeMinutes: Math.round((act?.active_seconds ?? 0) / 60),
      firstSeen: act?.first_seen_at ?? null,
      qualifies: quizDone && studyMinutes >= targetMinutes,
    };
  });
}

export interface Streak {
  current: number;
  best: number;
  today: DayStats;
  calendar: { date: string; qualifies: boolean }[];
  badges: { days: number; earned: boolean }[];
}

/** Current and best streak over the last 120 days. Today does not break the streak until it is over. */
export async function streak(explicitStudentId?: string): Promise<Streak> {
  const today = todayIST();
  const stats = await dayStats(addDays(today, -119), today, explicitStudentId);
  let best = 0;
  let run = 0;
  for (const d of stats) {
    run = d.qualifies ? run + 1 : d.date === today ? run : 0;
    best = Math.max(best, run);
  }
  let current = 0;
  for (let i = stats.length - 1; i >= 0; i--) {
    if (stats[i].qualifies) current++;
    else if (stats[i].date === today) continue;
    else break;
  }
  return {
    current,
    best: Math.max(best, current),
    today: stats[stats.length - 1],
    calendar: stats.slice(-35).map((d) => ({ date: d.date, qualifies: d.qualifies })),
    badges: [7, 14, 30].map((days) => ({ days, earned: Math.max(best, current) >= days })),
  };
}
