import { NextResponse } from "next/server";
import { z } from "zod";
import { must, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { loadReviewableAttempt } from "@/lib/review";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MISTAKE_TYPES } from "@/lib/labels";

const Body = z.object({
  items: z.array(z.object({ questionId: z.string().uuid(), mistakeType: z.enum(MISTAKE_TYPES).nullable() })).min(1).max(200),
});

/** Student tags why each question went wrong (concept, calculation, misread, time pressure, guess). */
export const PATCH = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student");
  const { id } = await params;
  await loadReviewableAttempt(id, ctx);
  const { items } = await readJson(req, Body);
  const db = supabaseAdmin();
  let updated = 0;
  for (const it of items) {
    const res = must(
      await db.from("responses").update({ mistake_type: it.mistakeType }).eq("attempt_id", id).eq("question_id", it.questionId).select("question_id"),
      "save mistake type",
    ) as unknown[];
    updated += res.length;
  }
  return NextResponse.json({ updated });
});
