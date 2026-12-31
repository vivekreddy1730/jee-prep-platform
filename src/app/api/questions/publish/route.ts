/** Publish reviewed drafts (or archive). Questions with problems are blocked, with reasons. */
import { NextResponse } from "next/server";
import { z } from "zod";
import { must, readJson, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";
import { publishProblems } from "@/lib/questions";

const Body = z.object({ ids: z.array(z.string().uuid()).min(1).max(500), action: z.enum(["publish", "archive", "draft"]).default("publish") });

export const POST = route(async (req: Request) => {
  const ctx = await requireApi(...STAFF);
  const { ids, action } = await readJson(req, Body);
  const db = supabaseAdmin();

  if (action !== "publish") {
    must(await db.from("questions").update({ status: action === "archive" ? "archived" : "draft" }).in("id", ids), "update questions");
    await audit(ctx.userId, `${action}_questions`, "question", null, { count: ids.length });
    return NextResponse.json({ published: [], blocked: [], updated: ids.length });
  }

  const rows = must(
    await db.from("questions").select("id, question_type, chapter_id, options, body, question_keys(answer)").in("id", ids),
    "load questions",
  ) as { id: string; question_type: string; chapter_id: string | null; options: { key: string; text: string }[]; body: string; question_keys: { answer: unknown } | { answer: unknown }[] | null }[];

  const published: string[] = [];
  const blocked: { id: string; reasons: string[] }[] = [];
  for (const r of rows) {
    const keys = Array.isArray(r.question_keys) ? r.question_keys[0] ?? null : r.question_keys;
    const reasons = publishProblems({ ...r, question_keys: keys });
    if (reasons.length) blocked.push({ id: r.id, reasons });
    else published.push(r.id);
  }
  if (published.length) must(await db.from("questions").update({ status: "published" }).in("id", published), "publish questions");
  await audit(ctx.userId, "publish_questions", "question", null, { published: published.length, blocked: blocked.length });
  return NextResponse.json({ published, blocked });
});
