import { NextResponse } from "next/server";
import { z } from "zod";
import { must, notFound, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";

const Body = z.object({
  isActive: z.boolean().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const PATCH = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("admin");
  const { id } = await params;
  const b = await readJson(req, Body);
  const patch: Record<string, unknown> = {};
  if (b.isActive !== undefined) patch.is_active = b.isActive;
  if (b.name) patch.name = b.name;
  if (b.validFrom) patch.valid_from = b.validFrom;
  if (b.validTo) patch.valid_to = b.validTo;
  const rows = must(await supabaseAdmin().from("timetable_templates").update(patch).eq("id", id).select(), "save the timetable") as unknown[];
  if (!rows.length) throw notFound();
  await audit(ctx.userId, "edit_timetable", "timetable", id, patch);
  return NextResponse.json(rows[0]);
});

/** Deleting a timetable also deletes its slots and the students' logs for them. */
export const DELETE = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("admin");
  const { id } = await params;
  must(await supabaseAdmin().from("timetable_templates").delete().eq("id", id), "delete the timetable");
  await audit(ctx.userId, "delete_timetable", "timetable", id);
  return NextResponse.json({ ok: true });
});
