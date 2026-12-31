import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { touchActivity } from "@/lib/activity";

const Body = z.object({ seconds: z.number().int().min(0).max(120) });

/** Heartbeat from the app while it is open and visible (adds active time for today). */
export const POST = route(async (req: Request) => {
  const ctx = await requireApi("student");
  const { seconds } = await readJson(req, Body);
  await touchActivity({ activeSeconds: seconds }, ctx.userId);
  return NextResponse.json({ ok: true });
});
