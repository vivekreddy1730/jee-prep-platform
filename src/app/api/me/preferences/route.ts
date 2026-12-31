import { NextResponse } from "next/server";
import { z } from "zod";
import { must, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({ email: z.boolean(), push: z.boolean(), study_reminders: z.boolean() });

export const GET = route(async () => {
  const ctx = await requireApi();
  const { data } = await supabaseAdmin().from("profiles").select("notification_prefs").eq("id", ctx.userId).single();
  return NextResponse.json(data?.notification_prefs ?? { email: true, push: true, study_reminders: true });
});

export const PUT = route(async (req: Request) => {
  const ctx = await requireApi();
  const b = await readJson(req, Body);
  must(await supabaseAdmin().from("profiles").update({ notification_prefs: b }).eq("id", ctx.userId), "save preferences");
  return NextResponse.json(b);
});
