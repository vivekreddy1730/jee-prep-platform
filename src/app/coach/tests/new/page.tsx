import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage, STAFF } from "@/lib/auth/guard";
import { TestForm } from "../TestForm";

export const metadata: Metadata = { title: "Create a test" };
export const dynamic = "force-dynamic";

export default async function NewTestPage() {
  const ctx = await requirePage(...STAFF);
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Create a test" subtitle="Step 1 of 3: settings. Next you add questions, then publish." />
      <TestForm />
    </AppShell>
  );
}
