import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { setTopicStatus } from "@/lib/trackers";

const Body = z.object({ status: z.enum(["not_started", "in_progress", "completed", "revised"]) });

export const PATCH = route(async (req: Request, { params }: { params: Promise<{ topicId: string }> }) => {
  const ctx = await requireApi("student");
  const { topicId } = await params;
  const { status } = await readJson(req, Body);
  const row = await setTopicStatus(ctx.userId, topicId, status);
  return NextResponse.json({ status: row.status, completedOn: row.completed_on ?? null, nextRevisionOn: row.next_revision_on ?? null });
});
