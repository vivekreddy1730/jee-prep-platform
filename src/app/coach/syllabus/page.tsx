import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SyllabusAdmin, type AdminSubject } from "./SyllabusAdmin";

export const metadata: Metadata = { title: "Syllabus master" };
export const dynamic = "force-dynamic";

export default async function AdminSyllabusPage() {
  const ctx = await requirePage("admin");
  const { data } = await supabaseAdmin()
    .from("subjects")
    .select("id, code, name, sort_order, chapters(id, name, class_level, weightage, priority, planned_hours, aliases, sort_order, topics(id, name, sort_order), questions(count))")
    .order("sort_order");
  const subjects: AdminSubject[] = ((data ?? []) as unknown as {
    id: string;
    code: string;
    name: string;
    chapters: { id: string; name: string; class_level: string | null; weightage: string | null; priority: string | null; planned_hours: number | null; aliases: string[]; sort_order: number; topics: { id: string; name: string; sort_order: number }[]; questions: { count: number }[] }[];
  }[]).map((s) => ({
    id: s.id,
    code: s.code,
    name: s.name,
    chapters: [...s.chapters]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => ({
        id: c.id,
        name: c.name,
        classLevel: c.class_level,
        weightage: c.weightage,
        priority: c.priority,
        plannedHours: c.planned_hours !== null ? Number(c.planned_hours) : null,
        aliases: c.aliases ?? [],
        questions: c.questions?.[0]?.count ?? 0,
        topics: [...c.topics].sort((a, b) => a.sort_order - b.sort_order).map((t) => ({ id: t.id, name: t.name })),
      })),
  }));
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Syllabus master" subtitle="Subjects, chapters and topics used by questions, reports, the syllabus tracker and the timetable." />
      <SyllabusAdmin subjects={subjects} />
    </AppShell>
  );
}
