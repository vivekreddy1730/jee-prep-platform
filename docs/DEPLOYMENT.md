# Deploying JEE Prep Platform

Deploy the Next.js app to **Vercel** (recommended, free Hobby tier) or self-host via **Docker + Nginx + Certbot**. Both options connect to a **Supabase** PostgreSQL project.

## Option A: Vercel + Supabase (Public Demo or Private Instance)

1. Push your repository to GitHub (confirm `.env.local` is ignored and no secrets are committed).
2. In Vercel, import the repository. Framework: **Next.js** (auto-detected). Region: `bom1` (Mumbai) for low latency with Mumbai Supabase projects.
3. Add Environment Variables from `.env.example`:
   - **Required:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_TIME_ZONE`, `APP_ENCRYPTION_KEY`, `STUDENT_LOGIN_ID`, `STUDENT_PASSWORD_HASH`, `SUPABASE_STUDENT_EMAIL`, `SUPABASE_STUDENT_PASSWORD`, `COACH_NAME`, `SESSION_DAYS`.
   - **For a public demo (`DEMO_MODE=true`):**
     - Use a **separate demo Supabase project** seeded with fake data (`DEMO_SEED_CONFIRM=yes npx tsx scripts/seed-demo.mts`).
     - Set `DEMO_MODE=true`.
     - Leave **`COACH_LOGIN_ID`**, **`COACH_PASSWORD_HASH`**, **`GEMINI_API_KEY`**, **`GROQ_API_KEY`**, **`OLLAMA_URL`**, **`BREVO_API_KEY`**, **`VAPID_PRIVATE_KEY`**, **`NEXT_PUBLIC_VAPID_PUBLIC_KEY`**, and **`CRON_SECRET`** **blank**.
     - Coach login, admin/edit APIs, uploads, cron jobs, emails, push notifications, and AI calls are all disabled automatically.
4. Deploy and check `GET /api/health` (`{"ok":true,"db":"up"}`).
5. In Supabase → **Authentication → URL Configuration**, set Site URL to your deployed URL.

## Option B: Docker on a VM

```bash
cp .env.example infra/.env    # fill in your values
docker compose -f infra/docker-compose.yml --env-file infra/.env up -d --build
```

For HTTPS certificates, follow the certbot command commented inside `infra/docker-compose.yml`.

## Resetting Demo Data Safely

To wipe and re-seed **only** a dedicated demo or local database:

```bash
DEMO_SEED_CONFIRM=yes \
NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:54321" \
SUPABASE_SERVICE_ROLE_KEY="<demo-service-role-key>" \
npm run seed:demo -- --reset
```

The script refuses to run unless `DEMO_SEED_CONFIRM=yes` is explicitly set and prints a warning for any non-local host.

## GitHub Actions

`ci.yml` runs lint, typecheck, unit tests with coverage, production build, and Playwright E2E smoke tests on pushes and pull requests. It does **not** auto-deploy to Vercel and requires no deployment secrets.
