import "server-only";
/**
 * Ephemeral per-visitor guest accounts for DEMO_MODE only.
 * Gives every demo visitor an isolated auth.uid(), active_session_id, attempt, and report
 * with zero database migrations and zero changes outside DEMO_MODE.
 *
 * Free-tier safeguards:
 *  - Per-IP login rate limit (10 / 10 min in login/route.ts)
 *  - Global hourly cap: DEMO_MAX_GUESTS_PER_HOUR (default 30)
 *  - Active guest cap: DEMO_MAX_ACTIVE_GUESTS (default 25)
 *  - Opportunistic cleanup of expired guests (> DEMO_GUEST_TTL_MINUTES, default 120)
 *    plus deletion on logout and pruning of audit_logs older than 24h.
 */
import { randomBytes, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api";

export const GUEST_EMAIL_PREFIX = "guest-";
export const GUEST_EMAIL_DOMAIN = "@demo.invalid";
export const GUEST_EMAIL_PATTERN = `${GUEST_EMAIL_PREFIX}%${GUEST_EMAIL_DOMAIN}`;

function boundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

export function guestLimits() {
  return {
    ttlMinutes: boundedInt(process.env.DEMO_GUEST_TTL_MINUTES, 120, 5, 1440),
    maxActive: boundedInt(process.env.DEMO_MAX_ACTIVE_GUESTS, 25, 1, 200),
    maxPerHour: boundedInt(process.env.DEMO_MAX_GUESTS_PER_HOUR, 30, 1, 500),
  };
}

export function isDemoGuestEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const e = email.trim().toLowerCase();
  return e.startsWith(GUEST_EMAIL_PREFIX) && e.endsWith(GUEST_EMAIL_DOMAIN);
}

/** Delete up to `maxDelete` expired demo guest users (cascades all their rows) and prune old audit logs. */
export async function cleanupExpiredDemoGuests(db: SupabaseClient, maxDelete = 10): Promise<number> {
  const { ttlMinutes } = guestLimits();
  const cutoff = new Date(Date.now() - ttlMinutes * 60_000).toISOString();
  const { data: expired } = await db
    .from("profiles")
    .select("id, email")
    .like("email", GUEST_EMAIL_PATTERN)
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(maxDelete);

  let removed = 0;
  for (const row of (expired ?? []) as { id: string; email: string | null }[]) {
    if (!isDemoGuestEmail(row.email)) continue;
    const { error } = await db.auth.admin.deleteUser(row.id);
    if (!error) removed++;
  }

  // Keep audit_logs bounded on the Supabase free tier (24h retention in public demo).
  const auditCutoff = new Date(Date.now() - 24 * 3600_000).toISOString();
  await db.from("audit_logs").delete().lt("created_at", auditCutoff).then(() => undefined, () => undefined);
  return removed;
}

/** Safely delete a single demo guest account (never touches non-guest users). */
export async function deleteDemoGuest(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data: prof } = await db.from("profiles").select("email").eq("id", userId).maybeSingle();
  if (!isDemoGuestEmail((prof as { email?: string | null } | null)?.email)) return false;
  const { error } = await db.auth.admin.deleteUser(userId);
  return !error;
}

/** Create an isolated temporary student account inside "Demo Batch". */
export async function createDemoGuestSession(db: SupabaseClient): Promise<{ userId: string; email: string; password: string }> {
  // Best-effort opportunistic cleanup before checking active count.
  await cleanupExpiredDemoGuests(db, 10).catch(() => 0);

  const { maxActive } = guestLimits();
  const { count } = await db
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .like("email", GUEST_EMAIL_PATTERN);
  if ((count ?? 0) >= maxActive) {
    throw new ApiError(429, "DEMO_BUSY", "All demo slots are currently in use. Please try again in a few minutes.");
  }

  const email = `${GUEST_EMAIL_PREFIX}${randomUUID()}${GUEST_EMAIL_DOMAIN}`;
  const password = randomBytes(24).toString("base64url");
  const created = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Alex Demo", demo_guest: true },
  });
  if (created.error || !created.data.user) {
    throw new ApiError(500, "DEMO_GUEST_FAILED", "Could not start a demo session. Please try again.");
  }
  const userId = created.data.user.id;

  try {
    const { data: batch } = await db.from("batches").select("id").eq("name", "Demo Batch").maybeSingle();
    if (!batch?.id) {
      throw new ApiError(500, "DEMO_NOT_SEEDED", "Demo data has not been seeded yet. Run npm run seed:demo.");
    }

    const { error: profErr } = await db.from("profiles").insert({
      id: userId,
      role: "student",
      full_name: "Alex Demo",
      email,
      is_active: true,
      must_change_password: false,
    });
    if (profErr) throw profErr;

    const { error: memErr } = await db.from("batch_members").insert({
      batch_id: batch.id,
      user_id: userId,
      member_role: "student",
    });
    if (memErr) throw memErr;

    // Best-effort: clone the template student's chapter_progress (3 tiny rows) so Syllabus Coverage isn't blank.
    const tplEmail = process.env.SUPABASE_STUDENT_EMAIL;
    if (tplEmail) {
      const { data: tpl } = await db.from("profiles").select("id").eq("email", tplEmail).maybeSingle();
      if (tpl?.id) {
        const { data: prog } = await db
          .from("chapter_progress")
          .select("chapter_id, status, needs_revision, note")
          .eq("student_id", tpl.id)
          .limit(20);
        if (prog?.length) {
          await db.from("chapter_progress").insert(
            prog.map((p) => ({ ...p, student_id: userId })),
          );
        }
      }
    }

    return { userId, email, password };
  } catch (e) {
    await db.auth.admin.deleteUser(userId).catch(() => undefined);
    if (e instanceof ApiError) throw e;
    throw new ApiError(500, "DEMO_GUEST_FAILED", "Could not start a demo session. Please try again.");
  }
}
