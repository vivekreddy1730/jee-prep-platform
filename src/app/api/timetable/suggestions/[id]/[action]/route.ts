import { NextResponse } from "next/server";
import { z } from "zod";
import { notFound, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { acceptSuggestion, dismissSuggestion } from "@/lib/trackers";

const Override = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    start: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    end: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  })
  .optional();

/** POST /api/timetable/suggestions/:id/accept (optionally with a different date/time) or /dismiss */
export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string; action: string }> }) => {
  const ctx = await requireApi("student");
  const { id, action } = await params;
  if (action === "accept") {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      body = undefined;
    }
    return NextResponse.json(await acceptSuggestion(ctx.userId, id, Override.parse(body)));
  }
  if (action === "dismiss") return NextResponse.json(await dismissSuggestion(ctx.userId, id));
  throw notFound();
});
