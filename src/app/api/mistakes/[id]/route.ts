import { NextResponse } from "next/server";
import { z } from "zod";
import { must, notFound, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MISTAKE_TYPES } from "@/lib/labels";

const Body = z.object({
  note: z.string().max(4000).optional(),
  mistakeType: z.enum(MISTAKE_TYPES).nullable().optional(),
  revisitOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  resolved: z.boolean().optional(),
});

export const PATCH = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student");
  const { id } = await params;
  const b = await readJson(req, Body);
  const patch: Record<string, unknown> = {};
  if (b.note !== undefined) patch.note = b.note;
  if (b.mistakeType !== undefined) patch.mistake_type = b.mistakeType;
  if (b.revisitOn !== undefined) patch.revisit_on = b.revisitOn;
  if (b.resolved !== undefined) patch.resolved = b.resolved;
  const rows = must(await supabaseAdmin().from("mistake_notes").update(patch).eq("id", id).eq("student_id", ctx.userId).select(), "save the note") as unknown[];
  if (!rows.length) throw notFound("Note not found");
  return NextResponse.json(rows[0]);
});

export const DELETE = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student");
  const { id } = await params;
  must(await supabaseAdmin().from("mistake_notes").delete().eq("id", id).eq("student_id", ctx.userId), "delete the note");
  return NextResponse.json({ ok: true });
});
