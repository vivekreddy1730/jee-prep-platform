import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { ensureDailyQuiz } from "@/lib/quiz";

export const maxDuration = 60;

/** Today's daily revision quiz (made on first request; available until midnight IST). */
export const POST = route(async () => {
  const ctx = await requireApi("student");
  return NextResponse.json({ id: await ensureDailyQuiz(undefined, ctx.userId) });
});
