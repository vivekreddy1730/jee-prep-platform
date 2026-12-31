import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage, STAFF } from "@/lib/auth/guard";
import { UploadPanel } from "./UploadPanel";
import { QuestionList } from "./QuestionList";
import { DocumentUpload } from "./DocumentUpload";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { llmStatus } from "@/lib/llm";

export const metadata: Metadata = { title: "Questions" };
export const dynamic = "force-dynamic";

export default async function QuestionsPage() {
  const ctx = await requirePage(...STAFF);
  const { data: subjects } = await supabaseAdmin().from("subjects").select("id, code, name").order("sort_order");
  const aiAvailable = llmStatus().enabled;
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Questions" subtitle="Upload from Excel, Word, PDF or scanned pages; review every draft, then publish. Nothing is published automatically." />
      <UploadPanel />
      <DocumentUpload subjects={subjects ?? []} aiAvailable={aiAvailable} />
      <QuestionList />
    </AppShell>
  );
}
