/**
 * Friendly text for error codes coming from the API and the exam RPCs.
 * Each message says what to do next (accessibility requirement: plain, actionable language).
 */
const MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: "Your sign-in has expired. Please sign in again.",
  SESSION_REPLACED: "You signed in on another device. Sign in again to continue on this one.",
  SESSION_MISMATCH: "You signed in on another device. Sign in again to continue on this one.",
  ACTIVE_ON_ANOTHER_DEVICE:
    "This test is open on another device. Close it there, or wait 2 minutes after that device goes offline, then try again.",
  ACTIVE_ATTEMPT_ELSEWHERE:
    "You have a test open on another device. Continue there, or wait 2 minutes after that device goes offline and sign in again.",
  NOT_OPEN_YET: "This test has not started yet. The Start button unlocks at the start time.",
  LATE_ENTRY_CLOSED: "The entry time for this test is over. Please contact your faculty.",
  TEST_CLOSED: "This test is closed.",
  TEST_NOT_AVAILABLE: "This test is not available right now.",
  ALREADY_SUBMITTED: "You have already submitted this test.",
  NOT_ASSIGNED: "This test is not assigned to your batch.",
  NOT_STUDENT: "Only student accounts can take tests.",
  DEVICE_NOT_ALLOWED: "This test must be taken on a computer (or a tablet, if allowed). Please switch device.",
  PAYLOAD_TOO_LARGE: "Your answers could not be saved. Please refresh the page.",
  RATE_LIMITED: "Too many attempts. Please wait a minute and try again.",
  INVALID_LOGIN: "Roll number / email or password is wrong.",
  SEB_REQUIRED: "This test must be taken in Safe Exam Browser. Open the .seb file from the instructions page.",
  SEB_CONFIG_MISMATCH: "Safe Exam Browser is using different settings. Download the .seb file again from the instructions page and open it.",
  NETWORK: "No internet connection. Your answers are safe on this device; we will keep retrying.",
};

export function messageFor(code: string | undefined, fallback?: string): string {
  if (code && MESSAGES[code]) return MESSAGES[code];
  return fallback || "Something went wrong. Please try again.";
}

/** Supabase RPC errors carry our code as the message text, e.g. "NOT_OPEN_YET". */
export function codeFromRpcError(err: { message?: string } | null | undefined): string | undefined {
  const m = err?.message?.trim();
  return m && /^[A-Z_]+$/.test(m) ? m : undefined;
}
