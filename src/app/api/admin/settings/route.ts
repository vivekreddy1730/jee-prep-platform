import { NextResponse } from "next/server";
import { clearStudentSettingsCache } from "@/lib/activity";
import { z } from "zod";
import { must, readJson, route } from "@/lib/api";
import { requireApi, COACH } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/audit";

const KEYS = ["report_thresholds", "analytics", "revision", "trackers", "retention", "sync", "student"] as const;

export const GET = route(async () => {
  await requireApi(...COACH);
  const { data } = await supabaseAdmin().from("app_settings").select("key, value").in("key", [...KEYS]);
  return NextResponse.json(Object.fromEntries((data ?? []).map((r) => [r.key, r.value])));
});

const Body = z.object({
  report_thresholds: z.object({ strong: z.number().min(1).max(100), weak: z.number().min(0).max(99) }).refine((t) => t.weak < t.strong, "Weak must be below strong").optional(),
  analytics: z
    .object({
      guess_seconds: z.number().int().min(1).max(120),
      too_long_factor: z.number().min(1).max(5),
      expected_seconds: z.record(z.number().int().min(10).max(1200)),
    })
    .optional(),
  revision: z
    .object({
      days: z.array(z.number().int().min(1).max(365)).min(1).max(10),
      default_start: z.string().regex(/^\d{2}:\d{2}$/),
      default_minutes: z.number().int().min(10).max(240),
    })
    .optional(),
  trackers: z
    .object({
      low_syllabus_percent: z.number().min(0).max(100),
      low_adherence_percent: z.number().min(0).max(100),
      adherence_window_days: z.number().int().min(3).max(60),
    })
    .optional(),
  retention: z.object({ snapshot_days: z.number().int().min(1).max(365) }).optional(),
  student: z
    .object({
      student_name: z.string().trim().min(1).max(60),
      streak_hours_weekday: z.number().min(0).max(16),
      streak_hours_sunday: z.number().min(0).max(16),
      jee_main_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      jee_advanced_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
    .optional(),
});

export const PUT = route(async (req: Request) => {
  const ctx = await requireApi(...COACH);
  const b = await readJson(req, Body);
  const rows = Object.entries(b)
    .filter(([, v]) => v !== undefined)
    .map(([key, value]) => ({ key, value: key === "revision" ? { ...(value as { days: number[] }), days: [...new Set((value as { days: number[] }).days)].sort((x, y) => x - y) } : value }));
  if (rows.length) must(await supabaseAdmin().from("app_settings").upsert(rows, { onConflict: "key" }), "save settings");
  clearStudentSettingsCache();
  await audit(ctx.userId, "edit_settings", "app_settings", null, b);
  return NextResponse.json({ ok: true });
});
