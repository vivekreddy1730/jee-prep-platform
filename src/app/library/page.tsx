import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { LIBRARY_CATEGORIES, listLibrary } from "@/lib/library";
import { LibraryBrowser } from "./LibraryBrowser";

export const metadata: Metadata = { title: "Library" };
export const dynamic = "force-dynamic";

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const ctx = await requirePage("student", "admin");
  const { open } = await searchParams;
  const items = await listLibrary();
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Library" subtitle="Formula notebooks, notes, colleges & cutoffs and past papers from your coach. New uploads show a “New” badge." />
      <LibraryBrowser items={items} categories={LIBRARY_CATEGORIES} openId={open ?? null} />
    </AppShell>
  );
}
