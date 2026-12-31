import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ResourceFinder } from "./ResourceFinder";

export const metadata: Metadata = { title: "Resources" };
export const dynamic = "force-dynamic";

export default async function ResourcesPage({ searchParams }: { searchParams: Promise<{ chapter?: string }> }) {
  const ctx = await requirePage("student", "admin");
  const { chapter } = await searchParams;
  const { data } = await supabaseAdmin().from("chapters").select("id, name, sort_order, subjects!inner(code, sort_order)").order("sort_order");
  const chapters = ((data ?? []) as unknown as { id: string; name: string; sort_order: number; subjects: { code: string; sort_order: number } }[])
    .sort((a, b) => a.subjects.sort_order - b.subjects.sort_order || a.sort_order - b.sort_order)
    .map((c) => ({ id: c.id, name: c.name, subject: c.subjects.code }));
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Resources" subtitle="Free lectures and practice for any chapter or topic: YouTube, Physics Wallah, NPTEL, Khan Academy — plus the ones your coach pinned." />
      <ResourceFinder chapters={chapters} initialChapter={chapter ?? ""} />
    </AppShell>
  );
}
