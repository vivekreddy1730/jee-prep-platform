import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { clearLog, logSlot } from "@/lib/trackers";

const Body = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["done", "partial", "skipped"]),
  actualMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  note: z.string().max(1000).optional(),
});

/** Student logs a slot as done / partly done / skipped. */
export const PUT = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student");
  const { id } = await params;
  const b = await readJson(req, Body);
  return NextResponse.json(await logSlot(ctx.userId, id, b.date, b.status, b.actualMinutes ?? null, b.note ?? ""));
});

export const DELETE = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student");
  const { id } = await params;
  const date = new URL(req.url).searchParams.get("date");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw badRequest("date is required");
  await clearLog(ctx.userId, id, date);
  return NextResponse.json({ ok: true });
});
