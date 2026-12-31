import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isDemoBlockedApi } from "@/lib/demo-mode";
import { isDemoGuestEmail } from "@/lib/demo-guest";

describe("DEMO_MODE API route guards", () => {
  it("allows student exam-taking, report viewing, auth, health, and read-only browsing", () => {
    const allowed: [string, string][] = [
      ["POST", "/api/auth/login"],
      ["POST", "/api/auth/logout"],
      ["GET", "/api/health"],
      ["GET", "/api/me"],
      ["GET", "/api/me/preferences"],
      ["PUT", "/api/me/preferences"],
      ["POST", "/api/session/claim"],
      ["POST", "/api/exam/rpc"],
      ["GET", "/api/tests"],
      ["GET", "/api/tests/123/seb-config"],
      ["GET", "/api/attempts/123/paper"],
      ["GET", "/api/attempts/123/state"],
      ["GET", "/api/attempts/123/result"],
      ["GET", "/api/attempts/123/report"],
      ["GET", "/api/attempts/123/review"],
      ["POST", "/api/attempts/123/snapshot"],
      ["GET", "/api/library"],
      ["GET", "/api/library/123"],
      ["GET", "/api/resources"],
      ["GET", "/api/syllabus/tree"],
      ["GET", "/api/syllabus/progress"],
      ["GET", "/api/timetable"],
      ["GET", "/api/quiz"],
      ["POST", "/api/quiz"],
      ["GET", "/api/quiz/123"],
      ["POST", "/api/quiz/123"],
      ["POST", "/api/quiz/daily"],
      ["GET", "/api/weekly"],
      ["GET", "/api/mistakes"],
      ["GET", "/api/notifications"],
      ["POST", "/api/activity"],
    ];
    for (const [method, path] of allowed) {
      expect(isDemoBlockedApi(path, method), `${method} ${path} should be allowed`).toBe(false);
    }
  });

  it("blocks admin, coach, password/account, cron, push, upload, question, and edit routes", () => {
    const blocked: [string, string][] = [
      ["GET", "/api/admin/settings"],
      ["PUT", "/api/admin/settings"],
      ["POST", "/api/admin/timetable/import"],
      ["POST", "/api/coach/webcam/123/review"],
      ["POST", "/api/cron/reminders"],
      ["POST", "/api/push/subscribe"],
      ["GET", "/api/push/key"],
      ["GET", "/api/questions"],
      ["POST", "/api/questions/parse"],
      ["POST", "/api/questions/publish"],
      ["POST", "/api/uploads/image"],
      ["GET", "/api/templates/questions"],
      ["GET", "/api/patterns"],
      ["POST", "/api/auth/change-password"],
      ["POST", "/api/auth/signup"],
      ["POST", "/api/auth/forgot-password"],
      ["POST", "/api/auth/forgot"],
      ["POST", "/api/tests"],
      ["PATCH", "/api/tests/123"],
      ["POST", "/api/tests/123/publish"],
      ["PUT", "/api/tests/123/questions"],
      ["POST", "/api/library"],
      ["DELETE", "/api/library/123"],
      ["POST", "/api/resources"],
      ["DELETE", "/api/resources"],
      ["POST", "/api/weekly"],
      ["DELETE", "/api/timetable/slots/123"],
      ["PUT", "/api/timetable/slots/123/log"],
      ["PATCH", "/api/syllabus/chapters/123"],
      ["PATCH", "/api/syllabus/progress/123"],
      ["POST", "/api/mistakes"],
      ["DELETE", "/api/mistakes/123"],
      ["POST", "/api/study"],
    ];
    for (const [method, path] of blocked) {
      expect(isDemoBlockedApi(path, method), `${method} ${path} should be blocked`).toBe(true);
    }
  });

  it("matches only ephemeral demo guest emails for safe cleanup", () => {
    expect(isDemoGuestEmail("guest-123e4567-e89b-12d3-a456-426614174000@demo.invalid")).toBe(true);
    expect(isDemoGuestEmail("demo-student@example.local")).toBe(false);
    expect(isDemoGuestEmail("student@example.com")).toBe(false);
    expect(isDemoGuestEmail("guest-fake@example.com")).toBe(false);
    expect(isDemoGuestEmail(null)).toBe(false);
  });
});
