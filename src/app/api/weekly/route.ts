import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { mondayOf, saveWeeklyReport } from "@/lib/weekly";
import { todayIST } from "@/lib/format";

export const maxDuration = 60;

export const GET = route(async () => {
  const ctx = await requireApi("student", "admin");
  let q = supabaseAdmin().from("weekly_reports").select("week_start, content, source, created_at").order("week_start", { ascending: false }).limit(20);
  if (ctx.profile.role === "student") q = q.eq("student_id", ctx.userId);
  const { data } = await q;
  return NextResponse.json(data ?? []);
});

const Body = z.object({ weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

/** (Re)build the weekly improvement report (default: the current week so far). */
export const POST = route(async (req: Request) => {
  const ctx = await requireApi("student", "admin");
  let b: z.infer<typeof Body> = {};
  try {
    b = await readJson(req, Body);
  } catch {
    b = {};
  }
  return NextResponse.json(await saveWeeklyReport(b.weekStart ?? mondayOf(todayIST()), ctx.profile.role === "student" ? ctx.userId : undefined));
});
