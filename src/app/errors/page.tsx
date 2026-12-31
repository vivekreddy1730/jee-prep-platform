import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { listMistakes } from "@/lib/mistakes";
import { MistakeBook } from "./MistakeBook";

export const metadata: Metadata = { title: "Error Notebook" };
export const dynamic = "force-dynamic";

export default async function MistakesPage() {
  const ctx = await requirePage("student");
  const notes = await listMistakes(ctx.userId);
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Error Notebook" subtitle="Questions you got wrong, with your notes. Revisit them until you are sure." />
      <MistakeBook initial={notes} today={new Date().toISOString().slice(0, 10)} />
    </AppShell>
  );
}
