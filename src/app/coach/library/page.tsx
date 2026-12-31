import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage, COACH } from "@/lib/auth/guard";
import { LIBRARY_CATEGORIES, listLibrary } from "@/lib/library";
import { LibraryAdmin } from "./LibraryAdmin";

export const metadata: Metadata = { title: "Library uploads" };
export const dynamic = "force-dynamic";

export default async function CoachLibraryPage() {
  const ctx = await requirePage(...COACH);
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Library uploads" subtitle="Colleges, cutoffs, formula notebooks, notes. New items appear in her app instantly with a “New” badge." />
      <LibraryAdmin items={await listLibrary()} categories={LIBRARY_CATEGORIES} />
    </AppShell>
  );
}
