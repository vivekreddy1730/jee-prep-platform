import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { resolveStudent } from "@/lib/access";
import { adherenceFor } from "@/lib/trackers";

/** Planned vs actual study minutes, per-day adherence and streak for the last `days` days (default 14). */
export const GET = route(async (req: Request) => {
  const ctx = await requireApi();
  const url = new URL(req.url);
  const studentId = await resolveStudent(ctx, url.searchParams.get("studentId"));
  const days = Math.min(90, Math.max(1, Number(url.searchParams.get("days") ?? 14) || 14));
  return NextResponse.json(await adherenceFor(studentId, days));
});
