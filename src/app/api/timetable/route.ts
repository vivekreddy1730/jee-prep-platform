import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { resolveStudent } from "@/lib/access";
import { timetableFor } from "@/lib/trackers";
import { todayIST } from "@/lib/format";
import { addDays } from "@/core/trackers";

const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Days with slots + logs between from and to (max 62 days), and adherence stats for that range. */
export const GET = route(async (req: Request) => {
  const ctx = await requireApi();
  const url = new URL(req.url);
  const studentId = await resolveStudent(ctx, url.searchParams.get("studentId"));
  const today = todayIST();
  let from = isDate(url.searchParams.get("from")) ? url.searchParams.get("from")! : today;
  let to = isDate(url.searchParams.get("to")) ? url.searchParams.get("to")! : addDays(from, 6);
  if (to < from) [from, to] = [to, from];
  if (to > addDays(from, 61)) to = addDays(from, 61);
  return NextResponse.json(await timetableFor(studentId, from, to));
});
