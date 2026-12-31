import { badRequest, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { buildTemplate, TEMPLATE_NAMES, type TemplateName } from "@/lib/sheets";

export const GET = route(async (req: Request, { params }: { params: Promise<{ name: string }> }) => {
  await requireApi(...STAFF);
  const { name } = await params;
  if (!(TEMPLATE_NAMES as readonly string[]).includes(name)) throw badRequest("Unknown template");
  const format = new URL(req.url).searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const file = await buildTemplate(name as TemplateName, format);
  return new Response(file.body as unknown as BodyInit, {
    headers: {
      "Content-Type": file.type,
      "Content-Disposition": `attachment; filename="${file.filename}"`,
      "Cache-Control": "no-store",
    },
  });
});
