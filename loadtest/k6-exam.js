/**
 * k6 load test script for public endpoints and (optionally) authenticated exam sync RPCs.
 *
 * Read-only public smoke benchmark:
 *   k6 run -e BASE_URL=http://localhost:3000 loadtest/k6-exam.js
 *
 * Authenticated exam RPC benchmark (LOCAL/STAGING ONLY — never point at production!):
 *   k6 run -e BASE_URL=http://localhost:3000 -e K6_USER=student -e K6_PASS=secret -e K6_ATTEMPT_ID=<uuid> -e K6_SESSION_ID=<uuid> loadtest/k6-exam.js
 */
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE_URL || "http://localhost:3000";

export const options = {
  stages: [
    { duration: "10s", target: 10 },
    { duration: "20s", target: 25 },
    { duration: "5s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{endpoint:public}": ["p(95)<200"],
    "http_req_duration{endpoint:health}": ["p(95)<500"],
    "http_req_duration{endpoint:exam_rpc}": ["p(95)<500"],
  },
};

export function setup() {
  if (!__ENV.K6_USER || !__ENV.K6_PASS) return { cookie: null };
  const res = http.post(
    `${BASE}/api/auth/login`,
    JSON.stringify({ login: __ENV.K6_USER, password: __ENV.K6_PASS }),
    { headers: { "content-type": "application/json" } },
  );
  check(res, { "login ok": (r) => r.status === 200 });
  const jar = Object.entries(res.cookies)
    .map(([k, v]) => `${k}=${v[0]?.value ?? ""}`)
    .join("; ");
  return { cookie: jar };
}

export default function (data) {
  const rHealth = http.get(`${BASE}/api/health`, { tags: { endpoint: "health" } });
  check(rHealth, { "health 200": (r) => r.status === 200 });

  for (const path of ["/login", "/demo", "/system-check"]) {
    const r = http.get(`${BASE}${path}`, { tags: { endpoint: "public" } });
    check(r, { [`${path} 200`]: (x) => x.status === 200 });
  }

  if (data.cookie && __ENV.K6_ATTEMPT_ID && __ENV.K6_SESSION_ID) {
    const seq = Math.floor(Date.now() / 1000) * 100 + __ITER;
    const rRpc = http.post(
      `${BASE}/api/exam/rpc`,
      JSON.stringify({
        fn: "sync_attempt",
        args: {
          p_attempt_id: __ENV.K6_ATTEMPT_ID,
          p_session_id: __ENV.K6_SESSION_ID,
          p_seq: seq,
          p_responses: {},
          p_violations: [],
        },
      }),
      { headers: { "content-type": "application/json", cookie: data.cookie }, tags: { endpoint: "exam_rpc" } },
    );
    check(rRpc, { "exam rpc 200": (r) => r.status === 200 });
  }

  sleep(0.5);
}
