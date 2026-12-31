import { NextResponse } from "next/server";
import { z } from "zod";
import { must, notFound, readJson, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";

const Body = z.object({ verdict: z.enum(["ok", "suspicious"]), note: z.string().max(1000).default("") });

/** Faculty verdict on a webcam flag. The photo is deleted by the retention job after the configured days. */
export const POST = route(async (req: Request, { params }: { params: Promise<{ violationId: string }> }) => {
  const ctx = await requireApi(...STAFF);
  const id = Number((await params).violationId);
  if (!Number.isInteger(id)) throw notFound();
  const b = await readJson(req, Body);
  const db = supabaseAdmin();
  const { data: v } = await db.from("violations").select("id").eq("id", id).maybeSingle();
  if (!v) throw notFound("Flag not found");
  must(await db.from("webcam_reviews").upsert({ violation_id: id, reviewer_id: ctx.userId, verdict: b.verdict, note: b.note ?? "", reviewed_at: new Date().toISOString() }, { onConflict: "violation_id" }), "save the review");
  await audit(ctx.userId, "webcam_review", "violation", String(id), { verdict: b.verdict });
  return NextResponse.json({ ok: true });
});
