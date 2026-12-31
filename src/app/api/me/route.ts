import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const GET = route(async () => {
  const { profile } = await requireApi();
  const { data: batches } = await supabaseAdmin()
    .from("batch_members")
    .select("batches(id, name)")
    .eq("user_id", profile.id);
  return NextResponse.json({
    id: profile.id,
    role: profile.role,
    fullName: profile.full_name,
    rollNo: profile.roll_no,
    batches: (batches ?? []).map((b) => b.batches),
    accommodations: {
      extraTimePercent: profile.accommodations.extra_time_percent ?? 0,
      fontScale: profile.accommodations.font_scale ?? 1,
    },
  });
});
