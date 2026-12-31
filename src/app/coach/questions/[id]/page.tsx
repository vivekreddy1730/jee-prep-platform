import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { Alert, Badge, PageHeader, LinkButton } from "@/components/ui";
import { requirePage, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { QuestionEditor } from "./QuestionEditor";
import { ImageUpload } from "./ImageUpload";

export const metadata: Metadata = { title: "Review question" };
export const dynamic = "force-dynamic";

export default async function QuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePage(...STAFF);
  const { id } = await params;
  const db = supabaseAdmin();
  const [{ data: q }, { data: usage }] = await Promise.all([
    db.from("questions").select("review_note, tag_confidence, question_tags(tag)").eq("id", id).maybeSingle(),
    db.from("question_usage").select("used_count, last_used_at").eq("question_id", id).maybeSingle(),
  ]);
  const tags = ((q?.question_tags ?? []) as { tag: string }[]).map((t) => t.tag);
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Review question" subtitle="Check the formula rendering, answer key and tags before publishing." actions={<LinkButton href="/coach/questions" variant="secondary">Back to list</LinkButton>} />
      <div className="mb-4 space-y-2">
        {q?.review_note && (
          <Alert kind={tags.includes("needs-review") ? "warn" : "info"}>
            <b>Import notes:</b> {q.review_note}
          </Alert>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {tags.map((t) => (
            <Badge key={t} tone={t === "needs-review" ? "bad" : "neutral"}>
              {t}
            </Badge>
          ))}
          {usage ? (
            <span className="text-muted">
              Used in {usage.used_count} test{usage.used_count === 1 ? "" : "s"}
              {usage.last_used_at ? `, last on ${String(usage.last_used_at).slice(0, 10)}` : ""}
            </span>
          ) : (
            <span className="text-muted">Not used in any test yet</span>
          )}
        </div>
        <ImageUpload />
      </div>
      <QuestionEditor id={id} />
    </AppShell>
  );
}
