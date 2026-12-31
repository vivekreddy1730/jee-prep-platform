import { NextResponse } from "next/server";
import { badRequest, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { importTimetable } from "@/lib/admin-imports";

const date = (v: FormDataEntryValue | null) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** multipart: file, batchId, name, validFrom?, validTo?, sheet?, replace=true|false, dryRun=true|false */
export const POST = route(async (req: Request) => {
  const ctx = await requireApi("admin");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Choose a file to upload.");
  const batchId = String(form.get("batchId") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(batchId)) throw badRequest("Choose a batch.");
  return NextResponse.json(
    await importTimetable(
      file,
      {
        dryRun: form.get("dryRun") !== "false",
        batchId,
        name: String(form.get("name") ?? "").slice(0, 120),
        validFrom: date(form.get("validFrom")),
        validTo: date(form.get("validTo")),
        sheet: (form.get("sheet") as string) || null,
        replace: form.get("replace") === "true",
      },
      ctx.userId,
    ),
  );
});
