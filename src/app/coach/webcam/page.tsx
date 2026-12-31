import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";
import { requirePage, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { fmtDateTime } from "@/lib/format";
import { VIOLATION_TEXT } from "@/lib/labels";
import { ReviewButtons } from "./ReviewButtons";

export const metadata: Metadata = { title: "Webcam flags" };
export const dynamic = "force-dynamic";

export default async function WebcamPage({ searchParams }: { searchParams: Promise<{ show?: string; violation?: string }> }) {
  const ctx = await requirePage(...STAFF);
  const { show = "pending", violation } = await searchParams;
  const db = supabaseAdmin();
  let q = db
    .from("violations")
    .select("id, kind, occurred_at, snapshot_path, webcam_reviews(verdict, note, reviewed_at), test_attempts!inner(id, tests!inner(title), profiles!test_attempts_student_id_fkey(full_name, roll_no))")
    .in("kind", ["no_face", "multi_face"])
    .order("occurred_at", { ascending: false })
    .limit(100);
  if (violation && /^\d+$/.test(violation)) q = q.eq("id", Number(violation));
  const { data } = await q;
  const rows = ((data ?? []) as unknown as {
    id: number;
    kind: string;
    occurred_at: string;
    snapshot_path: string | null;
    webcam_reviews: { verdict: string; note: string; reviewed_at: string } | null;
    test_attempts: { id: string; tests: { title: string }; profiles: { full_name: string; roll_no: string | null } | null };
  }[]).filter((r) => violation || (show === "pending" ? !r.webcam_reviews : !!r.webcam_reviews));
  // Short-lived links to the private photos (10 minutes).
  const paths = rows.map((r) => r.snapshot_path).filter(Boolean) as string[];
  const signed = paths.length ? (await db.storage.from("webcam-snapshots").createSignedUrls(paths, 600)).data ?? [] : [];
  const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));

  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Webcam flags" subtitle="Photos are taken only when no face or more than one face was seen. Review each one; reviewed photos are deleted automatically after the retention period." />
      <nav className="mb-4 flex gap-2" aria-label="Filter">
        {["pending", "reviewed"].map((k) => (
          <Link key={k} href={`?show=${k}`} aria-current={show === k ? "page" : undefined} className={`min-h-tap rounded-lg border px-3 py-2 ${show === k && !violation ? "border-brand bg-brand text-white dark:text-black" : "border-line bg-surface"}`}>
            {k === "pending" ? "To review" : "Reviewed"}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <Alert kind="ok">Nothing to review.</Alert>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => (
            <Card key={r.id}>
              {r.snapshot_path && urlOf.get(r.snapshot_path) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urlOf.get(r.snapshot_path)!} alt={`Webcam photo: ${VIOLATION_TEXT[r.kind]}`} className="mb-2 aspect-[4/3] w-full rounded bg-black object-cover" />
              ) : (
                <div className="mb-2 flex aspect-[4/3] items-center justify-center rounded bg-bg text-sm text-muted">Photo deleted</div>
              )}
              <div className="text-sm">
                <b>{r.test_attempts.profiles?.full_name}</b> {r.test_attempts.profiles?.roll_no && `(${r.test_attempts.profiles.roll_no})`}
                <div className="text-muted">
                  {r.test_attempts.tests.title} · {fmtDateTime(r.occurred_at)}
                </div>
                <Badge tone="bad">{VIOLATION_TEXT[r.kind]}</Badge>
                {r.webcam_reviews && (
                  <span className="ml-1">
                    <Badge tone={r.webcam_reviews.verdict === "ok" ? "ok" : "bad"}>{r.webcam_reviews.verdict === "ok" ? "Looks fine" : "Suspicious"}</Badge>
                  </span>
                )}
                {r.webcam_reviews?.note && <p className="mt-1">{r.webcam_reviews.note}</p>}
              </div>
              <ReviewButtons id={r.id} current={r.webcam_reviews?.verdict ?? null} />
            </Card>
          ))}
        </div>
      )}
    </AppShell>
  );
}
