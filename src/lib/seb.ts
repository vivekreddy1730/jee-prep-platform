import "server-only";
/**
 * Safe Exam Browser (SEB) checks. SEB adds headers to every request:
 *   X-SafeExamBrowser-ConfigKeyHash = SHA-256(absolute URL + Config Key)
 *   X-SafeExamBrowser-RequestHash   = SHA-256(absolute URL + Browser Exam Key)
 * and its user agent contains "SEB/". When the test stores a Config Key we verify the hash; otherwise
 * we only require the SEB user agent (weaker, but stops ordinary browsers).
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { appUrl } from "@/lib/notify";

export interface SebSettings {
  require_seb: boolean;
  seb_config_key: string | null;
  seb_browser_exam_key?: string | null;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** `pathWithQuery` is the URL SEB requested (e.g. /api/attempts/…/paper). Uses the public app URL so proxies don't break the hash. */
export function sebCheck(headers: Headers, pathWithQuery: string, t: SebSettings): { ok: boolean; reason?: string } {
  if (!t.require_seb) return { ok: true };
  const ua = headers.get("user-agent") ?? "";
  if (!/\bSEB\//.test(ua)) return { ok: false, reason: "SEB_REQUIRED" };
  const url = appUrl(pathWithQuery);
  if (t.seb_config_key) {
    const got = (headers.get("x-safeexambrowser-configkeyhash") ?? "").toLowerCase();
    if (!got || !same(got, sha(url + t.seb_config_key.toLowerCase()))) return { ok: false, reason: "SEB_CONFIG_MISMATCH" };
  }
  if (t.seb_browser_exam_key) {
    const got = (headers.get("x-safeexambrowser-requesthash") ?? "").toLowerCase();
    if (!got || !same(got, sha(url + t.seb_browser_exam_key.toLowerCase()))) return { ok: false, reason: "SEB_CONFIG_MISMATCH" };
  }
  return { ok: true };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Plain (unencrypted) SEB settings file that opens the test's instructions page in SEB. */
export function sebConfigFile(testId: string, title: string): string {
  const start = appUrl(`/tests/${testId}`);
  const quit = appUrl("/?seb=done");
  const origin = new URL(appUrl("/")).host;
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host : "";
  const allow = [origin, supabase, "cdn.jsdelivr.net", "storage.googleapis.com"].filter(Boolean); // CDN hosts: KaTeX fonts, webcam face model
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>originatorVersion</key><string>JEE Prep</string>
  <key>startURL</key><string>${esc(start)}</string>
  <key>quitURL</key><string>${esc(quit)}</string>
  <key>quitURLConfirm</key><false/>
  <key>sendBrowserExamKey</key><true/>
  <key>browserViewMode</key><integer>1</integer>
  <key>allowQuit</key><true/>
  <key>hashedQuitPassword</key><string></string>
  <key>allowSpellCheck</key><false/>
  <key>allowDictionaryLookup</key><false/>
  <key>allowPDFPlugIn</key><false/>
  <key>enablePrintScreen</key><false/>
  <key>enableRightMouse</key><false/>
  <key>allowBrowsingBackForward</key><false/>
  <key>newBrowserWindowByLinkPolicy</key><integer>0</integer>
  <key>URLFilterEnable</key><true/>
  <key>URLFilterEnableContentFilter</key><false/>
  <key>URLFilterRules</key>
  <array>
${allow
  .map(
    (h) => `    <dict>
      <key>action</key><integer>1</integer>
      <key>active</key><true/>
      <key>expression</key><string>${esc(h)}</string>
      <key>regex</key><false/>
    </dict>`,
  )
  .join("\n")}
  </array>
  <key>examSessionClearCookiesOnStart</key><true/>
  <key>examSessionClearCookiesOnEnd</key><true/>
  <key>examKeySalt</key><data></data>
  <key>originatorName</key><string>${esc(title.slice(0, 80))}</string>
</dict>
</plist>
`;
}
