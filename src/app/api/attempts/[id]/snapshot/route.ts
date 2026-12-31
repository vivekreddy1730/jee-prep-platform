import { NextResponse } from "next/server";
import { ApiError, badRequest, must, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/audit";

/** Webcam flag from the exam screen: stores one small JPEG privately and records a violation (no auto-submit). */
export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student");
  const { id } = await params;
  const db = supabaseAdmin();
  const a = must(await db.from("test_attempts").select("id, test_id, student_id, status, tests!inner(webcam_checks)").eq("id", id).maybeSingle(), "load the attempt") as {
    id: string;
    test_id: string;
    student_id: string;
    status: string;
    tests: { webcam_checks: boolean };
  } | null;
  if (!a || a.student_id !== ctx.userId) throw new ApiError(404, "NOT_FOUND", "Attempt not found.");
  if (a.status !== "in_progress" || !a.tests.webcam_checks) throw new ApiError(409, "NOT_ALLOWED", "Webcam checks are not active for this attempt.");
  if (!(await rateLimit(`snapshot:${id}`, 4, 60))) throw new ApiError(429, "RATE_LIMITED", "Too many snapshots.");

  const form = await req.formData();
  const image = form.get("image");
  const kind = String(form.get("kind") ?? "");
  if (kind !== "no_face" && kind !== "multi_face" && kind !== "camera_off") throw badRequest("Unknown kind.");
  if (kind === "camera_off") {
    must(await db.from("violations").insert({ attempt_id: a.id, kind, occurred_at: new Date().toISOString() }), "record the event");
    return NextResponse.json({ ok: true }, { status: 201 });
  }
  if (!(image instanceof File) || image.size > 200_000 || image.type !== "image/jpeg") throw badRequest("A JPEG under 200 KB is required.");

  const path = `${a.test_id}/${a.id}/${Date.now()}-${kind}.jpg`;
  const up = await db.storage.from("webcam-snapshots").upload(path, Buffer.from(await image.arrayBuffer()), { contentType: "image/jpeg", upsert: false });
  if (up.error) {
    console.error("snapshot upload", up.error);
    throw new ApiError(500, "UPLOAD_FAILED", "Could not save the snapshot.");
  }
  must(await db.from("violations").insert({ attempt_id: a.id, kind, occurred_at: new Date().toISOString(), snapshot_path: path }), "record the flag");
  return NextResponse.json({ ok: true }, { status: 201 });
});
