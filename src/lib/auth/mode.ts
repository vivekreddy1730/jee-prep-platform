/**
 * Auth mode feature flag:
 *  - "legacy" (default): existing single-student env-var logins (keeps current app untouched).
 *  - "multiuser": real email + password student signup/login via Supabase Auth + strict RBAC.
 */
export function isMultiUserAuth(): boolean {
  return process.env.AUTH_MODE === "multiuser";
}
