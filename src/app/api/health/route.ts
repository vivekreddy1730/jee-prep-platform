/** Uptime check. Touches the database so a free Supabase project never pauses from inactivity. */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  let db: "up" | "down" = "down";
  try {
    const { error } = await supabaseAdmin().from("roles").select("code").limit(1);
    db = error ? "down" : "up";
  } catch {
    db = "down";
  }
  return NextResponse.json({ ok: db === "up", db, time: new Date().toISOString() }, { status: db === "up" ? 200 : 503 });
}
