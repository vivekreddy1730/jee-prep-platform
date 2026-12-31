/**
 * Exam calls (start / sync / submit) go browser → this route → PostgreSQL function, using the student's
 * httpOnly session cookie. The database functions still check the user, the device and the server clock.
 * After a successful submit the report is generated immediately.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseServer } from "@/lib/supabase/server";
import { scoreAndStore } from "@/lib/results";

const Body = z.object({ fn: z.enum(["start_attempt", "sync_attempt", "submit_attempt"]), args: z.record(z.unknown()) });

export const POST = route(async (req: Request) => {
  await requireApi("student");
  const { fn, args } = await readJson(req, Body);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return NextResponse.json({ data: null, error: { message: error.message, code: error.code } });
  if (fn === "submit_attempt" && typeof args.p_attempt_id === "string") {
    await scoreAndStore(args.p_attempt_id).catch((e) => console.error("instant report failed (will retry on view)", e));
  }
  return NextResponse.json({ data, error: null });
});
