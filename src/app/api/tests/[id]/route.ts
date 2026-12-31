import { NextResponse } from "next/server";
import { ApiError, must, notFound, readJson, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";
import { testFieldsSchema, toRow } from "@/lib/tests";

export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  await requireApi(...STAFF);
  const { id } = await params;
  const { data } = await supabaseAdmin()
    .from("tests")
    .select("*, test_batches(batch_id), test_sections(id, section_key, title, question_type, sort_order, subject_id, test_questions(question_id, position))")
    .eq("id", id)
    .maybeSingle();
  if (!data) throw notFound("Test not found");
  const { paper_json: _paper, ...rest } = data;
  return NextResponse.json(rest);
});

export const PATCH = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi(...STAFF);
  const { id } = await params;
  const b = await readJson(req, testFieldsSchema);
  const db = supabaseAdmin();
  const test = must(await db.from("tests").select("status").eq("id", id).maybeSingle(), "load the test") as { status: string } | null;
  if (!test) throw notFound("Test not found");
  if (test.status !== "draft") throw new ApiError(409, "NOT_DRAFT", "Unpublish the test before editing it.");

  must(await db.from("tests").update(toRow(b)).eq("id", id), "save the test");
  must(await db.from("test_batches").delete().eq("test_id", id), "update batches");
  must(await db.from("test_batches").insert(b.batchIds.map((batch_id) => ({ test_id: id, batch_id }))), "update batches");
  await audit(ctx.userId, "edit_test", "test", id);
  return NextResponse.json({ ok: true });
});
