import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// Hard safeguard: never allow a local-test build configuration to deploy to Vercel/production.
if (process.env.VERCEL && (process.env.LOCAL_TEST_BUILD === "1" || process.env.NEXT_DIST_DIR === ".next-local-test")) {
  throw new Error("Refusing to build/deploy with local test settings (LOCAL_TEST_BUILD=1 or NEXT_DIST_DIR=.next-local-test).");
}

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co https://cdn.jsdelivr.net https://storage.googleapis.com https://*.ingest.sentry.io https://*.ingest.us.sentry.io",
  "worker-src 'self' blob: https://cdn.jsdelivr.net",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // NEXT_DIST_DIR lets a production build run next to the dev server (e.g. ".next-prod"); default ".next".
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // DOCKER_BUILD=1 → self-contained server for the Docker image (infra/Dockerfile).
  output: process.env.DOCKER_BUILD ? "standalone" : undefined,
  // Lint runs separately in CI (`npm run lint`); a build should not fail on style rules.
  eslint: { ignoreDuringBuilds: true },
  // ExcelJS, mammoth, unpdf and web-push use Node APIs; keep them out of the client/edge bundles.
  serverExternalPackages: ["exceljs", "mammoth", "unpdf", "web-push"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
      {
        // The service worker must be fetched fresh so updates reach students quickly.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

// Apply Sentry's build plugin only when a DSN is configured, avoiding +64 kB client bundle bloat when off.
const hasSentry = Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN);

export default hasSentry
  ? withSentryConfig(nextConfig, {
      silent: true,
      sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
      webpack: { treeshake: { removeDebugLogging: true } },
    })
  : nextConfig;
