import { NextResponse } from "next/server";
import { badRequest, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { importSyllabus } from "@/lib/admin-imports";

/** multipart: file (.xlsx/.csv), dryRun=true|false, sheet? */
export const POST = route(async (req: Request) => {
  const ctx = await requireApi("admin");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Choose a file to upload.");
  return NextResponse.json(await importSyllabus(file, { dryRun: form.get("dryRun") !== "false", sheet: (form.get("sheet") as string) || null }, ctx.userId));
});
