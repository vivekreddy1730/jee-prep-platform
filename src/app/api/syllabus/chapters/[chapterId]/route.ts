import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { setChapterCheck, setChapterStatus } from "@/lib/trackers";

const Body = z.object({
  status: z.enum(["not_recorded", "not_started", "in_progress", "studied", "completed", "needs_restudy", "revised"]).optional(),
  needsRevision: z.boolean().optional(),
  note: z.string().max(500).optional(),
  theory: z.boolean().optional(),
  concept_problems: z.boolean().optional(),
  main_pyqs: z.boolean().optional(),
  adv_pyqs: z.boolean().optional(),
  error_log: z.boolean().optional(),
  revised: z.boolean().optional(),
  clearWeak: z.boolean().optional(),
});

/** Update a chapter: status / revision flag / note, or the mastery checklist steps. */
export const PATCH = route(async (req: Request, { params }: { params: Promise<{ chapterId: string }> }) => {
  const ctx = await requireApi("student");
  const { chapterId } = await params;
  const b = await readJson(req, Body);
  const { status, needsRevision, note, ...checks } = b;
  let row: Record<string, unknown> = {};
  if (status !== undefined || needsRevision !== undefined || note !== undefined) row = await setChapterStatus(ctx.userId, chapterId, { status, needsRevision, note });
  if (Object.values(checks).some((v) => v !== undefined)) row = { ...row, ...(await setChapterCheck(ctx.userId, chapterId, checks)) };
  return NextResponse.json(row);
});
