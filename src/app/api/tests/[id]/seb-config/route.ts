import { notFound, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { batchIdsOf } from "@/lib/access";
import { sebConfigFile } from "@/lib/seb";

/** Download the .seb file that opens this test in Safe Exam Browser (staff, or students assigned to the test). */
export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student", "faculty", "admin");
  const { id } = await params;
  const db = supabaseAdmin();
  const { data: t } = await db.from("tests").select("id, title, require_seb, status, test_batches(batch_id)").eq("id", id).maybeSingle();
  if (!t || !t.require_seb) throw notFound("This test does not use Safe Exam Browser.");
  if (ctx.profile.role === "student") {
    const mine = new Set(await batchIdsOf(ctx.userId));
    if (t.status === "draft" || !(t.test_batches as { batch_id: string }[]).some((b) => mine.has(b.batch_id))) throw notFound();
  }
  return new Response(sebConfigFile(t.id, t.title), {
    headers: {
      "Content-Type": "application/seb",
      "Content-Disposition": `attachment; filename="${t.title.replace(/[^A-Za-z0-9]+/g, "_").slice(0, 50)}.seb"`,
      "Cache-Control": "no-store",
    },
  });
});
