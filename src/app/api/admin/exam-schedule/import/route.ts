import { NextResponse } from "next/server";
import { badRequest, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { importExamSchedule } from "@/lib/admin-imports";

/** multipart: file, dryRun → creates DRAFT tests (faculty add questions and publish). */
export const POST = route(async (req: Request) => {
  const ctx = await requireApi("admin");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Choose a file to upload.");
  return NextResponse.json(await importExamSchedule(file, { dryRun: form.get("dryRun") !== "false" }, ctx.userId));
});
