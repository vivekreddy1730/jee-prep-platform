import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Timetables (templates) with batch name and slot counts. */
export const GET = route(async () => {
  await requireApi(...STAFF);
  const { data } = await supabaseAdmin()
    .from("timetable_templates")
    .select("id, name, valid_from, valid_to, is_active, created_at, batches(name), timetable_slots(count)")
    .order("created_at", { ascending: false });
  return NextResponse.json(data ?? []);
});
