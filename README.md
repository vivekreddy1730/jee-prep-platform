# JEE Prep Platform

A full-stack **Next.js 15 + TypeScript + Supabase** web application and installable PWA for JEE Main & Advanced preparation. It combines an **NTA-style online exam engine**, instant **8-section Performance Analysis Reports** (printable to A4 PDF), syllabus and timetable tracking, an error notebook, quizzes with optional AI generation, and a coach dashboard for uploading and reviewing question papers.

> **Live Demo:** *(URL to be added after demo deployment)* — runs on a separate demo Supabase database with fake sample data, read-only admin protections, and AI/email/push disabled.

## Features

### Student
- **Today dashboard (`/`):** Daily mission checklist, exam countdowns, timetable slots, study timer, streak calendar with badges, daily quiz card, and subject progress rings.
- **NTA-style exam engine (`/tests`, `/exam/[attemptId]`, `/demo`):** Section tabs, 5-state question palette, Save & Next / Mark for Review / Clear Response, numeric keypad, auto-save with monotonic sequence checks (`seq`), server-clock timer, resume after refresh, fullscreen/tab-switch warnings, and optional on-device face checks (MediaPipe; never auto-submits).
- **Performance reports & review (`/reports`, `/results/[attemptId]`):** Subject-wise scorecard, section & difficulty breakdowns, topic strength map, mistake analysis, unattempted potential score, next-week action plan, response sheet, and print-exact A4 PDF export.
- **Study trackers:** Syllabus progress (`/syllabus`), Error Notebook (`/errors`), Timetable (`/timetable`), Library (`/library`), Resources (`/resources`), Progress (`/progress`), and topic/daily quizzes (`/quiz`).

### Coach (`/coach`)
- Create and schedule tests, import papers from Excel/CSV/Word/PDF or scanned images (on-device Tesseract.js OCR), mandatory draft review screen, question bank, library/resource uploads, webcam flag review, and settings.

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS, KaTeX, Zustand, Zod
- **Backend & Data:** Supabase (PostgreSQL with Row Level Security + `SECURITY DEFINER` RPCs, Auth, Storage)
- **Server-only document parsing:** ExcelJS, PapaParse, Mammoth, `unpdf`, `web-push`
- **Optional AI chain (`src/lib/llm.ts`):** Gemini → Groq → Ollama → deterministic question-bank / rule-based fallbacks
- **On-device browser tools:** MediaPipe face detection (CDN), Tesseract.js OCR (CDN with SHA-384 SRI)
- **Testing & CI:** Vitest (`@vitest/coverage-v8`), Playwright E2E, ESLint 9, GitHub Actions (`ci.yml` — checks and E2E only, no auto-deploy)
- **Observability & Security:** Structured JSON logging with `x-request-id` correlation IDs, optional Sentry (`@sentry/nextjs`), CSP headers, fail-closed login rate limiting with optional Upstash Redis REST backend

## Architecture

```mermaid
flowchart LR
  B[Browser / PWA] --> MW[middleware.ts\nJWT + x-request-id]
  MW --> SSR[Server Components & API Routes]
  SSR --> CORE[src/core\nPure scoring, analytics & reports]
  SSR --> PG[(Supabase PostgreSQL\nRLS + Exam RPCs)]
  SSR --> ST[Supabase Storage]
  SSR --> EXT[Optional: Gemini / Groq / Ollama\nBrevo Email / Web Push / Sentry]
```

- Pure business logic lives in `src/core/` (no DB or Next.js imports) and is unit-tested independently.
- All database access is **server-proxied** — answer keys (`question_keys`), quiz answers (`quizzes`), and `rate_limits` never reach the browser before submission.
- Exam timing, device locking (`SESSION_MISMATCH`), stale snapshot rejection (`seq`), and warning-based auto-submit run inside PostgreSQL RPC functions (`start_attempt`, `sync_attempt`, `submit_attempt`).

## Local Setup

### Prerequisites
- **Node.js `>= 20`** and **npm**
- **Supabase** project (cloud free tier) or **Docker Desktop** for local Supabase (`npx supabase start`)

### Steps
1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure environment variables**
   ```bash
   cp .env.example .env.local
   ```
   Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_APP_URL=http://localhost:3000`, `NEXT_PUBLIC_TIME_ZONE=Asia/Kolkata`, `APP_ENCRYPTION_KEY`, and `CRON_SECRET`. All AI, email, push, Sentry, and Upstash variables are optional.
3. **Apply database migrations**
   - Cloud Supabase:
     ```bash
     npx supabase db push --db-url "postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres"
     ```
   - Local Supabase (requires Docker):
     ```bash
     npx supabase start
     ```
4. **Generate login hashes & seed accounts**
   ```bash
   npm run hash-password -- "<your-password>"
   npm run setup
   ```
5. **Run the app**
   - Development: `npm run dev`
   - Production (recommended for speed): `npm run app` (builds and starts on `http://localhost:3000`)

## Testing, Quality & Benchmarks

```bash
npm run lint              # ESLint 9 (0 errors, 8 warnings)
npm run typecheck         # TypeScript strict check (0 errors)
npm run test:coverage     # Vitest unit tests + v8 coverage for src/core/**
npm run test:e2e          # Playwright smoke suite (/login, /system-check, /demo)
npm run test:integration  # Local-only PostgreSQL RPC concurrency tests
npm run db:types          # Regenerate src/types/database.ts from local Supabase
```

### Verified Quality & Security Metrics
- **Unit test coverage (`src/core/**`):** `94.13%` lines/statements · `93.63%` functions · `82.10%` branches (`7` files, `93` tests passing).
- **PostgreSQL RPC integration tests (`tests/integration/exam-rpc.test.ts`):** `5 / 5` passing against local Supabase (`0.92s`), covering `SESSION_MISMATCH`, stale `seq` rejection, camera flags excluded from auto-submit, `force_submit` after 3 lockdown warnings, and server-clock auto-submission. Safety-gated to run only when `TEST_SUPABASE_URL` points to `localhost` / `127.0.0.1` / `::1`.
- **Database types (`src/types/database.ts`):** `1,188` lines generated directly from local PostgreSQL.
- **Performance indexes (`supabase/migrations/0010_perf_indexes.sql` + `docs/EXPLAIN-ANALYZE.sql`):** All 5 additive indexes confirmed active via `EXPLAIN (ANALYZE, BUFFERS)` on local PostgreSQL 15 (`0.08–0.17 ms` execution times; apply to production only after review).

### Before / After Local Benchmark (Production Build, Read-Only)
10 concurrent workers for 10 seconds against `http://localhost:3000` (no logins or DB writes):

| Metric | Before | After | Notes |
|--------|--------|-------|-------|
| Shared First Load JS | 103 kB | **103 kB** | Gated `withSentryConfig` behind `hasSentry` (avoided +64 kB eager client bloat) |
| `/exam/[attemptId]` & `/demo` JS | 199 kB | **198 kB** | Lazy-loaded `WebcamMonitor` & `SubmitDialog` via `next/dynamic` |
| Middleware bundle | 95.1 kB | 147 kB | Adds `x-request-id` + Sentry edge instrumentation hook |
| `GET /api/health` p50 / p95 / p99 | 137.4 / 252.7 / 696.7 ms | **134.6 / 245.2 / 403.2 ms** | 0 errors |
| `GET /login` p50 / p95 | 21.6 / 59.8 ms | 38.7 / 95.8 ms | Includes CSP + `x-request-id` + edge hook, 0 errors |
| `GET /demo` p50 / p95 | 21.3 / 57.9 ms | 35.3 / 86.1 ms | 0 errors |
| `GET /system-check` p50 / p95 | 21.2 / 56.2 ms | 36.7 / 91.5 ms | 0 errors |
| Total throughput (10s) | 1,646 req (164.6 req/s) | 1,439 req (143.9 req/s) | 0 HTTP errors |

Load-test script for k6: `k6 run -e BASE_URL=http://localhost:3000 loadtest/k6-exam.js`.

## Public Demo Mode (`DEMO_MODE=true`)

When hosting a public demo on a **separate demo Supabase project**, set `DEMO_MODE=true` (and `AUTH_MODE=legacy`, `AI_ENABLED=false`). Each visitor who logs in with the demo student credentials gets an **isolated temporary guest account** (`guest-<uuid>@demo.invalid`), so multiple visitors can take the sample mock test simultaneously or after others submit without interfering with each other.

- **Blocked in `DEMO_MODE`:** coach login, `/coach/*`, `/signup`, `/api/auth/signup`, `/api/auth/forgot-password`, password/account changes, admin/upload/question/content writes, cron jobs, emails, Web Push, and external AI calls.
- **Always-open demo test:** `npm run seed:demo` creates a flexible live test with `closes_at = null` so it never expires. In `DEMO_MODE`, `/tests` and `/` keep showing always-open live tests with a **Start** button regardless of `starts_at`.
- **Automatic cleanup & free-tier limits:** Guest accounts are deleted immediately on logout and opportunistically cleaned up after expiry (along with `audit_logs` older than 24h).

| Variable | Default | Purpose |
| --- | --- | --- |
| `DEMO_MODE` | *(unset)* | Set to `"true"` to enable public demo restrictions and ephemeral guest sessions |
| `DEMO_MAX_ACTIVE_GUESTS` | `25` | Maximum concurrent temporary guest accounts (`1–200`); returns `429 DEMO_BUSY` when full |
| `DEMO_MAX_GUESTS_PER_HOUR` | `30` | Global hourly cap on new demo guest logins (`1–500`, Postgres rate-limited) |
| `DEMO_GUEST_TTL_MINUTES` | `120` | Minutes before idle guest accounts are auto-deleted (`5–1440`) |
| `DEMO_SEED_CONFIRM` | *(CLI only)* | Must be `"yes"` to run `npm run seed:demo` |
| `DEMO_ALLOW_REMOTE_RESET` | *(CLI only)* | Must be `"yes"` to run `npm run seed:demo -- --reset` against a non-local DB |

## Deployment

- **Vercel (primary):** Configured for Mumbai (`bom1`) in `vercel.json`. Add environment variables in the Vercel dashboard and deploy from your repository.
- **Docker (self-hosted):** Multi-stage `node:22-alpine` image + Nginx + Certbot under `infra/`. See `docs/DEPLOYMENT.md`.
- **GitHub Actions:** `ci.yml` runs lint, typecheck, coverage, production build, and Playwright E2E smoke tests (no auto-deploy).

## Known Limitations

- A browser app cannot stop external devices or screen sharing; Safe Exam Browser (`.seb`) is supported for stricter PC lockdown.
- Webcam checks can produce false positives in poor light, so camera events never auto-submit and only store rare flagged JPEGs for review.
- OCR and Word imports require manual review for complex math notation.
- AI-generated questions are validated structurally and clearly labelled `AI`, but should not be assumed error-free.
- The single-student schema (`0009`) uses broad `SELECT` RLS on personal tables; multi-student deployment requires `user_id` scoping before onboarding multiple learners.
