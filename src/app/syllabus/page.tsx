import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { Alert, PageHeader } from "@/components/ui";
import { canAccessStudent, requirePage, studentId } from "@/lib/auth/guard";
import { syllabusTree } from "@/lib/trackers";
import { SyllabusTracker } from "./SyllabusTracker";

export const metadata: Metadata = { title: "Syllabus tracker" };
export const dynamic = "force-dynamic";

export default async function SyllabusPage({ searchParams }: { searchParams: Promise<{ student?: string }> }) {
  const { student } = await searchParams;
  const ctx = await requirePage("student", "admin", "faculty");
  const requested = student && /^[0-9a-f-]{36}$/.test(student) ? student : undefined;
  let sid: string | null = null;
  if (ctx.profile.role === "student") {
    sid = ctx.userId;
  } else {
    const candidate = requested ?? (await studentId());
    if (candidate && (await canAccessStudent(ctx, candidate))) sid = candidate;
  }
  if (!sid)
    return (
      <AppShell profile={ctx.profile}>
        <Alert>No accessible student account found.</Alert>
      </AppShell>
    );
  const tree = await syllabusTree(sid);
  const coach = ctx.profile.role !== "student";
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader
        title={coach ? "Her syllabus" : "Syllabus tracker"}
        subtitle={coach ? "Read-only view of the student's progress." : "Set each chapter's status as you go. Weak chapters from exams are marked “needs revision” automatically."}
      />
      <SyllabusTracker tree={tree} readOnly={coach} />
    </AppShell>
  );
}
