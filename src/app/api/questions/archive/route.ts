import { NextResponse } from "next/server";
import { z } from "zod";
import { must, readJson, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";

const Body = z.object({ ids: z.array(z.string().uuid()).min(1).max(500), restore: z.boolean().optional() });

/** Archive (hide from new tests) or restore questions. Questions already used in tests keep working there. */
export const POST = route(async (req: Request) => {
  const ctx = await requireApi(...STAFF);
  const { ids, restore } = await readJson(req, Body);
  const rows = must(
    await supabaseAdmin().from("questions").update({ status: restore ? "draft" : "archived" }).in("id", ids).select("id"),
    restore ? "restore questions" : "archive questions",
  ) as unknown[];
  await audit(ctx.userId, restore ? "restore_questions" : "archive_questions", "question", null, { count: rows.length });
  return NextResponse.json({ archived: restore ? 0 : rows.length, restored: restore ? rows.length : 0 });
});
