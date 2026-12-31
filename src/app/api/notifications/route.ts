import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const GET = route(async (req: Request) => {
  const ctx = await requireApi();
  const unread = new URL(req.url).searchParams.get("unread") === "true";
  const db = supabaseAdmin();
  let q = db.from("notifications").select("id, kind, title, body, link, read_at, created_at").eq("user_id", ctx.userId).order("created_at", { ascending: false }).limit(50);
  if (unread) q = q.is("read_at", null);
  const [{ data }, { count }] = await Promise.all([
    q,
    db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", ctx.userId).is("read_at", null),
  ]);
  return NextResponse.json({ items: data ?? [], unread: count ?? 0 });
});
