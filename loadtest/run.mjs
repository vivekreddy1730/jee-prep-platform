#!/usr/bin/env node
/**
 * Load test for the single-student app (no extra tools needed):
 *   node loadtest/run.mjs --app http://localhost:3000 --user <student_id> --pass <password> --vus 20 --seconds 30
 *
 * Signs in once as the student, then N virtual "tabs" keep requesting the busiest screens and APIs
 * (Today, timetable, syllabus, reports, quiz list, notifications, heartbeat) for the given time,
 * and prints p50/p95 latency per endpoint and the error count. Read-only apart from the heartbeat.
 * With one student, 20 parallel tabs is far beyond real use; it shows the free tier has headroom.
 */
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1]] : null)).filter(Boolean));
const APP = args.app ?? "http://localhost:3000";
const VUS = Number(args.vus ?? 20);
const SECONDS = Number(args.seconds ?? 30);

const jar = {};
const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");
const login = await fetch(`${APP}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: args.user ?? process.env.TEST_USER, password: args.pass ?? process.env.TEST_PASS }) });
for (const c of login.headers.getSetCookie()) {
  const [kv] = c.split(";");
  jar[kv.slice(0, kv.indexOf("="))] = kv.slice(kv.indexOf("=") + 1);
}
if (!login.ok) {
  console.error("Login failed:", login.status, await login.text());
  process.exit(1);
}

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const targets = [
  ["page /", "GET", "/"],
  ["page /timetable", "GET", "/timetable"],
  ["page /syllabus", "GET", "/syllabus"],
  ["page /reports", "GET", "/reports"],
  ["api timetable", "GET", `/api/timetable?from=${today}&to=${today}`],
  ["api syllabus", "GET", "/api/syllabus/progress"],
  ["api quiz list", "GET", "/api/quiz"],
  ["api notifications", "GET", "/api/notifications"],
  ["api heartbeat", "POST", "/api/activity", JSON.stringify({ seconds: 5 })],
  ["api health", "GET", "/api/health"],
];
const lat = {};
const errors = {};
const end = Date.now() + SECONDS * 1000;

async function vu() {
  let i = Math.floor(Math.random() * targets.length);
  while (Date.now() < end) {
    const [name, method, path, body] = targets[i++ % targets.length];
    const t0 = performance.now();
    try {
      const r = await fetch(APP + path, { method, headers: { cookie: cookie(), ...(body ? { "content-type": "application/json" } : {}) }, body, redirect: "manual" });
      await r.arrayBuffer();
      if (r.status >= 400) throw new Error(String(r.status));
      (lat[name] ??= []).push(performance.now() - t0);
    } catch (e) {
      (errors[name] ??= []).push(String(e.message));
    }
  }
}

console.log(`${VUS} parallel tabs for ${SECONDS}s against ${APP}`);
await Promise.all(Array.from({ length: VUS }, vu));
const pct = (a, p) => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] : 0);
const total = Object.values(lat).reduce((a, v) => a + v.length, 0);
console.log(`\n${total} successful requests (${(total / SECONDS).toFixed(1)} req/s)\n`);
console.log("endpoint             count   p50 ms   p95 ms   errors");
for (const [name] of targets) {
  const a = lat[name] ?? [];
  console.log(`${name.padEnd(20)} ${String(a.length).padStart(5)} ${pct(a, 50).toFixed(0).padStart(8)} ${pct(a, 95).toFixed(0).padStart(8)} ${String((errors[name] ?? []).length).padStart(8)}`);
}
const errCount = Object.values(errors).reduce((a, v) => a + v.length, 0);
process.exit(errCount ? 1 : 0);
