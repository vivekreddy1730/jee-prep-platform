import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage, COACH } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ResourceAdmin } from "./ResourceAdmin";

export const metadata: Metadata = { title: "Pinned resources" };
export const dynamic = "force-dynamic";

export default async function CoachResourcesPage() {
  const ctx = await requirePage(...COACH);
  const db = supabaseAdmin();
  const [{ data: chapters }, { data: pinned }] = await Promise.all([
    db.from("chapters").select("id, name, sort_order, subjects!inner(code, sort_order)").order("sort_order"),
    db.from("resources").select("id, title, url, source, chapter_id, chapters(name)").order("created_at", { ascending: false }),
  ]);
  const list = ((chapters ?? []) as unknown as { id: string; name: string; sort_order: number; subjects: { code: string; sort_order: number } }[])
    .sort((a, b) => a.subjects.sort_order - b.subjects.sort_order || a.sort_order - b.sort_order)
    .map((c) => ({ id: c.id, name: c.name, subject: c.subjects.code }));
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Pinned resources" subtitle="Add your favourite free lectures per chapter. YouTube links play inside her app." />
      <ResourceAdmin chapters={list} pinned={((pinned ?? []) as unknown as { id: string; title: string; url: string; source: string; chapters: { name: string } | null }[]).map((p) => ({ id: p.id, title: p.title, url: p.url, source: p.source, chapter: p.chapters?.name ?? "General" }))} />
    </AppShell>
  );
}
