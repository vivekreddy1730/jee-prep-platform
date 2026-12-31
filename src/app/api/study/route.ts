import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, must, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Study timer: GET running session, POST {action:"start"|"stop"} or a manual entry. */
export const GET = route(async () => {
  const ctx = await requireApi("student");
  const { data } = await supabaseAdmin().from("study_sessions").select("*").eq("student_id", ctx.userId).is("ended_at", null).order("started_at", { ascending: false }).limit(1).maybeSingle();
  return NextResponse.json({ running: data ?? null });
});

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), subject: z.string().max(3).nullable().optional(), chapterId: z.string().uuid().nullable().optional(), note: z.string().max(200).optional() }),
  z.object({ action: z.literal("stop") }),
  z.object({ action: z.literal("manual"), minutes: z.number().int().min(1).max(600), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), subject: z.string().max(3).nullable().optional(), note: z.string().max(200).optional() }),
]);

export const POST = route(async (req: Request) => {
  const ctx = await requireApi("student");
  const b = await readJson(req, Body);
  const db = supabaseAdmin();
  const { data: running } = await db.from("study_sessions").select("*").eq("student_id", ctx.userId).is("ended_at", null).limit(1).maybeSingle();
  if (b.action === "start") {
    if (running) return NextResponse.json({ running });
    const row = must(
      await db.from("study_sessions").insert({ student_id: ctx.userId, started_at: new Date().toISOString(), subject: b.subject ?? null, chapter_id: b.chapterId ?? null, note: b.note ?? "", source: "timer" }).select().single(),
      "start the timer",
    );
    return NextResponse.json({ running: row });
  }
  if (b.action === "stop") {
    if (!running) throw new ApiError(409, "NOT_RUNNING", "The timer is not running.");
    const ended = new Date();
    // Cap one session at 6 hours (a forgotten timer should not add a whole night).
    const minutes = Math.min(360, Math.max(0, Math.round((ended.getTime() - Date.parse(running.started_at)) / 60000)));
    const row = must(await db.from("study_sessions").update({ ended_at: ended.toISOString(), minutes }).eq("id", running.id).eq("student_id", ctx.userId).select().single(), "stop the timer");
    return NextResponse.json({ stopped: row });
  }
  const started = new Date(`${b.date}T12:00:00+05:30`);
  const row = must(
    await db.from("study_sessions").insert({ student_id: ctx.userId, started_at: started.toISOString(), ended_at: started.toISOString(), minutes: b.minutes, subject: b.subject ?? null, note: b.note ?? "", source: "manual" }).select().single(),
    "save the study time",
  );
  return NextResponse.json({ added: row }, { status: 201 });
});
