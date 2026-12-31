import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { buildReport } from "@/lib/report";

export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student", "faculty", "admin");
  const { id } = await params;
  return NextResponse.json(await buildReport(id, ctx), { headers: { "Cache-Control": "no-store" } });
});
