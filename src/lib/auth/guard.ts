import "server-only";
/**
 * Role checks for route handlers and server pages. Two roles only:
 *   student → the learner (profiles.role = 'student')
 *   coach   → stored as profiles.role = 'admin' (uploads, answer keys, settings)
 */
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ApiError } from "@/lib/api";

export const SESSION_COOKIE = "jee_sid";
export type Role = "student" | "admin" | "faculty" | "parent";

export interface Profile {
  id: string;
  role: Role;
  full_name: string;
  roll_no: string | null;
  email: string | null;
  active_session_id: string | null;
  accommodations: { extra_time_percent?: number; font_scale?: number };
  must_change_password: boolean;
  is_active: boolean;
}

export interface AuthContext {
  userId: string;
  profile: Profile;
}

/**
 * Signed-in user for this request. getClaims() verifies the JWT locally with the project's ES256 public key
 * (JWKS cached in memory), so no round trip to Supabase Auth on every click. Profiles are cached briefly.
 * cache(): one lookup per request even when several components ask.
 */
const PROFILE_TTL_MS = 30_000;
const profileCache = new Map<string, { at: number; profile: Profile }>();

async function fetchProfile(id: string, fresh: boolean): Promise<Profile | null> {
  const hit = profileCache.get(id);
  if (!fresh && hit && Date.now() - hit.at < PROFILE_TTL_MS) return hit.profile;
  const { data: profile } = await supabaseAdmin()
    .from("profiles")
    .select("id, role, full_name, roll_no, email, active_session_id, accommodations, must_change_password, is_active")
    .eq("id", id)
    .single<Profile>();
  if (profile) profileCache.set(id, { at: Date.now(), profile });
  else profileCache.delete(id);
  return profile ?? null;
}

const load = cache(async (fresh: boolean): Promise<AuthContext | null> => {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.getClaims();
  const sub = !error ? (data?.claims?.sub as string | undefined) : undefined;
  if (!sub) return null;
  const profile = await fetchProfile(sub, fresh);
  if (!profile || !profile.is_active) return null;
  return { userId: sub, profile };
});

/** For route handlers: throws a 401/403 ApiError. */
export async function requireApi(...roles: Role[]): Promise<AuthContext> {
  const ctx = await load(true); // APIs read the live profile (device claim, exam writes)
  if (!ctx) throw new ApiError(401, "NOT_AUTHENTICATED", "Please sign in again.");
  if (roles.length && !roles.includes(ctx.profile.role)) throw new ApiError(403, "FORBIDDEN", "You do not have access to this.");
  return ctx;
}

/** For server pages: redirects instead of throwing. */
export async function requirePage(...roles: Role[]): Promise<AuthContext> {
  const ctx = await load(false);
  if (!ctx) redirect("/login");
  if (roles.length && !roles.includes(ctx.profile.role)) redirect(homeFor(ctx.profile.role));
  return ctx;
}

export function homeFor(role: Role): string {
  return role === "student" ? "/" : "/coach";
}

/** The coach (and, for older data, faculty). */
export const STAFF: Role[] = ["admin", "faculty"];
export const COACH: Role[] = STAFF;

/** The one student's profile id (for legacy single-student coach views; multi-user passes explicit target ID). */
let studentIdCache: { at: number; id: string | null } | null = null;
export async function studentId(explicitId?: string): Promise<string | null> {
  if (explicitId) return explicitId;
  if (studentIdCache?.id && Date.now() - studentIdCache.at < 300_000) return studentIdCache.id;
  const { data } = await supabaseAdmin().from("profiles").select("id").eq("role", "student").eq("is_active", true).order("created_at").limit(1).maybeSingle();
  studentIdCache = { at: Date.now(), id: data?.id ?? null };
  return studentIdCache.id;
}

/** True if `ctx` may read a target student's records (self, admin, or teacher sharing a batch). */
export async function canAccessStudent(ctx: AuthContext, targetStudentId: string): Promise<boolean> {
  if (ctx.userId === targetStudentId) return true;
  if (ctx.profile.role === "admin") return true;
  if (ctx.profile.role !== "faculty") return false;
  const db = supabaseAdmin();
  const { data: teacherBatches } = await db
    .from("batch_members")
    .select("batch_id")
    .eq("user_id", ctx.userId)
    .eq("member_role", "faculty");
  const ids = (teacherBatches ?? []).map((b) => b.batch_id);
  if (!ids.length) return false;
  const { data: match } = await db
    .from("batch_members")
    .select("user_id")
    .in("batch_id", ids)
    .eq("user_id", targetStudentId)
    .eq("member_role", "student")
    .limit(1)
    .maybeSingle();
  return !!match;
}
