/**
 * Central DEMO_MODE guards.
 * When DEMO_MODE=true:
 *  - Visitors can sign in ONLY as the restricted demo student.
 *  - Visitors can browse Today/syllabus/timetable/library/resources/reports,
 *    take the live demo test (start, sync, submit, view report/review), and take bank-only quizzes.
 *  - Coach login, admin/coach pages, account/password changes, content edits, uploads,
 *    cron jobs, push notifications, emails, and paid AI calls are all blocked.
 */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}

const BLOCKED_API_PREFIXES = [
  "/api/admin",
  "/api/coach",
  "/api/cron",
  "/api/push",
  "/api/questions",
  "/api/uploads",
  "/api/templates",
  "/api/patterns",
  "/api/auth/change-password",
  "/api/auth/signup",
  "/api/auth/forgot-password",
  "/api/auth/forgot",
  "/api/auth/reset",
];

/**
 * Returns true when an API request must be rejected with 403 DEMO_READ_ONLY in DEMO_MODE.
 * Carefully keeps ALL student exam-taking, report-viewing, and bank-only quiz endpoints working.
 */
export function isDemoBlockedApi(pathname: string, method: string): boolean {
  const m = method.toUpperCase();
  if (BLOCKED_API_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"))) return true;

  // Test management: allow GET /api/tests (list) and GET /api/tests/[id]/seb-config only.
  if (pathname === "/api/tests" && m !== "GET") return true;
  if (/^\/api\/tests\/[^/]+$/.test(pathname)) return true;
  if (/^\/api\/tests\/[^/]+\/(assign-job|generate|publish|questions)$/.test(pathname)) return true;

  // Shared content & weekly AI summary: read-only in demo mode.
  if (pathname === "/api/library" && m !== "GET") return true;
  if (/^\/api\/library\/[^/]+$/.test(pathname) && m !== "GET") return true;
  if (pathname === "/api/resources" && m !== "GET") return true;
  if (pathname === "/api/weekly" && m !== "GET") return true;

  // Prevent visitors from deleting timetable slots or altering permanent tracker/account data.
  if (/^\/api\/timetable\/slots\/[^/]+$/.test(pathname) && m === "DELETE") return true;
  if (/^\/api\/timetable\/slots\/[^/]+\/log$/.test(pathname) && (m === "PUT" || m === "DELETE")) return true;
  if (/^\/api\/timetable\/suggestions\/[^/]+\/[^/]+$/.test(pathname)) return true;
  if (/^\/api\/syllabus\/(chapters|progress)\/[^/]+$/.test(pathname) && m !== "GET") return true;
  if (pathname === "/api/mistakes" && m !== "GET") return true;
  if (/^\/api\/mistakes\/[^/]+$/.test(pathname) && m !== "GET") return true;
  if (pathname === "/api/study" && m !== "GET") return true;

  return false;
}
