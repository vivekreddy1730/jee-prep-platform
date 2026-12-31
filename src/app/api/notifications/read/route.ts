import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({ ids: z.union([z.array(z.string().uuid()).max(200), z.literal("all")]) });

export const POST = route(async (req: Request) => {
  const ctx = await requireApi();
  const { ids } = await readJson(req, Body);
  let q = supabaseAdmin().from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", ctx.userId).is("read_at", null);
  if (ids !== "all") q = q.in("id", ids);
  await q;
  return NextResponse.json({ ok: true });
});
