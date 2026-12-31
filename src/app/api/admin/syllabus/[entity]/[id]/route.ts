import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, must, notFound, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";

const ChapterPatch = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  classLevel: z.enum(["11", "12"]).nullable().optional(),
  weightage: z.enum(["High", "Medium", "Low"]).nullable().optional(),
  priority: z.enum(["Must", "Should", "Stretch"]).nullable().optional(),
  plannedHours: z.number().min(0).max(500).nullable().optional(),
  aliases: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  sortOrder: z.number().int().optional(),
});
const TopicPatch = z.object({ name: z.string().trim().min(1).max(150).optional(), sortOrder: z.number().int().optional() });

export const PATCH = route(async (req: Request, { params }: { params: Promise<{ entity: string; id: string }> }) => {
  const ctx = await requireApi("admin");
  const { entity, id } = await params;
  const db = supabaseAdmin();
  if (entity === "chapters") {
    const b = await readJson(req, ChapterPatch);
    const patch: Record<string, unknown> = {};
    if (b.name !== undefined) patch.name = b.name;
    if (b.classLevel !== undefined) patch.class_level = b.classLevel;
    if (b.weightage !== undefined) patch.weightage = b.weightage;
    if (b.priority !== undefined) patch.priority = b.priority;
    if (b.plannedHours !== undefined) patch.planned_hours = b.plannedHours;
    if (b.aliases !== undefined) patch.aliases = b.aliases;
    if (b.sortOrder !== undefined) patch.sort_order = b.sortOrder;
    const rows = must(await db.from("chapters").update(patch).eq("id", id).select(), "save the chapter") as unknown[];
    if (!rows.length) throw notFound();
    await audit(ctx.userId, "edit_chapter", "chapter", id, patch);
    return NextResponse.json(rows[0]);
  }
  if (entity === "topics") {
    const b = await readJson(req, TopicPatch);
    const rows = must(
      await db.from("topics").update({ ...(b.name ? { name: b.name } : {}), ...(b.sortOrder !== undefined ? { sort_order: b.sortOrder } : {}) }).eq("id", id).select(),
      "save the topic",
    ) as unknown[];
    if (!rows.length) throw notFound();
    return NextResponse.json(rows[0]);
  }
  throw notFound();
});

/** Delete a chapter or topic only when no question uses it (questions keep their history). */
export const DELETE = route(async (_req: Request, { params }: { params: Promise<{ entity: string; id: string }> }) => {
  const ctx = await requireApi("admin");
  const { entity, id } = await params;
  const db = supabaseAdmin();
  const col = entity === "chapters" ? "chapter_id" : entity === "topics" ? "topic_id" : null;
  if (!col) throw notFound();
  const { count } = await db.from("questions").select("id", { count: "exact", head: true }).eq(col, id);
  if (count) throw new ApiError(409, "IN_USE", `${count} question(s) are tagged with this ${entity.slice(0, -1)}. Re-tag them first.`);
  if (entity === "chapters") {
    const { count: topics } = await db.from("topics").select("id", { count: "exact", head: true }).eq("chapter_id", id);
    if (topics) throw new ApiError(409, "HAS_TOPICS", "Delete the chapter's topics first.");
  }
  must(await db.from(entity).delete().eq("id", id), `delete the ${entity.slice(0, -1)}`);
  await audit(ctx.userId, `delete_${entity.slice(0, -1)}`, entity.slice(0, -1), id);
  return NextResponse.json({ ok: true });
});
