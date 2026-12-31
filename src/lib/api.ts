import "server-only";
/** Route-handler helpers: one error shape everywhere, correlation IDs, structured logs, and Zod-validated JSON bodies. */
import { NextResponse } from "next/server";
import { ZodError, type ZodSchema } from "zod";
import * as Sentry from "@sentry/nextjs";
import { getRequestId, logger, REQUEST_ID_HEADER } from "@/lib/logger";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) => new ApiError(400, "BAD_REQUEST", message, details);
export const notFound = (what = "Not found") => new ApiError(404, "NOT_FOUND", what);
export const conflict = (code: string, message: string) => new ApiError(409, code, message);

export function errorResponse(e: unknown, requestId?: string) {
  const headers = requestId ? { [REQUEST_ID_HEADER]: requestId } : undefined;
  if (e instanceof ApiError) {
    return NextResponse.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: e.status, headers });
  }
  if (e instanceof ZodError) {
    return NextResponse.json(
      { error: { code: "VALIDATION", message: "Some fields are invalid", details: e.flatten() } },
      { status: 400, headers },
    );
  }
  logger.error("unhandled api error", {
    requestId,
    error: e instanceof Error ? e.message : String(e),
    stack: e instanceof Error ? e.stack?.slice(0, 1000) : undefined,
  });
  if (process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN) {
    Sentry.captureException(e, { tags: { requestId } });
  }
  return NextResponse.json({ error: { code: "SERVER_ERROR", message: "Something went wrong. Please try again." } }, { status: 500, headers });
}

/** Wrap a route handler so thrown ApiErrors / ZodErrors become clean JSON responses with x-request-id logging. */
export function route<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    const req = args[0] instanceof Request ? args[0] : null;
    const requestId = getRequestId(req);
    const start = performance.now();
    try {
      const res = await handler(...args);
      res.headers.set(REQUEST_ID_HEADER, requestId);
      if (res.status >= 500) {
        logger.error("api 5xx response", { requestId, method: req?.method, status: res.status, durationMs: Math.round(performance.now() - start) });
      }
      return res;
    } catch (e) {
      return errorResponse(e, requestId);
    }
  };
}

export async function readJson<T>(req: Request, schema: ZodSchema<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw badRequest("Request body must be JSON");
  }
  return schema.parse(body);
}

/** Throw on a Supabase error, with a safe message. */
export function must<T>(res: { data: T; error: { message: string; code?: string } | null }, what: string): T {
  if (res.error) {
    console.error(what, res.error);
    throw new ApiError(500, "DB_ERROR", `Could not ${what}`);
  }
  return res.data;
}

/**
 * Client IP for rate limiting. Prefer headers set by the platform/proxy (clients cannot forge them there):
 * Cloudflare, Vercel, then Nginx's X-Real-IP (infra/nginx.conf sets it to $remote_addr). The first
 * X-Forwarded-For entry is client-controlled, so it is only the last resort (e.g. local `next start`).
 */
export function clientIp(req: Request): string {
  const h = req.headers;
  return (
    h.get("cf-connecting-ip")?.trim() ||
    h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim() ||
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}
