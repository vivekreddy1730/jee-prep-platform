import { NextResponse } from "next/server";
import { badRequest, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { DIFFICULTIES, QUESTION_TYPES } from "@/core/marking/types";

const PAGE_SIZE = 25;

export const GET = route(async (req: Request) => {
  await requireApi(...STAFF);
  const p = new URL(req.url).searchParams;
  const page = Math.max(1, Number(p.get("page") ?? 1));
  const size = Math.min(200, Math.max(1, Number(p.get("pageSize") ?? PAGE_SIZE)));

  let q = supabaseAdmin()
    .from("questions")
    .select(
      "id, question_type, difficulty, body, status, source, pyq_year, created_at, subject_id, chapter_id, tag_confidence, subjects(code), chapters(name), topics(name), question_tags(tag)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range((page - 1) * size, page * size - 1);

  const status = p.get("status");
  if (status && ["draft", "published", "archived"].includes(status)) q = q.eq("status", status);
  if (p.get("subject")) q = q.eq("subject_id", p.get("subject")!);
  if (p.get("chapter")) q = q.eq("chapter_id", p.get("chapter")!);
  const difficulty = p.get("difficulty");
  if (difficulty && (DIFFICULTIES as readonly string[]).includes(difficulty)) q = q.eq("difficulty", difficulty);
  const type = p.get("type");
  if (type && (QUESTION_TYPES as readonly string[]).includes(type)) q = q.eq("question_type", type);
  if (p.get("source")) q = q.eq("source", p.get("source")!);
  if (p.get("importJob")) q = q.eq("import_job_id", p.get("importJob")!);
  const tag = p.get("tag")?.trim();
  if (tag) {
    const { data: tagged } = await supabaseAdmin().from("question_tags").select("question_id").eq("tag", tag).limit(5000);
    q = q.in("id", (tagged ?? []).map((t) => t.question_id).concat("00000000-0000-0000-0000-000000000000"));
  }
  if (p.get("year")) q = q.eq("pyq_year", Number(p.get("year")));
  const text = p.get("q")?.trim();
  if (text) q = q.ilike("body", `%${text.replace(/[%_]/g, "")}%`);

  const { data, count, error } = await q;
  if (error) throw badRequest(error.message);
  // Usage: how many published tests used each question, and when last.
  const ids = (data ?? []).map((d) => d.id);
  const { data: usage } = ids.length ? await supabaseAdmin().from("question_usage").select("question_id, used_count, last_used_at").in("question_id", ids) : { data: [] };
  const use = new Map((usage ?? []).map((u) => [u.question_id, u]));
  const items = (data ?? []).map((d) => ({
    ...d,
    tags: ((d.question_tags ?? []) as { tag: string }[]).map((t) => t.tag),
    used_count: use.get(d.id)?.used_count ?? 0,
    last_used_at: use.get(d.id)?.last_used_at ?? null,
  }));
  return NextResponse.json({ items, total: count ?? 0, page, pageSize: size });
});
