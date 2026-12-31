import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { listSuggestions } from "@/lib/trackers";

/** Revision slots suggested from weak areas in released reports (nothing is added until the student accepts). */
export const GET = route(async (req: Request) => {
  const ctx = await requireApi("student");
  const status = new URL(req.url).searchParams.get("status") ?? "pending";
  return NextResponse.json(await listSuggestions(ctx.userId, status));
});
