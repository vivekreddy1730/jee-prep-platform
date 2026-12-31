import { NextResponse } from "next/server";
import { must, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ensurePresets } from "@/lib/patterns";

export const GET = route(async () => {
  await requireApi(...STAFF);
  await ensurePresets();
  const rows = must(await supabaseAdmin().from("exam_patterns").select("id, name, exam_family, is_preset, marking_scheme").order("name"), "load patterns");
  return NextResponse.json(rows);
});
