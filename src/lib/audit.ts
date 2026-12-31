import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ApiError } from "@/lib/api";
import { logger } from "@/lib/logger";

/** Append to the audit log. Never throws: auditing must not break the action itself. */
export async function audit(actorId: string | null, action: string, entity: string, entityId: string | null, details: object = {}) {
  const { error } = await supabaseAdmin().from("audit_logs").insert({ actor_id: actorId, action, entity, entity_id: entityId, details });
  if (error) logger.error("audit insert failed", { error: error.message, action, entity });
}

export interface RateLimitOptions {
  /** When true (e.g. /api/auth/login), deny requests if the limiter backend is unreachable. */
  failClosed?: boolean;
}

function isConfigError(message: string): boolean {
  return /invalid api key|jwt|unauthorized|forbidden|401|403|not configured|missing/i.test(message);
}

/**
 * Fixed-window rate limiter using Upstash Redis REST when configured
 * (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN), otherwise PostgreSQL check_rate_limit().
 * Throws a clear 500 RATE_LIMITER_CONFIG_ERROR on auth/misconfiguration errors instead of
 * disguising them as a 429 rate limit.
 */
export async function rateLimit(key: string, max: number, windowSeconds: number, opts: RateLimitOptions = {}): Promise<boolean> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/$/, "");
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (redisUrl && redisToken) {
    try {
      const bucket = `${key}:${Math.floor(Date.now() / (windowSeconds * 1000))}`;
      const res = await fetch(`${redisUrl}/pipeline`, {
        method: "POST",
        headers: { authorization: `Bearer ${redisToken}`, "content-type": "application/json" },
        body: JSON.stringify([
          ["INCR", bucket],
          ["EXPIRE", bucket, String(windowSeconds + 5)],
        ]),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) throw new Error(`upstash ${res.status}`);
      const out = (await res.json()) as { result?: number }[];
      return Number(out?.[0]?.result ?? 0) <= max;
    } catch (e) {
      const msg = (e as Error).message;
      logger.error("upstash rate limiter error", { error: msg, key, failClosed: !!opts.failClosed });
      if (isConfigError(msg)) {
        throw new ApiError(500, "RATE_LIMITER_CONFIG_ERROR", "Server configuration error. Please check logs.");
      }
      if (opts.failClosed) {
        throw new ApiError(503, "RATE_LIMITER_UNAVAILABLE", "Service temporarily unavailable. Please try again shortly.");
      }
      return true;
    }
  }

  const { data, error } = await supabaseAdmin().rpc("check_rate_limit", { p_key: key, p_max: max, p_window_seconds: windowSeconds });
  if (error) {
    const msg = error.message;
    logger.error("postgres rate limiter error", { error: msg, key, failClosed: !!opts.failClosed });
    if (isConfigError(msg)) {
      throw new ApiError(500, "RATE_LIMITER_CONFIG_ERROR", "Server configuration error. Please check logs.");
    }
    if (opts.failClosed) {
      throw new ApiError(503, "RATE_LIMITER_UNAVAILABLE", "Service temporarily unavailable. Please try again shortly.");
    }
    return true;
  }
  return data === true;
}
