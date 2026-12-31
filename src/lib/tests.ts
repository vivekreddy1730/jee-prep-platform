import "server-only";
import { z } from "zod";

/** Fields faculty set when creating or editing a test. */
export const testFieldsSchema = z
  .object({
    title: z.string().trim().min(3).max(150),
    kind: z.enum(["weekly", "grand", "custom", "practice"]),
    batchIds: z.array(z.string().uuid()).min(1, "Choose at least one batch"),
    startsAt: z.string().datetime({ offset: true }),
    closesAt: z.string().datetime({ offset: true }).nullable().optional(),
    durationMinutes: z.number().int().min(1).max(600),
    lateEntryMinutes: z.number().int().min(0).max(180),
    timingMode: z.enum(["fixed", "flexible"]),
    shuffleQuestions: z.boolean(),
    shuffleOptions: z.boolean(),
    maxViolations: z.number().int().min(0).max(50),
    allowedDevices: z.enum(["any", "pc_tablet", "pc_only"]),
    resultRelease: z.enum(["immediate", "manual"]),
    instructions: z.string().max(10000).nullable().optional(),
    requireSeb: z.boolean().optional(),
    webcamChecks: z.boolean().optional(),
    sebConfigKey: z.string().trim().regex(/^[0-9a-fA-F]{64}$/, "SEB Config Key is 64 hex characters").or(z.literal("")).nullable().optional(),
  })
  .refine((t) => !t.closesAt || Date.parse(t.closesAt) > Date.parse(t.startsAt), { path: ["closesAt"], message: "Close time must be after the start time" });

export type TestFields = z.infer<typeof testFieldsSchema>;

export function toRow(t: TestFields) {
  return {
    title: t.title,
    test_kind: t.kind,
    starts_at: t.startsAt,
    closes_at: t.timingMode === "flexible" ? t.closesAt ?? null : null,
    duration_minutes: t.durationMinutes,
    late_entry_minutes: t.lateEntryMinutes,
    timing_mode: t.timingMode,
    shuffle_questions: t.shuffleQuestions,
    shuffle_options: t.shuffleOptions,
    max_violations: t.maxViolations,
    allowed_devices: t.allowedDevices,
    result_release: t.resultRelease,
    instructions: t.instructions ?? null,
    require_seb: t.requireSeb ?? false,
    webcam_checks: t.webcamChecks ?? false,
    seb_config_key: t.sebConfigKey ? t.sebConfigKey.toLowerCase() : null,
  };
}
