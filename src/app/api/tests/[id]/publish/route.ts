/**
 * Publish: check every section has the right number of questions, build the student paper
 * once (no answers), and schedule. Unpublish (DELETE) is allowed only before anyone starts.
 */
import { NextResponse } from "next/server";
import { ApiError, must, notFound, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";
import { markingSchemeSchema } from "@/core/marking/types";

export const POST = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi(...STAFF);
  const { id } = await params;
  const db = supabaseAdmin();
  const test = must(await db.from("tests").select("status, marking_scheme, starts_at, duration_minutes").eq("id", id).maybeSingle(), "load the test") as {
    status: string;
    marking_scheme: unknown;
  } | null;
  if (!test) throw notFound("Test not found");
  if (test.status !== "draft") throw new ApiError(409, "NOT_DRAFT", "This test is already published.");

  const scheme = markingSchemeSchema.parse(test.marking_scheme);
  const sections = must(await db.from("test_sections").select("section_key, test_questions(count)").eq("test_id", id), "load sections") as {
    section_key: string;
    test_questions: { count: number }[];
  }[];
  const problems = scheme.sections
    .map((s) => {
      const got = sections.find((x) => x.section_key === s.key)?.test_questions?.[0]?.count ?? 0;
      return got === s.question_count ? null : `${s.title}: needs ${s.question_count} questions, has ${got}`;
    })
    .filter((p): p is string => p !== null);
  const batches = must(await db.from("test_batches").select("batch_id").eq("test_id", id), "load batches") as unknown[];
  if (!batches.length) problems.push("No batch is assigned");
  if (problems.length) throw new ApiError(400, "NOT_READY", "The test is not ready to publish.", { problems });

  const paper = must(await db.rpc("build_paper", { p_test_id: id }), "build the paper");
  must(await db.from("tests").update({ paper_json: paper, status: "scheduled" }).eq("id", id), "publish the test");
  await audit(ctx.userId, "publish_test", "test", id);
  return NextResponse.json({ status: "scheduled" });
});

export const DELETE = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi(...STAFF);
  const { id } = await params;
  const db = supabaseAdmin();
  const { count } = await db.from("test_attempts").select("id", { count: "exact", head: true }).eq("test_id", id);
  if ((count ?? 0) > 0) throw new ApiError(409, "HAS_ATTEMPTS", "Students have already started this test; it cannot be unpublished.");
  must(await db.from("tests").update({ status: "draft", paper_json: null }).eq("id", id).in("status", ["scheduled", "live"]), "unpublish");
  await audit(ctx.userId, "unpublish_test", "test", id);
  return NextResponse.json({ status: "draft" });
});
