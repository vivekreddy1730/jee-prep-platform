import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { syllabusTree } from "@/lib/trackers";

export interface Coverage {
  testId: string;
  chapters: { id: string; name: string; subject: string; percent: number; weak: boolean }[];
  averagePercent: number;
}

/** Chapters a test covers (syllabus_coverage set by faculty or the exam-schedule import) with the student's progress. */
export async function testCoverage(testId: string, studentId: string): Promise<Coverage> {
  const { data: t } = await supabaseAdmin().from("tests").select("id, syllabus_coverage").eq("id", testId).maybeSingle();
  const ids = ((t?.syllabus_coverage ?? []) as string[]).filter(Boolean);
  if (!ids.length) return { testId, chapters: [], averagePercent: 0 };
  const tree = await syllabusTree(studentId);
  const chapters = tree.subjects.flatMap((s) =>
    s.chapters.filter((c) => ids.includes(c.id)).map((c) => ({ id: c.id, name: c.name, subject: s.code, percent: c.percent, weak: c.flaggedWeak })),
  );
  return { testId, chapters, averagePercent: chapters.length ? Math.round(chapters.reduce((a, c) => a + c.percent, 0) / chapters.length) : 0 };
}
