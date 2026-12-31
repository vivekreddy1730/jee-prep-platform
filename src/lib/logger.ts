import "server-only";
/**
 * Minimal structured JSON logger with correlation IDs (x-request-id).
 * Outputs single-line JSON so Vercel, Docker, Datadog, or CloudWatch can index every field.
 */
import { randomUUID } from "node:crypto";

export type LogLevel = "info" | "warn" | "error";

export interface LogFields {
  requestId?: string;
  route?: string;
  method?: string;
  status?: number;
  durationMs?: number;
  userId?: string;
  [key: string]: unknown;
}

export const REQUEST_ID_HEADER = "x-request-id";

export function getRequestId(req?: Request | null): string {
  const existing = req?.headers?.get(REQUEST_ID_HEADER)?.trim();
  return existing && existing.length <= 128 ? existing : randomUUID();
}

function write(level: LogLevel, msg: string, fields: LogFields = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...fields,
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (msg: string, fields?: LogFields) => write("info", msg, fields),
  warn: (msg: string, fields?: LogFields) => write("warn", msg, fields),
  error: (msg: string, fields?: LogFields) => write("error", msg, fields),
};
