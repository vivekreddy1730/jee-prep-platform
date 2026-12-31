import { NextResponse } from "next/server";
import { must, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Subject → chapter → topic tree (used by editors and filters). */
export const GET = route(async () => {
  await requireApi();
  const subjects = must(
    await supabaseAdmin()
      .from("subjects")
      .select("id, code, name, sort_order, chapters(id, name, weightage, class_level, sort_order, topics(id, name, sort_order))")
      .order("sort_order"),
    "load the syllabus",
  ) as {
    id: string;
    code: string;
    name: string;
    chapters: { id: string; name: string; weightage: string | null; sort_order: number; topics: { id: string; name: string; sort_order: number }[] }[];
  }[];
  for (const s of subjects) {
    s.chapters.sort((a, b) => a.sort_order - b.sort_order);
    for (const c of s.chapters) c.topics.sort((a, b) => a.sort_order - b.sort_order);
  }
  return NextResponse.json({ subjects }, { headers: { "Cache-Control": "private, max-age=300" } });
});
