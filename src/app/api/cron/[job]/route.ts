import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError, notFound, route } from "@/lib/api";
import { runReminders, runRetention, runWeeklyDigest } from "@/lib/cron";

export const maxDuration = 60;

function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("x-cron-secret") ?? "";
  if (!secret || secret.length < 16) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** POST /api/cron/{reminders|weekly-digest|retention} with header x-cron-secret: $CRON_SECRET */
export const POST = route(async (req: Request, { params }: { params: Promise<{ job: string }> }) => {
  if (!authorised(req)) throw new ApiError(401, "UNAUTHORISED", "Bad or missing cron secret.");
  const { job } = await params;
  const started = Date.now();
  let result: unknown;
  if (job === "reminders") result = await runReminders();
  else if (job === "weekly-digest") result = await runWeeklyDigest();
  else if (job === "retention") result = await runRetention();
  else throw notFound();
  return NextResponse.json({ job, ok: true, ms: Date.now() - started, result });
});
