/**
 * Called just before an exam starts or resumes: makes THIS device the one allowed to write the attempt.
 * Refused while another device is actively running the exam (synced in the last 2 minutes).
 */
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ApiError, route } from "@/lib/api";
import { requireApi, SESSION_COOKIE } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SESSION_MAX_AGE } from "@/lib/auth/credentials";

export const POST = route(async () => {
  const ctx = await requireApi("student");
  const jar = await cookies();
  let sid = jar.get(SESSION_COOKIE)?.value;
  if (!sid) {
    sid = randomUUID();
    jar.set(SESSION_COOKIE, sid, { httpOnly: false, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_MAX_AGE });
  }
  if (sid === ctx.profile.active_session_id) return NextResponse.json({ sessionId: sid });
  const db = supabaseAdmin();
  const { data: running } = await db
    .from("test_attempts")
    .select("id")
    .eq("student_id", ctx.userId)
    .eq("status", "in_progress")
    .gt("last_synced_at", new Date(Date.now() - 120_000).toISOString())
    .neq("session_id", sid)
    .limit(1);
  if (running?.length) {
    throw new ApiError(409, "ACTIVE_ON_ANOTHER_DEVICE", "The exam is open on another device. Close it there, or wait 2 minutes after that device goes offline.");
  }
  await db.from("profiles").update({ active_session_id: sid }).eq("id", ctx.userId);
  // Move an in-progress attempt to this device (resume after a crash or a device change).
  await db.from("test_attempts").update({ session_id: sid }).eq("student_id", ctx.userId).eq("status", "in_progress");
  return NextResponse.json({ sessionId: sid });
});
