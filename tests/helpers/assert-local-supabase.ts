/**
 * Hard safeguard for local integration tests:
 * throws immediately if TEST_SUPABASE_URL is set to anything other than localhost / 127.0.0.1 / ::1.
 */
export function assertLocalSupabaseUrl(raw: string): boolean {
  if (!raw) return false;
  let host = "";
  try {
    host = new URL(raw).hostname;
  } catch {
    throw new Error(`TEST_SUPABASE_URL is not a valid URL: "${raw}"`);
  }
  const ok =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]";
  if (!ok) {
    throw new Error(`SAFETY ABORT: TEST_SUPABASE_URL host "${host}" is not localhost or 127.0.0.1. Refusing to run tests against a remote database.`);
  }
  return true;
}
