import "server-only";
/**
 * The app has exactly two logins, both configured in server environment variables (never in code):
 *   STUDENT_LOGIN_ID + STUDENT_PASSWORD_HASH   → the student
 *   COACH_LOGIN_ID   + COACH_PASSWORD_HASH     → the coach (uploads, answer keys)
 * Hashes are "scrypt:<salt-b64>:<hash-b64>" (make one with `npm run hash-password -- <password>`).
 * Each login is backed by a Supabase Auth account (random password in SUPABASE_*_PASSWORD) so that
 * database security (RLS, exam RPCs using auth.uid()) keeps working.
 */
import { scryptSync, timingSafeEqual } from "node:crypto";
import { isDemoMode } from "@/lib/demo-mode";

export type Account = "student" | "coach";

export function hashMatches(password: string, stored: string | undefined): boolean {
  if (!stored) return false;
  // ":" separator (Next.js expands "$" in .env files); "$" still accepted for hashes set directly in a host's dashboard.
  const [algo, salt, hash] = stored.split(/[:$]/);
  if (algo !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const got = scryptSync(password, Buffer.from(salt, "base64"), expected.length, { N: 16384, r: 8, p: 1 });
  return got.length === expected.length && timingSafeEqual(got, expected);
}

function sameText(a: string, b: string | undefined): boolean {
  if (!b) return false;
  const x = Buffer.from(a.trim().toLowerCase());
  const y = Buffer.from(b.trim().toLowerCase());
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Which account (if any) these credentials belong to. */
export function checkCredentials(loginId: string, password: string): Account | null {
  if (sameText(loginId, process.env.STUDENT_LOGIN_ID) && hashMatches(password, process.env.STUDENT_PASSWORD_HASH)) return "student";
  // Coach/admin login is always disabled in public demo mode.
  if (!isDemoMode() && sameText(loginId, process.env.COACH_LOGIN_ID) && hashMatches(password, process.env.COACH_PASSWORD_HASH)) return "coach";
  return null;
}

export function backingAccount(a: Account): { email: string; password: string } {
  const email = a === "student" ? process.env.SUPABASE_STUDENT_EMAIL : process.env.SUPABASE_COACH_EMAIL;
  const password = a === "student" ? process.env.SUPABASE_STUDENT_PASSWORD : process.env.SUPABASE_COACH_PASSWORD;
  if (!email || !password) throw new Error(`Missing SUPABASE_${a.toUpperCase()}_EMAIL / _PASSWORD. Run npm run setup.`);
  return { email, password };
}

/** Sessions last 90 days (one tap to open the app). */
export const SESSION_MAX_AGE = 60 * 60 * 24 * Number(process.env.SESSION_DAYS || 90);
