import "server-only";
/** The coming weekend test and how much of its syllabus she has completed (test_scope + chapter status). */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isDemoMode } from "@/lib/demo-mode";

export interface NextTest {
  id: string;
  title: string;
  code: string | null;
  startsAt: string;
  durationMinutes: number;
  status: string;
  target: number | null;
  level: number | null;
  syllabusNote: string | null;
  attempt: { id: string; status: string } | null;
  chapters: { id: string; name: string; subject: string; isNew: boolean; status: string; done: boolean }[];
  completed: number;
}

const DONE = new Set(["completed", "studied", "revised"]);

export async function upcomingTests(studentId: string, limit = 2): Promise<NextTest[]> {
  const db = supabaseAdmin();
  const demo = isDemoMode();
  let query = db
    .from("tests")
    .select("id, title, code, weekend, starts_at, closes_at, duration_minutes, status, target_score, level, syllabus_note, test_attempts(id, status, student_id)")
    .not("code", "is", null);
  if (!demo) {
    query = query.gte("starts_at", new Date(Date.now() - 4 * 3600_000).toISOString());
  }
  const { data: tests } = await query.order("starts_at").limit(limit + 2);
  const list = ((tests ?? []) as unknown as {
    id: string;
    title: string;
    code: string;
    weekend: string | null;
    starts_at: string;
    closes_at: string | null;
    duration_minutes: number;
    status: string;
    target_score: number | null;
    level: number | null;
    syllabus_note: string | null;
    test_attempts: { id: string; status: string; student_id: string }[];
  }[])
    .map((t) => ({ ...t, attempt: t.test_attempts.find((a) => a.student_id === studentId) ?? null }))
    // Hide tests that are finished (submitted) or whose window has fully passed (unless always-open demo test).
    .filter((t) => {
      const alwaysOpen = demo && t.status === "live" && !t.closes_at;
      const openByTime = Date.parse(t.starts_at) + t.duration_minutes * 60_000 > Date.now();
      return (!t.attempt || t.attempt.status === "in_progress") && (alwaysOpen || openByTime);
    })
    .slice(0, limit);
  if (!list.length) return [];
  const weekends = [...new Set(list.map((t) => t.weekend).filter(Boolean))] as string[];
  const [{ data: scope }, { data: progress }] = await Promise.all([
    db.from("test_scope").select("weekend, is_new, chapters!inner(id, name, sort_order, subjects!inner(code, sort_order))").in("weekend", weekends),
    db.from("chapter_progress").select("chapter_id, status").eq("student_id", studentId),
  ]);
  const st = new Map((progress ?? []).map((p) => [p.chapter_id, p.status as string]));
  return list.map((t) => {
    const chapters = ((scope ?? []) as unknown as { weekend: string; is_new: boolean; chapters: { id: string; name: string; sort_order: number; subjects: { code: string; sort_order: number } } }[])
      .filter((s) => s.weekend === t.weekend)
      .sort((a, b) => a.chapters.subjects.sort_order - b.chapters.subjects.sort_order || a.chapters.sort_order - b.chapters.sort_order)
      .map((s) => {
        const status = st.get(s.chapters.id) ?? "not_recorded";
        return { id: s.chapters.id, name: s.chapters.name, subject: s.chapters.subjects.code, isNew: s.is_new, status, done: DONE.has(status) };
      });
    return {
      id: t.id,
      title: t.title,
      code: t.code,
      startsAt: t.starts_at,
      durationMinutes: t.duration_minutes,
      status: t.status,
      target: t.target_score !== null ? Number(t.target_score) : null,
      level: t.level,
      syllabusNote: t.syllabus_note,
      attempt: t.attempt ? { id: t.attempt.id, status: t.attempt.status } : null,
      chapters,
      completed: chapters.filter((c) => c.done).length,
    };
  });
}
