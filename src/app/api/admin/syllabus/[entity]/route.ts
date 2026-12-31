import { NextResponse } from "next/server";
import { z } from "zod";
import { must, notFound, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";

const Chapter = z.object({
  subjectId: z.string().uuid(),
  name: z.string().trim().min(1).max(150),
  classLevel: z.enum(["11", "12"]).nullable().optional(),
  weightage: z.enum(["High", "Medium", "Low"]).nullable().optional(),
  priority: z.enum(["Must", "Should", "Stretch"]).nullable().optional(),
  plannedHours: z.number().min(0).max(500).nullable().optional(),
  aliases: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
});
const Topic = z.object({ chapterId: z.string().uuid(), name: z.string().trim().min(1).max(150) });

/** POST /api/admin/syllabus/{chapters|topics} */
export const POST = route(async (req: Request, { params }: { params: Promise<{ entity: string }> }) => {
  const ctx = await requireApi("admin");
  const { entity } = await params;
  const db = supabaseAdmin();
  if (entity === "chapters") {
    const b = await readJson(req, Chapter);
    const { count } = await db.from("chapters").select("id", { count: "exact", head: true }).eq("subject_id", b.subjectId);
    const row = must(
      await db
        .from("chapters")
        .insert({
          subject_id: b.subjectId,
          name: b.name,
          class_level: b.classLevel ?? null,
          weightage: b.weightage ?? null,
          priority: b.priority ?? null,
          planned_hours: b.plannedHours ?? null,
          aliases: b.aliases ?? [],
          sort_order: (count ?? 0) + 1,
        })
        .select()
        .single(),
      "create the chapter",
    ) as { id: string };
    await audit(ctx.userId, "create_chapter", "chapter", row.id, { name: b.name });
    return NextResponse.json(row, { status: 201 });
  }
  if (entity === "topics") {
    const b = await readJson(req, Topic);
    const { count } = await db.from("topics").select("id", { count: "exact", head: true }).eq("chapter_id", b.chapterId);
    const row = must(await db.from("topics").insert({ chapter_id: b.chapterId, name: b.name, sort_order: (count ?? 0) + 1 }).select().single(), "create the topic") as { id: string };
    await audit(ctx.userId, "create_topic", "topic", row.id, { name: b.name });
    return NextResponse.json(row, { status: 201 });
  }
  throw notFound();
});
